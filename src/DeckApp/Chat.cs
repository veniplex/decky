using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace DeckApp;

/// <summary>Input is null when the model sent broken JSON.</summary>
sealed record ToolCall(string Id, string Name, JsonObject? Input);
sealed record Tool(string Name, string Description, JsonObject Schema);

/// <summary>The AI service chosen in the settings.</summary>
sealed record Provider(string Kind, string Address, string? Key)
{
    /// <summary>A stand-in for the service that streams, only for tests.</summary>
    static readonly string? Test = Environment.GetEnvironmentVariable("DECKAPP_TEST") == "1" ? Environment.GetEnvironmentVariable("DECKAPP_AI") : null;

    public static Provider Of(Settings settings) => Of(settings.AiProvider, settings.AiAddress);

    public static Provider Of(string kind, string? ownAddress)
    {
        var address = kind switch
        {
            "anthropic" => Test ?? "https://api.anthropic.com/v1",
            "openai" => "https://api.openai.com/v1",
            "google" => "https://generativelanguage.googleapis.com/v1beta/openai",
            "groq" => "https://api.groq.com/openai/v1", // only for speech
            _ => ownAddress?.Trim().TrimEnd('/') ?? "",
        };
        return new Provider(kind, address, Secrets.Get(SecretOf(kind, address)));
    }

    /// <summary>The key belongs to the address, so it is never sent to another one.</summary>
    public string Secret => SecretOf(Kind, Address);
    static string SecretOf(string kind, string address) => kind == "other" ? "ai " + address : "ai " + kind;

    public bool Ready => Kind == "other" ? Uri.TryCreate(Address, UriKind.Absolute, out var uri) && uri.Scheme is "https" or "http" : Key != null;

    // Redirects are not followed, because the key must not travel to another host.
    static readonly HttpClient Http = new(new HttpClientHandler { AllowAutoRedirect = false }) { Timeout = TimeSpan.FromMinutes(5) };

    public async Task<List<string>> Models(CancellationToken stop)
    {
        var answer = await Send(HttpMethod.Get, Kind == "anthropic" ? "models?limit=1000" : "models", null, stop);
        return answer["data"]!.AsArray().Select(m => ((string)m!["id"]!).Replace("models/", "")).Distinct().Order().ToList();
    }

    public async Task<JsonNode> Send(HttpMethod method, string path, JsonObject? body, CancellationToken stop) =>
        JsonNode.Parse(System.Text.Encoding.UTF8.GetString(await Raw(method, path, body == null ? null : () => JsonContent.Create(body), stop))) ?? throw new InvalidDataException(T("Die Antwort der KI ist leer."));

    /// <param name="content">Makes the body, again for every attempt.</param>
    public async Task<byte[]> Raw(HttpMethod method, string path, Func<HttpContent>? content, CancellationToken stop)
    {
        using var response = await Open(method, path, content, HttpCompletionOption.ResponseContentRead, stop);
        return await response.Content.ReadAsByteArrayAsync(stop);
    }

    /// <summary>Sends a request and gives every event of the answer to the caller as it comes in.</summary>
    public async Task Stream(string path, JsonObject body, Action<JsonObject> take, CancellationToken stop)
    {
        using var late = CancellationTokenSource.CreateLinkedTokenSource(stop);
        late.CancelAfter(TimeSpan.FromMinutes(5)); // for the next sign of life, not for the whole answer
        try
        {
            using var response = await Open(HttpMethod.Post, path, () => JsonContent.Create(body), HttpCompletionOption.ResponseHeadersRead, late.Token);
            using var reader = new StreamReader(await response.Content.ReadAsStreamAsync(late.Token), System.Text.Encoding.UTF8);
            while (await reader.ReadLineAsync(late.Token) is { } line)
            {
                late.CancelAfter(TimeSpan.FromMinutes(5));
                if (line.StartsWith("data:") && line[5..].Trim() is { Length: > 0 } data && data != "[DONE]" && JsonNode.Parse(data) is JsonObject item) take(item);
            }
        }
        catch (IOException e) { throw new HttpRequestException(e.Message, e); } // the connection broke off
    }

