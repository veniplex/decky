using System.Globalization;
using System.Text.RegularExpressions;

namespace DeckApp;

/// <summary>
/// The blocks that come with the app. Their code is written here in the language of the user and in one look,
/// with simple drawing lines that the designer can read. Nobody changes them: editing one makes an own copy.
/// </summary>
static partial class Library
{
    /// <summary>More: one of the less common sensors, which the catalog only shows on request. Looks: the code for each look on its own, so that the designer can read the copy of a key with several.</summary>
    public sealed record Entry(string Id, string Category, string Section, string Name, string Code, bool More = false, string? Group = null, bool Hidden = false, string[]? Looks = null, Dictionary<string, Drawn>? Styles = null);
    /// <summary>The code of a block in another design than the standard one.</summary>
    public sealed record Drawn(string Code, string[]? Looks);

    const string ForSensor = "sensor:";
    const string Coral = "#FF6B5E", Orange = "#FFA63D", Sun = "#FFD84D", Green = "#4FD08A", Blue = "#2B62F0", Violet = "#6D3FE0", Pink = "#FF9CCD", Night = "#48425E", Slate = "#51659C", Red = "#E0342B";

    /// <summary>For names and units. Set once by the engine.</summary>
    public static Sensors? Sensors { get; set; }

    // ---- Code

    public static string Quote(string text) => $"'{text.Replace("\\", "\\\\").Replace("'", "\\'").Replace("\r", "").Replace("\n", "\\n")}'";
    static string Number(double number) => number.ToString(CultureInfo.InvariantCulture);
    static string Option(string kind, string label, string value) => $"{kind}({Quote(label)}, {value})";

    static string Make(string name, string[] options, string? read, string[]? draw, string? press = null, double every = 1, string arguments = "g, o, value", string? field = null, string? left = null, string? right = null)
    {
        var code = $"key({{\n  name: {Quote(name)},\n\n  // What you set on every key on its own\n  options: {{\n{string.Concat(options.Select(o => $"    {o},\n"))}  }},\n";
        if (field != null) code += $"\n  // The kind of place it is made for\n  field: '{field}',\n";
        if (read != null) code += $"\n  data: {{ every: {Number(every)}, read: {read} }},\n";
        if (draw != null) code += $"\n  draw({arguments}) {{\n{string.Concat(draw.Select(l => $"    {l}\n"))}  }},\n";
        if (press != null) code += $"\n  press: {press},\n";
        if (left != null) code += $"\n  // Each step of the dial\n  left: {left},\n  right: {right},\n";
        return code + "});\n";
    }

    static string LabelIs(string text) => "label: " + Option("text", T("Beschriftung"), Quote(text));
    static string ColorIs(string hex) => "color: " + Option("color", T("Farbe"), Quote(hex));
    static string Words(string style, string name, string label, string text, string color, string? press = null) =>
        Make(name, [LabelIs(label), "text: " + Option("text", T("Text"), Quote(text)), ColorIs(color)], null, Look(style, "o.text", "", false), press);
    static string Do(string what, string with) => $"{what}({Quote(with)})";

