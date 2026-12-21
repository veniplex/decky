using System.Globalization;
using System.Text.Json;

namespace DeckApp;

/// <summary>What weather() in the code of a key needs to know, and the search for places. All of it comes from open-meteo.com, which needs no key.</summary>
static class Weather
{
    static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    public static string Language { get; set; } = "de";

    public static string? Place { get; set; }
    /// <summary>The city of the time zone, such as Berlin, for users who did not say where they are.</summary>
    public static string Usual => Clock.NameOf(Clock.Zone).Split('/')[^1].Replace('_', ' ');

    public static string Describe() => JsonSerializer.Serialize(new { place = string.IsNullOrWhiteSpace(Place) ? Usual : Place.Trim(), language = Language, metric = RegionInfo.CurrentRegion.IsMetric }, Json);

    /// <param name="Value">What the option of the key keeps: the name and where it is, as names occur more than once.</param>
    /// <param name="Note">Region and country.</param>
    public sealed record Found(string Name, string Note, string Value);

    /// <summary>Places that start with a text. Null when the service does not answer.</summary>
    public static async Task<List<Found>?> Search(string text)
    {
        if (text.Trim().Length < 2) return [];
        try
        {
            using var answer = JsonDocument.Parse(await SourceReader.ReadWeb($"https://geocoding-api.open-meteo.com/v1/search?count=6&language={Language}&name={Uri.EscapeDataString(text.Trim())}"));
            if (!answer.RootElement.TryGetProperty("results", out var results)) return [];
            return [.. results.EnumerateArray().Select(r =>
            {
                string Text(string name) => r.TryGetProperty(name, out var value) ? value.GetString() ?? "" : "";
                return new Found(Text("name"), string.Join(", ", new[] { Text("admin3"), Text("admin1"), Text("country") }.Where(x => x != "" && x != Text("name")).Distinct()),
                    FormattableString.Invariant($"{Text("name")} ({r.GetProperty("latitude").GetDouble():0.###}, {r.GetProperty("longitude").GetDouble():0.###})"));
            })];
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or JsonException or InvalidDataException or InvalidOperationException) { Log.Write($"Places: {e.Message}"); return null; }
    }
}
