using System.Drawing.Drawing2D;
using System.Text.Json;
using System.Text.RegularExpressions;
using Jint;
using Jint.Native;
using Jint.Runtime;

namespace DeckApp;

/// <summary>What went wrong in a script, with the line if it is known.</summary>
sealed class ScriptException(string message, int line, bool late = false) : Exception(message)
{
    public int Line => line;
    /// <summary>The script ran too long, so it must not run again.</summary>
    public bool Late => late;
    public string Full => line > 0 ? T("Zeile {0}: {1}", line, Message) : Message;
}

/// <summary>JavaScript that paints with g, see ai-guide.md. The base of keys and of pages that draw themselves. Used by one thread at a time.</summary>
abstract partial class Canvas : IDisposable
{
    protected static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    protected readonly Jint.Engine Engine;
    readonly Renderer? _renderer;
    readonly Dictionary<string, SolidBrush> _brushes = [];
    readonly Stack<GraphicsState> _states = new();
    Graphics? _g;

    public string Code { get; }
    public double Time { get; private set; }

    /// <param name="renderer">Knows the images. Without it they stay empty.</param>
    protected Canvas(string code, Sensors? sensors, Renderer? renderer)
    {
        (Code, _renderer) = (code, renderer);
        Engine = new Jint.Engine(options => options.LocalTimeZone(Clock.Zone).TimeoutInterval(TimeSpan.FromSeconds(1)).LimitMemory(128_000_000).LimitRecursion(200).CatchClrExceptions());
        Add("rect", (double x, double y, double w, double h, string color, double round) => Paint(g =>
        {
            if (w <= 0 || h <= 0) return;
            if (round <= 0) { g.FillRectangle(Brush(color), (float)x, (float)y, (float)w, (float)h); return; }
            using var path = Box(x, y, w, h, round);
            g.FillPath(Brush(color), path);
        }, color));
        Add("ellipse", (double x, double y, double rx, double ry, string color) => Paint(g => g.FillEllipse(Brush(color), (float)(x - rx), (float)(y - ry), (float)(rx * 2), (float)(ry * 2)), color));
        Add("line", (double[] points, string color, double width) => Paint(g => { using var pen = Pen(color, width); g.DrawLines(pen, Points(points, 2)); }, color));
        Add("curve", (double[] points, string color, double width) => Paint(g => { using var pen = Pen(color, width); g.DrawCurve(pen, Points(points, 2)); }, color));
        Add("shape", (double[] points, string color) => Paint(g => g.FillPolygon(Brush(color), Points(points, 3)), color));
        Add("blob", (double[] points, string color) => Paint(g => g.FillClosedCurve(Brush(color), Points(points, 3), FillMode.Winding), color));
        Add("arc", (double x, double y, double rx, double ry, double from, double to, string color, double width) => Paint(g =>
        {
            if (rx <= 0 || ry <= 0 || to == from) return;
            if (Math.Abs(to - from) < 1) to = from + 1; // Windows fails with an arc of almost no length, such as a ring near 0
            using var pen = Pen(color, width);
            g.DrawArc(pen, (float)(x - rx), (float)(y - ry), (float)(rx * 2), (float)(ry * 2), (float)from, (float)(to - from));
        }, color));
        Add("frame", (double share, double w, double h, string color, double width) => Paint(g =>
        {
            if (share <= 0) return;
            float inset = (float)width / 2 + 2, round = 28, right = (float)w - inset, bottom = (float)h - inset, middle = (float)w / 2;
            using var path = new GraphicsPath();
            path.AddLine(middle, inset, right - round / 2, inset);
            path.AddArc(right - round, inset, round, round, 270, 90);
            path.AddArc(right - round, bottom - round, round, round, 0, 90);
            path.AddArc(inset, bottom - round, round, round, 90, 90);
            path.AddArc(inset, inset, round, round, 180, 90);
            path.AddLine(inset + round / 2, inset, middle, inset);
            path.Flatten(null, 0.1f);
            var all = path.PathPoints;
            double Long(int i) => Math.Sqrt(Math.Pow(all[i].X - all[i - 1].X, 2) + Math.Pow(all[i].Y - all[i - 1].Y, 2));
            double rest = Enumerable.Range(1, all.Length - 1).Sum(Long) * Math.Min(1, share);
            List<PointF> shown = [all[0]];
            for (int i = 1; i < all.Length && rest > 0; i++)
            {
                double part = Long(i);
                float at = part <= 0 ? 1 : (float)Math.Min(1, rest / part);
                shown.Add(new(all[i - 1].X + (all[i].X - all[i - 1].X) * at, all[i - 1].Y + (all[i].Y - all[i - 1].Y) * at));
                rest -= part;
            }
            using var pen = Pen(color, width);
            g.DrawLines(pen, [.. shown]);
        }, color));
        Add("fade", (double x, double y, double w, double h, string top, string bottom) => Paint(g =>
        {
            if (w <= 0 || h <= 0) return;
            using var brush = new LinearGradientBrush(new PointF(0, (float)y - 0.5f), new PointF(0, (float)(y + h) + 0.5f), ColorOf(top), ColorOf(bottom));
            g.FillRectangle(brush, (float)x, (float)y, (float)w, (float)h);
        }, top, bottom));
        Add("text", (string text, double x, double y, double size, string color, string align, double width, string face, double edge) => Paint(g =>
        {
            if (size < 1 || text == "") return;
            if (face != "" || edge > 0) { _renderer?.DrawLine(g, text, "", (float)x, (float)y, (float)size, ColorOf(color), align, (float)(width > 0 ? width : 1000), face, (float)edge); return; }
            using var format = new StringFormat(StringFormat.GenericTypographic) { LineAlignment = StringAlignment.Center, Alignment = align switch { "left" => StringAlignment.Near, "right" => StringAlignment.Far, _ => StringAlignment.Center } };
            if (width > 0)
            {
                using var full = new Font("Segoe UI", (float)size, FontStyle.Bold, GraphicsUnit.Pixel);
                size *= Math.Min(1, width / Math.Max(1, g.MeasureString(text, full, PointF.Empty, StringFormat.GenericTypographic).Width));
            }
            using var font = new Font("Segoe UI", (float)Math.Max(1, size), FontStyle.Bold, GraphicsUnit.Pixel);
            g.DrawString(text, font, Brush(color), (float)x, (float)y, format);
        }, color));
        Add("value", (string text, string unit, double x, double y, double size, string color, string align, string font, double edge, double wide, double fit) => Paint(g =>
            _renderer?.DrawLine(g, text, unit, (float)x, (float)y, (float)size, ColorOf(color), align, (float)(fit > 0 ? fit : align switch { "left" => wide - 3 - x, "right" => x - 3, _ => Math.Min(x, wide - x) * 2 - 4 }), font, (float)edge), color));
        Add("shown", (double number, double decimals) => number.ToString("F" + (int)Math.Clamp(decimals, 0, 3), System.Globalization.CultureInfo.CurrentCulture));
        Add("tone", (string color, string tone) => { var made = Renderer.Tone(tone, color, "auto"); return $"#{made.R:X2}{made.G:X2}{made.B:X2}"; });
        Add("image", (string name, double x, double y, double w, double h) =>
        {
            if (_g == null || w <= 0 || h <= 0 || _renderer?.LoadImage(name) is not { } image) return;
            double scale = Math.Min(w / image.Width, h / image.Height); // fits into the box as a whole
            _g.DrawImage(image, (float)(x + (w - image.Width * scale) / 2), (float)(y + (h - image.Height * scale) / 2), (float)(image.Width * scale), (float)(image.Height * scale));
        });
        Add("icon", (string name, double x, double y, double size, string color, double width) => Paint(g => Icons.Draw(g, name, (float)x, (float)y, (float)size, ColorOf(color), (float)width), color));
        Add("program", (string target, double x, double y, double size) =>
        {
            if (Icons.OfProgram(target) is not { } image) return false;
            if (_g != null) lock (image) _g.DrawImage(image, (float)(x - size / 2), (float)(y - size / 2), (float)size, (float)size);
            return true;
        });
        Add("push", (double x, double y, double turn, double sx, double sy) =>
        {
            if (_states.Count > 50) throw new InvalidDataException(T("Nach g.push fehlt g.pop."));
            if (_g == null) { _states.Push(null!); return; }
            _states.Push(_g.Save());
            _g.TranslateTransform((float)x, (float)y);
            if (turn != 0) _g.RotateTransform((float)turn);
            if (sx != 1 || sy != 1) _g.ScaleTransform((float)(sx == 0 ? 0.001 : sx), (float)(sy == 0 ? 0.001 : sy));
        });
        Add("pop", () => { if (!_states.TryPop(out var state)) throw new InvalidDataException(T("Vor g.pop fehlt g.push.")); _g?.Restore(state); });
        Add("clip", (double x, double y, double w, double h) => { _g?.SetClip(new RectangleF((float)x, (float)y, (float)Math.Max(0, w), (float)Math.Max(0, h)), CombineMode.Intersect); });
        Add("sensor", (string id) => Measure(sensors, id));
        Add("weather", Weather.Describe);
        Add("weatherFail", (string place) => T("Den Ort „{0}“ kenne ich nicht.", place));
        Add("user", () => User.Json);
        Add("hours", (string time) => Clock.Text(time));
        Add("sensorInfo", (string id) => Library.Describe(id));
        Add("learn", (double low, double high) => Learn?.Invoke(low, high));
        // Properties instead of constants, so that a script may use the names for itself.
        Engine.Execute("""
                globalThis.g = {
                  rect: (x, y, w, h, color, round = 0) => _rect(x, y, w, h, color, round), ellipse: (x, y, rx, ry, color) => _ellipse(x, y, rx, ry, color),
                  line: (points, color, width = 2) => _line(points, color, width), curve: (points, color, width = 2) => _curve(points, color, width),
                  shape: (points, color) => _shape(points, color), blob: (points, color) => _blob(points, color),
                  arc: (x, y, rx, ry, from, to, color, width = 2) => _arc(x, y, rx, ry, from, to, color, width), fade: (x, y, w, h, top, bottom) => _fade(x, y, w, h, top, bottom),
                  text: (text, x, y, size, color, align = 'center', width = 0, font = '', edge = 0) => _text(String(text ?? ''), x, y, size, color, align, width, font, edge),
                  value: (value, unit, x, y, size, color, align = 'center', font = 'round', edge = 0, decimals = 0, fit = 0) => {
                    if (value && typeof value === 'object') { unit = value.unit ?? unit; value = value.value; }
                    const number = typeof value === 'number';
                    _value(number ? _shown(value, decimals) : String(value ?? '--'), number ? String(unit ?? '') : '', x, y, size, color, align, font, edge, g.width || 72, fit);
                  },
                  bar: (value, x, y, w, h, color, max = 100, way = 'right', min = 0) => {
                    const full = _share(value, min, max);
                    if (way === 'up') return _rect(x, y + h * (1 - full), w, h * full, color, 0);
                    _rect(x, y, w, h, color.slice(0, 7) + '38', h / 2); _rect(x, y, Math.max(h, w * full), h, color, h / 2);
                  },
                  ring: (value, x, y, r, color, width = 7, max = 100, min = 0, from = 150, sweep = 240, rest = color.slice(0, 7) + '38') => { _arc(x, y, r, r, from, from + sweep, rest, width); _arc(x, y, r, r, from, from + 0.1 + _share(value, min, max) * sweep, color, width); },
                  // Around the edge of the key, from the middle of the top on
                  frame: (value, color, width = 5, max = 100, min = 0) => { const w = g.width || 72, h = g.height || 72; _frame(1, w, h, color.slice(0, 7) + '38', width); _frame(_share(value, min, max), w, h, color, width); },
                  // Small blocks side by side. With rise above 0 they grow to the right
                  steps: (value, x, y, w, h, color, count = 8, max = 100, min = 0, rise = 0, rest = color.slice(0, 7) + '38') => {
                    const on = Math.max(1, Math.round(_share(value, min, max) * count)), one = w / count;
                    for (let i = 0; i < count; i++) { const high = h * (1 - rise * (count - 1 - i) / Math.max(1, count - 1)); _rect(x + i * one + one * 0.1, y + h - high, one * 0.8, high, i < on ? color : rest, one * 0.22); }
                  },
                  // Fills the key from below like a glass of water
                  wave: (value, color, max = 100, min = 0) => {
                    const w = g.width || 72, h = g.height || 72, y = h * (0.9 - _share(value, min, max) * 0.82), points = [0, h];
                    for (let i = 0; i <= 18; i++) points.push(w * i / 18, y + Math.sin(i / 18 * Math.PI * 2) * -2.5);
                    _shape([...points, w, h], color);
                  },
                  image: (name, x = 0, y = 0, w = 72, h = w) => _image(String(name), x, y, w, h), icon: (name, x, y, size = 36, color = '#FFFFFF', width = 2) => _icon(String(name), x, y, size, color, width),
                  program: (target, x, y, size = 36) => _program(String(target), x, y, size), weather: (code, x, y, size = 40, day = true, t = false, color = '#FFFFFF') => typeof code === 'string' ? _sky.icon(code, x, y, size, color, t) : _sky.draw(code, x, y, size, day, t),
                  push: (x = 0, y = 0, turn = 0, sx = 1, sy = sx) => _push(x, y, turn, sx, sy), pop: () => _pop(), clip: (x, y, w, h) => _clip(x, y, w, h),
                };
                // The weather in color. Codes are those of the WMO, as weather() gives them.
                globalThis._sky = {
                  kind: code => code <= 0 ? 'clear' : code <= 2 ? 'partly' : code === 3 ? 'cloudy' : code <= 48 ? 'fog' : code >= 95 ? 'storm' : code >= 71 && code <= 77 || code === 85 || code === 86 ? 'snow' : 'rain',
                  // An icon about the weather, moving in its own way. Without a time t it stands still.
                  icon: (name, x, y, size, color, t) => {
                    const s = size / 24, wave = speed => typeof t === 'number' ? Math.sin(t * speed) : 0;
                    const [dx, dy, turn] = { umbrella: [0, 0, wave(1.6) * 9], wind: [wave(2.2) * 2 * s, 0, 0], sunrise: [0, -wave(1.3) * 1.6 * s, 0], sunset: [0, wave(1.3) * 1.6 * s, 0], sun: [0, 0, (Number(t) || 0) * 20 % 360] }[name] ?? [0, 0, 0];
                    g.push(x + dx, y + dy, turn); g.icon(name, 0, 0, size, color, 2); g.pop();
                  },
                  // With a time t in seconds it moves: the sun turns, clouds drift, rain and snow fall, lightning flickers.
                  draw: (code, x, y, size, day, t) => {
                    const kind = _sky.kind(code), moves = typeof t === 'number', wave = (speed, by = 0) => moves ? Math.sin(t * speed + by) : 0;
                    // Where a drop is on its way down, 0 to 1. Standing still it keeps its place.
                    const way = (i, speed) => (t * speed + i * 0.37) % 1, clear = p => Math.round(255 * Math.min(1, p * 5, (1 - p) * 4)).toString(16).padStart(2, '0').toUpperCase();
                    const sun = (cx, cy, r) => { for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + (moves ? t * 0.4 : 0), c = Math.cos(a), s = Math.sin(a); g.line([cx + c * r * 1.45, cy + s * r * 1.45, cx + c * r * 1.85, cy + s * r * 1.85], '#FFD84D', r * 0.3); } g.ellipse(cx, cy, r, r, '#FFD84D'); };
                    const moon = (cx, cy, r) => { // the edge of a circle, then back along a second one that takes a bite out of it
                      const list = [];
                      for (let i = 0; i <= 20; i++) { const a = (-5 + i * 240 / 20) * Math.PI / 180; list.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
                      for (let i = 1; i < 14; i++) { const a = (195 - i * 180 / 14) * Math.PI / 180; list.push(cx + r * 0.25 + Math.cos(a) * r * 0.78, cy - r * 0.47 + Math.sin(a) * r * 0.78); }
                      g.shape(list, '#FFE9A8');
                    };
                    const cloud = (cx, cy, s, color) => { g.ellipse(cx - 8 * s, cy + 2 * s, 7 * s, 7 * s, color); g.ellipse(cx + s, cy - 3 * s, 9.5 * s, 9.5 * s, color); g.ellipse(cx + 10 * s, cy + 3 * s, 6 * s, 6 * s, color); g.rect(cx - 8 * s, cy, 18 * s, 9 * s, color); };
                    g.push(x, y, 0, size / 40);
                    if (kind === 'clear') {
                      if (day) sun(0, 0, 10.5);
                      else { if (moves) [[-15, -10, 1.3], [14, -14, 1.1], [15, 9, 1.4]].forEach(([sx, sy, r], i) => g.ellipse(sx, sy, r, r, '#FFFFFF' + clear(0.15 + 0.1 * wave(2, i * 2)))); moon(0, wave(0.9), 14); }
                    }
                    else if (kind === 'partly') { day ? sun(7, -7, 7.5) : moon(8, -7, 10); cloud(-3 + wave(0.8) * 2, 6, 1, '#FFFFFF'); }
                    else if (kind === 'cloudy') { cloud(6 - wave(0.7) * 3, -6, 0.8, '#B9C6DA'); cloud(-3 + wave(0.7) * 2, 4, 1.05, '#FFFFFF'); }
                    else if (kind === 'fog') { cloud(0, -5, 1, '#FFFFFF'); const d = wave(1) * 3; g.line([-14 + d, 10, 12 + d, 10], '#D5DDEA', 3); g.line([-9 - d, 16, 16 - d, 16], '#D5DDEA', 3); }
                    else {
                      cloud(-1, -6, 1.1, kind === 'snow' ? '#FFFFFF' : '#DDE5F2');
                      if (kind === 'rain') [[-8, 9], [1, 12], [10, 9]].forEach(([dx, dy], i) => { const p = moves ? way(i, 1.3) : 0, top = moves ? 5 + p * 9 : dy, left = dx - (top - dy) * 0.4; g.line([left, top, left - 2.5, top + 6], '#5CC2FF' + (moves ? clear(p) : ''), 2.8); });
                      if (kind === 'snow') [[-9, 10], [1, 15], [10, 10]].forEach(([dx, dy], i) => { const p = moves ? way(i, 0.45) : 0; g.ellipse(dx + wave(2, i * 2) * 1.5, moves ? 6 + p * 12 : dy, 2.4, 2.4, '#FFFFFF' + (moves ? clear(p) : '')); });
                      if (kind === 'storm') g.shape([2, 3, -6, 13, -0.5, 13, -3.5, 21, 7, 9.5, 1.5, 9.5, 5, 3], '#FFD84D' + (moves && [0.12, 0.28].some(at => t % 2.6 > at && t % 2.6 < at + 0.1) ? '40' : ''));
                    }
                    g.pop();
                  },
                  colors: { clear: ['#1E7BE6', '#69BDF7'], partly: ['#2F74C9', '#7DB4E6'], cloudy: ['#4A607F', '#8296B0'], fog: ['#5B6779', '#8D98A8'], rain: ['#26415F', '#4D7396'], snow: ['#5C82AC', '#A3BFD9'], storm: ['#231F42', '#4E4878'] },
                };
                // The two colors of the sky, top and bottom
                globalThis.sky = (code, day = true) => day ? _sky.colors[_sky.kind(code)] : code <= 2 ? ['#0B1440', '#2A3A7A'] : ['#141C33', '#36445F'];
                // min or max 'auto': the lowest and highest value seen so far, see Learned.cs
                globalThis._auto = {};
                globalThis._share = (value, min, max) => {
                  const v = Number(value?.value ?? value);
                  if (min === 'auto' || max === 'auto') {
                    if (Number.isFinite(v) && !globalThis._trying?.()) {
                      const lo = Math.min(_auto.lo ?? v, v), hi = Math.max(_auto.hi ?? v, v);
                      if (lo !== _auto.lo || hi !== _auto.hi) { _auto.lo = lo; _auto.hi = hi; _learn(lo, hi); }
                    }
                    if (min === 'auto') min = _auto.lo ?? (Number.isFinite(v) ? v : 0);
                    if (max === 'auto') max = _auto.hi ?? (Number.isFinite(v) ? v : 100);
                    if (max <= min) return 0.5;
                  }
                  const x = (v - (min || 0)) / ((max ?? 100) - (min || 0)); return x > 0 ? Math.min(1, x) : 0;
                };
                globalThis.over = (value, limit, hot, normal) => limit !== null && Number(value?.value ?? value) > limit ? hot : normal;
                // The sensors above their limit, from the text of a limits option such as 'cpu.temp 90; gpu.load 95'
                globalThis.exceeded = text => String(text ?? '').split(';').map(x => /^\s*(.*\S)\s+(-?[\d.]+)\s*$/.exec(x)).filter(Boolean).map(([, id, limit]) => ({ id, limit: Number(limit), value: sensor(id) }))
                  .filter(x => typeof x.value === 'number' && x.value > x.limit).map(x => { const { name, unit } = sensor.info(x.id); return { ...x, name, unit }; });
                Object.defineProperty(globalThis, 'user', { get: () => JSON.parse(_user()) });
                globalThis.soft = color => _tone(color, 'key-soft');
                globalThis.dim = (color, share = 0.56) => _tone(color, share < 0.4 ? 'key-dark' : 'key-mid');
                globalThis.sensor = Object.assign(id => _sensor(String(id)), { info: id => JSON.parse(_sensorInfo(String(id))) });
                globalThis.mix = (color, to, share) => '#' + [1, 3, 5].map(i => Math.round(parseInt(color.slice(i, i + 2), 16) * (1 - share) + parseInt(to.slice(i, i + 2), 16) * share).toString(16).padStart(2, '0')).join('').toUpperCase();
                // The color, as light as it has to be to stand on black
                globalThis.lit = color => { const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16)), l = r * 0.3 + g * 0.59 + b * 0.11; return l >= 135 ? color : mix(color, '#FFFFFF', (135 - l) / (255 - l)); };
                globalThis.ink = color => { const n = parseInt(String(color).slice(1, 7), 16); return (n >> 16) * 0.3 + (n >> 8 & 255) * 0.59 + (n & 255) * 0.11 > 140 ? '#1C1A22' : '#FFFFFF'; };
            """);
    }

