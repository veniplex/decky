using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text.Json.Nodes;

namespace DeckApp;

/// <summary>Picks and draws the page and runs key actions. Leaves the deck alone while the Elgato software runs.</summary>
sealed class Engine : IDisposable
{
    readonly Renderer _renderer = new();
    readonly PageSelector _selector = new();
    /// <summary>One for all decks and the editor, so that all of them show the same.</summary>
    static readonly Discord _discord = new();
    readonly Sources _sources = new();
    readonly KeyRunner _keys;
    readonly Actions _actions;
    readonly Gestures _gestures;
    readonly Dictionary<int, byte[]> _shown = [];
    readonly Dictionary<int, DateTime> _alerts = [];
    readonly ConcurrentQueue<Action> _jobs = new();
    readonly AutoResetEvent _wake = new(false);
    readonly Thread _thread;
    volatile Config _config;
    volatile string _page = Config.DefaultPage, _automaticPage = Config.DefaultPage;
    public string ShownPage => _page;
    volatile string? _manualPage, _editorPage;
    volatile Action<Frame>? _editorFrame;
    volatile Action<Living>? _editorScene;
    // The editor may watch the page the deck shows without moving the deck, so that both show the same pictures at the same time.
    volatile Action<Frame>? _mirrorFrame;
    volatile Action<Living>? _mirrorScene;
    volatile string? _mirrorPage;
    volatile int _mirrorSize = 144;
    bool Mirrors => _editorFrame == null && _mirrorFrame != null && !_dark && _mirrorPage == _page;
    Action<Living>? SceneOut => _editorScene ?? (Mirrors ? _mirrorScene : null);
    public bool Dark => _dark;
    /// <summary>Pictures of a page for the editor while the deck shows it, from this engine and without moving the deck. Null page stops it.</summary>
    public void Watch(string? page, int size, Action<Frame>? frame, Action<Living>? scene)
    {
        if (page == _mirrorPage && size == _mirrorSize && (frame == null) == (_mirrorFrame == null)) return;
        (_mirrorPage, _mirrorSize, _mirrorFrame, _mirrorScene) = (page, size, frame, scene);
        Redraw();
    }
    volatile Action<string>? _editorNavigate;
    readonly Stack<string> _visited = new(); // for the way back
    volatile int _editorSize = 144, _revision;
    volatile bool _stop, _redraw, _dark;
    DeckDevice? _deck;
    int? _brightness;
    Scene? _scene;
    string? _brokenScene;
    SceneState _pc = new();
    long _lastDraw;
    volatile bool _asleep, _off;
    /// <summary>The setting for sleep or shutdown while one of them happens, see Settings.Asleep and Off.</summary>
    volatile string? _rest;

    /// <summary>Windows shuts down or restarts: the deck shows what the settings say, as far as it still has power.</summary>
    public void SetOff()
    {
        _off = true;
        _rest = _config.Settings.Off;
        if (_rest == "logo") _jobs.Enqueue(() => Disconnect(true)); // the loop does not end before Windows does
        Redraw();
        Thread.Sleep(1200);
    }
    volatile bool _quitting;
    /// <summary>The app closes: the deck keeps showing what the settings say until the app starts again.</summary>
    void ShowQuit()
    {
        if (!_withDeck || _off || _deck == null || _config.Settings.Quit is not ("dark" or ['p', 'a', 'g', 'e', ':', ..])) return;
        _quitting = true;
        _asleep = true; // the buddies on that page go to sleep until the app is back
        _rest = _config.Settings.Quit;
        Redraw();
        Thread.Sleep(700);
    }
    readonly Dictionary<int, byte[]> _pixels = []; // of everything that moves, to send only what changed

    /// <summary>The keys of a page as base64 PNG. Revision tells which config of the editor they show.</summary>
    /// <summary>Anchors has for every key under a block over several keys the key the block is on, otherwise 0.</summary>
    public sealed record Frame(string Page, int Revision, string?[] Keys, string?[] Backgrounds, KeyRunner.Problem?[] Problems, int[] Anchors);
    /// <summary>A key to draw outside of the deck: the code of a block with the options and actions of the key. With a slot it goes on from the one before and can be tried out.</summary>
    public sealed record Sketch(string Code, KeyConfig? Key, string? Design, string? Slot, KeyScript.Sim? Sim, JsonObject? Pretend);
    /// <summary>Value and sensors tell what the key in a slot saw.</summary>
    public sealed record Drawn(string Image, string Background, KeyRunner.Problem? Problem, System.Text.Json.JsonElement? Value, Dictionary<string, double?>? Sensors, bool Moves = false);

    /// <summary>Pictures of keys that move, null for those that did not change.</summary>
    public sealed record Living(string Page, string?[] Images);

    public Sensors Sensors { get; }
    public Sources.Answer Read(string kind, string place, double seconds) => _sources.Get(kind, place, seconds);

    /// <param name="withDeck">False leaves the device alone, for tests next to a running app.</param>
    /// <param name="shared">Sensors of another engine, for a second engine that only draws for the editor.</param>
    /// <param name="serial">The deck this engine drives, see UseDeck.</param>
    public Engine(Config config, bool withDeck, Sensors? shared = null, string? serial = null)
    {
        _serial = serial;
        UseLanguage(config.Settings.Language);
        config.Resolve();
        _config = config;
        _withDeck = withDeck;
        _ownSensors = shared == null;
        About(config.Settings);
        Library.Sensors = Sensors = shared ?? new Sensors(config.LhmUrl);
        DeckApp.Situations.Use(Sensors);
        _sources.Arrived += () => _wake.Set();
        _keys = new KeyRunner(Sensors, _sources, _renderer, () => Model);
        _actions = new Actions(_discord, Sensors, ShowPage, () => On(() => (_config, Fresh(_pc))), (title, text) => Told?.Invoke(title, text), Brighten);
        _keep = new System.Threading.Timer(_ => { if (_wanted is { } percent) BrightnessChanged?.Invoke(_serial, percent); });
        _gestures = new Gestures((number, when) => DoFirst(() => Steps(number, when)));
        _thread = new Thread(Run) { IsBackground = true, Name = "engine", Priority = ThreadPriority.AboveNormal }; // keys have to answer while a game uses the whole CPU
        _thread.Start();
    }

