using System.Runtime.InteropServices;

namespace DeckApp;

/// <summary>Tells when the PC goes to sleep and wakes up. Windows waits a moment for the handler before it sleeps.</summary>
static class PowerState
{
    delegate uint Callback(nint context, uint type, nint setting);
    static readonly Callback Handler = OnChange; // must not be collected
    static Action<bool>? _changed;

    /// <param name="changed">Gets true before the PC sleeps and false afterwards.</param>
    public static void Watch(Action<bool> changed)
    {
        _changed = changed;
        var subscription = new Subscription { Callback = Marshal.GetFunctionPointerForDelegate(Handler) };
        uint error = PowerRegisterSuspendResumeNotification(2, ref subscription, out _); // DEVICE_NOTIFY_CALLBACK
        if (error != 0) Log.Write($"No sleep notifications: {error}");
    }

    /// <summary>Windows slows down programs without a window to save power. A press on the deck has to work at once.</summary>
    public static void StayAwake()
    {
        var state = new Throttling { Version = 1, Control = 1 | 4, State = 0 }; // no slower CPU, and timers as exact as asked for
        if (!SetProcessInformation(-1, 4, ref state, Marshal.SizeOf<Throttling>())) Log.Write($"Power throttling stays on: {Marshal.GetLastPInvokeError()}");
    }

    static uint OnChange(nint context, uint type, nint setting)
    {
        try { if (type is 4 or 7 or 18) _changed?.Invoke(type == 4); } // suspend, resume by the user, resume
        catch (Exception e) { Log.Write($"Sleep: {e.Message}"); }
        return 0;
    }

    [StructLayout(LayoutKind.Sequential)] struct Throttling { public uint Version, Control, State; }
    [DllImport("kernel32", SetLastError = true)] static extern bool SetProcessInformation(nint process, int kind, ref Throttling state, int size);
    [StructLayout(LayoutKind.Sequential)] struct Subscription { public nint Callback, Context; }
    [DllImport("powrprof")] static extern uint PowerRegisterSuspendResumeNotification(uint flags, ref Subscription recipient, out nint handle);
}