    async Task<HttpResponseMessage> Open(HttpMethod method, string path, Func<HttpContent>? content, HttpCompletionOption until, CancellationToken stop)
    {
        for (int attempt = 0; ; attempt++)
        {
            using var request = new HttpRequestMessage(method, $"{Address}/{path}");
            if (Kind == "anthropic")
            {
                request.Headers.TryAddWithoutValidation("x-api-key", Key);
                request.Headers.Add("anthropic-version", "2023-06-01");
            }
            else if (Key != null) request.Headers.TryAddWithoutValidation("Authorization", $"Bearer {Key}");
            request.Content = content?.Invoke();
            var response = await Http.SendAsync(request, until, stop);
            if (response.IsSuccessStatusCode) return response;
            using var failed = response;
            var text = await response.Content.ReadAsStringAsync(stop);
            if (attempt < 2 && (response.StatusCode == HttpStatusCode.TooManyRequests || (int)response.StatusCode >= 500))
            {
                var wait = response.Headers.RetryAfter?.Delta ?? TimeSpan.FromSeconds(2 << attempt);
                if (wait <= TimeSpan.FromSeconds(20)) { await Task.Delay(wait, stop); continue; }
            }
            throw new InvalidDataException(Explain(response.StatusCode, text));
        }
    }

    static string Explain(HttpStatusCode code, string text)
    {
        string? detail = null;
        try
        {
            var json = JsonNode.Parse(text);
            if (json is JsonArray { Count: > 0 } list) json = list[0];
            detail = (json as JsonObject)?["error"] switch { JsonObject error => error["message"]?.ToString(), JsonValue value => value.ToString(), _ => null };
        }
        catch (JsonException) { }
        var reason = code switch
        {
            HttpStatusCode.Unauthorized => T("Der API-Schlüssel wird nicht angenommen."),
            HttpStatusCode.NotFound => T("Das Modell oder die Adresse gibt es dort nicht."),
            HttpStatusCode.TooManyRequests => T("Der Anbieter lässt gerade keine weiteren Anfragen zu, oder dein Guthaben ist leer."),
            >= HttpStatusCode.InternalServerError => T("Der Anbieter hat gerade eine Störung. Versuch es gleich noch einmal."),
            _ => T("Der Anbieter hat die Anfrage abgelehnt (Fehler {0}).", (int)code),
        };
        return detail is { Length: > 0 } ? $"{reason} {T("Er schreibt:")} {(detail.Length > 300 ? detail[..300] + "…" : detail)}" : reason;
    }
}

/// <summary>Input counts everything that was sent, Cached is the part of it the service still knew, which costs less. Dollars is an estimate, null when the price is not known.</summary>
/// <param name="Model">Which model it was, see Usage.</param>
/// <param name="Kind">chat, heard for one that writes down what is said, or voice for one that speaks.</param>
/// <param name="Heard">Seconds of sound it listened to.</param>
/// <param name="Spoken">Seconds of sound it made.</param>
sealed record Tokens(long Input, long Cached, long Output, double? Dollars = 0, string Model = "", string Kind = "chat", double Heard = 0, double Spoken = 0);

/// <summary>What the AI does right now: think, text or the name of the tool it writes the input for. Text is what it says so far, lines counts the input.</summary>
sealed record Progress(string What, string Text = "", int Lines = 0);

