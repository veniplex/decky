using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Jint;
using Jint.Native;
using Jint.Native.Object;

namespace DeckApp;

/// <summary>
/// The code of one key. It calls key({ name, options, data, design, draw, press, hold, double, left, right, tap, touch, hear, leave }), see ai-guide.md.
/// A key can replace the values of its options and its actions, everything else is in the code.
/// </summary>
sealed partial class KeyScript : Canvas
{
    /// <summary>What the code defines. Moves: the picture depends on the time. Touches and Hears: it reacts to presses and to the other keys.</summary>
    public sealed record Definition(string Name, Dictionary<string, JsonElement> Options, int Look, bool Reads, double Every, bool Draws, bool Moves, bool Hears, bool Touches, bool Leaves, bool Holds, bool Doubles, JsonElement? Design, int[]? Size = null, int[][]? Cells = null, string Field = "")
    {
        /// <summary>How many keys it covers side by side and on top of each other.</summary>
        public (int W, int H) Span => Field == "" && Draws && Size is [var w, var h] ? (w, h) : (1, 1);
        /// <summary>The keys of the area of Span that belong to the block, in reading order.</summary>
        public IEnumerable<(int X, int Y)> Keys => Field == "" && Draws && Cells is { Length: > 0 } ? Cells.Select(c => (c[0], c[1])).OrderBy(c => c.Item2).ThenBy(c => c.Item1) : [(0, 0)];
    }

    /// <summary>What a key is told instead of the truth, to see how it reacts. Time is in minutes since midnight.</summary>
    public sealed record Sim(Dictionary<string, double>? Sensors, double? Time, JsonElement? Value);

    public delegate Sources.Answer Reader(string kind, string place, double seconds);

    /// <summary>What the code of keys and of own actions shares: the options, steps and sources. Needs a variable queue.</summary>
    public const string Helpers = """
          const option = (kind, empty) => (label, value = empty) => ({ kind, label, value });
          // second: the name of the option that can be written as a plain second value, see SECOND in code.js
          const act = (what, second) => (value = '', more) => { const step = { do: what, with: String(value), options: second && more !== undefined && (more === null || typeof more !== 'object') ? { [second]: more } : more }; queue.push(step); return step; };
          const source = kind => Object.assign(place => JSON.parse(_get(kind, String(place))), { text: place => JSON.parse(_get(kind + 'Text', String(place))) });
          const steps = x => [x].flat(Infinity).filter(s => s && s.do).map(s => ({ do: String(s.do), with: String(s.with ?? ''), ...(s.options && typeof s.options === 'object' && { options: s.options }) }));
          // A value from the key in the kind of the option.
          const fit = (x, to) => x.kind === 'check' ? to === true || to === 'true' : x.kind === 'number' ? to === 'auto' ? 'auto' : to === null || to === '' || isNaN(to) ? null : Number(to) : x.kind === 'variant' ? Number(to) || 0
            : x.kind === 'choice' ? x.list.find(y => String(y) === String(to)) ?? x.value
            : x.kind === 'range' ? (isNaN(to) || to === null || to === '' ? x.value : Math.min(x.max, Math.max(x.min, x.min + Math.round((Number(to) - x.min) / x.step) * x.step))) : String(to ?? '');
          const common = {
            text: option('text', ''), number: option('number', null), color: option('color', '#2B62F0'), check: option('check', false), measure: option('measure', ''), picture: option('picture', ''), icon: option('icon', ''), path: option('path', ''), folder: option('folder', ''), place: option('place', ''), limits: option('limits', ''),
            choice: (label, list, value = list[0]) => ({ kind: 'choice', label, value, list }), variant: (label, names, value = 0) => ({ kind: 'variant', label, value }),
            range: (label, value = 0, min = 0, max = 100, step = 1, unit = '') => ({ kind: 'range', label, value, min, max, step: step > 0 ? step : 1, unit }),
            open: act('open', 'args'), focus: act('focus'), close: act('close'), script: act('script', 'shell'), sequence: act('sequence', 'pause'), hold: act('hold', 'seconds'), type: act('type'), click: act('click'),
            timer: act('timer', 'text'), notify: act('notify'), power: act('power'), only: act('only', 'is'), repeat: act('repeat'), page: act('page'), keys: act('keys'), discord: act('discord', 'keys'), volume: act('volume'), mic: act('mic'), brightness: act('brightness'), media: act('media'), request: act('request'), wait: act('wait'), run: act('run'),
            web: source('web'), file: source('file'), program: source('program'),
            // The weather now, today and on the next days. A place is a name or, as the option keeps it, a name with its position: 'Bonn (50.734, 7.1)'.
            weather: place => {
              const set = JSON.parse(_weather()), name = String(place || '').trim() || set.place;
              const exact = /^(.*?)\s*\((-?[\d.]+), *(-?[\d.]+)\)$/.exec(name);
              const at = exact ? { name: exact[1], latitude: exact[2], longitude: exact[3] } : web(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=${set.language}&name=${encodeURIComponent(name)}`).results?.[0];
              if (!at) throw new Error(_weatherFail(name));
              const all = web(`https://api.open-meteo.com/v1/forecast?latitude=${at.latitude}&longitude=${at.longitude}&timezone=auto&forecast_days=4&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day,wind_speed_10m,wind_gusts_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max,uv_index_max${set.metric ? '' : '&temperature_unit=fahrenheit&wind_speed_unit=mph'}`);
              const now = all.current, d = all.daily, days = d.time.map((_, i) => ({ code: d.weather_code[i], max: d.temperature_2m_max[i], min: d.temperature_2m_min[i], rain: d.precipitation_probability_max[i], uv: d.uv_index_max[i], sunrise: _hours(d.sunrise[i].slice(11, 16)), sunset: _hours(d.sunset[i].slice(11, 16)) }));
              return { ...days[0], place: at.name, temp: now.temperature_2m, feels: now.apparent_temperature, humidity: now.relative_humidity_2m, code: now.weather_code, day: !!now.is_day, wind: now.wind_speed_10m, gusts: now.wind_gusts_10m, speed: set.metric ? 'km/h' : 'mph', days };
            },
            time: (format = 'time', seconds) => _time(String(format), seconds ?? -1),
          };

        """;

