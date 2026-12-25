# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Filmie is a Windows and Android app (Tauri 2) for browsing movies and TV via TMDB, tracking with Trakt, and playing video from configurable servers in an iframe.

## Workflow rules

- **Every build runs on GitHub Actions, never on this machine.** Push and let `ci.yml` (format, Clippy, tests), `android.yml` (APK) or `release.yml` (installer and APK) do it, and start one by hand with `gh workflow run <file>` (all of them take `workflow_dispatch`). Read results with `gh run watch` and `gh run view --log-failed`. The local commands below are for reference and for the quick `node --test` UI tests, not for building.
- **Keep the repo clean.** Don't commit build output, APKs, screenshots, logs, scratch scripts or downloaded files: anything a tool generates belongs in `.gitignore` or in a temp folder outside the repo. Leave `git status` clean when a task is done.
- **No large change in one commit.** Split work into small commits that each do one thing and still pass CI (for example the Rust command, then the UI that uses it, then the docs), in the repo's `type(scope): summary` style.

## Commands

Rust and app commands run from `src-tauri/`. The app has no frontend build step and no JS linter.

```bash
cargo run                 # build and launch the app
cargo test                # all Rust tests
cargo test only_app_pages # one Rust test, by name filter
```

From the repo root:

```bash
node --test tests/ui.test.js                                # all UI tests
node --test --test-name-pattern=episodeAfter tests/ui.test.js # one UI test
```

- A debug build with `FILMIE_DATA_DIR` set keeps its data in that folder, logs each real request to `requests.log` there, and refuses Trakt writes, so a real account can be tested safely. Add `WEBVIEW2_USER_DATA_FOLDER` for an empty profile, and `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222` to drive the window.
- `.env.local` in the repo root is required to compile. `build.rs` bakes `TMDB`, `TRAKT` and the optional `TRAKT_REDIRECT_URI` into the binary, so never print their values. `TMDB` and `TRAKT` are XOR-masked with a per-build pad and read through `keys.rs`, so they don't appear as plain strings in the exe; they still travel in every request, so this only stops casual scraping.
- `scripts/fetch-ubol.ps1` downloads the pinned uBlock Origin Lite into the git-ignored `src-tauri/extensions/`. Without it the app still runs, with no extension adblocking.
- The installer needs the Tauri CLI: `cargo install tauri-cli --version "^2" --locked`, then `cargo tauri build --bundles nsis`. Crates.io's newest tauri-cli is a 3.x alpha, so keep the `^2`.
- `cargo fmt` uses `src-tauri/rustfmt.toml` (140 columns). CI runs `cargo fmt --check` and `cargo clippy --all-targets -- -D warnings`.
- The website is in `site/`, a static-assets Cloudflare Worker configured in `site/wrangler.jsonc` and served on the custom domain `filmie.sayed.app`: `npm ci`, `npx wrangler dev`, then `npx wrangler deploy` (run locally from the `store` branch only, see below; CI only dry-runs it). Its screenshots in `site/public/shots/` are taken from the running app on the owner's real Trakt account with `scripts/site-shots/capture.mjs` (`shoot.js` there is the mocked-data alternative), so retake them after a visible UI change. Its design runs like a film (red title card, black screening, end credits, white, red poster), in League Gothic and Roboto, self-hosted in `site/public/fonts/`; yellow is only for the subtitle captions. Every page also exists in Bangla under `site/public/bn/`, set in BCC Purno from Kriti's CDN (`kriti.app`, allowed by the `/bn/*` CSP in `_headers`). Change both languages together: `site/test/pages.test.js` compares their structure and links. `site.js` puts the Android screenshots and download first for Android visitors. The Android shots sit in a CSS phone frame and must be taken with the camera on the right.

## Android (experimental)

See `docs/ANDROID-DEV.md`. From the repo root: `.\scripts\android\setup.ps1` once, `.\scripts\android\build.ps1`, `.\scripts\android\install.ps1 -Uninstall` when switching from a CI build, `.\scripts\android\logcat.ps1`, and `npm --prefix scripts/android/ui run check` for mocked landscape renders at phone sizes. Local and CI APKs use different debug keys. `android.yml` builds the APK on GitHub; build there rather than locally. What only Android needs goes in `tauri.android.conf.json` and `capabilities/android.json`: the Windows identifier must stay `app.filmie.desktop`, because it names the folder that holds people's servers, settings and history.

## Microsoft Store