/// <summary>
/// One conversation with tools. The services differ in how they write it down: Anthropic Messages, OpenAI Responses
/// and, for Google and others, Chat Completions. Answers go back into the history exactly as they came.
/// </summary>
sealed class Chat(Provider provider, string model, string system, List<Tool> tools)
{
    const int MaxTokens = 64000; // thinking counts too, and a big change is long. Every Claude of now writes that much
    /// <summary>In a spoken conversation the answer has to come soon, so the AI thinks less.</summary>
    public bool Quick;
    /// <summary>Only one request: the service need not remember it for a next one, which would cost more.</summary>
    public bool Once;
    /// <summary>Hears what every request costs, as soon as the service tells it.</summary>
    public Action<Tokens>? Used;
    static long Number(JsonNode? node) => node is JsonValue v && v.TryGetValue(out long n) ? n : 0;
    long _prompt;
    void Count(long input, long cached, long written, long output, long kept = 0)
    {
        if (input > 0) _prompt = input;
        Used?.Invoke(new(input, cached, output, Prices.Chat(model, input, cached, written, output, _prompt, kept), model));
    }
    string _said = "";
    /// <summary>Keeps what the AI said so far when the user interrupts it, so both know of it. Gives false when there was nothing yet.</summary>
    public bool Cut()
    {
        if (_said.Trim() is not { Length: > 0 } said) return false;
        _history.Add(new JsonObject { ["role"] = "assistant", ["content"] = said + " … (interrupted by the user)" });
        _said = "";
        return true;
    }
    readonly JsonArray _history = [];

    /// <summary>A way back to this point, for a request that failed halfway.</summary>
    public Action Mark()
    {
        int count = _history.Count;
        return () => { while (_history.Count > count) _history.RemoveAt(_history.Count - 1); };
    }

    public bool Empty => _history.Count == 0;

    public void Say(string text) => _history.Add(new JsonObject { ["role"] = "user", ["content"] = text });

    public void Answer(List<(ToolCall Call, string Text, bool Failed)> results)
    {
        if (provider.Kind == "anthropic") // all results belong into one message
            _history.Add(new JsonObject { ["role"] = "user", ["content"] = new JsonArray([.. results.Select(r => new JsonObject { ["type"] = "tool_result", ["tool_use_id"] = r.Call.Id, ["content"] = r.Text, ["is_error"] = r.Failed })]) });
        else foreach (var (call, text, _) in results)
            _history.Add(provider.Kind == "openai"
                ? new JsonObject { ["type"] = "function_call_output", ["call_id"] = call.Id, ["output"] = text }
                : new JsonObject { ["role"] = "tool", ["tool_call_id"] = call.Id, ["content"] = text });
    }

    /// <param name="work">Hears what the AI does. Only Anthropic and OpenAI tell, the others just think until they are done.</param>
    public async Task<(string Text, List<ToolCall> Calls)> Next(CancellationToken stop, Action<Progress>? work = null)
    {
        _said = "";
        var answer = await Ask(now => { _said = now.What == "text" ? now.Text : ""; work?.Invoke(now); }, stop);
        _said = "";
        return answer;
    }
    Task<(string Text, List<ToolCall> Calls)> Ask(Action<Progress> work, CancellationToken stop) => provider.Kind switch
    {
        "anthropic" => NextMessage(work, stop),
        "openai" => NextResponse(work, stop),
        _ => NextCompletion(stop),
    };

