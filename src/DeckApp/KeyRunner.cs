using System.Globalization;
using System.Text.Json;

namespace DeckApp;

/// <summary>
/// Runs the keys. Each has its own copy of its code and keeps it while other pages are shown. When new code fails, the last one that
/// worked stays. The keys of one page know each other: tell() in one reaches hear() in the others. Used by the engine thread only.
/// </summary>
sealed class KeyRunner(Sensors sensors, Sources sources, Renderer renderer, Func<DeckModel> model) : IDisposable
{
    public DeckModel Model => model();
    const int MostNews = 60, SampleLife = 15_000;
    static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    /// <summary>Options that change only how a value looks, so the graph can go on.</summary>
    static readonly string[] ForLooks = ["label", "color", "unit", "decimals", "warn", "min", "max", "animated"];

    public sealed record Problem(string Text, int Line);

    /// <summary>Code that runs, with the values it has read.</summary>
    sealed class Running(KeyScript script, Design? design, KeySetup setup)
    {
        public readonly KeySetup Setup = setup;
        public readonly KeyScript Script = script;
        /// <summary>The design written into the code.</summary>
        public readonly Design? Design = design;
        public readonly Queue<double> History = new();
        public long NextRead;
        /// <summary>The values it was tried with last.</summary>
        public string Tried = "";
        /// <summary>The page as it was when the script last learned who else is there.</summary>
        public Page? Met;
    }

    sealed class One(Page? page, int number)
    {
        public readonly Page? Page = page;
        public readonly int Number = number;
        public KeySetup? Setup;
        /// <summary>Is shown.</summary>
        public Running? Now;
        /// <summary>Newer code that has not proven itself yet.</summary>
        public Running? Next;
        public Problem? Problem;
        public long Last = Environment.TickCount64;
    }

    sealed record News(string Page, int From, string What, int? To);
    /// <summary>Another key on the page as the script sees it. Dx and dy say how many keys it is to the right and down.</summary>
    sealed record Friend(int Key, string Name, int Look, int Dx, int Dy);

    readonly Dictionary<string, One> _all = [];
    List<News> _news = [];
    /// <summary>What samples of one group told each other, such as the buddies of the guide of the first start.</summary>
    List<News> _told = [];
    /// <summary>A sample slot like "welcome@12" stands on key 12 of a group of samples that know each other like the keys of a page.</summary>
    static (string Name, int Key)? GroupOf(string id) => System.Text.RegularExpressions.Regex.Match(id, @"^~(\w+)@(\d+)$") is { Success: true } m ? (m.Groups[1].Value, int.Parse(m.Groups[2].Value)) : null;

    static string IdOf(Page page, int number) => $"{page.Id}/{number}";

    // ---- Code that changes

    One Find(string id, Page? page, int number, KeySetup setup)
    {
        if (!_all.TryGetValue(id, out var one)) _all[id] = one = new One(page, number);
        if (one.Setup == setup) return one;
        (one.Setup, one.Problem) = (setup, null);
        one.Next?.Script.Dispose();
        one.Next = null;
        try
        {
            var script = new KeyScript(setup, sensors, renderer, sources.Get);
            script.ReadEvery = Math.Max(Sensors.Fastest, EveryOf(setup) ?? script.Made.Every);
            if (page != null) script.Tell = (what, to) => { if (_news.Count < MostNews) _news.Add(new(page.Id, number, what, to)); };
            else if (GroupOf(id) is { } group) script.Tell = (what, to) => { if (_told.Count < MostNews) _told.Add(new(group.Name, group.Key, what, to)); };
            if (page != null && page.Keys.GetValueOrDefault(number) is { } placed)
            {
                var memory = $"{page.Id}/{number}/{placed.Block}";
                if (Learned.Get(memory) is { } range) script.Remember(range);
                script.Learn = (low, high) => Learned.Set(memory, low, high);
            }
            Design? design = null;
            try { if (script.Made.Design is { ValueKind: JsonValueKind.Object } drawn) design = Design.From(drawn); }
            catch { script.Dispose(); throw; }
            var fresh = new Running(script, design, setup);
            if (one.Now is { } old && old.Script.HasValue && SourceOf(old.Script) == SourceOf(script))
            {
                script.Use(old.Script.Value);
                foreach (var value in old.History) fresh.History.Enqueue(value);
                fresh.NextRead = old.NextRead;
            }
            if (one.Now == null) one.Now = fresh; else one.Next = fresh;
        }
        catch (ScriptException e) { Fail(one, e); }
        return one;
    }