    const string Prelude = "(() => { let made, o = {}, value = null, queue = [], graphs = [], nth = 0;" + Helpers + """
          const is = name => typeof made[name] === 'function';
          Object.assign(globalThis, common, {
            key: parts => { if (made) throw new Error(_say('twice', '')); if (!parts || typeof parts !== 'object') throw new Error(_say('none', '')); made = parts; },
            tell: (what, key = 0) => _tell(String(what), key), me: { key: 0, look: 0, friends: [] }, pc: {},
          });
          g.design = design => _design(design && typeof design === 'object' ? JSON.stringify(design) : design || '');
          const plain = x => x && typeof x === 'object' ? x.value : x, value_ = g.value;
          g.value = (x, unit, ...more) => { const digits = more[7] ?? o.decimals; const fit = more[8]; more.length = 7; more[4] ??= 'center'; more[5] ??= 'round'; more[6] ??= 0; if (typeof plain(x) === 'number') _show(plain(x)); value_(x, unit, ...more, digits || 0, fit || 0); };
          // With x first it is the history of the value of the key. With a value first each graph keeps its own.
          g.graph = (...a) => {
            if (typeof a[4] === 'string') return _graph(a[0], a[1], a[2], a[3], a[4], a[5] ?? 2, a[6] ?? 0.25);
            const [now, x, y, w, h, color, fill = 0.2, max = 100, min = 0] = a, number = plain(now), mine = graphs[nth++] ??= { list: [], next: 0 };
            if (typeof number === 'number') {
              mine.read ??= !!made.data && number === plain(value);
              const time = _clock();
              if (!mine.read && time >= mine.next) { mine.next = time + (_trying() ? 300 : 900); if (!mine.list.length) mine.list.push(number); mine.list.push(number); if (mine.list.length > 10) mine.list.shift(); }
            }
            _line_((mine.read ? JSON.parse(_past()) : mine.list).map(v => _share(v, min, max)), x, y, w, h, color, fill);
          };
          return {
            describe: own => {
              if (!made) throw new Error(_say('none', ''));
              own = own ? JSON.parse(own) : {};
              made = { ...made };
              for (const when of ['press', 'hold', 'double', 'left', 'right', 'tap']) if (own[when]) made[when] = own[when];
              const options = Object.entries(made.options || {});
              for (const [name, x] of options) { if (!x || !x.kind) throw new Error(_say('option', name)); if (own.options && name in own.options) x.value = fit(x, own.options[name]); o[name] = x.value; }
              if (made.draw && !is('draw')) throw new Error(_say('draw', ''));
              if (made.data && typeof made.data.read !== 'function') throw new Error(_say('data', ''));
              // size: [w, h] is a rectangle of keys, shape: ['##', '#.'] any form, '#' is a key
              let cells = [];
              if (Array.isArray(made.shape)) made.shape.forEach((line, y) => [...String(line)].forEach((c, x) => { if (c === '#' && x < 9 && y < 4) cells.push([x, y]); }));
              else { const span = Array.isArray(made.size) ? made.size : [1, 1], sw = Math.min(9, Math.max(1, Math.round(Number(span[0]) || 1))), sh = Math.min(4, Math.max(1, Math.round(Number(span[1]) || 1))); for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) cells.push([x, y]); }
              if (!cells.length) cells = [[0, 0]];
              const left = Math.min(...cells.map(c => c[0])), top = Math.min(...cells.map(c => c[1]));
              cells = cells.map(([x, y]) => [x - left, y - top]);
              const w = Math.max(...cells.map(c => c[0])) + 1, h = Math.max(...cells.map(c => c[1])) + 1;
              // field: 'dial' is for a dial with its part of the touch strip, 'bar' for the info bar and 'touch' for a touch point, which only has a color
              const field = ['dial', 'bar', 'touch'].includes(made.field) ? made.field : '';
              [g.width, g.height] = field === 'bar' ? [248, 58] : field === 'dial' ? [200, 100] : [w * 72, h * 72];
              return JSON.stringify({ name: String(made.name || ''), options: o, look: Number(options.find(([, x]) => x.kind === 'variant')?.[1].value) || 0, reads: !!made.data, every: Number(made.every) || Number(made.data?.every) || 1,
                draws: is('draw'), moves: is('draw') && (made.draw.length > 3 || is('hear') || is('touch') || is('leave')) && (!is('moves') || !!made.moves(o)), hears: is('hear'), touches: is('touch'), leaves: is('leave'),
                holds: is('hold') || steps(made.hold).length > 0, doubles: is('double') || steps(made.double).length > 0, design: made.design ?? null, size: [w, h], cells, field });
            },
            read: () => made.data.read(o),
            keep: x => { value = x === undefined ? null : x; return JSON.stringify(value) ?? 'null'; },
            draw: (t, dt) => { nth = 0; made.draw(g, o, value, t, dt, pc); },
            steps: when => {
              if (when === 'tap' && made.tap === undefined) when = 'press';
              let x = made[when];
              if (typeof x === 'function') { queue = []; x = made[when](o, value); if (queue.length) x = queue; }
              return JSON.stringify(steps(x));
            },
            touch: () => { made.touch(o, value); },
            leave: on => { made.leave(o, value, on); },
            hear: (what, from, toMe) => { const friend = typeof from === 'string' ? JSON.parse(from) : me.friends.find(f => f.key === from); if (friend) made.hear(what, friend, toMe); },
          };
        })()
        """;

