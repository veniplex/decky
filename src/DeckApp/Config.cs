using System.ComponentModel;
using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using YamlDotNet.Core;
using YamlDotNet.Core.Events;
using YamlDotNet.Serialization;
using YamlDotNet.Serialization.NamingConventions;

namespace DeckApp;

/// <summary>
/// The YAML config, also sent to the editor as JSON. Property defaults are repeated as DefaultValue attributes,
/// because the serializer leaves out values that equal them.
/// </summary>
sealed partial class Config
{
    public const string DefaultPage = "default";

    public int Version { get; set; }
    public string LhmUrl { get; set; } = "http://localhost:8085/data.json";
    public Settings Settings { get; set; } = new();
    /// <summary>Own blocks. Those that come with the app are in Library.</summary>
    public List<Block> Blocks { get; set; } = [];
    /// <summary>Own actions. They can be chosen for every key and used in code, see ActionScript.</summary>
    public List<Block> Actions { get; set; } = [];
    /// <summary>Categories the user made for actions. An own action can be in one of them or in a built-in one, see GROUPED in blocks.js.</summary>
    public List<Category> ActionCategories { get; set; } = [];
    /// <summary>Own situations at the PC, see Situations. One with the id of a built-in one replaces it.</summary>
    public List<Block> Situations { get; set; } = [];
    /// <summary>Own categories of the catalog, and built-in ones with a new name. Those have their German name as id.</summary>
    public List<Category> Categories { get; set; } = [];
    /// <summary>The built-in categories the user deleted.</summary>
    public List<string> CategoriesGone { get; set; } = [];
    /// <summary>The category of built-in blocks the user moved, by the id of the block.</summary>
    public Dictionary<string, string> KeyCategories { get; set; } = [];
    /// <summary>The order of all categories and of the keys in them, as far as the user changed it. What is missing comes last.</summary>
    public List<CategoryOrder> CatalogOrder { get; set; } = [];
    public List<Page> Pages { get; set; } = [];
    /// <summary>Pages and deck settings of every deck but the main one, by serial number, see DeckRegistry.</summary>
    public Dictionary<string, DeckPages> Decks { get; set; } = [];

    /// <summary>The config as one deck sees it: its own pages and deck settings in the usual places.</summary>
    public Config ForDeck(string? serial)
    {
        if (DeckRegistry.IsMain(serial)) return this;
        var deck = Decks.GetValueOrDefault(serial!) ?? new DeckPages();
        var view = (Config)MemberwiseClone();
        view.Pages = deck.Pages;
        view.Settings = Settings.Copy();
        (view.Settings.Brightness, view.Settings.Asleep, view.Settings.Off, view.Settings.Quit, view.Settings.Swipe) = (deck.Brightness, deck.Asleep, deck.Off, deck.Quit, deck.Swipe);
        return view;
    }

    /// <summary>The whole config again from one the editor changed while it showed a deck: its pages go back to that deck.</summary>
    public Config FromDeck(string? serial, Config before)
    {
        if (DeckRegistry.IsMain(serial)) return this;
        var whole = (Config)MemberwiseClone();
        whole.Decks = new(Decks) { [serial!] = new DeckPages { Pages = Pages, Brightness = Settings.Brightness, Asleep = Settings.Asleep, Off = Settings.Off, Quit = Settings.Quit, Swipe = Settings.Swipe } };
        whole.Pages = before.Pages;
        whole.Settings = Settings.Copy();
        (whole.Settings.Brightness, whole.Settings.Asleep, whole.Settings.Off, whole.Settings.Quit, whole.Settings.Swipe) = (before.Settings.Brightness, before.Settings.Asleep, before.Settings.Off, before.Settings.Quit, before.Settings.Swipe);
        return whole;
    }

    /// <summary>What goes into the file: decks that are only simulated stay out of it.</summary>
    public Config ForFile()
    {
        if (!Decks.Keys.Any(DeckRegistry.Simulated)) return this;
        var real = (Config)MemberwiseClone();
        real.Decks = new(Decks.Where(d => !DeckRegistry.Simulated(d.Key)));
        return real;
    }

