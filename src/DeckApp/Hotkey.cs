using System.ComponentModel;
using System.Runtime.InteropServices;

namespace DeckApp;

/// <summary>Sends a keyboard shortcut such as "F13" or "Ctrl+Shift+M".</summary>
static class Hotkey
{
    public static void Send(string shortcut) => Send(Parse(shortcut));
    public static void Send(ushort[] keys)
    {
        Send(keys, 0);
        Thread.Sleep(50); // some apps miss shorter presses
        Send(keys.Reverse(), KeyUp);
    }

    /// <summary>Several shortcuts with commas between them.</summary>
    public static List<ushort[]> List(string shortcuts) => shortcuts.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).Select(Parse).ToList() is { Count: > 0 } list ? list : throw new FormatException($"No key in '{shortcuts}'");

    /// <summary>Presses the keys one after the other and lets go of all of them after some seconds, or with 0 once the key on the deck is let go.</summary>
    public static async Task Hold(List<ushort[]> shortcuts, double seconds, Func<bool>? pressed)
    {
        var keys = shortcuts.SelectMany(k => k).Distinct().ToArray();
        var end = DateTime.UtcNow.AddSeconds(seconds > 0 ? Math.Min(seconds, 3600) : 600);
        try
        {
            foreach (var key in keys) { Send([key], 0); await Task.Delay(20); }
            await Task.Delay(50);
            while (DateTime.UtcNow < end && (seconds > 0 || pressed?.Invoke() == true)) await Task.Delay(15);
        }
        finally { Send(keys.Reverse(), KeyUp); }
    }

    /// <summary>Types a text, whatever the keyboard layout is.</summary>
    public static async Task Type(string text)
    {
        foreach (var part in text.Replace("\r\n", "\n").Chunk(20))
        {
            var inputs = part.SelectMany(c => c is '\n' or '\t'
                ? new[] { Virtual(c == '\n' ? Keys.Enter : Keys.Tab, 0), Virtual(c == '\n' ? Keys.Enter : Keys.Tab, KeyUp) }
                : [new Input { Type = 1, Scan = c, Flags = 4 }, new Input { Type = 1, Scan = c, Flags = 4 | KeyUp }]).ToArray();
            if (SendInput((uint)inputs.Length, inputs, Marshal.SizeOf<Input>()) != inputs.Length) throw new Win32Exception();
            await Task.Delay(10);
        }
    }
    static Input Virtual(Keys key, uint flags) => new() { Type = 1, Key = (ushort)key, Scan = (ushort)MapVirtualKey((uint)key, 0), Flags = flags };

    /// <summary>What is on the keys for signs with the keyboard layout in use, for the list in the editor.</summary>
    public static Dictionary<string, string> Signs => new[] { "Oem1", "Oemplus", "Oemcomma", "OemMinus", "OemPeriod", "Oem2", "Oem3", "Oem4", "Oem5", "Oem6", "Oem7", "Oem8", "Oem102" }
        .Select(name => (name, sign: (char)(MapVirtualKey((uint)Enum.Parse<Keys>(name), 2) & 0xFFFF))).Where(x => x.sign > ' ').ToDictionary(x => x.name, x => x.sign.ToString().ToUpperInvariant());

    /// <summary>Throws when the shortcut contains an unknown key.</summary>
    public static ushort[] Parse(string shortcut) => shortcut.Split('+', StringSplitOptions.TrimEntries).Select(name => name.ToLowerInvariant() switch
    {
        "ctrl" or "strg" => (ushort)Keys.ControlKey,
        "shift" or "umschalt" => (ushort)Keys.ShiftKey,
        "alt" => (ushort)Keys.Menu,
        "win" => (ushort)Keys.LWin,
        [>= '0' and <= '9' and var digit] => (ushort)digit,
        _ when !name.All(char.IsDigit) && Enum.TryParse<Keys>(name, true, out var key) && key is > 0 and <= Keys.OemClear => (ushort)key,
        _ => throw new FormatException($"Unknown key '{name}' in '{shortcut}'"),
    }).ToArray();

    static void Send(IEnumerable<ushort> keys, uint flags)
    {
        var inputs = keys.Select(key => new Input
        {
            Type = 1,
            Key = key,
            Scan = (ushort)MapVirtualKey(key, 0),
            Flags = flags,
        }).ToArray();
        if (SendInput((uint)inputs.Length, inputs, Marshal.SizeOf<Input>()) != inputs.Length) throw new Win32Exception();
    }

    const uint KeyUp = 2;

    // INPUT with the KEYBDINPUT member of its union, 64-bit layout.
    [StructLayout(LayoutKind.Explicit, Size = 40)]
    struct Input
    {
        [FieldOffset(0)] public uint Type;
        [FieldOffset(8)] public ushort Key;
        [FieldOffset(10)] public ushort Scan;
        [FieldOffset(12)] public uint Flags;
    }

    [DllImport("user32", SetLastError = true)] static extern uint SendInput(uint count, Input[] inputs, int size);
    [DllImport("user32")] static extern uint MapVirtualKey(uint code, uint mapType);
}
