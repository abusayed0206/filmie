# Filmie in the Microsoft Store

The Store gets its own x64 package, built on GitHub Actions. NSIS stays the direct download and Android is unchanged. Upload the unsigned `Filmie-Store-x64.msix` to Partner Center: [Microsoft signs it](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/app-package-requirements) and delivers updates. A GitHub release never updates Store users.

Submission steps, the listing draft and reviewer notes are in [STORE.md](STORE.md).

## The `store` branch

The Store build lives only on the `store` branch, developed separately from `main`: it is never rebased on `main` or merged into it, and fixes from `main` come over by `git cherry-pick` in a pull request. Store-only work goes in pull requests into `store`. Use GitHub Actions only. A push to `store` triggers packaging. CI runs on eligible pull requests and pushes to `main`, with documentation and site exclusions. Dispatch missing checks with `gh workflow run ci.yml --ref store` or `gh workflow run store.yml --ref store`. Verify both successful runs match the candidate commit. Deploy the site from that Store revision to preserve the demo Worker and privacy wording.

## Identity

| Field | Value |
|---|---|
| Package/Identity/Name | `abusayed.dev.FilmieApp` |
| Package/Identity/Publisher | `CN=8EA73F0A-0DC1-449F-A896-493A34649C49` |
| PublisherDisplayName | `abusayed.dev` |
| DisplayName | `Filmie App`, the reserved Store name. The app's window and pages still say Filmie. |
| Store ID | `9NTFN324HFS0` ([listing](https://apps.microsoft.com/detail/9NTFN324HFS0)) |
| Package family name | `abusayed.dev.FilmieApp_a7ccwk4vg4vf2` |

The first four are in `packaging/msix/AppxManifest.xml` and checked by `pack.ps1`. The Store ID and PFN are for testing and links only; neither goes in the manifest. Copy them from **Product management → Product identity** again if the reservation ever changes.

## What gets built

`.github/workflows/store.yml` runs on every push to `store` and by hand (`gh workflow run store.yml --ref store`):

1. The shared `.github/actions/setup` with the real `TMDB`, `TRAKT` and `TRAKT_REDIRECT_URI` secrets, and uBlock Origin Lite. The run fails without the first two.
2. `cargo tauri build --ci --no-bundle --features store` in `src-tauri`. Tauri has no MSIX target ([tauri-cli 2.13.1](https://github.com/tauri-apps/tauri/blob/tauri-cli-v2.13.1/crates/tauri-cli/src/bundle.rs)), so it builds the exe alone, with `ui/` embedded.
3. `packaging/msix/pack.ps1` stages only `filmie.exe`, `extensions/ubol` (a fresh extraction through `scripts/fetch-ubol.ps1`, hash-checked, with its GPLv3 text, never the rest of `src-tauri/extensions`), `LICENSE`, `THIRD_PARTY_NOTICES.md`, `THIRD_PARTY_RUST.md` (every Rust crate's licence text, written by a pinned `cargo-about` from `packaging/msix/about.toml` and `about.hbs` just before packing, never committed), the three `Assets/` PNGs and the manifest in a fresh temp folder, then runs [MakeAppx](https://learn.microsoft.com/en-us/windows/msix/package/create-app-package-with-makeappx-tool) from the newest Windows SDK on the runner. It unpacks the result and fails unless the identity, version, display names, `filmie.exe` at full trust, exactly `internetClient` and `runFullTrust`, uBOL's manifest and licence, the three notice files and the PNG sizes (50, 44 and 150 px) are right, every file at every depth matches what was staged by path and SHA-256 with nothing added (MakeAppx's own metadata aside), and the exe doesn't import `VCRUNTIME140.dll`.
4. Uploads `Filmie-Store-x64.msix` and its `.sha256` as the Actions artifact `store-upload`, kept 7 days.

It never publishes to GitHub Releases: `release.yml` is unchanged and its publish job only collects `filmie-*` artifacts. `ci.yml` also runs Clippy with `--features store`, so the Store code paths can't rot between Store builds.

Extract the artifact. From the matching checkout in PowerShell 7 with the Windows SDK, check the unsigned original against the trusted Actions sidecar. Keep this original for Partner Center.

```powershell
$file = 'Filmie-Store-x64.msix'
if ((Get-FileHash $file -Algorithm SHA256).Hash -ne ((Get-Content "$file.sha256" -Raw) -split '\s+')[0]) { throw 'Wrong package hash' }
./packaging/msix/pack.ps1 -Package $file
```

## Version

The Store version lives in `packaging/msix/version.txt`, apart from `tauri.conf.json`'s, and started at `1.0.0.0`. `pack.ps1` fails unless it is four numbers up to 65535, with a major of at least 1 and a last part of 0, which [the Store reserves](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/app-package-version-numbering). Raise it for every upload, including a resubmission of the same code, since Partner Center refuses a version it has seen.

## Its own data

The `store` Cargo feature, off in every other build, isolates these stores:

| | NSIS and Android | Store build |
|---|---|---|
| Data folder (`filmie.sqlite3`, `library.json`, `adblock-off`) | `app_data_dir()` | `app_data_dir()\Store` |
| WebView2 profile (servers, preferences in `localStorage`) | Tauri's default, `app_local_data_dir()` | `app_local_data_dir()\Store` |
| Credential Manager service (Trakt tokens) | `filmie` | `filmie-store` |

`variant_dir` in `lib.rs` picks the folder and has a test. The Store app starts fresh beside an NSIS install and never reads or changes its data: separate history, a new Trakt sign-in (two installs sharing Trakt's single-use refresh token would sign each other out) and servers copied over by hand through **Settings → Video servers → Edit as text**.

Under MSIX, Windows 10 1903 and later [redirect new files in AppData](https://learn.microsoft.com/en-us/windows/msix/desktop/desktop-to-uwp-behind-the-scenes) to `%LOCALAPPDATA%\Packages\abusayed.dev.FilmieApp_a7ccwk4vg4vf2\LocalCache`, while changes to files that already exist go to the real ones. Tested on real installs: on a PC without NSIS, `app.filmie.desktop` doesn't exist, so the `Store` folders go to the package's private `LocalCache` and uninstalling removes them. On a PC that already has NSIS, `%APPDATA%\app.filmie.desktop` exists, so the Store build writes `%APPDATA%\app.filmie.desktop\Store` there, in real AppData, and uninstalling leaves it behind. It still never touches the NSIS files beside it. PRIVACY.md says so. Never hard-code those paths. Credential Manager entries are per user, not per package, so check for retained entries after uninstalling.

## Store playback and ratings

- **uBlock Origin Lite.** Staged as `extensions/` beside `filmie.exe`, where `resource_dir()` finds it, and loaded from the read-only install folder. [WebView2 loads unpacked extensions in place](https://learn.microsoft.com/en-us/microsoft-edge/webview2/reference/win32/icorewebview2profile7). The folder's path changes with every Store update. The on/off switch in Settings works as before, writing `adblock-off` in the Store data folder.
- Default playback requires both original demo URL templates. After opting in under Playback, custom servers are available. Auto excludes the demo when custom servers exist. Test concurrent player loads, ad removal and progress reporting.
- Store trailers require opt-in and open on youtube.com in the default browser, like every outside link. A separate trailer window cost about 320 MB of private memory while open, so it was removed. Only the main window can invoke app commands.
- TMDB is the card default. Only TMDB and Trakt scores are available. No MDBList setup or combined score. Deep recommendations starts off; turning it on enrolls the install with the [proxy](NANOCROWD-PROXY.md) by itself, after a second or two of proof of work.

## Must test on a real install before submitting

Repeat for each candidate. [Earlier results](STORE.md#test-results) cover an older package. In a disposable VM, use elevated Developer PowerShell with the Windows SDK as the test user. [Create a test certificate](https://learn.microsoft.com/en-us/windows/msix/package/create-certificate-package-signing) with the exact Publisher subject, digital signature usage, code-signing EKU and non-CA basic constraints. Keep its private key in CurrentUser\My. Trust only the public certificate in LocalMachine\TrustedPeople on that VM. [SignTool](https://learn.microsoft.com/en-us/windows/msix/package/sign-app-package-using-signtool) uses SHA-256 to match the package block map. The SHA-1 thumbprint selects the certificate.

```powershell
Copy-Item Filmie-Store-x64.msix Filmie-test.msix
$cert = New-SelfSignedCertificate -Type Custom -Subject 'CN=8EA73F0A-0DC1-449F-A896-493A34649C49' `
  -KeyUsage DigitalSignature -CertStoreLocation Cert:\CurrentUser\My `
  -TextExtension @('2.5.29.37={text}1.3.6.1.5.5.7.3.3','2.5.29.19={text}')
Export-Certificate -Cert $cert -FilePath .\Filmie-test.cer
Import-Certificate -FilePath .\Filmie-test.cer -CertStoreLocation Cert:\LocalMachine\TrustedPeople
signtool sign /fd SHA256 /s My /sha1 $cert.Thumbprint Filmie-test.msix
if ($LASTEXITCODE) { throw 'Signing failed' }
signtool verify /pa /v Filmie-test.msix
if ($LASTEXITCODE) { throw 'Verification failed' }
Add-AppxPackage .\Filmie-test.msix
Get-AppxPackage abusayed.dev.FilmieApp   # PackageFamilyName must be abusayed.dev.FilmieApp_a7ccwk4vg4vf2
```

Then check:

- [ ] **uBOL loads**: its rules block ads on a known ad-heavy page in a player frame. Restart the app and check again.
- [ ] **uBOL survives an update**: use a higher-version Actions artifact, sign with the same certificate, install over the first one. uBOL must still load from the new install folder, with no stale entry for the old path.
- [ ] The ad blocking switch turns uBOL off after a restart and back on.
- [ ] **Data folders**: with an NSIS install that has history, servers and a Trakt sign-in, install the Store app. It starts empty. Use it, then check the NSIS app is untouched. Expect the `Store` folders inside `%APPDATA%\app.filmie.desktop` here, and in `%LOCALAPPDATA%\Packages\abusayed.dev.FilmieApp_a7ccwk4vg4vf2\LocalCache` on a PC without NSIS. Repeat with the Store app installed first.
- [ ] Credential Manager has `filmie-store` entries after a Store sign-in, and the NSIS app stays signed in. Verify refresh and sign-out, then check uninstall separately while signed in.
- [ ] An update keeps the Store app's history, servers and sign-in.
- [ ] Uninstalling removes the private folders and leaves NSIS alone.
- [ ] Follow the [filter and account checks](STORE.md#age-rating-iarc), demo walkthrough and opt-in playback checks. Verify external links in the browser.
- [ ] The [Windows App Certification Kit](https://learn.microsoft.com/en-us/windows/uwp/debug-test-perf/windows-app-certification-kit) passes.
- [ ] Windows 10 22H2 (`MinVersion` 10.0.19045.0) and Windows 11 24H2 (`MaxVersionTested` 10.0.26100.0). Record actual OS and WebView2 versions, package version, SHA-256, Actions run and WACK report.

Revert the VM afterwards to drop the test trust. Never commit or upload the test certificate.

## Known limits

- shortcut: no WebView2 runtime check before the window opens. Windows 11 and up-to-date Windows 10 ship the [Evergreen runtime](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution), and the listing says it is required. Add a check with a native message if certification or users hit it.
- shortcut: only the three required PNG sizes, with no `scale-200` variants, which would need a `resources.pri` from MakePri. Tiles may look soft on high-DPI screens; add them if they do.
