using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;
using static DeckSetup.Texts;

namespace DeckSetup
{
    /// <summary>The one window of the setup, in the colors of the app: choices and a button, then the progress, then the end.</summary>
    sealed class SetupWindow : Form
    {
        static readonly bool Dark = Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "AppsUseLightTheme", 1) is 0;
        static Color Of(string dark, string light) => ColorTranslator.FromHtml(Dark ? dark : light);
        static readonly Color Back = Of("#121018", "#E9E4F5"), Ink = Of("#F3F0FA", "#1C1A22"), Quiet = Of("#B5ADCA", "#5C5670"), Violet = Of("#7A4FF0", "#6D3FE0"), Soft = Of("#2D283C", "#FFFFFF"), Off = Of("#544B70", "#CFC6E4"), Danger = ColorTranslator.FromHtml("#C42336");

        readonly bool _remove;
        readonly Choice _autostart = new(), _helper = new(), _desktop = new(), _settings = new();
        readonly Label _text = new(), _version = new();
        readonly LinkLabel _license = new();
        readonly Place _folder = new();
        readonly Buddy _buddy = new();
        readonly Big _go = new();
        readonly Bar _bar = new() { Visible = false };
        bool _done, _busy;
        int S(int pixels) => pixels * DeviceDpi / 96;

        public SetupWindow(bool remove)
        {
            _remove = remove;
            Text = Places.Name + (remove ? "" : " Setup");
            Icon = Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location);
            (FormBorderStyle, MaximizeBox, StartPosition, AutoScaleMode, DoubleBuffered) = (FormBorderStyle.FixedSingle, false, FormStartPosition.CenterScreen, AutoScaleMode.None, true);
            (BackColor, ForeColor, ClientSize) = (Back, Ink, new Size(S(440), S(remove ? 452 : 566)));

