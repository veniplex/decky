using System.Text.Json;
using System.Text.Json.Nodes;
using Jint;
using Jint.Native;
using Jint.Runtime;
using Microsoft.Win32;

namespace DeckApp;

/// <summary>
/// One situation at the PC, such as a game or music, in code: situation({ name, when, pretend }).
/// when is a list of conditions that must all hold, any(…) with several such lists of which one is enough, or a function pc => true or false. pretend is what the editor sets to try a key in it.
/// </summary>
sealed class SituationScript
{
    const string Prelude = """
        (() => {
          let made;
          const minutes = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
          const test = (x, pc) => typeof x === 'function' ? !!x(pc) : Array.isArray(x) ? x.length > 0 && x.every(y => test(y, pc)) : !!x;
          const asks = (what, names) => () => _window(what, names.flat().map(String).filter(n => n.trim()).join('\n'));
          const part = (x, pc) => ({ holds: test(x, pc), value: x && x.reads ? _sensor(x.reads) : null });
          const way = (x, pc) => (Array.isArray(x) ? x : [x]).map(y => part(y, pc));
          Object.assign(globalThis, {
            situation: parts => { if (made) throw new Error(_say('twice')); if (!parts || typeof parts !== 'object') throw new Error(_say('none')); made = parts; },
            activity: kind => pc => pc.activity === kind,
            open: kind => pc => pc.open.includes(kind),
            // programs: in front, with an open window, or running at all. One of the names is enough, * at the end stands for anything.
            front: (...apps) => asks('front', apps),
            visible: (...apps) => asks('visible', apps),
            running: (...apps) => asks('running', apps),
            folder: (...places) => asks('folder', places),
            // web pages: part of the title of the tab that is shown
            site: (...names) => asks('site', names),
            siteOpen: (...names) => asks('siteOpen', names),
            title: (...names) => asks('title', names),
            fullscreen: () => asks('fullscreen', []),
            between: (from, to) => pc => { const n = pc.hour * 60 + pc.minute, a = minutes(from), b = minutes(to); return a <= b ? n >= a && n < b : n >= a || n < b; },
            idle: seconds => pc => pc.idle >= seconds,
            sound: () => pc => pc.playing,
            above: (id, value) => Object.assign(() => _sensor(String(id)) > value, { reads: String(id) }),
            below: (id, value) => Object.assign(() => _sensor(String(id)) < value, { reads: String(id) }),
            muted: () => pc => pc.muted,
            talking: () => pc => pc.talking,
            locked: () => pc => pc.locked,
            asleep: () => pc => pc.asleep,
            any: (...list) => Object.assign(pc => list.some(x => test(x, pc)), { ways: list }),
            not: x => Object.assign(pc => !test(x, pc), { reads: x && x.reads }),
          });
          return {
            describe: () => { if (!made) throw new Error(_say('none')); return JSON.stringify({ name: String(made.name ?? ''), pretend: made.pretend && typeof made.pretend === 'object' ? made.pretend : {} }); },
            test: json => test(made.when ?? false, JSON.parse(json)),
            // each condition of each way on its own, with the value of a sensor it reads
            parts: json => { const pc = JSON.parse(json), x = made.when; return JSON.stringify(Array.isArray(x) ? [way(x, pc)] : x && x.ways ? x.ways.map(y => way(y, pc)) : null); },
          };
        })()
        """;

    readonly Jint.Engine _js;
    readonly Jint.Native.Object.ObjectInstance _inside;
    public string Name { get; }
    public JsonObject Pretend { get; }

    public SituationScript(string code, Func<string, string, bool> window, Func<string, double> sensor)
    {
        _js = new Jint.Engine(options => options.TimeoutInterval(TimeSpan.FromMilliseconds(400)).LimitMemory(32_000_000).LimitRecursion(100).CatchClrExceptions());
        _js.SetValue("_window", window);
        _js.SetValue("_sensor", sensor);
        _js.SetValue("_say", (string what) => what == "twice" ? T("situation({ … }) darf nur einmal vorkommen.") : T("Im Code fehlt situation({ … })."));
        _inside = _js.Evaluate(Prelude).AsObject();
        try
        {
            _js.Execute(code);
            var made = JsonNode.Parse(_js.Invoke(_inside.Get("describe")).AsString())!;
            Name = made["name"]?.GetValue<string>() ?? "";
            Pretend = made["pretend"] as JsonObject ?? [];
        }
        catch (JavaScriptException e) { throw new ScriptException(e.Message, e.Location.Start.Line); }
        catch (Acornima.ParseErrorException e) { throw new ScriptException(e.Description ?? e.Message, e.LineNumber); }
        catch (ScriptPreparationException e) when (e.InnerException is Acornima.ParseErrorException { } parse) { throw new ScriptException(parse.Description ?? parse.Message, parse.LineNumber); }
        catch (JintException e) { throw new ScriptException(e.Message, 0); }
    }

