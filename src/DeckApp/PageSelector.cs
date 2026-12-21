using System.Diagnostics;
using System.Runtime.InteropServices;

namespace DeckApp;

/// <summary>Chooses the page from lock state, idle time, focused app and running apps.</summary>
sealed class PageSelector
{
    volatile bool _locked;
    long _lastDeckPress = Environment.TickCount64;
    HashSet<string> _running = [];
    long _runningRead = long.MinValue / 2;

    public bool Locked => _locked;

    public void NoteDeckPress() => Interlocked.Exchange(ref _lastDeckPress, Environment.TickCount64);

    /// <summary>True while the screensaver shows. The first press then only wakes the deck.</summary>
    public bool Resting { get; private set; }

    /// <param name="alive">The open page draws itself. It shows by itself that the PC is locked or idle, so it stays.</param>
    /// <returns>The id of the page, empty when the open one stays, and whether the deck is dark.</returns>
    public (string? Page, bool Dark) Select(Config config, bool alive, IReadOnlyCollection<string>? now = null)
    {
        string? Find(Func<Trigger, bool> match) => config.Pages.Find(p => !p.When.Off && match(p.When))?.Id;

        var settings = config.Settings;
        bool isLocked = ReadLocked();
        if (isLocked != _locked) Log.Write(isLocked ? "PC locked" : "PC unlocked");
        _locked = isLocked;
        bool rested = Resting;
        Resting = false;
        if (_locked && settings.Locked == "dark") return (Config.DefaultPage, true);
        if (_locked && settings.Locked == "page" && (!alive || rested) && Find(w => w.Locked) is { } locked) return (locked, false);
        var window = GetForegroundWindow();
        if ((!alive || rested) && Find(w => w.Idle != null) is { } saver && IdleMinutes() >= config.FindPage(saver)!.When.Idle && !IsFullscreen(window))
        {
            Resting = true;
            return (saver, false);
        }
        if (_locked && alive) return (null, false);
        if (now?.Count > 0 && Find(w => w.Situations.Any(now.Contains)) is { } fitting) return (fitting, false);
        if (config.Pages.Any(p => p.When.Focused.Count > 0) && FocusedApp(window) is { } app &&
            Find(w => w.Focused.Any(name => Trim(name).Equals(app, StringComparison.OrdinalIgnoreCase))) is { } focused) return (focused, false);
        if (config.Pages.Any(p => p.When.Running.Count > 0))
        {
            if (Environment.TickCount64 - _runningRead > 2000)
            {
                _running = RunningApps();
                _runningRead = Environment.TickCount64;
            }
            if (Find(w => w.Running.Any(name => _running.Contains(Trim(name)))) is { } found) return (found, false);
        }
        return (Config.DefaultPage, false);
    }