    /// <summary>Everything that decides where the values come from.</summary>
    static string SourceOf(KeyScript script)
    {
        int at = script.Code.IndexOf("data:", StringComparison.Ordinal), end = at < 0 ? -1 : script.Code.IndexOf("\n  }", at, StringComparison.Ordinal), line = at < 0 ? -1 : script.Code.IndexOf('\n', at);
        var read = at < 0 ? "" : line < 0 ? script.Code[at..] : script.Code[at..line].Contains('}') || end < 0 ? script.Code[at..line] : script.Code[at..end];
        return read + string.Join('|', script.Made.Options.Where(option => !ForLooks.Contains(option.Key)).Select(option => option.Value.GetRawText()));
    }

    static void Fail(One one, ScriptException e)
    {
        if (one.Problem?.Text != e.Message) Log.Write($"{(one.Page == null ? "Sample" : $"{one.Page.Name}, key {one.Number}")}: {e.Full}");
        one.Problem = new(e.Message, e.Line);
    }

    /// <summary>Runs something of a key. Code that never ends is not started again.</summary>
    static bool Try(One one, Running running, Action<KeyScript> run)
    {
        try { run(running.Script); return true; }
        catch (ScriptException e)
        {
            Fail(one, e);
            if (e.Late)
            {
                running.Script.Dispose();
                if (one.Now == running) one.Now = null; else one.Next = null;
            }
            return false;
        }
    }

    /// <summary>New code is shown as soon as it has its value and painted once without a mistake.</summary>
    void Prove(One one, SceneState pc, Config config)
    {
        if (one.Next is not { } next || next.Script.Made.Reads && !next.Script.HasValue) return;
        Introduce(one, next, one.Page == null ? null : config.FindPage(one.Page.Id));
        if (next.Script.Made.Draws)
        {
            using var bitmap = new Bitmap(72, 72);
            using var g = Graphics.FromImage(bitmap);
            var face = Plain(next, config, null);
            if (!Try(one, next, script => Paint(script, face, g, 0.001, pc, config)))
            {
                one.Next?.Script.Dispose();
                one.Next = null;
                return;
            }
        }
        one.Now?.Script.Dispose();
        (one.Now, one.Next, one.Problem) = (next, null, null);
    }

    // ---- Keys of pages

    One Find(Page page, int number) => Find(IdOf(page, number), page, number, page.Keys[number].Setup);

    /// <summary>Keys under blocks that are larger than one key: the key the block is on (its first key) and where in the area of the block they are. The first block wins, keys under it are not shown.</summary>
    public Dictionary<int, (int Anchor, int X, int Y)> CoverOf(Page page)
    {
        var cover = new Dictionary<int, (int, int, int)>();
        var (columns, rows) = (Model.Columns, Model.Rows);
        foreach (int number in page.Keys.Keys.Order())
        {
            if (cover.ContainsKey(number) || number < 1 || number > columns * rows) continue;
            var one = Find(page, number);
            var cells = ((one.Now ?? one.Next)?.Script.Made.Keys ?? [(0, 0)]).ToList();
            if (cells.Count <= 1) continue;
            // the block is on the first of its keys, the others are counted from there
            int column = (number - 1) % columns - cells[0].X, row = (number - 1) / columns - cells[0].Y;
            foreach (var (x, y) in cells)
                if (column + x >= 0 && column + x < columns && row + y >= 0 && row + y < rows) cover.TryAdd((row + y) * columns + column + x + 1, (number, x, y));
        }
        return cover;
    }

