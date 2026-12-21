using System.ComponentModel;
using System.Diagnostics;
using System.Security.Principal;
using System.Text;

namespace DeckApp;

/// <summary>
/// The sensor helper comes with the app in its folder "helper". It needs administrator rights to read temperatures and fans,
/// so a task starts it at every logon, always from Program Files, where only administrators can change it. If the app is somewhere else, it is copied there.
/// Everything that changes it asks Windows for those rights once.
/// </summary>
static class HelperSetup
{
    const string Exe = "Decky.SensorHelper.exe";
    static string Target => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Decky", "helper");
    static string Shipped => Path.Combine(AppContext.BaseDirectory, "helper");
    static Version? Present => File.Exists(Path.Combine(Environment.SystemDirectory, "Tasks", "Decky Sensor Helper")) ? VersionIn(Target) : null;

    public static bool Installed => Present != null;
    /// <summary>The app brings a newer helper than the installed one.</summary>
    public static bool HasUpdate => Present is { } installed && VersionIn(Shipped) is { } shipped && shipped > installed;
    static Version? VersionIn(string folder)
    {
        var exe = Path.Combine(folder, Exe);
        if (!File.Exists(exe)) return null;
        var info = FileVersionInfo.GetVersionInfo(exe);
        return new Version(info.FileMajorPart, info.FileMinorPart, info.FileBuildPart);
    }

    /// <summary>PawnIO, the signed driver that the helper needs for the values of processor and mainboard. It has its own setup.</summary>
    static bool HasDriver
    {
        get
        {
            using var machine = Microsoft.Win32.RegistryKey.OpenBaseKey(Microsoft.Win32.RegistryHive.LocalMachine, Microsoft.Win32.RegistryView.Registry64);
            using var key = machine.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\PawnIO") ?? machine.OpenSubKey(@"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\PawnIO");
            return key != null;
        }
    }

    /// <summary>What the editor shows: the installed and the shipped version, whether it runs and whether an update is there.</summary>
    public static object State(Sensors sensors)
    {
        var (installed, shipped, helper) = (Present, VersionIn(Shipped), sensors.Helper);
        return new
        {
            installed = installed?.ToString(3), shipped = shipped?.ToString(3), running = helper.Connected, version = helper.Version ?? (helper.Connected ? "1.0.0" : null),
            update = installed != null && shipped != null && shipped > installed, canInstall = shipped != null, driver = HasDriver, sparing = helper.Listens,
            changes = ChangesSince(installed),
        };
    }

    /// <summary>What is new in the shipped versions after the installed one, newest first, in the language of the app.</summary>
    static List<object> ChangesSince(Version? installed)
    {
        var list = new List<object>();
        try
        {
            var file = Path.Combine(Shipped, "changes.json");
            if (!File.Exists(file)) return list;
            using var json = System.Text.Json.JsonDocument.Parse(File.ReadAllText(file));
            string language = Language;
            foreach (var entry in json.RootElement.EnumerateArray())
            {
                if (!Version.TryParse(entry.GetProperty("version").GetString(), out var version) || installed != null && version <= installed) continue;
                var items = entry.TryGetProperty(language, out var own) ? own : entry.GetProperty("en");
                list.Add(new { version = version.ToString(3), items = items.EnumerateArray().Select(i => i.GetString()).ToList() });
            }
            list.Reverse();
        }
        catch (Exception e) when (e is IOException or System.Text.Json.JsonException or KeyNotFoundException or InvalidOperationException) { Log.Write($"Helper changes: {e.Message}"); }
        return list;
    }

    /// <summary>Installs or updates, starts, stops, restarts or removes the helper.</summary>
    /// <returns>Null when it worked, else a text for the user.</returns>
    public static async Task<string?> Run(string what)
    {
        if (what is not ("install" or "start" or "stop" or "restart" or "remove")) return "?";
        if (VersionIn(Shipped) == null) return Texts.T("Der Helfer fehlt im Ordner der App. Bitte installiere die App neu.");
        if (Program.Testing) return null;
        // The shipped helper does the work itself, so Windows asks for "Decky Sensor Helper" and not for PowerShell.
        var start = new ProcessStartInfo(Path.Combine(Shipped, Exe)) { UseShellExecute = true, Verb = "runas" };
        foreach (var arg in new[] { "--setup", what, WindowsIdentity.GetCurrent().Name }) start.ArgumentList.Add(arg);
        try
        {
            using var process = Process.Start(start)!;
            await process.WaitForExitAsync();
            Log.Write($"Sensor helper {what}: exit {process.ExitCode}");
            return process.ExitCode == 0 ? null : Texts.T("Das hat nicht geklappt. Windows hat den Helfer nicht geändert.");
        }
        catch (Win32Exception e) when (e.NativeErrorCode == 1223)
        {
            return Texts.T("Abgebrochen. Ohne deine Erlaubnis kann Windows den Helfer nicht ändern.");
        }
    }
}