    async Task<(string, List<ToolCall>)> NextMessage(Action<Progress>? work, CancellationToken stop)
    {
        var content = new JsonArray();
        var inputs = new Dictionary<int, System.Text.StringBuilder>();
        var broken = new HashSet<string>(); // calls whose input is no JSON
        string? end = null;
        int lines = 0;
        long written = 0;
        // The service remembers the rules and tools on their own and the conversation up to here, so only what is new costs the full price.
        // For an hour, because people try a change on the deck before they write again, and five minutes are over soon.
        JsonObject Keep() => new() { ["type"] = "ephemeral", ["ttl"] = "1h" };
        var rules = new JsonObject { ["type"] = "text", ["text"] = system };
        if (!Once) rules["cache_control"] = Keep();
        var body = new JsonObject
        {
            ["stream"] = true,
            ["model"] = model, ["max_tokens"] = MaxTokens, ["system"] = new JsonArray(rules), ["messages"] = _history.DeepClone(),
            ["tools"] = new JsonArray([.. tools.Select(t => new JsonObject { ["name"] = t.Name, ["description"] = t.Description, ["input_schema"] = t.Schema.DeepClone(), ["eager_input_streaming"] = true })]),
        };
        if (!Once) body["cache_control"] = Keep();
        await provider.Stream("messages", Hurry("output_config", body), item =>
        {
            int at = (int?)item["index"] ?? 0;
            switch ((string?)item["type"])
            {
                case "message_start":
                    if ((item["message"] as JsonObject)?["usage"] is not JsonObject sent) break;
                    long known = Number(sent["cache_read_input_tokens"]); // is not part of input_tokens
                    long writes = Number(sent["cache_creation_input_tokens"]);
                    Count(Number(sent["input_tokens"]) + writes + known, known, writes, 0, Number((sent["cache_creation"] as JsonObject)?["ephemeral_1h_input_tokens"]));
                    break;
                case "content_block_start": // the blocks come one after the other and are put together again as they were
                    while (content.Count <= at) content.Add(null);
                    content[at] = item["content_block"]!.DeepClone();
                    lines = 0;
                    work?.Invoke((string?)content[at]!["type"] switch { "text" => new("text"), "tool_use" => new((string)content[at]!["name"]!), _ => new("think") });
                    break;
                case "content_block_delta":
                    var (block, delta) = (content[at]!, item["delta"]!);
                    switch ((string?)delta["type"])
                    {
                        case "text_delta": block["text"] = (string?)block["text"] + (string?)delta["text"]; work?.Invoke(new("text", (string)block["text"]!)); break;
                        case "thinking_delta": block["thinking"] = (string?)block["thinking"] + (string?)delta["thinking"]; break;
                        case "signature_delta": block["signature"] = (string?)block["signature"] + (string?)delta["signature"]; break;
                        case "input_json_delta":
                            var part = (string?)delta["partial_json"] ?? "";
                            if (!inputs.TryGetValue(at, out var input)) inputs[at] = input = new();
                            input.Append(part);
                            lines += LinesIn(part);
                            work?.Invoke(new((string)block["name"]!, Lines: lines));
                            break;
                    }
                    break;
                case "content_block_stop":
                    if (inputs.Remove(at, out var whole)) { if (Read(whole.ToString()) is { } json) content[at]!["input"] = json; else broken.Add((string)content[at]!["id"]!); }
                    break;
                case "message_delta": end = (string?)item["delta"]?["stop_reason"] ?? end; written = Math.Max(written, Number((item["usage"] as JsonObject)?["output_tokens"])); break;
                case "error": throw new InvalidDataException($"{T("Der Anbieter hat gerade eine Störung. Versuch es gleich noch einmal.")} {item["error"]?["message"]}".Trim());
            }
        }, stop);
        Count(0, 0, 0, written);
        if (end == null) throw new HttpRequestException("The answer broke off");
        CheckEnd(end);
        _history.Add(new JsonObject { ["role"] = "assistant", ["content"] = content.DeepClone() });
        return (string.Concat(content.Where(b => (string?)b!["type"] == "text").Select(b => (string)b!["text"]!)),
            content.Where(b => (string?)b!["type"] == "tool_use").Select(b => new ToolCall((string)b!["id"]!, (string)b["name"]!, broken.Contains((string)b["id"]!) ? null : b["input"]?.DeepClone() as JsonObject)).ToList());
    }

