namespace DeckApp;

/// <summary>Loads and saves the config in the user's profile and reports edits made with a text editor.</summary>
sealed class ConfigStore : IDisposable
{
    public static readonly string Folder = Environment.GetEnvironmentVariable("DECKAPP_HOME")
        ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".deckapp");
    public static readonly string ImageFolder = Path.Combine(Folder, "images");
    public static readonly string FilePath = Path.Combine(Folder, "config.yaml");

    readonly FileSystemWatcher _watcher;
    readonly System.Threading.Timer _reload;
    readonly Lock _lock = new();
    string _text;

    public bool IsNew { get; }
    /// <summary>The pages were just made for the deck that was plugged in at the first start.</summary>
    public bool Fitted { get; }
    public Config Current { get; private set; }
    public event Action<Config>? ChangedOnDisk;
    /// <summary>After every change, also those of the app itself. Can come from any thread.</summary>
    public event Action? Changed;
    public event Action<string>? InvalidOnDisk;

    public ConfigStore()
    {
        Directory.CreateDirectory(ImageFolder);
        if (IsNew = !File.Exists(FilePath))
        {
            var start = Shipped(LanguageOfWindows);
            if (!Program.Testing && DeckDevice.Connected() is [var found, ..]) { start.FitTo(found.Model); Fitted = true; }
            else if (Program.Testing && DeckHub.Pretended is [var pretended, ..]) { start.FitTo(pretended.Model); Fitted = true; }
            File.WriteAllText(FilePath, start.ToYaml());
        }
        _text = File.ReadAllText(FilePath);
        Current = Config.Parse(_text);
        _reload = new System.Threading.Timer(_ => Reload());
        _watcher = new FileSystemWatcher(Folder, "config.yaml");
        // Editors write in several steps, so wait until the file is quiet.
        _watcher.Changed += (_, _) => _reload.Change(300, Timeout.Infinite);
        _watcher.Created += (_, _) => _reload.Change(300, Timeout.Infinite);
        _watcher.Renamed += (_, _) => _reload.Change(300, Timeout.Infinite);
        _watcher.EnableRaisingEvents = true;
    }

    /// <summary>The setup of the first start.</summary>
    public static Config Shipped(string language)
    {
        var start = Config.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "assets", "config.default.yaml")));
        start.Settings.Language = language;
        start.Localize();
        return start;
    }

    /// <summary>Keeps the current file as config.yaml.bak. Called when the editor opens, because it saves every change.</summary>
    public void Backup() => File.Copy(FilePath, FilePath + ".bak", overwrite: true);

    public void Save(Config config)
    {
        var text = config.ForFile().ToYaml();
        Config.Parse(text); // never replace the file with something that cannot be loaded again
        lock (_lock)
        {
            var temp = FilePath + ".tmp";
            File.WriteAllText(temp, text);
            File.Move(temp, FilePath, overwrite: true);
            _text = text;
            Current = config;
        }
        Changed?.Invoke();
    }

    void Reload()
    {
        try
        {
            Config config;
            lock (_lock)
            {
                var text = File.ReadAllText(FilePath);
                if (text == _text) return;
                _text = text;
                Current = config = Config.Parse(text);
            }
            Log.Write("Config reloaded");
            Changed?.Invoke();
            ChangedOnDisk?.Invoke(config);
        }
        catch (Exception e)
        {
            Log.Write($"Config not loaded: {e.Message}");
            InvalidOnDisk?.Invoke(e.Message);
        }
    }

    public void Dispose()
    {
        _watcher.Dispose();
        _reload.Dispose();
    }
}
