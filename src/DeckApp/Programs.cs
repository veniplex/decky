using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace DeckApp;

/// <summary>Brings a running program to the front or closes it.</summary>
static class Programs
{
    static void Each(string name, Func<Process, bool> act)
    {
        if (name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) name = name[..^4];
        var all = Process.GetProcessesByName(name);
        try { if (!all.Where(p => p.MainWindowHandle != 0).ToList().Any(act)) throw new InvalidOperationException(T("{0} hat gerade kein offenes Fenster.", name)); }
        finally { foreach (var process in all) process.Dispose(); }
    }
    public static void Focus(string name) => Each(name, p =>
    {
        var window = p.MainWindowHandle;
        if (IsIconic(window)) ShowWindow(window, 9);
        Hotkey.Send([(ushort)Keys.F24]); // Windows only lets a program that had the last input change the window in front
        return SetForegroundWindow(window);
    });
    /// <summary>Asks the program to close, so it can still save.</summary>
    public static void Close(string name) => Each(name, p => { p.CloseMainWindow(); return true; });

    [DllImport("user32")] static extern bool IsIconic(nint window);
    [DllImport("user32")] static extern bool ShowWindow(nint window, int how);
    [DllImport("user32")] static extern bool SetForegroundWindow(nint window);
}

static class Mouse
{
    public static readonly string[] Kinds = ["left", "right", "middle", "double", "up", "down"];
    public static void Do(string kind)
    {
        switch (kind)
        {
            case "right": Press(0x8, 0x10); break;
            case "middle": Press(0x20, 0x40); break;
            case "up": mouse_event(0x800, 0, 0, 360, 0); break;
            case "down": mouse_event(0x800, 0, 0, -360, 0); break;
            default: Press(0x2, 0x4); if (kind == "double") Press(0x2, 0x4); break;
        }
    }
    static void Press(uint down, uint up) { mouse_event(down, 0, 0, 0, 0); Thread.Sleep(30); mouse_event(up, 0, 0, 0, 0); Thread.Sleep(30); }
    [DllImport("user32")] static extern void mouse_event(uint flags, int x, int y, int data, nuint extra);
}

static class Power
{
    public static readonly string[] Kinds = ["lock", "sleep", "restart", "shutdown"];
    public static void Do(string kind)
    {
        if (kind == "lock") LockWorkStation();
        else if (kind == "sleep") Application.SetSuspendState(System.Windows.Forms.PowerState.Suspend, false, false);
        else Process.Start(new ProcessStartInfo("shutdown", kind == "restart" ? "/r /t 0" : "/s /t 0") { CreateNoWindow = true, UseShellExecute = false })?.Dispose();
    }
    [DllImport("user32")] static extern bool LockWorkStation();
}

/// <summary>Runs a script without a window.</summary>
static class Scripts
{
    public static readonly string[] Shells = ["powershell", "cmd", "python"];

    /// <summary>Waits for its end, but at most ten minutes. Throws what it wrote as an error when it fails.</summary>
    public static async Task Run(string code, string shell)
    {
        var file = Path.Combine(Path.GetTempPath(), $"deck-{Guid.NewGuid():N}{shell switch { "cmd" => ".cmd", "python" => ".py", _ => ".ps1" }}");
        code = code.Replace("\r\n", "\n").Replace("\n", "\r\n");
        await File.WriteAllTextAsync(file, shell == "cmd" ? "@echo off\r\nchcp 65001>nul\r\n" + code : code, new UTF8Encoding(shell == "powershell"));
        var start = new ProcessStartInfo(shell) { CreateNoWindow = true, UseShellExecute = false, RedirectStandardError = true, RedirectStandardOutput = true, StandardErrorEncoding = Encoding.UTF8, WorkingDirectory = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile) };
        foreach (var part in shell switch { "cmd" => ["/d", "/c", file], "python" => [file], _ => new[] { "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", file } }) start.ArgumentList.Add(part);
        var run = Task.Run(async () =>
        {
            try
            {
                using var process = Process.Start(start)!;
                process.OutputDataReceived += (_, _) => { };
                process.BeginOutputReadLine();
                // a program the script leaves open keeps the pipe, so this does not wait for the end of the text
                var errors = new StringBuilder();
                process.ErrorDataReceived += (_, e) => { lock (errors) if (e.Data != null && errors.Length < 2000) errors.AppendLine(e.Data); };
                process.BeginErrorReadLine();
                while (!process.HasExited) await Task.Delay(30);
                await Task.Delay(50);
                string text;
                lock (errors) text = errors.ToString().Trim();
                if (process.ExitCode != 0) throw new InvalidOperationException(T("Das Skript ist fehlgeschlagen: {0}", text == "" ? $"Code {process.ExitCode}" : text.Split('\n')[0].Trim()));
            }
            finally { try { File.Delete(file); } catch (IOException) { } }
        });
        if (await Task.WhenAny(run, Task.Delay(TimeSpan.FromMinutes(10))) == run) await run;
    }
}
