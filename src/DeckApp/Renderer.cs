using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;

namespace DeckApp;

/// <summary>Draws keys: the face of a block in a design. Used by one thread only.</summary>
sealed class Renderer
{
    const float Unit = Design.Size;
    readonly PrivateFontCollection _fonts = new();
    readonly FontFamily _round = new("Segoe UI"), _tech = new("Consolas"), _black = new("Segoe UI Black");
    readonly Dictionary<string, Image> _images = [];
    static readonly ImageCodecInfo Jpeg = ImageCodecInfo.GetImageEncoders().First(c => c.FormatID == ImageFormat.Jpeg.Guid);

    public Renderer() => _fonts.AddFontFile(Path.Combine(AppContext.BaseDirectory, "editor", "Rajdhani-Bold.ttf"));

    static string Asset(string name) => Path.Combine(AppContext.BaseDirectory, "assets", name);

    /// <param name="size">Of one key. A block over several keys gets a larger picture, see Cut.</param>
    public Bitmap Draw(Face face, bool alert, int size)
    {
        var (w, h) = face.Paint == null ? (1, 1) : face.Span;
        var bitmap = new Bitmap(Across(w, size), Across(h, size), PixelFormat.Format24bppRgb);
        using var g = Graphics.FromImage(bitmap);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
        g.TextRenderingHint = TextRenderingHint.AntiAlias;
        g.Clear(Color.Black);
        if (face.Paint != null)
        {
            var state = g.Save();
            g.ScaleTransform(size / 72f, size / 72f);
            face.Paint(g);
            g.Restore(state);
        }
        else if (!face.Empty) DrawDesign(g, face, face.Design!, size);
        if (alert)
        {
            using var pen = new Pen(Color.Red, size / 10f);
            g.DrawRectangle(pen, 0, 0, bitmap.Width, bitmap.Height);
        }
        return bitmap;
    }

    /// <summary>Draws a place that is wider than a key: the field of a dial or the info bar. A normal key stands in the middle of it.</summary>
    /// <param name="scale">Pixels for each unit of the field.</param>
    public Bitmap DrawField(Face face, bool alert, Size units, float scale)
    {
        var bitmap = new Bitmap((int)(units.Width * scale), (int)(units.Height * scale), PixelFormat.Format24bppRgb);
        using var g = Graphics.FromImage(bitmap);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
        g.TextRenderingHint = TextRenderingHint.AntiAlias;
        g.Clear(face.Empty ? Color.Black : FieldColor);
        if (face.Empty) return bitmap;
        if (face.Wide != null && face.Paint != null)
        {
            var state = g.Save();
            g.ScaleTransform(scale, scale);
            face.Paint(g);
            g.Restore(state);
        }
        else
        {
            using var key = Draw(face with { Span = (1, 1) }, false, bitmap.Height);
            g.DrawImageUnscaled(key, (bitmap.Width - key.Width) / 2, 0);
        }
        if (alert)
        {
            using var pen = new Pen(Color.Red, 8 * scale);
            g.DrawRectangle(pen, 0, 0, bitmap.Width, bitmap.Height);
        }
        return bitmap;
    }
    static readonly Color FieldColor = ColorTranslator.FromHtml("#15173A");

    /// <summary>The part of an image over the whole touch strip that lies above a dial.</summary>
    public Bitmap DrawStrip(string image, int dial, int dials, float scale)
    {
        var size = DeckModel.FieldOf(DeckModel.FirstDial);
        var bitmap = new Bitmap((int)(size.Width * scale), (int)(size.Height * scale), PixelFormat.Format24bppRgb);
        using var g = Graphics.FromImage(bitmap);
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
        g.Clear(Color.Black);
        if (LoadImage(image) is not { } source) return bitmap;
        g.TranslateTransform(-dial * bitmap.Width, 0);
        DrawInto(g, source, bitmap.Width * dials, bitmap.Height, cover: true);
        return bitmap;
    }