            (_buddy.Bounds, _buddy.BackColor) = (new Rectangle(S(155), S(20), S(130), S(130)), Back);
            var title = Line(new Label(), Places.Name, 156, 34, 18, Ink, FontStyle.Bold);
            Line(_version, "Version " + Places.Version, 190, 22, 9.5f, Quiet);
            Controls.AddRange([_buddy, title, _version]);
            if (remove)
            {
                (_folder.Text, _folder.Path, _folder.Font, _folder.Bounds) = (T("backup"), T("save"), new Font("Segoe UI", 9), new Rectangle(S(50), S(228), S(340), S(54)));
                (_folder.Saves, _folder.Fixed) = (true, !Places.Installed || !System.IO.Directory.Exists(User.Settings));
                _folder.Click += async (_, _) => await Save();
                Controls.Add(_folder);
                Add(_settings, "settings", 296, false);
                (_settings.Hint, _settings.Height) = (T("keep"), S(50));
            }
            else
            {
                Add(_autostart, "autostart", 228, !Places.Installed || User.Autostart);
                Add(_helper, "helper", 264, true);
                (_helper.Hint, _helper.Height) = (T("rights"), S(50));
                Add(_desktop, "desktop", 316, System.IO.File.Exists(Places.Desktop));
                (_folder.Text, _folder.Path, _folder.Font, _folder.Bounds) = (T("folder"), Places.Folder, new Font("Segoe UI", 9), new Rectangle(S(50), S(360), S(340), S(54)));
                (_folder.Fixed, _folder.AccessibleName) = (Places.Installed, $"{T("folder")}: {T("change")}"); // an update stays where the app is
                _folder.Click += (_, _) => Choose();
                Controls.Add(_folder);
            }
            int y = remove ? 362 : 432;
            (_go.Text, _go.Fill, _go.Font, _go.Bounds) = (T(remove ? "remove" : Places.Installed ? "update" : "install"), remove ? Danger : Violet, new Font("Segoe UI", 11, FontStyle.Bold), new Rectangle(S(90), S(y), S(260), S(44)));
            _go.Click += async (_, _) => { if (!_done) await Go(); else { if (!_remove) User.StartApp(); Close(); } };
            _bar.Bounds = new Rectangle(S(90), S(y + 19), S(260), S(6));
            Line(_text, "", y + 48, 40, 9.5f, Quiet);
            Controls.AddRange([_go, _bar, _text]);
            AcceptButton = _go;
            if (!remove)
            {
                Line(_license, T("license"), 528, 24, 9, Quiet);
                (_license.LinkColor, _license.ActiveLinkColor, _license.LinkBehavior) = (Quiet, Ink, LinkBehavior.HoverUnderline);
                _license.LinkClicked += (_, _) => Process.Start(new ProcessStartInfo(Places.Home + "/blob/main/LICENSE") { UseShellExecute = true })?.Dispose();
                Controls.Add(_license);
            }
        }

        T Line<T>(T label, string text, int y, int height, float size, Color color, FontStyle style = FontStyle.Regular) where T : Label
        {
            (label.Text, label.Bounds, label.Font, label.ForeColor, label.TextAlign, label.UseMnemonic) = (text, new Rectangle(S(20), S(y), S(400), S(height)), new Font("Segoe UI", size, style), color, ContentAlignment.TopCenter, false);
            return label;
        }

        void Add(Choice choice, string text, int y, bool on)
        {
            (choice.Text, choice.Checked, choice.Font, choice.Bounds, choice.On, choice.Off) = (T(text), on, new Font("Segoe UI", 10), new Rectangle(S(50), S(y), S(380), S(32)), Violet, Off);
            Controls.Add(choice);
        }

        async Task Save()
        {
            using var dialog = new SaveFileDialog { FileName = $"Decky {DateTime.Now:yyyy-MM-dd}.deckbackup", Filter = T("backup") + "|*.deckbackup", InitialDirectory = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments) };
            if (_folder.Fixed || dialog.ShowDialog(this) != DialogResult.OK) return;
            (_folder.Fixed, _go.Enabled) = (true, false);
            bool saved = await Task.Run(() => { try { return User.Backup(dialog.FileName); } catch (System.ComponentModel.Win32Exception) { return false; } });
            (_folder.Fixed, _go.Enabled, _text.Text) = (false, true, saved ? "" : T("unsaved"));
            if (saved) _folder.Path = "✓ " + dialog.FileName;
        }

        void Choose()
        {
            if (_folder.Fixed || FolderDialog.Ask(Handle) is not { } chosen) return;
            var folder = Places.Inside(chosen);
            bool free = Places.Free(folder);
            _text.Text = free ? "" : T("taken");
            if (!free) return;
            _folder.Path = Places.Folder = folder;
        }

        async Task Go()
        {
            var wishes = new Wishes { Autostart = _autostart.Checked, Helper = _helper.Checked, Desktop = _desktop.Checked, Settings = _settings.Checked };
            _buddy.Mood = _remove ? Mood.Sad : Mood.Working;
            Busy(true, T(_remove ? "removing" : Needs.DotNet ? "working" : "loading"));
            Result result;
            try { result = await Task.Run(() => User.Do(_remove, wishes)); }
            catch (Exception) { result = Result.Failed; }
            _done = result == Result.Done;
            _buddy.Mood = _remove ? Mood.Sad : _done ? Mood.Happy : result == Result.Cancelled ? Mood.Idle : Mood.Sad;
            Busy(false, _done ? T(_remove ? "gone" : "done") : T(result switch { Result.Cancelled => "cancelled", Result.Download => "download", _ => "failed" }));
            if (!_done) return;
            (_go.Text, _go.Fill) = (T(_remove ? "close" : "open"), Violet);
            foreach (var choice in new[] { _autostart, _helper, _desktop, _settings }) choice.Enabled = false;
            _folder.Fixed = true;
        }

        void Busy(bool busy, string text)
        {
            (_busy, _bar.Visible, _go.Visible, _text.Text) = (busy, busy, !busy, text);
            foreach (var choice in new[] { _autostart, _helper, _desktop, _settings }) choice.Enabled = !busy;
            _folder.Fixed = busy || !_remove && Places.Installed;
            if (!busy) _go.Focus();
        }

        protected override void OnFormClosing(FormClosingEventArgs e) { e.Cancel = _busy && e.CloseReason == CloseReason.UserClosing; base.OnFormClosing(e); }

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
            (StartPosition, Location, ShowInTaskbar, _buddy.Mood) = (FormStartPosition.Manual, new Point(-3000, -3000), false, mood);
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
            var all = Controls.Cast<Control>().Where(c => c != _bar).ToList();
            foreach (var a in all)
            {
                if (!ClientRectangle.Contains(a.Bounds)) throw new InvalidOperationException($"{a.GetType().Name} \"{a.Text}\" leaves the window");
                foreach (var b in all) if (a != b && a.Bounds.IntersectsWith(b.Bounds)) throw new InvalidOperationException($"\"{a.Text}\" and \"{b.Text}\" cover each other");
                var room = a is Choice choice ? choice.Room : a.Size;
                foreach (var text in new[] { a.Text, (a as Choice)?.Hint ?? "" })
                {
                    var need = TextRenderer.MeasureText(text, text == a.Text ? a.Font : Choice.Small);
                    if (text != "" && (need.Width > room.Width || need.Height > room.Height)) throw new InvalidOperationException($"\"{text}\" does not fit");
                }
            }
        }

        static GraphicsPath Round(RectangleF box, float d = 0)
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
        sealed class Choice : CheckBox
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

        /// <summary>The folder of the app, or the file of the backup: name, path and symbol in one field, a click anywhere changes it.</summary>
        sealed class Place : Button
        {
            string _path = "";
            bool _fixed, _over;
            public bool Saves;
            public string Path { get => _path; set { _path = value; Invalidate(); } }
            public bool Fixed { get => _fixed; set { (_fixed, TabStop, Cursor) = (value, !value, value ? Cursors.Default : Cursors.Hand); Invalidate(); } }
            public Place() => SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer, true);
            protected override void OnMouseEnter(EventArgs e) { _over = true; base.OnMouseEnter(e); Invalidate(); }
            protected override void OnMouseLeave(EventArgs e) { _over = false; base.OnMouseLeave(e); Invalidate(); }
            protected override void OnPaint(PaintEventArgs e)
            {
                var g = e.Graphics;
                g.Clear(Back);
                g.SmoothingMode = SmoothingMode.AntiAlias;
                float u = Height / 54f;
                using (var field = Round(new RectangleF(1, 1, Width - 3, Height - 3), 20 * u))
                {
                    using (var fill = new SolidBrush(Soft)) g.FillPath(fill, field);
                    if (_over && !Fixed || Focused && ShowFocusCues) using (var pen = new Pen(Violet, 2)) g.DrawPath(pen, field);
                }
                int left = (int)(14 * u), wide = Width - left - (int)((Fixed ? 14 : 52) * u);
                TextRenderer.DrawText(g, Text, Font, new Rectangle(left, (int)(7 * u), wide, Height / 2 - (int)(7 * u)), Quiet, TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding | TextFormatFlags.NoPrefix);
                TextRenderer.DrawText(g, Path, Font, new Rectangle(left, Height / 2, wide, Height / 2 - (int)(6 * u)), Ink, TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding | TextFormatFlags.NoPrefix | TextFormatFlags.PathEllipsis);
                if (Fixed) return;
                g.TranslateTransform(Width - 42 * u, 16 * u);
                g.ScaleTransform(u, u);
                using var line = new Pen(_over ? Ink : Quiet, 2) { LineJoin = LineJoin.Round, StartCap = LineCap.Round, EndCap = LineCap.Round };
                if (Saves)
                {
                    g.DrawLine(line, 13, 1, 13, 13);
                    g.DrawLines(line, new PointF[] { new(8, 8.5f), new(13, 13.5f), new(18, 8.5f) });
                    g.DrawLines(line, new PointF[] { new(3, 14), new(3, 20), new(23, 20), new(23, 14) });
                    return;
                }
                using var folder = new GraphicsPath();
                folder.AddLines(new PointF[] { new(2, 19), new(2, 3), new(9, 3), new(12, 6.5f), new(24, 6.5f), new(24, 19) });
                folder.CloseFigure();
                g.DrawPath(line, folder);
                g.DrawLine(line, 2, 10.5f, 24, 10.5f);
            }
        }

        sealed class Big : Button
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
        sealed class Bar : Control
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
