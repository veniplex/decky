using System.Runtime.InteropServices;
using System.Text.RegularExpressions;

namespace DeckApp;

/// <summary>
/// Reads which windows there are and guesses from them what the user is doing. Titles stay in the app: scripts, pages and the AI only learn the kind
/// and whether a situation holds. Only the situation editor shows the title of the window that was in front.
/// Kinds: game, video, music, read, write, code, create, chat, web, other.
/// </summary>
static partial class Activity
{
    /// <summary>A window. App is the process name in lower case, Path its file (only read for the one in front).</summary>
    public sealed record Window(string App, string Title, string Path, bool Fullscreen)
    {
        /// <summary>A browser, or a window that shows a web page as an app.</summary>
        public bool Web => Browsers().IsMatch(App) || App is "applicationframehost" or "msedgewebview2";
    }
    /// <summary>Before is the last window in front that was not this app, so the editor can try a situation.</summary>
    public sealed record Seen(Window Front, Window Before, IReadOnlyList<Window> Open);
    static readonly Window Nothing = new("", "", "", false);
    static volatile Seen _seen = new(Nothing, Nothing, []);
    public static Seen Last => _seen;
    static readonly string Self = System.Diagnostics.Process.GetCurrentProcess().ProcessName.ToLowerInvariant();

    static string PathOf(nint window)
    {
        GetWindowThreadProcessId(window, out uint id);
        nint process = OpenProcess(0x1000, false, id); // limited information, which also works for protected games
        if (process == 0) return "";
        try
        {
            var text = new char[1024];
            int length = text.Length;
            return QueryFullProcessImageName(process, 0, text, ref length) ? new string(text, 0, length) : "";
        }
        finally { CloseHandle(process); }
    }

    /// <summary>What the program in front is for, and the kinds of all windows that are open and not minimized.</summary>
    public static (string Front, HashSet<string> Open) Read(string app, bool fullscreen)
    {
        var front = GetForegroundWindow();
        var title0 = TitleOf(front);
        var kind = KindOf(app, title0);
        var first = new Window(app, title0, PathOf(front), fullscreen);
        var windows = new List<Window> { first };
        if (fullscreen && kind == "other" && app != "") kind = "game"; // nothing else fills the whole screen
        var open = new HashSet<string> { kind };
        EnumWindows((window, _) =>
        {
            if (window == front || !IsWindowVisible(window) || IsIconic(window) || Cloaked(window) || TitleOf(window) is not { Length: > 0 } title) return true;
            var name = PageSelector.AppOf(window).ToLowerInvariant();
            open.Add(KindOf(name, title));
            windows.Add(new(name, title, "", false));
            return true;
        }, 0);
        _seen = new(first, app == Self || app == "" ? _seen.Before : first, windows);
        return (kind, open);
    }

    static string KindOf(string app, string title)
    {
        app = app.ToLowerInvariant();
        bool browser = Browsers().IsMatch(app);
        if (browser || app is "applicationframehost" or "msedgewebview2")
        {
            if (MusicSites().IsMatch(title)) return "music";
            if (VideoSites().IsMatch(title)) return "video";
            if (ReadingTitles().IsMatch(title)) return "read";
            if (CodeSites().IsMatch(title)) return "code";
            if (ChatSites().IsMatch(title)) return "chat";
            if (WritingSites().IsMatch(title)) return "write";
            return browser ? "web" : "other";
        }
        return VideoApps().IsMatch(app) ? "video" : MusicApps().IsMatch(app) ? "music" : ReadingApps().IsMatch(app) ? "read" : WritingApps().IsMatch(app) ? "write"
            : CodeApps().IsMatch(app) ? "code" : CreativeApps().IsMatch(app) ? "create" : ChatApps().IsMatch(app) ? "chat" : "other";
    }

    static string TitleOf(nint window)
    {
        var text = new char[300];
        return new string(text, 0, GetWindowText(window, text, text.Length));
    }

    /// <summary>Windows keeps some windows of store apps around that nobody can see.</summary>
    static bool Cloaked(nint window) => DwmGetWindowAttribute(window, 14, out int cloaked, 4) == 0 && cloaked != 0;

