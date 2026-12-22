using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace DeckApp;

/// <summary>
/// Lets AI programs on this PC set up the deck over the Model Context Protocol (Streamable HTTP, answers as plain JSON).
/// Understands the version without sessions (2026-07-28) and the ones before it that start with "initialize".
/// </summary>
/// <param name="current">The config with all edits.</param>
/// <param name="change">Puts a checked proposal into the config.</param>
/// <param name="change">Applies a change and tells whether the deck shows it already, or it waits in the open editor.</param>
sealed class McpServer(Engine engine, Func<Task<Config>> current, Func<Proposal, Task<bool>> change) : IDisposable
{
    const string Newest = "2026-07-28", Secret = "mcp token", Prefix = "io.modelcontextprotocol/";
    static readonly string[] Older = ["2025-11-25", "2025-06-18", "2025-03-26"];
    const int MaxBody = 2_000_000, UnsupportedVersion = -32022;

    public static readonly string Address = $"http://localhost:{(Program.Testing ? 47616 : 47615)}/mcp";

    static readonly (string Name, string Description, Func<JsonObject> Schema)[] Tools =
    [
        ("get_guide", "How blocks, keys, actions and pages of the Stream Deck are made. Read it before the first change.", Nothing),
        ("get_setup", "The current pages with their keys, the code of the own blocks and own actions, the list of built-in blocks, images and the sensors of the PC with their values. Long code is cut.", Nothing),
        ("get_code", "The code of a block or an own action, or the scene of a page. Very long code comes as its beginning with an outline.", () => Proposal.CodeSchema),
        ("read_source", "Reads a file, web address or program once and returns what file(), web() or program() gives in the code of a block. With sensor it searches the sensors.", () => Proposal.SourceSchema),
        ("get_picture", "A picture of a page as it looks on the deck. Use it to check your work. pretend changes what the keys see of the PC, for example {\"locked\":true}, and seconds lets everything that moves run first.", () => (JsonObject)JsonNode.Parse("""
            {"type":"object","properties":{"page":{"type":"string","description":"Id of the page, default without it"},"seconds":{"type":"number","description":"0 to 120, how long moving keys run before the picture is taken"},"pretend":{"type":"object","description":"Members of pc, see the guide"},"press":{"type":"integer","description":"Number of a key that is pressed one second before the picture"}}}
            """)!),
        ("change_setup", "Changes the deck at once. New code is run first, and what does not work is reported. Keys without a page belong to the page 'default'.", () => Proposal.Schema()),
    ];

    static JsonObject Nothing() => new() { ["type"] = "object", ["additionalProperties"] = false };

    readonly SemaphoreSlim _changing = new(1);
    HttpListener? _listener;
    byte[] _token = [];

    /// <summary>Why the server does not run although it should.</summary>
    public string? Error { get; private set; }

