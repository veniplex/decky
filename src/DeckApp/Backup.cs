using System.IO.Compression;
using System.Text.Json;

namespace DeckApp;

/// <summary>
/// One file with everything the user made: pages, blocks, actions, settings, own images and the known decks.
/// Keys and tokens stay out, because Windows encrypts them for this user on this PC.
/// </summary>
static class Backup
{
    const string ConfigEntry = "config.yaml", DecksEntry = "decks.json", ImagePrefix = "images/";
    const long MaxBytes = 500_000_000;

    public static void Export(Config config, string path)
    {
        var temp = path + ".tmp";
        using (var zip = ZipFile.Open(temp, ZipArchiveMode.Create))
        {
            Write(zip, ConfigEntry, config.ToYaml());
            Write(zip, DecksEntry, DeckRegistry.ExportJson());
            foreach (var file in Directory.EnumerateFiles(ConfigStore.ImageFolder))
                zip.CreateEntryFromFile(file, ImagePrefix + Path.GetFileName(file));
        }
        File.Move(temp, path, overwrite: true);
    }

    /// <summary>Reads a backup and puts its images and decks in place. The config is returned for the caller to save.</summary>
    public static Config Import(string path)
    {
        using var zip = ZipFile.OpenRead(path);
        var entry = zip.GetEntry(ConfigEntry) ?? throw new InvalidDataException(T("In der Datei steckt keine Sicherung von Decky."));
        Config config;
        using (var reader = new StreamReader(entry.Open())) config = Config.Parse(reader.ReadToEnd());
        // the current state stays next to it, in case the import was a mistake
        if (File.Exists(ConfigStore.FilePath)) File.Copy(ConfigStore.FilePath, ConfigStore.FilePath + ".before-import", overwrite: true);
        if (zip.Entries.Sum(e => e.Length) > MaxBytes) throw new InvalidDataException(T("In der Datei steckt keine Sicherung von Decky."));
        foreach (var image in zip.Entries.Where(e => e.FullName.StartsWith(ImagePrefix) && e.Name != "" && e.Name.IndexOfAny(Path.GetInvalidFileNameChars()) < 0))
            image.ExtractToFile(Path.Combine(ConfigStore.ImageFolder, Path.GetFileName(image.Name)), overwrite: true);
        if (zip.GetEntry(DecksEntry) is { } decks)
            using (var reader = new StreamReader(decks.Open())) DeckRegistry.ImportJson(reader.ReadToEnd());
        return config;
    }

    static void Write(ZipArchive zip, string name, string text)
    {
        using var writer = new StreamWriter(zip.CreateEntry(name).Open());
        writer.Write(text);
    }
}
