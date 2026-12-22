using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Schema;
using System.Text.Json.Serialization;
using System.Text.Json.Serialization.Metadata;
using System.Text.RegularExpressions;

namespace DeckApp;

/// <summary>Replaces a part of existing code. Old must occur exactly once.</summary>
sealed class CodeEdit
{
    public string Old { get; set; } = "";
    public string New { get; set; } = "";
}

sealed class OptionChange
{
    public string Name { get; set; } = "";
    /// <summary>As text: a word, a number, true, false or null.</summary>
    public string Value { get; set; } = "";
}

sealed class KeyChange
{
    public int Number { get; set; }
    /// <summary>Id of the page, empty for the standard page.</summary>
    public string? Page { get; set; }
    /// <summary>The block that the key shows. Without it the key is emptied.</summary>
    public string? Block { get; set; }
    /// <summary>The options that differ from the block.</summary>
    public List<OptionChange>? Options { get; set; }
    /// <summary>Own actions instead of those in the block. An empty list does nothing.</summary>
    public List<Step>? Press { get; set; }
    public List<Step>? Hold { get; set; }
    public List<Step>? Double { get; set; }
    /// <summary>For a dial: what a step to the left or right does, and a tap on its part of the touch strip.</summary>
    public List<Step>? Left { get; set; }
    public List<Step>? Right { get; set; }
    public List<Step>? Tap { get; set; }
    /// <summary>The design of a built-in key, one of Library.Styles.</summary>
    public string? Style { get; set; }
}

sealed class BlockChange
{
    public string Id { get; set; } = "";
    /// <summary>The whole code. Without code, copy and edits the block is deleted.</summary>
    public string? Code { get; set; }
    /// <summary>Instead of code: id of one of the same kind, own or built-in, that this one becomes a copy of. Edits then change the copy.</summary>
    public string? Copy { get; set; }
    public List<CodeEdit>? Edits { get; set; }
}

sealed class PageChange
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public Trigger When { get; set; } = new();
    /// <summary>Null keeps the scene that the page has, an empty text takes it away.</summary>
    public string? Scene { get; set; }
}

/// <summary>Changes made by an AI. All of it is code, as the user could have written them.</summary>
sealed partial class Proposal
{
    public List<PageChange> Pages { get; set; } = [];
    public List<KeyChange> Keys { get; set; } = [];
    public List<BlockChange> Blocks { get; set; } = [];
    /// <summary>Own actions, with an id that starts with "act".</summary>
    public List<BlockChange> Actions { get; set; } = [];
    /// <summary>Own situations, with an id that starts with "sit", or the id of a built-in one to replace it.</summary>
    public List<BlockChange> Situations { get; set; } = [];
    /// <summary>Settings of the app, see Allowed. Only Decky can change them, not programs that are connected.</summary>
    public List<OptionChange> Settings { get; set; } = [];
    /// <summary>Who made it and when, see KeyConfig. Set by the app.</summary>
    public string? By { get; set; }
    public string? At { get; set; }