    /// <summary>Moves the keys of pages that were made for 5 x 3 keys to where they belong on another deck: the buddies of the shipped pages to the middle, all others stay in their row and column if there is one, else they take a free place.</summary>
    public void FitTo(DeckModel model)
    {
        if ((model.Columns, model.Rows) == (5, 3)) return;
        foreach (var page in Pages)
        {
            var keys = page.Keys.ToList();
            page.Keys.Clear();
            if (page.Id == DefaultPage || !ShippedNames.ContainsKey(page.Id))
            {
                var rest = new Queue<KeyConfig>();
                foreach (var (number, key) in keys.OrderBy(k => k.Key))
                    if (number > 15) page.Keys[number] = key;
                    else if ((number - 1) % 5 is var x && (number - 1) / 5 is var y && x < model.Columns && y < model.Rows) page.Keys[y * model.Columns + x + 1] = key;
                    else rest.Enqueue(key);
                for (int free = 1; free <= model.Keys && rest.Count > 0; free++) if (!page.Keys.ContainsKey(free)) page.Keys[free] = rest.Dequeue();
                if (rest.Count > 0) Log.Write($"{rest.Count} keys of the page {page.Name} have no place on the {model.Name}");
                continue;
            }
            foreach (var (number, key) in keys)
            {
                int column = (number - 1) % 5, up = Math.Min(2 - (number - 1) / 5, Math.Max(0, model.Rows - 2));
                if (model.Columns > 5) column += (model.Columns - 4) / 2; // in the middle
                else if (column > 2) column--; // closer together
                if (column < model.Columns) page.Keys[(model.Rows - 1 - up) * model.Columns + column + 1] = key;
            }
        }
    }

    const int Oldest = 4;
    /// <summary>What changed in the file, oldest first: the first one makes version 5 out of 4. They stay forever, so an update can skip any number of versions and old backups still open.</summary>
    static readonly Func<string, string>[] Steps = [];
    static string Upgrade(string yaml)
    {
        if (!int.TryParse(VersionLine().Match(yaml).Groups[1].Value, out int version) || version < Oldest || version > Oldest + Steps.Length) throw new InvalidDataException(T("Diese Datei ist von einer anderen Version der App."));
        foreach (var step in Steps.Skip(version - Oldest)) yaml = step(yaml);
        return VersionLine().Replace(yaml, $"version: {Oldest + Steps.Length}", 1);
    }

    public static Config Parse(string yaml)
    {
        yaml = Upgrade(yaml);
        var reader = new DeserializerBuilder().WithNamingConvention(CamelCaseNamingConvention.Instance).WithTypeConverter(new OptionValue()).Build();
        var config = reader.Deserialize<Config>(yaml) ?? throw new InvalidDataException("The config is empty");
        config.Validate();
        config.Localize();
        return config;
    }

    public string ToYaml() => new SerializerBuilder().WithNamingConvention(CamelCaseNamingConvention.Instance).WithTypeConverter(new OptionValue())
        .ConfigureDefaultValuesHandling(DefaultValuesHandling.OmitNull | DefaultValuesHandling.OmitDefaults | DefaultValuesHandling.OmitEmptyCollections)
        .Build().Serialize(this);

