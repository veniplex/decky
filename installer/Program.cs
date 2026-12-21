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
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            if (args.Length == 4 && args[0] == "/picture") System.Globalization.CultureInfo.CurrentUICulture = new System.Globalization.CultureInfo(args[3]);
            using var window = new SetupWindow(remove);
            if (args.Length == 4 && args[0] == "/picture") { window.Picture(args[1], (Mood)Enum.Parse(typeof(Mood), args[2], true)); return 0; } // to look at it in a test
            Application.Run(window);
            return 0;
        }
    }
}
