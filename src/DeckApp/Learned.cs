using System.Text.Json;

namespace DeckApp;

/// <summary>
/// The lowest and highest value each key has seen, for scales set to "auto". Kept in learned.json, so a key keeps what it learned
/// after a restart. A key is its page, its number and its block: another block on the key starts again.
/// </summary>
static class Learned
{
    static readonly string FilePath = Path.Combine(ConfigStore.Folder, "learned.json");
    static readonly Lock Gate = new();
    static readonly Dictionary<string, double[]> Ranges = Load();
    static readonly System.Threading.Timer Writer = new(_ => { lock (Gate) _due = false; Write(); });
    static bool _due;

    static Dictionary<string, double[]> Load()
    {
        try { return File.Exists(FilePath) ? JsonSerializer.Deserialize<Dictionary<string, double[]>>(File.ReadAllText(FilePath)) ?? [] : []; }
        catch (Exception e) { Log.Write($"learned.json: {e.Message}"); return []; }
    }

    static void Write()
    {
        string text;
        lock (Gate) text = JsonSerializer.Serialize(Ranges);
        try { File.WriteAllText(FilePath, text); }
        catch (Exception e) { Log.Write($"learned.json: {e.Message}"); }
    }

    public static double[]? Get(string key) { lock (Gate) return Ranges.GetValueOrDefault(key); }

    public static void Set(string key, double low, double high)
    {
        lock (Gate)
        {
            if (Ranges.TryGetValue(key, out var old) && old[0] == low && old[1] == high) return;
            Ranges[key] = [low, high];
        }
        lock (Gate) { if (_due) return; _due = true; }
        Writer.Change(5000, Timeout.Infinite); // at most every few seconds, not with every value
    }

    /// <summary>Forgets what a key learned, so it starts again from the next values.</summary>
    public static void Forget(string key) { lock (Gate) Ranges.Remove(key); Writer.Change(1000, Timeout.Infinite); }
}
