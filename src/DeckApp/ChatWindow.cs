using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace DeckApp;

/// <summary>
/// The window of Decky. The page of the editor opens it with window.open and draws into it, so both always know the same, see editor\chat.js.
/// At first it is docked: right of the editor, as high as it, and moves with it. The user can move and size it freely, close to its old place it docks again. Inside of the app the same chat floats over the page, see editor\decky.js.
/// </summary>
sealed class ChatWindow : OwnFrame
{
    /// <param name="Free">Where the user put it, or nothing while it is docked.</param>
    sealed record Spot(int Width, int[]? Free = null);
    static readonly string FilePath = Path.Combine(ConfigStore.Folder, "chat.json");
    readonly EditorWindow _editor;
    readonly WebView2 _view = new() { Dock = DockStyle.Fill };
    int _width; // while it is docked
    Rectangle? _free, _held; // its own place, and where it was when the user took it
    public bool Docked => _free == null;

    public CoreWebView2 Web => _view.CoreWebView2;
    /// <summary>Width with the gap to the editor.</summary>
    public int Room => _width + Gap;
    int Gap => Scaled(6);
    int Fitting(int width) => Math.Clamp(width, Scaled(330), Scaled(800));

    public ChatWindow(EditorWindow editor)
    {
        _editor = editor;
        Text = "Decky";
        Icon = editor.Icon;
        Owner = editor; // always in front of it, and minimized with it
        AutoScaleMode = AutoScaleMode.Dpi;
        StartPosition = FormStartPosition.Manual;
        (ShowInTaskbar, MinimizeBox, MaximizeBox) = (false, false, false);
        Location = editor.Location; // the same screen, so the same scale
        Controls.Add(_view);
        MinimumSize = new Size(Scaled(330), Scaled(420));
        _width = Scaled(380);
        try
        {
            if (File.Exists(FilePath) && JsonSerializer.Deserialize<Spot>(File.ReadAllText(FilePath)) is { } spot)
            {
                _width = Fitting(spot.Width);
                if (spot.Free is [var x, var y, var width, var height]) _free = new(x, y, width, height);
            }
        }
        catch (Exception e) { Log.Write($"chat.json: {e.Message}"); }
    }

    protected override bool ShowWithoutActivation => true;

    public async Task Prepare(CoreWebView2Environment environment, Action<CoreWebView2> setUp)
    {
        await _view.EnsureCoreWebView2Async(environment);
        setUp(Web);
    }
    public void UseDark(bool dark) { UseDarkFrame(dark); BackColor = _view.DefaultBackgroundColor = _editor.BackColor; }

    public void Appear(bool focus)
    {
        if (_free is { } free && !Reachable(free)) _free = null; // that screen is gone
        if (_free is { } place) Seen = place; else { _editor.MakeRoom(Room); Follow(); }
        if (!Visible) Show();
        if (!focus || Program.Testing) return;
        Activate();
        _view.Focus();
    }
    public void Follow()
    {
        if (IsDisposed || !Docked || _editor.WindowState == FormWindowState.Minimized) return;
        Seen = Beside(_editor.Place, _width, Gap, _editor.Area);
    }
    /// <summary>Enough of its top is on a screen to take it there.</summary>
    static bool Reachable(Rectangle place) => EditorWindow.Areas.Any(a => { var top = Rectangle.Intersect(a, place with { Height = 30 }); return top.Width >= 100 && top.Height >= 20; });
    /// <summary>On the right. The editor makes room for it, while it is being moved out of the screen this lies over its edge.</summary>
    public static Rectangle Beside(Rectangle editor, int width, int gap, Rectangle area) =>
        new(Math.Max(editor.X, Math.Min(editor.Right + gap, area.Right - width)), editor.Y, width, editor.Height);

    protected override void WndProc(ref System.Windows.Forms.Message m)
    {
        base.WndProc(ref m);
        if (m.Msg == 0x231) _held = Seen; // WM_ENTERSIZEMOVE
        if (m.Msg != 0x232 || _held is not { } held) return; // WM_EXITSIZEMOVE
        _held = null;
        var now = Seen;
        if (now == held) return;
        var dock = Beside(_editor.Place, now.Width, Gap, _editor.Area);
        bool moved = now.Size == held.Size, near = Math.Abs(now.X - dock.X) < Scaled(28) && Math.Abs(now.Y - dock.Y) < Scaled(28);
        bool wider = now.Height == held.Height && now.Y == held.Y; // only its width was pulled, that does not undock it
        if (moved ? near : Docked && wider)
        {
            if (!moved) _width = Fitting(now.Width);
            Dock();
        }
        else Loosen(now);
    }

    /// <summary>The pin: fixes it to the right of the editor, or lets it go where it stands.</summary>
    public void Pin(bool on) { if (on) Dock(); else Loosen(Seen); }
    new void Dock()
    {
        _free = null;
        _editor.MakeRoom(Room);
        Follow();
        Keep();
    }
    void Loosen(Rectangle place)
    {
        bool was = Docked;
        _free = place;
        if (was) _editor.GiveRoom();
        Keep();
    }
    void Keep()
    {
        _editor.ChatMoved();
        try { File.WriteAllText(FilePath, JsonSerializer.Serialize(new Spot(_width, _free is { } f ? [f.X, f.Y, f.Width, f.Height] : null))); }
        catch (Exception e) { Log.Write($"chat.json: {e.Message}"); }
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (e.CloseReason is CloseReason.UserClosing or CloseReason.TaskManagerClosing or CloseReason.None) { e.Cancel = true; _editor.HideChat(); } // Alt+F4, or another program closes it
        base.OnFormClosing(e);
    }
}