    public bool Moves(Page page, int number) => page.Keys.ContainsKey(number) && Find(page, number) is var one && (one.Now?.Script.Made.Moves == true || one.Next?.Script.Made.Moves == true);
    public Problem? ProblemOf(Page page, int number) => _all.GetValueOrDefault(IdOf(page, number))?.Problem;

    /// <summary>Reads the data that is due, also on pages that are not shown, so their graphs are filled.</summary>
    /// <param name="startOne">Starts one more key of the pages that were not shown yet. All at once would hold up the deck.</param>
    /// <param name="now">Reads the keys of the shown page, because something was pressed.</param>
    /// <returns>True when something on the shown page has a new value.</returns>
    public bool Read(Config config, Page shown, SceneState pc, bool startOne, bool now)
    {
        bool changed = false;
        foreach (var page in config.Pages)
            foreach (int number in page.Keys.Keys)
            {
                if (page != shown && !_all.ContainsKey(IdOf(page, number))) { if (!startOne) continue; startOne = false; }
                changed |= Read(Find(page, number), pc, now && page == shown) && page == shown;
            }
        return changed;
    }

    static bool Read(One one, SceneState pc, bool now = false) => one.Now is { } shown && Read(one, shown, pc, now) | (one.Next is { } next && Read(one, next, pc, now));

    static bool Read(One one, Running running, SceneState pc, bool now)
    {
        var script = running.Script;
        if (!script.Made.Reads) return false;
        bool due = running.NextRead <= Environment.TickCount64, waited = script.Waiting, read = false;
        if (!due && !now && !waited) return false;
        if (due) running.NextRead = Environment.TickCount64 + (long)(Math.Clamp(script.ReadEvery, Sensors.Fastest, 86400) * 1000) - 200;
        if (!Try(one, running, s => { s.Know(pc); read = s.Read(); }) || !read || script.Waiting) return false;
        if (running == (one.Next ?? one.Now) && !script.Made.Draws) one.Problem = null;
        if ((due || waited) && NumberOf(script.Value) is { } value) Remember(running, value);
        return true;
    }

    /// <summary>The seconds a key set for itself, see KeyConfig.Every.</summary>
    static double? EveryOf(KeySetup setup)
    {
        if (setup.Own.Length == 0 || !setup.Own.Contains("\"every\"")) return null;
        try { using var own = JsonDocument.Parse(setup.Own); return own.RootElement.TryGetProperty("every", out var every) && every.TryGetDouble(out double seconds) && seconds > 0 ? seconds : null; }
        catch (JsonException) { return null; }
    }

    static void Remember(Running running, double value)
    {
        running.History.Enqueue(value);
        if (running.History.Count > Face.HistoryLength) running.History.Dequeue();
    }

    /// <summary>The face of a key on a page.</summary>
    /// <param name="step">Seconds since the last picture, by default measured.</param>
    public Face FaceOf(Config config, Page page, int number, SceneState pc, double? step = null)
    {
        if (!page.Keys.ContainsKey(number)) return Face.Nothing;
        var one = Find(page, number);
        Prove(one, pc, config);
        Introduce(one, one.Now, page);
        var face = FaceOf(one, config, pc, null, step);
        return face;
    }

