using System.Text.Json;
using System.Text.Json.Nodes;
using Jint;
using Jint.Native;
using Jint.Runtime;

namespace DeckApp;

/// <summary>What a scene knows about the PC.</summary>
sealed record SceneState
{
    public bool Locked { get; init; }
    /// <summary>The PC is about to go to sleep.</summary>
    public bool Asleep { get; init; }
    /// <summary>Seconds without mouse, keyboard or deck.</summary>
    public double Idle { get; init; }
    /// <summary>Program in front, lower case without .exe.</summary>
    public string App { get; init; } = "";
    public bool Fullscreen { get; init; }
    /// <summary>What the program in front is for, see Activity.</summary>
    public string Activity { get; init; } = "other";
    /// <summary>The same for all open windows.</summary>
    public IReadOnlyCollection<string> Open { get; init; } = [];
    /// <summary>Seconds since Windows started.</summary>
    public double Uptime { get; init; }
    /// <summary>How loud the PC plays right now, 0 to 1.</summary>
    public double Sound { get; init; }
    /// <summary>Something played a sound in the last seconds, such as music.</summary>
    public bool Playing { get; init; }
    /// <summary>Percent.</summary>
    public double Volume { get; init; }
    /// <summary>How loud the microphone is set in Windows, in percent.</summary>
    public double Mic { get; init; }
    /// <summary>Of the deck, in percent. 0 while it is dark.</summary>
    public double Brightness { get; init; } = 100;
    /// <summary>The name of the page the deck shows, which one it is of those that "next page" goes through, and how many these are.</summary>
    public string Page { get; init; } = "";
    public int PageAt { get; init; }
    public int Pages { get; init; }
    /// <summary>The sound of the PC is switched off.</summary>
    public bool Silent { get; init; }
    /// <summary>The microphone is switched off in Windows, for all programs.</summary>
    public bool MicOff { get; init; }
    public bool Muted { get; init; }
    public bool Deafened { get; init; }
    /// <summary>In a call: a chat program or a browser uses the microphone.</summary>
    public bool Talking { get; init; }
    public double Cpu { get; init; }
    public double Gpu { get; init; }
    public double Ram { get; init; }
    public double Down { get; init; }
    public double Up { get; init; }
    public double Ping { get; init; }
    public int Hour { get; init; }
    public int Minute { get; init; }
    /// <summary>0 is Sunday.</summary>
    public int Day { get; init; }
    /// <summary>Ids of the situations that hold now, see Situations.</summary>
    public IReadOnlyCollection<string> Situations { get; init; } = [];
    /// <summary>Their names, in the language of the setup.</summary>
    public IReadOnlyCollection<string> SituationNames { get; init; } = [];

    static readonly JsonSerializerOptions Strict = new(JsonSerializerDefaults.Web) { UnmappedMemberHandling = System.Text.Json.Serialization.JsonUnmappedMemberHandling.Disallow };
    /// <summary>The state with some members changed, to see how a key behaves then.</summary>
    public SceneState With(JsonObject? changes)
    {
        if (changes == null || changes.Count == 0) return this;
        var all = (JsonObject)JsonSerializer.SerializeToNode(this, Strict)!;
        foreach (var (name, value) in changes) all[name] = value?.DeepClone();
        return all.Deserialize<SceneState>(Strict)!;
    }
}

/// <summary>
/// A page that draws itself: JavaScript with draw(t, dt, pc) and optionally press(key), see ai-guide.md.
/// It paints on the pixels of the whole deck, 480x272 with 15 keys, and the keys are windows into it.
/// Code that never asks for the size of the deck was made for 15 keys: on others it is enlarged until it fills them.
/// With deck.gap it sets how much is hidden between two keys. With strip(t, dt, pc, w, h) it also paints the touch strip or the info bar.
/// </summary>
sealed partial class Scene : Canvas
{
    public DeckModel Model { get; }
    public int Width { get; }
    public int Height { get; }
    /// <summary>Paints the touch strip or the info bar as well.</summary>
    public bool HasStrip { get; }
    readonly bool _fits;
    readonly double? _gap;

