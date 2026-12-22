using System.Text.Json.Nodes;

namespace DeckApp;

/// <summary>
/// What the user and Decky said, as its window shows it, kept in talks.json so it is still there after a restart.
/// An entry is { me } or { text }, with more when something was changed, see ai.js.
/// </summary>
static class Conversations
{
    const int MaxPlaces = 60, MaxTold = 30, MaxLength = 1500;
    static readonly string FilePath = Path.Combine(ConfigStore.Folder, "talks.json");
    static readonly string UsedPath = Path.Combine(ConfigStore.Folder, "tokens.json");
    static readonly JsonObject Places = Load(FilePath), Used = Load(UsedPath);

    /// <summary>The one conversation. It goes on wherever the user is.</summary>
    public const string One = "decky";

    public static JsonObject Load(string path)
    {
        try { return File.Exists(path) ? JsonNode.Parse(File.ReadAllText(path)) as JsonObject ?? [] : []; }
        catch (Exception e) { Log.Write($"{Path.GetFileName(path)}: {e.Message}"); return []; }
    }
    public static void Save(string path, JsonObject what)
    {
        try
        {
            File.WriteAllText(path + ".new", what.ToJsonString());
            File.Move(path + ".new", path, overwrite: true);
        }
        catch (Exception e) { Log.Write($"{Path.GetFileName(path)}: {e.Message}"); }
    }

    /// <summary>Adds what a request at a place cost. Gives what the conversation there cost altogether: input, the cached part of it, output,
    /// the dollars and 1 when a price was missing.</summary>
    public static JsonNode Count(string place, Tokens now)
    {
        Usage.Add(now);
        var was = Used[place] as JsonArray;
        long Sum(int i, long more) => ((long?)was?.ElementAtOrDefault(i) ?? 0) + more;
        var sum = new JsonArray(Sum(0, now.Input), Sum(1, now.Cached), Sum(2, now.Output), ((double?)was?.ElementAtOrDefault(3) ?? 0) + (now.Dollars ?? 0), now.Dollars == null ? 1 : Sum(4, 0));
        Used.Remove(place); // the latest one goes to the end, the oldest ones fall out
        Used[place] = sum;
        while (Used.Count > MaxPlaces * 2) Used.RemoveAt(0);
        Save(UsedPath, Used);
        return sum.DeepClone();
    }
    public static JsonNode AllUsed() => Used.DeepClone();

    public static JsonNode All() => Places.DeepClone();

    /// <summary>Keeps the conversation at a place. An empty one is forgotten.</summary>
    public static void Set(string place, string? log)
    {
        Places.Remove(place); // the latest one goes to the end, the oldest ones fall out
        if (log != null && JsonNode.Parse(log) is JsonArray { Count: > 0 } entries) Places[place] = entries;
        while (Places.Count > MaxPlaces) Places.RemoveAt(0);
        Save(FilePath, Places);
        if (log == null && Used.Remove(place)) Save(UsedPath, Used);
    }

    /// <summary>What was said before the wish of now, for an AI that does not remember it: after a restart or with another model.</summary>
    public static string Before(string place, bool all = false)
    {
        if (Places[place] is not JsonArray log || log.Count < (all ? 1 : 2)) return "";
        var lines = log.SkipLast(all ? 0 : 1).TakeLast(MaxTold).Select(e => e?["me"] is { } me ? $"User{((string?)e["on"] is { } on ? $" (looking at {on})" : "")}: {Short(me)}" : $"You: {Short(e?["text"])}{((string?)e?["state"] == "open" ? " (this change still waits for the yes of the user)" : "")}");
        return $"Your conversation so far, the code may have changed since then:\n{string.Join("\n", lines)}\n\n";
    }

    static string Short(JsonNode? text) => text?.ToString() is { } s ? s.Length > MaxLength ? s[..MaxLength] + "…" : s : "";
}
