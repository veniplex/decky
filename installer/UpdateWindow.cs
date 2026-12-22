using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Linq;
using System.Threading.Tasks;
using System.Windows.Forms;
using static DeckSetup.Texts;

namespace DeckSetup
{
    /// <summary>The window when the app is there already: from which version to which, then the steps, and what went wrong if something did.</summary>
    sealed class UpdateWindow : Window
    {
        readonly Label _title = new(), _version = new(), _text = new(), _note = new();
        readonly Choice _helper = new();
        readonly StepList _steps = new() { Visible = false };
        readonly TextBox _report = new() { Visible = false };
        readonly Big _go = new(), _copy = new() { Visible = false }, _issue = new() { Visible = false };
        readonly Bar _bar = new() { Visible = false };
        readonly Updater _update;
        bool _busy, _done;

        public UpdateWindow(string from, Version? helper, Version? present) : base(Places.Name, 524)
        {
            _update = new(from, step => BeginInvoke(() => _steps.Now = Array.IndexOf(Updater.Steps, step)));
            Line(_title, T("updateTitle"), 156, 34, 18, Ink, FontStyle.Bold);
            Line(_version, from == Places.Version ? "Version " + from : string.Format(T("fromTo"), from, Places.Version), 192, 22, 9.5f, Quiet);
            Line(_text, T("kept"), 240, 44, 10, Ink);
            if (present == null) Add(_helper, "helper", 308, false);
            else if (helper > present)
            {
                Add(_helper, "helper", 300, true);
                (_helper.Hint, _helper.Height, _helper.Enabled) = (string.Format(T("helperUpdate"), present, helper), S(50), false);
            }
            Line(_note, T("admin"), 384, 36, 9, Quiet);
            (_steps.Bounds, _steps.Font) = (new Rectangle(S(70), S(236), S(320), S(160)), new Font("Segoe UI", 10));
            (_report.Bounds, _report.Font, _report.Multiline, _report.ReadOnly, _report.BorderStyle, _report.BackColor, _report.ForeColor) =
                (new Rectangle(S(30), S(292), S(380), S(134)), new Font("Consolas", 8.5f), true, true, BorderStyle.None, Soft, Ink);
            foreach (var (button, text, x, width, fill) in new[] { (_go, "update", 90, 260, Violet), (_copy, "copy", 30, 185, Off), (_issue, "issue", 225, 185, Violet) })
                (button.Text, button.Fill, button.Font, button.Bounds) = (T(text), fill, new Font("Segoe UI", button == _go ? 11 : 10, FontStyle.Bold), new Rectangle(S(x), S(448), S(width), S(44)));
            _bar.Bounds = new Rectangle(S(90), S(467), S(260), S(6));
            _go.Click += async (_, _) => { if (!_done) await Go(); else { User.StartApp()?.Dispose(); Close(); } };
            _copy.Click += (_, _) => { try { Clipboard.SetText(_report.Text); _copy.Text = T("copied"); } catch (System.Runtime.InteropServices.ExternalException) { } }; // another program holds the clipboard
            _issue.Click += (_, _) => Process.Start(new ProcessStartInfo($"{Places.Home}/issues/new?template=bug.yml&title={Uri.EscapeDataString("Update to " + Places.Version + " failed")}&version={Uri.EscapeDataString(Places.Version)}&log={Uri.EscapeDataString(_report.Text)}") { UseShellExecute = true })?.Dispose();
            Controls.AddRange([_title, _version, _text, _note, _steps, _report, _go, _copy, _issue, _bar]);
            AcceptButton = _go;
        }

        async Task Go()
        {
            Steps(true);
            var wishes = new Wishes { Autostart = User.Autostart, Helper = _helper.Checked, Desktop = System.IO.File.Exists(Places.Desktop) };
            Result result;
            try { result = await Task.Run(() => User.Do(false, wishes, _update)); }
            catch (Exception) { result = Result.Failed; }
            if (result == Result.Cancelled) { Steps(false); _note.Text = T("cancelled"); return; }
            if (result != Result.Done)
            {
                try { await Task.Run(_update.Restore); } catch (Exception e) when (e is System.IO.IOException or UnauthorizedAccessException) { }
                Failed(_update.Back, _update.Report());
                return;
            }
            Finished();
        }

