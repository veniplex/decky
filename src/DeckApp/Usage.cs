using System.Globalization;
using System.Text.Json.Nodes;

namespace DeckApp;

/// <summary>
/// What every model used on each of the last 30 days, over all conversations, kept in usage.json:
/// { day: { "chat name": [input, cached, output, dollars, 1 when a price was missing, seconds heard, seconds spoken] } }.
/// </summary>
static class Usage
{
    const int Days = 30, Fields = 7;
    static readonly string FilePath = Path.Combine(ConfigStore.Folder, "usage.json");
    static readonly JsonObject All = Conversations.Load(FilePath);

    static string Name(DateTime day) => day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    /// <summary>The days that do not count any more go.</summary>
    static void Forget()
    {
        var first = Name(DateTime.Today.AddDays(1 - Days));
        foreach (var day in All.Select(d => d.Key).Where(d => string.CompareOrdinal(d, first) < 0).ToList()) All.Remove(day);
    }
    static double[] Sum(JsonNode? was, params double[] more) => [.. more.Select((n, i) => n + ((double?)(was as JsonArray)?.ElementAtOrDefault(i) ?? 0))];

    public static void Add(Tokens now)
    {
        if (now.Model.Length == 0) return;
        Forget();
        if (All[Name(DateTime.Today)] is not JsonObject day) All[Name(DateTime.Today)] = day = [];
        var key = $"{now.Kind} {now.Model}";
        var sum = Sum(day[key], now.Input, now.Cached, now.Output, now.Dollars ?? 0, 0, now.Heard, now.Spoken);
        sum[4] = now.Dollars == null || (double?)(day[key] as JsonArray)?.ElementAtOrDefault(4) > 0 ? 1 : 0;
        day[key] = new JsonArray([.. sum.Select(n => (JsonNode)n)]);
        Conversations.Save(FilePath, All);
    }

    /// <summary>The models of the last 30 days, the most expensive first.</summary>
    public static object[] Table()
    {
        Forget();
        var sums = new Dictionary<string, double[]>();
        foreach (var (_, day) in All)
            if (day is JsonObject models)
                foreach (var (key, used) in models) sums[key] = Sum(used, sums.GetValueOrDefault(key) ?? new double[Fields]);
        return [.. sums.OrderByDescending(s => s.Value[3]).ThenByDescending(s => s.Value[0]).Select(s => new
        {
            kind = s.Key[..s.Key.IndexOf(' ')], model = s.Key[(s.Key.IndexOf(' ') + 1)..],
            input = s.Value[0], cached = s.Value[1], output = s.Value[2], dollars = s.Value[3], missing = s.Value[4] > 0, heard = s.Value[5], spoken = s.Value[6],
        })];
    }
}
