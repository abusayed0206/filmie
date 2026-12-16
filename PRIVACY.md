# Privacy

Last updated: 16 December 2026

Filmie has no accounts, analytics or telemetry of its own. When you select Import servers, Filmie downloads a text file from the address shown. The host sees your IP address and the requested URL. The default list at servers.sayed.app runs on Cloudflare. You can change the address before importing. Filmie saves the link and imported servers on your device.

## Stored on your device

On Android, Filmie stores Trakt tokens and the MDBList key in `secrets.json` in its private app data folder. Signing out removes the Trakt tokens. **Remove key** deletes the MDBList key. Uninstalling Filmie removes both.

The Android app downloads its ad block lists from jsDelivr and GitHub about once a week while ad blocking is on. The requests contain nothing about you or what you watch. The lists are checked on your phone.

On Windows, Filmie stores the following data locally.

| Data | Where | Removed by |
|---|---|---|
| Trakt sign-in tokens | Windows Credential Manager | Signing out |
| Copy of your Trakt library and your avatar | The app's data folder | Signing out |
| Your video servers and preferences | The app's local storage | Uninstalling with app data removed |
| Recently played list and progress | A local database (`filmie.sqlite3`) | **Settings > Saved on this PC**, or uninstalling with app data removed |
| Saved TMDB and Trakt responses | The same local database | Signing out removes your Trakt data. **Clear cache** removes everything |
| Copy of your Trakt watch history and ratings, used to work out your stats and streak on your PC | The same local database | Signing out, or uninstalling with app data removed |

## Sent to other services

- **TMDB** receives requests for movie and TV information.
- **Trakt** receives your requests and any watchlist, list or history changes you make, once you sign in.
- **YouTube** loads in an embedded player when you play a trailer or video, and can see your IP address and whatever else a website normally sees.
- **Video servers you add** load in an embedded player and can see your IP address and whatever else a website normally sees.
- **Sites you open from links**, such as IMDb or YouTube, open in your default browser.

Each service handles your data under its own privacy policy.

## Website

The Filmie website uses no cookies or analytics. Cloudflare hosts it and may process standard request data, such as IP addresses, to deliver and protect the site. Downloads come from GitHub.

## Contact

Privacy questions can be raised through [GitHub Issues](https://github.com/abusayed0206/filmie/issues).