    /// <summary>Each condition on its own, null when when is not a plain list.</summary>
    public JsonNode? Parts(string pc)
    {
        try { return JsonNode.Parse(_js.Invoke(_inside.Get("parts"), pc).AsString()); }
        catch (Exception e) when (e is JavaScriptException or JintException) { return null; }
    }

    public bool Holds(string pc)
    {
        try { return _js.Invoke(_inside.Get("test"), pc).AsBoolean(); }
        catch (JavaScriptException e) { throw new ScriptException(e.Message, e.Location.Start.Line); }
        catch (JintException e) { throw new ScriptException(e.Message, 0); }
    }
}

/// <summary>The situations there are: the built-in ones, and own ones in the setup. An own one with the id of a built-in one replaces it.</summary>
static class Situations
{
    static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    static readonly string[] Browsers = ["chrome", "firefox", "msedge", "brave", "opera", "vivaldi", "zen", "librewolf", "arc", "waterfox", "chromium"],
        VideoApps = ["vlc", "mpv", "mpc-hc*", "mpc-be*", "plex*", "netflix", "potplayer*", "video.ui", "microsoft.media.player", "jellyfinmediaplayer", "kodi"],
        MusicApps = ["spotify", "tidal", "itunes", "applemusic", "foobar2000", "deezer", "winamp", "musicbee", "aimp"],
        ReadApps = ["acrobat", "acrord32", "sumatrapdf*", "foxitpdf*", "foxitreader", "pdfxedit", "okular", "kindle", "calibre", "ebook-viewer", "ebook-edit"],
        WriteApps = ["winword", "excel", "powerpnt", "onenote", "outlook", "olk", "thunderbird", "soffice*", "notion", "obsidian", "notepad", "notepad++"],
        CodeApps = ["code", "cursor", "devenv", "rider64", "idea64", "pycharm64", "webstorm64", "sublime_text", "windowsterminal", "powershell", "pwsh", "cmd", "claude", "zed", "studio64", "unity", "godot*", "unrealeditor"],
        CreateApps = ["photoshop", "illustrator", "afterfx", "adobe premiere pro", "gimp*", "blender", "resolve", "krita", "mspaint", "inkscape", "figma", "audacity", "ableton*", "fl64", "obs64", "affinity*", "lightroom"],
        ChatApps = ["discord", "slack", "teams", "ms-teams", "whatsapp*", "telegram", "signal", "zoom"],
        MusicSites = ["YouTube Music", "Spotify", "SoundCloud", "Deezer", "TIDAL", "Apple Music"],
        VideoSites = ["YouTube", "Netflix", "Twitch", "Disney+", "Prime Video", "Mediathek", "Joyn", "RTL+", "Crunchyroll", "Plex", "Jellyfin", "Vimeo", "DAZN", "Paramount+", "WOW |", "Filme & TV", "Media Player"],
        GameFolders = ["steamapps", "Epic Games", "XboxGames", "GOG Games", "GOG Galaxy\\Games", "Riot Games", "EA Games", "Ubisoft Game Launcher\\games"],
        NoGames = ["epicgameslauncher", "riotclient*", "wallpaper32", "wallpaper64", "blender"];
    static string Names(string[] names) => string.Join(", ", names.Distinct().Select(Quote));
    /// <summary>Id, name, how it is recognized and what the editor pretends.</summary>
    static readonly (string Id, string Name, string When, string Pretend)[] Shipped =
    [
        ("game", "Spiel", $"any(\n    [folder({Names(GameFolders)}), not(front({Names(NoGames)}))],\n    [fullscreen(), not(front({Names([.. Browsers, .. VideoApps, .. MusicApps, .. ReadApps, .. WriteApps, .. CodeApps, .. CreateApps, .. ChatApps, .. NoGames, "explorer", "applicationframehost", "powerpnt"])}))],\n  )", "activity: 'game', open: ['game'], fullscreen: true, cpu: 55, gpu: 90"),
        ("video", "Video", $"any(\n    [site({Names(VideoSites)}), not(site({Names(MusicSites)}))],\n    [front({Names(VideoApps)})],\n  )", "activity: 'video', open: ['video'], sound: 0.3, playing: true, fullscreen: true"),
        ("music", "Musik", $"any(\n    [front({Names(MusicApps)})],\n    [site({Names(MusicSites)})],\n  )", "activity: 'music', open: ['music'], sound: 0.4, playing: true"),
        ("code", "Programmieren", $"any(\n    [front({Names(CodeApps)})],\n    [site('GitHub', 'GitLab', 'Stack Overflow', 'localhost')],\n  )", "activity: 'code', open: ['code']"),
        ("write", "Schreiben", $"any(\n    [front({Names(WriteApps)})],\n    [site('Google Docs', 'Google Sheets', 'Google Slides', 'Gmail', 'Outlook', 'Notion')],\n  )", "activity: 'write', open: ['write']"),
        ("read", "Lesen", $"any(\n    [front({Names(ReadApps)})],\n    [site('.pdf', '.epub', 'Kindle', 'Wikipedia', 'Kobo', 'Tolino'), not(site({Names([.. VideoSites, .. MusicSites])}))],\n  )", "activity: 'read', open: ['read']"),
        ("create", "Kreativ", $"[front({Names(CreateApps)})]", "activity: 'create', open: ['create']"),
        ("chat", "Chat", $"any(\n    [front({Names(ChatApps)})],\n    [site('WhatsApp', 'Discord', 'Telegram', 'Messenger', 'Signal', 'Microsoft Teams', 'Slack')],\n  )", "activity: 'chat', open: ['chat']"),
        ("web", "Surfen", $"[front({Names(Browsers)})]", "activity: 'web', open: ['web']"),
        ("hot", "CPU am Limit", "[above('cpu.load', 88)]", "cpu: 97"),
        ("break", "Pause", "[idle(180), not(talking())]", "idle: 300"),
        ("away", "Lange weg", "[idle(600), not(talking())]", "idle: 3000"),
        ("night", "Nachts", "[between('22:00', '06:00')]", "hour: 2"),
        ("muted", "Mikro aus", "[muted()]", "muted: true"),
        ("locked", "Gesperrt", "[locked()]", "locked: true"),
        ("asleep", "Ruhezustand", "[asleep()]", "asleep: true"),
    ];
    static string Quote(string text) => "'" + text.Replace("\\", "\\\\").Replace("'", "\\'") + "'";
    public static string ShippedCode(string id)
    {
        var s = Array.Find(Shipped, x => x.Id == id);
        return s.Id == null ? "" : $"situation({{\n  name: {Quote(T(s.Name))},\n\n  // How it is recognized: in any(…) one of the lists is enough, in a list everything must hold\n  when: {s.When},\n\n  // What the editor preview pretends to show a key in this situation\n  pretend: {{ {s.Pretend} }},\n}});\n";
    }
    public static IEnumerable<string> ShippedIds => Shipped.Select(s => s.Id);