    const RegexOptions Any = RegexOptions.IgnoreCase | RegexOptions.CultureInvariant;
    [GeneratedRegex("^(chrome|firefox|msedge|brave|opera|vivaldi|zen|librewolf|arc|waterfox|chromium)$", Any)] private static partial Regex Browsers();
    [GeneratedRegex("YouTube Music|Spotify|SoundCloud|Deezer|TIDAL|Apple Music", Any)] private static partial Regex MusicSites();
    [GeneratedRegex(@"YouTube|Netflix|Twitch|Disney\+|Prime Video|Mediathek|Joyn|RTL\+|Crunchyroll|Plex|Jellyfin|Vimeo|DAZN|Paramount\+|WOW \||Filme & TV|Media Player", Any)] private static partial Regex VideoSites();
    [GeneratedRegex(@"\.pdf\b|\.epub\b|Kindle|Wikipedia|Kobo|Tolino", Any)] private static partial Regex ReadingTitles();
    [GeneratedRegex("GitHub|GitLab|Stack Overflow|localhost", Any)] private static partial Regex CodeSites();
    [GeneratedRegex("WhatsApp|Discord|Telegram|Messenger|Signal|Microsoft Teams|Slack", Any)] private static partial Regex ChatSites();
    [GeneratedRegex("Google Docs|Google Sheets|Google Slides|Gmail|Outlook|Notion", Any)] private static partial Regex WritingSites();
    [GeneratedRegex("^(vlc|mpv|mpc-hc(64)?|mpc-be(64)?|plex|plex htpc|netflix|potplayer(mini)?(64)?|video.ui|microsoft.media.player|jellyfinmediaplayer|kodi)$", Any)] private static partial Regex VideoApps();
    [GeneratedRegex("^(spotify|tidal|itunes|applemusic|foobar2000|deezer|winamp|musicbee|aimp)$", Any)] private static partial Regex MusicApps();
    [GeneratedRegex("^(acrobat|acrord32|sumatrapdf.*|foxitpdf.*|foxitreader|pdfxedit|okular|kindle|calibre|ebook-viewer|ebook-edit)$", Any)] private static partial Regex ReadingApps();
    [GeneratedRegex(@"^(winword|excel|powerpnt|onenote|outlook|olk|thunderbird|soffice(\.bin)?|notion|obsidian|notepad|notepad\+\+)$", Any)] private static partial Regex WritingApps();
    [GeneratedRegex("^(code|cursor|devenv|rider64|idea64|pycharm64|webstorm64|sublime_text|windowsterminal|powershell|pwsh|cmd|claude|zed|studio64|unity|godot.*|unrealeditor)$", Any)] private static partial Regex CodeApps();
    [GeneratedRegex("^(photoshop|illustrator|afterfx|adobe premiere pro|gimp.*|blender|resolve|krita|mspaint|inkscape|figma|audacity|ableton.*|fl64|obs64|affinity.*|lightroom)$", Any)] private static partial Regex CreativeApps();
    [GeneratedRegex("^(discord|slack|teams|ms-teams|whatsapp.*|telegram|signal|zoom)$", Any)] private static partial Regex ChatApps();

    delegate bool EachWindow(nint window, nint data);
    [DllImport("user32")] static extern bool EnumWindows(EachWindow each, nint data);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(nint window, out uint processId);
    [DllImport("kernel32")] static extern nint OpenProcess(uint access, bool inherit, uint id);
    [DllImport("kernel32")] static extern bool CloseHandle(nint handle);
    [DllImport("kernel32", EntryPoint = "QueryFullProcessImageNameW", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(nint process, int flags, [Out] char[] name, ref int length);
    [DllImport("user32")] static extern nint GetForegroundWindow();
    [DllImport("user32")] static extern bool IsWindowVisible(nint window);
    [DllImport("user32")] static extern bool IsIconic(nint window);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetWindowText(nint window, [Out] char[] text, int length);
    [DllImport("dwmapi")] static extern int DwmGetWindowAttribute(nint window, int attribute, out int value, int size);
}
