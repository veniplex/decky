using System.Diagnostics;

namespace DeckApp;

static class Program
{
    /// <summary>With DECKAPP_TEST set, the app runs next to the installed one: no deck, no tray icon, window outside of the screen.</summary>
    public static readonly bool Testing = Environment.GetEnvironmentVariable("DECKAPP_TEST") != null;

    [STAThread]
    static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        if (args is ["--preview", var file]) { Preview(file); return; }
        if (args is ["--backup", var backup]) // the uninstaller offers one
        {
            try { DeckApp.Backup.Export(Config.Parse(File.ReadAllText(ConfigStore.FilePath)), backup); }
            catch (Exception e) { Log.Write($"Backup: {e.Message}"); Environment.ExitCode = 1; }
            return;
        }
        if (args is ["--check"]) // after an update, the setup asks the new version whether it works
        {
            try { Draw().Dispose(); }
            catch (Exception e) { Console.Error.Write($"{e.GetType().Name}: {e.Message}"); Environment.ExitCode = 1; }
            return;
        }
        using var mutex = new Mutex(true, Testing ? "DeckAppTest" : "DeckApp", out bool first);
        using var openEditor = new EventWaitHandle(false, EventResetMode.AutoReset, Testing ? "DeckAppTestOpenEditor" : "DeckAppOpenEditor");
        using var quit = new EventWaitHandle(false, EventResetMode.AutoReset, Testing ? "DeckAppTestQuit" : "DeckAppQuit");
        if (!first && args is ["--quit"]) { quit.Set(); return; } // the setup closes the app before it changes its files
        if (!first) { openEditor.Set(); return; } // a second start opens the editor of the running app

