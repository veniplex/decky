using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;

namespace DeckSetup
{
    enum Mood { Idle, Working, Happy, Sad }

    /// <summary>Decky himself, as in the app: greets, blinks, looks at the mouse, works while the setup does, and is happy or sad at the end.</summary>
    sealed class Buddy : Control
    {
        static readonly Color Body = ColorTranslator.FromHtml("#9B7BFF"), Shade = ColorTranslator.FromHtml("#6D3FE0"), Foot = ColorTranslator.FromHtml("#5A31C4"), Arm = ColorTranslator.FromHtml("#7C52EE"),
            Cheek = ColorTranslator.FromHtml("#FF8FB0"), Eye = ColorTranslator.FromHtml("#1F2A44"), Tongue = ColorTranslator.FromHtml("#FF6B7E"), Tear = ColorTranslator.FromHtml("#7CC8FF");
        readonly Timer _timer = new() { Interval = 25 };
        readonly System.Diagnostics.Stopwatch _clock = System.Diagnostics.Stopwatch.StartNew();
        Mood _mood;
        double _since;
        float _lookX, _lookY, _work, _joy, _sad; // the moods fade into each other

        public Buddy() { DoubleBuffered = true; SetStyle(ControlStyles.Selectable, false); _timer.Tick += (_, _) => Step(); }
        double Now => _clock.Elapsed.TotalSeconds;
        public Mood Mood { get => _mood; set { if (_mood == value) return; (_mood, _since) = (value, Now); } }
        protected override void OnVisibleChanged(EventArgs e) { base.OnVisibleChanged(e); _timer.Enabled = Visible; }
        protected override void OnClick(EventArgs e) { base.OnClick(e); if (_mood == Mood.Idle) _since = Now; }
        protected override void Dispose(bool disposing) { if (disposing) _timer.Dispose(); base.Dispose(disposing); }

        void Step()
        {
            var mouse = PointToClient(MousePosition);
            float Near(float now, float goal) => now + (goal - now) * 0.14f;
            float Reach(int at, int middle) => Math.Max(-1, Math.Min(1, (at - middle) / (Width * 1.2f)));
            (_lookX, _lookY) = (Near(_lookX, _mood == Mood.Working ? 0 : Reach(mouse.X, Width / 2)), Near(_lookY, _mood == Mood.Working ? 0.7f : Reach(mouse.Y, Height / 2)));
            (_work, _joy, _sad) = (Near(_work, _mood == Mood.Working ? 1 : 0), Near(_joy, _mood == Mood.Happy ? 1 : 0), Near(_sad, _mood == Mood.Sad ? 1 : 0));
            Invalidate();
        }

        /// <summary>Drawn in a field of 120 × 120.</summary>
        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.Clear(BackColor);
            (g.SmoothingMode, g.PixelOffsetMode) = (SmoothingMode.AntiAlias, PixelOffsetMode.HighQuality);
            g.ScaleTransform(Width / 120f, Height / 120f);
            double t = Now, mood = t - _since;
            float Sin(double speed, double shift = 0) => (float)Math.Sin(t * speed + shift);
            float greet = _mood == Mood.Idle ? (float)Math.Min(1, Math.Max(0, Math.Min(mood * 4, (2.6 - mood) * 4))) : 0;
            float jump = _joy * Math.Abs(Sin(5.5)) * 13, breath = Sin(2.2) * 0.9f, step = _work * Sin(13) * 3;

            using (var ground = new SolidBrush(Color.FromArgb(70, 0, 0, 0))) { float w = 30 - jump * 0.7f; g.FillEllipse(ground, 60 - w, 109, w * 2, 7); }
            g.TranslateTransform(0, -jump);
            Round(g, Foot, 41, 95 + Math.Min(0, step), 15, 17, 7);
            Round(g, Foot, 64, 95 + Math.Min(0, -step), 15, 17, 7);

            var state = g.Save();
            g.TranslateTransform(60, 100);
            g.RotateTransform(greet * Sin(4) * 3 + _work * Sin(6.5) * 2);
            g.ScaleTransform(1 + breath * 0.008f, 1 - breath * 0.012f);
            g.TranslateTransform(-60, -100 + _sad * 2);
            for (int side = -1; side <= 1; side += 2)
            {
                float shoulder = 60 + side * 29, hang = 1 - _joy;
                float x = shoulder + side * (5 + _joy * 3), y = 86 * hang + 38 * _joy + breath;
                if (side > 0) { x += greet * (4 + Sin(11) * 5); y += (40 - y) * greet; } // waves
                (x, y) = (x + (60 + side * 19 - x) * _work, y + (84 + Sin(17, side * 1.6) * 5 - y) * _work); // types
                if (_work < 0.5f) Hand(g, shoulder, x, y, side);
            }
            Round(g, Shade, 30, 42, 60, 58, 19);
            Round(g, Body, 30, 42, 60, 52.5f, 19);
            Round(g, Color.FromArgb(90, 255, 255, 255), 39, 46.5f, 17, 4, 2);