    /// <summary>The value of a sensor. Keys can be tried out with other ones.</summary>
    /// <remarks>Asks for it no more often than every <see cref="ReadEvery"/> seconds and keeps the value in between, so the sensor helper reads it only that often.</remarks>
    protected virtual double? Measure(Sensors? sensors, string id)
    {
        if (sensors == null) return null;
        int ms = (int)(Math.Clamp(ReadEvery, Sensors.Fastest, 3600) * 1000);
        sensors.Want(id, ms);
        long now = Environment.TickCount64;
        if (_measured.TryGetValue(id, out var last) && last.Value != null && now - last.At < ms - 150) return last.Value;
        var value = sensors.Get(id);
        _measured[id] = (value, now);
        return value;
    }
    readonly Dictionary<string, (double? Value, long At)> _measured = [];
    /// <summary>Seconds between two values: what the key says, else the block, else one.</summary>
    public double ReadEvery { get; set; } = 1;

    protected void Add(string name, Delegate run) => Engine.SetValue("_" + name, run);

    /// <summary>Called when an automatic scale saw a new lowest or highest value.</summary>
    public Action<double, double>? Learn { get; set; }

    /// <summary>An automatic scale starts again with the next values.</summary>
    public void ForgetRange() => Engine.Execute("_auto = {};");