    /// <summary>Unknown names are refused, so a misspelled setting is not lost silently.</summary>
    static readonly JsonSerializerOptions Strict = new(JsonSerializerDefaults.Web) { RespectNullableAnnotations = true, UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow };
    static readonly JsonSerializerOptions ForSchema = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase, TypeInfoResolver = new DefaultJsonTypeInfoResolver() };
    static readonly JsonSerializerOptions ForReading = new(JsonSerializerDefaults.Web) { DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    static string? _guide;
    public static string Guide => _guide ??= File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "assets", "ai-guide.md"));

    public static Proposal Parse(JsonNode input, string by)
    {
        try
        {
            var proposal = input.Deserialize<Proposal>(Strict)!;
            (proposal.By, proposal.At) = (by, DateTime.Now.ToString("yyyy-MM-ddTHH:mm"));
            return proposal;
        }
        catch (JsonException e) { throw new InvalidDataException(e.Message); }
    }

    /// <summary>JSON schema with plain types only, because not every provider understands more.</summary>
    /// <param name="settings">Whether settings can be changed too.</param>
    public static JsonObject Schema(bool settings = false)
    {
        var schema = (JsonObject)ForSchema.GetJsonSchemaAsNode(typeof(Proposal), new()
        {
            TreatNullObliviousAsNonNullable = true,
            TransformSchemaNode = (_, node) =>
            {
                if (node is not JsonObject part) return node;
                if (part["type"] is JsonArray types) part["type"] = types.Select(t => (string)t!).First(t => t != "null");
                part.Remove("default");
                return part;
            },
        });
        Inline(schema, schema);
        Forget(schema);
        var parts = (JsonObject)schema["properties"]!;
        if (settings) parts["settings"]!["description"] = $"Settings of the app. The names and their values: {string.Join("; ", Allowed.Select(a => $"{a.Key}: {a.Value.Values}"))}";
        else parts.Remove("settings");
        return schema;
    }

    /// <summary>The app fills in itself who made something and when.</summary>
    static void Forget(JsonNode? node)
    {
        if (node is JsonArray list) foreach (var item in list) Forget(item);
        if (node is not JsonObject part) return;
        if (part["properties"] is JsonObject members) { members.Remove("by"); members.Remove("at"); }
        foreach (var (_, value) in part) Forget(value);
    }

    /// <summary>Replaces references like "#/properties/keys" with what they point to.</summary>
    static void Inline(JsonNode node, JsonNode root)
    {
        if (node is JsonArray list) { foreach (var item in list) if (item != null) Inline(item, root); }
        else if (node is JsonObject part)
            foreach (var (name, value) in part.ToList())
            {
                if (value is JsonObject { Count: 1 } link && link["$ref"] is { } target)
                    part[name] = ((string)target!).Split('/').Skip(1).Aggregate(root, (at, step) => at[step]!).DeepClone();
                else if (value != null) Inline(value, root);
            }
    }

    static bool IsBool(Config _, JsonElement value) => value.ValueKind is JsonValueKind.True or JsonValueKind.False;
    static bool IsWord(JsonElement value, IEnumerable<string> words) => value.ValueKind == JsonValueKind.String && words.Contains(value.GetString());
    static bool IsRest(Config config, JsonElement value, params string[] words) => IsWord(value, words.Concat(config.Pages.Select(p => "page:" + p.Id)));
    /// <summary>What Decky may set. Keys, providers, access for other programs and whether Decky asks first stay with the user. The page has the same list, see pilot.js.</summary>
    static readonly Dictionary<string, (string Values, Func<Config, JsonElement, bool> Fits)> Allowed = new()
    {
        ["style"] = ("the design of the built-in keys in the catalog, which new keys get: " + string.Join(", ", Library.Styles), (_, v) => IsWord(v, Library.Styles)),
        ["theme"] = ("system, light or dark", (_, v) => IsWord(v, ["system", "light", "dark"])),
        ["icon"] = ("the icon of the app in the taskbar, tray, notifications and window: color (violet, the usual one), system (fits the taskbar), white or black", (_, v) => IsWord(v, ["system", "white", "black", "color"])),
        ["language"] = ($"language of the app, one of {string.Join(", ", Texts.Languages.Select(l => l.Id))}", (_, v) => IsWord(v, Texts.Languages.Select(l => l.Id))),
        ["name"] = ("what the user wants to be called", (_, v) => v.ValueKind == JsonValueKind.String && v.GetString()!.Length <= 40),
        ["place"] = ("the city of the user for the weather, such as Hamburg. Empty takes the city of the time zone", (_, v) => v.ValueKind == JsonValueKind.String && v.GetString()!.Length <= 100),
        ["zone"] = ("a time zone such as Europe/Berlin. Empty takes the one of Windows", (_, v) => v.ValueKind == JsonValueKind.String && (v.GetString() == "" || Clock.Find(v.GetString()) != null)),
        ["hours"] = ("how times are written: system, 24 or 12", (_, v) => IsWord(v, ["system", "24", "12"])),
        ["dates"] = ("how dates are written: system, " + string.Join(", ", Clock.DateStyles), (_, v) => IsWord(v, ["system", .. Clock.DateStyles])),
        ["hideOnClose"] = ("true or false, the app runs on in the background when its window is closed", IsBool),
        ["brightness"] = ("5 to 100, percent of the deck", (_, v) => v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out int n) && n is >= 5 and <= 100),
        ["asleep"] = ("what the deck shows while the PC sleeps: same, or page: and the id of a page", (c, v) => IsRest(c, v, "same")),
        ["quit"] = ("what the deck shows once the app is closed: logo, or page: and the id of a page", (c, v) => IsRest(c, v, "logo")),
        ["off"] = ("what it shows when the PC shuts down: logo, or page: and the id of a page", (c, v) => IsRest(c, v, "logo")),
        ["aiIdeas"] = ("true or false, the suggestions in the chat", IsBool),
        ["aiTokens"] = ("true or false, shows the tokens in the chat", IsBool),
        ["aiEnter"] = ("true or false, Enter sends a message in the chat", IsBool),
    };

    /// <summary>A copy of the config with the changes. Edits are replaced with the whole code. Throws when something does not fit together.</summary>
    public Config Apply(Config current, string openPage)
    {
        static void Check(bool ok, string problem) { if (!ok) throw new InvalidDataException(problem); }

        // What it is a copy of stays as it is. From here on only the code counts, also for the page.
        static void Take(BlockChange change, string where, Func<string, string?> codeOf)
        {
            if (string.IsNullOrEmpty(change.Copy)) return;
            Check(string.IsNullOrEmpty(change.Code), $"{where}: send either code or copy");
            change.Code = codeOf(change.Copy) ?? throw new InvalidDataException($"{where}: '{change.Copy}' to copy does not exist");
            change.Copy = null;
        }

        Check(Pages.Count + Keys.Count + Blocks.Count + Actions.Count + Situations.Count + Settings.Count > 0, "The change is empty");
        var config = JsonSerializer.Deserialize<Config>(JsonSerializer.Serialize(current))!;
        foreach (var change in Pages)
        {
            Check(PlainId().IsMatch(change.Id), $"Page id '{change.Id}': use letters, digits and - only");
            Check(change.Name.Trim() != "", $"Page '{change.Id}' needs a name");
            Check(change.When.Idle is null or (>= 1 and <= 600), $"Page '{change.Id}': idle must be 1 to 600 minutes");
            if (config.FindPage(change.Id) is not { } page) config.Pages.Add(page = new Page { Id = change.Id, By = By, At = At });
            (page.Name, page.When) = (change.Name, change.When);
            if (change.Scene != null && change.Scene != page.Scene) (page.Scene, page.By, page.At) = (string.IsNullOrWhiteSpace(change.Scene) ? null : change.Scene, By, At);
            change.Scene = page.Scene;
        }
        foreach (var change in Blocks)
        {
            var where = $"Block '{change.Id}'";
            Check(BlockId().IsMatch(change.Id), $"{where}: the id must start with 'own' followed by letters or digits");
            var old = config.Blocks.Find(b => b.Id == change.Id);
            Take(change, where, id => config.CodeOf(id, config.Settings.Style));
            (change.Code, change.Edits) = (Changed(where, old?.Code, change.Code, change.Edits), null);
            if (change.Code == null)
            {
                Check(config.Blocks.RemoveAll(b => b.Id == change.Id) > 0, $"{where} does not exist, so code is missing");
                foreach (var page in config.Pages)
                    foreach (var number in page.Keys.Where(k => k.Value.Block == change.Id).Select(k => k.Key).ToList()) page.Keys.Remove(number);
                continue;
            }
            if (old == null) config.Blocks.Add(old = new Block { Id = change.Id });
            (old.Code, old.By, old.At) = (change.Code, By, At);
        }
        foreach (var change in Actions)
        {
            var where = $"Action '{change.Id}'";
            Check(ActionId().IsMatch(change.Id), $"{where}: the id must start with 'act' followed by letters or digits");
            var old = config.Actions.Find(a => a.Id == change.Id);
            Take(change, where, id => config.Actions.Find(a => a.Id == id)?.Code);
            (change.Code, change.Edits) = (Changed(where, old?.Code, change.Code, change.Edits), null);
            if (change.Code == null)
            {
                Check(config.Actions.RemoveAll(a => a.Id == change.Id) > 0, $"{where} does not exist, so code is missing");
                foreach (var key in config.Pages.SelectMany(p => p.Keys.Values))
                    foreach (var steps in new[] { key.Press, key.Hold, key.Double, key.Left, key.Right, key.Tap }) steps?.RemoveAll(s => s.Do == "run" && s.With == change.Id);
                continue;
            }
            if (old == null) config.Actions.Add(old = new Block { Id = change.Id });
            (old.Code, old.By, old.At) = (change.Code, By, At);
        }
        foreach (var change in Situations)
        {
            var where = $"Situation '{change.Id}'";
            bool shipped = DeckApp.Situations.ShippedIds.Contains(change.Id);
            Check(shipped || SituationId().IsMatch(change.Id), $"{where}: the id must start with 'sit' followed by letters or digits, or be the one of a built-in situation");
            var old = config.Situations.Find(s => s.Id == change.Id);
            Take(change, where, id => config.Situations.Find(s => s.Id == id)?.Code ?? (DeckApp.Situations.ShippedIds.Contains(id) ? DeckApp.Situations.ShippedCode(id) : null));
            (change.Code, change.Edits) = (Changed(where, old?.Code ?? (shipped ? DeckApp.Situations.ShippedCode(change.Id) : null), change.Code, change.Edits), null);
            if (change.Code == null)
            {
                Check(config.Situations.RemoveAll(s => s.Id == change.Id) > 0, $"{where} is not an own one, so code is missing");
                if (!shipped) foreach (var page in config.Pages) page.When.Situations.Remove(change.Id);
                continue;
            }
            if (old == null) config.Situations.Add(old = new Block { Id = change.Id });
            (old.Code, old.By, old.At) = (change.Code, By, At);
        }
        foreach (var change in Pages)
            foreach (var id in change.When.Situations) Check(DeckApp.Situations.All(config).Exists(s => s.Id == id), $"Page '{change.Id}': the situation '{id}' does not exist");
        foreach (var change in Settings)
        {
            Check(Allowed.TryGetValue(change.Name, out var rule), $"The setting '{change.Name}' cannot be changed by you, the user does that in the settings");
            Check(rule.Fits(config, ValueOf(change.Value)), $"The setting '{change.Name}' takes: {rule.Values}");
        }
        foreach (var change in Keys)
        {
            var page = config.FindPage(change.Page ?? openPage) ?? throw new InvalidDataException($"Page '{change.Page}' does not exist");
            var where = $"Page '{page.Id}', key {change.Number}";
            var deck = DeckRegistry.ModelOf(DeckRegistry.Chosen);
            Check(deck.Has(change.Number), $"{where}: there is no such place, the deck is {deck.Describe()}");
            if (change.Block == null) { page.Keys.Remove(change.Number); continue; }
            var key = new KeyConfig { Block = change.Block, Press = change.Press, Hold = change.Hold, Double = change.Double, Left = change.Left, Right = change.Right, Tap = change.Tap, Style = change.Style ?? (page.Keys.TryGetValue(change.Number, out var old) ? old.Style : config.Settings.Style) };
            if (key.Style == Library.Standard || config.Blocks.Exists(b => b.Id == key.Block)) key.Style = null;
            foreach (var option in change.Options ?? []) key.Options[option.Name] = ValueOf(option.Value);
            page.Keys[change.Number] = key;
        }
        config.Validate();
        foreach (var page in config.Pages)
            foreach (var (number, key) in page.Keys)
            {
                Check(config.CodeOf(key.Block) is { } code, $"Page '{page.Id}', key {number}: the block '{key.Block}' does not exist");
                var field = KeyScript.FieldOf(config.CodeOf(key.Block)!);
                Check(field == "" || field == (DeckModel.IsDial(number) ? "dial" : number == DeckModel.Bar ? "bar" : number >= DeckModel.FirstTouch ? "touch" : ""), $"Page '{page.Id}', key {number}: the block '{key.Block}' is only for a place of the kind {field}");
                Check(number < DeckModel.FirstTouch || field == "touch", $"Page '{page.Id}', key {number}: a touch point takes the block 'touch' only");
            }
        config.Resolve();
        return config;
    }

    /// <summary>The script turns it into the kind that the option has.</summary>
    static JsonElement ValueOf(string text)
    {
        try { if (JsonSerializer.Deserialize<JsonElement>(text) is { ValueKind: JsonValueKind.Number or JsonValueKind.True or JsonValueKind.False or JsonValueKind.Null } plain) return plain; }
        catch (JsonException) { }
        return JsonSerializer.SerializeToElement(text);
    }

    public static string? Changed(string where, string? now, string? code, List<CodeEdit>? edits)
    {
        if (edits is not { Count: > 0 }) return code?.Replace("\r\n", "\n").Trim();
        code ??= now ?? throw new InvalidDataException($"{where}: there is no code to edit");
        foreach (var edit in edits)
        {
            int at = edit.Old == "" ? -1 : code.IndexOf(edit.Old, StringComparison.Ordinal);
            if (at < 0) throw new InvalidDataException($"{where}: the code does not contain this old text: {edit.Old}");
            if (code.IndexOf(edit.Old, at + 1, StringComparison.Ordinal) >= 0) throw new InvalidDataException($"{where}: this old text occurs more than once, take more of it: {edit.Old}");
            code = code[..at] + edit.New + code[(at + edit.Old.Length)..];
        }
        return code;
    }

    /// <summary>Applies the change and runs all new code for a moment.</summary>
    /// <param name="ask">Called while a source is waited for, see KeyScript.Check.</param>
    /// <returns>What the new keys read, for the AI.</returns>
    public async Task<string> Check(Config current, string openPage, Engine engine, KeyScript.Reader read, Func<Task<bool>>? ask = null, CancellationToken stop = default)
    {
        var config = Apply(current, openPage);
        current.Resolve();
        var known = current.Pages.SelectMany(p => p.Keys.Values.Select(k => k.Setup)).Concat(current.Blocks.Select(b => new KeySetup(b.Code, ""))).ToHashSet();
        var report = new List<string>();
        foreach (var page in Pages.Where(p => p.Scene != null && p.Scene != current.FindPage(p.Id)?.Scene))
            await Named($"Page '{page.Id}'", () => Task.Run(() => Scene.Check(Library.SceneOf(page.Scene!), engine.Sensors), stop));
        foreach (var action in Actions.Where(a => a.Code != null))
            await Named($"Action '{action.Id}'", () => Task.Run(() => CheckSteps(ActionScript.Check(action.Code!, [], engine.Sensors).Steps, config, engine), stop));
        foreach (var situation in Situations.Where(s => s.Code != null))
            await Named($"Situation '{situation.Id}'", () => Task.Run(() => { DeckApp.Situations.Script(situation.Code!); }, stop));
        var changed = Blocks.Where(b => b.Code != null).Select(b => ($"Block '{b.Id}'", new KeySetup(b.Code!, "")))
            .Concat(config.Pages.SelectMany(p => p.Keys.Select(k => ($"Page '{p.Id}', key {k.Key}", k.Value.Setup)))); // also keys that show a changed block
        foreach (var (where, setup) in changed)
        {
            if (!known.Add(setup)) continue;
            await Named(where, async () =>
            {
                var (value, steps) = await Task.Run(() => KeyScript.Check(setup, engine.Sensors, read, ask, stop), stop);
                if (value != "") report.Add($"{where} reads: {(value.Length > 300 ? value[..300] + "…" : value)}");
                CheckSteps(steps, config, engine);
            });
        }
        return string.Join('\n', report);
    }

    /// <summary>Throws when a step opens a page or runs an own action that is not there.</summary>
    public static void CheckSteps(List<Step> steps, Config config, Engine engine)
    {
        if (steps.Find(s => s.Do == "page" && s.With is not ("@back" or "@next" or "@previous") && config.FindPage(s.With) == null) is { } lost) throw new InvalidDataException($"page '{lost.With}' does not exist");
        foreach (var step in steps.Where(s => s.Do == "run"))
        {
            var action = config.Actions.Find(a => a.Id == step.With) ?? throw new InvalidDataException($"the own action '{step.With}' does not exist");
            ActionScript.Check(action.Code, step.Options?.Keys ?? Enumerable.Empty<string>(), engine.Sensors);
        }
    }

    static async Task Named(string where, Func<Task> run)
    {
        try { await run(); }
        catch (ScriptException e) { throw new InvalidDataException($"{where}: {e.Full}"); }
        catch (InvalidDataException e) { throw new InvalidDataException($"{where}: {e.Message}"); }
    }

    const int LongCode = 3000;
    /// <summary>Long code is cut to its beginning, the tool get_code returns all of it.</summary>
    static string Short(string code) => code.Length <= LongCode ? code : $"{code[..400]}\n… ({code.Length} characters, read all of it with get_code before you change it)";

    /// <summary>The sensors with their values, one per line.</summary>
    /// <summary>Without the values, which change all the time: the setup stays the same, so it is sent once and the provider can cache it. read_source gives the values.</summary>
    public static IEnumerable<string> SensorsOf(Engine engine) => engine.Sensors.Available().Select(s => $"{s.Id} | {s.Group}, {s.Name} ({s.Unit})");

    /// <summary>The current setup for the AI.</summary>
    /// <param name="settings">Also the settings that Decky may change.</param>
    /// <param name="brief">Only what is needed to think of ideas: no code and no sensors.</param>
    public static string Describe(Config config, Engine engine, bool settings = false, bool brief = false) => JsonSerializer.Serialize(new
    {
        language = config.Settings.Language,
        deck = DeckRegistry.ModelOf(DeckRegistry.Chosen).Describe(),
        pages = config.Pages.Select(p => new
        {
            p.Id, p.Name, p.When, scene = p.Scene == null ? null : Short(p.Scene),
            keys = p.Keys.OrderBy(k => k.Key).ToDictionary(k => k.Key, k => new { k.Value.Block, options = k.Value.Options.Count == 0 ? null : k.Value.Options, k.Value.Style, k.Value.Press, k.Value.Hold, k.Value.Double, k.Value.Left, k.Value.Right, k.Value.Tap }),
        }),
        ownBlocks = config.Blocks.Select(b => new { b.Id, b.From, code = brief ? null : Short(b.Code) }),
        ownActions = config.Actions.Select(a => new { a.Id, code = brief ? null : Short(a.Code) }),
        ownSituations = config.Situations.Select(s => new { s.Id, code = brief ? null : Short(s.Code) }),
        builtInSituations = DeckApp.Situations.All(config).Where(s => !s.Own).Select(s => $"{s.Id} | {NameOf(s.Code)}"),
        settings = settings ? new JsonObject(((JsonObject)JsonSerializer.SerializeToNode(config.Settings, ForReading)!).Where(s => Allowed.ContainsKey(s.Key)).Select(s => KeyValuePair.Create(s.Key, s.Value?.DeepClone()))) : null,
        builtInBlocks = Library.All().Where(b => !b.Hidden).Select(b => $"{b.Id} | {b.Section}, {b.Name}"),
        images = Renderer.ImageNames(),
        sensors = brief ? null : SensorsOf(engine),
    }, ForReading);

    static string NameOf(string situation) { try { return DeckApp.Situations.Script(situation).Name; } catch (ScriptException) { return ""; } }

    /// <summary>Whole code for the tool get_code.</summary>
    public static string CodeOf(Config config, JsonObject input)
    {
        if (input["block"]?.ToString() is { Length: > 0 } id) return config.CodeOf(id) ?? throw new InvalidDataException($"Block '{id}' does not exist");
        if (input["action"]?.ToString() is { Length: > 0 } action) return config.Actions.Find(a => a.Id == action)?.Code ?? throw new InvalidDataException($"Action '{action}' does not exist");
        var page = config.FindPage(input["page"]?.ToString() ?? Config.DefaultPage) ?? throw new InvalidDataException($"Page '{input["page"]}' does not exist");
        return page.Scene is { } scene ? Library.SceneOf(scene) : throw new InvalidDataException("This page has no scene");
    }

    public static JsonObject CodeSchema => (JsonObject)JsonNode.Parse("""
        {"type":"object","properties":{
          "block":{"type":"string","description":"Id of an own or a built-in block"},
          "action":{"type":"string","description":"Id of an own action"},
          "page":{"type":"string","description":"Id of a page, to get its scene instead"}}}
        """)!;

    /// <summary>A source to look into, from the input of the tool read_source.</summary>
    public static (string Kind, string Where) SourceOf(JsonObject input)
    {
        var (kind, where) = (input["source"]?.ToString() ?? "", input["where"]?.ToString() ?? "");
        if (kind is not ("file" or "web" or "program" or "sensor") || where == "") throw new InvalidDataException("source or where is missing");
        return (kind, where);
    }

    public static JsonObject SourceSchema => (JsonObject)JsonNode.Parse("""
        {"type":"object","properties":{
          "source":{"type":"string","enum":["file","web","program","sensor"]},
          "where":{"type":"string","description":"Path, address, command line or search text"}},
         "required":["source","where"]}
        """)!;

    /// <summary>What web(), file() or program() returns in the code of a key, or the sensors that fit.</summary>
    public static async Task<string> Look(string kind, string where, Engine engine)
    {
        const int most = 12_000;
        if (kind == "sensor")
        {
            var found = engine.Sensors.Available().Where(s => $"{s.Group} {s.Name} {s.Id}".Contains(where.Trim(), StringComparison.CurrentCultureIgnoreCase)).Take(100)
                .Select(s => $"{s.Id} | {s.Group}, {s.Name}: {engine.Sensors.Get(s.Id)?.ToString("0.#", CultureInfo.InvariantCulture)} {s.Unit}").ToList();
            return found.Count == 0 ? "No sensor fits." : string.Join('\n', found);
        }
        var text = await Sources.Read(kind, where);
        return $"{kind}('{where}') returns:\n{(text.Length > most ? text[..most] + $"\n… ({text.Length} characters)" : text)}";
    }

    [GeneratedRegex("^[A-Za-z0-9-]{1,40}$")] private static partial Regex PlainId();
    [GeneratedRegex("^own[A-Za-z0-9-]{1,40}$")] private static partial Regex BlockId();
    [GeneratedRegex("^act[A-Za-z0-9-]{1,40}$")] private static partial Regex ActionId();
    [GeneratedRegex("^sit[A-Za-z0-9-]{1,40}$")] private static partial Regex SituationId();
}