    /// <summary>Every situation with its code: own ones first in their order, then the built-in ones that are not replaced.</summary>
    public static List<(string Id, string Code, bool Own, bool Shipped)> All(Config config)
    {
        var list = config.Situations.Select(s => (s.Id, s.Code, true, ShippedIds.Contains(s.Id))).ToList();
        foreach (var id in ShippedIds) if (!list.Exists(x => x.Id == id)) list.Add((id, ShippedCode(id), false, true));
        return list;
    }

    static readonly Dictionary<string, SituationScript?> Scripts = [];
    static readonly Lock Gate = new();
    static HashSet<string> _running = [];
    static long _runningRead = long.MinValue / 2;
    static Sensors? _sensors;
    public static void Use(Sensors sensors) => _sensors = sensors;

    /// <summary>The editor asks: what was in front before it counts, else nothing could be tried.</summary>
    static bool _trying;
    static Activity.Window Front => Activity.Last is var seen && _trying ? seen.Before : Activity.Last.Front;
    static bool Window(string what, string names)
    {
        var list = names.Split('\n', StringSplitOptions.RemoveEmptyEntries);
        bool Title(Activity.Window w) => list.Any(n => w.Title.Contains(n, StringComparison.OrdinalIgnoreCase));
        bool App(string app) => list.Any(n => Fits(n, app));
        switch (what)
        {
            case "front": return App(Front.App);
            case "visible": return Activity.Last.Open.Any(w => App(w.App));
            case "folder": return list.Any(n => Front.Path.Contains(n, StringComparison.OrdinalIgnoreCase));
            case "site": return Front.Web && Title(Front);
            case "siteOpen": return Activity.Last.Open.Any(w => w.Web && Title(w));
            case "title": return Title(Front);
            case "fullscreen": return Front.Fullscreen;
            default:
                if (Environment.TickCount64 - _runningRead > 3000) { _running = PageSelector.RunningApps(); _runningRead = Environment.TickCount64; }
                return _running.Any(App);
        }
    }
    static bool _talking;
    static long _talkingRead = long.MinValue / 2;
    /// <summary>Windows notes for each program since when it uses the microphone. Games and audio tools keep it open all the time, so only programs to talk with count.</summary>
    public static bool Talking()
    {
        if (Environment.TickCount64 - _talkingRead < 3000) return _talking;
        _talkingRead = Environment.TickCount64;
        bool Uses(RegistryKey all, string name, string app)
        {
            if (!ChatApps.Concat(Browsers).Any(n => Fits(n, app)) && !ChatApps.Any(n => name.Contains(n.TrimEnd('*'), StringComparison.OrdinalIgnoreCase) && !name.Contains('#'))) return false;
            using var one = all.OpenSubKey(name);
            return one?.GetValue("LastUsedTimeStart") is > 0L && one.GetValue("LastUsedTimeStop") is 0L;
        }
        try
        {
            using var packaged = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone");
            using var plain = packaged?.OpenSubKey("NonPackaged");
            return _talking = packaged?.GetSubKeyNames().Any(name => Uses(packaged, name, name)) == true || plain?.GetSubKeyNames().Any(name => Uses(plain, name, Path.GetFileNameWithoutExtension(name.Replace('#', '\\')))) == true;
        }
        catch (Exception e) when (e is System.Security.SecurityException or IOException or UnauthorizedAccessException) { return _talking = false; }
    }
    static bool Fits(string name, string app)
    {
        name = name.Trim();
        if (name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) name = name[..^4];
        return name.EndsWith('*') ? name.Length > 1 && app.StartsWith(name[..^1], StringComparison.OrdinalIgnoreCase) : name.Equals(app, StringComparison.OrdinalIgnoreCase);
    }
    static double Sensor(string id) { _sensors?.Want(id, 2000); return _sensors?.Get(id) ?? double.NaN; }