    public Page? FindPage(string? id) => Pages.Find(p => p.Id == id);
    /// <summary>The code of an own block or of one that comes with the app.</summary>
    public string? CodeOf(string block, string? style = null) => Blocks.Find(b => b.Id == block)?.Code ?? Library.Find(block, style ?? Library.Standard);
    /// <summary>The names of the pages that come with the app, in German. A page that still has one of them follows the language of the app; a name of the user stays.</summary>
    static readonly Dictionary<string, string> ShippedNames = new() { [DefaultPage] = "Standard", ["Gesperrt"] = "Gesperrt", ["Bildschirmschoner"] = "Bildschirmschoner", ["Ruhezustand"] = "Ruhezustand", ["Beendet"] = "App beendet" };
    public void Localize()
    {
        foreach (var page in Pages.Concat(Decks.Values.SelectMany(d => d.Pages ?? [])))
            if (ShippedNames.TryGetValue(page.Id, out var name) && InEvery(name).Contains(page.Name)) page.Name = InEvery(name).ElementAt(Array.FindIndex(Languages, l => l.Id == Settings.Language));
    }
    /// <summary>Finds the code of every key. Needed after each change and after a change of the language.</summary>
    public void Resolve() { Localize(); foreach (var key in Pages.SelectMany(p => p.Keys.Values)) key.Setup = new(CodeOf(key.Block, key.Style) ?? "", key.Own()); }
    /// <summary>The look for a block without own drawing: one written into its code by id, else the usual one.</summary>
    public static Design DesignOf(string? id) => Array.Find(Design.BuiltIn, d => d.Id == id) ?? Design.Usual;

    public void Validate()
    {
        static void Check(bool ok, string problem) { if (!ok) throw new InvalidDataException(problem); }
        static bool Unique(IEnumerable<string> ids) => ids.All(new HashSet<string>().Add);

        Check(Pages.Any(p => p.Id == DefaultPage) && Decks.Values.All(d => d.Pages.Any(p => p.Id == DefaultPage)), $"Page '{DefaultPage}' is missing");
        Check(Unique(Pages.Select(p => p.Id)) && Unique(Blocks.Select(b => b.Id)) && Unique(Actions.Select(a => a.Id)) && Unique(Categories.Select(c => c.Id)) && Unique(ActionCategories.Select(c => c.Id)), "An id is used twice");
        Check(Settings.Brightness is null or (>= 0 and <= 100), "The brightness must be 0-100");
        Check(Settings.Theme is "system" or "light" or "dark", "The theme must be system, light or dark");
        Check(Settings.Icon is "color" or "system" or "white" or "black" or "color", "The icon must be system, white, black or color");
        Check(Languages.Any(l => l.Id == Settings.Language), $"The language must be one of {string.Join(", ", Languages.Select(l => l.Id))}");
        Check(Library.Styles.Contains(Settings.Style) && Pages.Concat(Decks.Values.SelectMany(d => d.Pages)).SelectMany(p => p.Keys.Values).All(k => k?.Style == null || Library.Styles.Contains(k.Style)), $"The style must be one of {string.Join(", ", Library.Styles)}");
        Check(Settings.AiProvider is "anthropic" or "openai" or "google" or "other", "The AI provider must be anthropic, openai, google or other");
        foreach (var page in Pages.Concat(Decks.Values.SelectMany(d => d.Pages)))
            foreach (var (number, key) in page.Keys)
            {
                Check(DeckModel.IsPlace(number) && key?.Block is { Length: > 0 }, $"Page '{page.Name}', key {number}: no block, or no deck has a place with this number");
                Check(!new[] { key!.Press, key.Hold, key.Double, key.Left, key.Right, key.Tap }.Any(steps => steps?.Exists(s => s.Options?.Values.Any(v => v.ValueKind is JsonValueKind.Object or JsonValueKind.Array) == true) == true), $"Page '{page.Name}', key {number}: the options of a step must be plain values");
            }
    }

    [GeneratedRegex("^#[0-9a-fA-F]{6}$")] public static partial Regex HexColor();
    [GeneratedRegex(@"^version:[ \t]*(\d{1,4})[ \t]*(?=\r?$)", RegexOptions.Multiline)] private static partial Regex VersionLine();
}

sealed class DeckPages
{
    public List<Page> Pages { get; set; } = [new Page { Id = Config.DefaultPage, Name = "Standard" }];
    public int? Brightness { get; set; }
    [DefaultValue("same")] public string Asleep { get; set; } = "same";
    [DefaultValue("logo")] public string Off { get; set; } = "logo";
    [DefaultValue("logo")] public string Quit { get; set; } = "logo";
    [DefaultValue(true)] public bool Swipe { get; set; } = true;
}

