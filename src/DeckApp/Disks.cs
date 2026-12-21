using System.Runtime.InteropServices;

namespace DeckApp;

/// <summary>How much Windows reads from and writes to the drives, from its own performance counters. Needs no rights and no helper.</summary>
sealed class Disks : IDisposable
{
    readonly nint _query;
    readonly Dictionary<string, nint> _counters = [];

    public Disks()
    {
        if (PdhOpenQuery(null, 0, out _query) != 0) return;
        foreach (var (id, counter) in Wanted()) if (PdhAddEnglishCounter(_query, counter, 0, out var handle) == 0) _counters[id] = handle;
        PdhCollectQueryData(_query); // a speed needs two readings
    }

    static IEnumerable<(string Id, string Counter)> Wanted()
    {
        foreach (var (id, part) in Letters().Select(l => ($"disk:{l}:", $@"\LogicalDisk({l}:)\")).Prepend(("disk.", @"\PhysicalDisk(_Total)\")))
        {
            yield return (id + "read", part + "Disk Read Bytes/sec");
            yield return (id + "write", part + "Disk Write Bytes/sec");
            yield return (id + "load", part + "% Idle Time");
        }
    }

    /// <summary>The letters of the built-in drives.</summary>
    public static IEnumerable<char> Letters() => DriveInfo.GetDrives().Where(d => d.DriveType == DriveType.Fixed).Select(d => d.Name[0]);

    /// <summary>MB a second since the last reading, and how busy in percent.</summary>
    public IEnumerable<(string Id, double Value)> Read()
    {
        if (_counters.Count == 0 || PdhCollectQueryData(_query) != 0) yield break;
        foreach (var (id, handle) in _counters)
            if (PdhGetFormattedCounterValue(handle, 0x200, out _, out var value) == 0 && value.Status <= 1)
                yield return (id, id.EndsWith("load") ? Math.Clamp(100 - value.Number, 0, 100) : value.Number / 1_000_000);
    }

    public void Dispose() => PdhCloseQuery(_query);

    [StructLayout(LayoutKind.Explicit, Size = 16)] struct Counter { [FieldOffset(0)] public uint Status; [FieldOffset(8)] public double Number; }
    [DllImport("pdh", CharSet = CharSet.Unicode, EntryPoint = "PdhOpenQueryW")] static extern uint PdhOpenQuery(string? source, nint user, out nint query);
    [DllImport("pdh", CharSet = CharSet.Unicode, EntryPoint = "PdhAddEnglishCounterW")] static extern uint PdhAddEnglishCounter(nint query, string path, nint user, out nint counter);
    [DllImport("pdh")] static extern uint PdhCollectQueryData(nint query);
    [DllImport("pdh")] static extern uint PdhGetFormattedCounterValue(nint counter, uint format, out uint type, out Counter value);
    [DllImport("pdh")] static extern uint PdhCloseQuery(nint query);
}
