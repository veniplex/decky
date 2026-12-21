using System.Drawing.Drawing2D;
using System.Globalization;
using System.Text.RegularExpressions;

namespace DeckApp;

/// <summary>The icons that keys can show, from editor/icons.txt: name, words to find it and its layers on a square of 24 units, separated by |. Each is a letter and a path: f is an area, s a line, c cuts a line out of what is below, k an area, and h a line with some room around it.</summary>
static partial class Icons
{
    static readonly Lazy<Dictionary<string, string>> All = new(() =>
    {
        var file = Path.Combine(AppContext.BaseDirectory, "editor", "icons.txt");
        return File.Exists(file) ? File.ReadLines(file).Select(l => l.Split('\t')).Where(p => p.Length == 3).ToDictionary(p => p[0], p => p[2]) : [];
    });
    static readonly Dictionary<string, (char Kind, GraphicsPath Path)[]> Layers = [];
    static readonly Dictionary<(string, int, float), Bitmap> Drawn = []; // white, so that any color can be put on it

    public static bool Has(string name) => All.Value.ContainsKey(name);

    /// <summary>Draws an icon around a middle. An unknown one stays empty.</summary>
    /// <param name="width">Width of the lines on the square of 24 units.</param>
    public static void Draw(Graphics g, string name, float x, float y, float size, Color color, float width)
    {
        if (size <= 0 || !Has(name)) return;
        using var now = g.Transform;
        var e = now.Elements;
        // Drawn on its own, because the cuts must not go through what is behind the icon. Twice as fine as the key, so that edges stay smooth when it moves.
        int pixels = Math.Clamp((int)Math.Ceiling(size * Math.Sqrt(Math.Abs(e[0] * e[3] - e[1] * e[2])) * 2), 8, 2400);
        lock (Drawn)
        {
            if (!Drawn.TryGetValue((name, pixels, width), out var image))
            {
                if (Drawn.Count >= 160) { foreach (var old in Drawn.Values) old.Dispose(); Drawn.Clear(); }
                Drawn[(name, pixels, width)] = image = Paint(name, pixels, width);
            }
            using var attributes = new System.Drawing.Imaging.ImageAttributes();
            attributes.SetColorMatrix(new() { Matrix00 = color.R / 255f, Matrix11 = color.G / 255f, Matrix22 = color.B / 255f, Matrix33 = color.A / 255f });
            attributes.SetWrapMode(WrapMode.TileFlipXY);
            var before = g.Save();
            (g.InterpolationMode, g.PixelOffsetMode) = (InterpolationMode.HighQualityBicubic, PixelOffsetMode.HighQuality);
            float full = size * 28 / 24; // 2 units of room on every side for thick lines
            g.DrawImage(image, [new(x - full / 2, y - full / 2), new(x + full / 2, y - full / 2), new(x - full / 2, y + full / 2)], new RectangleF(0, 0, image.Width, image.Height), GraphicsUnit.Pixel, attributes);
            g.Restore(before);
        }
    }

    static Bitmap Paint(string name, int pixels, float width)
    {
        if (!Layers.TryGetValue(name, out var layers)) Layers[name] = layers = [.. All.Value[name].Split('|').Where(l => l.Length > 1).Select(l => (l[0], Read(l[1..])))];
        int full = pixels * 28 / 24;
        var image = new Bitmap(full, full, System.Drawing.Imaging.PixelFormat.Format32bppArgb);
        using var g = Graphics.FromImage(image);
        (g.SmoothingMode, g.PixelOffsetMode) = (SmoothingMode.AntiAlias, PixelOffsetMode.HighQuality);
        g.ScaleTransform(full / 28f, full / 28f);
        g.TranslateTransform(2, 2);
        foreach (var (kind, path) in layers)
        {
            if (kind is 'c' or 'k' or 'h') { Cut(image, kind, path, full, width); continue; }
            if (kind == 'f') g.FillPath(Brushes.White, path);
            else { using var pen = Line(Color.White, width); g.DrawPath(pen, path); }
        }
        return image;
    }

