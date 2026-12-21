namespace DeckApp;

/// <summary>
/// The designs of the built-in keys: the same key with other drawing lines. One is chosen in the settings for all of them, and a key can have another.
/// The lower edge of a key is hard to see on the tilted deck, so the new designs keep text away from it.
/// </summary>
static partial class Library
{
    public const string Standard = "standard";
    const string Pur = "pur", Pop = "pop";
    public static readonly string[] Styles = [Standard, Pur, Pop];

    static string NameLine(string style, string label = "o.label", string? color = null) => style switch
    {
        Pur => $"g.text({label}, 36, 57, 11.5, {color ?? "'#C9C6D6'"}, 'center', 62, 'narrow');",
        Pop => $"g.text({label}, 36, 57, 10.5, {color ?? "'#FFFFFF'"}, 'center', 62, 'black');",
        _ => $"g.text({label}, 36, 11, 10, {color ?? "'#FFFFFF'"}, 'center', 64, 'narrow');",
    };

    /// <summary>The whole key in one color, a little lighter at the top.</summary>
    static string Tile(string color) => $"g.fade(0, 0, 72, 72, mix({color}, '#FFFFFF', 0.22), mix({color}, '#FFFFFF', 0.07));";

    /// <summary>A measured value: 0 is the number, 1 the gauge, 2 the bar.</summary>
    static string[] Reading(string style, int look)
    {
        const string clear = "over(value, o.warn, '#FF5C62', lit(o.color))", hot = "over(value, o.warn, '#E5383F', o.color)", black = "g.rect(0, 0, 72, 72, '#000000');";
        return (style, look) switch
        {
            (Pur, 0) => [black, "g.value(value, o.unit, 36, 21, 36, '#FFFFFF', 'center', 'narrow', 0, o.decimals, 62);", $"g.graph(value, 8, 37, 56, 11, {clear}, 0, o.max, o.min);", NameLine(Pur, color: clear)],
            (Pur, 1) => [black, $"g.frame(value, {clear}, 5, o.max, o.min);", "g.value(value, o.unit, 36, 31, 31, '#FFFFFF', 'center', 'narrow', 0, o.decimals, 50);", $"g.text(o.label, 36, 52, 11, {clear}, 'center', 48, 'narrow');"],
            (Pur, _) => [black, "g.value(value, o.unit, 36, 21, 36, '#FFFFFF', 'center', 'narrow', 0, o.decimals, 62);", $"g.steps(value, 8, 39, 56, 8, {clear}, 8, o.max, o.min);", NameLine(Pur, color: clear)],
            (Pop, 0) => [$"g.rect(0, 0, 72, 72, mix({hot}, '#000000', 0.3));", $"g.wave(value, {hot}, o.max, o.min);", "g.value(value, o.unit, 36, 29, 32, '#FFFFFF', 'center', 'black', 3, o.decimals, 62);", "g.text(o.label, 36, 56, 10.5, '#FFFFFF', 'center', 62, 'black', 2.4);"],
            (Pop, 1) => [Tile(hot), "g.ring(value, 36, 39, 26, '#FFFFFF', 11, o.max, o.min, 180, 180, '#00000030');", "g.value(value, o.unit, 36, 37, 23, ink(o.color), 'center', 'black', 0, o.decimals, 38);", NameLine(Pop, color: "ink(o.color)")],
            (Pop, _) => [Tile(hot), "g.steps(value, 8, 29, 56, 19, '#FFFFFF', 5, o.max, o.min, 0.6, '#00000030');", "g.value(value, o.unit, 36, 16, 27, ink(o.color), 'center', 'black', 0, o.decimals, 62);", NameLine(Pop, color: "ink(o.color)")],
            (_, 0) => Look(Standard, "value", "o.unit", true),
            (_, 1) =>
            [
                "g.rect(0, 0, 72, 72, '#15173A');", "g.ring(value, 36, 37, 30, over(value, o.warn, '#FF6B5E', o.color), 6, o.max, o.min);",
                "g.value(value, o.unit, 36, 33, 30, '#FFFFFF', 'center', 'narrow', 1, o.decimals, 46);", "g.text(o.label, 36, 56, 11, '#FFFFFF', 'center', 36, 'narrow');",
            ],
            _ =>
            [
                "g.rect(0, 0, 72, 72, '#15173A');", "g.text(o.label, 36, 11, 10, '#FFFFFF', 'center', 64, 'narrow');", "g.value(value, o.unit, 36, 34, 29, '#FFFFFF', 'center', 'narrow', 1.5);",
                "g.bar(value, 8, 55, 56, 9, over(value, o.warn, '#FF6B5E', o.color), o.max, 'right', o.min);",
            ],
        };
    }