The Store build lives only on the `store` branch, never merged into `main`: Store-only work goes in pull requests into `store`, and since 2026-12-16 `store` and `main` are developed separately (owner's decision): never rebase `store` on `main`, never merge either into the other, and never force-push `store`. A fix from `main` reaches the Store app only through `git cherry-pick` in a pull request into `store`; CI and `store.yml` must pass, and `packaging/msix/version.txt` goes up before the next upload. The website and the recommendations proxy are deployed only from `store`: its `site/` has the demo server (`site/src/worker.js`) and the Store privacy wording, and `proxy/` exists only there. Deploying `site/` from `main` would take both off filmie.sayed.app. See `docs/MSIX.md` (how it is built and what to test) and `docs/STORE.md` (the Partner Center steps and texts). `store.yml` builds `cargo tauri build --no-bundle --features store`, and `packaging/msix/pack.ps1` packs it with MakeAppx, checks the result and leaves `Filmie-Store-x64.msix` in the `store-upload` artifact, never in a GitHub release. The Store version is `packaging/msix/version.txt`, not `tauri.conf.json`'s: raise it for every upload. The `store` feature only moves the data folder and the WebView2 profile into a `Store` subfolder (`variant_dir`) and switches the Credential Manager service to `filmie-store`, so a Store install never touches an NSIS install's data. Its other differences, which the page learns from the `build_info` command: Nanocrowd starts off behind Settings → Ratings → Deep recommendations (the `nanocrowd` file in the data folder, `nanocrowd_set`; while off `NanocrowdState` sends nothing and Vibes is hidden), cards show TMDB's rating by default, trailers open on youtube.com in the default browser (`playVideo`; `main_only` in `lib.rs` still refuses app commands from any window but `main`), and `defaultSources` starts it with the demo server (`STORE_SOURCES` in `lib.js`, which `serverChoice` keeps out of Auto once a real server exists). If `build_info` fails twice, start-up stops with an error rather than guess the build. Everything else, uBOL and `INJECT_PLAYER` in the main window included, is the same as NSIS. The manifest's identity is Partner Center's: never change it. The Store build ships with one demo server, `https://filmie.sayed.app/server`: a Worker (`site/src/worker.js`, `run_worker_first` for `/server/*` only) that plays Big Buck Bunny for `/server/movie/{id}` and Sintel for `/server/tv/{id}/{season}/{episode}`, framable only by `tauri.localhost`. The direct download and Android ship with no server, and `main` is unchanged. PRIVACY.md says the Worker keeps no logs, so don't turn on Workers logs or observability without updating it.

## Running changes

- `ui/` is embedded in the binary at compile time and there is no dev server, so UI edits only appear after a rebuild.
- `cargo build` fails with `Access is denied` on `filmie.exe` while the app is open. Close it first, or the old build keeps running.
- `ui/app.js` needs `window.__TAURI__`, so opening `ui/index.html` in a plain browser fails unless that object is mocked.
- A process started from inside the Claude desktop app can see its own sandboxed copy of app data under `%LOCALAPPDATA%\Packages\Claude_*\LocalCache\Local\app.filmie.desktop`. It can differ from the real `%LOCALAPPDATA%\app.filmie.desktop`, so check which one you are reading.

## Architecture

**The webview does no networking of its own.** The CSP limits `connect-src` to Tauri IPC, so TMDB and Trakt calls go through Rust commands (`tmdb` and `trakt`, both generic path proxies). `img-src` allows only `image.tmdb.org`, `data:` and `blob:`, which is why the Trakt avatar is fetched by the `avatar` command and shown as a `blob:` URL. `script-src 'self'` rules out inline scripts and `on*` attributes.

**Frontend (`ui/`)** is classic scripts sharing globals, with no modules or framework. They load in this order from `index.html`:
- `lib.js`: pure helpers, `FILTERS` and `DEFAULT_SOURCES`. It is the only file the tests import, so testable logic goes there.
- `core.js`: Tauri calls, preferences, mode and filter state, the Trakt library lookups, `refreshUser`, `syncInBackground`, `runHistorySync`.
- `ratings.js`: rating slots on cards and the request queue behind them, `rankDom` and `rankGrid` for the local rating sort and filters, the top bar's sort menu, the title page's ratings strip, and Settings → Ratings with the MDBList key and quota.
- `controls.js`: `drawer`, `modal`, `menu`, `segmented`, the filter drawer and the Ctrl+K palette. Drawers and dialogs are native `<dialog>`.
- `cards.js`: every card, `renderRows`, `renderGrid`, skeletons and the card actions.
- `pages-browse.js` (Home, Discover, Search), `pages-title.js` (title and person), `pages-me.js` (the signed-in pages and Settings).
- `app.js`: the player, the top bar, the hash router and start-up. `route()` dispatches to the `pages` object, so `#/play/tv/1396/5/14` calls `pages.play('tv', '1396', '5', '14')`.

How pages work:
- Pages render with `innerHTML` into `app`, so interpolated data must pass through `esc()`. `routeToken` lets async work drop results after the page has changed, so check it after a page's first `await`.
- `pages.x.bar` tells the top bar what to show: `{ title, meta, back, mode, filters, trakt, rank, sorts }`, or a function of the route arguments returning that. `mode` is `'bar'` for the switch, `'search'` for Search's five-way one, or left out. Any page listing both movies and shows gets the switch. `filters` names the page's set of filters: `'global'` (saved), `'local'` (this URL, until the app closes), any other name (shared by the pages using it, until the app closes), or left out for none. `trakt: false` leaves out Trakt's filters, for endpoints that don't take them, and `rank: false` the rating sort and filters. Every page that lists titles has `filters`, so it can be ranked. `sorts` is Trakt's sort orders for the page, which the sort menu and the drawer offer.
- Mode is `getMode()`, `setMode()` and `forMode(media, show, movie)`. Filters are `{ param: value }` exactly as the API takes them, through `activeFilters()` and `withFilters(path)`. `FILTERS` entries marked `local` (`rank`, `rate_<source>`, `rate_unrated`) are Filmie's own: `filterQuery` never sends them, and `currentRank()` reads them as a `rankSpec`. The top bar's button opens one Sort and filter drawer for both kinds and the page's Trakt sort (`chosenSort`, `sortChoice`). People and Lists only exist on Search, in `getSearchMode()`, and never touch the saved mode.
- Ranking works on rendered cards, so any page needs nothing of its own: every title card carries `rateAttrs(it)` on its `.media-card`. With a rating sort or filter set, `renderRows` ranks each row's cards before showing them (`rowLimit` fetches 30 so a row of 10 is the best 10), and `renderGrid` gathers up to 300 titles or 8 pages, ranks their cards and shows them all, with day headings dropped. `rankBanner` says what is applied, and the sort menu beside the filter button (`sortMenuItems`) changes it in one click. A new kind of title card needs `rateAttrs` and, to show a rating, `ratingSlot()`.
- `route()` shows a `skeleton(kind)` placeholder, then runs the page. `SKELETONS` in `cards.js` picks the shape.
- `route({ soft: true })` refreshes the current page in place, for example after a write or a background sync. It renders into a hidden copy of `#app`, then swaps it in and moves keyboard focus to the same control. A page must await what it loads for the swap to be complete, so use `app`, not `document`, to find what you just rendered.
- `renderRows(defs, into)` builds rows that load near the viewport, and `id` keys their saved collapse state. `renderGrid(into, { load, card, pageSize })` loads more on scroll, and `card` may return `''` to leave an item out.
- Back and Forward restore scroll through the Navigation API's entry key, in `savedScroll`. Other navigation starts at the top. `renderGrid` loads far enough for the saved position to exist.
- The side rail is `nav.rail` in `index.html`, and `navFor` in `lib.js` picks its highlighted items. Its width is the `--rail` token, and `localStorage` key `rail` remembers it. Search's `#q` sits outside `#app` so it keeps focus while results swap.
- `.row` is a container, and `@container` steps in `style.css` set how many whole cards fit.
- Icons are SVG symbols in `index.html`, used through `icon(name)`. A test fails if a symbol is missing.
- The features and page structure are inspired by Trakt's desktop app, described in `specs/002-trakt-design-parity/trakt-design-reference.md`, but since 2026-12-15 the visual design is Filmie's own, so it can't be read as a copy of Trakt's: a full-height rail that marks the current page on its edge, headings in League Gothic capitals (the website's display face, in `ui/fonts/`), switches drawn as tabs with a red underline, 8 px controls and 6 px cards, status labels tabbed onto a card's left edge, a red foot on hover, title pages that open on their backdrop with a plain row of actions, and Profile totals as a credits line over a numbered genre list, a dot-and-stem ratings chart and an activity line. Design new UI in that language rather than to Trakt's measurements. trakt-web is GPLv3 and Filmie is MIT, so never copy its code, styles or assets. There is no Trakt logo, and the accent is Filmie's red. The owner's decisions overrule the reference: every list page has the media switch except Vibes, which lists only movies and has a "Hide watched" checkbox instead (checked against the Trakt library mirror), and title pages have no Where to Watch and none of the person's own stars. Since 2026-11-24 external ratings are back by the owner's call: cards, summary grids and a strip on title pages, with Nanocrowd's on by default. Title pages are lean: the hero with its ratings strip, Nanocrowd's vibe cloud (`vibeCloud`, laid out by `cloudLayout` in `lib.js`), then Seasons, Cast and one "More like this" row (`mergeSimilar` alternates Nanocrowd's similar titles and Trakt's Related, each title once). Trakt comments, sentiment, public lists and the videos row were removed on purpose; About lives in the Details drawer.
- The Android app is landscape only. Its styles are the last sections of `style.css`: the shared phone block, then `(max-height: 500px) and (pointer: coarse)`, where `.mobnav` becomes a left rail whose width sets `--rail`. `setSubnav` in `app.js` fills `#subnav` with the Home or Discover sub-pages as tabs. Put new `:hover` styles in `@media (hover: hover)`, or they stick after a tap.
- The rail's Home, Discover and Lists are `.rail-group`s. On a wide rail `openRailGroup` shows one group's sub-pages at a time, starting with the current page's. On a narrow rail they and the bottom menu open as flyouts, through the `flyout` class.

**Local database (`src-tauri/src/db.rs`, `filmie.sqlite3` in the app data folder)**
- Cards get pictures from the `art` command, a small entry per title lasting a month. `loadArt` in `cards.js` asks a few at a time, for cards still near the screen. Don't call `tmdb` per card.
- `Db::through` caches `tmdb` and `trakt` GET responses, and falls back to an expired copy when a fetch fails, except on 401. Callers asking for the same key at once share one fetch (single-flight), so Rust-side callers need no deduping of their own. `ui/core.js` keeps no response cache of its own and only shares in-flight requests.
- User-specific Trakt responses are cleared by any Trakt write, a change in `/sync/last_activities`, and sign-out. `cache_policy` in `trakt.rs` sets the lifetimes.
- The `history` table holds Recently played, one row per movie or show, and survives sign-out. The script in `INJECT_PLAYER` posts `{ __filmieProgress: { t, d } }` to the top frame, where `validProgress` in `lib.js` checks it. It stays at 0 for players that hide their `<video>`.
- `trakt_history`, `trakt_ratings` and `sync_state` are a copy of the Trakt account, because `/users/{id}/stats` is VIP only. The `stats` command works everything out from them with no network. Signing out or signing in deletes them, and every write to them goes through `while_signed_in` so a fetch in flight can't restore them after sign-out.
- `history_sync` in `trakt.rs` does one step per call, and `runHistorySync` in `core.js` repeats it once a second until `complete`. It backfills page by page with a saved page number, then picks up new plays with `start_at` when `activities.all` moves. Removals have no marker, so it compares Trakt's total with the local count, allowing for `history_gap`, and starts over if they differ.

**Startup:** `refreshUser` draws from the local copies with no network wait, then `syncInBackground` asks Trakt whether anything changed and runs `runHistorySync`.

**Trakt (`src-tauri/src/trakt.rs`)**
- Sign-in is the device-code flow, with no client secret.
- Tokens live in Windows Credential Manager or Android's private `secrets.json`. Refresh tokens are single-use.
- `State::request` serializes writes to Trakt's limit of 1 per second and retries once on 429.
- `sync` keeps a library mirror in `library.json`. It compares `/sync/last_activities` and refetches only the sections whose timestamps moved. The frontend's `write()` re-syncs after every write, and the lookups in `core.js` read that mirror.
- Items are identified by TMDB id.
- Up next comes from `/sync/progress/watched`, because `/sync/watched/shows` no longer includes episodes.

**Watch tracking is manual by decision.** Opening the player or pressing Next sends nothing to Trakt, and only Mark watched records a watch. Do not add check-ins or scrobbling: a Trakt check-in marks the item watched when its runtime ends, whether or not it was watched.

**Nanocrowd (`src-tauri/src/nanocrowd.rs`)**
- An undocumented API at `bananastreampie.com`, the one Nanocrowd's own web app uses. `docs/NANOCROWD.md` records what was checked live. It can change or disappear without notice.
- The guest token is fetched once, saved in the cache table under `nanocrowd token`, and kept until a request gets 401 or 403. Then `refused` drops it and one new token is fetched under the lock.
- There is no search by name or mood. Title lookup compares normalized titles (punctuation, case and a leading article ignored, and the part before a subtitle on either side) with years up to 3 apart, in a catalog indexed in memory once per run, and the IMDb id confirms it. The catalog ends at 2024, so newer films have no vibes. Only the 25 genres in `VIBES_GENRES` can list films (`/api/tiers/<genre>`).
- Movies and shows, though Vibes lists movies only. Its titles carry IMDb ids (matched with TMDB `/find`) or only a title and year (`tmdbMatch`). `crowdRating` is out of 5.
- `rating_index` keeps every genre list's ratings, IMDb id to rating, as `nanocrowd ratings` for a week, so cards don't need the catalog lookup. Titles it misses fall back to that lookup, two candidates and three at a time.

**Ratings (`src-tauri/src/ratings.rs`, `ui/ratings.js`)**
- The `ratings` command takes up to 200 `{ kind, id, imdb, title, year }` and returns Nanocrowd's and, with `mdblist: true` and a saved key, MDBList's for each. MDBList entries are cached 8 hours per title under `mdblist <kind> <id>`, fetched 100 per request (`POST /tmdb/{movie,show}/`), and an expired copy is used when MDBList fails or asked Filmie to wait.
- The MDBList key is the person's own, from Settings, kept in Windows Credential Manager or Android's private `secrets.json` as `mdblist-key` and sent only as the `apikey` query, which `log_request` never logs. reqwest names the URL in its errors, so errors from a request carrying a key (TMDB's `api_key` too) go through `without_url()`. A 401 or 403 pauses MDBList for an hour. `mdblist_status` reports the quota from response headers and `GET /user`.
- Without a key only the `free` sources show: TMDB (cards get it from their `card` entry, title pages from the record), Trakt, the Filmie score and Nanocrowd while on. `ratingUsable` decides, `ratingLabel` marks the others "via MDBList".
- `RATING_SOURCES` in `lib.js` lists every source with its scale; `ratingsOf` puts each on 0-100 and adds the Filmie score, the average of the others. A rating sort weighs each score by its votes toward an average (`rankScore`, each source's `trust`), as IMDb's Top 250 does, unless `rank` ends in `.raw`. Trakt's terms allow a combined score only labeled as the app's own and naming its sources, so its tooltip names them. Ratings with fewer votes than the source's `minVotes` are left out.
- MDBList's quota is spent only where its numbers show or decide the order: rich summary cards, title pages, a card source or rating sort or filter that needs it. `rateOne` joins the requests made within 30 ms into calls of 100 and keeps answers for 10 minutes, the one place the page keeps responses itself, so ranking and then painting the same cards asks once. `observeRatings` rates cards added together (a grid page, a row) as one group when any of them nears the screen, so pass it the whole batch (`observeArt` takes a list). In `requests.log` each MDBList batch shows how many ids it carried.

**Cards:** every card opens its title page. Where the next step is watching (Continue Watching, Recently played, Start Watching, Progress), `playButton` in `cards.js` adds a separate play link over the picture.

**Player**
- The iframe is cross-origin, so `app.js` can't read or change it. The toolbar sits above the iframe, and menus overlay it only while open.
- `INJECT_PLAYER` in `src-tauri/src/lib.rs` runs in every frame through `initialization_script_for_all_frames` and does nothing in the top frame or on YouTube. It removes ad nodes, retries autoplay and applies the preferred quality. It also wraps a global `window.Hls` so hls.js buffers 3 minutes ahead; players that bundle hls.js privately keep their own buffer.
- Trailers and videos play in `playVideo` in `controls.js`, an embedded YouTube player in a dialog, or in the Store build a separate window with no extensions, since uBOL's filters rewrite YouTube's player responses. YouTube's terms require the `Referer` it gets from `strict-origin-when-cross-origin`, and forbid covering or changing the player.
- `app.js` sends the quality as a `{ __filmieQuality }` `postMessage`, which the script relays to nested frames.
- With Auto on, `rememberServer` keeps the server that won a title's race, by name, in `server-for`, and that title's next plays start there with no race. Picking Auto in the menu races again.
- At 90% progress `nowPlaying.onNearlyDone` offers a "Finished? Add to history" prompt. It sends nothing until pressed, so watch tracking stays manual, and it needs a player that exposes its `<video>`.
- The bar has Back (the previous page, with its scroll), Home and Details. Adding to a list happens on the title page, not in the player.
- Auto server (`server-auto` in `localStorage`, on until a server is picked by hand) loads every other server in hidden `.player-probe` frames. They get `{ __filmieProbe }`, which keeps them muted and silent about progress, and every frame posts `{ __filmieVideo: { h } }` with its tallest video. After 8 seconds `betterServer` in `lib.js` decides whether to switch.
- Changing episode or server inside the player replaces history instead of adding to it, and Back uses `navigation.back()`, which skips the entries the iframe adds.

**Ad blocking**
- On Windows it is the bundled uBlock Origin Lite. The switch in Settings writes `adblock-off` in the data folder, which `run` reads before making the window, so it counts from the next start. `ubol.yml` opens a pull request every Monday if a newer version is out. uBOL has no supported way for a host to change its mode or lists, so don't build one.
- Android's WebView runs no extensions, so `scripts/android/AdBlocker.kt` wraps Tauri's `WebViewClient` and answers requests to listed domains with an empty response. `adblock.rs` merges the lists (HaGeZi's pop-up and Pro++, AdGuard's DNS filter, all GPLv3, so never bundle them) into `adblock.txt` in the data folder, with AdGuard's exceptions as `@domain`, and `core.js` renews it weekly. `AdBlocker.kt` keeps it as sorted 64-bit hashes, about 3 MB for 374,000 addresses. Don't move up to HaGeZi's Ultimate: it also blocks IP lookups and bot checks that players need.
- `scripts/android/Fullscreen.kt` wraps Tauri's `WebChromeClient` because wry's `onShowCustomView` immediately dismisses fullscreen video.
- `syncAdblock` sends the on/off setting and the hosts of the person's own servers, which are never blocked. Requests made by YouTube frames pass untouched, for the same reason as `INJECT_PLAYER`.

**Window lockdown (`src-tauri/src/lib.rs`)**
- `on_navigation` keeps the top frame on app pages, and `on_new_window` denies every pop-up.
- Links only open, in the system browser, if their host is in `EXTERNAL_HOSTS`. A new `target="_blank"` destination must be added there.
- `capabilities/default.json` grants IPC to local pages only. Any new Tauri JS API needs its permission added.

**Server list and preferences** live in `localStorage` (`sources`, `server`, `server-auto`, `quality`). `DEFAULT_SOURCES` is empty: the direct download and Android ship with no video servers and users add their own; on `store` the Store build adds the one demo server, through `defaultSources(build.store)`. The README, `TERMS.md` and the website all state this, so keep them in step with the code. A saved `sources` value replaces the defaults entirely. `renderServers` in `pages-me.js` is the Settings form: `buildServer` in `lib.js` joins the server link and structures into the saved `{ name, movie, tv, note, accent }` shape, and `MOVIE_STRUCTURES` and `TV_STRUCTURES` are host-free suggestions only.

## Docs

- `docs/PLAN.md` is the running record of API facts, decisions and sources. Before changing a Trakt, TMDB, Tauri or WebView2 integration, re-check the official docs, since Trakt changed a lot in 2026 and older sources are often wrong. Record what you find there with links. For Trakt, the source is the guides and contracts in github.com/trakt/trakt-api.
- Feature specs go in `specs/NNN-short-name/` at the repo root, numbered in sequence: that is where Spec Kit (`.specify/`, the `speckit-*` skills) creates them, and `.specify/memory/constitution.md` holds its project principles. `specs/002-trakt-design-parity/` holds the spec, contracts and task list for the Trakt redesign, and `contracts/api-usage.md` lists which endpoint each page uses.
- The plan preserves the original options and dated decisions. Trakt forbids apps that promote piracy and can revoke the client ID. TMDB prohibits API use that violates laws, regulations or anyone's rights, including intellectual property rights.
- Known limits are marked in code with `shortcut:` comments.

## CI and releases

- `.github/workflows/`: `ci.yml` (format, UI tests, Clippy, Rust tests), `audit.yml` (`cargo audit`), `release.yml` (`v*` tags) and `site.yml` (website dry-run deploy check). `.github/actions/setup` holds the shared Rust, cache, uBlock and key setup.
- `ci.yml` compiles with placeholder keys. `release.yml` and `android.yml` use the `TMDB`, `TRAKT` and `TRAKT_REDIRECT_URI` secrets when available.
- A release tag must match `version` in `src-tauri/tauri.conf.json`. `release.yml` publishes `Filmie-Setup-x64.exe` and `Filmie-Android-arm64.apk`, and the website and README link to those fixed names through `releases/latest/download/`.