    /// <summary>What an automatic scale learned before, for example before a restart.</summary>
    public void Remember(double[] range) => Engine.Execute(FormattableString.Invariant($"_auto = {{ lo: {range[0]}, hi: {range[1]} }};"));

    /// <summary>Runs the code itself, after everything it may use is there.</summary>
    protected void Start() => Guard(() => Engine.Execute(Parsed(Code)));

    protected JsValue FromJson(string json) => new Jint.Native.Json.JsonParser(Engine).Parse(json);
    JsValue? _is;
    /// <summary>The PC for a script, with pc.is(situation), which takes the id or the name of a situation.</summary>
    protected JsValue PcOf(SceneState pc)
    {
        var value = FromJson(JsonSerializer.Serialize(pc, Json));
        _is ??= Engine.Evaluate("(function (x) { return this.situations.includes(x) || this.situationNames.includes(x); })");
        value.AsObject().Set("is", _is);
        return value;
    }

    static readonly Dictionary<string, Prepared<Acornima.Ast.Script>> Scripts = [];
    /// <summary>Several keys often run the same script, so it is only read once.</summary>
    static Prepared<Acornima.Ast.Script> Parsed(string code)
    {
        lock (Scripts)
        {
            if (Scripts.TryGetValue(code, out var script)) return script;
            if (Scripts.Count > 80) Scripts.Clear();
            return Scripts[code] = global::Jint.Engine.PrepareScript(code, "code");
        }
    }