    /// <summary>Process names without ".exe".</summary>
    public static HashSet<string> RunningApps(bool onlyWithWindow = false)
    {
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var process in Process.GetProcesses())
            using (process)
            {
                try { if (!onlyWithWindow || process.MainWindowHandle != 0) names.Add(process.ProcessName); }
                catch (InvalidOperationException) { } // just closed
            }
        return names;
    }

    static readonly Dictionary<string, string> Icons = new(StringComparer.OrdinalIgnoreCase);
    /// <summary>The programs with a window, as name.exe with their icon as a PNG data URI (empty when Windows does not give it out).</summary>
    public static List<object> AppsWithIcons()
    {
        var found = new SortedDictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var process in Process.GetProcesses())
            using (process)
            {
                try
                {
                    if (process.MainWindowHandle == 0 || found.ContainsKey(process.ProcessName)) continue;
                    if (!Icons.TryGetValue(process.ProcessName, out var icon))
                    {
                        icon = "";
                        try
                        {
                            if (process.MainModule?.FileName is { } file && System.Drawing.Icon.ExtractAssociatedIcon(file) is { } big)
                                using (big)
                                using (var bitmap = new System.Drawing.Bitmap(big.ToBitmap(), 32, 32))
                                using (var stream = new MemoryStream())
                                {
                                    bitmap.Save(stream, System.Drawing.Imaging.ImageFormat.Png);
                                    icon = "data:image/png;base64," + Convert.ToBase64String(stream.ToArray());
                                }
                        }
                        catch (Exception) { } // elevated or protected programs
                        Icons[process.ProcessName] = icon;
                    }
                    found[process.ProcessName] = icon;
                }
                catch (InvalidOperationException) { } // just closed
            }
        return [.. found.Select(f => new { name = f.Key + ".exe", icon = f.Value })];
    }

    static string Trim(string name) => name.Trim() is var n && n.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) ? n[..^4] : n;

    /// <summary>Process name of a window, empty when it is gone.</summary>
    public static string AppOf(nint window) => FocusedApp(window) ?? "";

    static string? FocusedApp(nint window)
    {
        GetWindowThreadProcessId(window, out uint id);
        if (id == 0) return null;
        try { using var process = Process.GetProcessById((int)id); return process.ProcessName; }
        catch (Exception e) when (e is ArgumentException or InvalidOperationException) { return null; } // just closed
    }

    public static (string App, bool Fullscreen) Front()
    {
        var window = GetForegroundWindow();
        return ((FocusedApp(window) ?? "").ToLowerInvariant(), IsFullscreen(window));
    }

    public double IdleMinutes()
    {
        var info = new LastInput { Size = (uint)Marshal.SizeOf<LastInput>() };
        GetLastInputInfo(ref info);
        uint sinceInput = unchecked((uint)Environment.TickCount - info.Time);
        long sinceDeck = Environment.TickCount64 - Interlocked.Read(ref _lastDeckPress);
        return Math.Min(sinceInput, sinceDeck) / 60000.0;
    }

    static bool IsFullscreen(nint window)
    {
        if (window == 0 || window == GetShellWindow() || !GetWindowRect(window, out var rect)) return false;
        var name = new char[64];
        if (new string(name, 0, GetClassName(window, name, name.Length)) is "WorkerW" or "Progman") return false;
        var screen = Screen.FromHandle(window).Bounds;
        return rect.Left <= screen.Left && rect.Top <= screen.Top && rect.Right >= screen.Right && rect.Bottom >= screen.Bottom;
    }

    /// <summary>Asks Windows directly, because the SessionSwitch event did not arrive in this app.</summary>
    static bool ReadLocked()
    {
        const int sessionInfoEx = 25, currentSession = -1, flagsOffset = 16; // WTSINFOEXW: Level, padding, SessionId, SessionState, SessionFlags
        if (!WTSQuerySessionInformation(0, currentSession, sessionInfoEx, out nint info, out uint size)) return false;
        try { return size >= flagsOffset + 4 && Marshal.ReadInt32(info, flagsOffset) == 0; } // 0 locked, 1 unlocked, -1 unknown
        finally { WTSFreeMemory(info); }
    }

    [StructLayout(LayoutKind.Sequential)] struct LastInput { public uint Size, Time; }
    [StructLayout(LayoutKind.Sequential)] struct Rect { public int Left, Top, Right, Bottom; }
    [DllImport("wtsapi32", EntryPoint = "WTSQuerySessionInformationW")] static extern bool WTSQuerySessionInformation(nint server, int session, int infoClass, out nint info, out uint size);
    [DllImport("wtsapi32")] static extern void WTSFreeMemory(nint memory);
    [DllImport("user32")] static extern nint GetForegroundWindow();
    [DllImport("user32")] static extern nint GetShellWindow();
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(nint window, out uint processId);
    [DllImport("user32")] static extern bool GetLastInputInfo(ref LastInput info);
    [DllImport("user32")] static extern bool GetWindowRect(nint window, out Rect rect);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetClassName(nint window, [Out] char[] name, int length);
}
