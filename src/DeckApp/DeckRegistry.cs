using System.Text.Json;
using System.Text.Json.Serialization;

namespace DeckApp;

/// <summary>
/// The Stream Decks the app has seen, also when they are not plugged in, with what the user chose for them on this PC.
/// The first one is the main deck: its pages are Config.Pages, every other deck keeps its own in Config.Decks.
/// </summary>
static class DeckRegistry
{
    public sealed class Known
    {
        public string Serial { get; set; } = "";
        public string Model { get; set; } = "";
        public int ProductId { get; set; }
        public int Columns { get; set; } = 5;
        public int Rows { get; set; } = 3;
        public string Firmware { get; set; } = "";
        public string Color { get; set; } = "black";
        public DateTime FirstSeen { get; set; }
        public DateTime LastSeen { get; set; }
        /// <summary>Only there to look at a model without having it. Never written to the file.</summary>
        [JsonIgnore] public bool Simulated { get; set; }
    }

    sealed class Stored
    {
        public List<Known> Decks { get; set; } = [];
        public string? Chosen { get; set; }
    }

    static readonly string FilePath = Path.Combine(ConfigStore.Folder, "decks.json");
    static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true };
    static readonly Lock Gate = new();
    static readonly Stored Data = Load();
    static HashSet<string> _plugged = [];
    static IEnumerable<Known> Real => Data.Decks.Where(d => !d.Simulated);

    static Stored Load()
    {
        try { return File.Exists(FilePath) ? JsonSerializer.Deserialize<Stored>(File.ReadAllText(FilePath), Json) ?? new() : new(); }
        catch (Exception e) { Log.Write($"decks.json: {e.Message}"); return new(); }
    }
    static void Write()
    {
        var real = new Stored { Decks = [.. Real], Chosen = Real.Any(d => d.Serial == Data.Chosen) ? Data.Chosen : null };
        try { File.WriteAllText(FilePath, JsonSerializer.Serialize(real, Json)); }
        catch (Exception e) { Log.Write($"decks.json: {e.Message}"); }
    }

    /// <summary>Pictures a second for moving keys of a deck, 10 when it is not known.</summary>
    public static int FpsOf(string? serial) { lock (Gate) return FpsOf(Data.Decks.Find(d => d.Serial == serial)?.ProductId ?? 0); }

    /// <summary>What a deck has. Without a serial number, or for an unknown one, the usual deck.</summary>
    public static DeckModel ModelOf(string? serial) { lock (Gate) return DeckModel.All.GetValueOrDefault(Data.Decks.Find(d => d.Serial == serial)?.ProductId ?? 0) ?? DeckModel.Usual; }

    static int FpsOf(int productId) => DeckModel.All.TryGetValue(productId, out var model) ? model.Fps : 10;

    public static string? Main { get { lock (Gate) return Real.FirstOrDefault()?.Serial; } }
    public static bool IsMain(string? serial) => serial == null || serial == Main;
    public static bool Plugged(string serial) { lock (Gate) return _plugged.Contains(serial); }

    /// <summary>The deck the editor works on: the chosen one, else the main deck.</summary>
    public static string? Chosen
    {
        get { lock (Gate) return Data.Decks.Exists(d => d.Serial == Data.Chosen) ? Data.Chosen : Real.FirstOrDefault()?.Serial; }
        set { lock (Gate) { Data.Chosen = value; Write(); } }
    }

    /// <summary>Takes note of the decks plugged in now. True when that changed.</summary>
    public static bool Seen(List<DeckDevice.Found> found)
    {
        lock (Gate)
        {
            var now = DateTime.Now;
            bool changed = !_plugged.SetEquals(found.Select(f => f.Serial)), fresh = false;
            foreach (var f in found)
            {
                var known = Data.Decks.Find(d => d.Serial == f.Serial);
                if (known == null) { Data.Decks.Add(known = new Known { Serial = f.Serial, FirstSeen = now }); fresh = true; Log.Write($"New deck {f.Model.Name} {f.Serial}"); }
                (known.Model, known.ProductId, known.Columns, known.Rows, known.LastSeen) = (f.Model.Name, f.ProductId, f.Model.Columns, f.Model.Rows, now);
            }
            _plugged = [.. found.Select(f => f.Serial)];
            if (fresh || changed) Write();
            return fresh || changed;
        }
    }

    public static void SetFirmware(string serial, string firmware)
    {
        lock (Gate) { if (Data.Decks.Find(d => d.Serial == serial) is { } known && firmware != "" && known.Firmware != firmware) { known.Firmware = firmware; Write(); } }
    }

    public static void SetColor(string serial, string color)
    {
        lock (Gate) { if (Data.Decks.Find(d => d.Serial == serial) is { } known && color is "black" or "white") { known.Color = color; Write(); } }
    }

    public static bool Simulated(string? serial) { lock (Gate) return Data.Decks.Exists(d => d.Serial == serial && d.Simulated); }
    /// <summary>A deck of this model that is not there. Returns its serial number, which is the same every time.</summary>
    public static string Simulate(int productId)
    {
        var (serial, model) = ($"SIMULATED-{productId:X4}", DeckModel.All[productId]);
        lock (Gate)
        {
            if (!Data.Decks.Exists(d => d.Serial == serial))
                Data.Decks.Add(new Known { Serial = serial, Model = model.Name, ProductId = productId, Columns = model.Columns, Rows = model.Rows, FirstSeen = DateTime.Now, LastSeen = DateTime.Now, Simulated = true });
        }
        return serial;
    }

    /// <summary>Forgets a deck that is not plugged in. Its pages stay in the config until the editor removes them.</summary>
    public static void Forget(string serial)
    {
        lock (Gate) { if (!_plugged.Contains(serial)) { Data.Decks.RemoveAll(d => d.Serial == serial); Write(); } }
    }

    public static string ExportJson() { lock (Gate) return JsonSerializer.Serialize(Real, Json); }

    /// <summary>Adds the decks of a backup. What this PC already knows about a deck stays, only its color comes from the backup.</summary>
    public static void ImportJson(string json)
    {
        var decks = JsonSerializer.Deserialize<List<Known>>(json, Json) ?? [];
        lock (Gate)
        {
            foreach (var deck in decks.Where(d => d.Serial != ""))
                if (Data.Decks.Find(d => d.Serial == deck.Serial) is { } known) known.Color = deck.Color;
                else Data.Decks.Add(deck);
            Write();
        }
    }

    public static object[] List()
    {
        static DeckModel Kind(Known d) => DeckModel.All.GetValueOrDefault(d.ProductId) ?? DeckModel.Usual;
        lock (Gate) return [.. Data.Decks.Select(d => new { d.Serial, d.Model, d.Columns, d.Rows, Kind(d).Dials, Bar = Kind(d).HasBar, Touch = Kind(d).TouchKeys, Pedal = !Kind(d).Shows, d.Firmware, d.Color, d.FirstSeen, d.LastSeen, Fps = FpsOf(d.ProductId), Main = d.Serial == Real.FirstOrDefault()?.Serial, d.Simulated, Plugged = d.Simulated || _plugged.Contains(d.Serial) })];
    }
}
