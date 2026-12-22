using System;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Linq;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Win32;

namespace DeckSetup
{
    /// <summary>
    /// The part of an update as the user. The part with administrator rights names every step through a pipe. Before it goes on after "save" and "check",
    /// it waits for an answer: whether the settings are safe, and whether the new version works. If it does not, both parts bring back what was there.
    /// </summary>
    sealed class Updater(string from, Action<string> tell)
    {
        public static readonly string[] Steps = ["prepare", "save", "install", "check", "helper"];
        static string Kept => Path.Combine(User.Settings, "before-update");

        public readonly string Pipe = $"Decky-{Guid.NewGuid():N}";
        string _step = Steps[0], _error = "";
        bool _saved;

        public static string Installed => FileVersionInfo.GetVersionInfo(Places.App).ProductVersion;
        /// <summary>The old version is there again.</summary>
        public bool Back => Places.Installed && Installed == from;

        /// <summary>The version of the helper in this setup and of the installed one, or null.</summary>
        public static (Version? Fresh, Version? Present) Helper()
        {
            static Version? In(string folder)
            {
                var file = Path.Combine(folder, "Decky.SensorHelper.exe");
                if (!File.Exists(file)) return null;
                var info = FileVersionInfo.GetVersionInfo(file);
                return new Version(info.FileMajorPart, info.FileMinorPart, info.FileBuildPart);
            }
            var temp = Path.Combine(Path.GetTempPath(), $"Decky-{Guid.NewGuid():N}");
            try { Work.Unpack(temp, "helper/"); return (In(temp), Places.HelperOn ? In(Places.Helper) : null); }
            finally { if (Directory.Exists(temp)) Directory.Delete(temp, true); }
        }

        public void Follow(Process work)
        {
            using var pipe = new NamedPipeServerStream(Pipe, PipeDirection.InOut, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous);
            if (Task.WaitAny(pipe.WaitForConnectionAsync(), Task.Run(() => work.WaitForExit())) != 0) return;
            try
            {
                var answers = new StreamReader(pipe);
                var to = new StreamWriter(pipe) { AutoFlush = true };
                while (answers.ReadLine() is { } line)
                {
                    if (line.StartsWith("error ")) { if (_error == "") _error = line.Substring(6); continue; }
                    tell(_step = line);
                    if (line == "save") to.WriteLine(Save() ? "yes" : "no");
                    if (line == "check") to.WriteLine(Works() ? "yes" : "no");
                }
            }
            catch (IOException) { } // it ended, its exit code says how
        }

        bool Save()
        {
            try
            {
                if (Directory.Exists(Kept)) Directory.Delete(Kept, true);
                Directory.CreateDirectory(Kept);
                if (Directory.Exists(User.Settings)) foreach (var file in Directory.GetFiles(User.Settings).Where(f => Path.GetExtension(f) != ".log")) File.Copy(file, Path.Combine(Kept, Path.GetFileName(file)));
                return _saved = true;
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return false; }
        }

        /// <summary>Starts the new version in the background, where it stays. It makes this event as soon as it runs.</summary>
        bool Works()
        {
            using var app = User.StartApp(true);
            for (int i = 0; i < 240; i++, Thread.Sleep(250))
                try
                {
                    if (EventWaitHandle.TryOpenExisting("DeckAppReady", out var ready)) { ready.Dispose(); return true; }
                    if (app?.HasExited == true) { _error = $"Decky ended with exit code {app.ExitCode}"; return false; }
                }
                catch (UnauthorizedAccessException) { return true; } // it is there
            _error = "No answer within 60 seconds";
            return false;
        }

        /// <summary>After a failure: the app that is there now, and the settings of before if it is the old one.</summary>
        public void Restore()
        {
            if (_saved && Back) foreach (var file in Directory.GetFiles(Kept)) Work.Retry(() => File.Copy(file, Path.Combine(User.Settings, Path.GetFileName(file)), true));
            if (Places.Installed) User.StartApp(true)?.Dispose();
        }

        /// <summary>For an issue, so it is in English and says nothing about the user.</summary>
        public string Report()
        {
            using var windows = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Windows NT\CurrentVersion");
            var error = _error.Replace(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "%USERPROFILE%");
            return string.Join(Environment.NewLine, $"Decky update {from} -> {Places.Version} failed", $"Step: {_step}", $"Error: {(error == "" ? "none given" : error)}",
                $"Windows: {windows?.GetValue("DisplayVersion")} ({windows?.GetValue("CurrentBuild")})", $"Rolled back: {(Back ? "yes" : "no")}");
        }
    }
}
