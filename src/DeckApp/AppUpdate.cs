using System.Net.Http.Headers;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.Json;

namespace DeckApp;

/// <summary>
/// Looks for a newer version of the app among the releases of its GitHub repository: the newest release whose tag is a version
/// such as "v1.2.0", with the lines below "What's new" in its notes. A beta also finds newer betas. Without a repository it asks nobody.
/// The setup is only started after its proof (UpdateProof) and its checksum were right.
/// </summary>
static class AppUpdate
{
    /// <summary>"owner/name" on GitHub.</summary>
    public static readonly string Repository = Program.Testing && Environment.GetEnvironmentVariable("DECKAPP_UPDATE_REPO") is { Length: > 0 } test ? test : "veniplex/decky";

    /// <summary>A version such as 1.0.0 or 1.0.0-beta.2. A beta comes before the version it is for.</summary>
    public sealed record AppVersion(Version Number, int[] Beta) : IComparable<AppVersion>
    {
        public bool IsBeta => Beta.Length > 0;
        public static AppVersion? Parse(string text)
        {
            var parts = text.TrimStart('v', 'V').Split('+')[0].Split('-', 2);
            if (!Version.TryParse(parts[0], out var number)) return null;
            var beta = parts.Length < 2 ? [] : parts[1].Split('.').Select(p => p switch { "alpha" => 0, "beta" => 1, "rc" => 2, _ => int.TryParse(p, out int n) ? n : -1 }).ToArray();
            return beta.Contains(-1) ? null : new(new(number.Major, number.Minor, Math.Max(0, number.Build)), beta);
        }
        public int CompareTo(AppVersion? other)
        {
            if (other == null) return 1;
            int number = Number.CompareTo(other.Number);
            if (number != 0) return number;
            if (IsBeta != other.IsBeta) return IsBeta ? -1 : 1;
            return Beta.AsSpan().SequenceCompareTo(other.Beta);
        }
    }

    /// <summary>As it is written in the project file, such as 1.0.0-beta.1.</summary>
    public static readonly string Name = Assembly.GetExecutingAssembly().GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion ?? "1.0.0";
    static readonly AppVersion Current = AppVersion.Parse(Name) ?? new(new(1, 0, 0), []);

    public sealed record Release(string Name, AppVersion Version, List<string> Changes, string? Setup, string? Hash, string? Proof);
    static Release? _latest;
    static DateTime _checked = DateTime.MinValue;
    static string? _problem;
    /// <summary>Of the newest version: "good", "bad", or null while nobody could look.</summary>
    static string? _proof;
    static readonly HttpClient Http = CreateClient();

    static HttpClient CreateClient()
    {
        var client = new HttpClient { Timeout = TimeSpan.FromSeconds(15) };
        client.DefaultRequestHeaders.UserAgent.Add(new ProductInfoHeaderValue("Decky", Name));
        client.DefaultRequestHeaders.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github+json"));
        return client;
    }

    /// <summary>Asks GitHub at most every six hours, or now when <paramref name="now"/> is set.</summary>
    public static async Task Check(bool now = false)
    {
        if (Repository.Length == 0 || !now && DateTime.UtcNow - _checked < TimeSpan.FromHours(6)) return;
        _checked = DateTime.UtcNow;
        try
        {
            using var answer = await Http.GetAsync($"https://api.github.com/repos/{Repository}/releases?per_page=30");
            using var json = JsonDocument.Parse(await answer.EnsureSuccessStatusCode().Content.ReadAsStringAsync());
            var newest = json.RootElement.EnumerateArray().Where(r => !r.GetProperty("draft").GetBoolean())
                .Select(r => (Root: r, Version: AppVersion.Parse(r.GetProperty("tag_name").GetString() ?? "")))
                .Where(r => r.Version != null && (Current.IsBeta || !r.Version.IsBeta && !r.Root.GetProperty("prerelease").GetBoolean())).MaxBy(r => r.Version);
            if (newest.Version == null || newest.Version.CompareTo(Current) <= 0) Clean();
            if (newest.Version == null) { _problem = null; return; }
            var root = newest.Root;
            var notes = root.TryGetProperty("body", out var body) ? body.GetString() ?? "" : "";
            var news = notes.Split("\n## ").FirstOrDefault(s => s.TrimStart('#', ' ').StartsWith("What's new")) ?? notes;
            var changes = news.Split('\n').Select(l => l.Trim()).Where(l => l.StartsWith("- ") || l.StartsWith("* ")).Select(l => l[2..].Trim()).Where(l => l.Length > 0).Take(30).ToList();
            var files = root.GetProperty("assets").EnumerateArray().ToDictionary(a => a.GetProperty("name").GetString()!);
            var setup = files.FirstOrDefault(f => f.Key.StartsWith("Decky-Setup-") && f.Key.EndsWith(".exe"));
            string? Link(string? name) => name != null && files.TryGetValue(name, out var file) ? file.GetProperty("browser_download_url").GetString() : null;
            string? hash = setup.Key != null && setup.Value.TryGetProperty("digest", out var digest) && digest.GetString() is ['s', 'h', 'a', '2', '5', '6', ':', .. var hex] ? hex : null;
            _latest = new((root.GetProperty("tag_name").GetString() ?? "").TrimStart('v', 'V'), newest.Version, changes, Link(setup.Key), hash, Link(setup.Key + ".sigstore.json"));
            _problem = null;
            _proof = null;
            if (Newer) await Prove(_latest);
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or JsonException or KeyNotFoundException or InvalidOperationException)
        {
            _problem = e.Message;
            _checked = DateTime.UtcNow.AddHours(-5); // tries again in an hour
            Log.Write($"App update: {e.Message}");
        }
    }

