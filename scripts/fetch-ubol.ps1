# Downloads the pinned uBlock Origin Lite (Edge build, GPLv3) into src-tauri/extensions/ubol.
# It is git-ignored because it is 31 MB of third-party code. Bump the version and hash together.
# packaging/msix/pack.ps1 passes -Dest to stage a clean copy of its own.
param([string]$Dest = (Join-Path $PSScriptRoot '..\src-tauri\extensions\ubol'))
$version = '2026.1214.1444'
$sha256 = 'f7a048e07853a3e6604454f90ac7a2c9d81f6141a17795c46b9df02581a0bd02'
# $env:TEMP is Windows-only; PowerShell on Linux uses TMPDIR.
$tmp = if ($env:TEMP) { $env:TEMP } else { [System.IO.Path]::GetTempPath() }
$zip = Join-Path $tmp "uBOLite_$version.edge.zip"
$dest = $Dest

Invoke-WebRequest -UseBasicParsing -OutFile $zip "https://github.com/uBlockOrigin/uBOL-home/releases/download/$version/uBOLite_$version.edge.zip"
if ((Get-FileHash -Algorithm SHA256 $zip).Hash -ne $sha256) { Remove-Item $zip; throw 'uBO Lite hash mismatch, not installing.' }
if (Test-Path $dest) { Remove-Item -Recurse -Force $dest }
Expand-Archive -Path $zip -DestinationPath $dest
Remove-Item $zip
"uBO Lite $version installed in $dest"
