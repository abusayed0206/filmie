# Privacy

Last updated: 22 December 2026

Filmie has no accounts, analytics or telemetry of its own. The direct download and the Android app send the developer no data. The developer runs the Store demo server and an opt-in recommendations proxy, described below.

This policy covers the app from the Microsoft Store, the Windows installer from GitHub and the Android app.

## Stored on your device

On Android, Filmie stores Trakt tokens and the MDBList key in `secrets.json` in its private app data folder. Signing out removes the Trakt tokens. **Remove key** deletes the MDBList key. Uninstalling Filmie removes both.

The Android app downloads its ad block lists from jsDelivr and GitHub about once a week while ad blocking is on. The requests contain nothing about you or what you watch. The lists are checked on your phone.

On Windows, Filmie stores the following data locally.

| Data | Where | Removed by |
|---|---|---|
| Trakt sign-in tokens | Windows Credential Manager | Signing out |
| Your MDBList API key, if you add one | Windows Credential Manager | **Remove key** in Settings > Ratings |
| Copy of your Trakt library and your avatar | The app's data folder | Signing out |
| Your video servers and preferences | The app's local storage | Uninstalling with app data removed |
| Recently played list and progress | A local database (`filmie.sqlite3`) | **Settings > Saved on this PC**, or uninstalling with app data removed |
| Saved TMDB and Trakt responses | The same local database | Signing out removes your Trakt data. **Clear cache** removes everything |
| Copy of your Trakt watch history and ratings, used to work out your stats and streak on your PC | The same local database | Signing out, or uninstalling with app data removed |
| Whether ad blocking is off | A file in the app's data folder | Turning ad blocking back on |

The Microsoft Store app keeps all of this apart from the GitHub installer's: its own data folders and its own Credential Manager entries (named `filmie-store`), so the two never read each other's data. On a PC without the GitHub installer, Windows keeps the Store app's folders in its private app storage and removes them when you uninstall it. If the GitHub installer's Filmie is already on the PC, Windows puts the Store app's `Store` folder inside the installer's existing data folder (`%APPDATA%\app.filmie.desktop\Store`) and its browser data, including the Trailer subfolder, in `%LOCALAPPDATA%\app.filmie.desktop\Store`, and leaves both there after you uninstall the Store app: delete those folders yourself to remove them. Windows keeps Credential Manager entries after uninstalling, so sign out of Trakt and remove the MDBList key first if you want them gone.

## Sent to other services

- **TMDB** receives requests for movie and TV information.
- **Trakt** receives your requests and any watchlist, list or history changes you make, once you sign in. Filmie also loads your Trakt avatar.
- **Nanocrowd** is used only while **Deep recommendations** (Settings > Ratings) is on. It starts off in the Microsoft Store app and on in the direct download and the Android app. While it is on, Filmie downloads Nanocrowd's catalog and genre lists and matches titles to them on your device by title, year and IMDb ID, so those are never sent. Nanocrowd receives requests for a guest token (not an account), the catalog, the genre lists, and the details of the titles you look at by Nanocrowd's own title number, which tells it which titles those are. Cached responses can stay fresh for up to 30 days. Filmie can keep expired copies for offline use until cache cleanup runs more than 30 days after expiry. Use **Clear cache** to delete cached responses. Turning off Deep recommendations prevents new requests.
- In the Microsoft Store app, Deep recommendations is off by default. When you turn it on, Filmie creates a key pair for this installation, keeps the private key in Windows Credential Manager and registers the public key once with recommender.sayed.app, a proxy the developer runs on Cloudflare. Registering sends the public key, a timestamp and a proof of work, and the proxy keeps the public key with the day it was registered and the day it was last used, until it goes unused for 90 days. To limit automated registrations, the proxy counts registrations per IP address for the current day under a salted hash that is replaced daily, and never stores the address itself; it refuses registrations from cloud hosting networks. After that, Filmie signs catalog, genre and title ID requests to the proxy. It can identify the installation and the requested titles. Cloudflare processes the IP address. The proxy has request logging disabled. It tracks request counts per key and per IP address for one minute and rejects repeated request numbers for two minutes. It caches only selected response fields, shared by all installations, for six hours, and serves an older copy for up to 18 more hours if Nanocrowd is unavailable. On a cache miss the proxy requests data from Nanocrowd. Filmie also keeps the answers on your PC. The Store app never contacts Nanocrowd directly. MDBList is disabled in this build.
- **MDBList** receives the TMDB IDs of titles whose ratings are shown, together with your API key, only if you add a key in Settings > Ratings.
- **YouTube** loads in an embedded player when you play a trailer or video, and can see your IP address and whatever else a website normally sees.
- **The demo server** (Microsoft Store app only), at `filmie.sayed.app/server` on Cloudflare, receives the TMDB ID, and for shows the season and episode, of each title you play from it, plus your IP address and whatever else a website normally sees. It stores nothing and keeps no logs of its own; Cloudflare may process standard request data to deliver and protect it. Both films stream from the Internet Archive, with Wikimedia Commons as a fallback for Big Buck Bunny. The hosts you connect to receive your IP address and the requests for the video, but not which title you chose: the referrer contains only the site origin. Once you add a server of your own, **Auto** leaves the demo out, and it opens only when you pick it.
- **Video servers you add** load in an embedded player and can see your IP address and whatever else a website normally sees. The player's address contains the title's TMDB ID and, for shows, the season and episode. With **Auto** server on, Filmie opens the same title on every server you added, muted and hidden, to pick the one that plays best, so each of them sees which title you chose.
- **uBlock Origin Lite**, the ad blocker bundled on Windows, filters with lists that ship inside the app. Its [privacy policy](https://github.com/uBlockOrigin/uBOL-home/wiki/Privacy-policy) says it collects no data and makes no network requests except for filter lists a user subscribes to, which Filmie gives no way to do.
- **Sites you open from links**, such as IMDb or YouTube, open in your default browser.

Each service handles your data under its own privacy policy.

## Website

The Filmie website uses no cookies or analytics. Cloudflare hosts it and may process standard request data, such as IP addresses, to deliver and protect the site. Downloads come from GitHub. The Bangla pages load their font from kriti.app, which can see your IP address and which site asked for it.

## Contact

Privacy questions can be raised through [GitHub Issues](https://github.com/abusayed0206/filmie/issues).