    readonly bool _withDeck, _ownSensors;
    volatile string? _serial;
    /// <summary>What the deck has whose pages it draws. The preview of the editor draws for the deck that is chosen there.</summary>
    DeckModel Model => DeckRegistry.ModelOf(_serial ?? DeckRegistry.Chosen);
    /// <summary>Which deck to drive, by serial number. Until then the engine only draws.</summary>
    public void UseDeck(string serial) => _serial = serial;
    public string? Serial => _serial;

    (string? Zone, string Language, string? Place, string Hours, string Dates) _about;
    /// <summary>Tells everything that depends on it where the user is and how they write times. Says what is different from before.</summary>
    (bool Zone, bool Any) About(Settings settings)
    {
        var before = _about;
        _about = (settings.Zone, settings.Language, settings.Place, settings.Hours, settings.Dates);
        Clock.Use(settings);
        User.Use(settings);
        (Weather.Language, Weather.Place) = (settings.Language, settings.Place);
        return (before.Zone != _about.Zone, before != _about);
    }

    public void SetConfig(Config config, int revision = 0)
    {
        UseLanguage(config.Settings.Language);
        config.Resolve();
        Renderer.Chosen = new(config.Settings.Colors ?? [], StringComparer.OrdinalIgnoreCase);
        (_config, _revision) = (config, revision);
        var changed = About(config.Settings);
        _jobs.Enqueue(() =>
        {
            if (changed.Zone) _keys.Restart();
            else if (changed.Any) { _keys.ReadAgain("weather("); _keys.ReadAgain("time("); }
            _pixels.Clear();
            _keys.Clean(config);
        });
        Redraw();
    }

    /// <summary>Says that nobody needs the pictures of a page now, because another engine has the same ones.</summary>
    public Func<string, bool>? Covered { get; set; }
    bool _wasCovered;

    /// <summary>While the editor is open, the deck shows its page. Keys that change the page then change it in the editor.</summary>
    public void AttachEditor(string page, int size, Action<Frame> frame, Action<Living> scene, Action<string> navigate)
    {
        (_editorPage, _editorSize, _editorFrame, _editorScene, _editorNavigate) = (page, size, frame, scene, navigate);
        _jobs.Enqueue(_pixels.Clear); // the editor has no pictures yet
        Redraw();
    }

    public void DetachEditor()
    {
        _editorFrame = null;
        _editorScene = null;
        _editorNavigate = null;
        _editorPage = null;
        _manualPage = null;
        Redraw();
    }

    /// <summary>Draws single keys on the engine thread, because the renderer belongs to it.</summary>
    public void Draw(List<Sketch> sketches, int size, Action<List<Drawn>> done) => Do(() =>
    {
        var config = _config;
        var pc = Fresh(_pc);
        done(sketches.ConvertAll(sketch =>
        {
            var setup = new KeySetup(sketch.Code, sketch.Key?.Own() ?? "");
            var face = _keys.SampleOf(setup, config, pc.With(sketch.Pretend), sketch.Design == null ? null : Config.DesignOf(sketch.Design), sketch.Slot, sketch.Sim);
            bool alert = face.Warn && sketch.Slot != null && DateTime.Now.Second % 2 == 0;
            using var bitmap = face.Wide is { } place ? _renderer.DrawField(face, alert, DeckModel.FieldOf(place), 2) : _renderer.Draw(face, alert, size);
            var (value, sensors) = sketch.Slot == null ? default : _keys.SeenBy(sketch.Slot);
            return new Drawn(Renderer.ToPngBase64(bitmap), Renderer.BackgroundOf(face), _keys.ProblemOf(sketch.Slot ?? setup.Own + setup.Code), value, sensors, _keys.SampleMoves(setup, sketch.Slot));
        }));
    });

    /// <summary>What was pressed on the deck goes before all pictures for the editor.</summary>
    readonly System.Collections.Concurrent.ConcurrentQueue<Action> _presses = new();
    void DoFirst(Action job)
    {
        _presses.Enqueue(job);
        _wake.Set();
    }

    void Do(Action job)
    {
        _jobs.Enqueue(job);
        _wake.Set();
    }

    /// <summary>Presses a key from the editor.</summary>
    /// <param name="slot">The slot of a sketch, or empty for the key on the page.</param>
    /// <param name="when">"press", "hold", "double", "left", "right" or "tap".</param>
    public void ForgetRange(string page, int number) => Do(() => { if (_config.FindPage(page) is { } open) _keys.ForgetRange(open, AnchorOf(open, number)); });

    public void Leave(string page, int number, bool on, Action<bool> done) => Do(() =>
    {
        var open = _config.FindPage(page);
        done(open != null && _keys.Leave(open, AnchorOf(open, number), on));
    });