    /// <summary>Whether GitHub built the setup from the code of the repository. A release without a proof counts as a wrong one.</summary>
    static async Task Prove(Release release)
    {
        try
        {
            if (release is not { Setup: not null, Hash: { } hash, Proof: { } proof }) throw new CryptographicException("The release has no proof");
            UpdateProof.Check(await Http.GetStringAsync(proof), hash, $"https://github.com/{Repository}/.github/workflows/release.yml@refs/heads/main");
            _proof = "good";
        }
        catch (Exception e) when (e is CryptographicException or System.Formats.Asn1.AsnContentException or JsonException or KeyNotFoundException or InvalidOperationException or FormatException or IndexOutOfRangeException)
        {
            _proof = "bad";
            Log.Write($"App update {release.Name}: {e.Message}");
        }
    }

    static readonly string Folder = Path.Combine(Path.GetTempPath(), "Decky-Update");
    static void Clean()
    {
        try { if (Directory.Exists(Folder)) Directory.Delete(Folder, true); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { } // the setup is still open
    }

    static CancellationTokenSource? _stop;
    public static void Stop() => _stop?.Cancel();

    /// <summary>Loads the setup of the newest version, compares it with the checksum that was proven, and starts it. Gives a text when that failed, an empty one when the user stopped it.</summary>
    /// <param name="tell">Gets the step, "load" or "check", and how many bytes are there and will be.</param>
    public static async Task<string?> Install(Action<string, long, long> tell)
    {
        if (_latest is not { Setup: { } link, Hash: { } hash } || _proof != "good") return T("Dieses Update ist nicht geprüft und wird nicht installiert.");
        try
        {
            var stop = _stop = new CancellationTokenSource();
            Clean();
            Directory.CreateDirectory(Folder);
            var path = Path.Combine(Folder, $"Decky-Setup-{_latest.Name}.exe");
            using (var answer = await Http.GetAsync(link, HttpCompletionOption.ResponseHeadersRead, stop.Token))
            await using (var from = await answer.EnsureSuccessStatusCode().Content.ReadAsStreamAsync(stop.Token))
            await using (var file = File.Create(path))
            {
                var part = new byte[1 << 20];
                long done = 0, told = 0, total = answer.Content.Headers.ContentLength ?? 0;
                for (int n; (n = await from.ReadAsync(part, stop.Token)) > 0;)
                {
                    await file.WriteAsync(part.AsMemory(0, n), stop.Token);
                    done += n;
                    if (Environment.TickCount64 - told < 200) continue;
                    told = Environment.TickCount64;
                    tell("load", done, total);
                }
            }
            tell("check", 0, 0);
            // nobody can change the file between the check and the start
            await using var setup = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
            if (Convert.ToHexStringLower(await SHA256.HashDataAsync(setup)) != hash)
            {
                _proof = "bad";
                Log.Write($"App update {_latest.Name}: the checksum is wrong");
                return T("Die geladene Datei ist nicht die geprüfte. Sie wird nicht installiert.");
            }
            stop.Token.ThrowIfCancellationRequested();
            System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(path) { UseShellExecute = true })?.Dispose();
            return null;
        }
        catch (OperationCanceledException) when (_stop?.IsCancellationRequested == true) { return ""; }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or IOException or UnauthorizedAccessException or System.ComponentModel.Win32Exception)
        {
            Log.Write($"App update: {e.Message}");
            return T("Das Update konnte nicht geladen werden. Versuch es später noch mal.");
        }
    }

    public static bool HasSource => Repository.Length > 0;
    static bool Newer => _latest?.Version.CompareTo(Current) > 0;
    public static string? NewVersion => Newer ? _latest!.Name : null;
    public static string? Problem => _problem;
    /// <summary>The newest version is not from the code of the repository.</summary>
    public static bool Forged => _proof == "bad";

    static readonly string ToldFile = Path.Combine(ConfigStore.Folder, "update.txt");
    /// <summary>Looks for a new version and gives its name, but each version only once.</summary>
    public static async Task<string?> Unheard()
    {
        await Check();
        if (NewVersion is not { } version || File.Exists(ToldFile) && File.ReadAllText(ToldFile) == version) return null;
        File.WriteAllText(ToldFile, version);
        return version;
    }

    /// <summary>Only an installed app has it.</summary>
    public static readonly string Uninstaller = Path.Combine(AppContext.BaseDirectory, "Uninstall.exe");
    public static void Uninstall() => System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(Uninstaller, "/uninstall") { UseShellExecute = true })?.Dispose();

    /// <summary>What the editor shows, like for the helper.</summary>
    public static object State() => new
    {
        installed = Name, beta = Current.IsBeta, latest = _latest?.Name, update = Newer, proof = _proof,
        changes = Newer ? new[] { new { version = _latest!.Name, items = _latest.Changes } } : [],
        page = _latest == null ? null : $"https://github.com/{Repository}/releases/tag/v{_latest.Name}", source = Repository.Length > 0, problem = _problem, removable = File.Exists(Uninstaller),
    };
}
