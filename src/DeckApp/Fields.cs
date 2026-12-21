namespace DeckApp;

/// <summary>The built-in blocks for places that are no keys: dials with their part of the touch strip (200 x 100), the info bar (248 x 58) and the touch points.</summary>
static partial class Library
{
    /// <summary>What a touch point shows until the user chooses another color.</summary>
    public const string TouchColor = "#8D68F5";

    static string By(int usual) => $"step: range({Quote(T("Schritt"))}, {usual}, 1, 10, 1, ' %')";

    static string Dial(string name, string[] options, string? read, string[] draw, string? press, string left, string right, double every = 0.2) =>
        Make(name, options, read, draw, press, every, field: "dial", left: left, right: right);

    /// <summary>Name, icon and a word or value over a bar. The code before it sets off, shown and level.</summary>
    static string[] Dialed(string style, string icon, string bar = "level")
    {
        string back = style switch { Pur => "g.rect(0, 0, 200, 100, '#000000');", Pop => $"g.fade(0, 0, 200, 100, mix(off ? '{Red}' : o.color, '#FFFFFF', 0.22), mix(off ? '{Red}' : o.color, '#FFFFFF', 0.07));", _ => "g.rect(0, 0, 200, 100, '#15173A');" };
        string ink = style == Pop ? $"ink(off ? '{Red}' : o.color)" : "'#FFFFFF'", tone = style switch { Pur => "off ? '#FF5C62' : lit(o.color)", Pop => ink, _ => $"off ? '{Red}' : o.color" }, font = style == Pop ? "black" : "narrow";
        return
        [
            back, $"g.text(o.label, 14, 20, 15, {(style == Pur ? "'#C9C6D6'" : ink)}, 'left', 140, '{font}');", $"g.icon({icon}, 174, 22, 24, {tone}, 2);",
            $"g.text(shown, 14, 51, off ? 27 : 36, {(style == Pop ? ink : "off ? '#FF8A8F' : '#FFFFFF'")}, 'left', 172, '{font}');",
            $"g.rect(14, 78, 172, 8, {(style == Pop ? "'#00000030'" : "mix(" + tone + ", '#000000', 0.7)")}, 4);", $"if ({bar} > 0) g.rect(14, 78, Math.max(8, 172 * Math.min(1, {bar} / 100)), 8, {tone}, 4);",
        ];
    }

    static string Level(string style, string name, string color, string read, string icon, string off, string kind) => Dial(name, [LabelIs(name), ColorIs(color), By(kind == "volume" ? 2 : 5)], read,
        [$"const off = value < 0, level = off ? 0 : value ?? 0, shown = off ? {Quote(T(off))} : Math.round(level) + ' %';", .. Dialed(style, icon)],
        Do(kind, kind == "volume" ? "mute" : "toggle"), $"o => {kind}('-' + o.step)", $"o => {kind}('+' + o.step)");

    static string BarBack(string style, string color) => style switch { Pur => "g.rect(0, 0, 248, 58, '#000000');", Pop => $"g.fade(0, 0, 248, 58, mix({color}, '#FFFFFF', 0.22), mix({color}, '#FFFFFF', 0.07));", _ => "g.rect(0, 0, 248, 58, '#15173A');" };
    static string BarInk(string style) => style == Pop ? "ink(o.color)" : "'#FFFFFF'";
    static string BarFont(string style) => style == Pop ? "black" : "narrow";