    public void Press(string page, int number, string? slot, string when, JsonObject? pretend) => Do(() =>
    {
        var pc = Fresh(_pc);
        var steps = slot != null ? _keys.Press(slot, when, pc.With(pretend)) : null;
        if (slot == null && _config.FindPage(page) is { } open)
        {
            number = AnchorOf(open, number);
            if (when is "press" or "tap") _keys.Touch(open, number);
            else if (when is "left" or "right") _keys.Spin(open, number);
            steps = _keys.Steps(open, number, when, pc);
            _keys.Pressed(open, number, steps ?? []);
        }
        if (steps is { Count: > 0 }) Run(number, steps);
    });

    /// <summary>Every situation for the editor, and whether it holds now.</summary>
    public Task<object> SituationsNow() => On(() => DeckApp.Situations.Describe(_config, Fresh(_pc)));
    /// <summary>Whether the code of a situation holds now, with the values of the PC it looked at.</summary>
    public Task<object> TrySituation(string code) => On(() => DeckApp.Situations.Try(code, Fresh(_pc)));
    /// <summary>What the code of an own action would do, without doing it.</summary>
    public Task<ActionScript.Plan> TryAction(string id, string code) => On(() => Fresh(_pc)).ContinueWith(pc => ActionScript.Try(code, "", _actions.MemoryOf(id), pc.Result, Sensors));
    /// <summary>Really runs the code of an own action, from the editor.</summary>
    public async Task RunAction(string id, string code, Action<int> at)
    {
        try { await _actions.RunCode(id, code, null, at: at); }
        finally { Redraw(); }
    }

    /// <summary>A PNG of a page with the current values, for AI programs that want to see their work.</summary>
    /// <param name="pretend">Changes what the keys see of the PC.</param>
    /// <param name="seconds">How long everything that moves runs before the picture is taken. Empty shows the keys as they are now.</param>
    /// <param name="press">A key that is pressed one second before the picture, or 0.</param>
    public async Task<byte[]> Picture(Config config, string pageId, JsonObject? pretend, double? seconds, int press)
    {
        config.Resolve();
        var page = config.FindPage(pageId) ?? throw new InvalidDataException($"Page '{pageId}' does not exist");
        bool own = pretend is { Count: > 0 } || seconds != null || press > 0;
        using var fresh = own ? new KeyRunner(Sensors, _sources, _renderer, () => Model) : null;
        var keys = fresh ?? _keys;
        Task<bool> Read() => On(() => { keys.Read(new Config { Pages = [page] }, page, _pc.With(pretend), true, true); return _sources.Busy; });
        for (int i = 0; await Read() && i < 40; i++) await Task.Delay(100); // the sources answer in the background
        return await On(() =>
        {
            const int size = 144;
            var pc = Fresh(_pc).With(pretend);
            double length = own ? seconds ?? 3 : 0.1;
            using var scene = page.Scene == null ? null : new Scene(Library.SceneOf(page.Scene), Sensors, _renderer, keys.Model);
            for (double time = 0, pressed = Math.Max(0, length - 1); time < length; time += 0.1)
            {
                if (press > 0 && time >= pressed)
                {
                    if (page.Keys.ContainsKey(press)) keys.Touch(page, press); else scene?.Press(press);
                    press = 0;
                }
                scene?.Draw(null, 0.1, pc);
                keys.Deliver(page);
                if (own) foreach (int number in page.Keys.Keys.Where(n => keys.Moves(page, n))) keys.FaceOf(config, page, number, pc, 0.1).Paint?.Invoke(null);
            }
            using var whole = scene == null ? null : Renderer.DrawScene(scene, 0.1, pc, size);
            using var spans = new Spans(keys, _renderer, config, page, pc, 0.1);
            using var strip = scene?.HasStrip == true && page.Strip is not { Length: > 0 } ? Renderer.DrawStrip(scene, pc, 2) : null;
            using var sheet = Renderer.Sheet(number => number > keys.Model.Keys ? strip != null && !spans.Full(number) ? Renderer.CutField(strip, number, 2) : spans.DrawField(number, false, 2)
                : whole != null && !spans.Full(number) ? Renderer.CutKey(whole, scene!, number - 1, size) : spans.Draw(number, false, size), keys.Model, size);
            using var stream = new MemoryStream();
            sheet.Save(stream, System.Drawing.Imaging.ImageFormat.Png);
            return stream.ToArray();
        });
    }

    /// <summary>Does something on the engine thread and waits for it.</summary>
    Task<TResult> On<TResult>(Func<TResult> run)
    {
        var done = new TaskCompletionSource<TResult>(TaskCreationOptions.RunContinuationsAsynchronously);
        Do(() =>
        {
            try { done.SetResult(run()); }
            catch (Exception e) { done.SetException(e); }
        });
        return done.Task;
    }

    /// <summary>The PC goes to sleep or wakes up. A scene may still show that on the deck.</summary>
    public void SetAsleep(bool asleep)
    {
        _asleep = asleep;
        _rest = asleep ? _config.Settings.Asleep : null;
        Redraw();
        if (asleep) Thread.Sleep(1200); // Windows waits for this
    }

