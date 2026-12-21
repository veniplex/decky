using Microsoft.Win32;

namespace DeckApp;

/// <summary>
/// The icon in Windows notifications. Windows makes a picture of it once, in the temp folder, and takes that file from then on,
/// whatever the icon is by now. So the app writes the right picture into that file before it tells something.
/// </summary>
static class NoticeIcon
{
    public static void Use()
    {
        try
        {
            using var icons = Registry.CurrentUser.OpenSubKey(@"Control Panel\NotifyIconSettings");
            foreach (string id in icons?.GetSubKeyNames() ?? [])
            {
                using var icon = icons!.OpenSubKey(id);
                if (!string.Equals(icon?.GetValue("ExecutablePath") as string, Environment.ProcessPath, StringComparison.OrdinalIgnoreCase)) continue;
                string name = $"NotifyIconGeneratedAumid_{id}", file = Path.Combine(Path.GetTempPath(), name + ".png");
                File.Copy(Program.IconFile("png"), file, overwrite: true);
                using var entry = Registry.CurrentUser.OpenSubKey($@"Software\Classes\AppUserModelId\{name}", writable: true);
                if (entry != null && entry.GetValue("IconUri") as string != file) entry.SetValue("IconUri", file);
            }
        }
        catch (Exception e) { Log.Write($"Icon of the notifications: {e.Message}"); }
    }
}