    /// <summary>Draws the values of a key in a design on a square from 0 to size.</summary>
    public void DrawDesign(Graphics g, Face face, Design design, float size)
    {
        var state = g.Save();
        g.ScaleTransform(size / Unit, size / Unit);
        FillBox(g, 0, 0, Unit, Unit, 0, Tone(design.Bg, face.Color, design.Bg));
        foreach (var part in design.Parts) DrawPart(g, part, face, Tone(part.Color, face.Color, design.Bg));
        g.Restore(state);
    }

    /// <summary>Background of a key as a hex value, for the sides of the keys in the editor.</summary>
    public static string BackgroundOf(Face face) =>
        face.Empty || face.Paint != null ? "#1B1824" : ColorTranslator.ToHtml(Tone(face.Design!.Bg, face.Color, face.Design.Bg));

    public static Color Tone(string name, string key, string background) => name switch
    {
        "key" => ColorTranslator.FromHtml(key),
        "key-soft" => Soft(key),
        "key-dark" => Mix(key, 0.26),
        "key-mid" => Mix(key, 0.56),
        "auto" => background != "auto" && Luminance(Tone(background, key, "auto")) > 140 ? Color.FromArgb(0x1C, 0x1A, 0x22) : Color.White,
        _ => ColorTranslator.FromHtml(name),
    };

    /// <summary>Upper ends of the hues and their friendly colors, the palette of the editor.</summary>
    static readonly (float Hue, string Color)[] Palette =
        [(18, "#FF6B5E"), (40, "#FFA63D"), (68, "#FFD84D"), (185, "#4FD08A"), (246, "#2B62F0"), (285, "#6D3FE0"), (345, "#FF9CCD"), (360, "#FF6B5E")];

    /// <summary>The colors the user keeps in the app. A key in one of them shows exactly it, other colors are made friendly.</summary>
    public static HashSet<string> Chosen { get; set; } = new(StringComparer.OrdinalIgnoreCase);

    static Color Soft(string key)
    {
        var color = ColorTranslator.FromHtml(key);
        if (Chosen.Contains(key)) return color;
        if (color.GetSaturation() < 0.25f || color.GetBrightness() > 0.93f) return ColorTranslator.FromHtml(Luminance(color) > 140 ? "#F3EFE8" : "#48425E");
        return ColorTranslator.FromHtml(Array.Find(Palette, p => color.GetHue() <= p.Hue).Color);
    }

    static double Luminance(Color c) => c.R * 0.3 + c.G * 0.59 + c.B * 0.11;

    static Color Mix(string key, double share)
    {
        var (color, dark) = (ColorTranslator.FromHtml(key), Color.FromArgb(0x16, 0x13, 0x1F));
        int Channel(int a, int b) => (int)(a * share + b * (1 - share));
        return Color.FromArgb(Channel(color.R, dark.R), Channel(color.G, dark.G), Channel(color.B, dark.B));
    }

    void DrawPart(Graphics g, Part part, Face face, Color color)
    {
        switch (part.Type)
        {
            case "label": DrawText(g, part, face.Label, "", color); break;
            case "value": DrawText(g, part, face.Value, part.Unit == "none" ? "" : face.Unit, color); break;
            case "text": DrawText(g, part, part.Text ?? "", "", color); break;
            case "data": DrawText(g, part, face.Data.Find(d => d.Id == part.Data)?.Value ?? "", "", color); break;
            case "shape": FillBox(g, part.X, part.Y, part.W, part.H, part.Round, color); break;
            case "graph": if (face.History.Length > 1) DrawGraph(g, part, face.History, color); break;
            case "bar":
                if (face.Level is not { } level) { if (part.Way == "up") FillBox(g, part.X, part.Y, part.W, part.H, part.Round, color); }
                else if (part.Way == "up") FillBox(g, part.X, part.Y + part.H * (1 - (float)level), part.W, part.H * (float)level, part.Round, color);
                else FillBox(g, part.X, part.Y, part.W * (float)level, part.H, part.Round, color);
                break;
        }
    }

