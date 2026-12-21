using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Runtime.InteropServices;
using Microsoft.Win32;

namespace DeckApp;

/// <summary>
/// The menu of the tray icon in the colors of the editor: light or dark, round corners, an icon before every item,
/// switches on the right for what is on or off, and the item under the mouse with a violet mark.
/// </summary>
static class TrayMenu
{
    sealed record Colors(Color Back, Color Hover, Color Text, Color Quiet, Color Line, Color Off);
    static readonly Colors Light = new(Color.White, ColorTranslator.FromHtml("#ece6f9"), ColorTranslator.FromHtml("#1c1a22"), ColorTranslator.FromHtml("#6b6480"), ColorTranslator.FromHtml("#ebe6f6"), ColorTranslator.FromHtml("#cfc8de"));
    static readonly Colors Dark = new(ColorTranslator.FromHtml("#1f1b2a"), ColorTranslator.FromHtml("#332c47"), ColorTranslator.FromHtml("#f3f0fa"), ColorTranslator.FromHtml("#a9a1bf"), ColorTranslator.FromHtml("#332d45"), ColorTranslator.FromHtml("#4a4360"));
    static readonly Color Violet = ColorTranslator.FromHtml("#7a4ff0");
    const int Width = 290, Height = 34;

    /// <summary>What an item shows besides its text.</summary>
    public enum Kind { Plain, Switch, Choice, More }
    /// <summary>The icon (a character of Segoe Fluent Icons), what is on the right, and for a switch or choice whether it is on.</summary>
    /// <summary>Stay: the menu stays open after a click, for settings. Flag: a language, drawn as its flag instead of the icon.</summary>
    public sealed record Look(string Icon, Kind Kind = Kind.Plain, Func<bool>? On = null, Func<string>? Value = null, bool Stay = false, string? Flag = null);
    /// <summary>Called after a click that keeps the menu open, so texts and checks can follow.</summary>
    public static Action? Changed { get; set; }

