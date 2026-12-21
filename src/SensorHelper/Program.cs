// Reads hardware sensors with administrator rights for Decky and sends them over a named pipe.
// It reads only what the app asks for and only as often as asked, so it costs nearly nothing when no key shows hardware values.
// The only thing a client can send is that wish: a short list of sensor ids with an interval each. It is checked strictly
// and never used for anything but choosing which known sensors are read.
// Usage: Decky.SensorHelper            run until stopped
//        … --dump F   write one reading of all sensors to file F and exit
//        … --pipe N   use another pipe name, to try a new version next to the installed one
//        … --setup W  install, start, stop, restart or remove the helper (the app starts it with administrator rights)
using System.IO.Pipes;
using System.Reflection;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Text.Json;
using LibreHardwareMonitor.Hardware;

if (args is ["--setup", var what, var user]) { Environment.Exit(Setup.Run(what, user)); }

var pipeName = args is ["--pipe", var own] && System.Text.RegularExpressions.Regex.IsMatch(own, "^[A-Za-z0-9]{1,40}$") ? own : "DeckSensors";
const int Fastest = 500, Slowest = 600_000, MostWanted = 400;
var storageInterval = TimeSpan.FromSeconds(30);
var version = Assembly.GetExecutingAssembly().GetName().Version?.ToString(3) ?? "0";

var computer = new Computer { IsCpuEnabled = true, IsGpuEnabled = true, IsMotherboardEnabled = true, IsStorageEnabled = true };
computer.Open();
var nextStorage = DateTime.MinValue;

if (args is ["--dump", var file])
{
    ReadAll();
    Thread.Sleep(1000);
    File.WriteAllText(file, ReadAll());
    computer.Close();
    return;
}

using var mutex = new Mutex(true, @"Local\DeckSensorHelper" + (pipeName == "DeckSensors" ? "" : pipeName), out bool first);
if (!first) return;

var security = new PipeSecurity();
security.AddAccessRule(new PipeAccessRule(WindowsIdentity.GetCurrent().User!, PipeAccessRights.ReadWrite | PipeAccessRights.Synchronize, AccessControlType.Allow));
security.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid, null), PipeAccessRights.FullControl, AccessControlType.Allow));

while (true)
{
    using var pipe = NamedPipeServerStreamAcl.Create(pipeName, PipeDirection.InOut, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous, 65536, 65536, security);
    pipe.WaitForConnection();
    var wanted = new Dictionary<string, int>(); // sensor id → milliseconds between readings
    var due = new Dictionary<string, long>();
    var gate = new Lock();
    bool sendAll = false;
    using var stop = new CancellationTokenSource();
    var listen = Task.Run(async () =>
    {
        using var reader = new StreamReader(pipe, Encoding.UTF8, false, 4096, leaveOpen: true);
        try
        {
            while (await reader.ReadLineAsync(stop.Token) is { } line)
            {
                if (line.Length > 64_000) break; // nobody needs that much
                if (Wish(line) is not { } wish) continue;
                lock (gate)
                {
                    if (wish.All) sendAll = true;
                    if (wish.Want != null) { wanted.Clear(); foreach (var (id, every) in wish.Want) wanted[id] = every; due.Clear(); }
                }
            }
        }
        catch (Exception e) when (e is IOException or OperationCanceledException or ObjectDisposedException) { }
        stop.Cancel();
    });
    try
    {
        Send(pipe, JsonSerializer.Serialize(new { hello = new { version } }));
        Send(pipe, ReadAll()); // once, so the app knows every sensor by name
        while (!stop.IsCancellationRequested)
        {
            string? line = null;
            lock (gate)
            {
                if (sendAll) { sendAll = false; line = ReadAll(); }
                else
                {
                    long now = Environment.TickCount64;
                    var dueNow = wanted.Where(w => due.GetValueOrDefault(w.Key) <= now).Select(w => w.Key).ToHashSet();
                    foreach (var id in dueNow) due[id] = now + wanted[id];
                    if (dueNow.Count > 0) line = ReadSome(dueNow);
                }
            }
            if (line != null) Send(pipe, line);
            stop.Token.WaitHandle.WaitOne(250);
        }
    }
    catch (IOException) { } // the app went away, wait for the next one
    stop.Cancel();
    try { listen.Wait(1000); } catch { }
}

static void Send(Stream pipe, string line)
{
    pipe.Write(Encoding.UTF8.GetBytes(line + "\n"));
    pipe.Flush();
}

// {"want":{"/amdcpu/0/temperature/2":1000,...},"all":false}. Anything else is ignored.
static (Dictionary<string, int>? Want, bool All)? Wish(string line)
{
    try
    {
        using var json = JsonDocument.Parse(line, new JsonDocumentOptions { MaxDepth = 4 });
        if (json.RootElement.ValueKind != JsonValueKind.Object) return null;
        Dictionary<string, int>? want = null;
        if (json.RootElement.TryGetProperty("want", out var list) && list.ValueKind == JsonValueKind.Object)
        {
            want = [];
            foreach (var item in list.EnumerateObject())
            {
                if (want.Count >= MostWanted) break;
                if (item.Name.Length is 0 or > 200 || item.Value.ValueKind != JsonValueKind.Number) continue;
                want[item.Name] = Math.Clamp(item.Value.TryGetInt32(out int ms) ? ms : Slowest, Fastest, Slowest);
            }
        }
        bool all = json.RootElement.TryGetProperty("all", out var a) && a.ValueKind == JsonValueKind.True;
        return (want, all);
    }
    catch (JsonException) { return null; }
}

string ReadAll()
{
    bool storage = DateTime.UtcNow >= nextStorage;
    if (storage) nextStorage = DateTime.UtcNow + storageInterval;
    var values = new Dictionary<string, object>();
    foreach (var hardware in computer.Hardware) Collect(hardware, storage, values, null);
    return JsonSerializer.Serialize(values);
}

// Only the hardware that holds a wanted sensor is asked, everything else stays untouched.
string ReadSome(HashSet<string> ids)
{
    bool storage = DateTime.UtcNow >= nextStorage;
    var values = new Dictionary<string, object>();
    foreach (var hardware in computer.Hardware) Collect(hardware, storage, values, ids);
    if (storage && values.Count > 0) nextStorage = DateTime.UtcNow + storageInterval;
    return JsonSerializer.Serialize(values);
}

static bool Holds(IHardware hardware, HashSet<string> ids) => hardware.Sensors.Any(s => ids.Contains(s.Identifier.ToString())) || hardware.SubHardware.Any(sub => Holds(sub, ids));

static void Collect(IHardware hardware, bool storage, Dictionary<string, object> values, HashSet<string>? ids)
{
    if (ids != null && !Holds(hardware, ids)) return;
    if (storage || hardware.HardwareType != HardwareType.Storage) hardware.Update();
    foreach (var sensor in hardware.Sensors)
        if ((ids == null || ids.Contains(sensor.Identifier.ToString())) && sensor.Value is { } value && float.IsFinite(value))
            values[sensor.Identifier.ToString()] = new { hardware = hardware.Name, name = sensor.Name, type = sensor.SensorType.ToString(), value = Math.Round(value, 2) };
    foreach (var sub in hardware.SubHardware) Collect(sub, storage, values, ids);
}
