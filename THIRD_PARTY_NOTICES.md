# Third-party notices

Filmie's own code is under the [MIT License](LICENSE). These components keep their own licenses.

## uBlock Origin Lite

The Windows installer and the Microsoft Store app bundle an unmodified copy of uBlock Origin Lite for ad blocking. It runs as a separate browser extension and isn't part of Filmie's MIT-licensed code.

- License: [GNU General Public License v3.0](https://www.gnu.org/licenses/gpl-3.0.html). The full text ships with it, in `extensions/ubol/LICENSE.txt` beside `filmie.exe`.
- Version: 2026.1214.1444, the Edge build
- Source: <https://github.com/uBlockOrigin/uBOL-home>
- Release used: <https://github.com/uBlockOrigin/uBOL-home/releases/tag/2026.1214.1444>
- Corresponding source: the tag of that exact release, <https://github.com/uBlockOrigin/uBOL-home/tree/2026.1214.1444>, and the code it is built from, <https://github.com/gorhill/uBlock> (`platform/mv3`). Filmie ships the release files unchanged.
- Written offer: for three years after we last distribute this version, anyone can ask for its complete corresponding source through [GitHub Issues](https://github.com/abusayed0206/filmie/issues), and we will provide it at no more than the cost of providing it.

`scripts/fetch-ubol.ps1` downloads this version and checks its SHA-256 hash.

## Roboto

The app bundles the Latin subset of the Roboto variable font for its interface text.

- License: [SIL Open Font License 1.1](https://openfontlicense.org), full text [below](#sil-open-font-license-11)
- Copyright 2011 The Roboto Project Authors (https://github.com/googlefonts/roboto-classic)
- Version: 5.3.0 of `@fontsource-variable/roboto`, file `ui/fonts/roboto-latin-wght-normal.woff2`
- Source: <https://github.com/googlefonts/roboto-classic>

## Rust crates

The app is built with [Tauri](https://tauri.app) and other open-source crates, listed in `src-tauri/Cargo.lock`. Each is distributed under the license stated by its publisher, in most cases MIT or Apache-2.0. The Microsoft Store app includes `THIRD_PARTY_RUST.md` beside `filmie.exe`, with every crate and the full text of its license.

## Data and services

- Movie and TV data: [TMDB](https://www.themoviedb.org). This product uses the TMDB API but is not endorsed or certified by TMDB.
- Watch tracking: [Trakt](https://trakt.tv). Filmie uses Trakt but is not endorsed or certified by Trakt.

## League Gothic

The app and the website use the Latin subset of League Gothic for their headings.

- License: [SIL Open Font License 1.1](https://openfontlicense.org), full text [below](#sil-open-font-license-11)
- Copyright 2020 The League Gothic Project Authors
- Version: 5.3.1 of `@fontsource-variable/league-gothic`, files `ui/fonts/league-gothic-latin-wdth-normal.woff2` and `site/public/fonts/league-gothic-latin-wdth-normal.woff2`
- Source: <https://github.com/theleagueof/league-gothic>

## BCC Purno

The Bangla pages of the website load BCC Purno and BCC Purno Black from [Kriti's CDN](https://kriti.app/fonts/0374bbd5). The font files are not in this repository or in the app.

- Publisher: Bangladesh Computer Council (BCC), ICT Division, Government of Bangladesh
- License: the publisher's own terms, at <https://purno.app/en/font>. It is free for personal and commercial use, including web embedding. Modifying or redistributing it is not allowed.

## HaGeZi DNS blocklists

The Android app downloads the pop-up ads and Pro++ lists while it runs. They are not included in the app.

- License: [GPL-3.0](https://github.com/hagezi/dns-blocklists/blob/main/LICENSE)
- Source: <https://github.com/hagezi/dns-blocklists>

## AdGuard DNS filter

The Android app downloads this list while it runs. It is not included in the app.

- License: [GPL-3.0](https://github.com/AdguardTeam/AdGuardSDNSFilter/blob/master/LICENSE)
- Source: <https://github.com/AdguardTeam/AdGuardSDNSFilter>

## SIL Open Font License 1.1

The license of Roboto and League Gothic, as published with Roboto.

```text
-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded, 
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
```
