# Packs the Store build into an unsigned MSIX for Partner Center, then unpacks it and checks what it holds.
# Build first, from src-tauri: cargo tauri build --ci --no-bundle --features store
# To check a package you already have, such as a downloaded artifact: pack.ps1 -Package Filmie-Store-x64.msix
param(
  [string]$Package,
  [string]$Out = (Join-Path $PSScriptRoot '../../store-upload')
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$root = Resolve-Path (Join-Path $PSScriptRoot '../..')
$exe = Join-Path $root 'src-tauri/target/release/filmie.exe'
$extensions = Join-Path $root 'src-tauri/extensions'
# Filmie's licence and the third-party notices, at the package root beside filmie.exe.
$notices = 'LICENSE', 'THIRD_PARTY_NOTICES.md'
$assets = @{ 'StoreLogo.png' = 50; 'Square44x44Logo.png' = 44; 'Square150x150Logo.png' = 150 }
# Partner Center's identity for the reserved name. A package with anything else is refused on upload.
$identity = @{
  Name = 'abusayed.dev.FilmieApp'
  Publisher = 'CN=8EA73F0A-0DC1-449F-A896-493A34649C49'
  ProcessorArchitecture = 'x64'
}

function Get-StoreVersion {
  $v = (Get-Content (Join-Path $PSScriptRoot 'version.txt') -Raw).Trim()
  # The Store needs four parts, a major of at least 1, and keeps the last part (revision) for itself.
  if ($v -notmatch '^(\d{1,5})\.(\d{1,5})\.(\d{1,5})\.(\d{1,5})$') { throw "version.txt: '$v' is not four numbers, like 1.0.0.0" }
  $parts = 1..4 | ForEach-Object { [int]$Matches[$_] }
  if ($parts | Where-Object { $_ -gt 65535 }) { throw "version.txt: each part of $v must be at most 65535" }
  if ($parts[0] -lt 1) { throw "version.txt: the Store needs a major version of at least 1, not $v" }
  if ($parts[3] -ne 0) { throw "version.txt: the Store reserves the last part, so $v must end in .0" }
  $v
}

function Find-MakeAppx {
  $bin = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits/10/bin'
  $sdk = Get-ChildItem $bin -Directory -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match '^\d+(\.\d+){3}$' -and (Test-Path (Join-Path $_.FullName 'x64/makeappx.exe')) } |
    Sort-Object { [version]$_.Name } -Descending | Select-Object -First 1
  if (!$sdk) { throw "No Windows SDK with MakeAppx.exe under $bin" }
  Join-Path $sdk.FullName 'x64/makeappx.exe'
}

function Get-PngSize([string]$path) {
  $b = [IO.File]::ReadAllBytes($path)
  if ($b.Length -lt 24 -or $b[1] -ne 0x50 -or $b[2] -ne 0x4E -or $b[3] -ne 0x47) { throw "$path is not a PNG" }
  $w = (([int]$b[16] * 256 + $b[17]) * 256 + $b[18]) * 256 + $b[19]
  $h = (([int]$b[20] * 256 + $b[21]) * 256 + $b[22]) * 256 + $b[23]
  "${w}x${h}"
}

