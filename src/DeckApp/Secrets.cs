using System.Security.Cryptography;
using System.Text;

namespace DeckApp;

/// <summary>Keys and tokens, encrypted by Windows for this user. They never reach the config file or the editor page.</summary>
static class Secrets
{
    static string PathOf(string name) => Path.Combine(ConfigStore.Folder, "secrets", Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(name)))[..16]);

    public static string? Get(string name)
    {
        try { return Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(PathOf(name)), null, DataProtectionScope.CurrentUser)); }
        catch (Exception e) when (e is IOException or CryptographicException) { return null; }
    }

    /// <summary>An empty value deletes the secret.</summary>
    public static void Set(string name, string value)
    {
        var path = PathOf(name);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        if (value == "") File.Delete(path);
        else File.WriteAllBytes(path, ProtectedData.Protect(Encoding.UTF8.GetBytes(value), null, DataProtectionScope.CurrentUser));
    }
}
