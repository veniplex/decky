# Puts the notes of a release together, so all of them have the same layout: beta notice, what is new, compatibility, install.
param([Parameter(Mandatory)][string]$Version)
$ErrorActionPreference = 'Stop'
$docs = Join-Path $PSScriptRoot '..\docs'
$parts = @("release\$Version.md", 'compatibility.md', 'release\install.md')
if ($Version.Contains('-')) { $parts = @('release\beta.md') + $parts }
($parts | ForEach-Object { [IO.File]::ReadAllText((Join-Path $docs $_)).Trim() -replace '{version}', $Version }) -join "`n`n"