function Test-Package([string]$msix, [string]$version, [string]$makeappx) {
  $dir = Join-Path ([IO.Path]::GetTempPath()) "filmie-msix-check-$([guid]::NewGuid())"
  & $makeappx unpack /p $msix /d $dir /o | Out-Null
  if ($LASTEXITCODE) { throw "MakeAppx could not unpack $msix" }
  try {
    [xml]$m = Get-Content (Join-Path $dir 'AppxManifest.xml') -Raw
    $id = $m.Package.Identity
    foreach ($k in $identity.Keys) {
      if ($id.GetAttribute($k) -ne $identity[$k]) { throw "Identity $k is '$($id.GetAttribute($k))', expected '$($identity[$k])'" }
    }
    if ($id.GetAttribute('Version') -ne $version) { throw "Version is $($id.GetAttribute('Version')), expected $version" }
    $props = $m.Package.Properties
    $app = $m.Package.Applications.Application
    # The reserved Store name. The app itself still calls its window Filmie.
    if ($props.DisplayName -ne 'Filmie App' -or $app.VisualElements.GetAttribute('DisplayName') -ne 'Filmie App' -or $props.PublisherDisplayName -ne 'abusayed.dev') {
      throw 'Display names do not match the reservation'
    }
    if ($app.GetAttribute('Executable') -ne 'filmie.exe' -or $app.GetAttribute('EntryPoint') -ne 'Windows.FullTrustApplication') {
      throw 'The app entry is not filmie.exe at full trust'
    }
    $caps = @($m.Package.Capabilities.ChildNodes | Where-Object { $_ -is [Xml.XmlElement] } | ForEach-Object { $_.GetAttribute('Name') }) | Sort-Object
    if (($caps -join ',') -ne 'internetClient,runFullTrust') { throw "Capabilities are '$($caps -join ',')', expected internetClient and runFullTrust only" }

    # A clean PC may not have the Visual C++ runtime, and the package does not bring it.
    $exeText = [Text.Encoding]::ASCII.GetString([IO.File]::ReadAllBytes((Join-Path $dir 'filmie.exe')))
    if ($exeText -match 'VCRUNTIME140\.dll') { throw 'filmie.exe needs VCRUNTIME140.dll' }
    if (!(Test-Path (Join-Path $dir 'extensions/ubol/manifest.json'))) { throw 'uBlock Origin Lite is missing from extensions/ubol' }
    # GPLv3 asks for its full text with the extension; the release zip carries it.
    if (!(Select-String -Quiet -SimpleMatch 'GNU GENERAL PUBLIC LICENSE' (Join-Path $dir 'extensions/ubol/LICENSE.txt'))) { throw 'The GPLv3 text is missing from extensions/ubol' }
    foreach ($n in $notices) { if (!(Test-Path (Join-Path $dir $n))) { throw "$n is missing from the package" } }
    foreach ($a in $assets.Keys) {
      $size = Get-PngSize (Join-Path $dir "Assets/$a")
      if ($size -ne "$($assets[$a])x$($assets[$a])") { throw "Assets/$a is $size, expected $($assets[$a]) px square" }
    }
    # Only what pack stages, plus MakeAppx's own metadata: no keys, logs or stray build output.
    $allowed = @('AppxManifest.xml', 'AppxBlockMap.xml', '[Content_Types].xml', 'AppxMetadata', 'filmie.exe', 'extensions', 'Assets') + $notices
    $extra = @(Get-ChildItem -LiteralPath $dir -Force | Where-Object { $_.Name -notin $allowed })
    if ($extra) { throw "Unexpected files in the package: $($extra.Name -join ', ')" }
    $stray = @(Get-ChildItem -LiteralPath (Join-Path $dir 'Assets') -Force | Where-Object { $_.Name -notin $assets.Keys })
    if ($stray) { throw "Unexpected files in Assets: $($stray.Name -join ', ')" }
  } finally {
    Remove-Item -Recurse -Force $dir
  }
  "Checked $msix`: $($identity.Name) $version x64, internetClient and runFullTrust, uBlock Origin Lite included"
}

$version = Get-StoreVersion
$makeappx = Find-MakeAppx
if ($Package) { Test-Package (Resolve-Path $Package) $version $makeappx; return }

if (!(Test-Path $exe)) { throw "Build the Store exe first: $exe is missing" }
if (!(Test-Path (Join-Path $extensions 'ubol/manifest.json'))) { throw 'Run scripts/fetch-ubol.ps1 first: the Store build keeps uBlock Origin Lite' }

$stage = Join-Path ([IO.Path]::GetTempPath()) "filmie-msix-$([guid]::NewGuid())"
New-Item -ItemType Directory -Force (Join-Path $stage 'Assets'), $Out | Out-Null
try {
  Copy-Item $exe $stage
  Copy-Item $extensions (Join-Path $stage 'extensions') -Recurse
  foreach ($n in $notices) { Copy-Item (Join-Path $root $n) $stage }
  foreach ($a in $assets.Keys) { Copy-Item (Join-Path $PSScriptRoot "Assets/$a") (Join-Path $stage 'Assets') }
  $xml = (Get-Content (Join-Path $PSScriptRoot 'AppxManifest.xml') -Raw).Replace('@VERSION@', $version)
  if ($xml -match '@\w+@') { throw "AppxManifest.xml has an unfilled $($Matches[0])" }
  [IO.File]::WriteAllText((Join-Path $stage 'AppxManifest.xml'), $xml)

  $msix = Join-Path (Resolve-Path $Out) 'Filmie-Store-x64.msix'
  & $makeappx pack /d $stage /p $msix /h SHA256 /o
  if ($LASTEXITCODE) { throw 'MakeAppx pack failed' }
} finally {
  Remove-Item -Recurse -Force $stage
}

Test-Package $msix $version $makeappx
$hash = (Get-FileHash -Algorithm SHA256 $msix).Hash.ToLower()
"$hash  Filmie-Store-x64.msix" | Set-Content -NoNewline (Join-Path (Resolve-Path $Out) 'Filmie-Store-x64.msix.sha256')
"$hash  Filmie-Store-x64.msix"
