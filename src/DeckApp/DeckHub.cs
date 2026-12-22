namespace DeckApp;

/// <summary>
/// One engine for every deck that is plugged in. The main engine drives the main deck and is there from the start,
/// the others come when their deck is plugged in. Each one gets the config as its deck sees it.
/// </summary>
sealed class DeckHub : IDisposable
{
    readonly Engine _main;
    readonly bool _withDeck;
    readonly Dictionary<string, Engine> _others = [];
    readonly System.Threading.Timer _look;
    readonly Lock _gate = new();
    Config _config;

    /// <summary>The decks plugged in changed, also a new one.</summary>
    public event Action? Changed;
    /// <summary>The first deck ever was plugged in. Until then the pages were made for the usual deck.</summary>
    public event Action<DeckModel>? First;

    public DeckHub(Engine main, Config config, bool withDeck)
    {
        (_main, _config, _withDeck) = (main, config, withDeck);
        if (Program.Testing && Pretended.Count > 0) DeckRegistry.Seen(Pretended);
        if (DeckRegistry.Main is { } serial) main.UseDeck(serial);
        _look = new System.Threading.Timer(_ => Look(), null, Timeout.Infinite, Timeout.Infinite);
    }
    /// <summary>Starts to look for decks, once everybody listens to the events.</summary>
    public void Start() { if (_withDeck || Program.Testing) _look.Change(0, 3000); }

    /// <summary>Tests can pretend to have decks: DECKAPP_DECKS=00c6,009a. Written into the file "plugged" next to the config, they are plugged in and out while the app runs.</summary>
    public static readonly List<DeckDevice.Found> Pretended = Pretend(Environment.GetEnvironmentVariable("DECKAPP_DECKS") ?? "");
    static List<DeckDevice.Found> PretendedNow => Path.Combine(ConfigStore.Folder, "plugged") is var file && File.Exists(file) ? Pretend(File.ReadAllText(file).Trim()) : Pretended;
    static List<DeckDevice.Found> Pretend(string ids) => [.. ids.Split(',', StringSplitOptions.RemoveEmptyEntries)
        .Select(id => Convert.ToInt32(id, 16)).Select(id => new DeckDevice.Found($"TEST-{id:X4}", id, DeckModel.All[id], ""))];

    void Look()
    {
        try
        {
            var found = Program.Testing ? PretendedNow : DeckDevice.Connected();
            bool changed = DeckRegistry.Seen(found), first = false;
            lock (_gate)
            {
                if (_main.Serial == null && DeckRegistry.Main is { } main) { _main.UseDeck(main); first = true; }
                foreach (var f in found.Where(f => f.Serial != _main.Serial && !_others.ContainsKey(f.Serial)))
                    _others[f.Serial] = new Engine(_config.ForDeck(f.Serial), _withDeck, _main.Sensors, f.Serial);
            }
            if (first) First?.Invoke(DeckRegistry.ModelOf(DeckRegistry.Main));
            if (changed) Changed?.Invoke();
        }
        catch (Exception e) { Log.Write($"Looking for decks: {e.Message}"); }
    }

    /// <summary>The engine that drives a deck, null while it was not plugged in since the start.</summary>
    public Engine? EngineOf(string? serial)
    {
        if (DeckRegistry.IsMain(serial)) return _main;
        lock (_gate) return _others.GetValueOrDefault(serial!);
    }

    public void SetConfig(Config config)
    {
        lock (_gate)
        {
            _config = config;
            _main.SetConfig(config);
            foreach (var (serial, engine) in _others) engine.SetConfig(config.ForDeck(serial));
        }
    }

    public void SetAsleep(bool asleep) { lock (_gate) foreach (var engine in _others.Values.Prepend(_main)) engine.SetAsleep(asleep); }
    public void SetOff() { Log.Write("Windows shuts down"); lock (_gate) foreach (var engine in _others.Values.Prepend(_main)) engine.SetOff(); }

    public void Dispose()
    {
        _look.Dispose();
        lock (_gate) foreach (var engine in _others.Values) engine.Dispose();
    }
}