    public static bool IsDark(string theme) => theme == "dark" || theme == "system" && Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "AppsUseLightTheme", 1) is 0;

    public static ToolStripMenuItem Item(string icon, Action run, Kind kind = Kind.Plain, Func<bool>? on = null, bool stay = false, string? flag = null) =>
        new Entry { Tag = new Look(icon, kind, on, Stay: stay, Flag: flag) }.With(i => i.Click += (_, _) => run());
    public static ToolStripMenuItem Group(string icon, Func<string> value, params ToolStripItem[] choices)
    {
        var item = new Entry { Tag = new Look(icon, Kind.More, Value: value) };
        item.DropDownItems.AddRange(choices);
        return item;
    }
    /// <summary>Every item has the same size, whatever its text.</summary>
    sealed class Entry : ToolStripMenuItem { public override Size GetPreferredSize(Size constrainingSize) => new(Owner is ContextMenuStrip ? TrayMenu.Width : 212, TrayMenu.Height); }
    static T With<T>(this T item, Action<T> change) { change(item); return item; }

    /// <summary>Call before the menu opens, the theme may have changed.</summary>
    public static void Style(ToolStrip menu, bool dark)
    {
        var colors = dark ? Dark : Light;
        menu.Renderer = new Painter(colors);
        menu.BackColor = colors.Back;
        if (menu is ToolStripDropDownMenu drop) { drop.ShowImageMargin = false; drop.ShowCheckMargin = false; drop.MinimumSize = new Size(menu is ContextMenuStrip ? Width + 8 : 220, 0); }
        menu.Padding = new Padding(4, 6, 4, 6);
        menu.Font = new Font("Segoe UI Variable Text", 10f, FontStyle.Regular);
        foreach (ToolStripItem item in menu.Items)
        {
            item.ForeColor = colors.Text;
            item.Margin = Padding.Empty;
            item.Padding = Padding.Empty;
            item.Font = item == menu.Items[0] && menu is ContextMenuStrip ? new Font(menu.Font, FontStyle.Bold) : menu.Font;
            if (item is ToolStripSeparator) { item.AutoSize = false; item.Height = 11; }
            if (item is ToolStripMenuItem { HasDropDownItems: true } group) Style(group.DropDown, dark);
        }
        if (menu is ToolStripDropDown open && !Watched.Contains(open))
        {
            Watched.Add(open);
            open.ItemClicked += (_, e) => _stay = (e.ClickedItem?.Tag as Look)?.Stay == true;
            open.Closing += (_, e) =>
            {
                if (!_stay || e.CloseReason != ToolStripDropDownCloseReason.ItemClicked) return;
                e.Cancel = true;
                _stay = false;
                BeginRefresh(open);
            };
        }
        if (menu.IsHandleCreated) Round(menu.Handle);
        else menu.HandleCreated += (_, _) => Round(menu.Handle);
    }

    static readonly HashSet<ToolStripDropDown> Watched = [];
    static bool _stay;
    /// <summary>After the click has done its work: new texts, maybe new colors, then everything open is painted again.</summary>
    static void BeginRefresh(ToolStripDropDown open) => open.BeginInvoke(() =>
    {
        Changed?.Invoke();
        for (ToolStrip? strip = open; strip != null; strip = (strip as ToolStripDropDown)?.OwnerItem?.Owner) strip.Invalidate(true);
    });

    static void Round(nint handle)
    {
        int round = 2; // DWMWCP_ROUND, Windows 11
        DwmSetWindowAttribute(handle, 33, ref round, sizeof(int));
    }

    [DllImport("dwmapi")] static extern int DwmSetWindowAttribute(nint window, int attribute, ref int value, int size);

    static readonly Lazy<string> IconFont = new(() =>
    {
        using var fonts = new InstalledFontCollection();
        return fonts.Families.Any(f => f.Name == "Segoe Fluent Icons") ? "Segoe Fluent Icons" : "Segoe MDL2 Assets";
    });

    sealed class Painter(Colors colors) : ToolStripRenderer
    {
        readonly Font _icons = new(IconFont.Value, 11f), _small = new(IconFont.Value, 8f);

        protected override void OnRenderToolStripBackground(ToolStripRenderEventArgs e) => e.Graphics.Clear(colors.Back);
        protected override void OnRenderToolStripBorder(ToolStripRenderEventArgs e)
        {
            using var pen = new Pen(colors.Line);
            e.Graphics.DrawRectangle(pen, 0, 0, e.ToolStrip.Width - 1, e.ToolStrip.Height - 1);
        }

        protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e)
        {
            if (!e.Item.Selected || !e.Item.Enabled) return;
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            var box = new Rectangle(2, 1, e.Item.Width - 4, e.Item.Height - 2);
            using var path = Rounded(box, 7);
            using var fill = new SolidBrush(colors.Hover);
            e.Graphics.FillPath(fill, path);
            using var mark = new SolidBrush(Violet);
            using var line = Rounded(new Rectangle(box.X + 3, box.Y + (box.Height - 16) / 2, 3, 16), 1);
            e.Graphics.FillPath(mark, line);
        }

        // The arrow of a group is drawn with its text.
        protected override void OnRenderArrow(ToolStripArrowRenderEventArgs e) { }

        protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e)
        {
            var g = e.Graphics;
            g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;
            var item = e.Item;
            var look = item.Tag as Look;
            var text = item.Enabled ? colors.Text : colors.Quiet;
            int h = item.Height, left = 14;
            if (look?.Flag != null)
            {
                DrawFlag(g, look.Flag, new Rectangle(left + 1, (h - 13) / 2, 19, 13));
                left += 30;
            }
            else if (look != null)
            {
                var iconBox = new Rectangle(left, 0, 20, h);
                TextRenderer.DrawText(g, look.Icon, _icons, iconBox, look.Kind == Kind.Choice && look.On?.Invoke() == true ? Violet : colors.Quiet, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
                left += 30;
            }
            int right = item.Width - 14;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            switch (look?.Kind)
            {
                case Kind.Switch:
                {
                    bool on = look.On?.Invoke() == true;
                    var pill = new Rectangle(right - 30, (h - 16) / 2, 30, 16);
                    using var path = Rounded(pill, 8);
                    using var fill = new SolidBrush(on ? Violet : colors.Off);
                    g.FillPath(fill, path);
                    using var knob = new SolidBrush(Color.White);
                    g.FillEllipse(knob, on ? pill.Right - 14 : pill.X + 2, pill.Y + 2, 12, 12);
                    right = pill.X - 8;
                    break;
                }
                case Kind.Choice when look.On?.Invoke() == true:
                    TextRenderer.DrawText(g, "\uE73E", _icons, new Rectangle(right - 18, 0, 18, h), Violet, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
                    right -= 26;
                    break;
                case Kind.More:
                {
                    TextRenderer.DrawText(g, "\uE76C", _small, new Rectangle(right - 12, 0, 12, h), colors.Quiet, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
                    right -= 20;
                    if (look.Value?.Invoke() is { Length: > 0 } value)
                    {
                        var size = TextRenderer.MeasureText(g, value, item.Font, Size.Empty, TextFormatFlags.NoPadding);
                        TextRenderer.DrawText(g, value, item.Font, new Rectangle(right - size.Width, 0, size.Width, h), colors.Quiet, TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
                        right -= size.Width + 10;
                    }
                    break;
                }
            }
            TextRenderer.DrawText(g, item.Text, item.Font, new Rectangle(left, 0, right - left, h), text, TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPadding | TextFormatFlags.SingleLine);
        }

        static void DrawFlag(Graphics g, string id, Rectangle box)
        {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            using var shape = Rounded(box, 2);
            var before = g.Clip;
            g.SetClip(shape);
            void Fill(string color, float x, float y, float w, float h) { using var b = new SolidBrush(ColorTranslator.FromHtml(color)); g.FillRectangle(b, box.X + box.Width * x, box.Y + box.Height * y, box.Width * w, box.Height * h); }
            void Rows(params string[] colors) { for (int i = 0; i < colors.Length; i++) Fill(colors[i], 0, (float)i / colors.Length, 1, 1f / colors.Length + 0.05f); }
            void Columns(params string[] colors) { for (int i = 0; i < colors.Length; i++) Fill(colors[i], (float)i / colors.Length, 0, 1f / colors.Length + 0.05f, 1); }
            void Cross(string color, float size) { Fill(color, 0.36f - size / 2 * 0.68f, 0, size * 0.68f, 1); Fill(color, 0, 0.5f - size / 2, 1, size); }
            switch (id)
            {
                case "de": Rows("#000000", "#DD0000", "#FFCE00"); break;
                case "fr": Columns("#0055A4", "#FFFFFF", "#EF4135"); break;
                case "it": Columns("#009246", "#FFFFFF", "#CE2B37"); break;
                case "nl": Rows("#AE1C28", "#FFFFFF", "#21468B"); break;
                case "es": Fill("#AA151B", 0, 0, 1, 1); Fill("#F1BF00", 0, 0.25f, 1, 0.5f); break;
                case "da": Fill("#C8102E", 0, 0, 1, 1); Cross("#FFFFFF", 0.18f); break;
                case "no": Fill("#BA0C2F", 0, 0, 1, 1); Cross("#FFFFFF", 0.32f); Cross("#00205B", 0.15f); break;
                case "sv": Fill("#006AA7", 0, 0, 1, 1); Cross("#FECC02", 0.22f); break;
                case "fi": Fill("#FFFFFF", 0, 0, 1, 1); Cross("#002F6C", 0.28f); break;
                case "zh":
                    Fill("#EE1C25", 0, 0, 1, 1);
                    using (var yellow = new SolidBrush(ColorTranslator.FromHtml("#FFDE00")))
                    {
                        float x = box.X + box.Width * 0.24f, y = box.Y + box.Height * 0.36f, r = box.Height * 0.28f;
                        g.FillPolygon(yellow, Enumerable.Range(0, 10).Select(i => { double a = -Math.PI / 2 + i * Math.PI / 5, d = i % 2 == 0 ? r : r * 0.4; return new PointF(x + (float)(Math.Cos(a) * d), y + (float)(Math.Sin(a) * d)); }).ToArray());
                    }
                    break;
                default:
                    Fill("#FFFFFF", 0, 0, 1, 1);
                    for (int i = 0; i < 13; i += 2) Fill("#B22234", 0, i / 13f, 1, 1 / 13f);
                    Fill("#3C3B6E", 0, 0, 0.45f, 7 / 13f);
                    break;
            }
            g.Clip = before;
        }

        protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e)
        {
            using var pen = new Pen(colors.Line);
            int y = e.Item.Height / 2;
            e.Graphics.DrawLine(pen, 12, y, e.Item.Width - 12, y);
        }

        static GraphicsPath Rounded(Rectangle box, int radius)
        {
            var path = new GraphicsPath();
            int d = Math.Max(1, radius * 2);
            path.AddArc(box.X, box.Y, d, d, 180, 90);
            path.AddArc(box.Right - d, box.Y, d, d, 270, 90);
            path.AddArc(box.Right - d, box.Bottom - d, d, d, 0, 90);
            path.AddArc(box.X, box.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }
    }
}