            float blink = _mood != Mood.Happy && t % 3.7 < 0.14 ? 0.1f : 1 - _sad * 0.22f;
            foreach (int side in new[] { -1, 1 })
            {
                float x = 60 + side * 12;
                Oval(g, Cheek, x + side * 8, 76, 5.2f, 3.4f);
                if (_joy > 0.6f) using (var pen = Line(Eye, 3)) { g.DrawArc(pen, x - 6.5f, 59, 13, 12, 200, 140); continue; }
                Oval(g, Color.White, x, 63, 8, 9.4f * blink);
                Oval(g, Eye, x + _lookX * 2.6f, 63 + _lookY * 2.4f, 5, 6.6f * blink);
                if (blink > 0.5f) Oval(g, Color.White, x + _lookX * 2.6f + 1.8f, 60 + _lookY * 2.4f, 2, 2);
                if (_sad > 0.3f) using (var pen = Line(Shade, 2.6f)) g.DrawLine(pen, x + side * 7, 53, x - side * 4, 49);
            }
            if (_joy > 0.6f || greet > 0.5f)
                using (var mouth = new GraphicsPath())
                {
                    mouth.AddArc(53, 68.5f, 14, 14, 0, 180);
                    mouth.CloseFigure();
                    using (var fill = new SolidBrush(Eye)) g.FillPath(fill, mouth);
                    var clip = g.Save();
                    g.SetClip(mouth, CombineMode.Intersect);
                    Oval(g, Tongue, 60, 82, 4.5f, 3.6f);
                    g.Restore(clip);
                }
            else
                using (var pen = Line(Eye, 2.6f))
                    if (_sad > 0.5f) g.DrawArc(pen, 54, 77, 12, 9, 200, 140); else g.DrawArc(pen, 54, 70, 12, 10, 20, 140);
            if (_sad > 0.9f) { float fall = (float)(mood % 2.4 / 2.4); Oval(g, Color.FromArgb((int)(255 * (1 - fall)), Tear), 79, 73 + fall * 24, 2.2f, 3); }
            if (_work >= 0.5f)
            {
                Round(g, Eye, 39, 88, 42, 12, 4);
                for (int i = 0; i < 6; i++) Round(g, Color.FromArgb(90 + (int)(80 * (1 + Sin(9, i * 2.1))), Tear), 42.5f + i * 6, 91, 4.5f, 3.5f, 1.5f);
                foreach (int side in new[] { -1, 1 }) Hand(g, 60 + side * 29, 60 + side * (15 + Sin(5, side) * 3), 87 + Sin(17, side * 1.6) * 3, side);
            }
            g.Restore(state);
        }

        static void Hand(Graphics g, float shoulder, float x, float y, int side)
        {
            using (var arm = Line(Arm, 7)) g.DrawBezier(arm, shoulder, 71, shoulder + side * 6, 71 + (y - 71) * 0.3f, x + side * 3, y - (y - 71) * 0.3f, x, y);
            Oval(g, Shade, x, y, 6.4f, 6.4f);
            Oval(g, Body, x, y - 1, 5.2f, 5.2f);
        }

        static Pen Line(Color color, float width) => new(color, width) { StartCap = LineCap.Round, EndCap = LineCap.Round };
        static void Oval(Graphics g, Color color, float x, float y, float rx, float ry) { using var fill = new SolidBrush(color); g.FillEllipse(fill, x - rx, y - ry, rx * 2, ry * 2); }
        static void Round(Graphics g, Color color, float x, float y, float w, float h, float r)
        {
            using var path = new GraphicsPath();
            float d = Math.Min(r * 2, Math.Min(w, h));
            path.AddArc(x, y, d, d, 180, 90);
            path.AddArc(x + w - d, y, d, d, 270, 90);
            path.AddArc(x + w - d, y + h - d, d, d, 0, 90);
            path.AddArc(x, y + h - d, d, d, 90, 90);
            path.CloseFigure();
            using var fill = new SolidBrush(color);
            g.FillPath(fill, path);
        }
    }
}