    /// <summary>A value or a short text in the middle of the key.</summary>
    /// <param name="scaled">The value lies between o.min and o.max.</param>
    static string[] Look(string style, string shown, string unit, bool scaled)
    {
        if (style != Standard && scaled) return Reading(style, 0);
        bool words = unit == "" && shown.StartsWith("o.");
        string Middle(string place, string color, string font, string edge, int width) =>
            words ? $"g.text({shown}, {place}, {color}, 'center', {width}, '{font}', {edge});" : $"g.value({shown}, {(unit == "" ? "''" : unit)}, {place}, {color}, 'center', '{font}', {edge}{(style == Standard ? "" : $", 0, {width}")});";
        if (style == Pur) return ["g.rect(0, 0, 72, 72, '#000000');", Middle("36, 27, 34", "'#FFFFFF'", "narrow", "0", 64), NameLine(Pur, color: "lit(o.color)")];
        if (style == Pop) return [Tile("o.color"), Middle("36, 29, 28", "ink(o.color)", "black", "0", 62), NameLine(Pop, color: "ink(o.color)")];
        string[] lines = ["g.rect(0, 0, 72, 72, '#15173A');", "g.graph(value, 0, 20, 72, 52, o.color, 0.42, o.max, o.min);", NameLine(Standard), Middle("36, 37, 31", "'#FFFFFF'", "narrow", "1.5", 68)];
        return [.. lines.Where(l => scaled || !l.Contains("o.max"))];
    }

