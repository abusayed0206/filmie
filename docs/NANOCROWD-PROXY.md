# Nanocrowd proxy (Store build only)

`filmie-nanocrowd-test` is a Cloudflare Worker, at `https://recommender.sayed.app` only, that serves the Store build's Nanocrowd data to installs that have enrolled their own key. Since 2026-12-16 every Store install enrolls itself when Deep recommendations is turned on (owner's decision); the `KEYS` secret still adds keys the owner enrolls by hand. The direct download and Android keep calling `bananastreampie.com` themselves, as [NANOCROWD.md](NANOCROWD.md) describes.

> **Unverified:** Nanocrowd publishes no terms for its API, and nobody has confirmed that Filmie may cache its data on a server or pass it on to other installs. The owner chose on 2026-12-16 to ship the proxy to all Store installs anyway. If Nanocrowd objects, revoke with `wrangler delete` (below), and Store builds show no Nanocrowd data.

## What it does

| Route | Upstream | Answer (`data`) | Cached |
|---|---|---|---|
| `GET /v1/catalog` | `/api/titlesearch/` | `[{ title, ncTitleId }]` | 6 hours, then 18 stale |
| `GET /v1/titles/<1–9 digits>` | `/api/titles/<id>` | `{ imdbId, keywords: [{ term, fpm }] ≤20, mostLikeTitles: [{ title, year }] ≤20 }`, or `null` | 6 hours, then 18 stale |
| `GET /v1/tiers/<one of the 25 genres>` | `/api/tiers/<genre>` | `{ subtierList: [{ subtier }], titleList: [{ imdbId }] ≤1000 }` | 6 hours, then 18 stale |

Every answer is `{ "v": 1, "source": "Nanocrowd (nanocrowd.com)", "data": ... }`. `v` is the schema version, and the app refuses any other. Errors are `{ "v": 1, "error": "<code>" }` and never include anything from upstream.

- **Only what the app reads.** Each field is checked for type and range and copied out on its own. Anything else upstream sends is dropped: directors, cast, MPAA, trailer ids, streaming providers, Nanocrowd ids and ratings of similar titles. The "from Nanocrowd" credit stays in the app's text and in `source`.
- **Fixed upstream.** Only the three paths above, built from a whitelisted id or genre, are ever requested from `https://bananastreampie.com`. There are no query strings, cookies or request bodies, and the caller's headers are never forwarded. Redirects are refused, each request has a 10-second limit, and an answer over 6 MB is refused.
- **The guest token** is minted by the Worker and kept only in the isolate's memory. It is never put in a response, the cache or a log. On a 401 or 403 the Worker gets a new token once and then gives up.
- **Failures:** an upstream 429 becomes `503 upstream_busy` with a bounded `Retry-After`. Anything else, including a malformed body, `{"response":"nope"}` or a timeout, becomes `502` or `504`. Nothing that failed is cached.
- **Cache:** only successful, projected answers go into the Cache API, under a private key with no caller data in it. That is why the Worker needs a custom domain. Requests for the same path that arrive together share one upstream fetch.
- **No CORS headers, no cookies, `Cache-Control: no-store`** on every response.

## Who may call it

- **Browsers:** a visit to `/`, any navigation (`Sec-Fetch-Mode: navigate`) and any request accepting `text/html` get `302` to `https://filmie.sayed.app/`. The target is fixed, so nothing from the request is carried over.
- **API calls must be signed with an enrolled install's Ed25519 key.** Headers: `x-filmie-key` (key id), `x-filmie-time` (unix seconds), `x-filmie-nonce` (16 random bytes, base64url) and `x-filmie-signature`, which signs `filmie-nanocrowd-v1\n<key id>\n<time>\n<nonce>\nGET\n<path>`. The Worker refuses a time more than 60 seconds off, then verifies the signature. A Durable Object per key (`Nonces`, SQLite) then remembers each nonce for 120 seconds and refuses any it has seen. All of this happens before the rate limit, the cache and upstream. Anything that fails gets `401 unauthorized`.
- **Self-enrollment, `POST /v1/enroll`:** `{ kid, pub, ts, work, sig }`, at most 1 KB. Checked in this order, cheapest first, and any failure stores nothing:
  - refused from cloud and hosting networks (`HOSTING_ASNS`: Amazon, Google, Microsoft, Oracle, Alibaba, Tencent, DigitalOcean, Hetzner, OVH, Linode, Vultr and others), `403 network_refused`;
  - 2 a minute per IP address and Cloudflare location (`ENROLL_LIMIT`), `429`;
  - `kid` must be the hex of the key's first 8 bytes and `ts` within 5 minutes;
  - proof of work: SHA-256 of `filmie-enroll-v1\n<kid>\n<pub>\n<ts>\n<work>` must start with 22 zero bits, about 4 million hashes, a second or two for the app and real cost for anyone registering thousands;
  - the key's Ed25519 signature over the same message;
  - then the `Installs` Durable Object: 3 a day per IP address, counted under SHA-256 of a random salt replaced every day plus the address, which is never stored (`429 address_limit`), and 5,000 a day in all (`503 daily_limit`). Enrolling an enrolled key again changes nothing; another key under the same id is `409`.
- **Key lookup:** the `KEYS` secret first, then `Installs`, remembered per isolate for 10 minutes (unknown keys 1 minute). Each key records the day it was last used, and keys unused for 90 days are dropped by a daily alarm; that install just enrolls again.
- **Per address:** 600 calls a minute per IP address (`LIMIT_ADDRESS`) before any key lookup, so made-up keys cost their sender, not the registry.
- **Fail closed:** with neither `Installs` nor any `KEYS`, or a missing binding, every API call gets `503 not_configured`.
- **Rate limit:** 300 requests a minute per key and Cloudflare location, using the Workers rate-limit binding. It is approximate by design.
- User-Agent, Origin and CORS are not used for any of this.

