# Submitting Filmie to the Microsoft Store

Publisher draft for [Partner Center](https://partner.microsoft.com/dashboard). Review the [release blockers](#release-blockers), [MSIX submission fields](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/create-app-submission?pivots=store-installer-msix) and [Store policies](https://learn.microsoft.com/en-us/windows/apps/publish/store-policies) before submission.

Product: **Filmie App** (the reserved name; inside the app it is still Filmie), Store ID `9NTFN324HFS0`, package family name `abusayed.dev.FilmieApp_a7ccwk4vg4vf2`.

## Checklist

1. **Package.** Raise `packaging/msix/version.txt` above prior uploads. Follow [MSIX.md](MSIX.md#the-store-branch) for CI, Store packaging and digest verification on the same commit.
2. **Test** a separately signed copy using the [installed package checklist](MSIX.md#must-test-on-a-real-install-before-submitting).
3. **Privacy.** Compare [PRIVACY.md](../PRIVACY.md) and the deployed policy with actual network traffic, local storage and uninstall behavior, including credentials. Verify the Store site and demo remain available throughout review.
4. **Start the submission** under the existing reservation, and confirm **Product identity** still matches the table in MSIX.md.
5. **Pricing and availability:** free, only markets where you have checked that the app's use of TMDB, Trakt and any other enabled services is allowed and the assigned rating and local rules permit distribution.
6. **Properties:** category **Entertainment**; privacy policy and support URLs from [Links](#links); system requirements: internet connection, Microsoft Edge WebView2 Runtime, a compatible server only for playback beyond the samples. Declare no in-app purchases and no ads shown by the app itself.
7. **Age ratings:** the IARC questionnaire, [suggested answers below](#age-rating-iarc).
8. **Packages:** upload the original unsigned `Filmie-Store-x64.msix` from `store-upload`. Exclude the ZIP, hash, test copy and certificates. [Microsoft signs MSIX during publishing](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/app-package-requirements). Partner Center reads the identity, version and `x64` from it. Fix any validation error before going on.
9. **Submission options → restricted capabilities:** paste the [runFullTrust justification](#why-the-app-needs-runfulltrust).
10. **Store listing (English, United States):** the [listing text](#listing) and [screenshots](#screenshots).
11. Under [Submission options](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/manage-submission-options), select **Don't publish this submission until I select Publish now** for a manual hold. Otherwise publishing can start automatically. Add dated [reviewer notes](#notes-for-certification) and private test access.
12. Once cleared, choose **Submit for certification** on the overview. Review the report and correct failures in a new submission. After certification and release authorization, choose **Publish now** on the status page and verify a clean Store install.

## Links

| Field | URL |
|---|---|
| Privacy policy | `https://filmie.sayed.app/privacy` (the website's copy of PRIVACY.md, `site/public/privacy.html`). Deploy the site first, then open it in a private window. Deploy it from the `store` branch, which has the Store wording. If the site is down, use `https://github.com/abusayed0206/filmie/blob/store/PRIVACY.md`. |
| Support | `https://github.com/abusayed0206/filmie/issues` |
| Website | `https://filmie.sayed.app` |
| Demo server (built into the Store build) | `https://filmie.sayed.app/server` |

## Why the app needs runFullTrust

> Filmie is a Win32 desktop app built with Tauri: a native Rust executable that hosts Microsoft Edge WebView2. It runs as the signed-in user, without elevation, through Windows.FullTrustApplication. It needs full trust to run that executable and host WebView2 with a browser extension (uBlock Origin Lite) for its embedded video players, keep a local SQLite database of the user's history in its app data folder, keep optional Trakt sign-in tokens in Windows Credential Manager, and open approved HTTPS links in the default browser. It installs no services or drivers and does not update itself; updates come only through the Microsoft Store.

## Listing

Check each sentence against the build before using it.

**Product name:** Filmie App

**Short description**

> Browse movies and TV, track them with Trakt, and play from your own video server.

**Description**

> Browse movies and TV shows, compare TMDB and Trakt ratings where available, and explore seasons and episodes. The default view filters titles by US certificates. Some titles may be missing.
>
> Try the player without an account. The demo streams Big Buck Bunny for movies and Sintel for episodes. To play the selected work, supply a compatible server you have the right to use. In Settings under Playback, Allow higher-rated content enables custom playback, trailers, cast, people search and the Recently played row. It also allows some higher-rated and unrated titles.
>
> Connect Trakt for your watchlist, your own private lists and viewing stats. Mark titles watched manually. Filmie needs internet access and the Microsoft Edge WebView2 Runtime.
>
> This product uses the TMDB API but is not endorsed or certified by TMDB. Filmie uses Trakt but is not endorsed or certified by Trakt.

**Product features**

1. Search movies and TV shows and explore episode details
2. Choose TMDB or Trakt ratings for cards
3. Try two sample films without signing in
4. Connect Trakt to manage your watchlist and private lists
5. Open the command palette with Ctrl+K

**Search terms** (up to 7)

> movies, tv shows, watchlist, movie tracker, tv tracker, episode tracker, viewing history

Keep third-party product names out of search terms.

**Copyright and trademark info**

> © 2026 MD. ABU SAYED. Third-party trademarks belong to their respective owners.

Review [TERMS.md](../TERMS.md) for Store applicability before entering any additional license terms.

From the second release on, add release notes.

## Screenshots

The seven images were retaken on 2026-12-16 from the Store build's defaults: invented titles rated PG or TV-PG, higher-rated content off, Deep recommendations hidden. Retake them after any visible UI change. Microsoft's [image requirements](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/screenshots-and-images) require at least one screenshot and allow up to ten desktop shots. Target 1920×1080 PNGs. Proposed files from `docs/store/screenshots/`.

| File | Caption |
|---|---|
| `01-home.png` | Home: what to continue, what to start next, your streak and the week's calendar. |
| `02-title.png` | Browse ratings, seasons and episodes. |
| `03-discover.png` | Discover what's trending, newly released and anticipated, in movies and shows. |
| `04-player.png` | A built-in demo server plays a free sample film. Big Buck Bunny © 2008 Blender Foundation / www.bigbuckbunny.org, CC BY 3.0 https://creativecommons.org/licenses/by/3.0/ |
| `05-filters.png` | Explore available sorting and filtering options. |
| `06-settings.png` | Starts with one demo server. Add your own server and pick the rating shown on cards. |
| `07-profile.png` | Connect Trakt to see your stats, ratings and activity. |

Check rights for all artwork, mock identities and sample frames. Preserve visible attribution and credits. Retake them with `node scripts/site-shots/shoot.js <repo> <outdir> --store home title discover player filters settings profile`; in Store mode [mock data](../scripts/site-shots/mock.js) gives every title a PG or TV-PG US rating and `adult: false`. Reject empty rows, error screens and any mock-only features. Use approved material and remove personal data.

## Age rating (IARC)

Draft for the publisher. [Partner Center guidance](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/age-ratings) explains that category determines the follow-up questions. Use the live information icons and include the listing, samples, online features and optional content. IARC assigns ratings by market. Review those results before release and update answers when content or features change under [Store policies 11.7 and 11.11](https://learn.microsoft.com/en-us/windows/apps/publish/store-policies).

| If asked about | Draft response for the integrated Store build |
|---|---|
| Category | App, entertainment. Select the closest video or streaming option. Filmie browses movies and shows, tracks viewing and plays video. |
| Online or externally supplied content | Yes. Trakt and TMDB supply text and images. The demo streams Big Buck Bunny and Sintel. Optional features include third-party metadata, YouTube trailers and user-configured web players. |
| Violence and frightening material | Yes, including cartoon violence in Big Buck Bunny. Other works may contain realistic violence and disturbing themes. Review both samples and listing images for intensity and frequency. |
| Language, sexual themes, substances and gambling | Online works can depict these. No gambling functionality, betting or intended sexually explicit material. Check how each question distinguishes developer-selected content from the online catalog. Verify both samples for dialogue and depictions before answering individual descriptors. |
| Web access | Disclose user-entered server addresses and embedded third-party pages as potentially unrestricted web content. No general browsing address bar. Filmie cannot rate everything a remote page serves. |
| Users interact or share content | Store hides public list discovery and sharing controls. Verify collaborators and any notes visible outside the account. Disclose private Trakt sync and possible interaction through external pages where covered. |
| Location, purchases, ads and data | No location sharing feature, in-app purchases, paid random items or Filmie ad inventory. External players may show ads. Disclose account sync, viewing data and identifiers sent to enabled providers if asked about third-party data. |

**Rating record.** Use Save and generate. Record questionnaire date, answers, assigned ratings and descriptors by territory, exclusions and any required local certificates. Keep the IARC certificate email and identifier when issued after publication. No assigned ratings or certificate ID are established here. Reassess on changes and update Partner Center promptly.

**Default checks.** Settings → Playback → Allow higher-rated content starts off. Signing into Trakt does not verify age or enable it. [Card screening](../ui/lib.js) rejects adult markers and accepts G, PG, TV-Y, TV-Y7, TV-Y7-FV, TV-G and TV-PG. Missing data can empty rows or stop pagination. Details and playback require TMDB adult explicitly false and check every nonempty US release or TV certificate. Details include available Trakt data. [Playback](../ui/app.js) checks TMDB alone, at movie or series level. A direct route can therefore differ from a card or detail page. Only the original demo templates qualify by default.

**Opt-in checks.** Opt-in additionally accepts missing certificates, NR, UNRATED, PG-13, R, TV-14 and TV-MA. Unknown codes and explicit adult flags remain blocked by these helpers. Exercise search, Ctrl+K, direct links, cached results, Back, edited demo URLs and Auto before and after toggling. Check trailer closure on opt-out. There is no PIN, market mapping or independent screening of episodes, individual artwork, ads or remote streams. A title certificate says nothing about either sample. Review both samples against every target market. Opt-in cannot waive policy 11.7.

**Account checks.** With a controlled account, verify sign-in, sync, manual watch changes, sign-out and switching accounts. Check history, stats, artwork and cached pages separately for unscreened data. [Store list checks](../src-tauri/src/trakt.rs) use a fresh online own-list response, private visibility and numeric IDs. Creation requires private and edits omit visibility. Public, liked, shared and collaborative discovery are unavailable. Watchlist sync is separate. Verify pagination, collaborators on private lists, stale links, offline failures and visibility changes on Trakt. The check and write are separate requests, so visibility can change between them.

## Notes for certification

Date these notes and add verified, disposable Trakt test credentials privately in Partner Center for account features. Keep secrets out of the repo. Confirm the default movie and episode paths work on the candidate and add tested title names before submission.

```text
Filmie is an x64 Tauri desktop app using WebView2. Internet is required.
No account or custom server is needed for the demo.

1. In Search, choose Movies, open an available G or PG title and press Play.
   Start the video if needed, seek, then go Back. The demo plays Big Buck Bunny.
2. Choose Shows, open an available TV-G or TV-PG series, select a season and
   play an episode. The demo plays Sintel. Credits appear below each sample.
3. Default US certificate checks can hide titles. Settings > Playback > Allow
   higher-rated content enables additional titles, trailers, Recently played
   and playback from authorized servers added in Settings > Video servers.
   Auto can load multiple servers. Main player frames use ad blocking and
   progress reporting. Trailers open on YouTube in the default browser.
4. Optional account checks: Settings > Sign in with Trakt. Follow the device
   link and enter the code. Check Watchlist and My Private Lists. Mark watched
   is manual. Sign-in does not change the content preference.
5. Optional recommendations: Settings > Ratings > Deep recommendations > On.
   The first time, the app registers itself with Filmie's server in a few
   seconds. Title pages then show mood words and similar titles; Vibes also
   needs Allow higher-rated content.

Privacy https://filmie.sayed.app/privacy
Support https://github.com/abusayed0206/filmie/issues
```

The demo server is a Cloudflare Worker on the website, `site/src/worker.js`, answering only these routes:

- `https://filmie.sayed.app/server/movie/{id}`: Big Buck Bunny, for any numeric id.
- `https://filmie.sayed.app/server/tv/{id}/{season}/{episode}`: Sintel, for any numeric ids.
- Anything else under `/server/`: 404. The old `/review/*` pages redirect there with a 301.

Its media, each checked for 200/206 byte ranges:

- `https://archive.org/download/BigBuckBunny_124/Content/big_buck_bunny_720p_surround.mp4` (H.264 and AAC, 62 MB, 10 minutes), with `https://upload.wikimedia.org/wikipedia/commons/transcoded/c/c0/Big_Buck_Bunny_4K.webm/Big_Buck_Bunny_4K.webm.480p.vp9.webm` (Wikimedia Commons, VP9 and Opus) as the fallback source
- `https://archive.org/download/Sintel/sintel-2048-stereo_512kb.mp4` (Internet Archive transcode, H.264 and AAC, 564 x 240, 77 MB, 14 minutes 48 seconds), with `https://upload.wikimedia.org/wikipedia/commons/transcoded/f/f1/Sintel_movie_4K.webm/Sintel_movie_4K.webm.480p.vp9.webm` (Wikimedia Commons, VP9, CC BY 3.0) as the fallback source

The `<source>` list only helps when a file fails before it loads. `site/public/demo-server.js` also switches to the other source, at the same time, when a film fails mid-play, up to four times.

archive.org redirects to a storage host under `*.archive.org`. The Worker sends its own CSP on `/server/*` (media only from archive.org and Wikimedia, framing only by `tauri.localhost`, the app's origin) and a day's cache; the rest of the site keeps `frame-ancestors 'none'`. The full-length files matter: Filmie records progress only for a video at least half the title's runtime. Use an episode under 29 minutes to check progress with Sintel.

[Blender Foundation licenses Sintel](https://durian.blender.org/sharing/) and [Big Buck Bunny](https://peach.blender.org/about/) under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), which permits commercial reuse with attribution. Keep the full closing credits and the visible credit and license links. On 2026-12-15 all three sources returned HTTP 206. The [Sintel file](https://archive.org/details/Sintel) also returned bytes 1000000-1000010 of 77410288. The full download matched the Archive checksum, ffprobe confirmed the codecs and duration, and the closing credits were visible.

Before each submission, open `/server/movie/10378` and `/server/tv/33050/1/1` in a browser and in the app. The site must stay deployed, from `store`, for the whole review and any resubmission.

## Test results

Historical evidence only. Repeat on the exact upload candidate.

**1.0.0.0 with Deep recommendations, the submission candidate,** from Store run [49695676759](https://github.com/abusayed0206/filmie/actions/runs/49695676759) (`5881b25`), SHA-256 `9DDC88C7E4DAADD3A50D44D3D8AC274CC61ED8AE420C99FEB2459A2A39DF3E1B`, on Windows 11 on 2026-12-16:

- **WACK: overall WARNING, no required failures**, as before.
- **Deep recommendations** in the public package: turned on, the install enrolled itself with the proxy, and title pages showed Nanocrowd's mood words and similar titles; Vibes listed 40 films. Answers are cached 6 hours on the proxy for everyone and 30 days on the PC.
- **Memory:** a trailer now opens in the default browser and the app stays at 7 processes, about 300–350 MB private, where the old trailer window took it to 15 processes and 677 MB. Demo playback: 10 processes, about 470–520 MB.
- **Links:** TMDB and Trakt links open in the default browser. The demo credit links use the same path from the website's `demo-server.js`, which pages cache for a day.
- **Signed in with the family filter on,** Home's rows explain that the filter hid the titles, with a link to Settings.

Earlier candidate: **1.0.0.0, the submission candidate,** from Store run [49685961913](https://github.com/abusayed0206/filmie/actions/runs/49685961913) (`a3fe65b`), SHA-256 `7F93774D051FD9F32A94BCCAE7812E7C8066A0D1F92DF5B2B3C6AED410710090`, test-signed and installed fresh (no earlier Store data) on Windows 11 on 2026-12-16:

- **WACK: overall WARNING, no required failures**, the same as 1.0.3.0 below.
- **Tested by hand, signed out:** Home, Discover and Search with the media switch; title pages for a G movie and a TV-Y show with Details, seasons and episodes; demo playback of both films, Next and Back; the Sort and filter drawer (a TMDB 70%+ filter hid 4 of 13 search results); with higher-rated content on: cast, person pages, People search, a YouTube trailer in its own window, Recently played, Trending and Popular; adding a server (Auto then skipped the demo) and removing it. No Deep recommendations or Vibes anywhere.
- **Not tested by hand:** Trakt sign-in and its pages, the Ctrl+K palette, the player's Episodes and server menus and the card rating choice, which Orca's simulated input could not operate.

**1.0.3.0** from Store run [49677556099](https://github.com/abusayed0206/filmie/actions/runs/49677556099) (`ad18b71`), test-signed and installed over 1.0.2.0 on Windows 11 on 2026-12-16:

- **WACK: overall WARNING, no required failures.** 22 passed. "Blocked executables" failed, which is optional and informational for desktop apps. DPIAwarenessValidation warned, with WACK reporting it "failed to process the binary" `filmie.exe`, so it never read the per-monitor DPI manifest that `fc10549` added. Same result as 1.0.2.0.
- **Installed app:** Settings has no Deep recommendations switch, the demo server is the default, higher-rated content is off and TMDB is the card rating. Sintel played on the first try. Big Buck Bunny showed "Unable to play media" once, then played on the next try, while all three media URLs answered 206.

Earlier package: On a test-signed copy of the package from Store run [49566682807](https://github.com/abusayed0206/filmie/actions/runs/49566682807):

- **Windows App Certification Kit: overall PASS.** The only test that did not pass was "Blocked executables", which is informational for desktop apps. It flagged `CreateProcessW` and `ShellExecute` in `filmie.exe`, which the opener plugin uses to open links in the default browser, and text such as "cmd" and "reg" matched inside uBOL's filter JSON and font files. Review the current report before classifying findings.
- **Data folders.** On a clean PC, the Store build's `Store` folders go to the package's private `LocalCache` and uninstalling removes them. On a PC that already has the NSIS install, `%APPDATA%\app.filmie.desktop` exists, so Windows lets the Store build write `%APPDATA%\app.filmie.desktop\Store` in real AppData, and uninstalling leaves it behind. The NSIS data beside it is never touched. PRIVACY.md and the website's privacy page say this.

## Release blockers

- Deep recommendations is in the public package, off by default. Turning it on enrolls the install with the [proxy](NANOCROWD-PROXY.md) automatically. Permission to cache and redistribute Nanocrowd data is still unconfirmed: that risk is the owner's, taken on 2026-12-16.
- Complete the [rights review](STORE-RIGHTS.md) for branding, service registrations, attribution, images, demo distribution and third-party player modification. Review uBOL, injected scripts and concurrent Auto requests under Store policies 10.2.2, 11.2 and 11.8. No clearance is implied.
- Complete market rating and account checks above, verify privacy and demo availability, and record installed candidate, update and WACK results. Resolve any default content exceeding assigned ratings before release.
