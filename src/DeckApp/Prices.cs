using System.Text.Json.Nodes;

namespace DeckApp;

/// <summary>
/// What the models cost, to show an estimate next to the tokens. The prices come from the list LiteLLM keeps up to date,
/// loaded at most once a week while the AI is used, and only the prices are kept in prices.json.
/// </summary>
static class Prices
{
    const string Source = "https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json";
    static readonly string FilePath = Path.Combine(ConfigStore.Folder, "prices.json");
    static readonly string[] Kept =
    [
        "input_cost_per_token", "output_cost_per_token", "cache_read_input_token_cost", "cache_creation_input_token_cost",
        "input_cost_per_token_above_100k_tokens", "output_cost_per_token_above_100k_tokens", "cache_read_input_token_cost_above_100k_tokens", "cache_creation_input_token_cost_above_100k_tokens",
        "input_cost_per_second", "output_cost_per_second", "input_cost_per_audio_token", "output_cost_per_audio_token",
    ];
    static JsonObject _all = Load();
    static int _loading;

    static JsonObject Load()
    {
        try { return File.Exists(FilePath) ? JsonNode.Parse(File.ReadAllText(FilePath)) as JsonObject ?? [] : []; }
        catch (Exception e) { Log.Write($"prices.json: {e.Message}"); return []; }
    }

    /// <summary>Loads the prices again when they are a week old. Nothing waits for it.</summary>
    public static void Refresh()
    {
        if (File.Exists(FilePath) && File.GetLastWriteTimeUtc(FilePath) > DateTime.UtcNow.AddDays(-7) || Interlocked.Exchange(ref _loading, 1) == 1) return;
        _ = Task.Run(async () =>
        {
            try
            {
                using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(60) };
                var all = JsonNode.Parse(await http.GetStringAsync(Source)) as JsonObject ?? throw new InvalidDataException("No list");
                var slim = new JsonObject();
                foreach (var (name, entry) in all)
                {
                    if (entry is not JsonObject model || name.Contains('/') && !name.StartsWith("gemini/") && !name.StartsWith("groq/")) continue;
                    var prices = new JsonObject();
                    foreach (var key in Kept) if (model[key] is JsonValue v && v.TryGetValue(out double d) && d > 0) prices[key] = d;
                    if (prices.Count > 0) slim[name] = prices;
                }
                if (slim.Count < 50) throw new InvalidDataException("The list is too short");
                File.WriteAllText(FilePath + ".new", slim.ToJsonString());
                File.Move(FilePath + ".new", FilePath, overwrite: true);
                _all = slim;
                Log.Write($"Prices of {slim.Count} models loaded");
            }
            catch (Exception e) { Log.Write($"Prices: {e.Message}"); }
            finally { _loading = 0; }
        });
    }

    static JsonObject? Of(string model)
    {
        var name = model.StartsWith("models/") ? model[7..] : model;
        foreach (var key in new[] { name, "gemini/" + name, "groq/" + name }) if (_all[key] is JsonObject prices) return prices;
        return null;
    }
    static double? Price(JsonObject prices, string key, bool big = false) =>
        big && prices[key + "_above_100k_tokens"] is JsonValue more ? (double)more : prices[key] is JsonValue v ? (double)v : null;

    /// <summary>The dollars of one request to a chat model, null when its price is not known.</summary>
    /// <param name="input">All of the input, the cached and the newly cached part included.</param>
    /// <param name="prompt">The whole input of the request, above 100k tokens some models cost more.</param>
    /// <param name="kept">The part of written that is kept for an hour, which costs twice the input.</param>
    public static double? Chat(string model, long input, long cached, long written, long output, long prompt, long kept = 0)
    {
        if (Of(model) is not { } p || Price(p, "input_cost_per_token") is null) return null;
        bool big = prompt > 100_000;
        double fresh = Price(p, "input_cost_per_token", big) ?? 0;
        return (input - cached - written) * fresh + cached * (Price(p, "cache_read_input_token_cost", big) ?? fresh)
            + kept * 2 * fresh + (written - kept) * (Price(p, "cache_creation_input_token_cost", big) ?? fresh) + output * (Price(p, "output_cost_per_token", big) ?? 0);
    }

    /// <summary>The dollars of a recording that was written down.</summary>
    public static double? Heard(string model, double seconds) =>
        Of(model) is { } p && Price(p, "input_cost_per_second") is { } each ? seconds * each : null;

    /// <summary>The dollars of an answer of a realtime model, from the usage it reports.</summary>
    public static double? Realtime(string model, JsonNode? usage)
    {
        if (Of(model) is not { } p || usage == null) return null;
        long N(JsonNode? n) => n is JsonValue v && v.TryGetValue(out long l) ? l : 0;
        var (inside, outside) = (usage["input_token_details"], usage["output_token_details"]);
        long audioIn = N(inside?["audio_tokens"]), textIn = N(inside?["text_tokens"]), cached = N(inside?["cached_tokens"]);
        double text = Price(p, "input_cost_per_token") ?? 0;
        return textIn * text + Math.Max(0, audioIn - cached) * (Price(p, "input_cost_per_audio_token") ?? text) + Math.Min(cached, audioIn + textIn) * (Price(p, "cache_read_input_token_cost") ?? text)
            + N(outside?["text_tokens"]) * (Price(p, "output_cost_per_token") ?? 0) + N(outside?["audio_tokens"]) * (Price(p, "output_cost_per_audio_token") ?? 0);
    }

    /// <summary>The dollars of a text read aloud, by its length and how long it is to hear.</summary>
    public static double? Read(string model, string text, double seconds) =>
        Of(model) is { } p ? text.Length / 4.0 * (Price(p, "input_cost_per_token") ?? 0) + seconds * (Price(p, "output_cost_per_second") ?? 0) : null;

    /// <summary>How long an MP3 is to hear, from the bit rate of its first frame. Close enough for a price.</summary>
    public static double Mp3Seconds(byte[] mp3)
    {
        int at = 0;
        if (mp3.Length > 10 && mp3[0] == 'I' && mp3[1] == 'D' && mp3[2] == '3') at = 10 + (mp3[6] << 21 | mp3[7] << 14 | mp3[8] << 7 | mp3[9]);
        for (; at + 2 < mp3.Length; at++)
        {
            if (mp3[at] != 0xFF || (mp3[at + 1] & 0xE0) != 0xE0) continue;
            int version = mp3[at + 1] >> 3 & 3, index = mp3[at + 2] >> 4;
            int[] rates = version == 3 ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320] : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
            if (index is > 0 and < 15) return (mp3.Length - at) * 8.0 / (rates[index] * 1000);
        }
        return mp3.Length * 8.0 / 64000;
    }
}
