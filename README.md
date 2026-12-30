# Filmie

[![CI](https://github.com/abusayed0206/filmie/actions/workflows/ci.yml/badge.svg)](https://github.com/abusayed0206/filmie/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/abusayed0206/filmie)](https://github.com/abusayed0206/filmie/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Filmie is a lightweight app for Windows and Android, for browsing movies and TV shows and keeping your [Trakt](https://trakt.tv) history up to date. It can also play video in a built-in player from servers you add yourself.

**[Download for Windows](https://github.com/abusayed0206/filmie/releases/latest/download/Filmie-Setup-x64.exe)** · **[Microsoft Store](https://apps.microsoft.com/detail/9NTFN324HFS0)** · **[Download for Android](https://github.com/abusayed0206/filmie/releases/latest/download/Filmie-Android-arm64.apk)** · [Website](https://filmie.sayed.app) · [All releases](https://github.com/abusayed0206/filmie/releases)

> **Filmie doesn't host, store or serve any content.** Filmie starts with no video servers and doesn't suggest any. It only shows information from TMDB, Trakt and Nanocrowd, and opens servers you add yourself. See the [Terms of Use](TERMS.md).

<p align="center">
  <img src="site/public/shots/home-1440.webp" width="900" alt="Filmie's Home page with Continue Watching and Start Watching rows">
</p>

## Screenshots

These are the real app, signed in to a real Trakt account.

| Title page | Player |
|---|---|
| <img src="site/public/shots/title-960.webp" alt="Inception's title page with its play button and a word cloud of its vibes"> | <img src="site/public/shots/player-960.webp" alt="The player showing the open film Big Buck Bunny"> |
| **Stats** | **Discover** |
| <img src="site/public/shots/profile-960.webp" alt="The Profile page with totals, top genres, ratings and activity"> | <img src="site/public/shots/discover-960.webp" alt="Discover with Trending, Releases and Anticipated rows"> |
| **Ctrl+K palette** | **Filters** |
| <img src="site/public/shots/palette-960.webp" alt="The Ctrl+K palette searching for 'breaking'"> | <img src="site/public/shots/filters-960.webp" alt="The filter drawer beside Discover"> |

### On Android

| Home | Title page |
|---|---|
| <img src="site/public/shots/android-home-960.webp" alt="Home on a phone held sideways, with a menu on the left and a row of shows"> | <img src="site/public/shots/android-title-960.webp" alt="Inception's title page on a phone"> |
| **Player** | **Stats** |
| <img src="site/public/shots/android-player-960.webp" alt="The Android player with its controls beside the video"> | <img src="site/public/shots/android-profile-960.webp" alt="The Profile page on a phone"> |

The player shots show [Big Buck Bunny](https://peach.blender.org), an open film by the Blender Foundation, as a playback example.

## Features

- **Browse:** trending, releases, anticipated, popular and more charts, switching between Media, Shows and Movies, with filters for genre, decade, runtime, rating and more.
- **Find anything:** press **Ctrl+K** to jump to a page or title, or search movies, shows, people and lists.
- **See the details:** seasons and episodes, cast and person pages, and one More like this row that mixes Nanocrowd's similar titles with Trakt's Related.
- **See the ratings:** Nanocrowd's audience rating on every card with no setup. Add your own free [MDBList](https://mdblist.com/preferences/#api) key in Settings for IMDb, Rotten Tomatoes (critics and audience), Metacritic, Letterboxd, Trakt and TMDB too, plus the Filmie score, the average of them all. Settings shows how many MDBList requests are left today.
- **See where to watch:** the services that stream, rent or sell each title in your country, or any other you pick. Data from JustWatch, through TMDB.
- **Sort and filter by rating:** order any page or row of titles, Home included, by any of those ratings, or keep only the ones within a range, such as IMDb 7.5 and up. The sort menu sits in the top bar on every page, the ranked titles are numbered, and a rating from few votes counts for less, as on IMDb's Top 250. It all happens on your PC, over the first 300 titles of a page.
- **Browse by vibe:** Nanocrowd's genres with the mood words viewers use for them, plus each movie's and show's vibe tags and titles that feel like it.
- **Track with Trakt:** continue watching, calendar, watchlist, history, library, progress, your lists, ratings, favorites, notes and recommendations.
- **See your stats:** totals, top genres, ratings, activity and a watching streak, worked out on your device with no VIP needed. They work offline too.
- **Stay in control:** nothing is marked as watched until you ask, with no check-ins or scrobbling.
- **Recently played:** your own list and progress, kept on your device and separate from Trakt. Progress shows when the player exposes its video.
- **Fast and offline-friendly:** TMDB, Trakt and Nanocrowd responses are cached in a local SQLite database, and MDBList's ratings for 8 hours.
- **Move around a show:** switch seasons and jump straight to any episode from the player.
- **Use your own servers:** add as many as you like and switch between them while watching. Auto picks the sharpest and remembers it for each title.
- **Finish and record:** near the end of a movie or episode, Filmie offers to add it to your Trakt history. Nothing is sent unless you press it.
- **Find more info:** links to IMDb, Letterboxd, TMDB, Rotten Tomatoes, Metacritic and Trakt.
- **Watch distraction-free:** fullscreen mode, and pop-ups from embedded pages are blocked. Ads inside players are blocked too: by the bundled uBlock Origin Lite on Windows, and on Android by a list of over 370,000 ad and pop-up addresses that renews itself weekly. You can turn either off in **Settings → Playback**. Ads built into a video, or served from the same address as it, can still show.

## Install

Filmie is free. On Windows, install it from the [Microsoft Store](https://apps.microsoft.com/detail/9NTFN324HFS0) or use the standalone installer below. For Android, Linux and macOS, download an installer from [GitHub Releases](https://github.com/abusayed0206/filmie/releases). Direct downloads include SHA-256 checksums.

### Windows

1. Download [`Filmie-Setup-x64.exe`](https://github.com/abusayed0206/filmie/releases/latest/download/Filmie-Setup-x64.exe).
2. Run the installer.

Or install the same standalone version with winget:

```powershell
winget install AbuSayed.Filmie --source winget
```

Filmie needs 64-bit Windows 10 or 11. The installer adds Microsoft's WebView2 runtime if it's missing.

**Expect a SmartScreen warning.** The installer isn't code-signed yet, so Microsoft Defender SmartScreen may show *Windows protected your PC*. To continue, choose **More info**, then **Run anyway**. Your browser may also say the file isn't commonly downloaded: choose **Keep**. To check the file first, run `Get-FileHash .\Filmie-Setup-x64.exe` in PowerShell and compare the result with the checksum on the release page.

Filmie checks for updates without delaying startup. If one is available, open **Settings → Updates** to install it, or turn on **Install automatically** there. Your servers, settings, history and Trakt sign-in are kept.

### Android

1. Download [`Filmie-Android-arm64.apk`](https://github.com/abusayed0206/filmie/releases/latest/download/Filmie-Android-arm64.apk) on your phone.
2. Open it. The first time, Android asks you to allow your browser or file manager to **install unknown apps**; turn it on and go back.
3. Choose **Install**.

It needs an arm64 phone with Android 7 or later, and runs in landscape.

**Expect a Play Protect warning.** Filmie isn't from Google Play, so your browser may warn that the file can be harmful (choose **Download anyway**), and Google Play Protect may say it doesn't recognise the developer or offer to scan the app. Choose **More details**, then **Install anyway**, or let it scan and then install. You can turn **install unknown apps** off again afterwards.

Filmie checks for updates without delaying startup and shows a notice when a release is available. Choose **Download APK** in **Settings → Updates** to download the correct APK directly, then open it to install over the old one. Your data is kept. An APK built by someone else, or a debug build from CI, is signed with a different key, so Android refuses to install it over a release; uninstalling first deletes Filmie's data on the phone.

### Linux

Choose the AppImage, Debian package or RPM package for your system from [GitHub Releases](https://github.com/abusayed0206/filmie/releases). AppImage installs check for and install signed updates. For Debian and RPM installs, download and install the latest package from GitHub Releases.

### macOS

Choose the Apple Silicon (`aarch64`) or Intel (`x86_64`) DMG from [GitHub Releases](https://github.com/abusayed0206/filmie/releases). Filmie checks for updates on launch and can install updates for the same architecture.

## How to use

### Connect Trakt (optional)

1. Open **Settings** and choose **Sign in with Trakt**.
2. Enter the code shown in the app on the Trakt page that opens. The code is copied for you.

You can browse without an account. Signing in adds your library, recommendations and tracking.

### Add video servers

Open **Settings**, go to **Video servers**, and pick how to add them under **Add servers**. Only add servers you have the right to use.

- **One server:** fill in the form.
  - **Server link:** the address, starting with `https://`, such as `https://example.com`.
  - **Movie structure:** the rest of a movie's link, containing `{tmdb_id}`, such as `/movie/{tmdb_id}`.
  - **TV structure:** the rest of an episode's link, containing `{tmdb_id}`, `{season}` and `{episode}`, such as `/tv/{tmdb_id}/{season}/{episode}`.

  The form suggests common structures and shows example links before you save. A name and note are optional.
- **As text:** your whole list, one server per line, to back it up or change several at once. Saving replaces the list.

The text uses this format:

```text
My server | https://example.com/movie/{tmdb_id} | https://example.com/tv/{tmdb_id}/{season}/{episode} | Home server | #e5484d
```

### Watch and track

1. Open a title and press **Play**.
2. On a show, use **Episodes** in the player bar to change season or episode.
3. Press **Mark watched** when you finish. You can also add the title to your watchlist from the same bar, or to a list from its page.

| Shortcut | Action |
|---|---|
| <kbd>F11</kbd> | Toggle fullscreen |
| <kbd>Esc</kbd> | Close a menu, or leave fullscreen |

## How it works

Filmie is a Tauri app: the window is a web page (WebView2 on Windows, WebView on Android) made of plain scripts in `ui/`, and the page calls Rust commands in `src-tauri/src/` for API requests. Rust answers from a local SQLite cache when it can.

```mermaid
flowchart LR
  subgraph UI["Window: ui/ (classic scripts)"]
    Pages["Pages<br/>Home, Discover, Vibes, Search,<br/>title, person, signed-in pages"]
    Cards["Cards and rows<br/>cards.js"]
    Player["Player and router<br/>app.js"]
    Core["Shared state and calls<br/>core.js"]
    Lib["Pure helpers, tested<br/>lib.js"]
    Ratings["Ratings, local sort and filters<br/>ratings.js"]
  end

  subgraph Rust["Backend: src-tauri/src (Tauri commands)"]
    Main["lib.rs<br/>tmdb, art,<br/>window lockdown"]
    Trakt["trakt.rs<br/>sign-in, writes, avatar,<br/>library and history sync"]
    Nano["nanocrowd.rs<br/>guest token, catalog,<br/>vibes, similar titles, rating index"]
    Rate["ratings.rs<br/>ratings for cards and titles,<br/>MDBList key and quota"]
    Db[("db.rs<br/>SQLite: cache, history,<br/>Trakt copy for stats")]
  end

  Pages --> Cards
  Pages --> Core
  Player --> Core
  Cards --> Core
  Pages --> Lib
  Cards --> Ratings
  Core -- "invoke()" --> Main
  Core -- "invoke()" --> Trakt
  Core -- "invoke()" --> Nano
  Ratings -- "invoke()" --> Rate
  Rate --> Nano
  Main --> Db
  Trakt --> Db
  Nano --> Db
  Rate --> Db
  Rate --> MDB(["MDBList API,<br/>with your key"])
  Main --> TMDB(["TMDB API"])
  Trakt --> TraktAPI(["Trakt API"])
  Nano --> NC(["Nanocrowd API"])
  Player -. "iframe" .-> Servers(["Your video servers"])
```

- **Browsing:** a page asks `core.js` for data, which calls the `tmdb` or `trakt` command. `db.rs` returns a fresh cached answer, or fetches one and keeps it, and falls back to an old copy when you're offline.
- **Trakt:** signing in uses a device code, tokens live in Windows Credential Manager or the app's private storage on Android, Linux and macOS, and writes are sent at most once a second. A copy of your history in SQLite powers Profile stats without VIP.
- **Nanocrowd:** a title's vibes, similar titles and audience rating come from Nanocrowd's catalog, matched to TMDB by title, year and IMDb id. Cards get their rating from an index of its 25 genre lists, rebuilt weekly. Its guest token is saved and renewed only when refused.
- **Ratings:** `ratings.js` sends up to 100 cards per call to `ratings.rs` (which accepts up to 200): Nanocrowd from that index, and every other source from MDBList in one batch request per 100 titles, once you've added a key. The key is stored the same way as the Trakt tokens, and only TMDB ids are sent. Sorting and filtering by rating runs in the page, on the numbers it got back.
- **Playing:** the player loads your server in an iframe it can't read, so tracking stays manual. A script injected into the player's frames blocks ads and reports progress for Recently played.

The diagram follows a graph of the code made with [graphify](https://github.com/safishamsi/graphify): 487 functions, types and files in 25 groups. Its most connected parts are the backend's shared `State` (42 links) and the SQLite store `Db` (29), which every TMDB, Trakt and Nanocrowd request goes through. To explore it yourself, run `/graphify` in Claude Code at the repository root; it writes an interactive `graphify-out/graph.html` (git-ignored).

## Build from source

You need Windows, [Rust](https://rustup.rs) stable and [Node.js](https://nodejs.org) (only for the UI tests).

```powershell
Copy-Item .env.example .env.local   # then fill in your TMDB key and Trakt client ID
./scripts/fetch-ubol.ps1            # downloads the pinned ad blocker
cd src-tauri
cargo run
```

The UI in `ui/` is compiled into the app, so rebuild after changing it. Close any running copy first.

| Task | Command |
|---|---|
| Rust tests | `cargo test` (in `src-tauri`) |
| UI tests | `node --test tests/ui.test.js` |
| Lint and format | `cargo clippy --all-targets -- -D warnings` and `cargo fmt` (in `src-tauri`) |
| Build the installer | `cargo install tauri-cli --version "^2" --locked`, then `cargo tauri build --bundles nsis` (in `src-tauri`) |

Architecture notes are in [CLAUDE.md](CLAUDE.md), and API research and decisions are in [docs/PLAN.md](docs/PLAN.md).

## CI/CD pipeline

All workflows are in [`.github/workflows`](.github/workflows). The shared Rust toolchain, cache, uBlock Origin Lite download and placeholder keys are set up by [`.github/actions/setup`](.github/actions/setup).

```mermaid
flowchart LR
  push[Push or pull request] --> fmt[Rustfmt<br/>ubuntu]
  push --> ui[UI tests<br/>ubuntu]
  fmt --> rust[Clippy and Rust tests<br/>windows]
  ui --> rust
  deps[Cargo.lock change<br/>or weekly] --> audit[cargo audit]
  site[Change in site/] --> dry[wrangler deploy --dry-run]
  tag[v* tag] --> build[Build signed Windows, Linux and macOS bundles] --> release[GitHub release<br/>installers and updater manifest]
  tag --> apk[Build and sign the APK<br/>linux] --> release
```

| Workflow | Runs on | What it does |
|---|---|---|
| [`ci.yml`](.github/workflows/ci.yml) | Pushes to `main` and pull requests, except docs and `site/` | `cargo fmt --check` and the UI tests on Linux first, then `cargo clippy --all-targets -- -D warnings` and `cargo test` on Windows |
| [`android.yml`](.github/workflows/android.yml) | Android, app or shared setup changes on `main` and `android`, pull requests to those branches, or a call from `release.yml` | Builds the arm64 debug APK or signs the release APK for publication. |
| [`desktop.yml`](.github/workflows/desktop.yml) | App changes on `main`, pull requests, or by hand | Runs `cargo test` on Linux and macOS, builds Linux packages and Apple Silicon/Intel macOS bundles, then starts the AppImage and both macOS apps and fails if the page doesn't load. |
| [`audit.yml`](.github/workflows/audit.yml) | Changes to `Cargo.toml` or `Cargo.lock`, and every Monday | `cargo audit` against the RustSec advisory database |
| [`release.yml`](.github/workflows/release.yml) | `v*` tags, or by hand | Builds signed Windows, Linux, macOS and Android installers; tagged runs publish them with the signed updater manifest and SHA-256 checksums. A manual run only builds. |
| [`ubol.yml`](.github/workflows/ubol.yml) | Every Monday, or by hand | Opens a pull request when a newer uBlock Origin Lite is out, after checking its hash and permissions. |
| [`site.yml`](.github/workflows/site.yml) | Changes in `site/` | `npm ci` and `wrangler deploy --dry-run`, to check the website's config and assets |

`ci.yml` compiles with placeholder keys. `release.yml` and `android.yml` use the `TMDB`, `TRAKT` and `TRAKT_REDIRECT_URI` repository secrets when available.

### Publish a release

1. Set `version` in `src-tauri/tauri.conf.json`.
2. Push a matching tag, such as `v0.2.0`.

The installer is always named `Filmie-Setup-x64.exe`, and the APK `Filmie-Android-arm64.apk`, so the download links on the website and in this README always point to the latest release.

### Deploy the website

The website in [`site/`](site) is a static-assets Cloudflare Worker served at [filmie.sayed.app](https://filmie.sayed.app). It's deployed by hand, **only from the `store` branch** (the live site also serves the Microsoft Store app's demo server and privacy wording, which only `store` has):

```bash
cd site
npm ci
npx wrangler dev     # preview at http://localhost:8787
npx wrangler deploy
```

Its screenshots are taken from the running app. See [`scripts/site-shots`](scripts/site-shots/README.md).

## Legal

- [MIT License](LICENSE)
- [Terms of Use](TERMS.md)
- [Privacy](PRIVACY.md)
- [Third-party notices](THIRD_PARTY_NOTICES.md)

Filmie uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB. Filmie uses Trakt but is not endorsed or certified by Trakt.