    static void FillBox(Graphics g, float x, float y, float width, float height, float round, Color color)
    {
        if (width < 0.5f || height < 0.5f) return;
        using var brush = new SolidBrush(color);
        float d = Math.Min(round * 2, Math.Min(width, height));
        if (d < 1) { g.FillRectangle(brush, x, y, width, height); return; }
        using var path = new GraphicsPath();
        path.AddArc(x, y, d, d, 180, 90);
        path.AddArc(x + width - d, y, d, d, 270, 90);
        path.AddArc(x + width - d, y + height - d, d, d, 0, 90);
        path.AddArc(x, y + height - d, d, d, 90, 90);
        path.CloseFigure();
        g.FillPath(brush, path);
    }

    public static void DrawGraph(Graphics g, Part part, double[] levels, Color color)
    {
        // Some room at the bottom and at the top keeps the line visible at zero and at full scale.
        float Y(double level) => part.Y + part.H * (float)(0.95 - 0.91 * level);
        float step = part.W / (Face.HistoryLength - 1), right = part.X + part.W, bottom = part.Y + part.H, start = right - step * (levels.Length - 1);
        using var line = new GraphicsPath();
        for (int i = 1; i < levels.Length; i++)
        {
            float x0 = start + (i - 1) * step, x1 = start + i * step, middle = (x0 + x1) / 2;
            line.AddBezier(x0, Y(levels[i - 1]), middle, Y(levels[i - 1]), middle, Y(levels[i]), x1, Y(levels[i]));
        }
        using var area = (GraphicsPath)line.Clone();
        area.AddLine(right, bottom, start, bottom);
        area.CloseFigure();
        var strong = Color.FromArgb((int)(part.Fill * 2.55f), color);
        using Brush fill = part.Fade
            ? new LinearGradientBrush(new PointF(0, levels.Min(Y) - 1), new PointF(0, bottom + 1), strong, Color.FromArgb(0, color))
            : new SolidBrush(strong);
        g.FillPath(fill, area);
        if (part.Line <= 0) return;
        using var pen = new Pen(color, part.Line);
        g.DrawPath(pen, line);
    }

    /// <summary>Draws one line of text that shrinks to the width of its part. The degree sign is already raised in the fonts.</summary>
    void DrawText(Graphics g, Part part, string text, string unit, Color color, float scale = 1)
    {
        if (text == "" || part.Size <= 0) return;
        var family = part.Font switch { "narrow" => _fonts.Families[0], "tech" => _tech, "black" => _black, _ => _round };
        bool degree = unit == "°", high = part.Unit == "high";
        float size = part.Size, unitSize = degree ? size : high ? size * 0.5f : Math.Max(11 * scale, size * 0.35f);
        float gap = unit == "" || degree ? 0 : size * 0.05f;
        float textWidth = Width(g, family, text, size), unitWidth = unit == "" ? 0 : Width(g, family, unit, unitSize) + gap;
        float shrink = Math.Min(1, part.W / Math.Max(scale, textWidth + unitWidth));
        size *= shrink; unitSize *= shrink; gap *= shrink; textWidth *= shrink; unitWidth *= shrink;
        float baseline = part.Y + part.Size * 0.52f + size * 0.35f, free = part.W - textWidth - unitWidth;
        float x = part.X + (part.Align switch { "center" => free / 2, "right" => free, _ => 0 });
        using var path = new GraphicsPath { FillMode = FillMode.Winding };
        Add(path, family, text, size, x, baseline);
        if (unit != "") Add(path, family, unit, unitSize, x + textWidth + gap, high && !degree ? baseline - 0.4f * size : baseline);
        if (part.Outline > 0)
        {
            using var edge = (GraphicsPath)path.Clone();
            using var pen = new Pen(Color.Black, part.Outline) { LineJoin = LineJoin.Round };
            g.DrawPath(pen, edge);
        }
        using var brush = new SolidBrush(color);
        g.FillPath(brush, path);
    }

    /// <summary>One line of text for scripts: y is its middle, x its left end, middle or right end.</summary>
    public void DrawLine(Graphics g, string text, string unit, float x, float y, float size, Color color, string align, float width, string font, float edge) =>
        DrawText(g, new Part { X = align switch { "left" => x, "right" => x - width, _ => x - width / 2 }, Y = y - size * 0.52f, W = width, Size = size, Align = align, Font = font, Unit = font is "narrow" or "black" ? "high" : "small", Outline = edge }, text, unit, color, 72 / Unit);

