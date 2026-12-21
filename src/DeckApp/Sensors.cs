using System.Collections.Concurrent;
using System.Globalization;
using System.IO.Pipes;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Text.Json;

namespace DeckApp;

/// <summary>Name and unit of a sensor for the editor, which is in German.</summary>
sealed record SensorInfo(string Id, string Group, string Name, string Unit);

/// <summary>
/// Keeps the latest values by name, and reads only the sensors that keys ask for, as often as they ask.
/// "hw:" values come from the sensor helper, which gets the same wish. Without it, a running Libre Hardware Monitor is the fallback.
/// </summary>
sealed class Sensors : IDisposable
{
    readonly ConcurrentDictionary<string, double> _values = new();
    readonly CancellationTokenSource _stop = new();
    readonly HttpClient _http = new() { Timeout = TimeSpan.FromSeconds(2) };
    readonly string _lhmUrl;
    readonly nint _gpu;

    public Sensors(string lhmUrl)
    {
        _lhmUrl = lhmUrl;
        try { if (nvmlInit_v2() == 0) nvmlDeviceGetHandleByIndex_v2(0, out _gpu); }
        catch (DllNotFoundException) { Log.Write("nvml.dll not found, no GPU load"); }
        Start(ReadCpu, 0, "cpu.load");
        Start(ReadMemory, 0, "ram.used", "ram.free", "ram.load");
        Start(ReadGpu, 0, "gpu.load", "gpu.temp", "gpu.power", "vram.load", "vram.used");
        Start(ReadDisks, 0, "disk.read", "disk.write", "disk.load", "disk:");
        Start(ReadSpace, 30_000, "space:");
        Start(ReadBattery, 10_000, "battery");
        Start(ReadNetwork, 0, "lan.load", "lan.mbit", "lan.down", "lan.up", Net);
        Start(ReadPing, 2500, "ping", PingTo);
        Start(ReadLhm, 1000, "hw:"); // with a colon at the end: every sensor that starts with it
        Task.Run(ReadHelper);
        Task.Run(Pace);
    }

    // ---- Only what is wanted: keys say which sensor they show and how often, everything else is not read at all

    /// <summary>The shortest time between two readings that a key can ask for, in seconds. Faster would only cost the PC.</summary>
    public const double Fastest = 0.5;
    readonly ConcurrentDictionary<(string Id, int Ms), long> _wants = new();

    /// <summary>A key shows this sensor and wants a new value every <paramref name="ms"/> milliseconds. It has to ask again now and then, or the wish runs out.</summary>
    public void Want(string id, int ms) => _wants[(Real(id), Math.Clamp(ms, (int)(Fastest * 1000), 3_600_000))] = Environment.TickCount64;

    /// <summary>Each wanted sensor with the shortest time any key asked for.</summary>
    public Dictionary<string, int> Wanted()
    {
        long now = Environment.TickCount64;
        var wanted = new Dictionary<string, int>();
        foreach (var ((id, ms), at) in _wants)
        {
            if (now - at > 2L * ms + 4000) { _wants.TryRemove((id, ms), out _); continue; }
            wanted[id] = Math.Min(wanted.GetValueOrDefault(id, int.MaxValue), ms);
        }
        return wanted;
    }

    sealed record Reader(Func<Task> Read, int Slowest, string[] Ids) { public long Last; public volatile bool Busy; public string? Error; }
    readonly List<Reader> _readers = [];
    void Start(Func<Task> read, int least, params string[] ids) => _readers.Add(new(read, least, ids));

