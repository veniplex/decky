using System.ComponentModel;
using System.Text.Json;

namespace DeckApp;

/// <summary>
/// How a key looks: a background and a list of parts on a square of 140 units. A design only draws, the data comes from the key.
/// Colors are "key" (the color of the key), "key-soft" (the closest friendly color of the palette), "key-dark", "key-mid", "auto" (readable on the background) or a hex value.
/// </summary>
sealed class Design
{
    public const float Size = 140;

    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    [DefaultValue("key")] public string Bg { get; set; } = "key";
    public List<Part> Parts { get; set; } = [];
    /// <summary>The AI program that made it and when, see KeyConfig.</summary>
    public string? By { get; set; }
    public string? At { get; set; }

    public static bool IsColor(string color) => color is "key" or "key-soft" or "key-dark" or "key-mid" or "auto" || Config.HexColor().IsMatch(color);

    static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    /// <summary>A design written into the code of a key.</summary>
    public static Design From(JsonElement drawn)
    {
        try
        {
            var design = drawn.Deserialize<Design>(Json)!;
            design.Check();
            return design;
        }
        catch (JsonException e) { throw new ScriptException(T("Das Design im Code stimmt nicht: {0}", e.Path ?? e.Message), 0); }
        catch (InvalidDataException e) { throw new ScriptException(T("Das Design im Code stimmt nicht: {0}", e.Message), 0); }
    }

    /// <summary>Throws when something cannot be drawn.</summary>
    public void Check()
    {
        static void Sure(bool ok, string problem) { if (!ok) throw new InvalidDataException(problem); }
        Sure(IsColor(Bg), T("Die Farbe „{0}“ gibt es nicht.", Bg));
        Sure(Parts.Count > 0, T("Es fehlen parts."));
        foreach (var part in Parts)
        {
            bool area = part.Type is "graph" or "bar" or "shape";
            Sure(area || part.Type is "label" or "value" or "data" or "text", T("Den Teil „{0}“ gibt es nicht.", part.Type));
            Sure(part.W > 0 && (area ? part.H : part.Size) > 0, T("Dem Teil „{0}“ fehlt {1}.", part.Type, area ? "w / h" : "w / size"));
            Sure(part.Type != "data" || part.Data != null, T("Dem Teil „{0}“ fehlt {1}.", "data", "data"));
            Sure(part.Font is "round" or "narrow" or "tech" && part.Align is "left" or "center" or "right", T("font oder align stimmt nicht beim Teil „{0}“.", part.Type));
            Sure(IsColor(part.Color), T("Die Farbe „{0}“ gibt es nicht.", part.Color));
        }
    }

    /// <summary>The look of every block that does not draw itself.</summary>
    public static Design Usual => BuiltIn[1];
    public static readonly Design[] BuiltIn =
    [
        new()
        {
            Id = "classic", Name = "Klassisch", Bg = "#12142D", Parts =
            [
                new() { Type = "graph", W = 140, H = 140, Color = "key", Line = 4, Fill = 50, Fade = true },
                new() { Type = "label", X = 4, Y = 18, W = 132, Size = 20, Color = "#FFFFFF", Font = "narrow", Align = "center", Outline = 2 },
                new() { Type = "value", X = 2, Y = 42, W = 136, Size = 55, Color = "#FFFFFF", Font = "narrow", Align = "center", Unit = "high", Outline = 5 },
            ],
        },
        new() { Id = "bench", Name = "Werkbank", Bg = "key-soft", Parts = [Graph(), Label(), Value()] },
        new() { Id = "solid", Name = "Farbfeld", Parts = [Graph(), Label(), Value()] },
        new()
        {
            Id = "neon", Name = "Neon", Bg = "#15173A", Parts =
            [
                new() { Type = "graph", Y = 39, W = 140, H = 101, Color = "key", Line = 3, Fill = 42 },
                new() { Type = "label", X = 8, Y = 12, W = 124, Size = 19, Font = "narrow", Align = "center" },
                new() { Type = "value", X = 2, Y = 41, W = 136, Size = 60, Font = "narrow", Align = "center", Unit = "high", Outline = 3 },
            ],
        },
        new() { Id = "level", Name = "Füllstand", Bg = "key-dark", Parts = [new() { Type = "bar", W = 140, H = 140, Color = "key-mid", Way = "up" }, Label(), Value()] },
        new()
        {
            Id = "clear", Name = "Klar", Bg = "#FFFFFF", Parts =
            [
                new() { Type = "bar", X = 16, Y = 113, W = 108, H = 9, Color = "key", Round = 5 },
                new() { Type = "label", X = 16, Y = 14, W = 112, Size = 16, Color = "#5C5670" },
                Value(),
            ],
        },
    ];

    static Part Graph() => new() { Type = "graph", Y = 84, W = 140, H = 56, Line = 3, Fill = 15 };
    static Part Label() => new() { Type = "label", X = 16, Y = 14, W = 112, Size = 16 };
    static Part Value() => new() { Type = "value", X = 16, Y = 38, W = 112, Size = 46 };
}

sealed class Part
{
    /// <summary>"label", "value", "data", "text", "graph", "bar" or "shape".</summary>
    public string Type { get; set; } = "";
    public float X { get; set; }
    public float Y { get; set; }
    public float W { get; set; }
    /// <summary>Height of graphs, bars and shapes. Texts use Size.</summary>
    public float H { get; set; }
    /// <summary>Text height. Longer texts shrink to the width.</summary>
    public float Size { get; set; }
    [DefaultValue("auto")] public string Color { get; set; } = "auto";
    /// <summary>"round", "narrow" or "tech".</summary>
    [DefaultValue("round")] public string Font { get; set; } = "round";
    /// <summary>"left", "center" or "right".</summary>
    [DefaultValue("left")] public string Align { get; set; } = "left";
    /// <summary>Unit next to the value: "small", "high" or "none".</summary>
    [DefaultValue("small")] public string Unit { get; set; } = "small";
    /// <summary>Width of a black edge around the text.</summary>
    public float Outline { get; set; }
    public float Line { get; set; }
    /// <summary>Opacity of the area below a graph in percent.</summary>
    public float Fill { get; set; }
    /// <summary>The area below the graph gets lighter towards the bottom.</summary>
    public bool Fade { get; set; }
    public float Round { get; set; }
    /// <summary>Direction in which a bar fills: "right" or "up".</summary>
    [DefaultValue("right")] public string Way { get; set; } = "right";
    public string? Text { get; set; }
    /// <summary>Name of the value that a "data" part shows.</summary>
    public string? Data { get; set; }
}