    void Introduce(One one, Running? running, Page? page)
    {
        if (running == null || running.Script.Me != null && ReferenceEquals(running.Met, page)) return;
        running.Met = page;
        var (script, friends) = (running.Script, new List<Friend>());
        if (page != null && (script.Made.Hears || script.Code.Contains("friends")))
            foreach (int other in page.Keys.Keys.Where(n => n != one.Number).Order())
                if (Find(page, other).Now?.Script.Made is { Hears: true } made)
                    friends.Add(Seen(one.Number, other, made.Name, made.Look));
        script.Me = JsonSerializer.Serialize(new { key = one.Number, look = script.Made.Look, friends }, Json);
    }
    /// <summary>The other samples of a group are the friends of a sample, as on a page.</summary>
    void Meet(One one, (string Name, int Key) group)
    {
        if (one.Now is not { } running) return;
        var friends = new List<Friend>();
        foreach (var (id, other) in _all)
            if (GroupOf(id) is { } g && g.Name == group.Name && g.Key != group.Key && other.Now?.Script.Made is { Hears: true } made)
                friends.Add(Seen(group.Key, g.Key, made.Name, made.Look));
        friends.Sort((a, b) => a.Key.CompareTo(b.Key));
        string me = JsonSerializer.Serialize(new { key = group.Key, look = running.Script.Made.Look, friends }, Json);
        if (running.Script.Me != me) running.Script.Me = me;
    }
    /// <summary>Passes on what the samples of a group told each other.</summary>
    void Hand(string name)
    {
        if (!_told.Any(n => n.Page == name)) return;
        var news = _told.Where(n => n.Page == name).ToList();
        _told.RemoveAll(n => n.Page == name);
        foreach (var (_, from, what, to) in news)
            foreach (var (id, one) in _all)
                if (GroupOf(id) is { } g && g.Name == name && g.Key != from && one.Now is { Script.Made.Hears: true } running) Try(one, running, script => script.Hear(what, from, to == g.Key));
    }
    /// <summary>A dial or the info bar lies below the keys, at the column in the middle of it.</summary>
    Friend Seen(int from, int key, string name, int look = 0)
    {
        var m = Model;
        (int X, int Y) At(int n) => n <= m.Keys ? ((n - 1) % m.Columns, (n - 1) / m.Columns) : DeckModel.IsDial(n) && m.Dials > 0 ? ((2 * (n - DeckModel.FirstDial) + 1) * m.Columns / (2 * m.Dials), m.Rows) : (m.Columns / 2, m.Rows);
        var (a, b) = (At(from), At(key));
        return new(key, name, look, b.X - a.X, b.Y - a.Y);
    }
    /// <summary>What stands on a key: its label, or the short name of its sensor.</summary>
    static string LabelOf(KeyScript script)
    {
        string Text(string name) => script.Made.Options.TryGetValue(name, out var option) && option.ValueKind == JsonValueKind.String ? option.GetString()! : "";
        return Text("label") is { Length: > 0 } label ? label : Text("sensor") is { Length: > 0 } sensor && System.Text.Json.Nodes.JsonNode.Parse(Library.Describe(sensor))?["name"]?.GetValue<string>() is { Length: > 0 } known ? known : script.Made.Name;
    }

    // ---- Keys that are not on a page: the library and the preview next to the code

    /// <param name="slot">Keys with the same slot go on from the one before, the others are known by their setup.</param>
    /// <param name="trying">Values to try the key with, instead of the real ones.</param>
    /// <summary>Whether a sample changes with the time, so the editor asks for it as often as the deck draws.</summary>
    public bool SampleMoves(KeySetup setup, string? slot) => _all.GetValueOrDefault("~" + (slot ?? setup.Own + setup.Code))?.Now?.Script.Made.Moves == true;

