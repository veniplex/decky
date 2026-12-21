using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace DeckApp;

/// <summary>The time zone and how times and dates are written. All of it is as in Windows until the user says otherwise in the settings.</summary>
static class Clock
{
    /// <summary>Patterns for the date that can be chosen besides "system".</summary>
    public static readonly string[] DateStyles = ["dd.MM.yyyy", "dd/MM/yyyy", "MM/dd/yyyy", "yyyy-MM-dd"];
    static volatile TimeZoneInfo _zone = TimeZoneInfo.Local;
    static volatile string _time = "HH:mm", _date = "dd.MM.yyyy";

    public static TimeZoneInfo Zone => _zone;
    public static DateTime Now => TimeZoneInfo.ConvertTime(DateTimeOffset.UtcNow, _zone).DateTime;

    public static void Use(Settings settings)
    {
        _zone = Find(settings.Zone) ?? TimeZoneInfo.Local;
        _time = settings.Hours switch { "24" => "HH:mm", "12" => "h:mm tt", _ => Texts.Windows.DateTimeFormat.ShortTimePattern };
        _date = DateStyles.Contains(settings.Dates) ? settings.Dates : Texts.Windows.DateTimeFormat.ShortDatePattern;
    }
    public static TimeZoneInfo? Find(string? id) => !string.IsNullOrEmpty(id) && TimeZoneInfo.TryFindSystemTimeZoneById(id, out var zone) ? zone : null;

    /// <summary>The time now, or of seconds since 1970, for time(format, seconds) in code.</summary>
    /// <param name="format">A format of .NET, or "time", "seconds" (the time with seconds), "date" and "day" (the date without the year) as in the settings.</param>
    public static string Text(string format, double seconds) =>
        Text(format, seconds < 0 ? Now : TimeZoneInfo.ConvertTime(DateTimeOffset.FromUnixTimeSeconds((long)Math.Min(seconds, 4e9)), _zone).DateTime);
    public static string Text(string format, DateTime at) => format switch
    {
        "time" => at.ToString(_time, CultureInfo.InvariantCulture),
        "seconds" => at.ToString(_time.Replace("mm", "mm:ss"), CultureInfo.InvariantCulture),
        "date" => at.ToString(_date, CultureInfo.InvariantCulture),
        "day" => at.ToString(Regex.Replace(_date, "y+", "").Trim('/', '-', ' '), CultureInfo.InvariantCulture),
        _ => at.ToString(format, CultureInfo.CurrentCulture),
    };
    /// <summary>A time such as "06:45" as in the settings.</summary>
    public static string Text(string time) => TimeOnly.TryParse(time, CultureInfo.InvariantCulture, out var at) ? Text("time", DateTime.Today + at.ToTimeSpan()) : time;

    /// <summary>The IANA name of a zone, such as "Europe/Berlin".</summary>
    public static string NameOf(TimeZoneInfo zone) => zone.HasIanaId ? zone.Id
        : TimeZoneInfo.TryConvertWindowsIdToIanaId(zone.Id, RegionInfo.CurrentRegion.TwoLetterISORegionName, out var id) || TimeZoneInfo.TryConvertWindowsIdToIanaId(zone.Id, out id) ? id : "Europe/Berlin";

    /// <summary>What Windows says, for the settings in the editor.</summary>
    public static object System => new { zone = NameOf(TimeZoneInfo.Local), time = Texts.Windows.DateTimeFormat.ShortTimePattern, date = Texts.Windows.DateTimeFormat.ShortDatePattern };
}

/// <summary>What the user told the app about themselves. It is only in the config file. Decky learns the name, so that it can use it.</summary>
static class User
{
    static volatile string _json = "{\"name\":\"\",\"birthday\":\"\"}";
    /// <summary>For user in the code of keys: name and birthday ("1990-05-24", or "05-24" without a year), both can be empty.</summary>
    public static string Json => _json;
    public static void Use(Settings settings) => _json = JsonSerializer.Serialize(new { name = settings.Name?.Trim() ?? "", birthday = settings.Birthday ?? "" });
}
