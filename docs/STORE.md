# Submitting Filmie to the Microsoft Store

What the owner does in [Partner Center](https://partner.microsoft.com/dashboard) for each Store release, with every text ready to paste. How the package is built and tested is in [MSIX.md](MSIX.md). Re-read the [Store policies](https://learn.microsoft.com/en-us/windows/apps/publish/store-policies) before each submission: this was written against version 7.20 (effective 22 October 2026), which tightened age-rating upkeep and reporting for user-generated content.

Product: **Filmie App** (the reserved name; inside the app it is still Filmie), Store ID `9NTFN324HFS0`, package family name `abusayed.dev.FilmieApp_a7ccwk4vg4vf2`.

## Checklist

1. **Package.** Raise `packaging/msix/version.txt` above every version already submitted, rebase `store` on `main` as [MSIX.md](MSIX.md#the-store-branch) describes, push it, and wait for `store.yml` (or run `gh workflow run store.yml --ref store`) to pass. Download the `store-upload` artifact and compare the `.sha256`.
2. **Test it** on a real install, using the list in [MSIX.md](MSIX.md#must-test-on-a-real-install-before-submitting): above all uBOL loading, restarting and surviving an update, and the separate data folders.
3. **Privacy policy.** Check [PRIVACY.md](../PRIVACY.md) against the build you submit, then deploy the website (`npx wrangler deploy` in `site/`) so `/privacy` matches. See [Links](#links) for the URL. On the real install from step 2, confirm what the policy says about the Store app:
   - [x] Where the data folders go and whether uninstalling removes them: tested, see [Test results](#test-results). PRIVACY.md matches.
   - [ ] The `filmie-store` entries stay in Credential Manager after uninstalling. If Windows removes them, drop the sentence saying they stay.
4. **Start the submission** under the existing reservation, and confirm **Product identity** still matches the table in MSIX.md.
5. **Pricing and availability:** free; only markets where you have checked that the app's use of TMDB, Trakt and Nanocrowd is allowed; manual publishing (**Publish this submission manually**) for the first release.
6. **Properties:** category **Entertainment**; privacy policy and support URLs from [Links](#links); system requirements: internet connection, Microsoft Edge WebView2 Runtime, a video server of your own. Declare no in-app purchases and no ads shown by the app itself.
7. **Age ratings:** the IARC questionnaire, [suggested answers below](#age-rating-iarc).
8. **Packages:** upload `Filmie-Store-x64.msix` unsigned. Partner Center reads the identity, version and `x64` from it. Fix any validation error before going on.
9. **Submission options → restricted capabilities:** paste the [runFullTrust justification](#why-the-app-needs-runfulltrust).
10. **Store listing (English, United States):** the [listing text](#listing) and [screenshots](#screenshots).
11. **Submission options → Notes for certification:** the [reviewer notes](#notes-for-certification), with the optional Trakt test account filled in or that step removed.
12. Submit, read the certification report, publish when it passes, and install from the Store on a clean PC once.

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

> Filmie plays real titles only from a video server you add yourself and have the right to use: it includes no films, episodes or subscriptions, only a demo server with free sample films. Around that, it is a movie and TV browser for Windows. Search and discover titles, see cast, seasons and ratings from several sources, and keep a list of what you played recently.
>
> A built-in demo server plays a free sample film for every title, so you can try the player at once. Real titles need your own server: add a compatible HTTPS server in Settings using the title's TMDB ID and, for shows, the season and episode number.
>
> Connect an optional Trakt account to see your watchlist, private lists, progress and stats, and to mark titles watched. Filmie never marks anything watched on its own. Ratings come from TMDB and Trakt. Only private lists are available. In Settings under Playback, enable Allow higher-rated content to use your own servers or watch trailers.
>
> Filmie needs an internet connection and the Microsoft Edge WebView2 Runtime, which comes with Windows 11.
>
> This product uses the TMDB API but is not endorsed or certified by TMDB. Filmie uses Trakt but is not endorsed or certified by Trakt.

Keep the TMDB and Trakt line: the app shows TMDB data and uses Trakt.

**Product features** (up to 20, 200 characters each)

1. Browse trending, popular and upcoming movies and TV shows
2. Search movies and shows, plus people when higher-rated content is enabled
3. Title pages with cast, seasons, episodes and similar titles
4. Ratings from several sources side by side, plus Filmie's own combined score
5. Sort and filter any list by rating
6. Play from video servers you add yourself, with TMDB ID based links
7. Picks the server that plays best when you have more than one
8. Recently played list with your progress, kept on your PC
9. Optional Trakt account: watchlist, private lists, progress, history and stats
10. Mark titles watched by hand; nothing is tracked on its own
11. Up next for the shows you are watching
12. Calendar of upcoming episodes and releases
13. Built-in ad and pop-up blocking inside embedded players
14. Embedded trailers
15. Command palette with Ctrl+K
16. Dark interface built for keyboard and mouse

Check 7, 11 and 12 against the build before pasting.

**Search terms** (up to 7)

> movies, tv shows, watchlist, movie tracker, tv tracker, episode tracker, viewing history

No other product names here (policy 10.1.3): TMDB and Trakt are named in the description only.

**Copyright and trademark info**

> © 2026 MD. ABU SAYED. Third-party trademarks belong to their respective owners.

**Additional license terms:** `https://github.com/abusayed0206/filmie/blob/main/TERMS.md`

From the second release on, add release notes.

## Screenshots

In listing order, from `docs/store/screenshots/`. Each is a 1920×1080 PNG, the Store's recommended size, well under 50 MB ([requirements](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/screenshots-and-images)). The captions are the Store's optional per-screenshot text, 200 characters at most.

| File | Caption |
|---|---|
| `01-home.png` | Home: what to continue, what to start next, your streak and the week's calendar. |
| `02-title.png` | Every title on one page: ratings, seasons, episodes and cast. |
| `03-discover.png` | Discover what's trending, newly released and anticipated, in movies and shows. |
| `04-player.png` | A built-in demo server plays a free sample film. Big Buck Bunny © 2008 Blender Foundation / www.bigbuckbunny.org, CC BY 3.0 https://creativecommons.org/licenses/by/3.0/ |
| `05-filters.png` | Sort and filter any list by rating, genre, decade and more. |
| `06-settings.png` | Starts with one demo server. Add your own server and pick the rating shown on cards. |
| `07-profile.png` | Connect Trakt to see your stats, ratings and activity. |

Content rights:

- Every title, poster, still, cast member and the profile ("Sam Rivers", an initial avatar, no photo) is invented: mock data and generated artwork from `scripts/site-shots/mock.js`, not TMDB or any studio. No real people appear.
- The one real work is in `04-player.png`: Big Buck Bunny © 2008 Blender Foundation / www.bigbuckbunny.org, CC BY 3.0 https://creativecommons.org/licenses/by/3.0/, playing in the player from the live demo server (`https://filmie.sayed.app/server/movie/10378`), with its credit visible under the video. The film's file is hosted by the Internet Archive; name the Internet Archive only as the host, never with its logo.
- They show the Store build as it ships: the demo server as the only server, Deep recommendations off and TMDB ratings on cards.

To retake them after a visible UI change, run `node scripts/site-shots/shoot.js . <outdir> --store home title discover player filters settings profile` (see `scripts/site-shots/README.md`), look at each one, and copy them here under the names above. The player shot needs the live demo server.

Optional: a 300×300 app tile icon for the listing.

## Age rating (IARC)

Draft for the publisher. [Partner Center guidance](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/age-ratings) explains that category determines the follow-up questions. Use the live information icons and include the listing, samples, online features and optional content. IARC assigns ratings by market. Review those results before release and update answers when content or features change under [Store policies 11.7 and 11.11](https://learn.microsoft.com/en-us/windows/apps/publish/store-policies).

| If asked about | Draft response for the integrated Store build |
|---|---|
| Category | App, entertainment. Select the closest video or streaming option. Filmie browses movies and shows, tracks viewing and plays video. |
| Online or externally supplied content | Yes. Trakt and TMDB supply text and images. The demo streams Big Buck Bunny and Sintel. Optional features include third-party metadata, YouTube trailers and user-configured web players. |
| Violence and frightening material | Yes, including cartoon violence in Big Buck Bunny. Other works may contain realistic violence and disturbing themes. Review both samples and listing images for intensity and frequency. |
| Language, sexual themes, substances and gambling | Online works can depict these. No gambling functionality, betting or intended sexually explicit material. Check how each question distinguishes developer-selected content from the online catalog. Verify both samples for dialogue and depictions before answering individual descriptors. |
| Web access | Disclose user-entered server addresses and embedded third-party pages as potentially unrestricted web content. No general browsing address bar. Filmie cannot rate everything a remote page serves. |
| Users interact or share content | No in-app public publishing, public list discovery or chat assumed. Verify final Store restrictions on lists and notes. Disclose private Trakt sync and possible interaction through external pages where covered. |
| Location, purchases, ads and data | No location sharing feature, in-app purchases, paid random items or Filmie ad inventory. External players may show ads. Disclose account sync, viewing data and identifiers sent to enabled providers if asked about third-party data. |

**Check the filter on a clean Store profile.** Settings > Playback > Allow higher-rated content starts off, including after Trakt sign-in. Cards use available US certificates (G, PG, TV-Y, TV-Y7, TV-Y7-FV, TV-G and TV-PG). Missing certificates can leave rows empty. Title and play routes check TMDB adult flags and US releases or TV ratings. Details also check Trakt. Try a family title with a US rating, an R title, a TV-MA show and an unrated title through Search, the command palette and direct links. Only original demo URLs may play by default, even with Auto or an edited demo entry.

Opt in and recheck higher-rated and unrated titles, People, Recently played, Vibes with Deep recommendations enabled, trailers and a lawful custom server. Opt out with a trailer open. Check that the trailer closes, the app reloads and cached results and Back navigation respect the default again. The device preference provides no age verification or PIN.

**Review limits.** Opt-in never authorizes pornography or sexually explicit content under 11.7. Adult flags and certificates can be incorrect, incomplete or stale. Artwork is screened using the parent record without individual image classification. External pages, ads and streams remain outside Filmie's editorial control. Review these risks and the demo against assigned market ratings before submission. Tighten defaults if needed. This section supersedes the older open-risk note about a missing filter.

## Notes for certification

Paste into **Submission options → Notes for certification**. Only the Trakt test account is left to fill in, and it is optional.

```text
Filmie is a Tauri Win32 desktop app (Rust + Microsoft Edge WebView2). runFullTrust is explained under
restricted capabilities. It runs as the signed-in user and updates only through the Store.

No account is needed: browsing and playback work without signing in. Trakt sign-in is optional.

A demo server is built into this Store build, so playback works with nothing to set up. It plays
openly licensed sample films for every title, streamed from the Internet Archive: Big Buck Bunny
(2008, Blender Foundation, CC BY 3.0) for every movie and Sintel
(2010, Blender Foundation, CC BY 3.0) for every episode. The page says so
under the video. Real titles need the user's own server.

Play a movie
1. Search (Ctrl+K or the search box), choose Movies, and type "Big Buck Bunny".
   Open Big Buck Bunny (2008).
2. Press Play. The sample film loads in the player; press its play button if it does not
   start by itself.
3. Seek forward and back with the video's own controls, then press Back.
4. On Home, the "Recently played" row now shows Big Buck Bunny with your progress.
   Any title plays the sample, but Recently played only records a video at least half as
   long as the title, so use Big Buck Bunny for this check.

Play a TV episode
5. Search Shows for any show, open it, open a season and play an episode: the sample
   episode plays.

Add your own server
6. Settings (bottom of the left rail) > Video servers > Add server. Enter the server's
   link and its movie and TV structures, using {tmdb_id}, {season} and {episode}, and
   press Add server. Pick it from the player's server menu.

Optional: Trakt
7. Settings > Sign in with Trakt, open the link shown and enter the code, using this
   test account: [Trakt test user] / [password]. Signed in, the player offers
   "Finished? Add to history" near the end of a video (seek past 90% of Big Buck Bunny
   to see it); it needs Trakt sign-in.
   Nothing is sent to Trakt unless you press it.

Embedded players run in cross-origin iframes with no access to the app's commands.
The app bundles uBlock Origin Lite (GPLv3, pinned at build time) to block ads and pop-ups
inside embedded players, and a script that removes ad elements and reports the playback
position to the app for Recently played. Neither is downloaded or changed after installation.
Pop-up windows are always denied; links open in the default browser only for an allowed list of sites.

Privacy policy: https://filmie.sayed.app/privacy
Support: https://github.com/abusayed0206/filmie/issues
```

The demo server is a Cloudflare Worker on the website, `site/src/worker.js`, answering only these routes:

- `https://filmie.sayed.app/server/movie/{id}`: Big Buck Bunny, for any numeric id.
- `https://filmie.sayed.app/server/tv/{id}/{season}/{episode}`: Sintel, for any numeric ids.
- Anything else under `/server/`: 404. The old `/review/*` pages redirect there with a 301.

Its media, each checked for 200/206 byte ranges:

- `https://archive.org/download/BigBuckBunny_124/Content/big_buck_bunny_720p_surround.mp4` (H.264 and AAC, 62 MB, 10 minutes), with `https://upload.wikimedia.org/wikipedia/commons/transcoded/c/c0/Big_Buck_Bunny_4K.webm/Big_Buck_Bunny_4K.webm.480p.vp9.webm` (Wikimedia Commons, VP9 and Opus) as the fallback source
- `https://archive.org/download/Sintel/sintel-2048-stereo_512kb.mp4` (Internet Archive transcode, H.264 and AAC, 564 x 240, 77 MB, 14 minutes 48 seconds)

archive.org redirects to a storage host under `*.archive.org`. The Worker sends its own CSP on `/server/*` (media only from archive.org and Wikimedia, framing only by `tauri.localhost`, the app's origin) and a day's cache; the rest of the site keeps `frame-ancestors 'none'`. The full-length files matter: Filmie records progress only for a video at least half the title's runtime. Use an episode under 29 minutes to check progress with Sintel.

[Blender Foundation licenses Sintel](https://durian.blender.org/sharing/) and [Big Buck Bunny](https://peach.blender.org/about/) under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), which permits commercial reuse with attribution. Keep the full closing credits and the visible credit and license links. On 2026-12-15 all three sources returned HTTP 206. The [Sintel file](https://archive.org/details/Sintel) also returned bytes 1000000-1000010 of 77410288. The full download matched the Archive checksum, ffprobe confirmed the codecs and duration, and the closing credits were visible.

Before each submission, open `/server/movie/10378` and `/server/tv/33050/1/1` in a browser and in the app. The site must stay deployed, from `store`, for the whole review and any resubmission.

## Test results

On a test-signed copy of the package from Store run [49566682807](https://github.com/abusayed0206/filmie/actions/runs/49566682807):

- **Windows App Certification Kit: overall PASS.** The only test that did not pass was "Blocked executables", which is informational for desktop apps. It flagged `CreateProcessW` and `ShellExecute` in `filmie.exe`, which the opener plugin uses to open links in the default browser, and text such as "cmd" and "reg" matched inside uBOL's filter JSON and font files. Both are false positives: Filmie starts no other programs.
- **Data folders.** On a clean PC, the Store build's `Store` folders go to the package's private `LocalCache` and uninstalling removes them. On a PC that already has the NSIS install, `%APPDATA%\app.filmie.desktop` exists, so Windows lets the Store build write `%APPDATA%\app.filmie.desktop\Store` in real AppData, and uninstalling leaves it behind. The NSIS data beside it is never touched. PRIVACY.md and the website's privacy page say this.

## Known Store risks (owner decisions pending)

These are recorded, not changed in the app. The owner decides.

- **Name.** Owner's position: the app is listed as "Filmie App" by publisher abusayed.dev, and the owner believes it does not infringe. For the record, the IP review found similar marks: FILMZIE (US 6166524, WIPO 1529063), FILMII (US 6436560) and a service named Filmie at filmie.id.
- **Nanocrowd data.** Ratings, vibes and similar titles come from Nanocrowd's undocumented API with no licence. Nanocrowd offers licensing.
- **Rating providers.** Store ratings are limited to TMDB and Trakt. See [Store rights](STORE-RIGHTS.md) before restoring additional providers.
- **Poster art in screenshots.** Resolved: the listing screenshots use invented titles and generated art, plus Big Buck Bunny (CC BY) in the player.
- **YouTube trailers** use a separate extension-free WebView2 profile. Verify playback on an installed package with ad blocking enabled in the main window.

## Open risks for review

- **10.2.2 and third-party content.** uBOL and the ad-removing player script stay by the owner's decision. If certification objects, the fallback is a Store build without them and, if asked, without the Auto server race (which opens the title on every added server in hidden frames).
- **11.2 and 11.8.** Nanocrowd's API is undocumented and unapproved. TMDB and Trakt forbid use in apps that promote piracy (see `docs/PLAN.md`), so no listing text, screenshot or review note may suggest free access to commercial films.
- **11.11.3.** Check the default US certificate filter against each market’s assigned rating. It cannot classify external streams or individual images.
- **Attribution.** Settings → About shows TMDB's approved logo (`ui/tmdb.svg`, unmodified, smaller than Filmie's own name) and notice, as the [TMDB FAQ](https://developer.themoviedb.org/docs/faq) asks, and the Trakt notice the [Trakt API use policy](https://github.com/trakt/trakt-api/blob/master/projects/developer/src/lib/guides/api-use-policy.md) requires. The Trakt logo is optional there and not used.