    /// <summary>Moves on and paints. Without graphics it only moves on.</summary>
    protected void Draw(Graphics? graphics, double step, Action draw)
    {
        Time += step;
        _g = graphics;
        _states.Clear();
        var start = graphics?.Save();
        try
        {
            Guard(draw);
            if (_states.Count > 0) throw new ScriptException(T("Nach g.push fehlt g.pop."), 0);
        }
        finally
        {
            if (start != null) graphics!.Restore(start);
            _g = null;
        }
    }

    protected Graphics? Target => _g;

    /// <summary>Errors of the script get a readable text with the line.</summary>
    protected static void Guard(Action run)
    {
        try { run(); }
        catch (ScriptException) { throw; }
        catch (JavaScriptException e) { throw new ScriptException(e.Message, LineOf(e)); }
        catch (PromiseRejectedException e) { throw new ScriptException(e.RejectedValue.ToString(), 0); }
        catch (Acornima.ParseErrorException e) { throw new ScriptException(e.Description ?? e.Message, e.LineNumber); }
        catch (ScriptPreparationException e) when (e.InnerException is Acornima.ParseErrorException { } parse) { throw new ScriptException(parse.Description ?? parse.Message, parse.LineNumber); }
        catch (TimeoutException) { throw new ScriptException(T("Der Code braucht länger als eine Sekunde. Läuft da eine Schleife endlos?"), 0, true); }
        catch (JintException e) { throw new ScriptException(e.Message, 0, true); }
    }