    async Task<(string, List<ToolCall>)> NextResponse(Action<Progress>? work, CancellationToken stop)
    {
        JsonObject? answer = null;
        var said = new System.Text.StringBuilder();
        string tool = "";
        int lines = 0;
        await provider.Stream("responses", Hurry("reasoning", new JsonObject
        {
            ["stream"] = true,
            // Nothing is stored at the provider, so the reasoning comes along encrypted.
            ["model"] = model, ["instructions"] = system, ["input"] = _history.DeepClone(), ["store"] = false, ["include"] = new JsonArray("reasoning.encrypted_content"),
            ["tools"] = new JsonArray([.. tools.Select(t => new JsonObject { ["type"] = "function", ["name"] = t.Name, ["description"] = t.Description, ["parameters"] = t.Schema.DeepClone(), ["strict"] = false })]),
        }), item =>
        {
            switch ((string?)item["type"])
            {
                case "response.output_item.added":
                    lines = 0;
                    tool = (string?)item["item"]?["name"] ?? "";
                    work?.Invoke((string?)item["item"]?["type"] switch { "function_call" => new(tool), "message" => new("text"), _ => new("think") });
                    break;
                case "response.output_text.delta": said.Append((string?)item["delta"]); work?.Invoke(new("text", said.ToString())); break;
                case "response.function_call_arguments.delta": lines += LinesIn((string?)item["delta"] ?? ""); work?.Invoke(new(tool, Lines: lines)); break;
                case "response.completed" or "response.incomplete": answer = item["response"] as JsonObject; break;
                case "response.failed" or "error": throw new InvalidDataException($"{T("Der Anbieter hat gerade eine Störung. Versuch es gleich noch einmal.")} {item["response"]?["error"]?["message"] ?? item["message"]}".Trim());
            }
        }, stop);
        if (answer == null) throw new HttpRequestException("The answer broke off");
        if (answer["usage"] is JsonObject used) Count(Number(used["input_tokens"]), Number((used["input_tokens_details"] as JsonObject)?["cached_tokens"]), 0, Number(used["output_tokens"]));
        CheckEnd((string?)(answer["incomplete_details"] as JsonObject)?["reason"]);
        var output = answer["output"]!.AsArray();
        foreach (var item in output) _history.Add(item!.DeepClone());
        return (string.Concat(output.Where(i => (string?)i!["type"] == "message").SelectMany(i => i!["content"]!.AsArray()).Select(c => (string?)c!["text"] ?? (string?)c["refusal"])),
            output.Where(i => (string?)i!["type"] == "function_call").Select(i => new ToolCall((string)i!["call_id"]!, (string)i["name"]!, Read((string?)i["arguments"]))).ToList());
    }

    async Task<(string, List<ToolCall>)> NextCompletion(CancellationToken stop)
    {
        var messages = _history.DeepClone().AsArray();
        messages.Insert(0, new JsonObject { ["role"] = "system", ["content"] = system });
        var answer = await provider.Send(HttpMethod.Post, "chat/completions", new JsonObject
        {
            ["model"] = model, ["messages"] = messages,
            ["tools"] = new JsonArray([.. tools.Select(t => new JsonObject { ["type"] = "function", ["function"] = new JsonObject { ["name"] = t.Name, ["description"] = t.Description, ["parameters"] = t.Schema.DeepClone() } })]),
        }, stop);
        if (answer["usage"] is JsonObject used) Count(Number(used["prompt_tokens"]), Number((used["prompt_tokens_details"] as JsonObject)?["cached_tokens"]), 0, Number(used["completion_tokens"]));
        var choice = answer["choices"]![0]!;
        CheckEnd((string?)choice["finish_reason"]);
        var message = choice["message"]!;
        _history.Add(message.DeepClone());
        return ((string?)message["content"] ?? "",
            (message["tool_calls"] as JsonArray ?? []).Select(c => new ToolCall((string)c!["id"]!, (string)c["function"]!["name"]!, Read((string?)c["function"]!["arguments"]))).ToList());
    }

    JsonObject Hurry(string setting, JsonObject body)
    {
        if (Quick && System.Text.RegularExpressions.Regex.IsMatch(model, "^(claude-(opus|sonnet|fable)-5|claude-haiku-5-|gpt-5)")) body[setting] = new JsonObject { ["effort"] = "low" };
        return body;
    }

    static void CheckEnd(string? reason)
    {
        if (reason is "max_tokens" or "max_output_tokens" or "length") throw new InvalidDataException(T("Die Antwort der KI war zu lang. Versuch es mit einem kleineren Wunsch."));
        if (reason is "refusal" or "content_filter") throw new InvalidDataException(T("Die KI hat diesen Wunsch abgelehnt."));
    }

    /// <summary>The line breaks in a part of JSON that is still being written.</summary>
    static int LinesIn(string part) => (part.Length - part.Replace("\\n", "").Length) / 2;

    static JsonObject? Read(string? arguments)
    {
        try { return JsonNode.Parse(arguments ?? "") as JsonObject; }
        catch (JsonException) { return null; }
    }
}
