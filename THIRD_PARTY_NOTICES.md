# Third-party notices

Filmie's own code is under the [MIT License](LICENSE). These components keep their own licenses.

## uBlock Origin Lite

The Windows installer bundles an unmodified copy of uBlock Origin Lite for ad blocking. It runs as a separate browser extension and isn't part of Filmie's MIT-licensed code.

- License: [GNU General Public License v3.0](https://www.gnu.org/licenses/gpl-3.0.html)
- Version: 2026.1214.1444, the Edge build
- Source: <https://github.com/uBlockOrigin/uBOL-home>
- Release used: <https://github.com/uBlockOrigin/uBOL-home/releases/tag/2026.1214.1444>

`scripts/fetch-ubol.ps1` downloads this version and checks its SHA-256 hash.

## Roboto

The app bundles the Latin subset of the Roboto variable font for its interface text.

- License: [SIL Open Font License 1.1](https://openfontlicense.org)
- Copyright 2011 The Roboto Project Authors
- Version: 5.3.0 of `@fontsource-variable/roboto`, file `ui/fonts/roboto-latin-wght-normal.woff2`
- Source: <https://github.com/googlefonts/roboto-classic>

## Rust crates

The app is built with [Tauri](https://tauri.app) and other open-source crates, listed in `src-tauri/Cargo.lock`. Each is distributed under the license stated by its publisher, in most cases MIT or Apache-2.0.

## Data and services

- Movie and TV data: [TMDB](https://www.themoviedb.org). Filmie uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.
- Watch tracking: [Trakt](https://trakt.tv). Filmie uses Trakt but is not endorsed or certified by Trakt.

## League Gothic

The app and the website use the Latin subset of League Gothic for their headings.

- License: [SIL Open Font License 1.1](https://openfontlicense.org)
- Copyright 2020 The League Gothic Project Authors
- Version: 5.3.1 of `@fontsource-variable/league-gothic`, files `ui/fonts/league-gothic-latin-wdth-normal.woff2` and `site/public/fonts/league-gothic-latin-wdth-normal.woff2`
- Source: <https://github.com/theleagueof/league-gothic>
- Both fonts' copyright lines and the full license text ship inside the app, beside the font files, as `ui/fonts/OFL.txt`.

## HaGeZi DNS blocklists

The Android app downloads the pop-up ads and Pro++ lists while it runs. They are not included in the app.

- License: [GPL-3.0](https://github.com/hagezi/dns-blocklists/blob/main/LICENSE)
- Source: <https://github.com/hagezi/dns-blocklists>

## AdGuard DNS filter

The Android app downloads this list while it runs. It is not included in the app.

- License: [GPL-3.0](https://github.com/AdguardTeam/AdGuardSDNSFilter/blob/master/LICENSE)
- Source: <https://github.com/AdguardTeam/AdGuardSDNSFilter>