    /// <summary>Runs each reader when one of its values is wanted and due. Everything runs once at the start, so the editor knows what there is.</summary>
    async Task Pace()
    {
        bool first = true;
        string lastWish = "";
        while (!_stop.IsCancellationRequested)
        {
            var wanted = Wanted();
            long now = Environment.TickCount64;
            foreach (var reader in _readers)
            {
                int every = first ? 0 : reader.Ids.Select(id => id.EndsWith(':') ? wanted.Where(w => w.Key.StartsWith(id)).Select(w => w.Value).DefaultIfEmpty(-1).Min() : wanted.GetValueOrDefault(id, -1)).Where(ms => ms >= 0).DefaultIfEmpty(-1).Min();
                if (every < 0 || reader.Busy || now - reader.Last < Math.Max(every, reader.Slowest) - 120) continue;
                (reader.Last, reader.Busy) = (now, true);
                _ = Task.Run(async () =>
                {
                    try { await reader.Read(); reader.Error = null; }
                    catch (Exception e) when (e is not OperationCanceledException) { if (reader.Error != e.Message) Log.Write($"{reader.Read.Method.Name}: {reader.Error = e.Message}"); }
                    finally { reader.Busy = false; }
                });
            }
            var wish = JsonSerializer.Serialize(new { want = wanted.Where(w => w.Key.StartsWith("hw:")).OrderBy(w => w.Key).ToDictionary(w => w.Key[3..], w => w.Value) });
            if (wish != lastWish && _helperWrite is { } write) { lastWish = wish; Log.Write($"Sensor helper reads {wish}"); await write(wish); }
            if (_helperWrite == null) lastWish = "";
            first = false;
            try { await Task.Delay(100, _stop.Token); } catch (OperationCanceledException) { return; }
        }
    }

    readonly ConcurrentDictionary<string, SensorInfo> _info = new(new SensorInfo[]
    {
        new("cpu.load", "System", "CPU-Auslastung", "%"), new("gpu.load", "System", "GPU-Auslastung", "%"),
        new("vram.load", "System", "Grafikspeicher", "%"), new("ram.used", "System", "Arbeitsspeicher", "GB"),
        new("lan.load", "System", "Netzwerk-Auslastung", "%"), new("lan.mbit", "System", "Netzwerk", "Mbit"), new("ping", "System", "Ping", "ms"),
        new("vram.used", "System", "Grafikspeicher belegt", "GB"), new("ram.load", "System", "Arbeitsspeicher belegt", "%"), new("ram.free", "System", "Arbeitsspeicher frei", "GB"),
        new("lan.down", "System", "Download", "Mbit"), new("lan.up", "System", "Upload", "Mbit"),
        new("disk.read", "System", "Festplatte lesen", "MB/s"), new("disk.write", "System", "Festplatte schreiben", "MB/s"), new("disk.load", "System", "Festplatten-Auslastung", "%"), new("battery", "System", "Akku", "%"),
        new("cpu.temp", "System", "CPU-Temperatur", "°"), new("gpu.temp", "System", "GPU-Temperatur", "°"), new("cpu.power", "System", "CPU-Verbrauch", "W"), new("gpu.power", "System", "GPU-Verbrauch", "W"),
        new("cpu.fan", "System", "CPU-Lüfter", "RPM"), new("gpu.fan", "System", "GPU-Lüfter", "RPM"), new("case.fan", "System", "Gehäuselüfter", "RPM"),
    }.ToDictionary(i => i.Id));

    /// <summary>All sensors that currently have a value, and the ping: its address may just not answer.</summary>
    public IEnumerable<SensorInfo> Available() => _info.Values.Where(i => i.Id == "ping" || _values.ContainsKey(Real(i.Id))).Select(Translate)
        .OrderBy(i => i.Group != "System").ThenBy(i => i.Group).ThenBy(i => i.Name);

    public SensorInfo? Find(string id) => _info.TryGetValue(Kind(id), out var info) ? Translate(info) with { Id = id } : null;