### Limits of client identity

On a Windows PC the user controls, anything the app can use, its key included, can be read by that user or by malware running as them. A signature therefore proves only that a request came from an install the owner enrolled. It doesn't prove which program sent it. The key sits in Windows Credential Manager (`filmie-store`, `nanocrowd-proxy-key`), which protects it from other users of the PC, not from its own user. Proving that the genuine binary sent a request would need hardware-backed attestation, such as a TPM key with an attestation chain checked by the server. Windows offers no such check that a Store desktop app can use and a Worker can verify, so that is out of scope. It also explains why this design suits owner-run testing and not a public release: a public release would need automatic enrollment, and that would let anyone enroll.

## The app's side (`src-tauri/src/nanocrowd.rs`)

With `--features store`, `NanocrowdState` asks only `https://recommender.sayed.app` and never `bananastreampie.com`. If a call fails, the app uses an expired cached copy or shows nothing, and it never falls back to Nanocrowd itself. The Deep recommendations switch still gates every request: while it is off, nothing is sent, not even key creation. The Store build caches answers under `proxy …` keys in its own data folder, and when it first loads the key it deletes the guest token an older Store build may have saved. Title matching against the catalog still happens on the PC.

On first use with Deep recommendations on, the app generates its key pair and enrolls it (`enroll` in `nanocrowd.rs`, the proof of work in `spawn_blocking`), then remembers for 30 days that it did. A `401` makes it enroll once more and retry. It stores the private key only in Credential Manager and writes the public half to `nanocrowd-proxy.pub` in the Store data folder (`%APPDATA%\app.filmie.desktop\Store`, or the MSIX package's `LocalCache\Roaming` copy). If enrollment is refused, the app shows no Nanocrowd data and tries again on a later request.

## Runbook

All commands run from the repo root, signed in with `npx wrangler@4.173.1 login`.

- **Deploy** (from a clean checkout of the pushed commit, after `npm test --prefix proxy`): `cd proxy && npx wrangler@4.173.1 deploy`. The custom domain is created on the first deploy, and Wrangler refuses it if a DNS record already uses the name. `.github/workflows/proxy.yml` runs the tests and a dry run on every PR. Its `deploy` job runs only when started by hand on `store` with `deploy` checked, using a `CLOUDFLARE_API_TOKEN` (Workers Scripts edit and Workers Routes edit, for this account only) and `CLOUDFLARE_ACCOUNT_ID` in a `nanocrowd-proxy` environment. Neither exists today, so deploys are local. GitHub can only start the workflow by hand once the file is on the default branch, so the manual deploy path does not work from `store` alone.
- **Enroll this PC's Store install:** turn on Deep recommendations once, then run `node scripts/nanocrowd-proxy/enroll.mjs add`. It reads `nanocrowd-proxy.pub`, adds it to `%LOCALAPPDATA%\filmie-nanocrowd-proxy\keys.json` (public keys only, outside the repo), and uploads the whole list as the `KEYS` secret through Wrangler's stdin. Running it again for an enrolled key changes nothing.
- **Revoke:** `enroll.mjs revoke <key id>` revokes one install, and `enroll.mjs revoke-all` revokes every install, which leaves the proxy refusing every call. `enroll.mjs list` shows the enrolled key ids.
- **Live checks:** `node scripts/nanocrowd-proxy/smoke.mjs` enrolls a throwaway key held only in memory, checks the redirects, refusals, replay rejection, projection and caching, then revokes the key.
- **Shut down:** `cd proxy && npx wrangler@4.173.1 delete`. This removes the Worker, its custom domain and its Durable Object. Store builds then get no Nanocrowd data and never fall back to Nanocrowd. To stop serving without deleting, use `enroll.mjs revoke-all`.
- Logs, traces and Logpush are off in `wrangler.jsonc`. Turning any of them on requires updating the privacy wording below.

## Privacy wording (for PRIVACY.md and the Store listing, if the proxy ships)

> With Deep recommendations turned on, the Microsoft Store version of Filmie gets Nanocrowd's vibes and similar titles through Filmie's own server at recommender.sayed.app, run on Cloudflare Workers, instead of from Nanocrowd directly. Each request names only a Nanocrowd title number, one of Nanocrowd's genre words, or the whole title list. It is signed with a key your installation created, and only the public half of that key is registered with the server. The server keeps no request logs. It remembers each request's one-time number for two minutes, to refuse repeats, and counts requests per key for one minute, to limit abuse. It caches Nanocrowd's public answers for up to six hours, and never anything about you. Cloudflare handles your connection under its own privacy policy. With Deep recommendations off, nothing is sent.

## Checked live on 2026-12-15

- `recommender.sayed.app` had no A, AAAA, CNAME or TXT record before the deploy, and `sayed.app` uses Cloudflare's nameservers. The deploy attached the custom domain, which confirms the zone is in the account. There is no `workers.dev` or preview URL.
- With no `KEYS`, `/v1/catalog` answers `503 not_configured`. `/?q=1` answers `302` to `https://filmie.sayed.app/`.
- `smoke.mjs` passed all 11 checks: the root and navigation redirects, anonymous calls refused, a forged signature refused, POST refused, an unlisted genre 404, a projected title, a replayed request refused, a cache hit on the second request, a projected genre list and a projected catalog (over 30,000 entries). Afterwards the throwaway key was revoked.