    SceneState ReadPc()
    {
        var (app, fullscreen) = PageSelector.Front();
        var (activity, open) = Activity.Read(app, fullscreen);
        var (volume, muted) = Volume.Read() ?? (0, true);
        var (mic, micOff) = Volume.Microphone() ?? (0, false);
        var now = Clock.Now;
        foreach (var id in (string[])["cpu.load", "gpu.load", "ram.load"]) Sensors.Want(id, 2000); // buddies feel the load, it costs next to nothing
        double Value(string id) => Sensors.Get(id) ?? 0;
        var state = new SceneState
        {
            App = app, Fullscreen = fullscreen, Activity = activity, Open = open, Uptime = Environment.TickCount64 / 1000.0, Volume = volume, Silent = muted, MicOff = micOff, Mic = mic, Muted = _discord.IsOn("mute"), Deafened = _discord.IsOn("deafen"), Talking = DeckApp.Situations.Talking(), Hour = now.Hour, Minute = now.Minute, Day = (int)now.DayOfWeek,
            Cpu = Value("cpu.load"), Gpu = Value("gpu.load"), Ram = Value("ram.load"), Down = Value("lan.down"), Up = Value("lan.up"), Ping = Value("ping"),
        };
        state = Fresh(state);
        var (ids, names) = DeckApp.Situations.Now(_config, state);
        return state with { Situations = ids, SituationNames = names };
    }

    /// <summary>The parts that change faster than once a second.</summary>
    SceneState Fresh(SceneState pc)
    {
        double sound = Volume.Peak();
        if (sound > 0.002) _heard = Environment.TickCount64;
        var round = RoundOf(_config, _page);
        return pc with { Page = _config.FindPage(_page)?.Name ?? "", PageAt = round.IndexOf(_page), Pages = round.Count, Brightness = _dimmed || _dark ? 0 : _wanted ?? _config.Settings.Brightness ?? 100, Locked = _selector.Locked, Asleep = _asleep, Idle = _selector.IdleMinutes() * 60, Sound = sound, Playing = Environment.TickCount64 - _heard < 2500 };
    }
    long _heard = -10_000;
    /// <summary>When the volume is read again, so that its key follows at once, and until when the engine looks more often because a key changes it.</summary>
    long _nextVolume, _volumeUntil;

    void Redraw()
    {
        _redraw = true;
        _wake.Set();
    }

    /// <summary>The pages that "next" and "previous" go through. Those that only come by themselves are left out.</summary>
    static List<string> RoundOf(Config config, string current) => [.. config.Pages.Where(p => !p.When.Locked && p.When.Idle == null || p.Id == current).Select(p => p.Id)];

    /// <summary>Opens a page by its id, or @back, @next and @previous.</summary>
    void ShowPage(string target)
    {
        var config = _config;
        string current = _editorPage ?? _manualPage ?? _automaticPage, page = target;
        lock (_visited)
        {
            if (target == "@back") page = _visited.TryPop(out var last) && config.FindPage(last) != null ? last : _automaticPage;
            else if (target is "@next" or "@previous")
            {
                var round = RoundOf(config, current);
                page = round[(round.IndexOf(current) + (target == "@next" ? 1 : round.Count - 1)) % round.Count];
            }
            else if (config.FindPage(target) == null) throw new InvalidDataException($"Page '{target}' does not exist");
            if (target != "@back" && page != current) _visited.Push(current);
        }
        if (_editorPage != null) _editorNavigate?.Invoke(page);
        else _manualPage = page == _automaticPage ? null : page;
        Redraw();
    }

    /// <summary>Pictures a second for moving keys in the editor. The deck keeps its own pace, the editor only needs to look smooth.</summary>
    public const int EditorFps = 30;
    int DeckFps => DeckRegistry.FpsOf(_serial ?? DeckRegistry.Chosen);
    long _nextDeckPicture;
    /// <summary>Whether moving keys go to the deck in this round. With the editor open, rounds come more often than the deck needs.</summary>
    bool _deckTurn = true;
    int _heal;
    long _resendAt;

    void Run()
    {
        var nextSecond = DateTime.UtcNow;
        var clock = System.Diagnostics.Stopwatch.StartNew();
        long nextMoving = 0;
        while (!_stop)
        {
            int wait = 250;
            RunJobs(); // a press must not wait until everything is drawn
            try
            {
                var config = _config;
                bool second = DateTime.UtcNow >= nextSecond;
                if (second)
                {
                    nextSecond = DateTime.UtcNow.AddSeconds(1);
                    Connect();
                    _keys.Clean(config);
                    // the deck may drop a picture when many come at once, then the key would keep the old one: one key a second gets its picture again
                    if (_deck != null) _shown.Remove(_deck.Model.Pictures.ElementAt(_heal++ % _deck.Model.Pictures.Count()));
                }
                if (_resendAt != 0 && Environment.TickCount64 >= _resendAt) { _shown.Clear(); _resendAt = 0; _redraw = true; }
                SetBrightness(config);
                if (clock.ElapsedMilliseconds >= _nextVolume)
                {
                    _nextVolume = clock.ElapsedMilliseconds + 100;
                    if (Volume.Read() is { } volume && volume != (_pc.Volume, _pc.Silent)) _redraw = true;
                }
                bool redraw = _redraw, changed = ChoosePage(config);
                _redraw = false;
                if (second || changed || redraw) _pc = ReadPc();
                var page = config.FindPage(_page)!;
                bool read = _keys.Read(config, page, _pc, second, redraw || changed), full = changed || second || redraw || read;
                bool moving = !_dark && (page.Scene != null || page.Keys.Keys.Any(number => _keys.Moves(page, number)));
                if (moving) wait = -1; // set after drawing, so a picture comes at the same pace however long drawing took
                if ((_dark || page.Scene == null) && _scene != null) DropScene();
                // a job wakes the engine too, but moving keys keep their pace
                long now = clock.ElapsedMilliseconds;
                if (full || moving && now >= nextMoving)
                {
                    if (now >= nextMoving) nextMoving = Math.Max(nextMoving + 1000 / (SceneOut != null ? EditorFps : DeckFps), now);
                    DrawPage(config, page, full);
                }
            }
            catch (Exception e)
            {
                Log.Write($"Draw failed: {e.Message}");
                Disconnect(false);
            }
            RunJobs();
            if (wait < 0) wait = (int)Math.Clamp(nextMoving - clock.ElapsedMilliseconds, 1, 250);
            _wake.WaitOne(Environment.TickCount64 < _volumeUntil ? Math.Min(wait, 30) : wait);
        }
        Disconnect(_off ? _config.Settings.Off == "logo" : !_quitting);
    }