    /// <summary>Names are "Arbeitsspeicher" or "Temperatur: Core", where only the kind is translated.</summary>
    static SensorInfo Translate(SensorInfo info) => info.Name.Split(": ", 2) is [var kind, var name] ? info with { Group = T(info.Group), Name = $"{T(kind)}: {name.Replace("WLAN (", T("WLAN") + " (")}" } : info with { Name = T(info.Name) };

    /// <summary>Other values that belong to a sensor and can be shown on the same key.</summary>
    public IEnumerable<SensorInfo> Related(string id)
    {
        string[] others = id switch
        {
            "gpu.load" => ["vram.used", "vram.load"], "vram.load" => ["vram.used"], "ram.used" => ["ram.load", "ram.free"], "lan.load" or "lan.mbit" => ["lan.down", "lan.up"], _ => [],
        };
        return others.Select(Find).OfType<SensorInfo>();
    }

    // ---- The same id on every PC for what most of them have. The hardware has its own, such as "hw:/amdcpu/0/temperature/2".

    static readonly (string Id, string Hardware, string Kind, string[] Best)[] Same =
    [
        ("cpu.temp", "cpu", "/temperature/", ["Tctl", "Package", "Tdie", "Average", "Core"]), ("gpu.temp", "gpu", "/temperature/", ["Core"]),
        ("cpu.power", "cpu", "/power/", ["Package"]), ("gpu.power", "gpu", "/power/", ["Package", "Core"]),
        ("cpu.fan", "/lpc/", "/fan/", ["CPU", "#1"]), ("gpu.fan", "gpu", "/fan/", []), ("case.fan", "/lpc/", "/fan/", ["System", "Case", "Chassis", "#2"]),
    ];
    readonly ConcurrentDictionary<string, string> _same = new();
    /// <summary>The sensor of this PC behind a general id. Every other id is its own.</summary>
    string Real(string id)
    {
        if (_same.TryGetValue(id, out var known)) return known;
        if (_values.ContainsKey(id) || Same.FirstOrDefault(s => s.Id == id) is not { Id: not null } same) return id;
        var all = _info.Values.Where(i => i.Id.StartsWith("hw:") && i.Id.Contains(same.Hardware) && i.Id.Contains(same.Kind) && _values.ContainsKey(i.Id)).OrderBy(i => i.Id, StringComparer.Ordinal).ToList();
        if (all.Count == 0) return id;
        var best = same.Best.Select(word => all.Find(i => i.Name.Contains(word, StringComparison.OrdinalIgnoreCase))).FirstOrDefault(i => i != null);
        return _same[id] = (best ?? (same.Kind == "/fan/" ? all.Find(i => _values.GetValueOrDefault(i.Id) > 0) : null) ?? all[0]).Id;
    }

    void Describe(string id, string group, string name, string type)
    {
        var (kind, unit) = type switch
        {
            "Temperature" => ("Temperatur", "°"), "Power" => ("Leistung", "W"), "Fan" => ("Lüfter", "RPM"), "Load" => ("Last", "%"),
            "Clock" => ("Takt", "MHz"), "Voltage" => ("Spannung", "V"), "Control" => ("Steuerung", "%"), "Level" => ("Stand", "%"),
            "Data" => ("Daten", "GB"), "SmallData" => ("Daten", "MB"), _ => (type, ""),
        };
        _info[id] = new(id, group, $"{kind}: {name}", unit);
    }

    public double? Get(string name) => _values.TryGetValue(Real(name), out var value) ? value : null;

    long _idle, _total;
    Task ReadCpu()
    {
        GetSystemTimes(out long idle, out long kernel, out long user);
        long total = kernel + user; // kernel time includes idle time
        if (_total != 0 && total > _total)
            _values["cpu.load"] = 100.0 * (1 - (double)(idle - _idle) / (total - _total));
        (_idle, _total) = (idle, total);
        return Task.CompletedTask;
    }

    Task ReadMemory()
    {
        var status = new MemoryStatus { Length = (uint)Marshal.SizeOf<MemoryStatus>() };
        if (!GlobalMemoryStatusEx(ref status)) return Task.CompletedTask;
        _values["ram.used"] = (status.TotalPhys - status.AvailPhys) / 1073741824.0;
        _values["ram.free"] = status.AvailPhys / 1073741824.0;
        _values["ram.load"] = status.Load;
        return Task.CompletedTask;
    }

    Task ReadGpu()
    {
        if (_gpu == 0) return Task.CompletedTask;
        if (nvmlDeviceGetUtilizationRates(_gpu, out var load) == 0) _values["gpu.load"] = load.Gpu;
        if (nvmlDeviceGetTemperature(_gpu, 0, out uint degrees) == 0) _values["gpu.temp"] = degrees;
        if (nvmlDeviceGetPowerUsage(_gpu, out uint milliwatts) == 0) _values["gpu.power"] = milliwatts / 1000.0;
        if (nvmlDeviceGetMemoryInfo(_gpu, out var memory) != 0) return Task.CompletedTask;
        _values["vram.load"] = 100.0 * memory.Used / memory.Total;
        _values["vram.used"] = memory.Used / 1073741824.0;
        return Task.CompletedTask;
    }

    Disks? _disks;
    async Task ReadDisks()
    {
        if (_disks == null)
        {
            _disks = new Disks();
            foreach (var letter in Disks.Letters())
                foreach (var (kind, title, unit) in new[] { ("read", "Lesen", "MB/s"), ("write", "Schreiben", "MB/s"), ("load", "Auslastung", "%") })
                    _info[$"disk:{letter}:{kind}"] = new($"disk:{letter}:{kind}", "Laufwerke", $"{title}: {letter}:", unit);
            await Task.Delay(300);
        }
        foreach (var (id, value) in _disks.Read()) _values[id] = value;
    }

    Task ReadSpace()
    {
        foreach (var drive in DriveInfo.GetDrives().Where(d => d.DriveType == DriveType.Fixed && d.IsReady))
        {
            var id = $"space:{drive.Name[0]}:";
            _info[id + "free"] = new(id + "free", "Laufwerke", $"Frei: {drive.Name[..2]}", "GB");
            _info[id + "used"] = new(id + "used", "Laufwerke", $"Belegt: {drive.Name[..2]}", "%");
            _values[id + "free"] = drive.AvailableFreeSpace / 1073741824.0;
            _values[id + "used"] = 100.0 * (drive.TotalSize - drive.TotalFreeSpace) / Math.Max(1, drive.TotalSize);
        }
        return Task.CompletedTask;
    }

    Task ReadBattery()
    {
        var power = SystemInformation.PowerStatus;
        if (!power.BatteryChargeStatus.HasFlag(BatteryChargeStatus.NoSystemBattery) && power.BatteryLifePercent is >= 0 and <= 1) _values["battery"] = power.BatteryLifePercent * 100;
        return Task.CompletedTask;
    }

    /// <summary>Every adapter has its own values, such as "net:Ethernet:load". "lan." is the one that leads to the internet.</summary>
    const string Net = "net:";
    readonly Dictionary<string, (long Down, long Up, long Ticks)> _network = [];
    async Task ReadNetwork()
    {
        if (_network.Count == 0) { ReadAdapters(); await Task.Delay(600); } // a speed needs two readings, and the editor lists only what has a value
        ReadAdapters();
    }

    void ReadAdapters()
    {
        var adapters = NetworkInterface.GetAllNetworkInterfaces().Where(n => n.OperationalStatus == OperationalStatus.Up &&
            n.NetworkInterfaceType != NetworkInterfaceType.Loopback && !n.Description.Contains("Virtual", StringComparison.OrdinalIgnoreCase) &&
            !n.Name.Contains('*') && !System.Text.RegularExpressions.Regex.IsMatch(n.Name, @"-\d{4}$")).ToList(); // Windows also lists its own hidden parts, such as "Ethernet-QoS Packet Scheduler-0000"
        bool IsCable(NetworkInterface n) => n.NetworkInterfaceType is NetworkInterfaceType.Ethernet or NetworkInterfaceType.GigabitEthernet;
        bool IsWireless(NetworkInterface n) => n.NetworkInterfaceType == NetworkInterfaceType.Wireless80211;
        var main = adapters.Where(n => (IsCable(n) || IsWireless(n)) && n.GetIPProperties().GatewayAddresses.Any(g => g.Address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork))
            .OrderBy(n => !IsCable(n)).FirstOrDefault();
        var seen = new HashSet<string>();
        foreach (var adapter in adapters)
        {
            var stats = adapter.GetIPStatistics();
            long bytesDown = stats.BytesReceived, bytesUp = stats.BytesSent, now = Environment.TickCount64;
            bool known = _network.TryGetValue(adapter.Id, out var last);
            _network[adapter.Id] = (bytesDown, bytesUp, now);
            string id = $"{Net}{adapter.Name}:";
            seen.Add(id);
            if (!known || now <= last.Ticks) continue;
            double Speed(long bytes) => Math.Max(0, bytes * 8 / 1000.0 / (now - last.Ticks));
            double down = Speed(bytesDown - last.Down), up = Speed(bytesUp - last.Up);
            bool real = IsCable(adapter) || IsWireless(adapter); // a tunnel only claims a speed
            string name = $"{(IsCable(adapter) ? "LAN" : IsWireless(adapter) ? "WLAN" : "VPN")} ({adapter.Name})";
            void Keep(string kind, string title, string unit, double value)
            {
                _info.TryAdd(id + kind, new(id + kind, "Netzwerk", $"{title}: {name}", unit));
                _values[id + kind] = value;
                if (adapter.Id == main?.Id) _values["lan." + kind] = value;
            }
            // Both ways have the full speed, so the busier one counts, as in the Task Manager
            if (real && adapter.Speed > 0) Keep("load", "Auslastung", "%", Math.Min(100, Math.Max(down, up) * 100 / (adapter.Speed / 1e6)));
            Keep("down", "Download", "Mbit", down);
            Keep("up", "Upload", "Mbit", up);
            Keep("mbit", "Download und Upload", "Mbit", down + up);
        }
        foreach (var id in _values.Keys) if (id.StartsWith(Net) && !seen.Contains(id[..(id.LastIndexOf(':') + 1)])) _values.TryRemove(id, out _); // unplugged
    }

    /// <summary>A ping goes to the address after the colon, such as "ping:heise.de". Just "ping" goes to the usual one.</summary>
    const string PingTo = "ping:";
    public const string UsualPing = PingTo + "1.1.1.1";
    /// <summary>The sensor without its address: "ping" for every ping.</summary>
    public static string Kind(string id) => id.StartsWith(PingTo) ? "ping" : id;

    async Task ReadPing()
    {
        var ids = Wanted().Keys.Where(id => Kind(id) == "ping").ToList();
        await Task.WhenAll((ids.Count > 0 ? ids : ["ping"]).Select(async id =>
        {
            var address = (id == "ping" ? UsualPing : id)[PingTo.Length..].Trim();
            if (Uri.TryCreate(address, UriKind.Absolute, out var link) && link.Host != "") address = link.Host; // a whole link works too
            try
            {
                using var ping = new Ping();
                if (address != "" && await ping.SendPingAsync(address, 2000) is { Status: IPStatus.Success } reply) { _values[id] = reply.RoundtripTime; return; }
            }
            catch (Exception e) when (e is PingException or ArgumentException or System.Net.Sockets.SocketException) { } // no such address
            _values.TryRemove(id, out _);
        }));
    }

    volatile bool _helperConnected;
    volatile Func<string, Task>? _helperWrite;
    /// <summary>The pipe of the helper. Tests use their own, so a new helper can run next to the installed one.</summary>
    static readonly string PipeName = Environment.GetEnvironmentVariable("DECKAPP_SENSORPIPE") is { Length: > 0 } own ? own : "DeckSensors";

    /// <summary>What the editor shows about the helper.</summary>
    public sealed record HelperState(bool Connected, string? Version, bool Listens);
    public HelperState Helper => new(_helperConnected, _helperVersion, _helperWrite != null);
    volatile string? _helperVersion;
    /// <summary>Runs when the helper comes or goes.</summary>
    public event Action? HelperChanged;

    async Task ReadHelper()
    {
        while (!_stop.IsCancellationRequested)
        {
            try
            {
                using var pipe = new NamedPipeClientStream(".", PipeName, PipeDirection.InOut, PipeOptions.Asynchronous);
                await pipe.ConnectAsync(1000, _stop.Token);
                using var reader = new StreamReader(pipe);
                var gate = new SemaphoreSlim(1);
                if (pipe.CanWrite)
                    _helperWrite = async line =>
                    {
                        await gate.WaitAsync();
                        try { await pipe.WriteAsync(System.Text.Encoding.UTF8.GetBytes(line + "\n"), _stop.Token); await pipe.FlushAsync(_stop.Token); }
                        catch (Exception e) when (e is IOException or ObjectDisposedException) { }
                        finally { gate.Release(); }
                    };
                while (await reader.ReadLineAsync(_stop.Token) is { } line)
                {
                    using var json = JsonDocument.Parse(line);
                    if (json.RootElement.TryGetProperty("hello", out var hello))
                    {
                        _helperVersion = hello.TryGetProperty("version", out var v) ? v.GetString() : null;
                        continue;
                    }
                    if (!_helperConnected)
                    {
                        ClearHardware();
                        _helperConnected = true;
                        Log.Write($"Sensor helper connected, version {_helperVersion ?? "1.0"}");
                        HelperChanged?.Invoke();
                    }
                    foreach (var sensor in json.RootElement.EnumerateObject())
                    {
                        string id = "hw:" + sensor.Name;
                        string Text(string property) => sensor.Value.GetProperty(property).GetString() ?? "";
                        if (!_info.ContainsKey(id)) Describe(id, Text("hardware"), Text("name"), Text("type"));
                        _values[id] = sensor.Value.GetProperty("value").GetDouble();
                    }
                }
            }
            catch (OperationCanceledException) { return; }
            catch (Exception e) when (e is TimeoutException or IOException or UnauthorizedAccessException or JsonException or KeyNotFoundException or InvalidOperationException)
            {
                if (e is not TimeoutException) Log.Write($"Sensor helper: {e.Message}");
            }
            _helperWrite = null;
            if (_helperConnected) { ClearHardware(); Log.Write("Sensor helper disconnected"); }
            bool was = _helperConnected || _helperVersion != null;
            (_helperConnected, _helperVersion) = (false, null);
            if (was) HelperChanged?.Invoke();
            await Task.Delay(2000);
        }
    }

    void ClearHardware()
    {
        foreach (var key in _values.Keys.Where(k => k.StartsWith("hw:"))) _values.TryRemove(key, out _);
        _same.Clear();
        foreach (var key in _info.Keys.Where(k => k.StartsWith("hw:"))) _info.TryRemove(key, out _); // the next source may use other names
    }

    async Task ReadLhm()
    {
        if (_helperConnected) return;
        try
        {
            using var json = JsonDocument.Parse(await _http.GetStringAsync(_lhmUrl, _stop.Token));
            Walk(json.RootElement, "", "");
        }
        catch
        {
            if (!_helperConnected) ClearHardware();
            throw;
        }
    }

    /// <summary>The tree is computer, hardware, sensor type, sensor, so the hardware is two levels above a sensor.</summary>
    void Walk(JsonElement node, string parent, string hardware)
    {
        if (node.TryGetProperty("SensorId", out var id) && node.TryGetProperty("Value", out var text))
        {
            // Values are formatted like "65,2 W" or "1.700 RPM", depending on the Windows region.
            var number = text.GetString()?.Split(' ')[0];
            if (double.TryParse(number, NumberStyles.Float, CultureInfo.CurrentCulture, out var value) ||
                double.TryParse(number?.Replace(',', '.'), NumberStyles.Float, CultureInfo.InvariantCulture, out value))
            {
                string key = "hw:" + id.GetString();
                if (!_info.ContainsKey(key) && node.TryGetProperty("Type", out var type) && node.TryGetProperty("Text", out var name))
                    Describe(key, hardware, name.GetString() ?? "", type.GetString() ?? "");
                _values[key] = value;
            }
        }
        if (node.TryGetProperty("Children", out var children))
            foreach (var child in children.EnumerateArray())
                Walk(child, node.TryGetProperty("Text", out var own) ? own.GetString() ?? "" : "", parent);
    }

    public void Dispose()
    {
        _stop.Cancel();
        _http.Dispose();
        _disks?.Dispose();
    }

    [StructLayout(LayoutKind.Sequential)]
    struct MemoryStatus { public uint Length, Load; public ulong TotalPhys, AvailPhys, TotalPage, AvailPage, TotalVirtual, AvailVirtual, AvailExtended; }
    [StructLayout(LayoutKind.Sequential)] struct NvmlLoad { public uint Gpu, Memory; }
    [StructLayout(LayoutKind.Sequential)] struct NvmlMemory { public ulong Total, Free, Used; }
    [DllImport("kernel32")] static extern bool GetSystemTimes(out long idle, out long kernel, out long user);
    [DllImport("kernel32")] static extern bool GlobalMemoryStatusEx(ref MemoryStatus status);
    [DllImport("nvml")] static extern int nvmlInit_v2();
    [DllImport("nvml")] static extern int nvmlDeviceGetHandleByIndex_v2(uint index, out nint device);
    [DllImport("nvml")] static extern int nvmlDeviceGetUtilizationRates(nint device, out NvmlLoad load);
    [DllImport("nvml")] static extern int nvmlDeviceGetTemperature(nint device, int sensor, out uint degrees);
    [DllImport("nvml")] static extern int nvmlDeviceGetPowerUsage(nint device, out uint milliwatts);
    [DllImport("nvml")] static extern int nvmlDeviceGetMemoryInfo(nint device, out NvmlMemory memory);
}