    /// <summary>The script of some code, made once. Throws when the code is wrong.</summary>
    public static SituationScript Script(string code)
    {
        lock (Gate)
        {
            if (Scripts.TryGetValue(code, out var known)) return known ?? throw new ScriptException(T("Der Code dieser Situation hat einen Fehler."), 0);
            if (Scripts.Count > 200) Scripts.Clear();
            try { var made = new SituationScript(code, Window, Sensor); Scripts[code] = made; return made; }
            catch { Scripts[code] = null; throw; }
        }
    }

    /// <summary>The ids and names of the situations that hold now. A situation with a broken code never holds.</summary>
    public static (List<string> Ids, List<string> Names) Now(Config config, SceneState pc)
    {
        var json = JsonSerializer.Serialize(pc, Json);
        List<string> ids = [], names = [];
        foreach (var (id, code, _, _) in All(config))
        {
            try
            {
                var script = Script(code);
                bool holds;
                lock (Gate) holds = script.Holds(json);
                if (holds) { ids.Add(id); names.Add(script.Name); }
            }
            catch (ScriptException) { }
        }
        return (ids, names);
    }

    /// <summary>For the editor: every situation with its name, whether it holds now, its pretend values and a problem in its code.</summary>
    public static object Describe(Config config, SceneState pc)
    {
        var json = JsonSerializer.Serialize(pc, Json);
        return All(config).Select(x =>
        {
            try
            {
                var script = Script(x.Code);
                bool holds;
                lock (Gate) { _trying = true; try { holds = script.Holds(json); } finally { _trying = false; } }
                return (object)new { id = x.Id, code = x.Code, own = x.Own, shipped = x.Shipped, name = script.Name, holds, pretend = script.Pretend };
            }
            catch (ScriptException e) { return new { id = x.Id, code = x.Code, own = x.Own, shipped = x.Shipped, name = x.Id, holds = false, pretend = new JsonObject(), problem = e.Full }; }
        }).ToList();
    }

    /// <summary>Checks the code of one situation, and whether it holds now.</summary>
    public static object Try(string code, SceneState pc)
    {
        try
        {
            var script = Script(code);
            var json = JsonSerializer.Serialize(pc, Json);
            bool holds;
            JsonNode? parts;
            lock (Gate) { _trying = true; try { (holds, parts) = (script.Holds(json), script.Parts(json)); } finally { _trying = false; } }
            var before = Activity.Last.Before;
            return new { holds, front = new { app = before.App, title = before.Title, path = before.Path, web = before.Web, fullscreen = before.Fullscreen }, parts, name = script.Name, pretend = script.Pretend, problem = (string?)null, line = 0, pc };
        }
        catch (ScriptException e) { return new { holds = false, parts = (JsonNode?)null, name = "", pretend = new JsonObject(), problem = (string?)e.Message, line = e.Line, pc }; }
    }
}
