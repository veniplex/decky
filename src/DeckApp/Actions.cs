using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace DeckApp;

/// <summary>Runs the steps of a key one after the other.</summary>
/// <param name="tell">Shows a title and a text to the user.</param>
/// <param name="brighten">Changes the brightness of the deck.</param>
/// <param name="look">The config and what the PC does right now.</param>
sealed partial class Actions(Discord discord, Sensors sensors, Action<string> showPage, Func<Task<(Config, SceneState)>> look, Action<string, string> tell, Action<string> brighten)
{
    /// <summary>
    /// open (program, file or address, option args), focus and close (a program), script (its code, option shell), request (calls a web address),
    /// keys, sequence (shortcuts one after the other, option pause in ms), hold (option seconds, else as long as the key on the deck), type (a text), click,
    /// discord (mute or deafen, option keys for another shortcut than F13 and F14), page, volume, mic (toggle, on, off, or like volume), brightness (of the deck: toggle for dark and back, or like volume), media, wait (seconds), timer (seconds or stop, option text), notify (a text), power, run (an own action),
    /// only (goes on only in a situation, option is), repeat (everything before it, how often in all).
    /// </summary>
    public static readonly string[] Kinds = ["open", "focus", "close", "script", "request", "keys", "sequence", "hold", "type", "click", "discord", "page", "volume", "mic", "brightness", "media", "wait", "timer", "notify", "power", "only", "repeat", "run"];
    static string? Option(Step step, string name) => step.Options?.GetValueOrDefault(name) is { ValueKind: not (JsonValueKind.Undefined or JsonValueKind.Null) } x ? x.ToString() : null;
    static double Number(string? text, double otherwise) => double.TryParse(text?.Replace(',', '.'), CultureInfo.InvariantCulture, out var x) && double.IsFinite(x) ? x : otherwise;

    /// <summary>Timers that run, by their text.</summary>
    readonly System.Collections.Concurrent.ConcurrentDictionary<string, CancellationTokenSource> _timers = new();
    /// <summary>What own actions remember until the app ends, as JSON.</summary>
    readonly System.Collections.Concurrent.ConcurrentDictionary<string, string> _memory = new();
    public string MemoryOf(string id) => _memory.GetValueOrDefault(id, "{}");

    /// <summary>Throws when a step cannot work.</summary>
    public static void Check(Step step)
    {
        var with = step.With ?? "";
        if (!Kinds.Contains(step.Do)) throw new ScriptException(T("Die Aktion „{0}“ gibt es nicht.", step.Do), 0);
        if (with == "") throw new ScriptException(T("Bei einem Schritt fehlt noch eine Angabe ({0}).", step.Do), 0);
        bool ok = step.Do switch
        {
            "discord" => Discord.IsAction(with) && Option(step, "keys") != "",
            "media" => with is "play" or "next" or "previous",
            "volume" => with == "mute" || Level().IsMatch(with),
            "mic" => with is "toggle" or "on" or "off" || Level().IsMatch(with),
            "brightness" => with == "toggle" || Level().IsMatch(with),
            "click" => Mouse.Kinds.Contains(with),
            "power" => Power.Kinds.Contains(with),
            "script" => Scripts.Shells.Contains(Option(step, "shell") ?? "powershell"),
            "timer" => with == "stop" || Number(with, -1) is >= 0 and <= 86400,
            "repeat" => Number(with, 0) is >= 1 and <= 1000,
            "wait" => double.TryParse(with.Replace(',', '.'), CultureInfo.InvariantCulture, out _),
            "request" => with.StartsWith("http://") || with.StartsWith("https://"),
            _ => true,
        };
        if (!ok) throw new ScriptException(T("{0}('{1}') geht nicht.", step.Do, with), 0);
        if (step.Do == "discord") with = Option(step, "keys") ?? "F13";
        if (step.Do is not ("keys" or "sequence" or "hold" or "discord")) return;
        try { if (step.Do is "keys" or "discord") Hotkey.Parse(with); else Hotkey.List(with); }
        catch (FormatException e) { throw new ScriptException(e.Message, 0); }
    }
    [GeneratedRegex(@"^([+-]\d{1,2}|\d{1,2}|100)$")] private static partial Regex Level();