    /// <summary>The line in the code itself, not in the functions it uses.</summary>
    static int LineOf(JavaScriptException e) => e.Location.SourceFile == "code" ? e.Location.Start.Line : Line().Match(e.JavaScriptStackTrace ?? "") is { Success: true } line ? int.Parse(line.Groups[1].Value) : 0;
    [GeneratedRegex(@"\bcode:(\d+)")] private static partial Regex Line();

    protected void Paint(Action<Graphics> paint, params string[] colors)
    {
        foreach (var color in colors) Brush(color); // also finds wrong colors when nothing is painted
        if (_g != null) paint(_g);
    }

    SolidBrush Brush(string color)
    {
        if (_brushes.TryGetValue(color ?? "", out var brush)) return brush;
        if (_brushes.Count > 2000) { foreach (var old in _brushes.Values) old.Dispose(); _brushes.Clear(); }
        return _brushes[color!] = new SolidBrush(ColorOf(color!));
    }

    protected static Color ColorOf(string color)
    {
        color ??= "";
        if (color is { Length: 7 or 9 } && color[0] == '#' && uint.TryParse(color.AsSpan(1), System.Globalization.NumberStyles.HexNumber, null, out uint value))
            return color.Length == 7 ? Color.FromArgb((int)(value | 0xFF000000)) : Color.FromArgb((int)(value >> 8 | value << 24));
        throw new InvalidDataException(T("Die Farbe „{0}“ gibt es nicht. Farben sehen so aus: #RRGGBB oder #RRGGBBAA.", color));
    }

    Pen Pen(string color, double width) => new(ColorOf(color), (float)width) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round };

    static PointF[] Points(double[] numbers, int least)
    {
        if (numbers.Length < least * 2 || numbers.Length % 2 != 0) throw new InvalidDataException(T("Punkte sind eine Liste x, y, x, y … mit mindestens {0} Punkten.", least));
        var points = new PointF[numbers.Length / 2];
        for (int i = 0; i < points.Length; i++) points[i] = new((float)numbers[i * 2], (float)numbers[i * 2 + 1]);
        return points;
    }

    protected static GraphicsPath Box(double x, double y, double w, double h, double round)
    {
        float d = (float)Math.Min(round * 2, Math.Min(w, h)), left = (float)x, top = (float)y, right = (float)(x + w) - d, bottom = (float)(y + h) - d;
        var path = new GraphicsPath();
        path.AddArc(left, top, d, d, 180, 90);
        path.AddArc(right, top, d, d, 270, 90);
        path.AddArc(right, bottom, d, d, 0, 90);
        path.AddArc(left, bottom, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }

    public virtual void Dispose()
    {
        foreach (var brush in _brushes.Values) brush.Dispose();
        Engine.Dispose();
    }
}