        if (args is ["--quit"]) return; // it does not run
        PowerState.StayAwake();
        ConfigStore store;
        try { store = new ConfigStore(); }
        catch (Exception e)
        {
            Log.Write($"Config not loaded: {e.Message}");
            MessageBox.Show(T("Die Konfiguration {0} ist fehlerhaft:\n\n{1}", ConfigStore.FilePath, e.Message), "Decky", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return;
        }
        using var ownedStore = store;
        using var engine = new Engine(store.Current, withDeck: !Testing);
        using var hub = new DeckHub(engine, store.Current, withDeck: !Testing);
        using var ui = new Control();
        ui.CreateControl();
        _ = ui.Handle; // BeginInvoke needs it

        EditorWindow? editor = null;
        long failedAt = -1;
        using var mcp = new McpServer(engine, () => ui.InvokeAsync(() => editor?.Current ?? store.Current), proposal => ui.InvokeAsync(() =>
        {
            if (editor?.Take(proposal) is { } live) return live;
            store.Save(proposal.Apply(store.Current, Config.DefaultPage));
            hub.SetConfig(store.Current);
            return true;
        }));
        mcp.Run(store.Current.Settings.Mcp);
        if (!Testing) PowerState.Watch(hub.SetAsleep);
        if (!Testing) Microsoft.Win32.SystemEvents.SessionEnding += (_, _) => hub.SetOff();
        hub.Changed += () => ui.BeginInvoke(() => editor?.DecksChanged());
        hub.First += model => ui.BeginInvoke(() =>
        {
            if (store.Fitted) return;
            var config = Config.Parse((editor?.Current ?? store.Current).ToYaml());
            config.FitTo(model);
            store.Backup();
            store.Save(config);
            hub.SetConfig(store.Current);
            editor?.Reload();
        });
        hub.Start();
        void ShowEditor()
        {
            if (editor == null)
            {
                bool again = failedAt >= 0 && Environment.TickCount64 - failedAt < 60_000;
                editor = new EditorWindow(store, engine, hub, mcp, safe: again);
                editor.FormClosed += (_, _) => editor = null;
                editor.Failed += () => // once more by itself, then it says so instead of trying forever
                {
                    failedAt = Environment.TickCount64;
                    if (!again) ui.BeginInvoke(ShowEditor);
                    else MessageBox.Show(T("Das Fenster lässt sich gerade nicht öffnen. Dein Deck läuft weiter. Starte den PC neu, wenn es dabei bleibt."), "Decky", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                };
                editor.Show();
            }
            if (!editor.Visible) editor.Show();
            if (editor.WindowState == FormWindowState.Minimized) editor.WindowState = FormWindowState.Normal;
            editor.TopMost = true; // to the front even when another program has the focus
            editor.TopMost = false;
            editor.Activate();
        }

        NotifyIcon? tray = null;
        // The tray menu: the editor, a few quick settings, updates, the config file and quitting. Texts and checks are filled in each time it opens.
        void SetSetting(string name, object value)
        {
            var config = Config.Parse(store.Current.ToYaml());
            switch (name)
            {
                case "language": config.Settings.Language = (string)value; break;
                case "theme": config.Settings.Theme = (string)value; break;
                case "hideOnClose": config.Settings.HideOnClose = (bool)value; break;
            }
            store.Save(config);
            hub.SetConfig(store.Current);
            editor?.Setting(name, value); // so the editor shows it too and keeps what is not saved yet
        }
        // a dial or a key changed the brightness of a deck, which stays that way
        Engine.BrightnessChanged += (serial, percent) => ui.BeginInvoke(() =>
        {
            if (editor?.Shows(serial) == true && editor.Setting("brightness", percent)) return; // it saves that with everything else
            var whole = Config.Parse(store.Current.ToYaml());
            var view = whole.ForDeck(serial);
            view.Settings.Brightness = percent;
            store.Save(view.FromDeck(serial, whole));
            hub.SetConfig(store.Current);
            editor?.Brightened(serial, percent);
        });
        void Tell(int time, string title, string text, ToolTipIcon icon) { if (!Testing) NoticeIcon.Use(); tray!.ShowBalloonTip(time, title, text, icon); }
        async void CheckUpdates()
        {
            await AppUpdate.Check(now: true);
            editor?.SendApp();
            var found = new List<string>();
            if (AppUpdate.NewVersion is { } app) found.Add($"Decky {app}");
            if (HelperSetup.HasUpdate) found.Add(T("Sensor-Helfer"));
            string text = found.Count > 0 ? T("Update verfügbar für {0}. Klick hier, um es anzusehen.", string.Join(", ", found))
                : AppUpdate.HasSource && AppUpdate.Problem != null ? T("Gerade konnte ich nicht nach Updates suchen. Versuch es später noch mal.")
                : T("Alles ist aktuell.");
            Tell(6000, T("Updates"), text, found.Count > 0 ? ToolTipIcon.Info : ToolTipIcon.None);
        }
        async void TellUpdate()
        {
            try
            {
                if (await AppUpdate.Unheard() is not { } version) return;
                Log.Write($"Update {version} found");
                editor?.SendApp();
                Tell(10000, T("Update verfügbar"), AppUpdate.Forged ? T("Decky {0} hat die Prüfung nicht bestanden. Installier es nicht.", version) : T("Decky {0} ist da. Klick hier, um es anzusehen.", version), AppUpdate.Forged ? ToolTipIcon.Warning : ToolTipIcon.None);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Log.Write($"Update notice: {e.Message}"); }
        }
        async void Helper(string what)
        {
            if (what == "remove" && MessageBox.Show(T("Der Sensor-Helfer wird von deinem PC entfernt. Messwerte, die nur er liefert, zeigen dann --."), T("Sensor-Helfer deinstallieren?"), MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return;
            if (await HelperSetup.Run(what) is { } failed) Tell(6000, T("Sensor-Helfer"), failed, ToolTipIcon.Warning);
            editor?.SendHelper();
        }
        var s = () => store.Current.Settings;
        var theme = (string id) => TrayMenu.Item(id == "light" ? "\uE706" : id == "dark" ? "\uE708" : "\uE7F4", () => SetSetting("theme", id), TrayMenu.Kind.Choice, () => s().Theme == id, stay: true);
        var language = (string id) => TrayMenu.Item("", () => SetSetting("language", id), TrayMenu.Kind.Choice, () => s().Language == id, stay: true, flag: id);
        bool running() => engine.Sensors.Helper.Connected;
        var (helperInstall, helperStart, helperRestart, helperStop, helperRemove) = (TrayMenu.Item("\uE896", () => Helper("install")), TrayMenu.Item("\uE768", () => Helper("start")),
            TrayMenu.Item("\uE72C", () => Helper("restart")), TrayMenu.Item("\uE71A", () => Helper("stop")), TrayMenu.Item("\uE74D", () => Helper("remove")));
        var helperItem = TrayMenu.Group("\uE9D9", () => !HelperSetup.Installed ? T("Nicht installiert") : running() ? T("Läuft") : T("Gestoppt"), helperInstall, helperStart, helperRestart, helperStop, helperRemove);
        var (themeSystem, themeLight, themeDark) = (theme("system"), theme("light"), theme("dark"));
        var languages = Languages.Select(l => { var item = language(l.Id); item.Text = l.Name; return item; }).ToArray();
        var uninstall = TrayMenu.Item("\uE74D", AppUpdate.Uninstall);
        uninstall.Visible = File.Exists(AppUpdate.Uninstaller);
        var items = new (ToolStripItem Item, string Text)[]
        {
            (TrayMenu.Item("\uE8A7", ShowEditor), "App öffnen"),
            (new ToolStripSeparator(), ""),
            (TrayMenu.Group("\uE775", () => Languages.First(l => l.Id == s().Language).Name, languages), "Sprache"),
            (TrayMenu.Group("\uE790", () => s().Theme switch { "light" => T("Hell"), "dark" => T("Dunkel"), _ => T("System") }, themeSystem, themeLight, themeDark), "Aussehen"),
            (TrayMenu.Item("\uE7E8", () => Autostart.Enabled = !Autostart.Enabled, TrayMenu.Kind.Switch, () => Autostart.Enabled, stay: true), "Mit Windows starten"),
            (TrayMenu.Item("\uE7C4", () => SetSetting("hideOnClose", !s().HideOnClose), TrayMenu.Kind.Switch, () => s().HideOnClose, stay: true), "Beim Schließen weiterlaufen"),
            (helperItem, "Sensor-Helfer"),
            (new ToolStripSeparator(), ""),
            (TrayMenu.Item("\uE895", CheckUpdates), "Nach Updates suchen"),
            (new ToolStripSeparator(), ""),
            (uninstall, "Deinstallieren"),
            (TrayMenu.Item("\uE711", Application.Exit), "Beenden"),
        };
        using var menu = new ContextMenuStrip();
        foreach (var (item, _) in items) menu.Items.Add(item);
        void Prepare()
        {
            foreach (var (item, text) in items) if (text != "") item.Text = T(text);
            (themeSystem.Text, themeLight.Text, themeDark.Text) = (T("System"), T("Hell"), T("Dunkel"));
            (helperInstall.Text, helperStart.Text, helperRestart.Text, helperStop.Text, helperRemove.Text) = (T("Installieren"), T("Starten"), T("Neu starten"), T("Stoppen"), T("Deinstallieren"));
            bool installed = HelperSetup.Installed, on = installed && running();
            (helperInstall.Visible, helperStart.Visible, helperRestart.Visible, helperStop.Visible, helperRemove.Visible) = (!installed, installed && !on, on, on, installed);
            TrayMenu.Style(menu, TrayMenu.IsDark(s().Theme));
        }
        Prepare();
        TrayMenu.Changed = Prepare;
        menu.Opening += (_, _) => Prepare(); // the language and the theme can change
        _icon = s().Icon;
        tray = new NotifyIcon { Icon = AppIcon(SystemInformation.SmallIconSize), Text = "Decky", Visible = !Testing, ContextMenuStrip = menu };
        using var ownedTray = tray;
        var shownIcon = IconFile("ico");
        void UseIcon()
        {
            _icon = s().Icon;
            if (shownIcon == IconFile("ico")) return;
            shownIcon = IconFile("ico");
            tray.Icon = AppIcon(SystemInformation.SmallIconSize);
            if (editor != null) editor.SetIcon(AppIcon(new Size(32, 32)));
        }
        Microsoft.Win32.SystemEvents.UserPreferenceChanged += (_, _) => ui.BeginInvoke(UseIcon);
        store.Changed += () => ui.BeginInvoke(UseIcon);
        tray.BalloonTipClicked += (_, _) => ShowEditor();
        tray.DoubleClick += (_, _) => ShowEditor();

        store.ChangedOnDisk += config => ui.BeginInvoke(() =>
        {
            mcp.Run(config.Settings.Mcp);
            hub.SetConfig(config);
            editor?.OnChangedOnDisk();
        });
        Engine.Told += (title, text) => ui.BeginInvoke(() => Tell(6000, title, text, ToolTipIcon.None));
        store.InvalidOnDisk += error => ui.BeginInvoke(() => Tell(10000, T("Konfiguration fehlerhaft"), error, ToolTipIcon.Warning));
        var wait = ThreadPool.RegisterWaitForSingleObject(openEditor, (_, _) => ui.BeginInvoke(ShowEditor), null, Timeout.Infinite, false);

        var end = ThreadPool.RegisterWaitForSingleObject(quit, (_, _) => ui.BeginInvoke(Application.Exit), null, Timeout.Infinite, false);
        if (store.IsNew || args is not ["--background"]) ui.BeginInvoke(ShowEditor); // Windows starts it in the background
        using var updates = new System.Windows.Forms.Timer { Interval = 60_000 };
        updates.Tick += (_, _) => { updates.Interval = 3_600_000; TellUpdate(); };
        updates.Start();
        if (Testing && Environment.GetEnvironmentVariable("DECKAPP_MENU") is { } entry) ui.BeginInvoke(() => { menu.Show(300, 200); ((ToolStripMenuItem)items[int.Parse(entry)].Item).ShowDropDown(); }); // to look at the tray menu in a test
        Application.Run();
        wait.Unregister(null);
        end.Unregister(null);
        tray.Visible = false;
    }

    /// <summary>Renders the default page to a PNG without touching the device.</summary>
    static void Preview(string file)
    {
        using var picture = Draw(12000); // fills the graphs
        File.WriteAllBytes(file, picture.ToArray());
    }

    static MemoryStream Draw(int wait = 0)
    {
        var config = Config.Parse(File.ReadAllText(File.Exists(ConfigStore.FilePath) ? ConfigStore.FilePath : Path.Combine(AppContext.BaseDirectory, "assets", "config.default.yaml")));
        using var engine = new Engine(config, withDeck: false);
        Thread.Sleep(wait);
        return new(engine.Picture(config, Config.DefaultPage, null, null, 0).GetAwaiter().GetResult());
    }

    /// <summary>Whether the taskbar is light. Windows can have that different from the windows of the programs.</summary>
    public static bool LightTaskbar => Microsoft.Win32.Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "SystemUsesLightTheme", 0) is 1;
    static string _icon = "color";
    /// <summary>A file with the icon the user chose. Without a choice it fits the taskbar: white on a dark one, black on a light one.</summary>
    public static string IconFile(string ending) => Path.Combine(AppContext.BaseDirectory, "editor", $"icon-{(_icon != "system" ? _icon : LightTaskbar ? "black" : "white")}.{ending}");
    /// <summary>The Decky icon in the size Windows wants, for the tray and the windows.</summary>
    public static Icon AppIcon(Size size)
    {
        try { return new Icon(IconFile("ico"), size); }
        catch { return SystemIcons.Application; }
    }
}
