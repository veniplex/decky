using System.Runtime.InteropServices;

namespace DeckApp;

/// <summary>Volume of the standard output device, and the switch of the standard microphone.</summary>
static class Volume
{
    /// <summary>Percent and mute, or null without an output device.</summary>
    public static (int Percent, bool Muted)? Read()
    {
        try
        {
            var volume = Kept(ref _level);
            volume.GetMasterVolumeLevelScalar(out float level);
            volume.GetMute(out bool muted);
            return ((int)Math.Round(level * 100), muted);
        }
        catch (COMException) { Drop(ref _level); return null; }
    }

    /// <summary>How loud the PC plays at this moment, 0 to 1.</summary>
    public static double Peak()
    {
        try
        {
            Kept(ref _meter).GetPeakValue(out float peak);
            return peak;
        }
        catch (COMException) { Drop(ref _meter); return 0; }
    }

    // The engines ask many times a second, and finding the device takes much longer than the question. So each keeps it for two seconds.
    [ThreadStatic] static (IAudioEndpointVolume? Part, long Until) _level;
    [ThreadStatic] static (IAudioMeterInformation? Part, long Until) _meter;
    static TPart Kept<TPart>(ref (TPart? Part, long Until) kept) where TPart : class
    {
        if (kept.Part != null && Environment.TickCount64 < kept.Until) return kept.Part;
        Drop(ref kept);
        var part = Open<TPart>(0, 1);
        kept = (part, Environment.TickCount64 + 2000);
        return part;
    }
    static void Drop<TPart>(ref (TPart? Part, long Until) kept) where TPart : class { if (kept.Part != null) Marshal.ReleaseComObject(kept.Part); kept = default; }

    /// <summary>"mute" toggles, "+4" and "-4" change the volume, "40" sets it.
    /// Changes go to Windows as volume keys, like those of a keyboard, so that it shows its volume display. One key press is 2 percent.</summary>
    public static void Change(string change)
    {
        if (change == "mute") { Key(8, "VolumeMute"); return; }
        if (!int.TryParse(change, out int percent)) throw new FormatException($"Unknown volume '{change}'");
        if (change[0] is '+' or '-')
        {
            for (int i = 0; i < Math.Max(1, Math.Abs(percent) / 2); i++) { if (percent > 0) Key(10, "VolumeUp"); else Key(9, "VolumeDown"); }
            return;
        }
        Use<IAudioEndpointVolume, int>(volume => { volume.SetMasterVolumeLevelScalar(Math.Clamp(percent / 100f, 0, 1), 0); return 0; });
    }

    /// <summary>Tells the taskbar that a volume key was pressed. A key press sent to the program in front is slower, and Windows drops it while a program with more rights is in front, such as the Task Manager.</summary>
    /// <param name="command">APPCOMMAND_VOLUME_MUTE, _DOWN or _UP.</param>
    static void Key(int command, string key)
    {
        nint shell = FindWindow("Shell_TrayWnd", null);
        if (shell == 0 || SendMessageTimeout(shell, 0x319, shell, command << 16, 2, 1000, out _) == 0) Hotkey.Send(key); // WM_APPCOMMAND
    }
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern nint FindWindow(string type, string? title);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern nint SendMessageTimeout(nint window, uint message, nint w, nint l, uint flags, uint wait, out nint result);

    /// <summary>How loud the microphone is in percent and whether Windows has switched it off for all programs, or null without one.</summary>
    public static (int Percent, bool Off)? Microphone()
    {
        try { return Use<IAudioEndpointVolume, (int, bool)>(mic => { mic.GetMasterVolumeLevelScalar(out float level); mic.GetMute(out bool off); return ((int)Math.Round(level * 100), off); }, 1, 0); }
        catch (COMException) { return null; }
    }

    /// <summary>"toggle", "on" or "off", "+4" and "-4" to change its volume, "40" to set it. Programs take the usual microphone or the one for calls, so both are switched.</summary>
    public static void SwitchMicrophone(string how)
    {
        lock (Switching)
        {
            if (int.TryParse(how, out int percent))
            {
                float level = Math.Clamp((how[0] is '+' or '-' ? Microphone()?.Percent ?? 0 : 0) + percent, 0, 100) / 100f;
                foreach (int role in (int[])[0, 2]) Use<IAudioEndpointVolume, int>(mic => { mic.SetMasterVolumeLevelScalar(level, 0); return 0; }, 1, role);
                return;
            }
            bool off = how switch { "on" => false, "off" => true, _ => !(Microphone()?.Off ?? throw new InvalidOperationException(T("Windows findet kein Mikrofon."))) };
            foreach (int role in (int[])[0, 2]) Use<IAudioEndpointVolume, int>(mic => { mic.SetMute(off, 0); return 0; }, 1, role);
        }
    }
    /// <summary>Two quick presses switch twice, one after the other.</summary>
    static readonly Lock Switching = new();

    /// <param name="flow">0 is sound that goes out, 1 sound that comes in.</param>
    static T Use<TPart, T>(Func<TPart, T> action, int flow = 0, int role = 1)
    {
        var part = Open<TPart>(flow, role);
        try { return action(part); }
        finally { Marshal.ReleaseComObject(part!); }
    }

    static TPart Open<TPart>(int flow, int role)
    {
        var devices = (IMMDeviceEnumerator)new MMDeviceEnumerator();
        Marshal.ThrowExceptionForHR(devices.GetDefaultAudioEndpoint(flow, role, out var device)); // role 0: usual, 1: multimedia, 2: calls
        var id = typeof(TPart).GUID;
        try { Marshal.ThrowExceptionForHR(device.Activate(ref id, 1, 0, out var part)); return (TPart)part; }
        finally
        {
            Marshal.ReleaseComObject(device);
            Marshal.ReleaseComObject(devices);
        }
    }

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator;

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator
    {
        void EnumAudioEndpoints();
        [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice device);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice
    {
        [PreserveSig] int Activate(ref Guid id, int context, nint parameters, [MarshalAs(UnmanagedType.IUnknown)] out object instance);
    }

    [ComImport, Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioMeterInformation
    {
        void GetPeakValue(out float peak);
    }

    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioEndpointVolume
    {
        void RegisterControlChangeNotify();
        void UnregisterControlChangeNotify();
        void GetChannelCount();
        void SetMasterVolumeLevel();
        void SetMasterVolumeLevelScalar(float level, nint context);
        void GetMasterVolumeLevel();
        void GetMasterVolumeLevelScalar(out float level);
        void SetChannelVolumeLevel();
        void SetChannelVolumeLevelScalar();
        void GetChannelVolumeLevel();
        void GetChannelVolumeLevelScalar();
        void SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, nint context);
        void GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
    }
}
