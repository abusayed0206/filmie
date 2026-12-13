# Filmie in the Microsoft Store

Build a separate x64 desktop package on GitHub Actions. Keep NSIS for direct downloads. Upload the unsigned `Filmie-x64.msix` to Partner Center. [Microsoft signs it](https://learn.microsoft.com/en-us/windows/apps/publish/store-readiness-checklist) and delivers updates. A GitHub release alone won't update Store users.

This is a plan. The Store variant, certification server and package tests are still to do.

## Package the exe

Use the Windows SDK's [MakeAppx.exe](https://learn.microsoft.com/en-us/windows/msix/package/create-app-package-with-makeappx-tool) on `windows-latest`. Filmie already builds a standalone Rust exe with `ui/` embedded. A clean staging directory gives us control over exactly what ships.

- [Tauri's Windows installers](https://v2.tauri.app/distribute/windows-installer/) are MSI and NSIS. Checked [tauri-cli 2.13.1](https://github.com/tauri-apps/tauri/blob/tauri-cli-v2.13.1/crates/tauri-cli/src/bundle.rs) and [tauri-bundler 2.11.1](https://github.com/tauri-apps/tauri/blob/tauri-bundler-v2.11.1/crates/tauri-bundler/src/bundle/settings.rs). Neither exposes an MSIX or AppX target. Use `--no-bundle`.
- The [MSIX Packaging Tool CLI](https://learn.microsoft.com/en-us/windows/msix/packaging-tool/generate-template-file) can capture an installer with a conversion template. That adds a clean capture environment and risks collecting NSIS setup actions, including WebView2 installation.
- [Windows App CLI](https://learn.microsoft.com/en-us/windows/apps/dev-tools/winapp-cli/usage) can run `winapp pack` on a folder and help with manifests and certificates. It's a good alternative if we adopt that CLI. MakeAppx needs only the SDK and the manifest below.

## Reserve Filmie first

1. In the existing **abusayed.dev** Partner Center account, open Apps and games, create a Windows app with the MSIX distribution option and reserve **Filmie**. Check availability before making artwork.
2. Open **Product management → Product identity**. Copy **Package/Identity/Name**, **Package/Identity/Publisher** (the whole distinguished name, including `CN=`) and **Package/Properties/PublisherDisplayName** verbatim. Check the last one is `abusayed.dev`. Record the package family name (PFN) for testing. The Store ID, PFN and Tauri identifier cannot substitute for the Name.
3. Add this template as `packaging/msix/AppxManifest.xml` in the implementation PR. Replace both identity placeholders once, XML-escaping the values. Keep the version token for CI. Match both display names to the reservation if it changes.

```xml
<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
         xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
         xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
         IgnorableNamespaces="uap rescap">
  <Identity Name="RESERVED_NAME" Publisher="CN=RESERVED_PUBLISHER"
            Version="@VERSION@" ProcessorArchitecture="x64"/>
  <Properties>
    <DisplayName>Filmie</DisplayName>
    <PublisherDisplayName>abusayed.dev</PublisherDisplayName>
    <Logo>Assets\StoreLogo.png</Logo>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.19045.0"
                        MaxVersionTested="10.0.26100.0"/>
  </Dependencies>
  <Resources><Resource Language="en-US"/></Resources>
  <Applications>
    <Application Id="Filmie" Executable="filmie.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="Filmie" Description="Browse movies and TV and play from your own server"
          BackgroundColor="transparent" Square44x44Logo="Assets\Square44x44Logo.png"
          Square150x150Logo="Assets\Square150x150Logo.png"/>
    </Application>
  </Applications>
  <Capabilities>
    <Capability Name="internetClient"/>
    <rescap:Capability Name="runFullTrust"/>
  </Capabilities>
</Package>
```

[Desktop manifest guide](https://learn.microsoft.com/en-us/windows/msix/desktop/desktop-to-uwp-manual-conversion) and [identity schema](https://learn.microsoft.com/en-us/uwp/schemas/appxpackage/uapmanifestschema/element-identity). Use the classic desktop entry point for a normal user process. Explain the restricted capability in the submission. `internetClient` declares network use. Full trust doesn't impose an AppContainer network allowlist.

The proposed floor is Windows 10 22H2 x64 (19045), to limit the test matrix. Test that build and Windows 11 24H2 (26100) and set MaxVersionTested to the highest build actually tested. Neither has been tested here.

Export `src-tauri/icons/icon.svg` at 50×50 (StoreLogo), 44×44 and 150×150 pixels as square RGBA PNGs with the filenames above under `packaging/msix/Assets/`. For example, in Actions use Inkscape `inkscape src-tauri/icons/icon.svg -w 50 -h 50 -o packaging/msix/Assets/StoreLogo.png` and repeat at the other sizes, or downsample `icon.png`. Check the 44 px mark on light and dark backgrounds. For high DPI add matching scale-200 files at 100, 88 and 300 px (e.g. `StoreLogo.scale-200.png`). No wide tile or splash image is referenced. Upload separate listing artwork as requested by Partner Center.

## Keep the two installs independent

`src-tauri/src/main.rs` calls `filmie_lib::run()`. The Windows setup is in `src-tauri/src/lib.rs`. Keep `app.filmie.desktop` unchanged. Add an opt-in Cargo feature `store` and use it only in the MSIX build.

| Today | Proposed with `store` |
|---|---|
| `app_data_dir()` → `%APPDATA%\app.filmie.desktop` (Roaming), including `filmie.sqlite3`, `library.json` and `adblock-off` | Append `Store` before creating the directory and constructing state. |
| WebView2 → `app_local_data_dir()` → `%LOCALAPPDATA%\app.filmie.desktop`, including localStorage for servers and preferences | Set the window builder's `data_directory` to `app_local_data_dir()?.join("StoreWebView")` before build. Ensure it is writable. |
| `trakt.rs::entry` uses service `filmie` for Trakt and MDBList | Use `filmie-store` for every Store read, write and deletion. |

See Tauri 2.12.7's [path resolver](https://github.com/tauri-apps/tauri/blob/tauri-v2.12.7/crates/tauri/src/path/desktop.rs) and [WebView manager](https://github.com/tauri-apps/tauri/blob/tauri-v2.12.7/crates/tauri/src/manager/webview.rs). The two roots differ.

[MSIX AppData virtualization](https://learn.microsoft.com/en-us/windows/msix/desktop/desktop-to-uwp-behind-the-scenes) on Windows 10 1903+ merges reads, redirects new files and directories into per-user package storage and permits changes to existing real files. Without the changes above, Filmie can see and modify old NSIS data. Even a database and its new journal could land in different places. Expect private files under `%LOCALAPPDATA%\Packages\<PFN>\LocalCache\Local` or `Roaming`, like the Claude copy in CLAUDE.md. Verify actual paths from outside either packaged process. Never hard-code them.

Both installs can coexist and have separate Start entries. Start fresh, sign in again and transfer only server text via **Settings → Video servers → Edit as text**. Warn users before switching that local progress stays behind. Skip automatic import, profile copies and the restricted unvirtualizedResources exception. Test that removing MSIX clears private files and leaves NSIS intact.

### Playback, sign-in and updates

- [WebView2 Evergreen](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution) ships on Windows 11 and most Windows 10 PCs. Leave the bootstrapper out. Check for the runtime before creating the window and show a native error with Microsoft's [runtime download](https://developer.microsoft.com/microsoft-edge/webview2/) if absent. Test a machine without it. The [profile](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/user-data-folder) must never be beside the exe in read-only WindowsApps.
- Today Filmie looks for `resource_dir()/extensions` then the source-tree fallback. `adblock.rs` creates or removes `adblock-off` beside the library. Presence at startup suppresses extension loading only. [WebView2 loads unpacked extensions in place](https://learn.microsoft.com/en-us/microsoft-edge/webview2/reference/win32/icorewebview2profile7). Read-only files should suffice, but uBOL in WindowsApps and reloading after a versioned path change are unverified. If retained later, stage the entire `src-tauri/extensions/` tree as `extensions/`, check manifest access, restart and update, and satisfy distribution licenses.
- **Omit uBOL from MSIX.** Compile out both extension paths and the toggle, remove its About credit from this variant and skip the flag. Replace `INJECT_PLAYER` in Store builds with only passive video progress reporting for configured player frames. Remove ad removal, simulated clicks, quality overrides, hidden server probes and their controls. Keep manual server selection. Validate message origin, source and values. Keep remote frames outside Tauri IPC and deny top-level redirects. Ship these UI changes in the embedded assets or expose a build flag to the UI.
- [Credential Manager](https://learn.microsoft.com/en-us/windows/win32/api/wincred/nf-wincred-credreadw) uses the current logon session. Expect `keyring-core` with `windows-native-keyring-store` to work at full trust. Don't rely on automatic package isolation or uninstall cleanup. Test token refresh, sign-out and Remove key in both installs. Sharing single-use refresh tokens could break both.
- On Windows `ui/pages-me.js` copies the device code and calls `window.open(c.verification_url)`. The new-window handler sends allowed HTTPS hosts and subdomains in `EXTERNAL_HOSTS` to the [system opener](https://v2.tauri.app/plugin/opener/) and denies the embedded popup. Test Trakt approval and polling, IMDb and TMDB links, and a denied host. No custom callback protocol is needed.
- No desktop updater plugin or self-update flow was found. Submit each update through the Store. Keep the NSIS download out of Store update prompts and correct the GitHub-only claims on the site and in README when published.

## GitHub Actions

In `.github/workflows/release.yml`, keep the tag and key checks, setup action (`cache-key: release`, Rust and extension caches), CLI install, NSIS build and collection unchanged. Insert these steps after **Collect the installer** and before **upload-artifact**. The second build overwrites the loose exe after NSIS is safe. Setup still fetches uBOL for NSIS. Stage only the named files. No signing key goes into Actions.

```yaml
      - name: Build Store exe
        working-directory: src-tauri
        run: cargo tauri build --ci --no-bundle --features store

      - name: Pack Store MSIX
        shell: pwsh
        run: |
          $ErrorActionPreference = 'Stop'
          $v = (Get-Content src-tauri/tauri.conf.json -Raw | ConvertFrom-Json).version
          if ($v -notmatch '^(\d+)\.(\d+)\.(\d+)$') { throw "Expected stable x.y.z" }
          $major = 1 + [int]$Matches[1]
          $minor = [int]$Matches[2]
          $build = [int]$Matches[3]
          if ([Math]::Max($major,[Math]::Max($minor,$build)) -gt 65535) { throw "MSIX version overflow" }
          $version = "$major.$minor.$build.0"
          $sdk = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\10.*\x64\makeappx.exe" |
            Sort-Object { [version]$_.Directory.Parent.Name } -Descending | Select-Object -First 1
          if (!$sdk) { throw "Windows SDK MakeAppx missing" }
          New-Item -ItemType Directory stage | Out-Null
          Copy-Item src-tauri/target/release/filmie.exe stage/
          Copy-Item packaging/msix/Assets stage/Assets -Recurse
          $xml = Get-Content packaging/msix/AppxManifest.xml -Raw
          if ($xml.Contains('RESERVED_')) { throw "Set Partner Center identity" }
          $xml.Replace('@VERSION@',$version) | Set-Content stage/AppxManifest.xml -Encoding utf8NoBOM
          & $sdk.FullName pack /d stage /p dist/Filmie-x64.msix /h SHA256 /o
          if ($LASTEXITCODE) { throw "MakeAppx failed" }

      - name: Hash Store package
        shell: bash
        run: cd dist && sha256sum Filmie-x64.msix > Filmie-x64.msix.sha256
```

[Store version rules](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/package-version-numbering) require a positive major and reserve revision 0. Map `x.y.z` to `(x+1).y.z.0` forever. Thus `0.7.1 → 1.7.1.0` and `1.0.0 → 2.0.0.0`. Bump the source version for resubmissions. Compare against the highest submitted version before upload. For prerelease tags add `if: "!contains(github.ref_name, '-')"` to all three steps or use a separate stable-only job. The snippet rejects suffixes.

The existing `filmie-windows` artifact includes all of `dist/`. The tag-only publish job already merges `filmie-*` and releases `dist/*`. Label the unsigned file **Partner Center only** in the release notes. To keep it off public releases instead, put the MSIX and hash outside dist and upload separately as `store-upload` (outside that glob).

Run by hand first with working keys. Inspect the package contents and check runtime DLL dependencies on a clean VM. The recipe assumes the current standalone exe and embedded UI. Include any required non-system DLLs found by testing. SDK availability, manifest validation and this workflow are unverified until Actions runs.

## Test the Actions artifact locally

Use a disposable Windows VM with the SDK and sideloading allowed. Check the SHA-256 first. In elevated Developer PowerShell as the test user, [sign a copy](https://learn.microsoft.com/en-us/windows/msix/package/sign-msix-package-guide) with the exact manifest Publisher.

```powershell
Copy-Item Filmie-x64.msix Filmie-test.msix
$cert = New-SelfSignedCertificate -Type Custom -Subject 'CN=RESERVED_PUBLISHER' `
  -KeyUsage DigitalSignature -CertStoreLocation Cert:\CurrentUser\My `
  -TextExtension @('2.5.29.37={text}1.3.6.1.5.5.7.3.3','2.5.29.19={text}')
Export-Certificate -Cert $cert -FilePath .\Filmie-test.cer
Import-Certificate -FilePath .\Filmie-test.cer -CertStoreLocation Cert:\LocalMachine\TrustedPeople
signtool sign /fd SHA256 /s My /sha1 $cert.Thumbprint Filmie-test.msix
signtool verify /pa /v Filmie-test.msix
Add-AppxPackage .\Filmie-test.msix
```

Stop on any error. Launch from Start. Run the Windows App Certification Kit, test playback and the checks above, then install a higher CI version signed with the same certificate over it. Verify preferences and progress survive. Repeat with NSIS installed first and with MSIX first. Revert the VM to remove test trust. Use a clean machine for the Store flight.

## Before submission

Check [Microsoft Store Policies](https://learn.microsoft.com/en-us/windows/apps/publish/store-policies) again at submission (reviewed version 7.20). These are release checks, not a guarantee of acceptance.

- **10.1, 10.2.4**. Lead with the server, internet and runtime requirements. Browsing a metadata result doesn't mean the user owns or can play it. Filmie constructs HTTPS player URLs from TMDB IDs. It doesn't index disks, discover servers or accept arbitrary local files. Keep the server list empty. Explain this next to Play and show the required URL format in Settings.
- **10.2.2**. The rule concerns dynamic code changing the advertised functionality or violating policy. The script is compiled in and the extension is pinned at build time. Neither is automatically forbidden. Omitting both blocking mechanisms reduces review and third-party terms risks. Disclose remote player pages and the remaining progress script. Never fetch replacement app code from servers.
- **10.3**. Provide a live, externally reachable fixture and working access for every gated feature. Test from outside the home network. Keep it running through review and resubmissions.
- **10.5**. Update PRIVACY.md first, then enter [the public policy URL](https://github.com/abusayed0206/filmie/blob/main/PRIVACY.md) in Partner Center and link it in Settings. Verify anonymous access. Cover Nanocrowd, optional MDBList key and title IDs, Auto probes in other builds, server requests, cookies, IPs, local progress, Trakt data, storage security, retention, access, deletion and contact. Reconcile the YouTube claim with shipped features. Explain third-party sharing before activation and obtain required opt-in before publishing personal information.
- **11.2, 11.8**. Document rights to metadata, artwork, ratings, screenshots and footage. Verify permission for the undocumented Nanocrowd API or disable it across Store pages. Check MDBList and downstream display rights. No server directories, unauthorized examples, circumvention instructions or claims of free access to other people's films. A disclaimer alone won't fix functionality that facilitates infringement.
- **11.11, 11.11.3**. Complete IARC for an entertainment/video app. Disclose online video, user-specified web pages and actual mature themes, language, violence and other content accessible through metadata and playback. Treat arbitrary HTTPS player destinations as web access and describe the iframe limits if asked about unrestricted browsing. No built-in purchases, location sharing or chat were identified. Check public Trakt lists, names and notes for sharing and UGC before answering. If exposed, implement 11.12 reporting and moderation or exclude those surfaces. Let IARC assign the rating and revisit it with updates.
- If content can exceed that rating, default to filtered results and blocked playback until explicit opt-in via a content filter or sign-in with an existing account. Cover search, artwork, recommendations, links and server frames. Hide unknown ratings by default. Adding a URL or optional Trakt login alone doesn't enforce this. Verify the filter in a fresh profile. Higher ratings don't waive prohibited-content rules.
- **Credits**. Settings → About currently has text only. Add a smaller unmodified [approved TMDB logo and the required notice](https://developer.themoviedb.org/docs/faq). Keep the [Trakt notice](https://github.com/trakt/trakt-api/blob/master/projects/developer/src/lib/guides/api-use-policy.md) in About and the listing. Verify API licensing for the intended distribution.

## Certification server

On a publisher-controlled HTTPS host replace `review.example.com` below with the real hostname. This is a private review instruction, never a default server. Host an authorized copy of [Big Buck Bunny](https://peach.blender.org/) (2008) with its credits. Verify the selected file's license and TMDB movie ID 10378 before submission.

```text
/movie/10378.html
/media/bunny.mp4
/tv/1396/1/1.html
```

Use a plain HTML page for the movie with `<video controls playsinline src="/media/bunny.mp4"></video>` and visible attribution to Blender Foundation, source, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) and any changes. For an optional TV routing check, serve a clearly labelled publisher-made test pattern at the TV path, never an episode of the catalog show. Return 404 elsewhere. Serve H.264/AAC MP4 with byte ranges, valid TLS and framing allowed for Filmie's actual WebView origin. No login, geo-block, anti-bot challenge or frame-denying headers. Confirm seeking and local progress work. The server hasn't been provisioned.

## Finish in Partner Center

1. Start an [MSIX submission](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/create-app-submission) under the reservation. Choose free, PC, Entertainment, supported markets and manual publication for the first release. Fill in support contact, privacy URL and terms. Complete the age ratings above.
2. Upload the original unsigned MSIX. Verify identity, architecture, minimum OS and version. Explain runFullTrust using the notes below. Resolve ingestion warnings and review all generated ratings.
3. Enter the listing and upload fresh PC screenshots of empty server setup, configured paths, permitted catalog artwork and the credited open film playing. Use a clean test profile. Keep metadata suitable for PEGI 12 / ESRB Everyone 10+ or lower (11.1). Avoid real accounts, secrets and misleading commercial playback images.
4. Replace placeholders, test every instruction against the release candidate, attach private reviewer credentials where permitted and submit. Check certification results and test a Store flight before public rollout. Update the website and README only once available.

### Short description

Browse movies and TV, then play your own collection from a compatible HTTPS server.

### Description

Playback requires your own compatible HTTPS video server. Filmie needs internet access and Microsoft Edge WebView2 Runtime. No films, TV episodes, subscriptions or video servers are included.

Browse movie and TV information, search for a title and open its player page on your server. Configure links using the TMDB title ID and, for shows, season and episode numbers. Only titles you host and have the right to play are available from your server.

Keep recent plays on your PC. Connect an optional Trakt account to manage your watchlist and mark titles watched manually. Optional extra ratings require your own MDBList API key.

This product uses the TMDB API but is not endorsed or certified by TMDB. Filmie uses Trakt but is not endorsed or certified by Trakt.

### Notes for certification

Filmie is a Tauri Win32 desktop client. It needs runFullTrust to run the native Rust executable, host WebView2, maintain local SQLite data, access Windows Credential Manager and open approved HTTPS links in the default browser. It runs as the signed-in user. Updates come through the Store.

No login is required to browse or play. There are no preconfigured video servers. We host this licensed open-film fixture for review only. In Settings → Video servers enter these values and save.

```text
Name             Review
Server link      https://review.example.com
Movie structure  /movie/{tmdb_id}.html
TV structure     /tv/{tmdb_id}/{season}/{episode}.html
```

Search Movies for Big Buck Bunny (2008), open it, choose Play and press the video play button. Seek, return and check Recently played. The movie page is /movie/10378.html. Other movies are unavailable on this fixture. For TV routing only, Breaking Bad season 1 episode 1 shows a labelled test pattern. The remote player has no app command access. A bundled script reports playback position locally. This build includes no ad blocker.

For optional sync, choose Settings → Sign in with Trakt and enter the displayed code in the browser using [review account and instructions]. For optional ratings enter [authorized review key] in Settings → Ratings. [Insert actual filter opt-in steps and support contact.] Supply these details only in private notes, never in the repo or screenshots.

## Owner decisions and remaining risks

- Confirm reservation, exact identity strings, markets and Windows 10 support floor.
- Approve separate Store data, manual server transfer and a fresh Trakt sign-in.
- Approve omitting uBOL, automated quality changes and server probes for Store.
- Clear third-party rights or cut affected features and revise the copy before submitting.
- Choose filter behavior and whether to expose public lists after the UGC review.
- Provision the licensed review fixture and authorized test credentials.
- Choose public unsigned release asset or Actions-only upload and keep the version offset stable.
- Verify packaging, runtime, side-by-side behavior and Store certification on actual Windows installations.

