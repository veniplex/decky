using System.Runtime.InteropServices;

namespace DeckApp;

/// <summary>A window without the title bar of Windows: it keeps the borders, shadow, snapping and round corners, the page draws the top.</summary>
class OwnFrame : Form
{
    const int WM_NCCALCSIZE = 0x83, HTTOP = 12, HTTOPLEFT = 13, HTTOPRIGHT = 14;
    [StructLayout(LayoutKind.Sequential)] protected struct Rect { public int Left, Top, Right, Bottom; }
    [DllImport("user32")] static extern int GetSystemMetricsForDpi(int index, uint dpi);
    [DllImport("user32")] static extern uint GetDpiForWindow(nint window);
    [DllImport("user32")] static extern bool IsZoomed(nint window);
    [DllImport("user32")] static extern bool SetWindowPos(nint window, nint after, int x, int y, int width, int height, uint flags);
    [DllImport("dwmapi")] static extern int DwmSetWindowAttribute(nint window, int attribute, ref int value, int size);

    /// <summary>Width of the border around the window. All but one pixel of it is invisible, and a maximized window has it outside of the screen.</summary>
    protected int Border => GetSystemMetricsForDpi(33, GetDpiForWindow(Handle)) + GetSystemMetricsForDpi(92, GetDpiForWindow(Handle)); // SM_CYFRAME + SM_CXPADDEDBORDER
    protected int Scaled(int pixels) => pixels * DeviceDpi / 96;

    /// <summary>What the user sees of the window. There is no border at its top.</summary>
    [System.ComponentModel.DesignerSerializationVisibility(System.ComponentModel.DesignerSerializationVisibility.Hidden)]
    public Rectangle Seen
    {
        get => Rectangle.FromLTRB(Left + Border - 1, Top, Right - Border + 1, Bottom - Border + 1);
        set => SetWindowPos(Handle, 0, value.X - Border + 1, value.Y, value.Width + 2 * Border - 2, value.Height + Border - 1, 0x14); // NOZORDER | NOACTIVATE
    }
    /// <summary>Moves a maximized window without ending that.</summary>
    protected void Stretch(Rectangle area) => SetWindowPos(Handle, 0, area.X - Border, area.Y - Border, area.Width + 2 * Border, area.Height + 2 * Border, 0x14);

    /// <summary>The page has a thin strip at its top edge: pulling it sizes the window like the top border would.</summary>
    public void PullEdge(string edge)
    {
        if (WindowState != FormWindowState.Normal) return;
        ReleaseCapture();
        SendMessage(Handle, 0xA1, edge == "left" ? HTTOPLEFT : edge == "right" ? HTTOPRIGHT : HTTOP, 0); // WM_NCLBUTTONDOWN
    }
    [DllImport("user32")] static extern bool ReleaseCapture();
    [DllImport("user32")] static extern nint SendMessage(nint window, int message, nint w, nint l);

    /// <summary>The frame fits the page, so nothing flashes while it loads.</summary>
    protected void UseDarkFrame(bool dark)
    {
        int on = dark ? 1 : 0;
        DwmSetWindowAttribute(Handle, 20, ref on, sizeof(int)); // DWMWA_USE_IMMERSIVE_DARK_MODE
    }

    protected override void WndProc(ref System.Windows.Forms.Message m)
    {
        if (m.Msg == WM_NCCALCSIZE && m.WParam != 0)
        {
            int top = Marshal.PtrToStructure<Rect>(m.LParam).Top;
            base.WndProc(ref m);
            var r = Marshal.PtrToStructure<Rect>(m.LParam);
            r.Top = top + (IsZoomed(Handle) ? Border : 0); // WindowState still has the old state here
            Marshal.StructureToPtr(r, m.LParam, false);
            m.Result = 0;
            return;
        }
        base.WndProc(ref m);
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        SetWindowPos(Handle, 0, 0, 0, 0, 0, 0x27); // SWP_FRAMECHANGED | NOMOVE | NOSIZE | NOZORDER: take the new frame now
    }
}
