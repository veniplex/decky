using System;
using System.Linq;
using System.Reflection;
using System.Windows.Forms;

namespace DeckSetup
{
    /// <summary>
    /// Setup and uninstaller of Decky.
    /// Usage: (nothing)      the window, to install or update
    ///        /uninstall     the window, to remove the app
    ///        /silent        without a window, with or without /uninstall; [/nohelper] [/noautostart] [/desktop]
    ///        /work …        the part with administrator rights, started by the others
    /// </summary>
    static class Program
    {
        [STAThread]
        static int Main(string[] args)
        {
            Environment.CurrentDirectory = Environment.SystemDirectory; // a program that works in the folder of the app would keep it from being replaced
            bool Has(string name) => args.Contains(name, StringComparer.OrdinalIgnoreCase);
            if (args.Length > 0 && args[0] == "/work") return (int)Work.Run(args.Skip(1).ToArray());
            // the uninstaller is the same program without the app inside
            bool remove = Has("/uninstall") || Assembly.GetExecutingAssembly().GetManifestResourceInfo("app.zip") == null;
            if (Has("/silent")) return (int)User.Do(remove, new Wishes { Helper = !Has("/nohelper"), Autostart = !Has("/noautostart"), Desktop = Has("/desktop") });
            if (User.Language is { } language)
                try { System.Globalization.CultureInfo.CurrentUICulture = new(language); } catch (System.Globalization.CultureNotFoundException) { }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            bool picture = args.Length is 4 or 5 && args[0] == "/picture";
            if (picture) System.Globalization.CultureInfo.CurrentUICulture = new System.Globalization.CultureInfo(args[3]);
            using Window window = picture && args.Length == 5 ? new UpdateWindow("1.0.0", new Version(1, 1, 0), args[4] == "helper" ? new Version(1, 0, 0) : null).Show(args[4])
                : !remove && Places.Installed && !picture && Updater.Helper() is var (helper, present) ? new UpdateWindow(Updater.Installed, helper, present) : new SetupWindow(remove);
            if (picture) { window.Picture(args[1], (Mood)Enum.Parse(typeof(Mood), args[2], true)); return 0; } // to look at it in a test
            Application.Run(window);
            return 0;
        }
    }
}
