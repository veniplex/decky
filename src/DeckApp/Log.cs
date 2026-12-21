namespace DeckApp;

static class Log
{
    static readonly string File = Path.Combine(Directory.CreateDirectory(ConfigStore.Folder).FullName, "deck.log");
    static readonly Lock Sync = new();
    const int MaxBytes = 2_000_000;

    public static void Write(string message)
    {
        lock (Sync)
            try
            {
                if (new FileInfo(File) is { Exists: true, Length: > MaxBytes }) System.IO.File.Move(File, File + ".old", overwrite: true);
                System.IO.File.AppendAllText(File, $"{DateTime.Now:yyyy-MM-dd HH:mm:ss} {message}{Environment.NewLine}");
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { } // never stop the app for the log
    }
}
