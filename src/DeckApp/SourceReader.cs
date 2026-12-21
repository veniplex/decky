using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Xml.Linq;

namespace DeckApp;

/// <summary>One value found in a source. Number is empty for texts.</summary>
sealed record Reading(string Id, double? Number, string Text, string Unit = "");

/// <summary>Reads files, addresses and programs and finds the values in them, whatever common format they have.</summary>
static partial class SourceReader
{
    const int MaxBytes = 2_000_000, MaxReadings = 300;
    static readonly TimeSpan Timeout = TimeSpan.FromSeconds(10);
    static readonly HttpClient Http = CreateClient();

    static HttpClient CreateClient()
    {
        var client = new HttpClient { Timeout = Timeout, MaxResponseContentBufferSize = MaxBytes };
        client.DefaultRequestHeaders.UserAgent.ParseAdd($"Decky/{AppUpdate.Name}");
        return client;
    }

    /// <summary>The path may contain * and ? in the file name, then the newest file counts, and variables such as %APPDATA%.</summary>
    public static string PickFile(string path)
    {
        path = Environment.ExpandEnvironmentVariables(path.Trim().Trim('"'));
        var name = Path.GetFileName(path);
        if (!name.Contains('*') && !name.Contains('?')) return File.Exists(path) ? path : throw new FileNotFoundException(T("Die Datei gibt es nicht: {0}", path));
        var folder = Path.GetDirectoryName(path);
        if (!Directory.Exists(folder)) throw new DirectoryNotFoundException(T("Den Ordner gibt es nicht: {0}", folder!));
        var files = Directory.GetFiles(folder, name);
        if (files.Length == 0) throw new FileNotFoundException(T("Keine Datei passt zu {0}", name));
        return files.MaxBy(File.GetLastWriteTimeUtc)!;
    }

    public static string ReadFile(string path)
    {
        using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        if (stream.Length > MaxBytes) throw new InvalidDataException(T("Die Datei ist größer als 2 MB."));
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }

