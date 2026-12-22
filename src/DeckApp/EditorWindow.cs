using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;

namespace DeckApp;

/// <summary>Window around editor\index.html. Every change is shown on the deck at once and saved a moment later.</summary>
sealed class EditorWindow : OwnFrame
{
    static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        RespectNullableAnnotations = true,
    };

    /// <summary>What the page sends. Id comes back with the answer, the other fields depend on the type.</summary>
    sealed record Message(string Type, int Id, Config? Config, int Revision, string? Page, int Size, List<Engine.Sketch>? Sketches, bool Square, bool On, string? Slot, string? Place, string? When, JsonObject? Pretend,
        string? Text, string? Code, int Number, string? Provider, string? Address, string? Key, bool Spoken, string? Model);

    readonly ConfigStore _store;
    readonly Engine _main;
    readonly DeckHub _hub;
    /// <summary>The deck the editor works on, by serial number, see DeckRegistry.</summary>
    string? _deck = DeckRegistry.Chosen;
    /// <summary>The engine of that deck, null while it is not plugged in.</summary>
    Engine? _engine => _hub.EngineOf(_deck);
    /// <summary>The config as the chosen deck sees it, as the page edits it.</summary>
    Config View => Current.ForDeck(_deck);
    readonly McpServer _mcp;
    readonly Assistant _assistant;
    readonly WebView2 _view = new() { Dock = DockStyle.Fill };
    /// <summary>Draws the editor's own pictures from changes that are not saved. The deck only sees them when they are saved or live is on.</summary>
    readonly Engine _preview;
    bool _live;
    Config? _unsaved;
    bool _same; // what the editor has equals the saved setup
    int _revision, _viewSize = 144;
    string? _viewPage;
    int _sensorCount;
    bool _ready;
    /// <summary>The page has shown something. Until then the clock runs, so nobody sits in front of an empty window.</summary>
    bool _shown, _failed;
    readonly System.Windows.Forms.Timer _late = new() { Interval = Program.Testing ? 6000 : 20000 };
    readonly bool _safe;
    /// <summary>The page did not appear or crashed: the window is closed and has to be opened again.</summary>
    public event Action? Failed;
    CancellationTokenSource _stopAi = new();
    TaskCompletionSource<bool>? _allowed;
    TaskCompletionSource<string>? _went;

    /// <summary>The config with all edits, also those not saved yet.</summary>
    public Config Current => _unsaved ?? _store.Current;

    /// <param name="safe">Without the guide and anything else that goes on by itself, after the window failed.</param>
    public EditorWindow(ConfigStore store, Engine engine, DeckHub hub, McpServer mcp, bool safe = false)
    {
        _safe = safe;
        _late.Tick += (_, _) => { if (!_shown) Fail("nothing shown in time"); };
        (_store, _main, _hub, _mcp) = (store, engine, hub, mcp);
        _preview = new Engine(store.Current.ForDeck(_deck), withDeck: false, engine.Sensors) { Covered = Mirrored };
        _assistant = new Assistant(engine, MayRead, Operate, Working, (place, now) => OnWindowThread(() => Send(new { type = "aiUsed", used = Conversations.Count(place, now) })));
        _spent = now => OnWindowThread(() => Send(new { type = "aiUsed", used = Conversations.Count(Conversations.One, now) }));
        _spoken = new Live(item => OnWindowThread(() => Send(item)), _spent);
        engine.Sensors.HelperChanged += SendHelper;
        Text = "Decky";
        Icon = Program.AppIcon(new Size(32, 32));
        AutoScaleMode = AutoScaleMode.Dpi;
        ClientSize = new Size(1280, 800);
        MinimumSize = new Size(900, 600);
        StartPosition = FormStartPosition.CenterScreen;
        Controls.Add(_view);
        if (Program.Testing) (StartPosition, Location, ShowInTaskbar) = (FormStartPosition.Manual, new Point(-5000, -5000), false);
    }

    protected override bool ShowWithoutActivation => Program.Testing;

    protected override async void OnLoad(EventArgs e)
    {
        base.OnLoad(e);
        _late.Start();
        try
        {
            _store.Backup();
            var settings = _store.Current.Settings;
            UseDarkColors(settings.Theme == "dark" || settings.Theme == "system" && Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "AppsUseLightTheme", 1) is 0);
            var environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(ConfigStore.Folder, "webview"), new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required")); // a click in the window of Decky counts for the voice too
            _environment = environment;
            await _view.EnsureCoreWebView2Async(environment);
            var web = _view.CoreWebView2;
            SetUp(web);
            web.WebMessageReceived += OnMessage;
            web.ProcessFailed += (_, what) =>
            {
                Log.Write($"Editor process: {what.ProcessFailedKind}, {what.Reason}");
                if (what.ProcessFailedKind is CoreWebView2ProcessFailedKind.BrowserProcessExited or CoreWebView2ProcessFailedKind.RenderProcessExited) BeginInvoke(() => Fail("its process ended"));
            };
            web.PermissionRequested += (_, ask) => // the microphone only for the page of the app, which asks for it when the user clicks, and nothing else
            {
                ask.State = ask.PermissionKind == CoreWebView2PermissionKind.Microphone && new Uri(ask.Uri).Host == "deck.example" ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny;
                ask.SavesInProfile = true; // so the list of microphones knows their names the next time
            };
            web.Navigate($"https://deck.example/index.html?lang={settings.Language}&theme={settings.Theme}{(_safe ? "&safe=1" : "")}");
        }
        catch (Exception) when (_failed || IsDisposed) { } // closed meanwhile
        catch (Exception ex)
        {
            _late.Stop();
            Log.Write($"Editor failed: {ex}");
            MessageBox.Show(this, T("Der Editor konnte nicht starten: {0}", ex.Message), Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
        }
    }

    void Fail(string why)
    {
        if (_failed || IsDisposed) return;
        bool seen = Visible;
        _failed = true;
        _late.Stop();
        Log.Write($"Editor window opens anew: {why}");
        Close();
        if (seen) Failed?.Invoke(); // from the tray it opens fresh the next time
    }

    /// <summary>Title bar and background fit the page, so nothing flashes while it loads.</summary>
    void UseDarkColors(bool dark)
    {
        _dark = dark;
        UseDarkFrame(dark);
        BackColor = _view.DefaultBackgroundColor = ColorTranslator.FromHtml(dark ? "#121018" : "#E9E4F5");
        _chat?.UseDark(dark);
    }
    bool _dark;

    async void OnMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        int id = 0;
        try
        {
            var message = JsonSerializer.Deserialize<Message>(e.WebMessageAsJson, Json)!;
            id = message.Id;
            switch (message.Type)
            {
                case "ready": // also after a change of the language
                    _spoken.Dispose();
                    CloseChat(); // it belonged to the page of before, the new one opens it again
                    Save();
                    _ready = true;
                    SendConfig();
                    SendIcon();
                    break;
                case "shown": _shown = true; _late.Stop(); break;
                case "theme": UseDarkColors(message.On); break;
                case "config":
                    var config = message.Config!.FromDeck(_deck, Current);
                    config.Validate();
                    _preview.SetConfig(message.Config, message.Revision);
                    _revision = message.Revision;
                    _unsaved = config;
                    if (_live) Save(); // live means on the deck and saved at once, Save clears _unsaved
                    else _same = JsonSerializer.Serialize(config.ForDeck(_deck), Json) == JsonSerializer.Serialize(_store.Current.ForDeck(_deck), Json);
                    Watch();
                    _mcp.Run(config.Settings.Mcp);
                    SendMcp();
                    break;
                case "setting": // settings work at once, the save button is only for what the deck shows
                    try
                    {
                        var names = message.Text!.Split(',');
                        _store.Save(WithSettings(_store.Current, message.Config!.Settings, names));
                        if (_unsaved != null) _unsaved = WithSettings(_unsaved, message.Config!.Settings, names);
                        _hub.SetConfig(_store.Current);
                        if (names.Contains("mcp")) { _mcp.Run(Current.Settings.Mcp); SendMcp(); }
                    }
                    catch (Exception failure) { Log.Write($"Setting not saved: {failure.Message}"); Send(new { type = "error", id = 0, text = T("Nicht gespeichert: {0}", failure.Message) }); }
                    Answer(id, null);
                    break;
                case "save": Answer(id, Save()); break;
                case "deck": // another deck: what was changed for the last one is saved first
                    if (Save())
                    {
                        _engine?.DetachEditor();
                        _engine?.Watch(null, 0, null, null);
                        DeckRegistry.Chosen = message.Text;
                        _deck = DeckRegistry.Chosen;
                        SendConfig();
                        if (_live) AttachDeck(Config.DefaultPage);
                    }
                    Answer(id, null);
                    break;
#if DEVELOPER
                case "simulate": // a model that is not there, with the pages of the first start until it gets others
                    if (Save())
                    {
                        _engine?.DetachEditor();
                        _engine?.Watch(null, 0, null, null);
                        _deck = DeckRegistry.Chosen = Developer.Simulate(message.Text!, _store);
                        _hub.SetConfig(_store.Current);
                        SendConfig();
                    }
                    Answer(id, null);
                    break;
#endif
                case "deckColor": DeckRegistry.SetColor(message.Text!, message.Code!); SendDecks(); Answer(id, null); break;
                case "deckForget": DeckRegistry.Forget(message.Text!); if (_deck == message.Text) { _deck = DeckRegistry.Chosen; SendConfig(); } else SendDecks(); Answer(id, null); break;
                case "window":
                    if (message.Text == "min") WindowState = FormWindowState.Minimized;
                    else if (message.Text == "max") WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized;
                    else if (message.Text == "close") BeginInvoke(Close);
                    else if (message.Text?.StartsWith("chatedge") == true) _chat?.PullEdge(message.Text[8..]);
                    else if (message.Text?.StartsWith("edge") == true) PullEdge(message.Text[4..]);
                    else if (message.Text == "close-save") { if (Save()) BeginInvoke(Close); }
                    else if (message.Text == "close-drop") { _unsaved = null; BeginInvoke(Close); }
                    Answer(id, null);
                    break;
                case "chat": // On: the user asked for it, so it gets the focus
                    if (message.Text == "show") { _chat?.Appear(message.On); ChatMoved(); }
                    else if (message.Text == "pin") _chat?.Pin(message.On);
                    else HideChat();
                    Answer(id, null);
                    break;
                case "live":
                    _live = message.On;
                    if (_live) { Save(); AttachDeck(message.Page!); }
                    else { _engine?.DetachEditor(); _hub.SetConfig(_store.Current); }
                    Answer(id, null);
                    break;
                case "view":
                    (_viewPage, _viewSize) = (message.Page!, Math.Clamp(message.Size, 72, 600));
                    _preview.AttachEditor(_viewPage, _viewSize, frame => { if (!Mirrored(frame.Page)) OnFrame(frame); }, scene => { if (!Mirrored(scene.Page)) OnScene(scene); }, OnNavigate);
                    if (_live) AttachDeck(message.Page!);
                    Watch();
                    break;
                case "draw": _preview.Draw(message.Sketches!, Math.Clamp(message.Size, 40, 1200), drawn => Answer(id, drawn)); break;
                case "learned": Answer(id, Learned.Get($"{message.Page}/{message.Number}/{message.Text}")); break;
                case "learnedForget":
                    Learned.Forget($"{message.Page}/{message.Number}/{message.Text}");
                    _preview.ForgetRange(message.Page!, message.Number);
                    _engine?.ForgetRange(message.Page!, message.Number);
                    Answer(id, null);
                    break;
                case "leave": (Mirrored(message.Page!) ? _engine! : _preview).Leave(message.Page!, message.Number, message.On, leaves => Answer(id, leaves)); break;
                case "press": (message.Slot == null && Mirrored(message.Page!) ? _engine! : _preview).Press(message.Page!, message.Number, message.Slot, message.When!, message.Pretend); Answer(id, null); break;
                case "situations": Answer(id, await _preview.SituationsNow()); break;
                case "situationTry": Answer(id, await _preview.TrySituation(message.Code!)); break;
                case "actionTry": Answer(id, await _preview.TryAction(message.Text!, message.Code!)); break;
                case "actionRun":
                    try { await _preview.RunAction(message.Text!, message.Code!, at => OnWindowThread(() => Send(new { type = "step", at }))); Answer(id, new { error = (string?)null }); }
                    catch (Exception ex) { Answer(id, new { error = ex is ScriptException script ? script.Full : Sources.Explain(ex) }); }
                    break;
                case "places": Answer(id, await Weather.Search(message.Text ?? "")); break;
                case "apps": Answer(id, PageSelector.AppsWithIcons()); break;
                case "stopElgato": foreach (var elgato in System.Diagnostics.Process.GetProcessesByName("StreamDeck")) using (elgato) { try { elgato.CloseMainWindow(); if (!elgato.WaitForExit(3000)) elgato.Kill(); } catch (Exception failure) { Log.Write($"Elgato: {failure.Message}"); } } Answer(id, null); break;
                case "control": Answer(id, DeckRegistry.Simulated(_deck) ? "ok" : _engine?.Control ?? (DeckDevice.Connected().Exists(f => f.Serial == _deck) ? "busy" : "none")); break;
                case "app": await AppUpdate.Check(message.On); Answer(id, AppUpdate.State()); break;
                case "update":
                    var refused = await AppUpdate.Install((step, done, total) => Send(new { type = "updating", step, done, total }));
                    Answer(id, refused ?? "");
                    SendApp();
                    if (refused == null) BeginInvoke(Close); // the window of the setup goes on
                    break;
                case "updateStop": AppUpdate.Stop(); Answer(id, null); break;
                case "uninstall": AppUpdate.Uninstall(); Answer(id, null); break;
                case "appPage": if (Uri.TryCreate(message.Text, UriKind.Absolute, out var page) && page is { Scheme: "https", Host: "github.com" or "open-meteo.com" or "pawnio.eu" }) System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(page.ToString()) { UseShellExecute = true }); Answer(id, null); break;
                case "helper": Answer(id, HelperSetup.State(_main.Sensors)); break;
                case "helperDo": { var failed = await HelperSetup.Run(message.Text ?? ""); Answer(id, failed ?? ""); SendHelper(); break; }
                case "autostart": Autostart.Enabled = message.On; Answer(id, Autostart.Enabled); break;
                case "ai": // where the user is: "page" asks about the setup, else about the open block or action
                    var place = message.Place ?? "";
                    (_held, _worked) = (null, default); // the end of the last answer must not turn up in this one
                    Answer(id, message.When == "page" ? await _assistant.AskPage(Current, message.Text!, place.StartsWith("page:") ? place[5..] : Config.DefaultPage, message.On, message.Spoken, message.Model, _stopAi.Token)
                        : await _assistant.Ask(Current, message.Text!, message.Code!, message.When ?? "block", place, message.On, message.Spoken, message.Model, _stopAi.Token));
                    break;
                case "aiIdeas": { using var wait = new CancellationTokenSource(TimeSpan.FromSeconds(40)); Answer(id, await _assistant.Ideas(Current, message.When ?? "", message.Text ?? "", message.Code ?? "", wait.Token)); break; }
                case "aiAllow": _allowed?.TrySetResult(message.On); Answer(id, null); break;
                case "aiWent": _went?.TrySetResult(message.Text ?? ""); Answer(id, null); break;
                case "aiStop": StopAi(); Answer(id, null); break;
                case "aiReset": _assistant.Reset(); Conversations.Set(Conversations.One, null); Answer(id, null); break;
                case "talks": Answer(id, new { log = Conversations.All()[Conversations.One], used = Conversations.AllUsed()[Conversations.One] }); break;
                case "usage": Answer(id, Usage.Table()); break;
                case "talk": Conversations.Set(Conversations.One, message.Text); Answer(id, null); break;
                case "aiState": Answer(id, await AiState(message.Provider!, message.Address, message.Key)); break;
                case "speech": // a problem is an answer too, the page shows it where the user talks
                    try { using var late = new CancellationTokenSource(TimeSpan.FromSeconds(90)); var sound = Convert.FromBase64String(message.Text!); var said = await Speech.Write(Current.Settings, sound, late.Token); Log.Write($"Speech: {sound.Length / 48000.0:0.0} s gave {said.Length} characters"); _spent(new(0, 0, 0, Prices.Heard(Current.Settings.SpeechModel ?? "", sound.Length / 48000.0), Current.Settings.SpeechModel ?? "", "heard", Heard: sound.Length / 48000.0)); Answer(id, new { text = said }); }
                    catch (Exception problem) { Log.Write($"Speech failed: {problem.Message}"); Answer(id, new { error = Assistant.Explain(problem) }); }
                    break;
                case "liveOpen": _spoken.Open(Current.Settings, message.On, message.Key); Answer(id, null); break;
                case "liveSound": _spoken.Sound(message.Text!); Answer(id, null); break;
                case "liveEnd": _spoken.EndTurn(); Answer(id, null); break;
                case "liveSay": _spoken.Say(message.Number, message.Text!); Answer(id, null); break;
                case "liveMissed": Log.Write($"Live, speaking: only {message.Number} % of a sentence was said"); Answer(id, null); break;
                case "liveHush": _spoken.Hush(); Answer(id, null); break;
                case "liveClose": _spoken.Dispose(); Answer(id, null); break;
                case "voices": System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo("ms-settings:speech") { UseShellExecute = true }); Answer(id, null); break; // where Windows installs more voices
                case "say":
                    try
                    {
                        using var late = new CancellationTokenSource(TimeSpan.FromSeconds(60));
                        var audio = await Speech.Say(Current.Settings, message.Key!, message.Text!, late.Token);
                        var (reader, spoken) = (Speech.ReaderOf(Current.Settings), Prices.Mp3Seconds(audio));
                        _spent(new(0, 0, 0, Prices.Read(reader, message.Text!, spoken), reader, "voice", Spoken: spoken));
                        Answer(id, new { audio = Convert.ToBase64String(audio) });
                    }
                    catch (Exception problem) { Log.Write($"Voice: {problem.Message}"); Answer(id, new { error = Assistant.Explain(problem) }); }
                    break;
                case "copy": Clipboard.SetText(message.Text!); Answer(id, null); break;
                case "mcpCopy": Clipboard.SetText(McpServer.Token); Answer(id, null); break;
                case "mcpRenew": _mcp.RenewToken(); Answer(id, null); break;
                case "export":
                    var target = Program.Testing && message.Text != null ? message.Text : PickNew(T("Sicherung speichern"), $"Decky {DateTime.Now:yyyy-MM-dd}.deckbackup", $"{T("Sicherung")}|*.deckbackup");
                    if (target != null) Backup.Export(Current, target);
                    Answer(id, target != null);
                    break;
                case "import":
                    var source = Program.Testing && message.Text != null ? message.Text : Pick(T("Sicherung laden"), $"{T("Sicherung")}|*.deckbackup;*.zip|{T("Alle Dateien")}|*.*");
                    if (source == null) { Answer(id, null); break; }
                    try
                    {
                        var imported = Backup.Import(source);
                        _engine?.DetachEditor();
                        _unsaved = null;
                        _store.Save(imported);
                        _hub.SetConfig(imported);
                        _deck = DeckRegistry.Chosen;
                        SendDecks();
                        SendConfig();
                        if (_live) AttachDeck(Config.DefaultPage);
                        Answer(id, "");
                    }
                    catch (Exception failure) when (failure is IOException or InvalidDataException or UnauthorizedAccessException || failure.GetType().Name.Contains("Yaml"))
                    {
                        Log.Write($"Import: {failure.Message}");
                        Answer(id, T("Die Datei ließ sich nicht laden: {0}", failure.Message));
                    }
                    break;
                case "pickProgram": Answer(id, Pick(T("Programm wählen"), $"{T("Programme")}|*.exe;*.lnk;*.bat;*.cmd|{T("Alle Dateien")}|*.*")); break;
                case "pickFolder":
                    using (var ask = new FolderBrowserDialog { UseDescriptionForTitle = true, Description = T("Ordner wählen") }) Answer(id, ask.ShowDialog(this) == DialogResult.OK ? ask.SelectedPath : null);
                    break;
                case "pickImage":
                    var file = Pick(T("Bild wählen"), $"{T("Bilder")}|*.png;*.jpg;*.jpeg;*.bmp;*.gif");
                    Answer(id, file == null ? null : new { name = Renderer.ImportImage(file, message.Square), images = Renderer.ImageNames() });
                    break;
            }
        }
        catch (Exception ex)
        {
            Log.Write($"Editor: {ex}");
            Send(new { type = "error", id, text = ex.Message });
        }
    }

    void SendConfig()
    {
        _sensorCount = 0;
        _preview.SetConfig(_store.Current.ForDeck(_deck));
        if (_live) _hub.SetConfig(_store.Current);
        Send(new { type = "config", shown = _engine?.ShownPage, decks = DeckRegistry.List(), chosen = _deck, config = _store.Current.ForDeck(_deck), images = Renderer.ImageNames(), helper = HelperSetup.State(_main.Sensors), app = AppUpdate.State(), developer = Developer.Models, autostart = Autostart.Enabled, clock = Clock.System, signs = Hotkey.Signs });
        SendLibrary();
        SendMcp();
    }

    /// <summary>The built-in blocks. Their code depends on the sensors and the standard design.</summary>
    void SendLibrary() => Send(new { type = "library", library = Library.All(_store.Current.Pages.Concat(_store.Current.Decks.Values.SelectMany(d => d.Pages)).SelectMany(p => p.Keys.Values).Select(k => k.Block).Distinct()) });

    public void SendHelper() => OnWindowThread(() => Send(new { type = "helper", helper = HelperSetup.State(_main.Sensors) }));
    void SendMcp() => Send(new { type = "mcp", address = McpServer.Address, error = _mcp.Error });

    /// <summary>A change over MCP goes into the editor like any other. Null if the editor cannot take it yet, else whether the deck shows it already.</summary>
    public bool? Take(Proposal proposal)
    {
        if (!_ready) return null;
        Send(new { type = "change", proposal });
        return _live;
    }

    /// <summary>With live on the deck shows the page of the editor, and a key that opens a page opens it in the editor.</summary>
    void AttachDeck(string page) => _engine?.AttachEditor(page, _viewSize, frame => OnFrame(frame with { Revision = _revision }), OnScene, OnNavigate);
    /// <summary>While the deck shows the page the editor looks at, with the same setup, the editor gets the pictures of the deck: same moment, same state.</summary>
    bool Mirrored(string page) => _engine is { } deck && (_live || _unsaved == null || _same) && deck.ShownPage == page && !deck.Dark;
    void Watch() => _engine?.Watch(!_live && (_unsaved == null || _same) ? _viewPage : null, _viewSize, frame => OnFrame(frame with { Revision = _revision }), OnScene);
    void OnScene(Engine.Living scene) => OnWindowThread(() => Send(new { type = "scene", scene }));

    /// <summary>The decks the app knows, after one was plugged in or out.</summary>
    /// <summary>A setting changed in the tray menu: the editor takes it like its own, so what is not saved yet stays.</summary>
    /// <summary>Whether the editor works on this deck.</summary>
    public bool Shows(string? serial) => (serial ?? DeckRegistry.Main) == (_deck ?? DeckRegistry.Main);

    /// <summary>Another deck than the one in the editor got a new brightness. Edits that are not saved must not undo it.</summary>
    public void Brightened(string? serial, int percent)
    {
        if (_unsaved == null) return;
        if (DeckRegistry.IsMain(serial)) _unsaved.Settings.Brightness = percent;
        else if (_unsaved.Decks.GetValueOrDefault(serial!) is { } deck) deck.Brightness = percent;
    }

    public bool Setting(string name, object value) { if (!_ready) return false; OnWindowThread(() => Send(new { type = "setting", name, value })); return true; }
    public void SendApp() { if (_ready) OnWindowThread(() => Send(new { type = "app", app = AppUpdate.State(), helper = HelperSetup.State(_main.Sensors), autostart = Autostart.Enabled })); }
    /// <summary>A deck was plugged in or out. The first one ever takes over what was built without a deck.</summary>
    public void DecksChanged()
    {
        bool taken = _deck == null && DeckRegistry.Chosen != null;
        if (taken) _deck = DeckRegistry.Chosen;
        SendDecks();
        if (!_ready || _viewPage == null) return;
        if (_live) AttachDeck(_viewPage); // its engine may be new
        Watch();
    }
    /// <summary>The saved setup was changed for the deck and replaces what the editor has.</summary>
    public void Reload()
    {
        _unsaved = null;
        _deck ??= DeckRegistry.Chosen;
        if (_ready) SendConfig();
    }
    public void SendDecks() { if (_ready) Send(new { type = "decks", decks = DeckRegistry.List(), chosen = _deck }); }

    /// <summary>Asks in the panel whether the AI may read a source.</summary>
    Task<bool> MayRead(string source, string where)
    {
        _allowed = new TaskCompletionSource<bool>();
        OnWindowThread(() => Send(new { type = "aiAsk", source, where }));
        return _allowed.Task;
    }

    /// <summary>Decky goes somewhere in the app, the page does it and tells what is seen then.</summary>
    Task<string> Operate(JsonObject input)
    {
        _went = new TaskCompletionSource<string>();
        OnWindowThread(() => Send(new { type = "aiGo", input }));
        return _went.Task;
    }

    /// <summary>The lines of a spoken conversation, only open while the microphone is on or Decky speaks.</summary>
    readonly Live _spoken;
    /// <summary>Counts the dollars of talking, which has no tokens to show.</summary>
    readonly Action<Tokens> _spent;
    (string What, long At) _worked;
    (string What, string Detail, int Lines)? _held;
    /// <summary>Shows in the chat what the AI does. It tells with every word, so only some of it goes to the page.</summary>
    void Working(string what, string detail, int lines)
    {
        if (what == _worked.What && Environment.TickCount64 - _worked.At < 120) { _held = (what, detail, lines); return; }
        if (_held is { } held && held.What != what) OnWindowThread(() => Send(new { type = "aiWork", what = held.What, detail = held.Detail, lines = held.Lines })); // the end of what came before
        _held = null;
        _worked = (what, Environment.TickCount64);
        OnWindowThread(() => Send(new { type = "aiWork", what, detail, lines }));
    }

    void StopAi()
    {
        _held = null;
        _stopAi.Cancel();
        _stopAi = new CancellationTokenSource();
    }

    /// <summary>Whether the provider can be used and its models. Loading them also checks the key.</summary>
    /// <param name="key">A new key, empty to delete the saved one.</param>
    static async Task<object> AiState(string kind, string? address, string? key)
    {
        var provider = Provider.Of(kind, address);
        if (key != null)
        {
            Secrets.Set(provider.Secret, key);
            provider = provider with { Key = key == "" ? null : key };
        }
        List<string>? models = null;
        string? error = null;
        if (provider.Ready)
        {
            Prices.Refresh();
            try
            {
                using var late = new CancellationTokenSource(TimeSpan.FromSeconds(20));
                models = await provider.Models(late.Token);
            }
            catch (Exception e) { error = Assistant.Explain(e); }
        }
        return new { ready = provider.Ready, saved = provider.Key != null, models, error };
    }

    /// <summary>Called when the file was changed outside of the editor. The file wins.</summary>
    public void OnChangedOnDisk()
    {
        _unsaved = null;
        SendConfig();
    }

    /// <summary>A key on the deck opened another page.</summary>
    void OnNavigate(string page)
    {
        if (IsHandleCreated) BeginInvoke(() => Send(new { type = "page", page }));
    }

    /// <summary>Runs on the engine thread.</summary>
    void OnFrame(Engine.Frame frame)
    {
        var sensors = _main.Sensors.Available().ToArray();
        OnWindowThread(() =>
        {
            if (sensors.Length != _sensorCount)
            {
                _sensorCount = sensors.Length;
                Send(new { type = "sensors", sensors });
                SendLibrary();
            }
            Send(new { type = "frame", frame });
        });
    }

    void Answer(int id, object? result) => OnWindowThread(() => Send(new { type = "answer", id, result }));

    void OnWindowThread(Action action)
    {
        try { BeginInvoke(action); }
        catch (InvalidOperationException) { } // the window was just closed
    }

    void Send(object message)
    {
        if (!IsDisposed && _view.CoreWebView2 != null) _view.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(message, Json));
    }

    string? PickNew(string title, string name, string filter)
    {
        using var dialog = new SaveFileDialog { Title = title, FileName = name, Filter = filter, InitialDirectory = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments) };
        return dialog.ShowDialog(this) == DialogResult.OK ? dialog.FileName : null;
    }

    string? Pick(string title, string filter)
    {
        using var dialog = new OpenFileDialog { Title = title, Filter = filter, DereferenceLinks = false };
        return dialog.ShowDialog(this) == DialogResult.OK ? dialog.FileName : null;
    }

    /// <summary>A copy of a config with some settings as the editor has them, for the deck the editor shows.</summary>
    Config WithSettings(Config target, Settings from, string[] names)
    {
        var whole = Config.Parse(target.ToYaml());
        var view = whole.ForDeck(_deck);
        var given = JsonSerializer.SerializeToNode(from, Json)!.AsObject();
        var mine = JsonSerializer.SerializeToNode(view.Settings, Json)!.AsObject();
        foreach (var name in names)
            if (given[name] is { } value) mine[name] = value.DeepClone(); else mine.Remove(name);
        view.Settings = mine.Deserialize<Settings>(Json)!;
        return view.FromDeck(_deck, whole);
    }

    /// <summary>Saves the changes and shows them on the deck.</summary>
    bool Save()
    {
        if (_unsaved == null) return true;
        try
        {
            _store.Save(_unsaved);
            _unsaved = null;
            _hub.SetConfig(_store.Current);
            Watch();
            return true;
        }
        catch (Exception e)
        {
            Log.Write($"Save failed: {e.Message}");
            Send(new { type = "error", id = 0, text = T("Nicht gespeichert: {0}", e.Message) });
            return false;
        }
    }

    // ---- The window of Decky, see ChatWindow

    ChatWindow? _chat;
    CoreWebView2Environment? _environment;
    Rectangle? _before, _made; // the window before it made room for Decky, and after it
    /// <summary>The screens without the task bar. Tests pretend to have one far away.</summary>
    public static Rectangle[] Areas => Program.Testing ? [new(-5000, -5000, 1800, 1000)] : [.. Screen.AllScreens.Select(s => s.WorkingArea)];
    public Rectangle Area => Areas.MaxBy(a => { var both = Rectangle.Intersect(a, Bounds); return both.Width * both.Height; });
    bool Maximized => WindowState == FormWindowState.Maximized;
    /// <summary>What the user sees of this window, next to which Decky sits.</summary>
    public Rectangle Place => Maximized ? Area with { Width = Area.Width - _room } : Seen;
    int _room; // what Decky needs at the right

    /// <summary>Makes the window narrower or moves it to the left, so Decky has room at its right. Its old place comes back with GiveRoom.</summary>
    public void MakeRoom(int width)
    {
        _room = width;
        if (Maximized) { Stretch(Place); return; }
        if (WindowState != FormWindowState.Normal) return;
        var (seen, area) = (Seen, Area);
        int over = seen.Right + width - area.Right;
        if (over <= 0 ) return;
        var after = seen with { X = Math.Max(area.X, seen.X - over) };
        after.Width = Math.Max(MinimumSize.Width, Math.Min(seen.Width, area.Right - width - after.X));
        if (_made != seen) _before = seen;
        Seen = after;
        _made = Seen;
    }
    /// <summary>Decky is gone from the edge.</summary>
    public void GiveRoom()
    {
        _room = 0;
        if (Maximized) Stretch(Area);
        else if (_before is { } before && _made == Seen) Seen = before;
        _before = _made = null;
    }
    public void ChatMoved() => Send(new { type = "chat", open = _chat is { Visible: true }, pinned = _chat is { Docked: true } });
    public void HideChat()
    {
        if (_chat == null) return;
        _chat.Hide();
        GiveRoom();
        ChatMoved();
    }
    public void SetIcon(Icon icon) { Icon = icon; if (_chat != null) _chat.Icon = icon; SendIcon(); }
    /// <summary>The title bar of the page shows the same picture as the taskbar and the tray.</summary>
    void SendIcon() { if (_ready) OnWindowThread(() => Send(new { type = "icon", text = Path.GetFileName(Program.IconFile("png")) })); }
    void CloseChat() { var chat = _chat; _chat = null; chat?.Dispose(); }

    /// <summary>The page opens the window of Decky. Nothing else may open one.</summary>
    async void OnNewWindow(object? sender, CoreWebView2NewWindowRequestedEventArgs ask)
    {
        ask.Handled = true;
        if (!Uri.TryCreate(ask.Uri, UriKind.Absolute, out var page) || page.Host != "deck.example" || page.AbsolutePath != "/chat.html") return;
        using var later = ask.GetDeferral();
        try
        {
            CloseChat();
            _chat = new ChatWindow(this);
            await _chat.Prepare(_environment!, SetUp);
            _chat.UseDark(_dark);
            ask.NewWindow = _chat.Web;
        }
        catch (Exception e) { Log.Write($"Decky's window: {e}"); CloseChat(); }
    }
    void SetUp(CoreWebView2 web)
    {
        web.Settings.AreDefaultContextMenusEnabled = false;
        web.Settings.AreBrowserAcceleratorKeysEnabled = false;
        web.Settings.AreDevToolsEnabled = Program.Testing;
        web.Settings.IsGeneralAutofillEnabled = web.Settings.IsPasswordAutosaveEnabled = web.Settings.IsStatusBarEnabled = false;
        web.NavigationStarting += (_, go) => { if (!go.Uri.StartsWith("https://deck.example/")) go.Cancel = true; }; // the window never shows anything but the pages of the app
        web.Settings.IsNonClientRegionSupportEnabled = true; // the page's own title bar moves the window
        web.SetVirtualHostNameToFolderMapping("deck.example", Path.Combine(AppContext.BaseDirectory, "editor"), CoreWebView2HostResourceAccessKind.Deny);
        web.NewWindowRequested += OnNewWindow;
    }

    protected override void OnMove(EventArgs e) { base.OnMove(e); Follow(); }
    protected override void OnVisibleChanged(EventArgs e)
    {
        base.OnVisibleChanged(e);
        if (_chat == null) return;
        if (!Visible) { _chatWaits = _chat.Visible; _chat.Hide(); } else if (_chatWaits) { _chatWaits = false; _chat.Appear(false); }
    }
    bool _chatWaits, _following;
    void Follow()
    {
        if (_chat is not { Visible: true, Docked: true } || _following) return;
        _following = true; // making room moves this window again
        try { if (Maximized) Stretch(Place); _chat.Follow(); } finally { _following = false; }
    }

    // ---- Own title bar

    protected override void WndProc(ref System.Windows.Forms.Message m)
    {
        if (m.Msg == 0x232 && _chat is { Visible: true, Docked: true }) { MakeRoom(_chat.Room); Follow(); } // WM_EXITSIZEMOVE
        if (m.Msg == 0x319 && ((int)((long)m.LParam >> 16) & 0xFFF) is (1 or 2) && _view.CoreWebView2 != null) // WM_APPCOMMAND: the back and forward buttons of a mouse on the title bar, or sent by its program
        {
            Send(new { type = "nav", step = ((int)((long)m.LParam >> 16) & 0xFFF) == 1 ? -1 : 1 });
            m.Result = 1;
            return;
        }
        base.WndProc(ref m);
    }

    protected override void OnResize(EventArgs e)
    {
        base.OnResize(e);
        if (_view.CoreWebView2 != null) Send(new { type = "maximized", on = Maximized });
        Follow();
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (_failed) { base.OnFormClosing(e); return; } // the page cannot ask any more
        if (e.CloseReason == CloseReason.UserClosing && _store.Current.Settings.HideOnClose)
        {
            e.Cancel = true; // the editor keeps its state and comes back from the tray
            Hide();
            base.OnFormClosing(e);
            return;
        }
        if (_unsaved != null && e.CloseReason == CloseReason.UserClosing && _view.CoreWebView2 != null)
        {
            e.Cancel = true; // the page asks in its own look, then closes again with an answer
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            Activate();
            Send(new { type = "closing" });
        }
        base.OnFormClosing(e);
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        _late.Dispose();
        _spoken.Dispose();
        CloseChat();
        _main.Sensors.HelperChanged -= SendHelper;
        StopAi();
        Save(); // without asking only when Windows shuts down
        _preview.DetachEditor();
        _preview.Dispose();
        _engine?.DetachEditor();
        _hub.SetConfig(_store.Current);
        base.OnFormClosed(e);
    }
}