    static readonly (string Id, string Category, string Name, Func<string, string, string> Code)[] Fields =
    [
        ("dialvolume", "Drehregler", "Lautstärke", (d, n) => Level(d, n, "#3E8BFF", "() => pc.silent ? -1 : pc.volume", "off ? 'volume-off' : 'volume'", "Stumm", "volume")),
        ("dialmic", "Drehregler", "Mikrofon", (d, n) => Level(d, n, "#FF5C8A", "() => pc.micOff ? -1 : pc.mic", "off ? 'microphone-off' : 'microphone'", "Stumm", "mic")),
        ("dialmusic", "Drehregler", "Musik", (d, n) => Dial(n, [LabelIs(n), ColorIs("#35C46B")], "() => pc.playing ? 1 : 0",
        [
            .. Dialed(d, "'music'").Take(2).Select(l => l.Replace("off ? '" + Red + "' : ", "")), $"const paint = {(d == Pop ? "ink(o.color)" : d == Pur ? "lit(o.color)" : "o.color")};",
            "g.icon('player-skip-back-filled', 44, 62, 26, paint);", "g.ellipse(100, 62, 25, 25, paint);", $"g.icon(value ? 'player-pause-filled' : 'player-play-filled', 100, 62, 26, {(d == Pop ? "o.color" : "ink(paint)")});", "g.icon('player-skip-forward-filled', 156, 62, 26, paint);",
        ], Do("media", "play"), Do("media", "previous"), Do("media", "next"), 0.5)),
        ("dialbrightness", "Drehregler", "Helligkeit", (d, n) => Level(d, n, "#FFC542", "() => pc.brightness || -1", "'sun'", "Dunkel", "brightness")),
        ("dialpage", "Drehregler", "Seite", (d, n) => Dial(n, [LabelIs(n), ColorIs("#8D68F5")], "() => [pc.page, pc.pageAt, pc.pages]",
        [
            "const [shown, at, all] = value || ['', 0, 1], off = false;", .. Dialed(d, "'layout-grid'").Take(4).Select(l => l.Replace("off ? 27 : 36", "30")),
            $"for (let i = 0, n = Math.min(all, 12), w = 172 / n; i < n; i++) g.rect(14 + i * w, 78, w - 5, 8, {(d == Pop ? "i === at ? ink(o.color) : '#00000030'" : "i === at ? o.color : mix(o.color, '#000000', 0.7)")}, 4);",
        ], Do("page", "default"), Do("page", "@previous"), Do("page", "@next"))),
        ("dialtimer", "Drehregler", "Timer", (d, n) => "// When it ends, or 0 while it does not run, and the minutes that were turned in\nlet end = 0, minutes = 0;\n// How long it blinks at the end, in ms\nconst blinks = 60000;\n\n" + Dial(n,
            [LabelIs(n), $"minutes: range({Quote(T("Minuten"))}, 5, 1, 120, 1, ' min')", ColorIs("#FF9042")], "o => [end + blinks > Date.now() ? Math.max(0, Math.ceil((end - Date.now()) / 1000)) : -1, minutes || o.minutes]",
            [
                "const [left, set] = value || [-1, o.minutes], on = left >= 0, off = left === 0 && Date.now() % 1000 < 500, rest = on ? left : set * 60;",
                "const shown = `${Math.floor(rest / 60)}:${String(rest % 60).padStart(2, '0')}`, level = on ? rest / (set * 60) * 100 : 100;", .. Dialed(d, "'hourglass'").Select(l => l.Replace("off ? 27 : 36", "36")),
            ],
            $"o => end ? timer((minutes || o.minutes) * 60, o.label + {Quote(" " + T("ist abgelaufen."))}) : timer('stop', o.label + {Quote(" " + T("ist abgelaufen."))})",
            "o => { if (!end) minutes = Math.max(1, (minutes || o.minutes) - 1); }", "o => { if (!end) minutes = Math.min(120, (minutes || o.minutes) + 1); }", 0.25)
            .Replace("\n  press:", "\n  // A press starts it, the next one stops it or the blinking\n  touch: o => { end = end + blinks > Date.now() ? 0 : Date.now() + (minutes || o.minutes) * 60000; },\n\n  press:")),
        ("dial", "Drehregler", "Eigener Drehregler", (d, n) => Dial(n, [LabelIs(n), IconIs("star"), ColorIs(Violet)], null,
            [.. Dialed(d, "o.icon").Take(2).Select(l => l.Replace("off ? '" + Red + "' : ", "")), $"g.icon(o.icon, 100, 60, 46, {(d == Pop ? "ink(o.color)" : d == Pur ? "lit(o.color)" : "o.color")}, 2);"], "() => {}", "() => {}", "() => {}")),

        ("barclock", "Infoleiste", "Uhrzeit und Datum", (d, n) => Make(n, [ColorIs("#8D68F5")], "() => [time(), time('dddd'), time('day')]",
        [
            "const [now, day, date] = value || ['', '', ''];", BarBack(d, "o.color"), $"g.text(now, 14, 30, 38, {BarInk(d)}, 'left', 112, '{BarFont(d)}');", $"g.text(day, 234, 20, 15, {(d == Pop ? BarInk(d) : "lit(o.color)")}, 'right', 104, '{BarFont(d)}');", $"g.text(date, 234, 40, 15, {BarInk(d)}, 'right', 104, '{BarFont(d)}');",
        ], field: "bar")),
        ("barweather", "Infoleiste", "Wetter", (d, n) => Make(n, [PlaceIs()], "o => weather(o.place)",
        [
            "const w = value || { code: 3, day: true }, [top, bottom] = sky(w.code, w.day);", d == Pur ? "g.rect(0, 0, 248, 58, '#000000');" : "g.fade(0, 0, 248, 58, top, bottom);", "g.weather(w.code, 36, 29, 44, w.day);",
            $"g.text(value ? Math.round(w.temp) + '°' : '--', 70, 30, 36, '#FFFFFF', 'left', 70, '{BarFont(d)}', 1);", $"g.text(w.place || {Quote(n)}, 234, 20, 15, '#FFFFFF', 'right', 96, '{BarFont(d)}', 1);", $"if (value) g.text(`${{Math.round(w.max)}}° / ${{Math.round(w.min)}}°`, 234, 40, 15, '#FFFFFF', 'right', 96, '{BarFont(d)}', 1);",
        ], every: 900, field: "bar")),
        ("barpage", "Infoleiste", "Name der Seite", (d, n) => Make(n, [ColorIs("#8D68F5")], "() => [pc.page, pc.pageAt, pc.pages]",
        [
            "const [page, at, all] = value || ['', 0, 1], n = Math.min(all, 12);", BarBack(d, "o.color"), $"g.text(page, 124, 24, 25, {BarInk(d)}, 'center', 224, '{BarFont(d)}');",
            $"for (let i = 0; i < n; i++) g.ellipse(124 + (i - (n - 1) / 2) * 13, 46, 3.5, 3.5, {(d == Pop ? "i === at ? ink(o.color) : '#00000040'" : "i === at ? lit(o.color) : '#FFFFFF38'")});",
        ], every: 0.3, field: "bar")),
        ("barload", "Infoleiste", "Auslastung", (d, n) => Make(n, [ColorIs(d == Pop ? "#8D68F5" : Coral)], "() => [sensor('cpu.load'), sensor('gpu.load'), sensor('ram.load')]",
        [
            BarBack(d, "o.color"), $"['CPU', 'GPU', 'RAM'].forEach((name, i) => {{ const x = 14 + i * 77, now = value?.[i]; g.text(name, x, 16, 12, {BarInk(d)}, 'left', 30, '{BarFont(d)}'); g.text(now == null ? '--' : Math.round(now) + ' %', x + 66, 16, 14, {BarInk(d)}, 'right', 40, '{BarFont(d)}');",
            $"  g.rect(x, 33, 66, 10, {(d == Pop ? "'#00000030'" : "'#FFFFFF22'")}, 5); if (now > 0) g.rect(x, 33, Math.max(10, 66 * Math.min(1, now / 100)), 10, {(d == Pop ? "ink(o.color)" : $"[o.color, '{Green}', '{Sun}'][i]")}, 5); }});",
        ], field: "bar")),

        ("touch", "Navigation", "Sensortaste", (d, n) => Make(n, [ColorIs(TouchColor)], null, null, "() => page(me.key === 211 ? '@previous' : '@next')", field: "touch")),
    ];
}
