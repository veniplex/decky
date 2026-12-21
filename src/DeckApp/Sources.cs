using System.Collections.Concurrent;
using System.Text.Json;

namespace DeckApp;

/// <summary>Reads web addresses, files and programs for the keys in the background and keeps the answers, so a slow source never holds up the deck.</summary>
sealed class Sources
{
    /// <summary>Text is JSON. Waiting tells that a newer answer is on its way.</summary>
    public sealed record Answer(string? Text, string? Error, bool Waiting);
    sealed record Entry(string? Text, string? Error, long At);

    const int Most = 500, FastestWeb = 5, RetryAfterError = 15;
    readonly ConcurrentDictionary<(string Kind, string Place), Entry> _last = new();
    readonly ConcurrentDictionary<(string, string), bool> _busy = new();

    /// <summary>An answer arrived that a key waits for.</summary>
    public event Action? Arrived;
    public bool Busy => !_busy.IsEmpty;

    /// <param name="kind">"web", "file" or "program" for values, with "Text" at the end for the plain text.</param>
    /// <param name="seconds">How old an answer may be.</param>
    public Answer Get(string kind, string place, double seconds)
    {
        var key = (kind, place);
        var last = _last.GetValueOrDefault(key);
        double oldest = Math.Max(kind.StartsWith("web") ? FastestWeb : 1, last?.Error != null ? Math.Min(seconds, RetryAfterError) : seconds) * 1000 - 200;
        if (last != null && Environment.TickCount64 - last.At < oldest) return new(last.Text, last.Error, false);
        if (_busy.TryAdd(key, true))
            Task.Run(async () =>
            {
                if (_last.Count > Most) _last.Clear();
                try { _last[key] = new(await Read(kind, place), null, Environment.TickCount64); }
                catch (Exception e)
                {
                    var text = Explain(e);
                    if (text != last?.Error) Log.Write($"{kind} {(kind.StartsWith("web") ? place.Split('?', '#')[0] : place)}: {text}"); // what follows the ? can hold a key
                    _last[key] = new(null, text, Environment.TickCount64);
                }
                _busy.TryRemove(key, out _);
                Arrived?.Invoke();
            });
        return new(last?.Text, last?.Error, true);
    }

    /// <summary>Reads once. The result is JSON: with its own structure if the source has one, otherwise names and values.</summary>
    public static async Task<string> Read(string kind, string place)
    {
        if (string.IsNullOrWhiteSpace(place)) throw new InvalidDataException(T("Es fehlt, was gelesen werden soll."));
        bool plain = kind.EndsWith("Text");
        var text = (plain ? kind[..^4] : kind) switch
        {
            "web" => await SourceReader.ReadWeb(place),
            "file" => SourceReader.ReadFile(SourceReader.PickFile(place)),
            "program" => await SourceReader.ReadProgram(place),
            _ => throw new InvalidDataException($"Unknown source '{kind}'"),
        };
        return plain ? JsonSerializer.Serialize(text) : Values(text);
    }

    static string Values(string text)
    {
        try { using var json = JsonDocument.Parse(text); return text; }
        catch (JsonException) { }
        var found = SourceReader.Parse(text);
        if (found is [{ Id: "Text" } only]) return JsonSerializer.Serialize(only.Number ?? (object)only.Text);
        var values = new Dictionary<string, object>();
        foreach (var reading in found) values[reading.Id] = reading.Number ?? (object)reading.Text;
        return JsonSerializer.Serialize(values);
    }

    /// <summary>The usual failures in the user's language.</summary>
    public static string Explain(Exception e) => e switch
    {
        System.ComponentModel.Win32Exception => T("Das Programm ließ sich nicht starten. Stimmt der Name?"),
        HttpRequestException { StatusCode: { } code } => T("Die Adresse antwortet mit Fehler {0}.", (int)code),
        HttpRequestException => T("Die Adresse ist nicht erreichbar."),
        TaskCanceledException => T("Die Adresse hat nach 10 Sekunden nicht geantwortet."),
        _ when e.InnerException is { } inner => Explain(inner),
        _ => e.Message,
    };
}
