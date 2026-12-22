using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using static DeckSetup.Texts;

namespace DeckSetup
{
    /// <summary>The one window of the setup, in the colors of the app: choices and a button, then the progress, then the end.</summary>
    sealed class SetupWindow : Window
    {
        readonly bool _remove;
        readonly Choice _autostart = new(), _helper = new(), _desktop = new(), _settings = new();
        readonly Label _text = new(), _version = new();
        readonly LinkLabel _license = new();
        readonly Place _folder = new();
        readonly Big _go = new();
        readonly Bar _bar = new() { Visible = false };
        bool _done, _busy;

        public SetupWindow(bool remove) : base(Places.Name + (remove ? "" : " Setup"), remove ? 452 : 566)
        {
            _remove = remove;
            var title = Line(new Label(), Places.Name, 156, 34, 18, Ink, FontStyle.Bold);
            Line(_version, "Version " + Places.Version, 190, 22, 9.5f, Quiet);
            Controls.AddRange([title, _version]);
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
                Add(_autostart, "autostart", 228, true);
                Add(_helper, "helper", 264, true);
                (_helper.Hint, _helper.Height) = (T("rights"), S(50));
                Add(_desktop, "desktop", 316, false);
                (_folder.Text, _folder.Path, _folder.Font, _folder.Bounds) = (T("folder"), Places.Folder, new Font("Segoe UI", 9), new Rectangle(S(50), S(360), S(340), S(54)));
                _folder.AccessibleName = $"{T("folder")}: {T("change")}";
                _folder.Click += (_, _) => Choose();
                Controls.Add(_folder);
            }
            int y = remove ? 362 : 432;
            (_go.Text, _go.Fill, _go.Font, _go.Bounds) = (T(remove ? "remove" : "install"), remove ? Danger : Violet, new Font("Segoe UI", 11, FontStyle.Bold), new Rectangle(S(90), S(y), S(260), S(44)));
            _go.Click += async (_, _) => { if (!_done) await Go(); else { if (!_remove) User.StartApp()?.Dispose(); Close(); } };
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
            Buddy.Mood = _remove ? Mood.Sad : Mood.Working;
            Busy(true, T(_remove ? "removing" : Needs.DotNet ? "working" : "loading"));
            Result result;
            try { result = await Task.Run(() => User.Do(_remove, wishes)); }
            catch (Exception) { result = Result.Failed; }
            _done = result == Result.Done;
            Buddy.Mood = _remove ? Mood.Sad : _done ? Mood.Happy : result == Result.Cancelled ? Mood.Idle : Mood.Sad;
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
            _folder.Fixed = busy;
            if (!busy) _go.Focus();
        }

        protected override void OnFormClosing(FormClosingEventArgs e) { e.Cancel = _busy && e.CloseReason == CloseReason.UserClosing; base.OnFormClosing(e); }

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
    }
}