    void RunJobs()
    {
        while (_presses.TryDequeue(out var job) || _jobs.TryDequeue(out job))
            try { job(); }
            catch (Exception e) { Log.Write($"Job failed: {e.Message}"); }
    }

    /// <summary>Returns true when the page changed.</summary>
    bool ChoosePage(Config config)
    {
        var (automatic, dark) = _selector.Select(config, !_dark && config.FindPage(_page)?.Scene != null, _pc.Situations);
        automatic ??= _automaticPage;
        if (automatic != _automaticPage || dark)
        {
            _manualPage = null;
            lock (_visited) _visited.Clear();
        }
        _automaticPage = automatic;
        if (_editorPage != null) dark = false;
        var page = _editorPage ?? _manualPage ?? automatic;
        if (config.FindPage(page) == null) page = Config.DefaultPage;
        if (_rest == "dark") dark = true;
        else if (_rest?.StartsWith("page:") == true && config.FindPage(_rest[5..]) != null) (page, dark) = (_rest[5..], false);
        if (page == _page && dark == _dark) return false;
        (_page, _dark) = (page, dark);
        _pixels.Clear();
        _resendAt = Environment.TickCount64 + 600; // all keys once more a moment later, in case the deck dropped one of the burst
        if (_editorPage == null) Log.Write(dark ? "Deck dark" : $"Page {page}");
        return true;
    }

    /// <summary>Whether the app drives the deck: "ok", "elgato" (the Elgato software has it), "busy" (another program has it) or "none" (not plugged in).</summary>
    public string Control { get => _control; private set { if (_control == value) return; _control = value; ControlChanged?.Invoke(); } }
    volatile string _control = "none";
    public event Action? ControlChanged;

    void Connect()
    {
        if (!_withDeck) return;
        var elgato = Process.GetProcessesByName("StreamDeck");
        bool elgatoRuns = elgato.Length > 0;
        foreach (var process in elgato) process.Dispose();
        if (_deck != null && (elgatoRuns || _deck.Closed)) Disconnect(false);
        if (_deck != null || elgatoRuns || _serial == null || _off) { if (_deck == null) Control = elgatoRuns ? "elgato" : "none"; return; }
        _deck = DeckDevice.TryOpen(_serial);
        if (_deck == null) { Control = DeckDevice.Connected().Exists(f => f.Serial == _serial) ? "busy" : "none"; return; }
        Control = "ok";
        DeckRegistry.SetFirmware(_deck.Serial, _deck.Firmware);
        _down.Clear();
        _touchColors.Clear();
        _deck.Input += OnInput;
        Log.Write("Deck connected");
    }

    void SetBrightness(Config config)
    {
        if (config.Settings.Brightness != _known) (_known, _wanted) = (config.Settings.Brightness, null); // the settings say something new
        if (_deck == null || (_dimmed ? 0 : _wanted ?? _known ?? (_brightness == 0 ? 100 : null)) is not { } percent || percent == _brightness) return;
        _deck.SetBrightness(percent);
        _brightness = percent;
    }
    /// <summary>What a dial or a key made of the brightness until it is saved, and what the settings said then.</summary>
    int? _wanted, _known;
    volatile bool _dimmed;
    /// <summary>The user changed the brightness on a deck. Comes once it stays the same for a moment.</summary>
    public static event Action<string?, int>? BrightnessChanged;
    readonly System.Threading.Timer _keep;

    void Brighten(string how) => Do(() =>
    {
        if (how == "toggle") _dimmed = !_dimmed;
        else
        {
            int now = _dimmed ? 0 : _wanted ?? _known ?? 100, percent = int.Parse(how, System.Globalization.CultureInfo.InvariantCulture);
            _wanted = how[0] is '+' or '-' ? Math.Clamp(now + percent, 5, 100) : percent; // a dial must not make the deck so dark that nobody finds it again
            _dimmed = false;
            _keep.Change(1500, Timeout.Infinite);
        }
        _redraw = true;
    });

    /// <summary>The touch points of the Neo have a color and nothing else.</summary>
    readonly Dictionary<int, Color> _touchColors = [];
    void ShowTouch(Page page)
    {
        for (int i = 0; i < _deck!.Model.TouchKeys; i++)
        {
            var color = _dark ? Color.Black : TouchColor(page, DeckModel.FirstTouch + i);
            if (_touchColors.TryGetValue(i, out var old) && old == color) continue;
            _deck.SetTouchColor(i, _touchColors[i] = color);
        }
    }
    static Color TouchColor(Page page, int number)
    {
        var text = page.Keys.GetValueOrDefault(number)?.Options.GetValueOrDefault("color") is { ValueKind: System.Text.Json.JsonValueKind.String } own ? own.GetString()! : Library.TouchColor;
        try { return ColorTranslator.FromHtml(text); } catch (Exception e) when (e is ArgumentException or FormatException) { return Color.Black; }
    }

    void Disconnect(bool showLogo)
    {
        if (_deck == null) return;
        try { if (showLogo) _deck.ShowLogo(); } catch (Exception e) { Log.Write($"Logo failed: {e.Message}"); }
        _deck.Dispose();
        _deck = null;
        _brightness = null;
        _shown.Clear();
        _pixels.Clear();
        Log.Write("Deck released");
    }

