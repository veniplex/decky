using System.Diagnostics;
using System.Text;

/// <summary>
/// Installs the helper with a task that starts it at every logon, always from Program Files, where only administrators can change it.
/// The app is usually there too, then the helper just stays in its folder. Else it is copied from the folder this copy runs in. The app starts this copy with administrator rights, so Windows shows
/// the name and icon of the helper when it asks, not those of PowerShell.
/// </summary>
static class Setup
{
    public static int Run(string what, string user)
    {
        if (what is not ("install" or "start" or "stop" or "restart" or "remove")) return 2;
        string Quote(string text) => "'" + text.Replace("'", "''") + "'";
        var target = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Decky", "helper");
        var script = $$"""
            $ErrorActionPreference = 'Stop'
            $task = 'Decky Sensor Helper'; $target = {{Quote(target)}}; $source = {{Quote(AppContext.BaseDirectory.TrimEnd('\\'))}}; $user = {{Quote(user)}}
            function Halt {
                if (Get-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue) { Stop-ScheduledTask -TaskName $task }
                Get-Process Decky.SensorHelper -ErrorAction SilentlyContinue | Where-Object { $_.Id -ne {{Environment.ProcessId}} -and $_.Path -like "$target\*" } | Stop-Process -Force
                Start-Sleep -Milliseconds 800
            }
            function Drop {
                Halt
                if (Get-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue) { Unregister-ScheduledTask -TaskName $task -Confirm:$false }
                if ($source -ne $target -and (Test-Path $target)) { Remove-Item $target -Recurse -Force }
                $folder = Split-Path $target
                if ((Test-Path $folder) -and -not (Get-ChildItem $folder -Force)) { Remove-Item $folder }
            }
            switch ('{{what}}') {
                'stop' { Halt }
                'start' { Start-ScheduledTask -TaskName $task }
                'restart' { Halt; Start-ScheduledTask -TaskName $task }
                'remove' { Drop }
                'install' {
                    Drop
                    if ($source -ne $target) {
                        New-Item (Split-Path $target) -ItemType Directory -Force | Out-Null
                        Copy-Item $source $target -Recurse
                    }
                    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit 0 -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
                    Register-ScheduledTask -TaskName $task -Action (New-ScheduledTaskAction -Execute "$target\Decky.SensorHelper.exe") `
                        -Trigger (New-ScheduledTaskTrigger -AtLogOn -User $user) `
                        -Principal (New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Highest) -Settings $settings | Out-Null
                    Start-ScheduledTask -TaskName $task
                }
            }
            """;
        var start = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"), "-NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand " + Convert.ToBase64String(Encoding.Unicode.GetBytes(script)))
        {
            UseShellExecute = false, CreateNoWindow = true,
        };
        using var process = Process.Start(start)!;
        process.WaitForExit();
        return process.ExitCode;
    }
}
