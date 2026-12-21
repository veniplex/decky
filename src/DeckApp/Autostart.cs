using Microsoft.Win32;

namespace DeckApp;

/// <summary>The app's entry in the Run registry key of the user.</summary>
static class Autostart
{
    const string KeyPath = @"Software\Microsoft\Windows\CurrentVersion\Run", Name = "Decky";

    public static bool Enabled
    {
        get
        {
            using var key = Registry.CurrentUser.OpenSubKey(KeyPath);
            return key?.GetValue(Name) != null;
        }
        set
        {
            using var key = Registry.CurrentUser.CreateSubKey(KeyPath);
            if (value) key.SetValue(Name, $"\"{Environment.ProcessPath}\" --background");
            else key.DeleteValue(Name, throwOnMissingValue: false);
        }
    }
}
