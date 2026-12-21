# Builds the setup: dist\Decky-Setup-<version>.exe and its checksum. Needs only the .NET 10 SDK.
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$version = ([xml](Get-Content "$root\src\DeckApp\DeckApp.csproj")).Project.PropertyGroup.Version | Where-Object { $_ } | Select-Object -First 1
$work = Join-Path $root 'artifacts'
$app = Join-Path $work 'app'
$dist = Join-Path $root 'dist'
foreach ($folder in $work, $dist) { if (Test-Path $folder) { Remove-Item $folder -Recurse -Force } }
New-Item -ItemType Directory $app, $dist | Out-Null

# PowerShell 7 splits an unquoted -p:Name=value in two when it is passed on, so those are quoted below.
function Invoke-DotNet { & dotnet @args --nologo -v q; if ($LASTEXITCODE -ne 0) { throw "dotnet $($args[0]) $($args[1]) failed" } }

Invoke-DotNet publish "$root\src\DeckApp\DeckApp.csproj" -c Release -r win-x64 --self-contained false '-p:DebugType=none' '-p:BundleHelper=false' '-p:Developer=false' '-p:PublishSingleFile=true' -o $app
Invoke-DotNet publish "$root\src\SensorHelper\SensorHelper.csproj" -c Release -r win-x64 --self-contained false '-p:DebugType=none' '-p:PublishSingleFile=true' -o "$app\helper"
Get-ChildItem $app -Recurse -Include 'Microsoft.Web.WebView2.*.xml', '*MonoPosixHelper.dll' | Remove-Item # the second is only for Linux
Remove-Item "$app\runtimes" -Recurse # a second copy of WebView2Loader.dll
New-Item -ItemType Directory "$app\licenses" | Out-Null
Copy-Item "$root\LICENSE", "$root\NOTICE.md", "$root\THIRD-PARTY-NOTICES.md" "$app\licenses"

# The uninstaller is the setup without the app inside.
Invoke-DotNet build "$root\installer\Setup.csproj" -c Release "-p:Version=$version" -o "$work\uninstall" "-p:IntermediateOutputPath=$work\obj-uninstall\"
Copy-Item "$work\uninstall\Decky-Setup.exe" "$app\Uninstall.exe"
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($app, "$work\app.zip", 'Optimal', $false)
Invoke-DotNet build "$root\installer\Setup.csproj" -c Release "-p:Version=$version" "-p:Payload=$work\app.zip" -o "$work\setup" "-p:IntermediateOutputPath=$work\obj-setup\"

$name = "Decky-Setup-$version.exe"
Copy-Item "$work\setup\Decky-Setup.exe" "$dist\$name"
$hash = (Get-FileHash "$dist\$name" -Algorithm SHA256).Hash.ToLower()
[IO.File]::WriteAllText("$dist\SHA256SUMS.txt", "$hash  $name`n")
"$name, $([math]::Round((Get-Item "$dist\$name").Length / 1MB, 1)) MB, sha256 $hash"