    readonly ObjectInstance _inside;
    readonly Reader _read;
    string? _me;

    public Definition Made { get; }
    public JsonElement Value { get; private set; }
    public bool HasValue => Value.ValueKind != JsonValueKind.Undefined;
    /// <summary>A source has not answered yet, so the value is missing or old.</summary>
    public bool Waiting { get; private set; }
    /// <summary>The code looks at the PC, so it has to know its state.</summary>
    public bool WatchesPc { get; }
    /// <summary>The last values between 0 and 1, for graphs.</summary>
    public double[] Levels { get; set; } = [];
    /// <summary>The last values as they were read.</summary>
    public double[] Past { get; set; } = [];
    public Sim? Trying { get; set; }
    /// <summary>The first number in the last picture. Without data it decides whether the key warns.</summary>
    public double? Shown { get; private set; }
    /// <summary>The sensors the code looked at, with their values.</summary>
    public Dictionary<string, double?> Measured { get; } = [];
    /// <summary>Paints a design with the values of this key: an id, the JSON of a design, or nothing for the design of the key.</summary>
    public Action<Graphics, string>? PaintDesign { get; set; }
    /// <summary>Takes what the script tells the other keys, and the number of the key it is meant for.</summary>
    public Action<string, int?>? Tell { get; set; }