    static string SensorCode(string style, string id)
    {
        var start = id == "ping" ? DeckApp.Sensors.UsualPing : id; // so that everyone sees where it goes
        id = DeckApp.Sensors.Kind(id);
        var unit = UnitOf(id);
        if (id.StartsWith("net:")) id = "lan." + id[(id.LastIndexOf(':') + 1)..]; // looks like the network in general
        bool cpu = id.Contains("cpu"), gpu = id.Contains("gpu") || id.Contains("vram");
        var label = id switch { "ram.used" => "RAM", "vram.load" => "VRAM", "lan.mbit" or "lan.load" or "lan.down" or "lan.up" => "LAN", "ping" => "Ping", _ when cpu => "CPU", _ when gpu => "GPU", _ => Regex.Replace(Sensors?.Find(id)?.Name ?? id, "^.*?: ", "") is var name && name.Length > 10 ? name[..10] : name };
        var color = id.Contains("ram") && !gpu ? Sun : unit == "RPM" ? Blue : cpu ? Coral : gpu ? Green : id.StartsWith("lan") || id == "ping" ? Pink : Violet;
        int most = unit switch { "RPM" => 3000, "W" => 300, "MHz" => 6000, "V" => 2, "GB" => 32, "ms" => 60, _ => 100 };
        return Make(NameOf(start),
        [
            "sensor: " + Option("measure", T("Messwert"), Quote(start)), LabelIs(label), ColorIs(color), "unit: " + Option("text", T("Einheit"), Quote(unit)),
            $"decimals: choice({Quote(T("Nachkommastellen"))}, [0, 1, 2], 0)", "min: " + Option("number", T("Skala von"), "0"), "max: " + Option("number", T("Skala bis"), Number(most)), "warn: " + Option("number", T("Blinkt rot über"), "null"),
        ], "o => sensor(o.sensor)", Look(style, "value", "o.unit", true));
    }

    // ---- Sensors

    /// <summary>Name, unit, color and top of the scale of a sensor, as JSON for sensor.info(id) in key code.</summary>
    public static string Describe(string id)
    {
        id = DeckApp.Sensors.Kind(id);
        var unit = UnitOf(id);
        if (id.StartsWith("net:")) id = "lan." + id[(id.LastIndexOf(':') + 1)..]; // looks like the network in general
        bool cpu = id.Contains("cpu"), gpu = id.Contains("gpu") || id.Contains("vram");
        bool fan = unit == "RPM";
        var label = id switch { "ram.used" or "ram.load" or "ram.free" => "RAM", "vram.load" or "vram.used" => "VRAM", "case.fan" => T("Gehäuse"), "disk.read" => T("Lesen"), "disk.write" => T("Schreiben"), "disk.load" => T("Festplatte"), "battery" => T("Akku"),
            _ when id.StartsWith("disk:") || id.StartsWith("space:") => $"{id[(id.IndexOf(':') + 1)..][..2]} {T(id.Split(':')[^1] switch { "read" => "Lesen", "write" => "Schreiben", "free" => "Frei", "used" => "Belegt", _ => "Last" })}", "lan.mbit" or "lan.load" or "lan.down" or "lan.up" => "LAN", "ping" => "Ping", _ when cpu => "CPU", _ when gpu => "GPU", _ => Regex.Replace(Sensors?.Find(id)?.Name ?? id, "^.*?: ", "") is var name && name.Length > 10 ? name[..10] : name };
        if (unit == "°") label += " " + T("Temp");
        else if (unit == "W") label += " Watt";
        else if (unit == "MHz") label += " " + T("Takt");
        else if (fan && (cpu || gpu)) label += " " + T("Lüfter");
        var color = id.Contains("ram") && !gpu ? Sun : fan ? Blue : cpu ? Coral : gpu ? Green : id.StartsWith("lan") || id == "ping" ? Pink : Violet;
        object most = unit switch { "RPM" => 3000, "W" => 300, "MHz" => 6000, "V" => 2, "GB" => id.StartsWith("space:") ? SizeOf(id[6..8]) : 32, "ms" => 60, "MB/s" => "auto", _ => 100 };
        return System.Text.Json.JsonSerializer.Serialize(new { name = label, unit, color, max = most });
    }

    /// <summary>The ways to show a value. Each is plain lines that the designer can read.</summary>
    static (string Name, string[] Draw)[] Shown(string style) => [("Graph", Reading(style, 0)), ("Tacho", Reading(style, 1)), ("Balken", Reading(style, 2))];

