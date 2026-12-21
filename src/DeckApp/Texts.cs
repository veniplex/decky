global using static DeckApp.Texts;
using System.Collections.Concurrent;
using System.Globalization;
using System.Text.Json;

namespace DeckApp;

/// <summary>Texts are written in German in the code. The files in editor\languages have them in the other languages, for the editor page too.</summary>
static class Texts
{
    /// <summary>The languages of the app with their own names, and how they write numbers and dates. LANGUAGES in texts.js has the same.</summary>
    public static readonly (string Id, string Name, string Culture)[] Languages =
    [
        ("da", "Dansk", "da-DK"), ("de", "Deutsch", "de-DE"), ("en", "English", "en-US"), ("es", "Español", "es-ES"), ("fr", "Français", "fr-FR"), ("it", "Italiano", "it-IT"),
        ("nl", "Nederlands", "nl-NL"), ("no", "Norsk", "nb-NO"), ("fi", "Suomi", "fi-FI"), ("sv", "Svenska", "sv-SE"), ("zh", "简体中文", "zh-CN"),
    ];
    static readonly ConcurrentDictionary<string, Dictionary<string, string>> Files = new();
    static Dictionary<string, string> In(string language) => Files.GetOrAdd(language, id => id == "de" ? [] :
        JsonSerializer.Deserialize<Dictionary<string, string>>(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "editor", "languages", id + ".json")))!);
    static volatile string _language = "de";
    public static string Language => _language;

    /// <summary>The language of the app that fits Windows, or English.</summary>
    public static string LanguageOfWindows => CultureInfo.CurrentUICulture.TwoLetterISOLanguageName is var id && id is "nb" or "nn" ? "no" : Languages.Any(l => l.Id == id) ? id : "en";

    static CultureInfo? _windows;
    /// <summary>The region set in Windows, whatever the language of the app is.</summary>
    public static CultureInfo Windows => _windows ?? CultureInfo.CurrentCulture;

    public static void UseLanguage(string language)
    {
        _windows ??= CultureInfo.CurrentCulture;
        _language = language;
        CultureInfo.DefaultThreadCurrentCulture = CultureInfo.GetCultureInfo(Languages.First(l => l.Id == language).Culture);
    }

    public static string T(string german, params object[] values)
    {
        var text = In(_language).GetValueOrDefault(german, german);
        return values.Length == 0 ? text : string.Format(text, values);
    }

    /// <summary>A text in every language, to recognize a name that came from the app.</summary>
    public static IEnumerable<string> InEvery(string german) => Languages.Select(l => In(l.Id).GetValueOrDefault(german, german));
}