    void DrawPage(Config config, Page page, bool editorToo)
    {
        var frame = editorToo ? _editorFrame ?? (Mirrors ? _mirrorFrame : null) : null;
        long now = Environment.TickCount64;
        _deckTurn = now >= _nextDeckPicture;
        if (_deckTurn) _nextDeckPicture = Math.Max(_nextDeckPicture + 1000 / DeckFps, now - 50);
        int revision = _revision, size = _editorFrame != null ? _editorSize : _mirrorSize;
        if (_deck == null && frame == null && SceneOut == null) return; // the editor's own engine has no deck, but moving keys still go to the editor
        bool covered = Covered?.Invoke(page.Id) == true;
        if (covered != _wasCovered) { _wasCovered = covered; _pixels.Clear(); _redraw = true; } // everything once, so nothing old stays
        if (covered) return;
        var model = Model;
        int keySize = SizeOf(model), liveSize = SceneOut != null ? Math.Max(144, keySize) : keySize;
        bool alive = !_dark && page.Scene != null && model.Shows;
        using var picture = alive ? DrawScene(Library.SceneOf(page.Scene!), model, liveSize) : null;
        var living = new Living(page.Id, new string?[model.Last]);
        var pc = Fresh(_pc);
        _keys.Deliver(page);
        using var spans = new Spans(_keys, _renderer, config, page, pc) { Used = number => _used.TryGetValue(number, out long at) && now - at < 2500 };
        bool strip = picture != null && _scene!.HasStrip && page.Strip is not { Length: > 0 };
        if (picture != null) SendScene(spans, picture, strip, living, model, liveSize);
        var images = new string?[model.Last];
        var backgrounds = new string?[model.Last];
        if (_deck?.Model.TouchKeys > 0) ShowTouch(page);
        // the key that was pressed shows first what it did
        foreach (int number in model.Pictures.OrderBy(n => n == _pressed.Number ? 0 : 1))
        {
            bool field = number > model.Keys, full = !_dark && (spans.Full(number) || field && page.Strip is { Length: > 0 }), moves = full && spans.Moves(number);
            if (!moves && (!editorToo || !full && picture != null && (!field || strip))) continue; // normal keys need no more than one picture per second
            var face = full && spans.Full(number) ? spans.FaceOf(number) : Face.Nothing;
            bool alert = face.Warn && DateTime.Now.Second % 2 == 0;
            lock (_alerts) alert |= _alerts.TryGetValue(spans.AnchorOf(number), out var until) && until > DateTime.UtcNow;
            // fields are drawn in the pixels of the deck, or twice as large for the editor
            Bitmap Draw(int size, bool sharp = true) => field ? full ? spans.DrawField(number, alert, sharp ? 2 : 1) : _renderer.DrawField(face, false, DeckModel.FieldOf(number), 1)
                : full ? spans.Draw(number, alert, size) : _renderer.Draw(face, alert, size);
            // keys of a block over several keys are joined in the editor in the color of their corner
            string Side(Bitmap part) => spans.Cover.ContainsKey(number) ? ColorTranslator.ToHtml(part.GetPixel(2, 2)) : Renderer.BackgroundOf(face);
            if (moves)
            {
                using var part = Draw(liveSize, SceneOut != null);
                Send(number, part, living);
                if (frame != null) (images[number - 1], backgrounds[number - 1]) = (Renderer.ToPngBase64(part), Side(part));
                continue;
            }
            if (frame != null)
            {
                using var large = Draw(size);
                images[number - 1] = full ? PngOf(number, large) : "";
                backgrounds[number - 1] = Side(large);
            }
            if (_deck == null) continue;
            using var bitmap = Draw(keySize, false);
            Show(number, bitmap);
        }
        if (Array.Exists(living.Images, image => image != null)) SceneOut?.Invoke(living);
        if (editorToo) frame?.Invoke(new Frame(page.Id, revision, images, backgrounds, [.. Enumerable.Range(1, model.Last).Select(number => page.Keys.ContainsKey(number) ? _keys.ProblemOf(page, number) : null)], [.. Enumerable.Range(1, model.Last).Select(n => spans.Cover.TryGetValue(n, out var c) ? c.Anchor : 0)]));
    }

    /// <summary>Most keys look the same for a long time, and packing a picture takes longer than comparing it.</summary>
    string PngOf(int number, Bitmap bitmap)
    {
        var pixels = Renderer.Pixels(bitmap);
        if (_packed.TryGetValue(number, out var old) && old.Pixels.AsSpan().SequenceEqual(pixels)) return old.Png;
        var png = Renderer.ToPngBase64(bitmap);
        _packed[number] = (pixels, png);
        return png;
    }
    readonly Dictionary<int, (byte[] Pixels, string Png)> _packed = [];

    /// <summary>Pixels of a key. Pedals have none, their icons only show in the editor.</summary>
    static int SizeOf(DeckModel model) => model.Shows ? model.KeySize : 72;

    void Show(int number, Bitmap bitmap)
    {
        var model = _deck!.Model;
        if (!model.Shows || !model.Has(number)) return;
        var image = Renderer.ForDeck(bitmap, model);
        if (_shown.TryGetValue(number, out var shown) && shown.AsSpan().SequenceEqual(image)) return;
        if (number > model.Keys) _deck.SetField(number, image); else _deck.SetKeyImage(number - 1, image);
        if (_pressed.Number == number && _pressed.Ran) { Log.Write($"Key {number}: new picture after {Environment.TickCount64 - _pressed.Time} ms"); _pressed = default; }
        _shown[number] = image;
    }