sealed class Settings
{
    public Settings Copy() => (Settings)MemberwiseClone();
    /// <summary>Percent. Empty leaves the deck as it is.</summary>
    public int? Brightness { get; set; }
    /// <summary>What the deck shows while the PC is locked: "page" (the page with the trigger), "dark" or "same".</summary>
    [DefaultValue("page")] public string Locked { get; set; } = "page";
    /// <summary>What the deck shows while the PC sleeps: "same" (what it showed), "dark" or "page:" and the id of a page.</summary>
    [DefaultValue("same")] public string Asleep { get; set; } = "same";
    /// <summary>What the deck shows when Windows shuts down, if it still has power: "logo" (the Elgato logo), "dark", "same" or "page:" and an id.</summary>
    [DefaultValue("logo")] public string Off { get; set; } = "logo";
    /// <summary>What the deck shows once the app is closed, until it starts again: "logo" (the Elgato logo), "dark" or "page:" and an id.</summary>
    [DefaultValue("logo")] public string Quit { get; set; } = "logo";
    /// <summary>Swiping over the touch strip changes the page.</summary>
    [DefaultValue(true)] public bool Swipe { get; set; } = true;
    /// <summary>The design of the built-in keys in the catalog, one of Library.Styles. New keys keep it as their own.</summary>
    [DefaultValue(Library.Standard)] public string Style { get; set; } = Library.Standard;
    /// <summary>Colors of the editor: "system", "light" or "dark".</summary>
    [DefaultValue("system")] public string Theme { get; set; } = "system";
    /// <summary>The icon in the taskbar: "system" (white on a dark taskbar, black on a light one), "white", "black" or "color".</summary>
    [DefaultValue("color")] public string Icon { get; set; } = "color";
    /// <summary>Closing the editor window only hides it, the app runs on in the tray.</summary>
    [DefaultValue(true)] public bool HideOnClose { get; set; } = true;
    /// <summary>The guide of the first start was finished or skipped.</summary>
    public bool Welcomed { get; set; }
    /// <summary>One of Texts.Languages, such as "de" or "en".</summary>
    [DefaultValue("de")] public string Language { get; set; } = "de";
    public string? Name { get; set; }
    /// <summary>"1990-05-24", or "05-24" without a year.</summary>
    public string? Birthday { get; set; }
    /// <summary>Where the user is, for keys without an own place. Empty takes the city of the time zone, see Weather.</summary>
    public string? Place { get; set; }
    /// <summary>The time zone, such as "Europe/Berlin". Empty is the one of Windows, see Clock.</summary>
    public string? Zone { get; set; }
    /// <summary>"system", "24" or "12".</summary>
    [DefaultValue("system")] public string Hours { get; set; } = "system";
    /// <summary>"system" or one of Clock.DateStyles.</summary>
    [DefaultValue("system")] public string Dates { get; set; } = "system";
    /// <summary>Shows the AI button in the editor.</summary>
    public bool Ai { get; set; }
    /// <summary>"anthropic", "openai", "google" or "other" with an own address. The API key is not here, see Secrets.</summary>
    [DefaultValue("anthropic")] public string AiProvider { get; set; } = "anthropic";
    public string? AiAddress { get; set; }
    public string? AiModel { get; set; }
    /// <summary>Enter sends what was written to Decky. Otherwise it starts a new line, and Ctrl+Enter sends.</summary>
    [DefaultValue(true)] public bool AiEnter { get; set; } = true;
    /// <summary>The three suggestions in the chat. Each time they are thought of costs a small request.</summary>
    [DefaultValue(true)] public bool AiIdeas { get; set; } = true;
    /// <summary>Shows under the text box what the conversation used up.</summary>
    [DefaultValue(true)] public bool AiTokens { get; set; } = true;
    /// <summary>Decky shows what it wants to change and waits for a yes. Otherwise it changes it at once.</summary>
    public bool AiAsk { get; set; }
    /// <summary>Who writes down what the user says, see Speech: "" (off), "openai", "groq", "google" or "other" with an own address. Keys are shared with AiProvider.</summary>
    [DefaultValue("")] public string SpeechProvider { get; set; } = "";
    public string? SpeechAddress { get; set; }
    public string? SpeechModel { get; set; }
    /// <summary>What was said is sent at once, instead of going into the text box first.</summary>
    public bool SpeechSend { get; set; }
    /// <summary>The language the user talks with Decky in, one of Texts.Languages. Empty is the language of the app.</summary>
    public string? SpeechLanguage { get; set; }
    /// <summary>The voice of Decky in voice mode: empty (the one of Windows for the language), "win:" and the name of a voice of Windows, or "openai:" and one of OpenAI.</summary>
    public string? SpeechVoice { get; set; }
    /// <summary>How fast that voice speaks, 0.25 to 1.5. 1 is how it speaks by itself, empty is the standard, see Live.</summary>
    public double? SpeechSpeed { get; set; }
    /// <summary>What writes down the user in voice mode with OpenAI: a live model, "same" for SpeechModel after every turn, empty for Live.Ears.</summary>
    public string? SpeechLive { get; set; }
    /// <summary>What speaks with a voice of OpenAI: a realtime model or a tts model, which reads sentence by sentence, empty for Live.Mouth.</summary>
    public string? SpeechMouth { get; set; }
    /// <summary>Lets other AI programs connect, see McpServer.</summary>
    public bool Mcp { get; set; }
    /// <summary>The colors offered in every color field, as #RRGGBB. Empty takes the standard colors.</summary>
    public List<string>? Colors { get; set; }
}