    /// <summary>A key with an icon and its name.</summary>
    /// <param name="icon">Code that gives the name of the icon.</param>
    /// <param name="off">Code that is true while something is switched off. The key is red then.</param>
    static string[] WithIcon(string style, string icon, string color = "o.color", string label = "o.label", string? off = null)
    {
        string Or(string red, string usual) => off == null ? usual : $"{off} ? '{red}' : {usual}";
        return style switch
        {
            Pur => ["g.rect(0, 0, 72, 72, '#000000');", $"g.icon({icon}, 36, 26, 40, {Or("#FF5C62", $"lit({color})")}, 2.2);", NameLine(Pur, label, off == null ? null : Or("#FF5C62", "'#C9C6D6'"))],
            Pop => [Tile(off == null ? color : $"({Or("#E5383F", color)})"), $"g.icon({icon}, 37, 29, 40, '#00000038', 2.2);", $"g.icon({icon}, 36, 27, 40, '#FFFFFF', 2.2);", NameLine(Pop, label)],
            _ => [.. Background(Or(Red, color), label), $"g.icon({icon}, 36, 46, 36, '#FFFFFF', 2.2);"],
        };
    }
    static string[] Background(string color, string label = "o.label") => ["g.rect(0, 0, 72, 72, '#15173A');", $"g.rect(0, 20, 72, 52, dim({color}));", NameLine(Standard, label)];

    /// <summary>The colors of the sky with a picture, a value and a name on it.</summary>
    /// <param name="picture">The drawing line of the picture: {0} is its place and size, {1} its color.</param>
    static string[] Sky(string style, string top, string bottom, string label, string picture, string shown, double size = 21)
    {
        bool icon = picture.Contains("{1}");
        return style switch
        {
            Pur => ["g.rect(0, 0, 72, 72, '#000000');", picture.Replace("{0}", "36, 16, 26").Replace("{1}", $"lit({bottom})"), $"g.text({shown}, 36, 40, 23, '#FFFFFF', 'center', 64, 'narrow');", NameLine(Pur, label, $"lit({bottom})")],
            Pop =>
            [
                $"g.fade(0, 0, 72, 72, mix({top}, '#FFFFFF', 0.1), mix({bottom}, '#FFFFFF', 0.05));", "g.ellipse(56, 14, 30, 30, '#FFFFFF22');", picture.Replace("{0}", "50, 18, 30").Replace("{1}", "'#FFFFFF'"),
                $"g.text({shown}, 7, 40, 20, '#FFFFFF', 'left', 58, 'black', 1.6);", $"g.text({label}, 7, 57, 10.5, '#FFFFFF', 'left', 58, 'black', 1);",
            ],
            _ =>
            [
                $"g.fade(0, 0, 72, 72, {top}, {bottom});", NameLine(Standard, label), picture.Replace("{0}", icon ? "36, 32, 24" : "36, 33, 32").Replace("{1}", "'#FFFFFF'"),
                $"g.text({shown}, 36, {(icon ? 57 : 58)}, {Number(size)}, '#FFFFFF', 'center', 62, 'narrow', 1);",
            ],
        };
    }

    static string[] VolumeLines(string style)
    {
        const string off = "const off = value < 0;", icon = "off ? 'volume-off' : value < 40 ? 'volume-low' : 'volume'";
        string text = $"off ? {Quote(T("stumm"))} : Math.round(value) + ' %'";
        return style switch
        {
            Pur =>
            [
                off, "g.rect(0, 0, 72, 72, '#000000');", "if (off) g.icon('volume-off', 36, 23, 34, '#FF5C62', 2.2);", "else g.value(value, '%', 36, 21, 36, '#FFFFFF', 'center', 'narrow', 0, 0, 62);",
                "if (!off) g.bar(value, 8, 41, 56, 6, lit(o.color), 100, 'right');", NameLine(Pur, color: "off ? '#FF5C62' : lit(o.color)"),
            ],
            Pop =>
            [
                off, "g.rect(0, 0, 72, 72, mix(off ? '#E5383F' : o.color, '#000000', 0.3));", "g.wave(off ? 0 : value, off ? '#E5383F' : o.color, 100, 0);", $"g.icon({icon}, 36, 18, 30, '#FFFFFF', 2.2);",
                $"g.text({text}, 36, 41, 17, '#FFFFFF', 'center', 62, 'black', 1.6);", "g.text(o.label, 36, 57, 10.5, '#FFFFFF', 'center', 62, 'black', 1.6);",
            ],
            _ =>
            [
                off, "g.rect(0, 0, 72, 72, '#15173A');", $"g.rect(0, 20, 72, 52, off ? dim('{Red}') : '#1E2150');", "g.bar(off ? 0 : value, 0, 20, 72, 52, dim(o.color), 100, 'up');",
                NameLine(Standard), $"g.icon({icon}, 36, 36, 26, '#FFFFFF', 2.2);", $"g.text({text}, 36, 60, 15, '#FFFFFF', 'center', 64, 'narrow', 1);",
            ],
        };
    }

    static string[] DateLines(string style)
    {
        string[] lines = style switch
        {
            Pur => ["g.rect(0, 0, 72, 72, '#000000');", "g.text(number, 36, 27, 44, '#FFFFFF', 'center', 64, 'narrow');", NameLine(Pur, "day", "lit(o.color)")],
            Pop => ["g.rect(0, 0, 72, 72, '#FFF7EC');", "g.rect(0, 0, 72, 21, o.color);", "g.text(day, 36, 11, 11, ink(o.color), 'center', 62, 'black');", "g.text(number, 36, 37, 30, '#231A38', 'center', 62, 'black');", "g.text(month, 36, 58, 10, '#231A38', 'center', 62, 'black');"],
            _ => ["g.rect(0, 0, 72, 72, '#15173A');", "g.rect(0, 20, 72, 52, dim(o.color));", NameLine(Standard, "day"), "g.text(number, 36, 39, 32, '#FFFFFF', 'center', 64, 'narrow', 1.5);", "g.text(month, 36, 62, 11, '#FFFFFF', 'center', 64, 'narrow');"],
        };
        return ["const [day, number, month] = value || ['', '', ''];", .. lines];
    }

    static string[] ClockLines(string style) => style != Pur ? Look(style, "value", "", false) :
    [
        "const [hour, minute, second] = String(value || '--:--').split(':');", "g.rect(0, 0, 72, 72, '#000000');", "g.text(second ? hour + ':' + minute : hour, 36, 20, 34, '#FFFFFF', 'center', 62, 'narrow');", "g.text(second || minute, 36, 48, 34, lit(o.color), 'center', 62, 'narrow');",
    ];

    static string[] TimerLines(string style)
    {
        string[] lines = style switch
        {
            Pur => ["g.rect(0, 0, 72, 72, '#000000');", "g.text(shown, 36, 27, 34, runs ? lit(o.color) : '#FFFFFF', 'center', 62, 'narrow');", NameLine(Pur, color: "lit(o.color)")],
            Pop => [Tile("(runs ? o.color : '#51659C')"), "g.icon('hourglass', 36, 16, 23, runs ? ink(o.color) : '#FFFFFF', 2.2);", "g.text(shown, 36, 39, 21, runs ? ink(o.color) : '#FFFFFF', 'center', 62, 'black');", NameLine(Pop, color: "runs ? ink(o.color) : '#FFFFFF'")],
            _ => [.. Background("runs ? o.color : '#48425E'"), "g.icon('hourglass', 36, 33, 22, '#FFFFFF', 2.2);", "g.text(shown, 36, 58, 21, '#FFFFFF', 'center', 64, 'narrow', 1);"],
        };
        return ["const on = value !== null && value >= 0, runs = on && (value > 0 || Date.now() % 1000 < 500), left = on ? value : o.minutes * 60, shown = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;", .. lines];
    }
}