    /// <summary>The access key that a program has to send.</summary>
    public static string Token
    {
        get
        {
            if (Secrets.Get(Secret) is { } token) return token;
            Secrets.Set(Secret, Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(32)));
            return Secrets.Get(Secret)!;
        }
    }

    public void RenewToken()
    {
        Secrets.Set(Secret, "");
        _token = Encoding.UTF8.GetBytes("Bearer " + Token);
    }

    public void Run(bool on)
    {
        if (on == (_listener != null)) return;
        Error = null;
        if (!on) { Stop(); return; }
        try
        {
            _token = Encoding.UTF8.GetBytes("Bearer " + Token);
            var listener = new HttpListener { IgnoreWriteExceptions = true };
            listener.Prefixes.Add(Address + "/"); // Windows only accepts requests whose Host is localhost
            listener.Start();
            _listener = listener;
            _ = Listen(listener);
        }
        catch (Exception e)
        {
            Log.Write($"MCP server not started: {e.Message}");
            Error = T("Die Verbindung ließ sich nicht öffnen: {0}", e.Message);
        }
    }

    void Stop()
    {
        _listener?.Close();
        _listener = null;
    }

    public void Dispose() => Stop();

    async Task Listen(HttpListener listener)
    {
        while (true)
        {
            HttpListenerContext context;
            try { context = await listener.GetContextAsync().ConfigureAwait(false); }
            catch (Exception e) when (e is HttpListenerException or ObjectDisposedException or InvalidOperationException) { return; }
            _ = Task.Run(async () =>
            {
                try { await Handle(context); }
                catch (Exception e)
                {
                    Log.Write($"MCP: {e.Message}");
                    try { context.Response.Abort(); } catch (ObjectDisposedException) { }
                }
            });
        }
    }

    async Task Handle(HttpListenerContext context)
    {
        var request = context.Request;
        if (!IPAddress.IsLoopback(request.RemoteEndPoint.Address)) { await Reply(context, 403, null); return; }
        // Web pages must not reach this server, so only pages of this PC may send an Origin.
        if (request.Headers["Origin"] is { } origin && !(Uri.TryCreate(origin, UriKind.Absolute, out var uri) && uri.IsLoopback)) { await Reply(context, 403, null); return; }
        if (!CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(request.Headers["Authorization"] ?? ""), _token))
        {
            context.Response.Headers["WWW-Authenticate"] = "Bearer";
            await Reply(context, 401, null);
            return;
        }
        if (request.HttpMethod != "POST") { context.Response.Headers["Allow"] = "POST"; await Reply(context, 405, null); return; }
        if (request.ContentLength64 > MaxBody) { await Reply(context, 413, null); return; }

        JsonObject? message;
        try
        {
            var body = new MemoryStream();
            var part = new byte[16384];
            while (await request.InputStream.ReadAsync(part) is > 0 and var read) // the length is not always told
            {
                if (body.Length + read > MaxBody) { await Reply(context, 413, null); return; }
                body.Write(part, 0, read);
            }
            message = JsonNode.Parse(body.ToArray()) as JsonObject;
        }
        catch (JsonException) { await Reply(context, 400, Failure(null, -32700, "Parse error")); return; }
        if (message?["method"] is not JsonValue named || named.GetValueKind() != JsonValueKind.String) { await Reply(context, 400, Failure(null, -32600, "Invalid request")); return; }
        if (message["id"] is not { } id) { await Reply(context, 202, null); return; } // a notification

        var method = (string)named!;
        var parameters = message["params"] as JsonObject ?? [];
        var asked = request.Headers["MCP-Protocol-Version"];
        var inBody = (parameters["_meta"] as JsonObject)?[Prefix + "protocolVersion"]?.ToString();
        bool modern = inBody != null || asked != null && !Older.Contains(asked);
        if (modern)
        {
            if (asked == null || asked != inBody) { await Reply(context, 400, Failure(id, -32020, $"Header mismatch: MCP-Protocol-Version '{asked}' does not match '{inBody}'")); return; }
            if (asked != Newest)
            {
                await Reply(context, 400, Failure(id, UnsupportedVersion, "Unsupported protocol version", new JsonObject { ["supported"] = new JsonArray([Newest, .. Older]), ["requested"] = asked }));
                return;
            }
            if (request.Headers["Mcp-Method"] != method) { await Reply(context, 400, Failure(id, -32020, "Header mismatch: Mcp-Method does not match the method")); return; }
            if (method == "tools/call" && Plain(request.Headers["Mcp-Name"]) != parameters["name"]?.ToString()) { await Reply(context, 400, Failure(id, -32020, "Header mismatch: Mcp-Name does not match the name")); return; }
        }

        JsonObject? result;
        switch (method)
        {
            case "server/discover":
                result = About();
                result["supportedVersions"] = new JsonArray([Newest, .. Older]);
                break;
            case "initialize" when !modern:
                result = About();
                var wanted = parameters["protocolVersion"]?.ToString();
                result["protocolVersion"] = Older.Contains(wanted) ? wanted : Older[0];
                result["serverInfo"] = Info();
                _client = NameOf(parameters["clientInfo"]) ?? _client;
                break;
            case "ping" when !modern: result = []; break;
            case "tools/list":
                result = new JsonObject { ["tools"] = new JsonArray([.. Tools.Select(t => new JsonObject { ["name"] = t.Name, ["description"] = t.Description, ["inputSchema"] = t.Schema() })]) };
                break;
            case "tools/call":
                var name = parameters["name"]?.ToString() ?? "";
                if (!Tools.Any(t => t.Name == name)) { await Reply(context, modern ? 400 : 200, Failure(id, -32602, $"Unknown tool: {name}")); return; }
                result = await Call(name, parameters["arguments"] as JsonObject ?? [], NameOf((parameters["_meta"] as JsonObject)?[Prefix + "clientInfo"]) ?? _client);
                break;
            default: await Reply(context, modern ? 404 : 200, Failure(id, -32601, "Method not found")); return;
        }
        if (modern)
        {
            result["resultType"] = "complete";
            if (method != "tools/call") (result["ttlMs"], result["cacheScope"]) = (60000, "private");
        }
        await Reply(context, 200, new JsonObject { ["jsonrpc"] = "2.0", ["id"] = id.DeepClone(), ["result"] = result });
    }

    /// <summary>The program that connected last. The older protocol versions tell the name only once.</summary>
    volatile string _client = "MCP";
    static string? NameOf(JsonNode? client)
    {
        var name = ((client as JsonObject)?["title"] ?? (client as JsonObject)?["name"])?.ToString().Trim() ?? "";
        return name == "" ? null : name == "claude-code" ? "Claude Code" : name.Length > 40 ? name[..40] : name;
    }

    static JsonObject Info() => new() { ["name"] = "deck-app", ["title"] = "Decky", ["version"] = AppUpdate.Name };
    static JsonObject About() => new()
    {
        ["capabilities"] = new JsonObject { ["tools"] = new JsonObject() },
        ["_meta"] = new JsonObject { [Prefix + "serverInfo"] = Info() },
        ["instructions"] = "Sets up the Stream Deck of the user. Start with get_guide and get_setup. Changes are live at once, so change only what the user asked for.",
    };

    /// <param name="by">The program that asks, its name is shown on everything it makes.</param>
    async Task<JsonObject> Call(string name, JsonObject input, string by)
    {
        string text;
        JsonObject? picture = null;
        bool failed = false;
        try
        {
            switch (name)
            {
                case "get_guide": text = Proposal.Guide; break;
                case "get_setup": text = Proposal.Describe(await current(), engine); break;
                case "read_source": text = Proposal.SourceOf(input) is var (kind, where) ? await Proposal.Look(kind, where, engine) : ""; break;
                case "get_code": text = Proposal.CodeOf(await current(), input); break;
                case "get_picture":
                    var png = await engine.Picture(await current(), input["page"]?.ToString() ?? Config.DefaultPage, input["pretend"] as JsonObject, input["seconds"] is { } seconds ? Math.Clamp(seconds.GetValue<double>(), 0, 120) : null, input["press"]?.GetValue<int>() ?? 0);
                    picture = new JsonObject { ["type"] = "image", ["data"] = Convert.ToBase64String(png), ["mimeType"] = "image/png" };
                    text = "The keys from left to right, row by row.";
                    break;
                default:
                    await _changing.WaitAsync();
                    try
                    {
                        var proposal = Proposal.Parse(input, by);
                        if (proposal.Settings.Count > 0) throw new InvalidDataException("Settings can only be changed in the app");
                        foreach (var key in proposal.Keys) key.Page ??= Config.DefaultPage;
                        var report = await proposal.Check(await current(), Config.DefaultPage, engine, engine.Read);
                        bool shown = await change(proposal);
                        Log.Write($"Changed over MCP by {by}");
                        text = (shown ? $"Done, the deck shows it now.\n{report}" : $"Done. The editor is open, so the change waits there until the user saves it.\n{report}").Trim();
                    }
                    finally { _changing.Release(); }
                    break;
            }
        }
        catch (Exception e) { (text, failed) = (e.Message, true); }
        var content = new JsonArray(new JsonObject { ["type"] = "text", ["text"] = text });
        if (picture != null) content.Add(picture);
        return new JsonObject { ["content"] = content, ["isError"] = failed };
    }

    /// <summary>Header values outside of ASCII arrive as =?base64?…?=.</summary>
    static string? Plain(string? header)
    {
        if (header == null || !header.StartsWith("=?base64?") || !header.EndsWith("?=") || header.Length < 11) return header;
        try { return Encoding.UTF8.GetString(Convert.FromBase64String(header[9..^2])); }
        catch (FormatException) { return null; }
    }

    static JsonObject Failure(JsonNode? id, int code, string text, JsonObject? data = null)
    {
        var error = new JsonObject { ["code"] = code, ["message"] = text };
        if (data != null) error["data"] = data;
        return new JsonObject { ["jsonrpc"] = "2.0", ["id"] = id?.DeepClone(), ["error"] = error };
    }

    static async Task Reply(HttpListenerContext context, int status, JsonObject? body)
    {
        var response = context.Response;
        response.StatusCode = status;
        if (body != null)
        {
            var bytes = Encoding.UTF8.GetBytes(body.ToJsonString());
            response.ContentType = "application/json";
            response.ContentLength64 = bytes.Length;
            await response.OutputStream.WriteAsync(bytes);
        }
        response.Close();
    }
}