sealed class Page
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public Trigger When { get; set; } = new();
    /// <summary>The number of a key counts from 1 at the top left, row by row. Dials start at 101, the info bar is 201 and the touch points next to it are 211 and 212, see DeckModel.</summary>
    public Dictionary<int, KeyConfig> Keys { get; set; } = [];
    /// <summary>An image over the whole touch strip, instead of one field for each dial.</summary>
    public string? Strip { get; set; }
    /// <summary>JavaScript that draws the whole page, or the name of a scene that comes with the app, see Scene. Keys of the page lie on top of it.</summary>
    [YamlMember(ScalarStyle = ScalarStyle.Literal)] public string? Scene { get; set; }
    public string? By { get; set; }
    public string? At { get; set; }
}

/// <summary>When a page appears by itself. Order: locked, idle, situations, focused, running, default page.</summary>
sealed class Trigger
{
    public bool Locked { get; set; }
    public List<string> Focused { get; set; } = [];
    public List<string> Running { get; set; } = [];
    /// <summary>Ids of situations: the page comes while one of them holds.</summary>
    public List<string> Situations { get; set; } = [];
    /// <summary>Minutes without mouse, keyboard or deck. The page is a screensaver then: the first press only ends it.</summary>
    public double? Idle { get; set; }
    /// <summary>Does not appear by itself for now.</summary>
    public bool Off { get; set; }
}

/// <summary>A key shows a block. What was set on this key alone is here, everything else is in the code of the block.</summary>
sealed class KeyConfig
{
    /// <summary>Id of an own block or of one that comes with the app.</summary>
    public string Block { get; set; } = "";
    /// <summary>Values of the options that differ from the block.</summary>
    public Dictionary<string, JsonElement> Options { get; set; } = [];
    /// <summary>The design of a built-in key, one of Library.Styles. Empty is the standard one.</summary>
    [YamlMember(DefaultValuesHandling = DefaultValuesHandling.OmitNull)] public string? Style { get; set; }
    /// <summary>Own actions. Without them those of the block apply, and an empty list does nothing.</summary>
    [YamlMember(DefaultValuesHandling = DefaultValuesHandling.OmitNull)] public List<Step>? Press { get; set; }
    [YamlMember(DefaultValuesHandling = DefaultValuesHandling.OmitNull)] public List<Step>? Hold { get; set; }
    [YamlMember(DefaultValuesHandling = DefaultValuesHandling.OmitNull)] public List<Step>? Double { get; set; }
    /// <summary>One step of a dial to the left or right, and a tap on its field.</summary>
    [YamlMember(DefaultValuesHandling = DefaultValuesHandling.OmitNull)] public List<Step>? Left { get; set; }
    [YamlMember(DefaultValuesHandling = DefaultValuesHandling.OmitNull)] public List<Step>? Right { get; set; }
    [YamlMember(DefaultValuesHandling = DefaultValuesHandling.OmitNull)] public List<Step>? Tap { get; set; }
    /// <summary>Seconds between two new values on this key, instead of what the block says. Never below Sensors.Fastest.</summary>
    [YamlMember(DefaultValuesHandling = DefaultValuesHandling.OmitNull)] public double? Every { get; set; }

