using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.IO.Pipes;
using System.Linq;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text.RegularExpressions;
using System.Threading;
using Microsoft.Win32;

namespace DeckSetup
{
    enum Result { Done = 0, Failed = 1, Download = 2, InUse = 3, Cancelled = 4 }

    sealed class Wishes { public bool Helper, Autostart, Desktop, Settings; }

    /// <summary>Names and places of the installed app.</summary>
    static class Places
    {
        public const string Name = "Decky", Exe = "Decky.exe", Uninstaller = "Uninstall.exe", Key = @"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\Decky", Home = "https://github.com/veniplex/decky";
        /// <summary>Where the app is, or will be.</summary>
        public static string Folder = Present() ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), Name);
        public static readonly string Helper = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), Name, "helper");
        public static bool HelperOn => File.Exists(Path.Combine(Environment.SystemDirectory, "Tasks", "Decky Sensor Helper"));
        public static string App => Path.Combine(Folder, Exe);
        public static string StartMenu => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonPrograms), Name + ".lnk");
        public static string Desktop => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonDesktopDirectory), Name + ".lnk");
        public static string Version => Assembly.GetExecutingAssembly().GetCustomAttribute<AssemblyInformationalVersionAttribute>().InformationalVersion;
        public static bool Installed => File.Exists(App);

        static string? Present()
        {
            using var key = Registry.LocalMachine.OpenSubKey(Key);
            return key?.GetValue("InstallLocation") is string folder && Free(folder) && File.Exists(Path.Combine(folder, Exe)) ? folder : null;
        }

        /// <summary>The folder for the app inside the one the user chose. It is always one of its own, because an update and the uninstaller replace all of it.</summary>
        public static string Inside(string chosen) => string.Equals(Path.GetFileName(chosen.TrimEnd('\\')), Name, StringComparison.OrdinalIgnoreCase) ? chosen.TrimEnd('\\') : Path.Combine(chosen, Name);

        /// <summary>Holds nothing but the app: it is new, empty, has the app in it or only the helper of an app that is somewhere else.</summary>
        public static bool Free(string folder) => Path.IsPathRooted(folder) && string.Equals(Path.GetFileName(folder), Name, StringComparison.OrdinalIgnoreCase)
            && (!Directory.Exists(folder) || Directory.EnumerateFileSystemEntries(folder).All(e => string.Equals(e, Helper, StringComparison.OrdinalIgnoreCase)) || File.Exists(Path.Combine(folder, Exe)) && File.Exists(Path.Combine(folder, Uninstaller)));
    }

    /// <summary>What the app needs from Microsoft. Nearly every PC has WebView2, .NET is often missing.</summary>
    static class Needs
    {
        public static bool DotNet => Directory.Exists(DotNetFolder) && Directory.GetDirectories(DotNetFolder, "10.*").Any(d => File.Exists(Path.Combine(d, "System.Windows.Forms.dll")));
        static string DotNetFolder => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "dotnet", "shared", "Microsoft.WindowsDesktop.App");

        public static bool WebView
        {
            get
            {
                const string id = @"Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
                return new[] { Registry.LocalMachine.OpenSubKey(@"SOFTWARE\WOW6432Node\" + id), Registry.CurrentUser.OpenSubKey(@"Software\" + id) }
                    .Any(key => { using (key) return key?.GetValue("pv") is string version && key.GetValue("location") is string folder && File.Exists(Path.Combine(folder, version, "msedgewebview2.exe")); });
            }
        }
    }

    /// <summary>The part as the user: asks for administrator rights for the rest, then sets what belongs to this user alone.</summary>
    static class User
    {
        const string Run = @"Software\Microsoft\Windows\CurrentVersion\Run";
        public static bool Autostart { get { using var key = Registry.CurrentUser.OpenSubKey(Run); return key?.GetValue(Places.Name) != null; } }
        public static string Settings => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".deckapp");

        /// <summary>The language of the app, or null before its first start. The app leaves German out of the file, because it is the default.</summary>
        public static string? Language
        {
            get
            {
                try
                {
                    var settings = Regex.Match(File.ReadAllText(Path.Combine(Settings, "config.yaml")), @"^settings:.*?(?=^\w|\z)", RegexOptions.Multiline | RegexOptions.Singleline);
                    var language = Regex.Match(settings.Value, @"^ +language: *(\w+)", RegexOptions.Multiline);
                    return language.Success ? language.Groups[1].Value : "de";
                }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
            }
        }

        public static Result Do(bool remove, Wishes wishes, Updater? update = null)
        {
            var work = remove ? "remove" : $"install {(wishes.Helper ? "helper" : "-")} {(wishes.Desktop ? "desktop" : "-")} \"{WindowsIdentity.GetCurrent().Name}\" \"{Places.Folder}\" {update?.Pipe ?? "-"}";
            var start = new ProcessStartInfo(Assembly.GetExecutingAssembly().Location, "/work " + work) { UseShellExecute = true, Verb = "runas" };
            int code;
            try { using var process = Process.Start(start); update?.Follow(process); process.WaitForExit(); code = process.ExitCode; }
            catch (System.ComponentModel.Win32Exception e) when (e.NativeErrorCode == 1223) { return Result.Cancelled; }
            if (code != 0) return Enum.IsDefined(typeof(Result), code) ? (Result)code : Result.Failed;

            using (var key = Registry.CurrentUser.CreateSubKey(Run))
            {
                if (!remove && wishes.Autostart) key.SetValue(Places.Name, $"\"{Places.App}\" --background");
                else key.DeleteValue(Places.Name, false);
            }
            if (!remove) return Result.Done;
            ForgetNotices();
            try
            {
                // Without the wish to delete them, the keys and settings stay, but not what the app only made for itself.
                if (Directory.Exists(Settings) && wishes.Settings) Work.Retry(() => Directory.Delete(Settings, true));
                else if (Directory.Exists(Settings))
                {
                    if (Directory.Exists(Path.Combine(Settings, "webview"))) Work.Retry(() => Directory.Delete(Path.Combine(Settings, "webview"), true));
                    if (Directory.Exists(Path.Combine(Settings, "before-update"))) Directory.Delete(Path.Combine(Settings, "before-update"), true);
                    foreach (var file in new[] { "deck.log", "update.txt" }) File.Delete(Path.Combine(Settings, file));
                }
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return Result.InUse; }
            return Result.Done;
        }

        /// <summary>What Windows keeps about the autostart, the icon in the taskbar and the notifications of the app.</summary>
        static void ForgetNotices()
        {
            using (var allowed = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run", true)) allowed?.DeleteValue(Places.Name, false);
            using var icons = Registry.CurrentUser.OpenSubKey(@"Control Panel\NotifyIconSettings", true);
            foreach (var id in icons?.GetSubKeyNames() ?? new string[0])
            {
                using (var icon = icons!.OpenSubKey(id)) if (!string.Equals(icon?.GetValue("ExecutablePath") as string, Places.App, StringComparison.OrdinalIgnoreCase)) continue;
                var name = "NotifyIconGeneratedAumid_" + id;
                icons.DeleteSubKeyTree(id, false);
                foreach (var key in new[] { @"Software\Classes\AppUserModelId\", @"Software\Microsoft\Windows\CurrentVersion\Notifications\Settings\" }) Registry.CurrentUser.DeleteSubKeyTree(key + name, false);
                try { File.Delete(Path.Combine(Path.GetTempPath(), name + ".png")); } catch (IOException) { }
            }
        }

        /// <summary>The app writes the backup itself, because only it knows what belongs to it.</summary>
        public static bool Backup(string file)
        {
            using var process = Process.Start(new ProcessStartInfo(Places.App, $"--backup \"{file}\"") { UseShellExecute = false });
            return process.WaitForExit(60_000) && process.ExitCode == 0;
        }

        /// <summary>Never with administrator rights: if the setup has them, the desktop of Windows starts the app, but that cannot do it in the background.</summary>
        public static Process? StartApp(bool background = false)
        {
            bool admin = new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator);
            if (!admin) return Process.Start(new ProcessStartInfo(Places.App, background ? "--background" : "") { UseShellExecute = true });
            Process.Start(new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe"), $"\"{Places.App}\"") { UseShellExecute = false })?.Dispose();
            return null;
        }
    }

    static class Work
    {
        static readonly string LogFile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "Temp", "Decky-Setup.log");
        static bool _stays; // something could not be deleted, so the log keeps why
        static void Log(string text) { try { File.AppendAllText(LogFile, $"{DateTime.Now:yyyy-MM-dd HH:mm:ss} {text}{Environment.NewLine}"); } catch (Exception) { } }

        static StreamReader? _answers;
        static StreamWriter? _window;
        static void Say(string text) { try { _window?.WriteLine(text); } catch (IOException) { } }
        /// <summary>Tells the window of an update the step and waits for its answer. Without a window everything is right.</summary>
        static bool Ask(string step) { Say(step); try { return _answers?.ReadLine() != "no"; } catch (IOException) { return true; } }

        sealed class DownloadFailed(string text, Exception? inner = null) : Exception(text, inner);

        public static Result Run(string[] args)
        {
            try
            {
                if (args.Length == 6 && args[0] == "install" && Places.Free(args[4]))
                {
                    if (args[5] != "-")
                    {
                        var pipe = new NamedPipeClientStream(".", args[5], PipeDirection.InOut);
                        pipe.Connect(10_000);
                        (_answers, _window) = (new StreamReader(pipe), new StreamWriter(pipe) { AutoFlush = true });
                    }
                    Places.Folder = args[4];
                    Install(args[1] == "helper", args[2] == "desktop", args[3]);
                }
                else if (args.Length == 1 && args[0] == "remove") Remove();
                else return Result.Failed;
                if (args[0] == "remove" && !_stays) File.Delete(LogFile); else Log(args[0] + " done");
                return Result.Done;
            }
            catch (DownloadFailed e) { Fail(e); return Result.Download; }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Fail(e); return Result.InUse; }
            catch (Exception e) { Fail(e); return Result.Failed; }
        }
        static void Fail(Exception e) { Log(e.ToString()); Say($"error {e.GetType().Name}: {e.Message.Replace("\r", "").Replace('\n', ' ')}"); }

        static void Install(bool helper, bool desktop, string user)
        {
            Say("prepare");
            if (!Needs.DotNet) InSafe(safe => Get("https://aka.ms/dotnet/10.0/windowsdesktop-runtime-win-x64.exe", Path.Combine(safe, "dotnet.exe"), "/install /quiet /norestart"));
            if (!Needs.WebView)
                try { InSafe(safe => Get("https://go.microsoft.com/fwlink/p/?LinkId=2124703", Path.Combine(safe, "webview.exe"), "/silent /install")); }
                catch (DownloadFailed e) { Log("WebView2: " + e.Message); } // only the editor needs it, and the app says so

            // The new version is prepared next to the old one first.
            string fresh = Places.Folder + ".new", old = Places.Folder + ".old";
            foreach (var folder in new[] { fresh, old }) if (Directory.Exists(folder)) Directory.Delete(folder, true);
            Directory.CreateDirectory(fresh);
            bool helperOn = Places.HelperOn;
            try
            {
                Unpack(fresh);
                QuitApp();
                if (!Ask("save")) throw new IOException("The settings could not be saved");
                Say("install");
                if (helperOn) Helper("stop");
                if (Directory.Exists(Places.Folder)) Retry(() => Directory.Move(Places.Folder, old));
                try { Retry(() => Directory.Move(fresh, Places.Folder)); }
                catch { if (Directory.Exists(old)) Directory.Move(old, Places.Folder); throw; }
                if (!Ask("check") && Directory.Exists(old))
                {
                    QuitApp();
                    Retry(() => Directory.Move(Places.Folder, fresh));
                    Retry(() => Directory.Move(old, Places.Folder));
                    throw new InvalidOperationException("The new version did not start");
                }
            }
            catch { if (helperOn) Helper("start"); throw; }
            finally { if (Directory.Exists(fresh)) try { Directory.Delete(fresh, true); } catch (IOException) { } }
            try { if (Directory.Exists(old)) Directory.Delete(old, true); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Log("old version stays: " + e.Message); }

            Link(Places.StartMenu);
            if (desktop) Link(Places.Desktop);
            using (var key = Registry.LocalMachine.CreateSubKey(Places.Key))
            {
                var uninstall = $"\"{Path.Combine(Places.Folder, Places.Uninstaller)}\" /uninstall";
                key.SetValue("DisplayName", Places.Name);
                key.SetValue("DisplayVersion", Places.Version);
                key.SetValue("Publisher", "veniplex");
                key.SetValue("DisplayIcon", Places.App);
                key.SetValue("InstallLocation", Places.Folder);
                key.SetValue("UninstallString", uninstall);
                key.SetValue("QuietUninstallString", uninstall + " /silent");
                key.SetValue("URLInfoAbout", Places.Home);
                key.SetValue("EstimatedSize", (int)(new DirectoryInfo(Places.Folder).GetFiles("*", SearchOption.AllDirectories).Sum(f => f.Length) / 1024), RegistryValueKind.DWord);
                key.SetValue("NoModify", 1, RegistryValueKind.DWord);
                key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            }
            if (!helper && !helperOn) return;
            Say("helper");
            Helper("install", user); // the app offers it again if this does not work
        }

        static void Helper(string what, string user = "-") => InSafe(safe => { Unpack(safe, "helper/"); Log($"helper {what}: {Call(Path.Combine(safe, "Decky.SensorHelper.exe"), $"--setup {what} \"{user}\"")}"); });

        /// <summary>Gives a new folder in Program Files. What starts with administrator rights starts from there, because other programs could swap it in the folder the user chose.</summary>
        static void InSafe(Action<string> act)
        {
            var safe = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), $"~{Guid.NewGuid():N}.tmp");
            Directory.CreateDirectory(safe);
            try { act(safe); }
            finally { try { Directory.Delete(safe, true); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Log("stays: " + e.Message); } }
        }

        static void Remove()
        {
            QuitApp();
            if (Directory.Exists(Places.Helper)) InSafe(safe =>
            {
                foreach (var file in Directory.GetFiles(Places.Helper)) File.Copy(file, Path.Combine(safe, Path.GetFileName(file)));
                Log("helper: " + Call(Path.Combine(safe, "Decky.SensorHelper.exe"), "--setup remove x"));
            });
            foreach (var link in new[] { Places.StartMenu, Places.Desktop }) if (File.Exists(link)) File.Delete(link);
            // A program that runs cannot be deleted, but moved. It is deleted as soon as its window is closed, or by Windows at the next start.
            var self = Assembly.GetExecutingAssembly().Location;
            if (self.StartsWith(Places.Folder + "\\", StringComparison.OrdinalIgnoreCase))
            {
                var away = Path.Combine(Path.GetDirectoryName(Places.Folder)!, $"~{Guid.NewGuid():N}.tmp");
                File.Move(self, away);
                MoveFileEx(away, null, 4); // DELAY_UNTIL_REBOOT
                var wait = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "cmd.exe"), "/d /c for /l %i in (1,1,900) do (del /f /q \"%DECKY_AWAY%\" 2>nul & if exist \"%DECKY_AWAY%\" (ping -n 3 127.0.0.1 >nul) else exit)") { UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = Environment.SystemDirectory };
                wait.EnvironmentVariables["DECKY_AWAY"] = away;
                Process.Start(wait)?.Dispose();
            }
            if (Directory.Exists(Places.Folder))
                try { Retry(() => Directory.Delete(Places.Folder, true)); }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException)
                {
                    // Something still holds a file. It goes out of the way, so that the app can be installed again at once, and Windows deletes it at the next start.
                    _stays = true;
                    Log("stays until the next start: " + e.Message);
                    var away = Path.Combine(Path.GetDirectoryName(Places.Folder)!, $"~{Guid.NewGuid():N}.tmp");
                    try { Directory.Move(Places.Folder, away); } catch (Exception x) when (x is IOException or UnauthorizedAccessException) { away = ""; }
                    if (away != "")
                        foreach (var path in Directory.GetFiles(away, "*", SearchOption.AllDirectories).Concat(Directory.GetDirectories(away, "*", SearchOption.AllDirectories).OrderByDescending(f => f.Length)).Concat(new[] { away })) MoveFileEx(path, null, 4);
                    else MoveFileEx(Places.Folder, null, 4); // only deletes it when it is empty
                }
            Registry.LocalMachine.DeleteSubKeyTree(Places.Key, false);
        }

        public static void Unpack(string folder, string part = "")
        {
            using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("app.zip") ?? throw new InvalidOperationException("The app is missing in this file");
            using var zip = new ZipArchive(stream);
            var root = Path.GetFullPath(folder) + "\\";
            foreach (var entry in zip.Entries)
            {
                var name = entry.FullName.Replace('\\', '/'); // .NET Framework packs with backslashes
                if (!name.StartsWith(part)) continue;
                var path = Path.GetFullPath(Path.Combine(root, name.Substring(part.Length)));
                if (!path.StartsWith(root, StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException(entry.FullName);
                if (entry.Name == "") continue;
                Directory.CreateDirectory(Path.GetDirectoryName(path)!);
                using var from = entry.Open();
                using var to = File.Create(path);
                from.CopyTo(to);
            }
        }

        /// <summary>Asks the app to end, so that it can still save. What does not end is stopped.</summary>
        static void QuitApp()
        {
            try { using var quit = EventWaitHandle.OpenExisting("DeckAppQuit"); quit.Set(); }
            catch (Exception e) when (e is WaitHandleCannotBeOpenedException or UnauthorizedAccessException) { } // it does not run, or belongs to another user
            for (int i = 0; i < 2; i++)
                foreach (var process in Process.GetProcessesByName("Decky"))
                    using (process)
                        try { if (!process.WaitForExit(i == 0 ? 8000 : 0)) { process.Kill(); process.WaitForExit(5000); } }
                        catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception) { Log("quit: " + e.Message); }
        }

        /// <summary>Loads a setup of Microsoft and runs it, but only with a valid signature of Microsoft.</summary>
        static void Get(string address, string file, string arguments)
        {
            try
            {
                ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12 | (SecurityProtocolType)12288; // and TLS 1.3
                using var web = new WebClient();
                web.DownloadFile(address, file);
            }
            catch (WebException e) { throw new DownloadFailed(address, e); }
            if (!Signature.IsMicrosoft(file)) throw new DownloadFailed("No signature of Microsoft: " + address);
            int code = Call(file, arguments);
            Log($"{address}: {code}");
            if (code is not (0 or 1638 or 3010)) throw new DownloadFailed($"{address} ended with {code}"); // 1638: there already, 3010: wants a restart
            Retry(() => File.Delete(file));
        }

        static int Call(string file, string arguments)
        {
            using var process = Process.Start(new ProcessStartInfo(file, arguments) { UseShellExecute = false, CreateNoWindow = true });
            process.WaitForExit();
            return process.ExitCode;
        }

        /// <summary>A virus scanner or Explorer can hold a file for a moment.</summary>
        public static void Retry(Action act)
        {
            for (int i = 0; ; i++)
                try { act(); return; }
                catch (Exception e) when (i < 20 && e is (IOException or UnauthorizedAccessException)) { Thread.Sleep(250); }
        }

        static void Link(string file)
        {
            dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
            var link = shell.CreateShortcut(file);
            link.TargetPath = Places.App;
            link.WorkingDirectory = Places.Folder;
            link.Description = Places.Name;
            link.Save();
        }

        [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool MoveFileEx(string from, string? to, int flags);
    }
}