    /// <summary>The next picture of a scene, or null when its script failed.</summary>
    Bitmap? DrawScene(string code, DeckModel model, int size)
    {
        if (code == _brokenScene) return null;
        try
        {
            if (_scene?.Code != code || _scene.Model != model)
            {
                DropScene();
                _scene = new Scene(code, Sensors, _renderer, model);
                _pc = ReadPc();
                _lastDraw = Environment.TickCount64;
            }
            long now = Environment.TickCount64;
            double step = Math.Clamp((now - _lastDraw) / 1000.0, 0.001, 1);
            _lastDraw = now;
            return Renderer.DrawScene(_scene, step, Fresh(_pc), size);
        }
        catch (ScriptException e)
        {
            Log.Write($"Page {_page}: {e.Full}");
            DropScene();
            _brokenScene = code;
            return null;
        }
    }

    void DropScene()
    {
        _scene?.Dispose();
        _scene = null;
        _pixels.Clear();
    }

    /// <summary>Shows the keys of a scene that moved, on the deck and in the editor.</summary>
    void SendScene(Spans spans, Bitmap picture, bool strip, Living living, DeckModel model, int size)
    {
        for (int number = 1; number <= model.Keys; number++)
        {
            if (spans.Full(number)) continue;
            using var part = Renderer.CutKey(picture, _scene!, number - 1, size);
            Send(number, part, living);
        }
        if (!strip) return;
        int scale = SceneOut != null ? 2 : 1;
        using var whole = Renderer.DrawStrip(_scene!, Fresh(_pc), scale);
        foreach (int number in model.Pictures.Where(n => n > model.Keys && !spans.Full(n)))
        {
            using var part = Renderer.CutField(whole, number, scale);
            Send(number, part, living);
        }
    }

    /// <summary>Shows a moving key if it looks different now.</summary>
    void Send(int number, Bitmap part, Living living)
    {
        if (!_deckTurn)
        {
            if (SceneOut != null) living.Images[number - 1] = Renderer.ToPngBase64(part);
            return;
        }
        var pixels = Renderer.Pixels(part);
        bool same = _pixels.TryGetValue(number, out var old) && old.AsSpan().SequenceEqual(pixels);
        if (same && (_deck == null || _shown.ContainsKey(number))) return;
        _pixels[number] = pixels;
        if (SceneOut != null) living.Images[number - 1] = Renderer.ToPngBase64(part);
        if (_deck == null) return;
        var wanted = number > _deck.Model.Keys ? DeckModel.FieldOf(number) : new Size(SizeOf(_deck.Model), SizeOf(_deck.Model));
        using var small = part.Size == wanted ? null : new Bitmap(part, wanted);
        Show(number, small ?? part);
    }

    (int Number, long Time) _discordPress;
    /// <summary>The last key pressed on the deck, until its new picture is shown. The log tells how long everything took, so that a slow key can be explained.</summary>
    (int Number, long Time, bool Ran) _pressed;

    /// <summary>An action has something to say: a title and a text.</summary>
    public static event Action<string, string>? Told;

    /// <summary>The keys on the deck that are down, with the key of the page they stand for.</summary>
    readonly System.Collections.Concurrent.ConcurrentDictionary<int, int> _down = new();

    void OnInput(DeckInput input)
    {
        if (_deck?.Model is not { } model) return;
        int Key(int index) => index < model.Keys ? index + 1 : DeckModel.FirstTouch + index - model.Keys;
        int DialAt(int x) => DeckModel.FirstDial + Math.Clamp(x / DeckModel.FieldOf(DeckModel.FirstDial).Width, 0, Math.Max(0, model.Dials - 1));
        switch (input)
        {
            case DeckInput.Key(var index, true): OnPressed(Key(index)); break;
            case DeckInput.Key(var index, false): OnReleased(Key(index)); break;
            case DeckInput.Dial(var index, true): OnPressed(DeckModel.FirstDial + index); break;
            case DeckInput.Dial(var index, false): OnReleased(DeckModel.FirstDial + index); break;
            case DeckInput.Turn(var index, var steps): OnTurned(DeckModel.FirstDial + index, steps); break;
            case DeckInput.Tap(var x, _, var held): if (Awake($"Tap on {DialAt(x)}")) DoFirst(() => TouchField(DialAt(x), held ? "hold" : "tap")); break;
            case DeckInput.Swipe(var from, var to): if (Awake("Swipe") && _config.Settings.Swipe) DoFirst(() => ShowPage(to < from ? "@next" : "@previous")); break;
        }
    }

    /// <summary>Nothing may run on a locked PC, and the first touch only ends the screensaver.</summary>
    bool Awake(string what)
    {
        bool resting = _selector.Resting && _editorPage == null;
        _selector.NoteDeckPress();
        _wake.Set();
        if (!_selector.Locked && !resting) return true;
        Log.Write($"{what}: only woke the deck");
        return false;
    }

    void TouchField(int number, string when)
    {
        if (_config.FindPage(_page) is not { } page || !page.Keys.ContainsKey(number)) return;
        _used[number] = Environment.TickCount64;
        _keys.Touch(page, number);
        Steps(number, when);
    }

    /// <summary>Steps of the dials that still have to be done. Fast turns do not pile up, so the volume stops when the hand does.</summary>
    readonly Dictionary<int, int> _turns = [];
    const int MostTurns = 10;

    void OnTurned(int number, int steps) { if (Awake($"Dial {number}")) Turn(number, steps); }