    /// <param name="depth">How many own actions this one is inside of.</param>
    /// <param name="pressed">Whether the key on the deck is still down.</param>
    /// <param name="at">Hears which step begins, and the number of steps once all are done.</param>
    public async Task Run(List<Step> steps, int depth = 0, Func<bool>? pressed = null, Action<int>? at = null)
    {
        var rounds = new int[steps.Count];
        for (int i = 0; i < steps.Count; i++)
        {
            var step = steps[i];
            at?.Invoke(i);
            Check(step);
            var with = step.With!;
            switch (step.Do)
            {
                case "open": Process.Start(new ProcessStartInfo(Environment.ExpandEnvironmentVariables(with)) { UseShellExecute = true, Arguments = Environment.ExpandEnvironmentVariables(Option(step, "args") ?? "") })?.Dispose(); break;
                case "focus": Programs.Focus(with); break;
                case "close": Programs.Close(with); break;
                case "script": await Scripts.Run(with, Option(step, "shell") ?? "powershell"); break;
                case "sequence":
                    foreach (var keys in Hotkey.List(with))
                    {
                        Hotkey.Send(keys);
                        await Task.Delay((int)Math.Clamp(Number(Option(step, "pause"), 50), 0, 60000));
                    }
                    break;
                case "hold": await Hotkey.Hold(Hotkey.List(with), Number(Option(step, "seconds"), 0), pressed); break;
                case "type": await Hotkey.Type(with); break;
                case "click": Mouse.Do(with); break;
                case "power": Power.Do(with); break;
                case "notify": tell("Decky", with); break;
                case "timer": // the steps after it go on at once
                    var (seconds, text) = (Number(with, 0), Option(step, "text") is { Length: > 0 } own ? own : T("Der Timer ist abgelaufen."));
                    if (with == "stop") { if (_timers.TryRemove(text, out var running)) running.Cancel(); break; }
                    var stop = _timers[text] = new CancellationTokenSource(); // only the last one with a text can be stopped
                    _ = Task.Run(async () =>
                    {
                        try { await Task.Delay(TimeSpan.FromSeconds(seconds), stop.Token); } catch (OperationCanceledException) { return; }
                        _timers.TryRemove(new(text, stop));
                        System.Media.SystemSounds.Exclamation.Play();
                        tell("Timer", text);
                    });
                    break;
                case "only":
                    var (_, pc) = await look();
                    bool wanted = Option(step, "is")?.ToLowerInvariant() != "false";
                    if ((pc.Situations.Contains(with) || pc.SituationNames.Contains(with)) != wanted) return;
                    break;
                case "repeat":
                    if (++rounds[i] < Number(with, 1)) { await Task.Delay(10); for (int j = 0; j < i; j++) rounds[j] = 0; i = -1; }
                    else rounds[i] = 0;
                    break;
                case "request": await SourceReader.Request(with, step.Options); break;
                case "keys": Hotkey.Send(with); break;
                case "discord": discord.Toggle(with, Option(step, "keys")); break;
                case "page": showPage(with); break;
                case "volume": Volume.Change(with); break;
                case "mic": Volume.SwitchMicrophone(with); break;
                case "brightness": brighten(with); break;
                case "media": Hotkey.Send(with switch { "next" => "MediaNextTrack", "previous" => "MediaPreviousTrack", _ => "MediaPlayPause" }); break;
                case "wait": await Task.Delay(TimeSpan.FromSeconds(Math.Clamp(double.Parse(with.Replace(',', '.'), CultureInfo.InvariantCulture), 0, 86400))); break;
                case "run":
                    var (config, _) = await look();
                    await RunCode(with, config.Actions.Find(a => a.Id == with)?.Code ?? throw new InvalidDataException(T("Diese eigene Aktion gibt es nicht mehr.")), step.Options, depth + 1, pressed);
                    break;
            }
        }
        at?.Invoke(steps.Count);
    }

    public async Task RunCode(string id, string code, Dictionary<string, JsonElement>? options, int depth = 0, Func<bool>? pressed = null, Action<int>? at = null)
    {
        if (depth > 5) throw new InvalidDataException(T("Die eigenen Aktionen rufen sich gegenseitig auf."));
        var (_, pc) = await look();
        var (steps, memory) = await Task.Run(() => ActionScript.Steps(code, options == null ? "" : JsonSerializer.Serialize(options), MemoryOf(id), pc, sensors));
        _memory[id] = memory;
        await Run(steps, depth, pressed, at);
    }
}