    public Face SampleOf(KeySetup setup, Config config, SceneState pc, Design? design, string? slot, KeyScript.Sim? trying)
    {
        string id = "~" + (slot ?? setup.Own + setup.Code);
        var group = GroupOf(id);
        var one = Find(id, null, group?.Key ?? 0, setup);
        if (group != null) Hand(group.Value.Name);
        long now = Environment.TickCount64;
        foreach (var running in new[] { one.Now, one.Next })
        {
            if (running == null) continue;
            var tried = trying == null ? "" : JsonSerializer.Serialize(trying);
            bool changed = running.Tried != tried;
            (running.Script.Trying, running.Tried) = (trying, tried);
            if (changed) running.NextRead = 0; else if (trying != null) running.NextRead = Math.Min(running.NextRead, now + 400);
            if (!running.Script.Made.Reads || trying?.Value is not { } test) continue;
            running.Script.Use(test);
            if (running.History.Count > 0 && running.NextRead > now) continue;
            running.NextRead = now + 400;
            if (NumberOf(test) is { } number) Remember(running, number);
        }
        if (trying?.Value == null) Read(one, pc, now: trying != null);
        Prove(one, pc, config);
        if (group != null) Meet(one, group.Value); else Introduce(one, one.Now, null);
        return FaceOf(one, config, pc, design, null);
    }
    /// <summary>What the key in a slot read last and the sensors it looks at.</summary>
    public (JsonElement? Value, Dictionary<string, double?>? Sensors) SeenBy(string slot) =>
        _all.GetValueOrDefault("~" + slot)?.Now?.Script is { } script ? (script.HasValue ? script.Value : null, new(script.Measured)) : default;
    public Problem? ProblemOf(string slot) => _all.GetValueOrDefault("~" + slot)?.Problem;
    /// <summary>Presses the key in a slot.</summary>
    /// <returns>What it does, null when the code fails.</returns>
    public List<Step>? Press(string slot, string when, SceneState pc) => _all.GetValueOrDefault("~" + slot) is { } one ? Press(one, when, pc, touch: when == "press") : [];

    // ---- Faces

    Face FaceOf(One one, Config config, SceneState pc, Design? design, double? step)
    {
        long now = Environment.TickCount64;
        double passed = step ?? Math.Clamp((now - one.Last) / 1000.0, 0.001, 1);
        one.Last = now;
        if (one.Now is not { } running) return Face.Broken;
        if (running.Script.Made.Reads && !running.Script.HasValue) return one.Problem == null ? Face.Waiting : Face.Broken;
        var face = Plain(running, config, design);
        if (!running.Script.Made.Draws) return face;
        return face with
        {
            Wide = running.Script.Made.Field switch { "dial" => DeckModel.FirstDial, "bar" => DeckModel.Bar, _ => null },
            Span = running.Script.Made.Span,
            Paint = g =>
            {
                if (Try(one, running, script => Paint(script, face, g, passed, pc, config))) { if (one.Next == null && one.Setup == running.Setup) one.Problem = null; }
                else if (g != null) renderer.DrawDesign(g, Face.Broken, Face.Broken.Design!, 72);
                passed = 0.0001; // a second picture of the same moment
            },
        };
    }

    void Paint(KeyScript script, Face face, Graphics? g, double step, SceneState pc, Config config)
    {
        (script.Levels, script.Past) = (face.History, face.Raw);
        script.PaintDesign = (target, name) =>
            renderer.DrawDesign(target, face, name == "" ? face.Design! : name[0] == '{' ? Design.From(JsonSerializer.Deserialize<JsonElement>(name)) : Config.DesignOf(name), 72);
        script.Know(pc);
        script.Draw(g, step);
    }