    /// <summary>A key for a sensor. Any other one can be chosen, then name, unit and scale follow it.</summary>
    /// <param name="look">Only this way to show it, or null for an option to choose one.</param>
    static string Measure(string style, string name, string sensor, string color, int? look = null, string warn = "null")
    {
        var looks = Shown(style);
        string[] draw = look is { } one ? looks[one].Draw : [.. looks.SelectMany((l, i) => (string[])[i == 0 ? "if (o.look === 0) {" : $"}} else if (o.look === {i}) {{", .. l.Draw.Select(line => "  " + line)]), "}"];
        return Make(name,
        [
            .. look == null ? [$"look: variant({Quote(T("Darstellung"))}, [{string.Join(", ", looks.Select(l => Quote(T(l.Name))))}], 0)"] : Array.Empty<string>(),
            "sensor: " + Option("measure", T("Messwert"), Quote(sensor)), "label: " + Option("text", T("Beschriftung (leer: automatisch)"), "''"), ColorIs(color),
            $"decimals: choice({Quote(T("Nachkommastellen"))}, [0, 1, 2], 0)", "min: " + Option("number", T("Skala von"), "0"), "max: " + Option("number", T("Skala bis (leer: automatisch)"), "null"), "warn: " + Option("number", T("Blinkt rot über"), warn),
        ], "o => sensor(o.sensor)", ["const s = sensor.info(o.sensor);", "o = { ...o, label: o.label || s.name, unit: s.unit, max: o.max ?? s.max };", .. draw]);
    }

    /// <summary>GB of a whole drive, so that the bar shows how full it is.</summary>
    static object SizeOf(string drive) { try { return Math.Round(new DriveInfo(drive).TotalSize / 1073741824.0); } catch (Exception e) when (e is IOException or ArgumentException or UnauthorizedAccessException) { return "auto"; } }

    /// <summary>Known from the id alone when the sensor does not answer yet.</summary>
    static string UnitOf(string id) => Sensors?.Find(id)?.Unit ?? (id.Contains("temperature") ? "°" : id.Contains("fan") ? "RPM" : id.Contains("power") ? "W" : id.Contains("clock") ? "MHz" : id.Contains("voltage") ? "V" : "%");

    static readonly (Regex Pattern, string Name)[] Usual =
    [
        (new("^cpu\\.load$"), "CPU-Last"), (new("cpu/\\d+/temperature"), "CPU-Temperatur"), (new("^gpu\\.load$"), "GPU-Last"), (new("gpu.*/temperature"), "GPU-Temperatur"), (new("^vram\\.load$"), "Grafikspeicher"),
        (new("^ram\\.used$"), "Arbeitsspeicher"), (new("lpc.*/fan"), "Lüfter"), (new("^lan\\.mbit$"), "Netzwerk"), (new("^ping$"), "Ping"),
    ];
    /// <summary>The common sensors with their short names.</summary>
    static Dictionary<string, string> Common()
    {
        var (all, found) = (Sensors?.Available().Select(s => s.Id).ToList() ?? [], new Dictionary<string, string>());
        foreach (var (pattern, name) in Usual) if (all.Find(pattern.IsMatch) is { } id) found[id] = T(name);
        return found;
    }
    static string NameOf(string sensor) => Common().GetValueOrDefault(sensor) ?? Sensors?.Find(sensor)?.Name ?? T("Messwert");
    static string PartOf(string id) => id.StartsWith("net:") ? T("Netzwerk") : id.Contains("cpu") ? T("Prozessor") : id.Contains("gpu") || id.Contains("vram") ? T("Grafikkarte") : id.Contains("ram") ? T("Arbeitsspeicher") : id.StartsWith("lan") || id == "ping" ? T("Netzwerk") : T("Kühlung und Sonstiges");

    // ---- Catalog