    static float Width(Graphics g, FontFamily family, string text, float size)
    {
        using var font = new Font(family, size, FontStyle.Bold, GraphicsUnit.Pixel);
        return g.MeasureString(text, font, PointF.Empty, StringFormat.GenericTypographic).Width;
    }

    static void Add(GraphicsPath path, FontFamily family, string text, float size, float x, float baseline)
    {
        float ascent = size * family.GetCellAscent(FontStyle.Bold) / family.GetEmHeight(FontStyle.Bold);
        path.AddString(text, family, (int)FontStyle.Bold, size, new PointF(x, baseline - ascent), StringFormat.GenericTypographic);
    }

    /// <summary>A picture of a key in the direction and format a deck wants. Turns the bitmap itself.</summary>
    public static byte[] ForDeck(Bitmap bitmap, DeckModel model)
    {
        bitmap.RotateFlip(model.Turn);
        using var stream = new MemoryStream();
        if (model.Protocol != DeckProtocol.Current)
        {
            bitmap.Save(stream, ImageFormat.Bmp);
            return stream.ToArray();
        }
        using var options = new EncoderParameters(1);
        options.Param[0] = new EncoderParameter(Encoder.Quality, 95L);
        bitmap.Save(stream, Jpeg, options);
        return stream.ToArray();
    }

    public static string ToPngBase64(Bitmap bitmap)
    {
        using var stream = new MemoryStream();
        bitmap.Save(stream, ImageFormat.Png);
        return Convert.ToBase64String(stream.ToArray());
    }

    /// <summary>File names of all images a key can show. Own images win over built-in ones.</summary>
    public static IEnumerable<string> ImageNames() => Directory.EnumerateFiles(ConfigStore.ImageFolder, "*.png")
        .Concat(Directory.EnumerateFiles(Asset(""), "*.png").Where(f => !Path.GetFileName(f).StartsWith("discord_"))).Select(f => Path.GetFileName(f)).Distinct().Order();

    /// <summary>Copies a picture into the image folder as PNG and returns its file name. Key images become square.</summary>
    public static string ImportImage(string file, bool square)
    {
        using var source = Image.FromFile(file);
        var (width, height) = square ? (288, 288) : (960, 544);
        using var target = new Bitmap(width, height);
        using var g = Graphics.FromImage(target);
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        DrawInto(g, source, width, height, cover: !square);
        string stem = Path.GetFileNameWithoutExtension(file), name = stem + ".png";
        var taken = ImageNames().ToHashSet(StringComparer.OrdinalIgnoreCase);
        for (int i = 2; taken.Contains(name); i++) name = $"{stem}-{i}.png";
        target.Save(Path.Combine(ConfigStore.ImageFolder, name), ImageFormat.Png);
        return name;
    }

    static void DrawInto(Graphics g, Image source, float width, float height, bool cover)
    {
        float x = width / source.Width, y = height / source.Height, scale = cover ? Math.Max(x, y) : Math.Min(x, y);
        g.DrawImage(source, (width - source.Width * scale) / 2, (height - source.Height * scale) / 2, source.Width * scale, source.Height * scale);
    }

    public Image? LoadImage(string name)
    {
        name = Path.GetFileName(name);
        if (_images.TryGetValue(name, out var image)) return image;
        var path = new[] { Path.Combine(ConfigStore.ImageFolder, name), Asset(name) }.FirstOrDefault(File.Exists);
        if (path == null) return null;
        // Loaded from memory so that the file is not locked.
        try { return _images[name] = Image.FromStream(new MemoryStream(File.ReadAllBytes(path))); }
        catch (Exception e) when (e is ArgumentException or IOException) { return null; }
    }

    /// <summary>Paints a scene over the whole deck. The clip and the pixels belong to the scene.</summary>
    public static Bitmap DrawScene(Scene scene, double step, SceneState pc, int keySize)
    {
        float scale = keySize / 72f;
        var bitmap = new Bitmap((int)(scene.Width * scale), (int)(scene.Height * scale), PixelFormat.Format24bppRgb);
        using var g = Graphics.FromImage(bitmap);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
        g.TextRenderingHint = TextRenderingHint.AntiAlias;
        g.ScaleTransform(scale, scale);
        scene.Draw(g, step, pc);
        return bitmap;
    }