    /// <summary>The options with the usual names and the value, as a design shows them.</summary>
    static Face Plain(Running running, Config config, Design? design)
    {
        var (script, options) = (running.Script, running.Script.Made.Options);
        string Text(string name) => options.TryGetValue(name, out var option) ? option.ValueKind switch
        {
            JsonValueKind.String => option.GetString()!, JsonValueKind.Number => option.GetDouble().ToString(CultureInfo.CurrentCulture), _ => "",
        } : "";
        double? Number(string name) => options.TryGetValue(name, out var option) ? NumberOf(option) : null;

        var value = script.Value;
        bool parts = value.ValueKind == JsonValueKind.Object;
        var main = parts && value.TryGetProperty("value", out var inner) ? inner : value;
        var unit = parts && value.TryGetProperty("unit", out var own) && own.ValueKind == JsonValueKind.String ? own.GetString()! : Text("unit");
        var number = script.Made.Reads ? NumberOf(main) : null;
        var shown = !script.Made.Reads ? Text("text") : number is { } n ? n.ToString("F" + (int)Math.Clamp(Number("decimals") ?? 0, 0, 3), CultureInfo.CurrentCulture) : main.ValueKind switch
        {
            JsonValueKind.String => main.GetString()!, JsonValueKind.True => T("ja"), JsonValueKind.False => T("nein"), _ => "--",
        };
        double low = Number("min") ?? 0, high = Number("max") ?? 0;
        double Share(double x) => Math.Clamp((x - low) / (high - low), 0, 1);
        bool scaled = script.Made.Reads && high > low;
        return new Face(Text("color") is var color && Config.HexColor().IsMatch(color) ? color : "#2B62F0", Text("label"), shown, number == null ? "" : unit)
        {
            Design = design ?? running.Design ?? Config.DesignOf(script.Made.Design is { ValueKind: JsonValueKind.String } id ? id.GetString() : null),
            Warn = (number ?? script.Shown) > Number("warn"),
            Level = !scaled ? null : number is { } level ? Share(level) : 0,
            Raw = [.. running.History],
            History = scaled ? [.. running.History.Select(Share)] : [],
            Data = !parts ? [] : [.. value.EnumerateObject().Where(p => p.Name is not ("value" or "unit")).Select(p => new DataValue(p.Name, NumberOf(p.Value)?.ToString("0.##", CultureInfo.CurrentCulture) ?? p.Value.ToString()))],
        };
    }

    static double? NumberOf(JsonElement value) => value.ValueKind switch
    {
        JsonValueKind.Number => value.GetDouble(),
        JsonValueKind.Object when value.TryGetProperty("value", out var inner) && inner.ValueKind == JsonValueKind.Number => inner.GetDouble(),
        _ => null,
    };

    // ---- Presses and news

    /// <summary>Passes on what the keys of a page told each other since the last time.</summary>
    public void Deliver(Page page)
    {
        if (_news.Count == 0) return;
        var news = _news;
        _news = []; // answers are passed on next time, so two keys cannot keep each other busy forever
        foreach (var (_, from, what, to) in news.Where(n => n.Page == page.Id))
            foreach (int number in page.Keys.Keys.Where(n => n != from))
                if (_all.TryGetValue(IdOf(page, number), out var one) && one.Now is { Script.Made.Hears: true } running) Try(one, running, script => script.Hear(what, from, to == number));
    }

    /// <summary>Whether a key waits for a long or a double press.</summary>
    public (bool Holds, bool Doubles) Waits(Page page, int number) => page.Keys.ContainsKey(number) && Find(page, number).Now?.Script.Made is { } made ? (made.Holds, made.Doubles) : default;

    /// <summary>The automatic scale of a key starts again.</summary>
    public void ForgetRange(Page page, int number)
    {
        if (!page.Keys.ContainsKey(number) || _all.GetValueOrDefault(IdOf(page, number)) is not { } one) return;
        one.Now?.Script.ForgetRange();
        one.Next?.Script.ForgetRange();
    }

    /// <summary>The key is pulled off the deck in the editor. True when its block reacts to that itself.</summary>
    public bool Leave(Page page, int number, bool on)
    {
        if (!page.Keys.ContainsKey(number) || Find(page, number) is not { Now: { Script.Made.Leaves: true } running } one) return false;
        Try(one, running, script => script.Leave(on));
        return true;
    }

    /// <summary>The key itself reacts to being pressed, apart from its actions.</summary>
    public void Touch(Page page, int number)
    {
        if (page.Keys.ContainsKey(number) && Find(page, number) is { Now: { Script.Made.Touches: true } running } one) Try(one, running, script => script.Touch());
    }

    /// <summary>A dial was turned. A buddy on it feels that like a press. Other blocks have own steps for it.</summary>
    public void Spin(Page page, int number)
    {
        if (page.Keys.ContainsKey(number) && Find(page, number) is { Now: { Script.Made: { Touches: true, Hears: true } } running } one) Try(one, running, script => script.Touch());
    }