    /// <summary>What the key knows about itself and the others on its page, as JSON.</summary>
    public string? Me
    {
        get => _me;
        set { _me = value; Engine.SetValue("me", FromJson(value!)); }
    }

    public KeyScript(KeySetup setup, Sensors sensors, Renderer? renderer, Reader read) : base(setup.Code, sensors, renderer)
    {
        _read = read;
        WatchesPc = Pc().IsMatch(setup.Code);
        Add("say", (string what, string name) => what switch
        {
            "twice" => T("key({ … }) darf nur einmal vorkommen."),
            "option" => T("„{0}“ ist keine Option. Möglich sind text, number, color, check, choice, range, variant, measure, picture, icon, path, folder, place und limits.", name),
            "draw" => T("draw muss eine Funktion sein."),
            "data" => T("data braucht eine Funktion read."),
            _ => T("Es fehlt key({ … })."),
        });
        Add("get", (string kind, string place) =>
        {
            var answer = _read(kind, place, Made?.Every ?? 60);
            Waiting |= answer.Waiting;
            return answer.Text ?? throw new InvalidDataException(answer.Error ?? "…");
        });
        Add("time", (string format, double seconds) =>
            seconds < 0 && Trying?.Time is { } minutes ? Clock.Text(format, DateTime.Today.AddMinutes(minutes)) : Clock.Text(format, seconds));
        Add("tell", (string what, double to) => Tell?.Invoke(what.Length > 40 ? what[..40] : what, to >= 1 ? (int)to : null));
        Add("design", (string design) => { if (Target is { } target) PaintDesign?.Invoke(target, design); });
        Add("graph", (double x, double y, double w, double h, string color, double width, double fill) => Paint(g => DrawLevels(g, Levels, x, y, w, h, color, width, fill), color));
        Add("line_", (double[] levels, double x, double y, double w, double h, string color, double fill) => Paint(g => DrawLevels(g, levels, x, y, w, h, color, 1.6, fill), color));
        Add("past", () => JsonSerializer.Serialize(Past));
        Add("clock", () => (double)Environment.TickCount64);
        Add("show", (double number) => Shown ??= number);
        Add("trying", () => Trying != null);
        try
        {
            _inside = (ObjectInstance)Engine.Evaluate(Prelude);
            Start();
            Made = Ask<Definition>("describe", setup.Own);
        }
        catch { Dispose(); throw; }
    }

    static void DrawLevels(Graphics g, double[] levels, double x, double y, double w, double h, string color, double width, double fill)
    {
        if (levels.Length > 1) Renderer.DrawGraph(g, new Part { X = (float)x, Y = (float)y, W = (float)w, H = (float)h, Line = (float)width, Fill = (float)Math.Clamp(fill * 100, 0, 100) }, levels, ColorOf(color));
    }

    protected override double? Measure(Sensors? sensors, string id) => Measured[id] = Trying?.Sensors is { } own && own.TryGetValue(id, out double value) ? value : base.Measure(sensors, id);

    JsValue Call(string what, params object[] with) => Engine.Invoke(_inside.Get(what), with);

    TResult Ask<TResult>(string what, params object[] with)
    {
        string text = "";
        Guard(() => text = Call(what, with).ToString());
        return JsonSerializer.Deserialize<TResult>(text, Json)!;
    }

    public void Know(SceneState pc) { if (WatchesPc) Engine.SetValue("pc", PcOf(pc)); }

    /// <summary>Reads the data again. While a source has not answered, the old value stays.</summary>
    /// <returns>True when there is a value.</returns>
    public bool Read()
    {
        Waiting = false;
        try { Guard(() => Keep(Call("read").UnwrapIfPromise())); return true; }
        catch (ScriptException) when (Waiting) { return false; }
    }

    /// <summary>Uses a value that did not come from the source: the one from before an edit, or one to try the key with.</summary>
    public void Use(JsonElement value) => Keep(FromJson(value.GetRawText()));

