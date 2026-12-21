using System.Diagnostics;

namespace DeckApp;

/// <summary>
/// Toggles mute and deafen with global Discord keybinds and remembers the result. Discord does not report its state
/// without its own login, so a change made inside Discord is not seen. Undo corrects the remembered state.
/// </summary>
sealed class Discord
{
    /// <summary>Must be set as global keybinds in Discord, unless a step has its own. Normal keyboards do not have these keys.</summary>
    static readonly Dictionary<string, string> Shortcuts = new() { ["mute"] = "F13", ["deafen"] = "F14" };
    static readonly string StateFile = Path.Combine(ConfigStore.Folder, "discord-state.txt");

    sealed record State(bool Muted, bool Deafened);
    volatile State _state = new(false, false);
    State? _previous;

    public Discord()
    {
        try { if (File.ReadAllText(StateFile).Split(' ') is [var muted, var deafened]) _state = new(muted == "1", deafened == "1"); }
        catch (IOException) { } // first start
    }

    public static bool IsAction(string name) => Shortcuts.ContainsKey(name);

    /// <summary>Deafening also silences the microphone.</summary>
    public bool IsOn(string action) => _state is var s && (s.Deafened || action == "mute" && s.Muted);

    /// <param name="keys">The shortcut, if it is not the usual one.</param>
    public void Toggle(string action, string? keys = null)
    {
        lock (_toggling) Switch(action, keys);
    }
    readonly Lock _toggling = new();

    void Switch(string action, string? keys)
    {
        var processes = Process.GetProcesses();
        bool running = processes.Any(p => p.ProcessName.StartsWith("Discord", StringComparison.OrdinalIgnoreCase));
        foreach (var process in processes) process.Dispose();
        _previous = null;
        if (!running) throw new InvalidOperationException("Discord is not running");
        Hotkey.Send(keys ?? Shortcuts[action]);
        var old = _state;
        Set(action == "deafen" ? old with { Deafened = !old.Deafened }
            : old.Deafened ? new(false, false) // Discord turns both off when unmuting
            : old with { Muted = !old.Muted });
        _previous = old;
    }

    /// <summary>Goes back to the state before the last toggle without telling Discord.</summary>
    public void Undo()
    {
        if (_previous == null) return;
        Set(_previous);
        _previous = null;
    }

    void Set(State state)
    {
        _state = state;
        File.WriteAllText(StateFile, $"{(state.Muted ? 1 : 0)} {(state.Deafened ? 1 : 0)}");
    }
}