    /// <summary>Tells the keys that listen which key was pressed and what it does first. Those that react to a press themselves tell it themselves.</summary>
    public void Pressed(Page page, int number, List<Step> steps)
    {
        if (!page.Keys.ContainsKey(number) || Find(page, number).Now?.Script is not { Made.Touches: false } script) return;
        var what = steps.Count == 0 ? "press" : $"press {steps[0].Do} {steps[0].With}";
        foreach (int other in page.Keys.Keys.Where(n => n != number))
            if (_all.TryGetValue(IdOf(page, other), out var one) && one.Now is { Script.Made.Hears: true } running) Try(one, running, s => s.Hear(what, JsonSerializer.Serialize(Seen(other, number, LabelOf(script)), Json)));
    }

    /// <summary>What "press", "hold", "double", "left", "right" or "tap" does. Null when the code fails.</summary>
    public List<Step>? Steps(Page page, int number, string when, SceneState pc) => page.Keys.ContainsKey(number) ? Press(Find(page, number), when, pc, touch: false) : [];

    static List<Step>? Press(One one, string when, SceneState pc, bool touch)
    {
        List<Step>? steps = null;
        if (one.Now is { } running) Try(one, running, script =>
        {
            script.Know(pc);
            if (touch && script.Made.Touches) script.Touch();
            steps = script.Steps(when);
        });
        return steps;
    }

    /// <summary>All keys with these words in their code read their data at once, because something it depends on has changed.</summary>
    public void ReadAgain(string words)
    {
        foreach (var one in _all.Values)
            foreach (var running in new[] { one.Now, one.Next })
                if (running?.Script.Code.Contains(words) == true) running.NextRead = 0;
    }

    /// <summary>All keys begin anew, with a script that knows the new time zone.</summary>
    public void Restart()
    {
        foreach (var one in _all.Values) Drop(one);
        _all.Clear();
    }

    /// <summary>Lets go of keys that are not there any more and of samples nobody looks at. All others keep their state.</summary>
    public void Clean(Config config)
    {
        foreach (var (id, one) in _all.ToList())
        {
            if (one.Page == null ? Environment.TickCount64 - one.Last < SampleLife : config.FindPage(one.Page.Id)?.Keys.ContainsKey(one.Number) == true) continue;
            Drop(one);
            _all.Remove(id);
        }
    }

    static void Drop(One one)
    {
        one.Now?.Script.Dispose();
        one.Next?.Script.Dispose();
    }

    public void Dispose()
    {
        foreach (var one in _all.Values) Drop(one);
        _all.Clear();
    }
}

sealed record DataValue(string Id, string Value);

/// <summary>Everything a design can show of one key at this moment.</summary>
sealed record Face(string Color, string Label, string Value, string Unit)
{
    public const int HistoryLength = 10;
    public static readonly Face Nothing = new("#000000", "", "", "") { Empty = true };
    /// <summary>A key whose source has not answered yet, and one whose code never worked.</summary>
    public static readonly Face Waiting = new("#48425E", "", "…", "") { Design = DeckApp.Design.BuiltIn[2] }, Broken = new("#8A2434", "", "!", "") { Design = DeckApp.Design.BuiltIn[2] };

    public bool Empty { get; init; }
    /// <summary>Keys side by side and on top of each other, for blocks larger than one key.</summary>
    public (int W, int H) Span { get; init; } = (1, 1);
    public Design? Design { get; init; }
    /// <summary>The number of a place that is wider than a key, whose whole field it draws, see DeckModel.FieldOf.</summary>
    public int? Wide { get; init; }
    /// <summary>Paints the whole key on 72x72 units, for keys that draw themselves.</summary>
    public Action<Graphics?>? Paint { get; init; }
    /// <summary>The value between the ends of the scale, 0 to 1. Empty for keys without a scale.</summary>
    public double? Level { get; init; }
    public double[] History { get; init; } = [];
    /// <summary>The last values as they were read.</summary>
    public double[] Raw { get; init; } = [];
    public bool Warn { get; init; }
    /// <summary>What the code read besides the main value.</summary>
    public List<DataValue> Data { get; init; } = [];
}
