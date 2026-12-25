# Downloads the pinned uBlock Origin Lite (Edge build, GPLv3) into src-tauri/extensions/ubol.
# It is git-ignored because it is 31 MB of third-party code. Bump the version and hash together.
$version = '2026.1218.1630'
$sha256 = 'a309133ae67686373ce61c915c6d17dc915b56874191d707bc57824518afadf6'
# $env:TEMP is Windows-only; PowerShell on Linux uses TMPDIR.
$tmp = if ($env:TEMP) { $env:TEMP } else { [System.IO.Path]::GetTempPath() }
$zip = Join-Path $tmp "uBOLite_$version.edge.zip"
$dest = Join-Path $PSScriptRoot '..\src-tauri\extensions\ubol'

Invoke-WebRequest -UseBasicParsing -OutFile $zip "https://github.com/uBlockOrigin/uBOL-home/releases/download/$version/uBOLite_$version.edge.zip"
if ((Get-FileHash -Algorithm SHA256 $zip).Hash -ne $sha256) { Remove-Item $zip; throw 'uBO Lite hash mismatch, not installing.' }
if (Test-Path $dest) { Remove-Item -Recurse -Force $dest }
Expand-Archive -Path $zip -DestinationPath $dest
Remove-Item $zip
"uBO Lite $version installed in $dest"
