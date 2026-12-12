# Apply after android init in both CI and local builds, including repeated builds.
param([string]$Main = 'src-tauri/gen/android/app/src/main')
$ErrorActionPreference = 'Stop'
Copy-Item "$PSScriptRoot/res/*" "$Main/res" -Recurse -Force
Copy-Item "$PSScriptRoot/MainActivity.kt" "$Main/java/app/filmie/MainActivity.kt" -Force

# Set orientation before Android draws even the launch window.
$path = (Resolve-Path "$Main/AndroidManifest.xml").Path
[xml]$manifest = Get-Content -LiteralPath $path -Raw
$android = 'http://schemas.android.com/apk/res/android'
$activity = $manifest.manifest.application.activity | Where-Object { $_.GetAttribute('name', $android) -eq '.MainActivity' }
if (!$activity) { throw 'Generated manifest has no .MainActivity' }
[void]$activity.SetAttribute('screenOrientation', $android, 'sensorLandscape')
[void]$activity.SetAttribute('windowSoftInputMode', $android, 'adjustResize')
$manifest.Save($path)