    public Scene(string code, Sensors? sensors, Renderer? renderer, DeckModel? model = null) : base(code, sensors, renderer)
    {
        Model = model ?? DeckModel.Usual;
        _fits = (Model.Columns, Model.Rows) == (5, 3) || AsksDeck().IsMatch(code);
        var drawn = _fits ? Model : DeckModel.Usual;
        Engine.Execute($$"""
            globalThis.deck = {
              columns: {{drawn.Columns}}, rows: {{drawn.Rows}}, gap: null,
              get width() { return this.gap === null ? this.columns * 96 : this.columns * (72 + this.gap) - this.gap; }, get height() { return this.gap === null ? this.rows * 90 + 2 : this.rows * (72 + this.gap) - this.gap; },
            };
            globalThis.keyArea = n => {
              const column = (n - 1) % deck.columns, row = Math.floor((n - 1) / deck.columns);
              return deck.gap === null ? { x: 12 + column * 96, y: 10 + row * 90, w: 72, h: 72 } : { x: column * (72 + deck.gap), y: row * (72 + deck.gap), w: 72, h: 72 };
            };
            """);
        Start();
        if (!Engine.Evaluate("typeof draw === 'function'").AsBoolean()) throw new ScriptException("The scene needs a function draw(t, dt, pc)", 0);
        if (_fits && Engine.Evaluate("deck.gap") is JsNumber gap) _gap = gap.AsNumber() is >= 0 and <= 40 and var units ? units : throw new ScriptException("deck.gap must be 0 to 40", 0);
        Width = _gap is { } x ? (int)Math.Ceiling(Model.Columns * (72 + x) - x) : Model.Columns * 96;
        Height = _gap is { } y ? (int)Math.Ceiling(Model.Rows * (72 + y) - y) : Model.Rows * 90 + 2;
        HasStrip = !Model.Strip.IsEmpty && Engine.Evaluate("typeof strip === 'function'").AsBoolean();
    }

    [System.Text.RegularExpressions.GeneratedRegex(@"\bdeck\.(columns|rows|width|height)\b")] private static partial System.Text.RegularExpressions.Regex AsksDeck();

    public void Draw(Graphics? graphics, double step, SceneState pc)
    {
        if (!_fits && graphics != null)
        {
            float scale = Math.Max(Width / 480f, Height / 272f);
            graphics.TranslateTransform((Width - 480 * scale) / 2, (Height - 272 * scale) / 2);
            graphics.ScaleTransform(scale, scale);
        }
        Draw(graphics, step, () => Engine.Invoke("draw", Time, step, PcOf(pc)));
    }

    /// <summary>The part of the picture that a key shows.</summary>
    public RectangleF AreaOf(int index)
    {
        int column = index % Model.Columns, row = index / Model.Columns;
        return _gap is { } gap ? new((float)(column * (72 + gap)), (float)(row * (72 + gap)), 72, 72) : new(12 + column * 96, 10 + row * 90, 72, 72);
    }

    /// <summary>The touch strip or the info bar at the moment of the last picture.</summary>
    public void DrawStrip(Graphics graphics, SceneState pc) => Draw(graphics, 0, () => Engine.Invoke("strip", Time, 0, PcOf(pc), Model.Strip.Width, Model.Strip.Height));

    /// <summary>Tells the scene about a press. It may answer with steps to run.</summary>
    public List<Step> Press(int key)
    {
        var steps = new List<Step>();
        Guard(() =>
        {
            if (!Engine.Evaluate("typeof press === 'function'").AsBoolean()) return;
            Engine.SetValue("_result", Engine.Invoke("press", key));
            if (Engine.Evaluate("Array.isArray(_result) ? JSON.stringify(_result) : undefined") is JsString text) steps = JsonSerializer.Deserialize<List<Step>>(text.ToString(), Json)!;
        });
        return steps;
    }

    /// <summary>Different moments on the PC, so that mistakes show before a script is on the deck.</summary>
    public static readonly SceneState[] Situations = [new() { Hour = 14, App = "explorer" }, new() { Locked = true, Hour = 23 }, new() { Idle = 5000, Asleep = true, Hour = 3 },
        new() { Fullscreen = true, App = "game", Activity = "game", Open = ["game", "video"], Sound = 0.4, Cpu = 95, Gpu = 95, Down = 90, Hour = 19, Muted = true, Deafened = true, Silent = true, MicOff = true }];

    /// <summary>Runs the scene for a moment in several situations.</summary>
    public static void Check(string code, Sensors sensors)
    {
        using var scene = new Scene(code, sensors, null);
        using var bitmap = new Bitmap(scene.Width, scene.Height);
        using var graphics = Graphics.FromImage(bitmap);
        foreach (var pc in Situations)
            for (int i = 0; i < 25; i++) scene.Draw(i % 5 == 0 ? graphics : null, 0.2, pc);
        for (int key = 1; key <= scene.Model.Keys; key++) scene.Press(key);
        if (scene.HasStrip) scene.DrawStrip(graphics, Situations[0]);
    }
}