    /// <summary>What runs on the key, see Config.Resolve.</summary>
    [YamlIgnore, JsonIgnore] public KeySetup Setup { get; set; } = new("", "");

    static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull };
    public string Own() => Options.Count == 0 && Press == null && Hold == null && Double == null && Left == null && Right == null && Tap == null && Every == null ? "" : JsonSerializer.Serialize(new { Options, Press, Hold, Double, Left, Right, Tap, Every }, Json);
}

/// <summary>The code of a block and, as JSON, the options and actions that replace its own. Two keys with the same setup do the same.</summary>
sealed record KeySetup(string Code, string Own);

/// <summary>An own block or an own action. All keys that show or use it change with it.</summary>
sealed class Block
{
    public string Id { get; set; } = "";
    /// <summary>JavaScript that defines everything about it, see KeyScript, ActionScript and ai-guide.md.</summary>
    [YamlMember(ScalarStyle = ScalarStyle.Literal)] public string Code { get; set; } = "";
    /// <summary>Name of the block it is a copy of.</summary>
    public string? From { get; set; }
    /// <summary>Catalog category of an own block: the id of an own one, or the German name of a built-in one such as "Medien". For an action the id of its group. Empty: in none.</summary>
    public string? Category { get; set; }
    /// <summary>The AI program that wrote the code and when. Empty for everything else.</summary>
    public string? By { get; set; }
    public string? At { get; set; }
}

sealed class Category
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
}

sealed class CategoryOrder
{
    /// <summary>The id of an own category, the German name of a built-in one, or empty for the keys without one.</summary>
    public string Id { get; set; } = "";
    public List<string> Keys { get; set; } = [];
}

/// <summary>Writes the value of an option as a plain YAML text, number, true, false or null.</summary>
sealed class OptionValue : IYamlTypeConverter
{
    public bool Accepts(Type type) => type == typeof(JsonElement);

    public object? ReadYaml(IParser parser, Type type, ObjectDeserializer root)
    {
        var scalar = parser.Consume<Scalar>();
        object? value = scalar.Style != ScalarStyle.Plain ? scalar.Value : scalar.Value switch
        {
            "" or "null" or "~" => null, "true" => true, "false" => false,
            var text when double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out double number) && double.IsFinite(number) => number,
            var text => text,
        };
        return JsonSerializer.SerializeToElement(value);
    }

    public void WriteYaml(IEmitter emitter, object? value, Type type, ObjectSerializer serializer)
    {
        var element = (JsonElement)value!;
        bool text = element.ValueKind == JsonValueKind.String;
        emitter.Emit(new Scalar(AnchorName.Empty, TagName.Empty, text ? element.GetString()! : element.ValueKind == JsonValueKind.Undefined ? "null" : element.GetRawText(), text ? ScalarStyle.SingleQuoted : ScalarStyle.Plain, true, true));
    }
}

/// <summary>One action, see Actions.</summary>
sealed class Step
{
    public string Do { get; set; } = "";
    public string? With { get; set; }
    /// <summary>The options of an own action, or method, headers and body of a request.</summary>
    public Dictionary<string, JsonElement>? Options { get; set; }
}