    public static readonly string[] Buddies = ["decky", "mochi", "glibber", "tinte"];
    static readonly System.Collections.Concurrent.ConcurrentDictionary<string, string> Files = new();
    /// <summary>The scenes that come with the app, with all four buddies. A page only has the name.</summary>
    static readonly string[] Scenes = ["camp", "castle", "bed", "plug"];
    /// <summary>The code of a scene that comes with the app, or the code itself.</summary>
    public static string SceneOf(string scene) => !Scenes.Contains(scene) ? scene
        : Files.GetOrAdd("scene " + scene, _ => string.Join('\n', new[] { "common", scene }.Select(file => File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "editor", "scenes", file + ".js")).Replace("\r", ""))));
    static string Buddy(string name) => WordLines().Replace(Files.GetOrAdd(name, n => string.Join('\n', new[] { n, "common" }.Select(file => File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "editor", "keys", file + ".js")).Replace("\r", "")))),
        line => Word().Replace(line.Value, word => Quote(T(word.Groups[1].Value)))).Replace("'Alles Gute'", Quote(T("Alles Gute")));
    [GeneratedRegex(@"^ {4}\w+: (variant|check|color|limits)\(.*$", RegexOptions.Multiline)] private static partial Regex WordLines();
    [GeneratedRegex("'([^']*)'")] private static partial Regex Word();

    /// <summary>Special keys with one look in every design: the pictures in the colors of Discord they had from the start.</summary>
    static string Discord(string style, string what, string name) =>
        Make(name, [], null, [$"g.image(pc.{(what == "mute" ? "muted" : "deafened")} ? 'discord_{what}_1.png' : 'discord_{what}_0.png', 0, 0, 72, 72);"], Do("discord", what));

    // ---- Keys with an icon

    static string IconIs(string name) => "icon: " + Option("icon", T("Icon"), Quote(name));

    static string Iconic(string style, string name, string icon, string color, string? press, params string[] more) => Make(name, [LabelIs(name), IconIs(icon), ColorIs(color), .. more], null, WithIcon(style, "o.icon"), press);

    /// <summary>A switch: another icon on red while it is off. state looks at pc.</summary>
    static string Switch(string style, string name, string state, string on, string off, string press, string? label = null, string color = Blue) => Make(name, [LabelIs(label ?? name), ColorIs(color)], null,
        [$"const off = {state};", .. WithIcon(style, $"off ? '{off}' : '{on}'", off: "off")], press);

    /// <summary>A key about the weather: one icon and one value on the colors of the sky.</summary>
    static string OfWeather(string style, string name, string icon, string value, string top, string bottom, string? label = null) => Make(name, [LabelIs(label ?? name), PlaceIs(), Animated], "o => weather(o.place)",
        ["const w = value || {};", .. Sky(style, Quote(top), Quote(bottom), "o.label", $"g.weather('{icon}', {{0}}, true, o.animated && t, {{1}});", $"value ? {value} : '--'")], every: 900, arguments: WithTime).Replace("\n  draw(", Moving);
    static string Animated => "animated: " + Option("check", T("Animation"), "true");
    const string WithTime = "g, o, value, t", Moving = "\n  moves: o => o.animated,\n\n  draw(";
    static string PlaceIs() => "place: " + Option("place", T("Ort"), "''");

    /// <summary>Old blocks that keys may still use. The catalog no longer shows them, so that it stays short.</summary>
    static readonly HashSet<string> Retired = ["number", "gauge", "meter", "step", "music", "open", "touch"];
    /// <summary>The keys for a sensor: id, name, sensor, color and where it warns.</summary>
    static readonly (string Id, string Name, string Sensor, string Color, string Warn)[] Measures =
    [
        ("cpu", "CPU-Auslastung", "cpu.load", Coral, "null"), ("cputemp", "CPU-Temperatur", "cpu.temp", Coral, "90"), ("gpu", "GPU-Auslastung", "gpu.load", Green, "null"), ("gputemp", "GPU-Temperatur", "gpu.temp", Green, "90"),
        ("ram", "RAM-Auslastung", "ram.load", Sun, "null"), ("vram", "VRAM-Auslastung", "vram.load", Sun, "null"), ("cpufan", "CPU-Lüfter", "cpu.fan", Blue, "null"), ("gpufan", "GPU-Lüfter", "gpu.fan", Blue, "null"),
        ("ping", "Ping", DeckApp.Sensors.UsualPing, Pink, "null"), ("lan", "LAN-Auslastung", "lan.mbit", Pink, "null"), ("diskread", "Festplatte lesen", "disk.read", Violet, "null"), ("diskwrite", "Festplatte schreiben", "disk.write", Violet, "null"),
        ("space", "Freier Speicherplatz", "space:C:free", Violet, "null"), ("gpupower", "GPU-Verbrauch", "gpu.power", Green, "null"), ("battery", "Akku", "battery", Green, "null"), ("measure", "Anderer Messwert", "cpu.load", Violet, "null"),
    ];

    static readonly (string Id, string Category, string Name, Func<string, string, string> Code)[] Fixed =
    [
        .. Measures.Select(m => (m.Id, "Messwerte", m.Name, (Func<string, string, string>)((d, n) => Measure(d, n, m.Sensor, m.Color, null, m.Warn)))),
        ("number", "Messwerte", "Messwert als Zahl", (d, n) => Measure(d, n, "cpu.load", Coral, 0)), ("gauge", "Messwerte", "Messwert als Tacho", (d, n) => Measure(d, n, "cpu.load", Coral, 1)), ("meter", "Messwerte", "Messwert als Balken", (d, n) => Measure(d, n, "cpu.load", Coral, 2)),

        ("page", "Navigation", "Seite öffnen", (d, n) => Iconic(d, n, "layout-grid", Violet, Do("page", "default"))), ("home", "Navigation", "Startseite", (d, n) => Iconic(d, n, "home", Violet, Do("page", "default"))),
        ("back", "Navigation", "Zurück", (d, n) => Iconic(d, n, "arrow-back-up", Violet, Do("page", "@back"))), ("previous", "Navigation", "Vorige Seite", (d, n) => Iconic(d, n, "arrow-left", Violet, Do("page", "@previous"))),
        ("next", "Navigation", "Nächste Seite", (d, n) => Iconic(d, n, "arrow-right", Violet, Do("page", "@next"))),

        ("play", "Medien", "Play/Pause", (d, n) => Make(n, [LabelIs(n), ColorIs(Blue)], "() => pc.playing ? 1 : 0", WithIcon(d, "value ? 'player-pause-filled' : 'player-play-filled'"), Do("media", "play"), every: 0.5)),
        ("rewind", "Medien", "Voriger Titel", (d, n) => Iconic(d, n, "player-skip-back-filled", Blue, Do("media", "previous"))), ("track", "Medien", "Nächster Titel", (d, n) => Iconic(d, n, "player-skip-forward-filled", Blue, Do("media", "next"))),
        ("quieter", "Medien", "Leiser", (d, n) => Iconic(d, n, "volume-minus", Blue, "o => volume('-' + o.step)", StepIs())), ("louder", "Medien", "Lauter", (d, n) => Iconic(d, n, "volume-plus", Blue, "o => volume('+' + o.step)", StepIs())),
        ("volume", "Medien", "Lautstärke", (d, n) => Make(n, [LabelIs(n), ColorIs(Blue)], "() => pc.silent ? -1 : pc.volume", VolumeLines(d), Do("volume", "mute"), every: 0.3)),
        ("silent", "Medien", "Ton stumm", (d, n) => Switch(d, n, "pc.silent", "volume", "volume-off", Do("volume", "mute"))), ("mic", "Medien", "Mikrofon stumm", (d, n) => Switch(d, n, "pc.micOff", "microphone", "microphone-off", Do("mic", "toggle"))),

        ("mute", "Discord", "Discord: Mikrofon stumm", (d, n) => Discord(d, "mute", n)), ("deafen", "Discord", "Discord: Ton stumm", (d, n) => Discord(d, "deafen", n)),

        ("launch", "Starten", "Programm öffnen", (d, n) => Make(n, ["target: " + Option("path", T("Programm oder Datei"), "''"), "label: " + Option("text", T("Beschriftung (leer: automatisch)"), "''"), ColorIs(Green)], null,
            [$"const name = o.label || o.target.split(/[\\\\/]/).pop().replace(/\\.\\w+$/, '') || {Quote(n)};", .. WithIcon(d, "'app-window'", label: "name").Select(Program).OfType<string>()], "o => open(o.target)")),
        ("folder", "Starten", "Ordner öffnen", (d, n) => Make(n, ["target: " + Option("folder", T("Ordner"), Quote("%USERPROFILE%")), LabelIs(n), IconIs("folder"), ColorIs(Green)], null, WithIcon(d, "o.icon"), "o => open(o.target)")),
        ("web", "Starten", "Webseite öffnen", (d, n) => Iconic(d, n, "world", Green, "o => open(/^\\w+:/.test(o.address) ? o.address : 'https://' + o.address)", "address: " + Option("text", T("Adresse"), Quote("youtube.com")))),
        ("keys", "Starten", "Hotkey drücken", (d, n) => Iconic(d, n, "keyboard", Green, Do("keys", "Ctrl+Shift+M"))),
        ("type", "Starten", "Text tippen", (d, n) => Iconic(d, n, "typography", Green, "o => type(o.text)", "text: " + Option("text", T("Text, der getippt wird"), Quote(T("Viele Grüße"))))),

        ("lock", "Windows", "PC sperren", (d, n) => Iconic(d, n, "lock", Slate, Do("power", "lock"))), ("sleep", "Windows", "Energie sparen", (d, n) => Iconic(d, n, "moon", Slate, Do("power", "sleep"))),
        ("shot", "Windows", "Screenshot", (d, n) => Iconic(d, n, "screenshot", Slate, Do("keys", "Win+Shift+S"))), ("desktop", "Windows", "Desktop zeigen", (d, n) => Iconic(d, n, "device-desktop", Slate, Do("keys", "Win+D"))),
        ("tasks", "Windows", "Task-Manager", (d, n) => Iconic(d, n, "activity", Slate, Do("keys", "Ctrl+Shift+Escape"))), ("explorer", "Windows", "Explorer", (d, n) => Iconic(d, n, "folder", Slate, Do("keys", "Win+E"))),
        ("copy", "Windows", "Kopieren", (d, n) => Iconic(d, n, "copy", Slate, Do("keys", "Ctrl+C"))), ("paste", "Windows", "Einfügen", (d, n) => Iconic(d, n, "clipboard", Slate, Do("keys", "Ctrl+V"))),
        ("clips", "Windows", "Zwischenablage", (d, n) => Iconic(d, n, "clipboard-text", Slate, Do("keys", "Win+V"))), ("settings", "Windows", "Einstellungen", (d, n) => Iconic(d, n, "settings", Slate, Do("open", "ms-settings:"))),

        ("weather", "Wetter", "Wetter", (d, n) => Make(n, [PlaceIs(), Animated], "o => weather(o.place)",
            ["const w = value || { code: 3, day: true }, [top, bottom] = sky(w.code, w.day);", .. Sky(d, "top", "bottom", $"w.place || {Quote(n)}", "g.weather(w.code, {0}, w.day, o.animated && t);", "value ? Math.round(w.temp) + '°' : '--'", 23)], every: 900, arguments: WithTime).Replace("\n  draw(", Moving)),
        ("forecast", "Wetter", "Vorhersage", (d, n) => Make(n, [PlaceIs(), $"day: variant({Quote(T("Tag"))}, [{Quote(T("Morgen"))}, {Quote(T("Übermorgen"))}, {Quote(T("In drei Tagen"))}], 0)", Animated], "o => weather(o.place)",
            ["const w = value?.days[o.day + 1] || { code: 3 }, [top, bottom] = sky(w.code);", .. Sky(d, "top", "bottom", $"[{Quote(T("Morgen"))}, {Quote(T("Übermorgen"))}, time('dddd', Date.now() / 1000 + 259200)][o.day]", "g.weather(w.code, {0}, true, o.animated && t);", "value ? `${Math.round(w.max)}° / ${Math.round(w.min)}°` : '--'", 18)], every: 900, arguments: WithTime).Replace("\n  draw(", Moving)),
        ("rain", "Wetter", "Regenwahrscheinlichkeit", (d, n) => OfWeather(d, n, "umbrella", "Math.round(w.rain) + ' %'", "#26415F", "#4D7396", T("Regen"))), ("wind", "Wetter", "Wind", (d, n) => OfWeather(d, n, "wind", "Math.round(w.wind) + ' ' + w.speed", "#1F6F78", "#4FA7A5")),
        ("sunrise", "Wetter", "Sonnenaufgang", (d, n) => OfWeather(d, n, "sunrise", "w.sunrise", "#3B4A9C", "#E8836B")), ("sunset", "Wetter", "Sonnenuntergang", (d, n) => OfWeather(d, n, "sunset", "w.sunset", "#3A2A6B", "#D1577A")),
        ("uv", "Wetter", "UV-Index", (d, n) => OfWeather(d, n, "sun", "Math.round(w.uv)", "#6A3FB5", "#A678E0")),

        ("clock", "Anzeige", "Uhrzeit", (d, n) => Make(n, [LabelIs(T("Uhr")), ColorIs(d == Pop ? "#8450F2" : Night), "seconds: " + Option("check", T("Sekunden anzeigen"), "false")], "o => time(o.seconds ? 'seconds' : 'time')", ClockLines(d))),
        ("date", "Anzeige", "Datum", (d, n) => Make(n, [ColorIs(d == Pop ? "#F0444C" : Night), "numbers: " + Option("check", T("Nur Zahlen"), "false")], "o => [time('dddd'), time(o.numbers ? 'day' : '%d'), time(o.numbers ? 'yyyy' : 'MMMM')]", DateLines(d), every: 30)),
        ("countdown", "Anzeige", "Timer", (d, n) => "// When it ends, or 0 while it does not run\nlet end = 0;\n// How long it blinks at the end, in ms\nconst blinks = 60000;\n\n" + Make(n, [LabelIs(n), $"minutes: range({Quote(T("Minuten"))}, 5, 1, 120, 1, ' min')", ColorIs(Orange)], "o => end + blinks > Date.now() ? Math.max(0, Math.ceil((end - Date.now()) / 1000)) : -1",
            TimerLines(d),
            $"o => end ? timer(o.minutes * 60, o.label + {Quote(" " + T("ist abgelaufen."))}) : timer('stop', o.label + {Quote(" " + T("ist abgelaufen."))})", every: 0.25).Replace("\n  press:", "\n  // A press starts it, the next one stops it or the blinking\n  touch: o => { end = end + blinks > Date.now() ? 0 : Date.now() + o.minutes * 60000; },\n  press:")),
        ("icon", "Anzeige", "Icon mit Text", (d, n) => Iconic(d, n, "star", Violet, null).Replace(LabelIs(n), LabelIs("Text"))),
        ("text", "Anzeige", "Eigener Text", (d, n) => Words(d, n, "", "Text", Violet)),
        ("image", "Anzeige", "Eigenes Bild", (_, n) => Make(n, ["picture: " + Option("picture", T("Bild"), Quote("example.png"))], null, ["g.image(o.picture, 0, 0, 72, 72);"])),
        ("file", "Anzeige", "Text aus Datei", (d, n) => Make(n, [LabelIs(T("Datei")), "path: " + Option("path", T("Datei"), "''"), ColorIs(Green)], "o => o.path ? file.text(o.path).trim().split('\\n').pop() : '?'", Look(d, "value", "", false), every: 5)),

        // ---- For the dials, the info bar and the touch points, see Fields.cs
        .. Fields,

        // ---- No longer in the catalog
        ("step", "Medien", "Lauter oder leiser", (d, n) => Make(n, [$"way: variant({Quote(T("Richtung"))}, [{Quote(T("Lauter"))}, {Quote(T("Leiser"))}], 0)", StepIs(), ColorIs(Blue)], null,
            WithIcon(d, "o.way ? 'volume-minus' : 'volume-plus'", label: $"o.way ? {Quote(T("Leiser"))} : {Quote(T("Lauter"))}"), "o => volume((o.way ? '-' : '+') + o.step)")),
        ("music", "Medien", "Musik", (d, n) => Make(n, [$"button: variant({Quote(T("Knopf"))}, [{Quote(T("Play/Pause"))}, {Quote(T("Nächster Titel"))}, {Quote(T("Voriger Titel"))}], 0)", ColorIs(Blue)], "() => pc.playing ? 1 : 0",
            WithIcon(d, "[value ? 'player-pause-filled' : 'player-play-filled', 'player-skip-forward-filled', 'player-skip-back-filled'][o.button]", label: $"[{Quote(T("Play/Pause"))}, {Quote(T("Nächster Titel"))}, {Quote(T("Voriger Titel"))}][o.button]"), "o => media(['play', 'next', 'previous'][o.button] || 'play')", every: 0.5)),
        ("open", "Starten", "Programm starten", (d, n) => Words(d, n, "Start", "App", Green, Do("open", "notepad.exe"))),
    ];
    /// <summary>The line with the icon of a program: its own icon if it has one. Null for the shadow below it.</summary>
    static string? Program(string line) => !line.StartsWith("g.icon('app-window', ") ? line : line.Contains("'#00000038'") ? null : $"if (!o.target || !g.program(o.target, {string.Join(", ", line.Split(", ")[1..4])})) {line}";
    static string StepIs() => $"step: range({Quote(T("Schritt"))}, 6, 2, 20, 2, ' %')";

    /// <summary>A block that comes with the app in one of the designs, or null.</summary>
    public static string? Find(string id, string style = Standard)
    {
        if (id.StartsWith(ForSensor)) return SensorCode(style, id[ForSensor.Length..]);
        if (Buddies.Contains(id)) return Buddy(id);
        return Fixed.FirstOrDefault(b => b.Id == id) is { Id: not null } found ? found.Code(style, T(found.Name)) : null;
    }

    /// <summary>Not every PC has a battery.</summary>
    static bool Hides(string id) => Retired.Contains(id) || id == "battery" && Sensors?.Get("battery") == null;

    /// <summary>Everything in the catalog, in its order.</summary>
    /// <param name="used">Blocks of keys on the deck. Those of a sensor that is not there right now are listed too.</param>
    public static List<Entry> All(IEnumerable<string>? used = null)
    {
        var list = Buddies.Select(id => new Entry(id, T("Buddies"), T("Buddies"), char.ToUpper(id[0]) + id[1..], Buddy(id), Group: "Buddies")).ToList();
        Drawn In(string style, string id, string name, Func<string, string, string> code) => new(code(style, name),
            Measures.FirstOrDefault(m => m.Id == id) is { Id: not null } m ? [.. Enumerable.Range(0, 3).Select(i => Measure(style, name, m.Sensor, m.Color, i, m.Warn))] : null);
        Entry Of(string id, string category, string section, string name, Func<string, string, string> code, string? group, bool hidden)
        {
            var usual = In(Standard, id, name, code);
            return new(id, category, section, name, usual.Code, Group: group, Hidden: hidden, Looks: usual.Looks, Styles: Styles[1..].ToDictionary(style => style, style => In(style, id, name, code)));
        }
        list.AddRange(Fixed.Select(b => Of(b.Id, T(b.Category), T(b.Category), T(b.Name), b.Code, Hides(b.Id) ? null : b.Category, Hides(b.Id))));
        // Not in the catalog, but keys from before may still use one block for each sensor
        foreach (var id in (Sensors?.Available().Select(s => s.Id) ?? []).Union((used ?? []).Where(b => b.StartsWith(ForSensor)).Select(b => b[ForSensor.Length..]))) list.Add(Of(ForSensor + id, "PC", PartOf(id), NameOf(id), (style, _) => SensorCode(style, id), null, true));
        return list;
    }
}