    /// <param name="steps">Above 0 to the right.</param>
    readonly System.Collections.Concurrent.ConcurrentDictionary<int, long> _used = new(); // when each dial was used last
    public void Turn(int number, int steps, string? page = null) => DoFirst(() =>
    {
        _used[number] = Environment.TickCount64;
        if (_config.FindPage(page ?? _page) is not { } open || !open.Keys.ContainsKey(number)) return;
        _keys.Spin(open, number);
        lock (_turns)
        {
            bool runs = _turns.TryGetValue(number, out int left);
            _turns[number] = Math.Clamp(left + steps, -MostTurns, MostTurns);
            if (!runs) _ = Task.Factory.StartNew(() => Turning(number, open.Id), CancellationToken.None, TaskCreationOptions.LongRunning, TaskScheduler.Default);
        }
    });

    /// <summary>Does the steps of a dial one after the other.</summary>
    async Task Turning(int number, string pageId)
    {
        try
        {
            while (true)
            {
                string when;
                lock (_turns)
                {
                    int left = _turns[number];
                    if (left == 0) { _turns.Remove(number); return; }
                    when = left > 0 ? "right" : "left";
                    _turns[number] = left - Math.Sign(left);
                }
                var steps = await On(() => _config.FindPage(pageId) is { } page ? _keys.Steps(page, number, when, Fresh(_pc)) : null) ?? throw new InvalidDataException("the code of the dial failed");
                if (steps.Exists(s => s.Do == "volume")) (_nextVolume, _volumeUntil) = (0, Environment.TickCount64 + 800);
                await _actions.Run(steps);
                Redraw();
                // one turn of the hand changes the track or the page once
                if (steps.Exists(s => s.Do is "media" or "page")) { await Task.Delay(220); lock (_turns) _turns[number] = 0; }
            }
        }
        catch (Exception e)
        {
            Log.Write($"Page {pageId}, dial {number}: {e.Message}");
            lock (_turns) _turns.Remove(number);
            Alert(number);
            Redraw();
        }
    }

    void OnPressed(int number)
    {
        int place = number;
        long time = Environment.TickCount64;
        if (!Awake($"Key {number}")) return;
        DoFirst(() =>
        {
            var page = _config.FindPage(_page);
            if (page != null) number = AnchorOf(page, number);
            _down[place] = number;
            _pressed = (number, time, false);
            _used[number] = time;
            if (page?.Keys.ContainsKey(number) == true)
            {
                _keys.Touch(page, number);
                var (holds, doubles) = _keys.Waits(page, number);
                _gestures.Press(number, holds, doubles);
                return;
            }
            if (number >= DeckModel.FirstTouch) { ShowPage(number == DeckModel.FirstTouch ? "@previous" : "@next"); return; } // what the touch points do until the user changes it
            if (number > Model.Keys) return;
            try { if (_scene?.Press(number) is { Count: > 0 } steps) Run(number, steps); }
            catch (ScriptException e) { Log.Write($"Page {_page}: {e.Message}"); }
        });
    }

    /// <summary>A press on a key under a block over several keys belongs to the key the block is on.</summary>
    int AnchorOf(Page page, int number) => _keys.CoverOf(page).TryGetValue(number, out var cover) ? cover.Anchor : number;

    void OnReleased(int place) => DoFirst(() =>
    {
        if (!_down.TryRemove(place, out int number)) return; // the number from the press, the page may be another one by now
        _gestures.Release(number);
        // Holding a Discord key for a second keeps its picture, which corrects a picture that was wrong.
        if (_discordPress.Number == number && Environment.TickCount64 - _discordPress.Time >= 1000)
        {
            _discord.Undo();
            Redraw();
        }
        _discordPress = default;
    });

    /// <summary>Asks the key what to do and does it.</summary>
    void Steps(int number, string when)
    {
        if (_config.FindPage(_page) is not { } page) return;
        var steps = _keys.Steps(page, number, when, Fresh(_pc));
        _keys.Pressed(page, number, steps ?? []);
        if (steps == null) Alert(number);
        else if (steps.Count > 0)
        {
            if (_keys.Waits(page, number) == default && steps.Exists(s => s.Do == "discord")) _discordPress = (number, Environment.TickCount64);
            Run(number, steps);
        }
    }

    void Run(int number, List<Step> steps)
    {
        var page = _page;
        long pressed = _pressed.Number == number ? _pressed.Time : 0;
        if (steps.Exists(s => s.Do == "volume")) (_nextVolume, _volumeUntil) = (0, Environment.TickCount64 + 800);
        _ = Task.Factory.StartNew(async () => // on a thread of its own, the shared ones may all be busy
        {
            try
            {
                await _actions.Run(steps, 0, () => _down.Values.Contains(number));
                if (pressed != 0) Log.Write($"Key {number}: {string.Join(", ", steps.Select(s => s.Do))} done after {Environment.TickCount64 - pressed} ms");
            }
            catch (Exception e)
            {
                Log.Write($"Page {page}, key {number}: {e.Message}");
                Alert(number);
            }
            if (_pressed.Number == number) _pressed.Ran = true;
            Redraw();
        }, CancellationToken.None, TaskCreationOptions.LongRunning, TaskScheduler.Default);
    }

    /// <summary>The key gets a red edge for a second.</summary>
    void Alert(int number)
    {
        lock (_alerts) _alerts[number] = DateTime.UtcNow.AddSeconds(1);
        Redraw();
    }

    public void Dispose()
    {
        ShowQuit();
        _stop = true;
        _wake.Set();
        _thread.Join(3000);
        _scene?.Dispose();
        _keys.Dispose();
        if (_ownSensors) Sensors.Dispose();
    }
}