    public static async Task<string> ReadWeb(string address)
    {
        if (!Uri.TryCreate(address.Trim(), UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https"))
            throw new InvalidDataException(T("Die Adresse muss mit http:// oder https:// beginnen."));
        return await Http.GetStringAsync(uri);
    }

    /// <summary>Calls an address with method, headers and body. A body that is not a text is sent as JSON.</summary>
    public static async Task Request(string address, Dictionary<string, JsonElement>? options)
    {
        if (!Uri.TryCreate(address.Trim(), UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https"))
            throw new InvalidDataException(T("Die Adresse muss mit http:// oder https:// beginnen."));
        var body = options?.GetValueOrDefault("body") ?? default;
        bool sends = body.ValueKind is not (JsonValueKind.Undefined or JsonValueKind.Null), text = body.ValueKind == JsonValueKind.String;
        using var request = new HttpRequestMessage(new HttpMethod(options?.GetValueOrDefault("method") is { ValueKind: JsonValueKind.String } method ? method.GetString()!.ToUpperInvariant() : sends ? "POST" : "GET"), uri);
        if (sends) request.Content = new StringContent(text ? body.GetString()! : body.GetRawText(), System.Text.Encoding.UTF8, text ? "text/plain" : "application/json");
        if (options?.GetValueOrDefault("headers") is { ValueKind: JsonValueKind.Object } headers)
            foreach (var header in headers.EnumerateObject())
                if (!request.Headers.TryAddWithoutValidation(header.Name, header.Value.ToString()) && request.Content != null)
                {
                    request.Content.Headers.Remove(header.Name);
                    request.Content.Headers.TryAddWithoutValidation(header.Name, header.Value.ToString());
                }
        using var answer = await Http.SendAsync(request);
        answer.EnsureSuccessStatusCode();
    }

    /// <summary>Starts a program without a window and returns what it prints.</summary>
    public static async Task<string> ReadProgram(string command)
    {
        var parts = CommandLine().Match(command.Trim());
        var start = new ProcessStartInfo(Environment.ExpandEnvironmentVariables(parts.Groups[1].Value.Trim('"')), parts.Groups[2].Value)
        {
            UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true,
        };
        using var process = Process.Start(start)!;
        using var timeout = new CancellationTokenSource(Timeout);
        try
        {
            var errors = process.StandardError.ReadToEndAsync(timeout.Token);
            var output = await process.StandardOutput.ReadToEndAsync(timeout.Token);
            await process.WaitForExitAsync(timeout.Token);
            if (output.Trim() == "" && (await errors).Trim() is { Length: > 0 } error) throw new InvalidDataException(error);
            return output;
        }
        catch (OperationCanceledException)
        {
            process.Kill(entireProcessTree: true);
            throw new TimeoutException(T("Das Programm hat nach 10 Sekunden nicht geantwortet."));
        }
    }

    /// <summary>Understands JSON, XML, Steam's key files, tables, "name: value" lines and plain text.</summary>
    public static List<Reading> Parse(string text)
    {
        var found = new List<Reading>();
        text = text.Trim().TrimStart('﻿');
        if (text == "") return found;
        if (text[0] is '{' or '[' && TryJson(text, found) || text[0] == '<' && TryXml(text, found) || text[0] == '"' && TrySteam(text, found)) return found;
        found.Clear();
        var lines = text.Split('\n', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        foreach (char separator in ";\t,")
        {
            var names = lines[0].Split(separator, StringSplitOptions.TrimEntries);
            if (names.Length < 2 || lines.Length < 2 || lines[1].Split(separator).Length != names.Length) continue;
            for (int row = 1; row < lines.Length; row++)
            {
                var cells = lines[row].Split(separator, StringSplitOptions.TrimEntries);
                for (int i = 0; i < Math.Min(cells.Length, names.Length); i++)
                    Add(found, names[i].Trim('"') + (lines.Length > 2 ? $" {row}" : ""), cells[i].Trim('"'));
            }
            return found;
        }
        for (int i = 0; i < lines.Length; i++)
            if (NamedLine().Match(lines[i]) is { Success: true } named) Add(found, named.Groups[1].Value.Trim(), named.Groups[2].Value.Trim().Trim('"'));
            else if (!lines[i].StartsWith('[')) Add(found, lines.Length == 1 ? "Text" : $"Zeile {i + 1}", lines[i]);
        return found;
    }

    static bool TryJson(string text, List<Reading> found)
    {
        try
        {
            using var json = JsonDocument.Parse(text);
            AddJson(found, "", json.RootElement);
            return true;
        }
        catch (JsonException) { return false; }
    }

    public static void AddJson(List<Reading> found, string path, JsonElement element)
    {
        string Below(object name) => path == "" ? $"{name}" : $"{path}.{name}";
        switch (element.ValueKind)
        {
            case JsonValueKind.Object: foreach (var child in element.EnumerateObject()) AddJson(found, Below(child.Name), child.Value); break;
            case JsonValueKind.Array: int i = 0; foreach (var child in element.EnumerateArray()) AddJson(found, Below(i++), child); break;
            case JsonValueKind.Number: AddOnce(found, new Reading(path == "" ? "Wert" : path, element.GetDouble(), "")); break;
            case JsonValueKind.String: Add(found, path == "" ? "Text" : path, element.GetString()!); break;
            case JsonValueKind.True or JsonValueKind.False: AddOnce(found, new Reading(path, null, element.GetBoolean() ? T("ja") : T("nein"))); break;
        }
    }

    static bool TryXml(string text, List<Reading> found)
    {
        void Walk(XElement element, string path)
        {
            foreach (var attribute in element.Attributes().Where(a => !a.IsNamespaceDeclaration)) Add(found, path + attribute.Name.LocalName, attribute.Value);
            foreach (var group in element.Elements().GroupBy(e => e.Name.LocalName))
                foreach (var (i, child) in group.Index())
                {
                    var name = path + group.Key + (i > 0 ? $" {i + 1}" : "");
                    if (!child.HasElements && child.Value != "") Add(found, name, child.Value.Trim());
                    Walk(child, name + ".");
                }
        }
        try { Walk(XDocument.Parse(text).Root!, ""); return true; }
        catch (System.Xml.XmlException) { return false; }
    }

    /// <summary>Steam writes "name" "value" pairs and "name" { ... } groups.</summary>
    static bool TrySteam(string text, List<Reading> found)
    {
        var groups = new Stack<string>();
        string? name = null;
        foreach (Match token in SteamToken().Matches(text))
        {
            if (token.Value == "{") { groups.Push(name ?? ""); name = null; }
            else if (token.Value == "}") { if (!groups.TryPop(out _)) return false; }
            else if (name == null) name = token.Groups[1].Value;
            else
            {
                Add(found, string.Join('.', groups.Reverse().Skip(1).Append(name)), token.Groups[1].Value.Replace(@"\\", @"\"));
                name = null;
            }
        }
        return found.Count > 0 && groups.Count == 0;
    }

    static void Add(List<Reading> found, string id, string text)
    {
        var number = NumberWithUnit().Match(text);
        AddOnce(found, number.Success && double.TryParse(number.Groups[1].Value.Replace(',', '.'), NumberStyles.Float, CultureInfo.InvariantCulture, out var value)
            ? new Reading(id, value, "", number.Groups[2].Value) : new Reading(id, null, text));
    }

    static void AddOnce(List<Reading> found, Reading reading)
    {
        if (found.Count < MaxReadings && reading.Id != "" && !found.Exists(r => r.Id == reading.Id)) found.Add(reading);
    }

    [GeneratedRegex(@"^(""[^""]+""|\S+)\s*(.*)$", RegexOptions.Singleline)] private static partial Regex CommandLine();
    [GeneratedRegex(@"^([\p{L}_][^:=""]{0,60}?)\s*[:=]\s*(.+)$")] private static partial Regex NamedLine();
    [GeneratedRegex(@"""((?:[^""\\]|\\.)*)""|[{}]")] private static partial Regex SteamToken();
    // Up to 15 digits, because longer ones are ids and do not fit into a double.
    [GeneratedRegex(@"^([-+]?(?:0|[1-9]\d{0,14})(?:[.,]\d+)?)\s*([^\d\s.,:;/\-]{0,6}(?:/[a-z]{1,3})?)$")] private static partial Regex NumberWithUnit();
}