    /// <summary>The whole touch strip or info bar of a scene, in the pixels of the deck times the scale.</summary>
    public static Bitmap DrawStrip(Scene scene, SceneState pc, int scale)
    {
        var bitmap = new Bitmap(scene.Model.Strip.Width * scale, scene.Model.Strip.Height * scale, PixelFormat.Format24bppRgb);
        using var g = Graphics.FromImage(bitmap);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
        g.TextRenderingHint = TextRenderingHint.AntiAlias;
        g.ScaleTransform(scale, scale);
        scene.DrawStrip(g, pc);
        return bitmap;
    }

    /// <summary>The part of it that belongs to a dial, or all of it for the info bar.</summary>
    public static Bitmap CutField(Bitmap strip, int number, int scale)
    {
        var field = DeckModel.FieldOf(number);
        return strip.Clone(new Rectangle(DeckModel.IsDial(number) ? (number - DeckModel.FirstDial) * field.Width * scale : 0, 0, field.Width * scale, field.Height * scale), strip.PixelFormat);
    }

    public static byte[] Pixels(Bitmap bitmap)
    {
        var data = bitmap.LockBits(new Rectangle(0, 0, bitmap.Width, bitmap.Height), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
        var bytes = new byte[data.Stride * data.Height];
        System.Runtime.InteropServices.Marshal.Copy(data.Scan0, bytes, 0, bytes.Length);
        bitmap.UnlockBits(data);
        return bytes;
    }

    /// <summary>Pixels over several keys. The gaps between the keys are left out, so nothing gets lost in them.</summary>
    static int Across(int keys, int size) => keys * size;

    /// <summary>One key of the picture of a block over several keys.</summary>
    public static Bitmap Cut(Bitmap whole, int x, int y, int size)
    {
        var part = new Bitmap(size, size, PixelFormat.Format24bppRgb);
        using var g = Graphics.FromImage(part);
        g.DrawImage(whole, new Rectangle(0, 0, size, size), new Rectangle(x * size, y * size, size, size), GraphicsUnit.Pixel);
        return part;
    }

    /// <summary>The deck as a person sees it: the keys on black, below them the fields of the dials or the info bar.</summary>
    public static Bitmap Sheet(Func<int, Bitmap> picture, DeckModel model, int size)
    {
        int gap = size / 4, columns = model.Columns, width = columns * size + (columns + 1) * gap, below = gap + model.Rows * (size + gap);
        int fields = model.HasBar ? 1 : model.Dials;
        float wide = model.HasBar ? 2 * size : fields > 0 ? (width - 2f * gap) / fields : 0, high = model.HasBar ? wide * 58 / 248 : wide / 2;
        var sheet = new Bitmap(width, below + (fields > 0 ? (int)high + gap : 0), PixelFormat.Format24bppRgb);
        using var g = Graphics.FromImage(sheet);
        g.Clear(Color.Black);
        foreach (int number in model.Pictures)
        {
            using var image = picture(number);
            int i = number - 1;
            if (number <= model.Keys) g.DrawImage(image, gap + i % columns * (size + gap), gap + i / columns * (size + gap), size, size);
            else g.DrawImage(image, model.HasBar ? (width - wide) / 2 : gap + (number - DeckModel.FirstDial) * wide, below, wide, high);
        }
        return sheet;
    }

    public static Bitmap CutKey(Bitmap deck, Scene scene, int index, int size)
    {
        float scale = deck.Width / (float)scene.Width;
        var area = scene.AreaOf(index);
        var key = new Bitmap(size, size, PixelFormat.Format24bppRgb);
        using var g = Graphics.FromImage(key);
        g.InterpolationMode = InterpolationMode.HighQualityBilinear;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
        g.DrawImage(deck, new RectangleF(0, 0, size, size), new RectangleF(area.X * scale, area.Y * scale, area.Width * scale, area.Height * scale), GraphicsUnit.Pixel);
        return key;
    }
}