        void Finished()
        {
            (_steps.Now, _busy, _done, Buddy.Mood, _bar.Visible) = (Updater.Steps.Length, false, true, Mood.Happy, false);
            Line(_note, T("updated"), 408, 24, 10, Ink, FontStyle.Bold);
            (_go.Text, _note.Visible, _go.Visible) = (T("open"), true, true);
            _go.Focus();
        }

        void Steps(bool on)
        {
            _steps.Items = [T("prepare"), T("saving"), T("replace"), T("check"), .. _helper.Checked || Places.HelperOn ? new[] { T("helperStep") } : []];
            foreach (Control control in Controls) if (control != Buddy && control != _title && control != _version && control != _report && control != _copy && control != _issue) control.Visible = on == (control == _steps || control == _bar);
            (_busy, _steps.Now, Buddy.Mood) = (on, 0, on ? Mood.Working : Mood.Idle);
        }

        void Failed(bool back, string report)
        {
            foreach (Control control in Controls) control.Visible = control == Buddy || control == _title || control == _text || control == _report || control == _copy || control == _issue;
            (_busy, Buddy.Mood, _title.Text, _report.Text) = (false, Mood.Sad, T("updateFailed"), report);
            (_text.Text, _text.Bounds) = (back ? string.Format(T("back"), Updater.Installed) : T("notBack"), new Rectangle(S(20), S(204), S(400), S(76)));
        }

        /// <summary>The window in one of its states, for a picture in a test.</summary>
        public UpdateWindow Show(string state)
        {
            _helper.Checked = true;
            if (state is "steps" or "done") { Steps(true); (_steps.Now, _busy) = (2, false); }
            if (state == "done") Finished();
            if (state == "failed") Failed(false, "Decky update 1.0.0 -> 1.1.0 failed");
            return this;
        }

        protected override void OnFormClosing(FormClosingEventArgs e) { e.Cancel = _busy && e.CloseReason == CloseReason.UserClosing; base.OnFormClosing(e); }

        /// <summary>What is done has a check mark, what happens now a circle that turns.</summary>
        sealed class StepList : Control
        {
            readonly Timer _timer = new() { Interval = 16 };
            int _now;
            public string[] Items = [];
            public int Now { get => _now; set { _now = value; AccessibleName = value < Items.Length && value >= 0 ? Items[value] : ""; Invalidate(); } }
            public StepList() { DoubleBuffered = true; _timer.Tick += (_, _) => Invalidate(); }
            protected override void OnVisibleChanged(EventArgs e) { base.OnVisibleChanged(e); _timer.Enabled = Visible; }
            protected override void OnPaint(PaintEventArgs e)
            {
                var g = e.Graphics;
                (g.SmoothingMode, g.TextRenderingHint) = (SmoothingMode.AntiAlias, TextRenderingHint.ClearTypeGridFit);
                float row = Height / 5f, size = row * 0.5f;
                using Pen quiet = new(Off, size / 8), now = new(Violet, size / 8);
                using var done = new SolidBrush(Violet);
                using var check = new Pen(Color.White, size / 8) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round };
                for (int i = 0; i < Items.Length; i++)
                {
                    var circle = new RectangleF(2, i * row + (row - size) / 2, size, size);
                    if (i < Now)
                    {
                        g.FillEllipse(done, circle);
                        g.DrawLines(check, new[] { (0.28f, 0.52f), (0.44f, 0.68f), (0.73f, 0.35f) }.Select(p => new PointF(circle.X + p.Item1 * size, circle.Y + p.Item2 * size)).ToArray());
                    }
                    else g.DrawEllipse(quiet, circle);
                    if (i == Now) g.DrawArc(now, circle, Environment.TickCount % 1000 * 0.36f, 100);
                    TextRenderer.DrawText(g, Items[i], Font, Rectangle.Round(new RectangleF(size * 1.8f, i * row, Width - size * 1.8f, row)), i > Now ? Quiet : Ink, TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix);
                }
            }
            protected override void Dispose(bool disposing) { if (disposing) _timer.Dispose(); base.Dispose(disposing); }
        }
    }
}