    void Keep(object value)
    {
        using var json = JsonDocument.Parse(Call("keep", value).ToString());
        Value = json.RootElement.Clone();
    }

    public void Draw(Graphics? graphics, double step) => Draw(graphics, step, () => { Shown = null; Call("draw", Time, step); });

    /// <summary>The steps for "press", "hold", "double", "left", "right" or "tap".</summary>
    public List<Step> Steps(string when)
    {
        var steps = Ask<List<Step>>("steps", when);
        foreach (var step in steps) Actions.Check(step);
        return steps;
    }

    /// <summary>The key itself reacts to a press.</summary>
    public void Touch() => Guard(() => Call("touch"));

    /// <summary>The key is pulled off the deck to be deleted, or put back.</summary>
    public void Leave(bool on) => Guard(() => Call("leave", on));

    /// <summary>Another key on the page told something.</summary>
    /// <param name="toMe">It was meant for this key only.</param>
    public void Hear(string what, int from, bool toMe) => Guard(() => Call("hear", what, from, toMe));

    /// <summary>A key that is not one of those that tell something was pressed.</summary>
    /// <param name="friend">That key as JSON, like one of me.friends.</param>
    public void Hear(string what, string friend) => Guard(() => Call("hear", what, friend, false));
    /// <summary>Runs a key for a moment in several situations, so that mistakes show before it is on the deck.</summary>
    /// <param name="ask">Called while a source is waited for. True when the user was asked something, so the time starts again.</param>
    /// <returns>The value it read, as JSON, and everything its presses do.</returns>
    public static async Task<(string Value, List<Step> Steps)> Check(KeySetup setup, Sensors sensors, Reader read, Func<Task<bool>>? ask, CancellationToken stop)
    {
        using var script = new KeyScript(setup, sensors, null, read) { Me = """{"key":1,"look":1,"friends":[{"key":2,"name":"Other","look":0,"dx":1,"dy":0}]}""" };
        if (script.Made.Name.Trim() == "") throw new ScriptException(T("Die Taste braucht einen Namen (name)."), 0);
        if (setup.Own != "")
        {
            using var set = JsonDocument.Parse(setup.Own);
            if (set.RootElement.GetProperty("options").EnumerateObject().FirstOrDefault(x => !script.Made.Options.ContainsKey(x.Name)) is { Value.ValueKind: not JsonValueKind.Undefined } lost)
                throw new InvalidDataException($"the block has no option '{lost.Name}', only {string.Join(", ", script.Made.Options.Keys)}");
        }
        script.Know(Scene.Situations[0]);
        if (script.Made.Reads)
            for (int i = 0; !script.Read() || script.Waiting; i++)
            {
                if (i > 130) throw new ScriptException(T("Die Quelle hat nicht rechtzeitig geantwortet."), 0);
                if (ask != null && await ask()) i = 0;
                await Task.Delay(100, stop);
            }
        if (script.Made.Design is { ValueKind: JsonValueKind.Object } own) Design.From(own);
        var steps = new[] { "press", "hold", "double", "left", "right", "tap" }.SelectMany(script.Steps).ToList();
        using var bitmap = new Bitmap(72, 72);
        using var graphics = Graphics.FromImage(bitmap);
        foreach (var pc in Scene.Situations)
        {
            script.Know(pc);
            if (script.Made.Touches) script.Touch();
            if (script.Made.Hears) script.Hear("hello", 2, true);
            if (script.Made.Draws) for (int i = 0; i < 25; i++) script.Draw(i % 5 == 0 ? graphics : null, 0.2);
        }
        return (script.HasValue ? script.Value.GetRawText() : "", steps);
    }

    /// <summary>The kind of place a block is made for, from its code alone: "dial", "bar", "touch" or "" for a key.</summary>
    public static string FieldOf(string code) => FieldLine().Match(code) is { Success: true } found ? found.Groups[1].Value : "";
    [GeneratedRegex(@"^\s*field:\s*['""](dial|bar|touch)['""]", RegexOptions.Multiline)] private static partial Regex FieldLine();
    [GeneratedRegex(@"\bpc\b")] private static partial Regex Pc();
}
