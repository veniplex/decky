using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Win32;
using static DeckSetup.Texts;

namespace DeckSetup
{
    /// <summary>What the windows of the setup share: the colors of the app, Decky at the top and the controls.</summary>
    abstract class Window : Form
    {
        static readonly bool Dark = Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "AppsUseLightTheme", 1) is 0;
        static Color Of(string dark, string light) => ColorTranslator.FromHtml(Dark ? dark : light);
        protected static readonly Color Back = Of("#121018", "#E9E4F5"), Ink = Of("#F3F0FA", "#1C1A22"), Quiet = Of("#B5ADCA", "#5C5670"), Violet = Of("#7A4FF0", "#6D3FE0"), Soft = Of("#2D283C", "#FFFFFF"), Off = Of("#544B70", "#CFC6E4"), Danger = ColorTranslator.FromHtml("#C42336");

        protected readonly Buddy Buddy = new();
        protected int S(int pixels) => pixels * DeviceDpi / 96;

        protected Window(string title, int height)
        {
            Text = title;
            Icon = Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location);
            (FormBorderStyle, MaximizeBox, StartPosition, AutoScaleMode, DoubleBuffered) = (FormBorderStyle.FixedSingle, false, FormStartPosition.CenterScreen, AutoScaleMode.None, true);
            (BackColor, ForeColor, ClientSize) = (Back, Ink, new Size(S(440), S(height)));
            (Buddy.Bounds, Buddy.BackColor) = (new Rectangle(S(155), S(20), S(130), S(130)), Back);
            Controls.Add(Buddy);
        }

        protected T Line<T>(T label, string text, int y, int height, float size, Color color, FontStyle style = FontStyle.Regular) where T : Label
        {
            (label.Text, label.Bounds, label.Font, label.ForeColor, label.TextAlign, label.UseMnemonic) = (text, new Rectangle(S(20), S(y), S(400), S(height)), new Font("Segoe UI", size, style), color, ContentAlignment.TopCenter, false);
            return label;
        }

        protected void Add(Choice choice, string text, int y, bool on)
        {
            (choice.Text, choice.Checked, choice.Font, choice.Bounds, choice.On, choice.Off) = (T(text), on, new Font("Segoe UI", 10), new Rectangle(S(50), S(y), S(380), S(32)), Violet, Off);
            Controls.Add(choice);
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            int dark = Dark ? 1 : 0, color = ColorTranslator.ToWin32(Back);
            DwmSetWindowAttribute(Handle, 20, ref dark, 4); // the title bar fits the window
            DwmSetWindowAttribute(Handle, 35, ref color, 4);
        }
        [DllImport("dwmapi")] static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);

        /// <summary>Draws the window into a file, for tests, with Decky in one of his moods.</summary>
        public void Picture(string file, Mood mood)
        {
            (StartPosition, Location, ShowInTaskbar, Buddy.Mood) = (FormStartPosition.Manual, new Point(-3000, -3000), false, mood);
            Show();
            for (int i = 0; i < 60; i++) { Application.DoEvents(); System.Threading.Thread.Sleep(20); }
            Check();
            using var image = new Bitmap(Width, Height);
            DrawToBitmap(image, new Rectangle(Point.Empty, Size));
            image.Save(file);
        }

        /// <summary>Nothing may cover something else, and every text has to fit.</summary>
        void Check()
        {
            var all = Controls.Cast<Control>().Where(c => c.Visible && c is not Bar).ToList();
            foreach (var a in all)
            {
                if (!ClientRectangle.Contains(a.Bounds)) throw new InvalidOperationException($"{a.GetType().Name} \"{a.Text}\" leaves the window");
                foreach (var b in all) if (a != b && a.Bounds.IntersectsWith(b.Bounds)) throw new InvalidOperationException($"\"{a.Text}\" and \"{b.Text}\" cover each other");
                var room = a is Choice choice ? choice.Room : a.Size;
                foreach (var text in new[] { a.Text, (a as Choice)?.Hint ?? "" })
                {
                    var need = TextRenderer.MeasureText(text, text == a.Text ? a.Font : Choice.Small, room, a is Label or TextBox ? TextFormatFlags.WordBreak : TextFormatFlags.Default);
                    if (text != "" && (need.Width > room.Width || need.Height > room.Height)) throw new InvalidOperationException($"\"{text}\" does not fit");
                }
            }
        }

        protected static GraphicsPath Round(RectangleF box, float d = 0)
        {
            var path = new GraphicsPath();
            if (d > 0)
            {
                path.AddArc(box.X, box.Y, d, d, 180, 90);
                path.AddArc(box.Right - d, box.Y, d, d, 270, 90);
                path.AddArc(box.Right - d, box.Bottom - d, d, d, 0, 90);
                path.AddArc(box.X, box.Bottom - d, d, d, 90, 90);
                path.CloseFigure();
                return path;
            }
            d = box.Height;
            path.AddArc(box.X, box.Y, d, d, 90, 180);
            path.AddArc(box.Right - d, box.Y, d, d, 270, 180);
            path.CloseFigure();
            return path;
        }

        /// <summary>A switch with its text, and a quiet line below it if there is something to say.</summary>
        protected sealed class Choice : CheckBox
        {
            public Color On, Off;
            public string Hint = "";
            public static readonly Font Small = new("Segoe UI", 9);
            public Choice() { SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer, true); Cursor = Cursors.Hand; }
            float Knob => Font.Height * 1.1f;
            int Indent => (int)(Knob * 2.5f);
            public Size Room => new(Width - Indent, Height);
            protected override void OnPaint(PaintEventArgs e)
            {
                var g = e.Graphics;
                g.Clear(Back);
                (g.SmoothingMode, g.TextRenderingHint) = (SmoothingMode.AntiAlias, TextRenderingHint.ClearTypeGridFit);
                float h = Knob, w = h * 1.8f;
                int line = Hint == "" ? Height : (int)(Height * 0.6f);
                float y = (line - h) / 2;
                using (var path = Round(new RectangleF(2, y, w, h))) using (var fill = new SolidBrush(Checked ? On : Off)) g.FillPath(fill, path);
                using (var knob = new SolidBrush(Color.White)) g.FillEllipse(knob, 2 + (Checked ? w - h : 0) + h * 0.15f, y + h * 0.15f, h * 0.7f, h * 0.7f);
                var text = new Rectangle(Indent, 0, Width - Indent, line);
                TextRenderer.DrawText(g, Text, Font, text, Enabled ? Ink : Quiet, TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix);
                if (Hint != "") TextRenderer.DrawText(g, Hint, Small, new Rectangle(Indent, line - Height / 12, Width - Indent, Height - line + Height / 12), Quiet, TextFormatFlags.Top | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix);
                if (Focused && ShowFocusCues) ControlPaint.DrawFocusRectangle(g, text, Ink, Back);
            }
        }

        protected sealed class Big : Button
        {
            Color _fill;
            bool _over;
            public Color Fill { get => _fill; set { _fill = value; Invalidate(); } }
            public Big() { SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer, true); Cursor = Cursors.Hand; }
            protected override void OnMouseEnter(EventArgs e) { _over = true; base.OnMouseEnter(e); Invalidate(); }
            protected override void OnMouseLeave(EventArgs e) { _over = false; base.OnMouseLeave(e); Invalidate(); }
            protected override void OnPaint(PaintEventArgs e)
            {
                var g = e.Graphics;
                g.Clear(Back);
                g.SmoothingMode = SmoothingMode.AntiAlias;
                using (var path = Round(new RectangleF(1, 1, Width - 3, Height - 3)))
                {
                    using (var fill = new SolidBrush(_over ? ControlPaint.Light(Fill, 0.2f) : Fill)) g.FillPath(fill, path);
                    if (Focused && ShowFocusCues) using (var pen = new Pen(Ink, 2)) g.DrawPath(pen, path);
                }
                TextRenderer.DrawText(g, Text, Font, ClientRectangle, Color.White, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPrefix);
            }
        }

        /// <summary>Runs from left to right while something happens.</summary>
        protected sealed class Bar : Control
        {
            readonly Timer _timer = new() { Interval = 16 };
            public Bar() { DoubleBuffered = true; _timer.Tick += (_, _) => Invalidate(); }
            protected override void OnVisibleChanged(EventArgs e) { base.OnVisibleChanged(e); _timer.Enabled = Visible; }
            protected override void OnPaint(PaintEventArgs e)
            {
                var g = e.Graphics;
                g.SmoothingMode = SmoothingMode.AntiAlias;
                using (var path = Round(new RectangleF(0, 0, Width - 1, Height - 1))) using (var fill = new SolidBrush(Soft)) { g.FillPath(fill, path); g.SetClip(path); }
                float at = Environment.TickCount % 1500 / 1500f, wide = Width * 0.35f;
                using (var path = Round(new RectangleF(-wide + at * (Width + wide), 0, wide, Height - 1))) using (var fill = new SolidBrush(Violet)) g.FillPath(fill, path);
            }
            protected override void Dispose(bool disposing) { if (disposing) _timer.Dispose(); base.Dispose(disposing); }
        }
    }
}