    static Pen Line(Color color, float width) => new(color, width) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round };

    /// <summary>Takes a shape out of an image. Windows cannot draw "nothing" with smooth edges, so the shape is drawn on its own and its strength taken off.</summary>
    static void Cut(Bitmap image, char kind, GraphicsPath path, int full, float width)
    {
        using var shape = new Bitmap(full, full, System.Drawing.Imaging.PixelFormat.Format32bppArgb);
        using (var g = Graphics.FromImage(shape))
        {
            (g.SmoothingMode, g.PixelOffsetMode) = (SmoothingMode.AntiAlias, PixelOffsetMode.HighQuality);
            g.ScaleTransform(full / 28f, full / 28f);
            g.TranslateTransform(2, 2);
            if (kind == 'k') g.FillPath(Brushes.White, path);
            else { using var pen = Line(Color.White, kind == 'h' ? width + 2.6f : 1.7f); g.DrawPath(pen, path); }
        }
        var all = new Rectangle(0, 0, full, full);
        var (a, b) = (image.LockBits(all, System.Drawing.Imaging.ImageLockMode.ReadWrite, image.PixelFormat), shape.LockBits(all, System.Drawing.Imaging.ImageLockMode.ReadOnly, shape.PixelFormat));
        var (to, from) = (new byte[a.Stride * full], new byte[b.Stride * full]);
        System.Runtime.InteropServices.Marshal.Copy(a.Scan0, to, 0, to.Length);
        System.Runtime.InteropServices.Marshal.Copy(b.Scan0, from, 0, from.Length);
        for (int i = 3; i < to.Length; i += 4) to[i] = (byte)(to[i] * (255 - from[i]) / 255);
        System.Runtime.InteropServices.Marshal.Copy(to, 0, a.Scan0, to.Length);
        image.UnlockBits(a);
        shape.UnlockBits(b);
    }

    // ---- SVG paths

    [GeneratedRegex(@"([A-Za-z])|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?")] private static partial Regex Token();

    static GraphicsPath Read(string data)
    {
        var path = new GraphicsPath { FillMode = FillMode.Alternate };
        var tokens = Tokens(data);
        int at = 0;
        char command = 'M', before = ' ';
        double x = 0, y = 0, startX = 0, startY = 0, lastX = 0, lastY = 0; // last: the second handle of the curve before
        double Next() => (double)tokens[at++];
        void Line(double toX, double toY) { path.AddLine((float)x, (float)y, (float)toX, (float)toY); (x, y) = (toX, toY); }
        void Curve(double ax, double ay, double bx, double by, double toX, double toY)
        {
            path.AddBezier((float)x, (float)y, (float)ax, (float)ay, (float)bx, (float)by, (float)toX, (float)toY);
            (lastX, lastY, x, y) = (bx, by, toX, toY);
        }
        while (at < tokens.Count)
        {
            if (tokens[at] is char letter) { command = letter; at++; }
            char kind = char.ToUpperInvariant(command);
            bool near = char.IsLower(command);
            double ox = near ? x : 0, oy = near ? y : 0;
            switch (kind)
            {
                case 'M':
                    (x, y) = (ox + Next(), oy + Next());
                    (startX, startY) = (x, y);
                    path.StartFigure();
                    command = near ? 'l' : 'L'; // more points are lines
                    break;
                case 'L': Line(ox + Next(), oy + Next()); break;
                case 'H': Line(ox + Next(), y); break;
                case 'V': Line(x, oy + Next()); break;
                case 'C': Curve(ox + Next(), oy + Next(), ox + Next(), oy + Next(), ox + Next(), oy + Next()); break;
                case 'S':
                {
                    var (sx, sy) = before is 'C' or 'S' ? (2 * x - lastX, 2 * y - lastY) : (x, y);
                    Curve(sx, sy, ox + Next(), oy + Next(), ox + Next(), oy + Next());
                    break;
                }
                case 'Q' or 'T':
                {
                    var (qx, qy) = kind == 'Q' ? (ox + Next(), oy + Next()) : before is 'Q' or 'T' ? (2 * x - lastX, 2 * y - lastY) : (x, y);
                    double tx = ox + Next(), ty = oy + Next();
                    Curve(x + (qx - x) * 2 / 3, y + (qy - y) * 2 / 3, tx + (qx - tx) * 2 / 3, ty + (qy - ty) * 2 / 3, tx, ty);
                    (lastX, lastY) = (qx, qy);
                    break;
                }
                case 'A':
                {
                    double rx = Next(), ry = Next(), turn = Next();
                    bool large = Next() != 0, sweep = Next() != 0;
                    double toX = ox + Next(), toY = oy + Next();
                    Arc(path, x, y, rx, ry, turn, large, sweep, toX, toY);
                    (x, y) = (toX, toY);
                    break;
                }
                case 'Z':
                    path.CloseFigure();
                    (x, y) = (startX, startY);
                    if (at < tokens.Count && tokens[at] is not char) return path; // not a path
                    break;
                default: return path;
            }
            before = kind;
        }
        return path;
    }

    /// <summary>Letters and numbers. The two flags of an arc may stand without a space, such as "a1 1 0 012 2".</summary>
    static List<object> Tokens(string data)
    {
        var list = new List<object>();
        char command = ' ';
        int count = 0, at = 0;
        while (at < data.Length)
        {
            if (command is 'a' or 'A' && count % 7 is 3 or 4 && data[at] is '0' or '1')
            {
                list.Add((double)(data[at++] - '0'));
                count++;
                continue;
            }
            if (char.IsWhiteSpace(data[at]) || data[at] == ',') { at++; continue; }
            var m = Token().Match(data, at);
            if (!m.Success) break;
            if (m.Groups[1].Success) { command = m.Value[0]; count = 0; list.Add(command); }
            else { list.Add(double.Parse(m.Value, CultureInfo.InvariantCulture)); count++; }
            at = m.Index + m.Length;
        }
        return list;
    }

    /// <summary>An arc from one point to another, as SVG describes it, in curves of a quarter at most.</summary>
    static void Arc(GraphicsPath path, double x1, double y1, double rx, double ry, double turn, bool large, bool sweep, double x2, double y2)
    {
        if (x1 == x2 && y1 == y2) return;
        (rx, ry) = (Math.Abs(rx), Math.Abs(ry));
        if (rx == 0 || ry == 0) { path.AddLine((float)x1, (float)y1, (float)x2, (float)y2); return; }
        double phi = turn * Math.PI / 180, cos = Math.Cos(phi), sin = Math.Sin(phi), dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, ux = cos * dx + sin * dy, uy = -sin * dx + cos * dy;
        double grow = ux * ux / (rx * rx) + uy * uy / (ry * ry);
        if (grow > 1) { rx *= Math.Sqrt(grow); ry *= Math.Sqrt(grow); }
        double below = rx * rx * uy * uy + ry * ry * ux * ux, k = (large == sweep ? -1 : 1) * Math.Sqrt(Math.Max(0, (rx * rx * ry * ry - below) / below));
        double cx = k * rx * uy / ry, cy = -k * ry * ux / rx, mx = cos * cx - sin * cy + (x1 + x2) / 2, my = sin * cx + cos * cy + (y1 + y2) / 2;
        double from = Math.Atan2((uy - cy) / ry, (ux - cx) / rx), all = Math.Atan2((-uy - cy) / ry, (-ux - cx) / rx) - from;
        if (sweep && all < 0) all += 2 * Math.PI; else if (!sweep && all > 0) all -= 2 * Math.PI;
        int parts = Math.Max(1, (int)Math.Ceiling(Math.Abs(all) / (Math.PI / 2) - 1e-9));
        double step = all / parts, handle = 4.0 / 3 * Math.Tan(step / 4);
        PointF At(double a, double along) // a point of the arc, or its handle
        {
            double px = rx * (Math.Cos(a) - along * Math.Sin(a)), py = ry * (Math.Sin(a) + along * Math.Cos(a));
            return new((float)(mx + cos * px - sin * py), (float)(my + sin * px + cos * py));
        }
        for (int i = 0; i < parts; i++) { double a = from + i * step, b = a + step; path.AddBezier(At(a, 0), At(a, handle), At(b, -handle), At(b, 0)); }
    }

    // ---- Icons of programs

    static readonly Dictionary<string, Bitmap?> Programs = [];

    /// <summary>The icon of a program or file, or null when it has none of its own.</summary>
    public static Bitmap? OfProgram(string target)
    {
        target = Environment.ExpandEnvironmentVariables(target.Trim().Trim('"'));
        lock (Programs)
        {
            if (Programs.TryGetValue(target, out var known)) return known;
            Bitmap? made = null;
            try
            {
                if (Where(target) is { } file)
                {
                    using var icon = file.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) ? Icon.ExtractIcon(file, 0, 128) ?? Icon.ExtractAssociatedIcon(file) : Icon.ExtractAssociatedIcon(file);
                    made = icon?.ToBitmap();
                }
            }
            catch (Exception e) when (e is IOException or ArgumentException or UnauthorizedAccessException or System.ComponentModel.Win32Exception) { }
            return Programs[target] = made;
        }
    }

    /// <summary>The file behind a name such as chrome.exe, found like Windows does when it opens it.</summary>
    static string? Where(string target)
    {
        if (target == "") return null;
        if (Path.IsPathRooted(target)) return File.Exists(target) ? target : null;
        if (target.Contains(':')) return null; // an address
        var name = Path.HasExtension(target) ? target : target + ".exe";
        foreach (var root in new[] { Microsoft.Win32.Registry.CurrentUser, Microsoft.Win32.Registry.LocalMachine })
        {
            using var key = root.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\" + name);
            if (key?.GetValue(null) is string path && File.Exists(path = Environment.ExpandEnvironmentVariables(path).Trim('"'))) return path;
        }
        return (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';', StringSplitOptions.RemoveEmptyEntries).Select(folder => Path.Combine(folder.Trim('"'), name)).FirstOrDefault(File.Exists);
    }
}
