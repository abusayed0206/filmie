//! Nanocrowd API (bananastreampie.com) integration for Filmie.
//! A guest token, a title's keywords, similar films and audience rating, and films by genre.
//! The API is undocumented: see docs/NANOCROWD.md.

use crate::trakt::{State, log_request};
use futures_util::future::join_all;
use reqwest::StatusCode;
use reqwest::header::AUTHORIZATION;
use serde_json::{Map, Value, json};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};
use tokio::sync::{Mutex, RwLock, RwLockReadGuard, Semaphore};

const BASE_URL: &str = "https://bananastreampie.com";
/// The Store build asks this proxy instead, signed with the install's own enrolled key: docs/NANOCROWD-PROXY.md.
const PROXY_URL: &str = "https://recommender.sayed.app";
/// The install's Ed25519 key, PKCS#8 in hex, in Credential Manager. Only its public half leaves it, in `PUB_FILE`.
#[cfg(feature = "store")]
const KEY_NAME: &str = "nanocrowd-proxy-key";
/// `<key id> <public key>` in the data folder, for the owner to enroll with scripts/nanocrowd-proxy/enroll.mjs.
#[cfg(feature = "store")]
const PUB_FILE: &str = "nanocrowd-proxy.pub";
const DAY: i64 = 86_400;
const TOKEN_KEY: &str = "nanocrowd token";
// Nanocrowd gives no expiry, and the same guest token comes back for days, so it is kept until a request is refused.
const TOKEN_TTL: i64 = 3650 * DAY;

/// The 25 genres from `/api/fundamentals`, the only words `/api/tiers/<genre>` answers for. ui/pages-browse.js has the same list.
pub const GENRES: [&str; 25] = [
    "action",
    "adventure",
    "animation",
    "biography",
    "comedy",
    "cops",
    "documentary",
    "drama",
    "fantasy",
    "historical",
    "horror",
    "kids",
    "musical",
    "mystery",
    "quest",
    "relationships",
    "romance",
    "romantic-comedy",
    "sci-fi",
    "sports",
    "spy",
    "superhero",
    "thriller",
    "war",
    "western",
];

/// IMDb id (lowercase) -> (crowdRating, crowdSize), from every genre's film list.
pub type RatingIndex = HashMap<String, (f64, f64)>;

/// The guest token, held in memory and saved in the cache table so it survives restarts.
pub struct NanocrowdState {
    token: Mutex<Option<String>>,
    // shortcut: loaded once per run from the 30-day cache, so a run lasting longer keeps an older catalog; fine for a desktop app.
    catalog: tokio::sync::OnceCell<Catalog>,
    // shortcut: the same holds for the rating index and its 7-day cache.
    ratings: tokio::sync::OnceCell<RatingIndex>,
    index_failed: Mutex<Option<Instant>>,
    // Cards look titles up one by one when the index misses them, so this keeps it to a few requests at a time.
    lookups: Semaphore,
    // The person's "Deep recommendations" switch. While off, nothing here sends a request.
    on: AtomicBool,
    // Every request is sent holding this for reading, and turning off takes it for writing, so once Off returns no
    // request can start, a token mint and a retry included. Off waits for the ones already sent.
    gate: RwLock<()>,
    base: String,
    // Asks the proxy, never bananastreampie.com. Its answers are cached under their own keys.
    proxy: bool,
    #[cfg(feature = "store")]
    signer: tokio::sync::OnceCell<signing::Signer>,
}

/// The switch's saved value, `on` or `off` in the data folder's `nanocrowd` file. With none, the Store build starts
/// with Nanocrowd off and the others with it on.
pub const SWITCH_FILE: &str = "nanocrowd";
pub fn starts_on(saved: Option<&str>, store: bool) -> bool {
    match saved.map(str::trim) {
        Some("on") => true,
        Some("off") => false,
        _ => !store,
    }
}

const OFF: &str = "Deep recommendations are off";

impl NanocrowdState {
    pub fn new(on: bool) -> Self {
        let proxy = cfg!(feature = "store");
        Self {
            on: AtomicBool::new(on),
            gate: RwLock::new(()),
            base: (if proxy { PROXY_URL } else { BASE_URL }).into(),
            proxy,
            #[cfg(feature = "store")]
            signer: tokio::sync::OnceCell::new(),
            token: Mutex::default(),
            catalog: tokio::sync::OnceCell::new(),
            ratings: tokio::sync::OnceCell::new(),
            index_failed: Mutex::default(),
            lookups: Semaphore::new(3),
        }
    }

    /// From memory, else the database, else a new one from Nanocrowd. The lock is held while it is fetched,
    /// so requests that arrive together share one new token instead of each asking for their own.
    pub fn is_on(&self) -> bool {
        self.on.load(Ordering::Relaxed)
    }

    /// Hold the returned guard until the request has been answered.
    async fn admit(&self) -> Result<RwLockReadGuard<'_, ()>, String> {
        let held = self.gate.read().await;
        if self.is_on() { Ok(held) } else { Err(OFF.into()) }
    }

    pub async fn set_on(&self, on: bool) {
        let _held = self.gate.write().await;
        self.on.store(on, Ordering::Relaxed);
    }

    pub async fn token(&self, s: &State) -> Result<String, String> {
        if !self.is_on() {
            return Err(OFF.into());
        }
        let mut held = self.token.lock().await;
        if let Some(t) = &*held {
            return Ok(t.clone());
        }
        let body = s.db.through(TOKEN_KEY, TOKEN_TTL, false, mint(self, &s.http)).await?;
        let t = body["token"].as_str().ok_or("nanocrowd sent no token")?.to_string();
        *held = Some(t.clone());
        Ok(t)
    }

    /// Drops a refused token, unless a request that was refused at the same time has already replaced it.
    async fn refused(&self, s: &State, stale: &str) {
        let mut held = self.token.lock().await;
        if held.as_deref() == Some(stale) {
            *held = None;
            s.db.forget(TOKEN_KEY);
        }
    }
}

async fn mint(nc: &NanocrowdState, http: &reqwest::Client) -> Result<Value, String> {
    let _admitted = nc.admit().await?;
    let resp = http.get(format!("{}/api/init/token", nc.base)).send().await.map_err(|e| format!("nanocrowd token request failed: {e}"))?;
    log_request("nanocrowd", "GET", resp.status().as_u16(), "/api/init/token");
    if !resp.status().is_success() {
        return Err(format!("nanocrowd token request returned status {}", resp.status()));
    }
    let body: Value = resp.json().await.map_err(|e| format!("nanocrowd token json invalid: {e}"))?;
    // Checked before through() saves it, so a bad answer is never kept.
    match body["token"].as_str() {
        Some(t) if !t.is_empty() => Ok(body),
        _ => Err("nanocrowd sent no token".into()),
    }
}

/// The catalog as (normalized title, year, id), so each title page searches memory instead of parsing 1.7 MB.
type Catalog = Vec<(String, u32, u64)>;

/// Lowercase letters and digits only, single-spaced, without a leading article: "The Godfather: Part II" and
/// "The Godfather Part II" both become "godfather part ii", and "Your Name." becomes "your name".
fn normalize(title: &str) -> String {
    let words: Vec<String> = title.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).map(str::to_lowercase).collect();
    let skip = usize::from(words.len() > 1 && matches!(words[0].as_str(), "the" | "a" | "an"));
    words[skip..].join(" ")
}

/// The part before a subtitle: "A Silent Voice: The Movie" gives "A Silent Voice".
fn head(title: &str) -> Option<&str> {
    title.split_once([':', '\u{2013}']).or_else(|| title.split_once(" - ")).map(|(h, _)| h)
}

fn index_catalog(body: &Value) -> Catalog {
    let mut out = Vec::new();
    for it in body.as_array().into_iter().flatten() {
        // Every entry reads "Title (Year)". A subtitled one is also found by its head, as TMDB may leave the
        // subtitle out ("Gabriel's Inferno: Part 1").
        let Some((title, rest)) = it["title"].as_str().and_then(|t| t.trim_end().rsplit_once(" (")) else { continue };
        let (Some(year), Some(id)) = (rest.strip_suffix(')').and_then(|y| y.parse().ok()), it["ncTitleId"].as_u64()) else { continue };
        out.push((normalize(title), year, id));
        if let Some(h) = head(title) {
            out.push((normalize(h), year, id));
        }
    }
    out
}

/// Candidates for a TMDB title, nearest year first. Nanocrowd's year is often a later country's release, as much as
/// two or three years after TMDB's (Seven Samurai: 1956 against 1954), and its titles can drop a subtitle
/// ("A Silent Voice: The Movie"), so the part before a colon or dash is tried too. The IMDb id then decides, so
/// the looser search can't attach the wrong film.
fn catalog_ids(catalog: &Catalog, title: &str, year: u32, max: usize) -> Vec<u64> {
    let mut keys = vec![normalize(title)];
    keys.extend(head(title).map(normalize));
    let mut found: Vec<(u32, usize, u64)> = catalog
        .iter()
        .filter_map(|(t, y, id)| Some((y.abs_diff(year), keys.iter().position(|k| k == t)?, *id)))
        .filter(|(gap, ..)| *gap <= 3)
        .collect();
    found.sort_unstable();
    let mut out = Vec::new();
    for (.., id) in found {
        if !out.contains(&id) {
            out.push(id);
        }
    }
    out.truncate(max); // each candidate costs one request
    out
}

async fn fetch_with_auth(s: &State, nc: &NanocrowdState, path: &str) -> Result<Value, String> {
    let url = format!("{}{path}", nc.base);
    let send = async |token: &str| {
        let _admitted = nc.admit().await?;
        let resp = s
            .http
            .get(&url)
            .header(AUTHORIZATION, format!("Bearer {token}"))
            .header("Accept", "application/json")
            .send()
            .await
            .map_err(|e| format!("nanocrowd request {path} failed: {e}"))?;
        log_request("nanocrowd", "GET", resp.status().as_u16(), path);
        Ok::<_, String>(resp)
    };
    let token = nc.token(s).await?;
    let mut resp = send(&token).await?;
    if matches!(resp.status(), StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN) {
        // The saved token has stopped working: replace it and try once more.
        nc.refused(s, &token).await;
        resp = send(&nc.token(s).await?).await?;
    }
    if !resp.status().is_success() {
        return Err(format!("nanocrowd {path} returned status {}", resp.status()));
    }
    let body: Value = resp.json().await.map_err(|e| format!("invalid json from {path}: {e}"))?;
    // An unknown path answers 200 with this, which must not be cached as a result.
    if body["response"] == "nope" {
        return Err(format!("nanocrowd {path} is not an endpoint"));
    }
    Ok(body)
}

/// The proxy's route for an upstream path: the same three resources, under `/v1`.
fn proxy_path(path: &str) -> String {
    if path == "/api/titlesearch/" { "/v1/catalog".into() } else { path.replacen("/api/", "/v1/", 1) }
}

/// The catalog, or one title or genre list as an object (`{}` when Nanocrowd has no such title), from Nanocrowd or,
/// in the Store build, from the proxy, which answers the same shapes with only the fields Filmie reads.
async fn api(s: &State, nc: &NanocrowdState, path: &str) -> Result<Value, String> {
    let body = if nc.proxy { fetch_proxy(s, nc, &proxy_path(path)).await? } else { fetch_with_auth(s, nc, path).await? };
    if path == "/api/titlesearch/" {
        return Ok(body);
    }
    // Upstream wraps a title or list in a one-element array; the proxy sends the element, or null.
    let one = if nc.proxy { body } else { body.get(0).cloned().unwrap_or(Value::Null) };
    Ok(if one.is_null() { json!({}) } else { one })
}

impl NanocrowdState {
    /// The cache key for a resource, kept apart for proxy answers so neither kind is read as the other.
    fn key(&self, k: &str) -> String {
        if self.proxy { format!("proxy {k}") } else { k.into() }
    }
}

/// How long the app trusts that its key is enrolled before checking again; a refused call checks at once.
#[cfg(feature = "store")]
const ENROLLED_TTL: i64 = 30 * DAY;

#[cfg(feature = "store")]
async fn fetch_proxy(s: &State, nc: &NanocrowdState, path: &str) -> Result<Value, String> {
    let _admitted = nc.admit().await?;
    let signer = nc.signer.get_or_try_init(async || signing::Signer::load(s)).await?;
    let marker = format!("nanocrowd proxy enrolled {}", signer.kid);
    s.db.through(&marker, ENROLLED_TTL, false, enroll(s, nc, signer)).await?;
    let mut resp = send_proxy(s, nc, signer, path).await?;
    if resp.status() == StatusCode::UNAUTHORIZED {
        // The proxy dropped the key, after 90 unused days or a reset: enroll again, once.
        s.db.forget(&marker);
        s.db.through(&marker, ENROLLED_TTL, false, enroll(s, nc, signer)).await?;
        resp = send_proxy(s, nc, signer, path).await?;
    }
    match resp.status() {
        StatusCode::OK => {}
        StatusCode::UNAUTHORIZED => return Err("the Nanocrowd proxy refused this install's key".into()),
        status => return Err(format!("nanocrowd proxy {path} returned status {status}")),
    }
    let body: Value = resp.json().await.map_err(|e| format!("invalid json from the nanocrowd proxy {path}: {e}"))?;
    if body["v"] != 1 {
        return Err("the nanocrowd proxy answered an unknown schema".into());
    }
    Ok(body["data"].clone())
}

#[cfg(feature = "store")]
async fn send_proxy(s: &State, nc: &NanocrowdState, signer: &signing::Signer, path: &str) -> Result<reqwest::Response, String> {
    let mut req = s.http.get(format!("{}{path}", nc.base)).header("Accept", "application/json");
    for (name, value) in signer.headers(path)? {
        req = req.header(name, value);
    }
    let resp = req.send().await.map_err(|e| format!("nanocrowd proxy {path} failed: {e}"))?;
    log_request("nanocrowd-proxy", "GET", resp.status().as_u16(), path);
    Ok(resp)
}

/// Registers this install's key with the proxy: a proof of work, done off the async threads, and the key's signature.
#[cfg(feature = "store")]
async fn enroll(s: &State, nc: &NanocrowdState, signer: &signing::Signer) -> Result<Value, String> {
    let ts = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_err(|e| e.to_string())?.as_secs();
    let (kid, public) = (signer.kid.clone(), signer.public());
    let work = tauri::async_runtime::spawn_blocking(move || signing::work(&kid, &public, ts)).await.map_err(|e| e.to_string())?;
    let resp = s
        .http
        .post(format!("{}/v1/enroll", nc.base))
        .json(&signer.enrollment(ts, work))
        .send()
        .await
        .map_err(|e| format!("nanocrowd proxy enrollment failed: {e}"))?;
    let status = resp.status();
    log_request("nanocrowd-proxy", "POST", status.as_u16(), "/v1/enroll");
    if status.is_success() {
        return Ok(json!({ "enrolled": true }));
    }
    let why: Value = resp.json().await.unwrap_or_default();
    Err(format!("the Nanocrowd proxy did not enroll this install ({})", why["error"].as_str().unwrap_or(status.as_str())))
}

#[cfg(not(feature = "store"))]
async fn fetch_proxy(_: &State, _: &NanocrowdState, _: &str) -> Result<Value, String> {
    Err("only the Store build uses the Nanocrowd proxy".into())
}

/// The install's own key. It is made on first use and kept only in Credential Manager. Its public half enrolls itself at
/// `/v1/enroll` and is also written to `PUB_FILE`, for the owner's enroll script.
#[cfg(feature = "store")]
mod signing {
    use super::{KEY_NAME, PUB_FILE};
    use crate::trakt::{State, secret_get, secret_set};
    use ring::rand::{SecureRandom, SystemRandom};
    use ring::signature::{Ed25519KeyPair, KeyPair};

    pub struct Signer {
        pub kid: String,
        pair: Ed25519KeyPair,
        rng: SystemRandom,
    }

    pub fn b64url(bytes: &[u8]) -> String {
        const A: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
        let mut out = String::new();
        for c in bytes.chunks(3) {
            let n = c.iter().enumerate().fold(0u32, |n, (i, b)| n | (u32::from(*b) << (16 - 8 * i)));
            for i in 0..=c.len() {
                out.push(A[((n >> (18 - 6 * i)) & 63) as usize] as char);
            }
        }
        out
    }

    fn hex(bytes: &[u8]) -> String {
        bytes.iter().map(|b| format!("{b:02x}")).collect()
    }

    fn unhex(s: &str) -> Option<Vec<u8>> {
        (0..s.len()).step_by(2).map(|i| u8::from_str_radix(s.get(i..i + 2)?, 16).ok()).collect()
    }

    /// The message both sides sign. proxy/src/worker.js has the same.
    pub fn message(kid: &str, ts: u64, nonce: &str, path: &str) -> String {
        format!("filmie-nanocrowd-v1\n{kid}\n{ts}\n{nonce}\nGET\n{path}")
    }

    /// proxy/src/worker.js asks for the same: SHA-256 of the enrollment message must start with this many zero bits,
    /// about 4 million hashes, a second or two on one core. Tests ask for less.
    pub const ENROLL_BITS: u32 = if cfg!(test) { 4 } else { 22 };

    pub fn enroll_message(kid: &str, public: &str, ts: u64, work: u64) -> String {
        format!("filmie-enroll-v1\n{kid}\n{public}\n{ts}\n{work}")
    }

    pub fn zero_bits(message: &str) -> u32 {
        let d = ring::digest::digest(&ring::digest::SHA256, message.as_bytes());
        let mut n = 0;
        for b in d.as_ref() {
            n += b.leading_zeros();
            if *b != 0 {
                break;
            }
        }
        n
    }

    /// The first count from 0 whose message has enough zero bits.
    pub fn work(kid: &str, public: &str, ts: u64) -> u64 {
        (0..).find(|w| zero_bits(&enroll_message(kid, public, ts, *w)) >= ENROLL_BITS).unwrap_or_default()
    }

    impl Signer {
        pub fn enrollment(&self, ts: u64, work: u64) -> serde_json::Value {
            let message = enroll_message(&self.kid, &self.public(), ts, work);
            serde_json::json!({
                "kid": self.kid, "pub": self.public(), "ts": ts, "work": work.to_string(),
                "sig": b64url(self.pair.sign(message.as_bytes()).as_ref()),
            })
        }

        pub fn from_pkcs8(pkcs8: &[u8]) -> Result<Self, String> {
            let pair = Ed25519KeyPair::from_pkcs8_maybe_unchecked(pkcs8).map_err(|_| "the Nanocrowd proxy key is unreadable")?;
            let kid = hex(&pair.public_key().as_ref()[..8]);
            Ok(Self { kid, pair, rng: SystemRandom::new() })
        }

        pub fn public(&self) -> String {
            b64url(self.pair.public_key().as_ref())
        }

        /// The saved key, else a new one saved first, so an install keeps one key and one enrollment.
        pub fn load(s: &State) -> Result<Self, String> {
            let signer = match secret_get(KEY_NAME).as_deref().and_then(unhex) {
                Some(pkcs8) => Self::from_pkcs8(&pkcs8)?,
                None => {
                    let pkcs8 = Ed25519KeyPair::generate_pkcs8(&SystemRandom::new()).map_err(|_| "could not make a key")?;
                    secret_set(KEY_NAME, &hex(pkcs8.as_ref()))?;
                    Self::from_pkcs8(pkcs8.as_ref())?
                }
            };
            // Only the public half. A token saved by an earlier build that asked Nanocrowd directly is no longer needed.
            let _ = std::fs::write(s.library_path.with_file_name(PUB_FILE), format!("{} {}\n", signer.kid, signer.public()));
            s.db.forget(super::TOKEN_KEY);
            Ok(signer)
        }

        pub fn sign(&self, path: &str, ts: u64, nonce: &str) -> String {
            b64url(self.pair.sign(message(&self.kid, ts, nonce, path).as_bytes()).as_ref())
        }

        pub fn headers(&self, path: &str) -> Result<[(&'static str, String); 4], String> {
            let mut raw = [0u8; 16];
            self.rng.fill(&mut raw).map_err(|_| "no randomness for the nonce")?;
            let nonce = b64url(&raw);
            let ts = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_err(|e| e.to_string())?.as_secs();
            Ok([
                ("x-filmie-key", self.kid.clone()),
                ("x-filmie-time", ts.to_string()),
                ("x-filmie-signature", self.sign(path, ts, &nonce)),
                ("x-filmie-nonce", nonce),
            ])
        }
    }
}

const TITLE_TTL: i64 = 30 * DAY;

async fn title_details(s: &State, nc: &NanocrowdState, id: u64) -> Result<Value, String> {
    let path = format!("/api/titles/{id}");
    let fetch = api(s, nc, &path);
    s.db.through(&nc.key(&format!("nanocrowd title {id}")), TITLE_TTL, false, fetch).await
}

/// A title's Nanocrowd entry, with its `keywords`, `mostLikeTitles` and `crowdRating`, or `{}` when Nanocrowd doesn't
/// have it. `max` caps how many same-named candidates are fetched to find it.
pub async fn find(s: &State, nc: &NanocrowdState, title: &str, year: u32, imdb_id: &str, max: usize) -> Result<Value, String> {
    // Nanocrowd has no search by name: its web app downloads the whole catalog (about 2 MB) and searches it locally.
    let catalog = nc
        .catalog
        .get_or_try_init(async || {
            let body = s.db.through(&nc.key("nanocrowd catalog"), TITLE_TTL, false, api(s, nc, "/api/titlesearch/")).await?;
            Ok::<_, String>(index_catalog(&body))
        })
        .await?;
    // Titles repeat, so the IMDb id decides which one it is.
    for id in catalog_ids(catalog, title.trim(), year, max) {
        let details = title_details(s, nc, id).await?;
        if details["imdbId"].as_str().is_some_and(|i| i.eq_ignore_ascii_case(imdb_id)) {
            return Ok(details);
        }
    }
    Ok(json!({}))
}

/// The same for a card, which the rating index missed: a few at a time, and only the two nearest candidates.
pub async fn find_for_card(s: &State, nc: &NanocrowdState, title: &str, year: u32, imdb_id: &str) -> Result<Value, String> {
    let _turn = nc.lookups.acquire().await.map_err(|e| e.to_string())?;
    find(s, nc, title, year, imdb_id, 2).await
}

/// A title page's Nanocrowd entry. Movies and shows both work: the catalog holds both.
#[tauri::command]
pub async fn nanocrowd_title_info(
    s: tauri::State<'_, State>,
    nc_s: tauri::State<'_, NanocrowdState>,
    title: String,
    year: u32,
    imdb_id: String,
) -> Result<Value, String> {
    if !nc_s.is_on() {
        return Err(OFF.into());
    }
    find(&s, &nc_s, &title, year, &imdb_id, 6).await
}

const INDEX_TTL: i64 = 7 * DAY;
const INDEX_RETRY: Duration = Duration::from_secs(600);

impl NanocrowdState {
    /// Every rating the genre lists carry, about 15,000 movies and shows. Saved compactly in the cache table for a week,
    /// so building it costs 25 requests about once a week. A failed build waits 10 minutes before trying again.
    pub async fn rating_index(&self, s: &State) -> Result<&RatingIndex, String> {
        self.ratings
            .get_or_try_init(async || {
                // Checked first, so a switch turned on later doesn't wait out the retry delay.
                if !self.is_on() {
                    return Err(OFF.to_string());
                }
                if self.index_failed.lock().await.is_some_and(|at| at.elapsed() < INDEX_RETRY) {
                    return Err("nanocrowd rating index failed recently".to_string());
                }
                let body = s.db.through(&self.key("nanocrowd ratings"), INDEX_TTL, false, self.build_index(s)).await;
                if body.is_err() {
                    *self.index_failed.lock().await = Some(Instant::now());
                }
                Ok(read_index(&body?))
            })
            .await
    }

    async fn build_index(&self, s: &State) -> Result<Value, String> {
        // A genre the Vibes page fetched this week is already in the cache, in the same shape it keeps.
        let tier = async |g: &str| match s.db.peek(&self.key(&format!("nanocrowd tier {g}"))) {
            Some((body, true)) => Ok(body),
            _ => api(s, self, &format!("/api/tiers/{g}")).await,
        };
        let mut tiers = Vec::new();
        for chunk in GENRES.chunks(5) {
            tiers.extend(join_all(chunk.iter().map(|g| tier(g))).await);
        }
        let ok: Vec<&Value> = tiers.iter().filter_map(|t| t.as_ref().ok()).collect();
        // A list or two missing only leaves those titles to the slower lookup, but most missing means Nanocrowd is down.
        if ok.len() < GENRES.len() - 3 {
            return Err(format!("nanocrowd answered {} of {} genre lists", ok.len(), GENRES.len()));
        }
        Ok(index_tiers(ok.into_iter()))
    }
}

/// `{ "tt0903747": [4.95, 4.7], ... }`: the rating and crowd size, rounded, of every film or show in the lists.
fn index_tiers<'a>(tiers: impl Iterator<Item = &'a Value>) -> Value {
    let round = |x: f64| (x * 100.0).round() / 100.0;
    let mut out = Map::new();
    for tier in tiers {
        for x in tier["titleList"].as_array().into_iter().flatten() {
            if let (Some(id), Some(r)) =
                (x["imdbId"].as_str().filter(|i| i.get(..2).is_some_and(|p| p.eq_ignore_ascii_case("tt"))), x["crowdRating"].as_f64())
            {
                out.insert(id.to_ascii_lowercase(), json!([round(r), round(x["crowdSize"].as_f64().unwrap_or(0.0))]));
            }
        }
    }
    Value::Object(out)
}

fn read_index(body: &Value) -> RatingIndex {
    let pair = |v: &Value| Some((v[0].as_f64()?, v[1].as_f64().unwrap_or(0.0)));
    body.as_object().into_iter().flatten().filter_map(|(k, v)| Some((k.clone(), pair(v)?))).collect()
}

/// Turns Nanocrowd on or off from Settings, at once and for later runs.
#[tauri::command]
pub async fn nanocrowd_set(s: tauri::State<'_, State>, nc_s: tauri::State<'_, NanocrowdState>, on: bool) -> Result<(), String> {
    std::fs::write(s.library_path.with_file_name(SWITCH_FILE), if on { "on" } else { "off" }).map_err(|e| e.to_string())?;
    nc_s.set_on(on).await;
    Ok(())
}

/// One of the genres from `/api/fundamentals`: its mood words in `subtierList` and up to 1000 films in `titleList`.
#[tauri::command]
pub async fn nanocrowd_tier(s: tauri::State<'_, State>, nc_s: tauri::State<'_, NanocrowdState>, genre: String) -> Result<Value, String> {
    if !nc_s.is_on() {
        return Err(OFF.into());
    }
    if !GENRES.contains(&genre.as_str()) {
        return Err("not a Nanocrowd genre".into());
    }
    let path = format!("/api/tiers/{genre}");
    let fetch = api(&s, &nc_s, &path);
    s.db.through(&nc_s.key(&format!("nanocrowd tier {genre}")), 7 * DAY, false, fetch).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_ids_match_title_and_nearby_year() {
        let catalog = index_catalog(&json!([
            { "title": "Lucy (2014)", "ncTitleId": 27320 },
            { "title": "Lucy (2003)", "ncTitleId": 100 },
            { "title": "Lucy Gets Lost (2014)", "ncTitleId": 5 },
            { "title": "lucy (2015)", "ncTitleId": 7 },
            { "title": "No id (2014)" },
            { "title": "The Godfather: Part II (1974)", "ncTitleId": 2439 },
            { "title": "Seven Samurai (1956)", "ncTitleId": 8033 },
            { "title": "Your Name (2016)", "ncTitleId": 30098 },
            { "title": "A Silent Voice (2017)", "ncTitleId": 30946 },
            { "title": "Up (2009)", "ncTitleId": 9 },
            { "title": "Gabriel's Inferno: Part 1 (2020)", "ncTitleId": 40 },
        ]));
        assert_eq!(catalog_ids(&catalog, "Gabriel's Inferno", 2020, 6), vec![40]);
        assert_eq!(catalog_ids(&catalog, "Lucy", 2014, 6), vec![27320, 7]);
        assert_eq!(catalog_ids(&catalog, "Lucy", 2004, 6), vec![100]);
        assert!(catalog_ids(&catalog, "Lucy", 1990, 6).is_empty());
        assert_eq!(catalog_ids(&catalog, "The Godfather Part II", 1974, 6), vec![2439]);
        assert_eq!(catalog_ids(&catalog, "Seven Samurai", 1954, 6), vec![8033]);
        assert_eq!(catalog_ids(&catalog, "Your Name.", 2016, 6), vec![30098]);
        assert_eq!(catalog_ids(&catalog, "A Silent Voice: The Movie", 2016, 6), vec![30946]);
        assert_eq!(catalog_ids(&catalog, "Up", 2009, 6), vec![9]); // a one-word title isn't emptied
        assert_eq!(normalize("The"), "the");
    }

    #[test]
    fn rating_index_keeps_titled_entries_by_lowercase_imdb_id() {
        let tiers = [
            json!({ "titleList": [
                { "imdbId": "tt0903747", "crowdRating": 4.94734, "crowdSize": 4.6991 },
                { "imdbId": "tt1", "crowdRating": 2.5 },
                { "imdbId": "", "crowdRating": 3.0 },
                { "imdbId": "tt2" },
            ] }),
            json!({ "titleList": [{ "imdbId": "TT3", "crowdRating": 1.0, "crowdSize": 2.0 }] }),
            json!({}),
        ];
        let body = index_tiers(tiers.iter());
        assert_eq!(body, json!({ "tt0903747": [4.95, 4.7], "tt1": [2.5, 0.0], "tt3": [1.0, 2.0] }));
        let index = read_index(&body);
        assert_eq!(index.get("tt0903747"), Some(&(4.95, 4.7)));
        assert_eq!(index.len(), 3);
    }

    #[test]
    fn the_switch_starts_off_only_in_the_store_build_until_set() {
        assert!(starts_on(None, false));
        assert!(!starts_on(None, true));
        assert!(starts_on(Some("on\n"), true));
        assert!(!starts_on(Some("off"), false));
        assert!(!starts_on(Some("junk"), true));
    }

    #[test]
    fn nothing_is_asked_while_off() {
        tauri::async_runtime::block_on(async {
            let s = State::new(std::env::temp_dir().join("filmie-nanocrowd-off.json"), crate::db::Db::open(":memory:"));
            s.db.through(TOKEN_KEY, TOKEN_TTL, false, async { Ok(json!({ "token": "saved" })) }).await.unwrap();
            let nc = NanocrowdState::new(false);
            assert!(nc.token(&s).await.is_err());
            assert!(nc.rating_index(&s).await.is_err());
            assert!(nc.index_failed.lock().await.is_none());
        });
    }

    #[test]
    fn nothing_is_sent_after_off_returns_even_by_a_request_already_waiting_on_its_token() {
        use std::io::{BufRead, BufReader, Write};
        use std::sync::mpsc;
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let (seen_tx, seen) = mpsc::channel::<String>();
        let (release, released) = mpsc::channel::<()>();
        // A server that holds the token's answer until released, and reports every path it is asked for.
        std::thread::spawn(move || {
            for conn in listener.incoming() {
                let Ok(mut conn) = conn else { return };
                let mut line = String::new();
                BufReader::new(&conn).read_line(&mut line).unwrap();
                let path = line.split_whitespace().nth(1).unwrap_or_default().to_string();
                let _ = seen_tx.send(path.clone());
                if path == "/api/init/token" {
                    let _ = released.recv();
                }
                let body = if path == "/api/init/token" { r#"{"token":"t"}"# } else { "[{}]" };
                let _ = write!(conn, "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
            }
        });
        let s = State::new(std::env::temp_dir().join("filmie-nanocrowd-gate.json"), crate::db::Db::open(":memory:"));
        let nc = NanocrowdState { base, ..NanocrowdState::new(true) };
        tauri::async_runtime::block_on(async {
            let lookup = fetch_with_auth(&s, &nc, "/api/titles/1");
            let off = async {
                // Off is pressed while the token is being fetched.
                let first = tauri::async_runtime::spawn_blocking(move || seen.recv().map(|p| (p, seen))).await.unwrap().unwrap();
                assert_eq!(first.0, "/api/init/token");
                let turning_off = nc.set_on(false);
                let releasing = async {
                    tokio::time::sleep(Duration::from_millis(100)).await;
                    release.send(()).unwrap();
                };
                futures_util::future::join(turning_off, releasing).await;
                first.1
            };
            let (result, seen) = futures_util::future::join(lookup, off).await;
            assert_eq!(result.unwrap_err(), OFF);
            assert!(!nc.is_on());
            // The token was answered, but the title was never asked for.
            assert!(seen.recv_timeout(Duration::from_millis(300)).is_err());
        });
    }

    #[test]
    fn saved_token_is_reused_and_only_the_refused_one_is_dropped() {
        tauri::async_runtime::block_on(async {
            let s = State::new(std::env::temp_dir().join("filmie-nanocrowd-test.json"), crate::db::Db::open(":memory:"));
            s.db.through(TOKEN_KEY, TOKEN_TTL, false, async { Ok(json!({ "token": "saved" })) }).await.unwrap();
            let nc = NanocrowdState::new(true);
            // From the database, with no request: a request would fail without a network in tests.
            assert_eq!(nc.token(&s).await.unwrap(), "saved");
            // A request refused with an older token leaves the current one alone.
            nc.refused(&s, "older").await;
            assert_eq!(nc.token.lock().await.as_deref(), Some("saved"));
            nc.refused(&s, "saved").await;
            assert_eq!(*nc.token.lock().await, None);
            assert!(s.db.through(TOKEN_KEY, TOKEN_TTL, false, async { Err("gone".to_string()) }).await.is_err());
        });
    }

    #[test]
    fn proxy_routes_mirror_the_three_upstream_ones() {
        assert_eq!(proxy_path("/api/titlesearch/"), "/v1/catalog");
        assert_eq!(proxy_path("/api/titles/20000"), "/v1/titles/20000");
        assert_eq!(proxy_path("/api/tiers/sci-fi"), "/v1/tiers/sci-fi");
        let nc = NanocrowdState { proxy: true, ..NanocrowdState::new(true) };
        assert_eq!(nc.key("nanocrowd title 1"), "proxy nanocrowd title 1");
    }

    // The same vector is checked by proxy/test/worker.test.js, so both sides agree on the signed message.
    #[cfg(feature = "store")]
    const VECTOR_PKCS8: &str = "302e020100300506032b6570042204200707070707070707070707070707070707070707070707070707070707070707";

    #[cfg(feature = "store")]
    fn test_signer() -> signing::Signer {
        let pkcs8: Vec<u8> = (0..VECTOR_PKCS8.len()).step_by(2).map(|i| u8::from_str_radix(&VECTOR_PKCS8[i..i + 2], 16).unwrap()).collect();
        signing::Signer::from_pkcs8(&pkcs8).unwrap()
    }

    #[cfg(feature = "store")]
    #[test]
    fn signatures_match_the_proxys_vector() {
        let signer = test_signer();
        assert_eq!(signer.kid, "ea4a6c63e29c520a");
        assert_eq!(signer.public(), "6kpsY-KcUgq-9VB7Ey7F-ZVHdq6-vnuSQh7qaRRG0iw");
        assert_eq!(
            signer.sign("/v1/titles/20000", 1_800_000_000, "AAAAAAAAAAAAAAAAAAAAAA"),
            "31y7fpsb0tQ6Xn4rtGnF0nKB4t3R-yhdBPyVsMXXvfbwGx5GkSMv8F-APQ-UWwbyhlWnoIonFZYrIelG8qUbCg"
        );
        assert_eq!(signing::b64url(&[0xfb, 0xff]), "-_8");
        let a = signer.headers("/v1/catalog").unwrap();
        let b = signer.headers("/v1/catalog").unwrap();
        assert_eq!(a[3].1.len(), 22);
        assert_ne!(a[3].1, b[3].1, "every request gets a new nonce");
    }

    #[cfg(feature = "store")]
    #[test]
    fn the_store_build_enrolls_itself_then_asks_only_the_proxy_signed() {
        use std::io::{BufRead, BufReader, Read, Write};
        use std::sync::mpsc;
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let (seen_tx, seen) = mpsc::channel::<Vec<String>>();
        std::thread::spawn(move || {
            for conn in listener.incoming() {
                let Ok(mut conn) = conn else { return };
                let mut lines = Vec::new();
                let mut reader = BufReader::new(&conn);
                loop {
                    let mut line = String::new();
                    reader.read_line(&mut line).unwrap();
                    if line.trim().is_empty() {
                        break;
                    }
                    lines.push(line.trim().to_ascii_lowercase());
                }
                let length = lines.iter().find_map(|l| l.strip_prefix("content-length: ")?.parse().ok()).unwrap_or(0);
                let mut body = vec![0; length];
                reader.read_exact(&mut body).unwrap();
                lines.push(String::from_utf8(body).unwrap());
                let path = lines[0].split_whitespace().nth(1).unwrap_or_default().to_string();
                let _ = seen_tx.send(lines);
                let (status, body) = match path.as_str() {
                    "/v1/enroll" => ("200 OK", r#"{"v":1,"enrolled":true}"#),
                    "/v1/titles/5" => ("200 OK", r#"{"v":1,"data":{"imdbId":"tt1","crowdRating":4.5,"keywords":[]}}"#),
                    "/v1/titles/6" => ("200 OK", r#"{"v":1,"data":null}"#),
                    "/v1/titles/7" => ("200 OK", r#"{"v":2,"data":{}}"#),
                    _ => ("401 Unauthorized", r#"{"v":1,"error":"unauthorized"}"#),
                };
                let _ = write!(conn, "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
            }
        });
        let s = State::new(std::env::temp_dir().join("filmie-nanocrowd-proxy.json"), crate::db::Db::open(":memory:"));
        let nc = NanocrowdState { base, signer: tokio::sync::OnceCell::new_with(Some(test_signer())), ..NanocrowdState::new(true) };
        assert!(nc.proxy);
        let path = |r: &Vec<String>| r[0].split_whitespace().take(2).collect::<Vec<_>>().join(" ");
        tauri::async_runtime::block_on(async {
            assert_eq!(api(&s, &nc, "/api/titles/5").await.unwrap()["crowdRating"], 4.5);
            let enrolled = seen.recv().unwrap();
            assert_eq!(path(&enrolled), "post /v1/enroll", "the first call enrolls the key");
            let b: Value = serde_json::from_str(enrolled.last().unwrap()).unwrap();
            assert_eq!(b["kid"], "ea4a6c63e29c520a");
            let work: u64 = b["work"].as_str().unwrap().parse().unwrap();
            let message = signing::enroll_message("ea4a6c63e29c520a", b["pub"].as_str().unwrap(), b["ts"].as_u64().unwrap(), work);
            assert!(signing::zero_bits(&message) >= signing::ENROLL_BITS);
            assert_eq!(b["sig"].as_str().unwrap().len(), 86);
            let req = seen.recv().unwrap();
            assert_eq!(path(&req), "get /v1/titles/5");
            for h in ["x-filmie-key: ea4a6c63e29c520a", "x-filmie-time: ", "x-filmie-nonce: ", "x-filmie-signature: "] {
                assert!(req.iter().any(|l| l.starts_with(h)), "{h}");
            }
            assert!(!req.iter().any(|l| l.starts_with("authorization")));
            assert_eq!(api(&s, &nc, "/api/titles/6").await.unwrap(), json!({}));
            assert!(api(&s, &nc, "/api/titles/7").await.unwrap_err().contains("unknown schema"));
            assert!(api(&s, &nc, "/api/titles/8").await.unwrap_err().contains("refused this install's key"));
            let rest: Vec<String> = (0..5).map(|_| path(&seen.recv().unwrap())).collect();
            // A refused key enrolls again once, then gives up.
            assert_eq!(rest, ["get /v1/titles/6", "get /v1/titles/7", "get /v1/titles/8", "post /v1/enroll", "get /v1/titles/8"]);
            nc.set_on(false).await;
            assert_eq!(api(&s, &nc, "/api/titles/5").await.unwrap_err(), OFF);
            assert!(seen.recv_timeout(Duration::from_millis(300)).is_err());
        });
    }

    #[cfg(feature = "store")]
    #[test]
    fn the_proof_of_work_counts_leading_zero_bits() {
        assert_eq!(signing::zero_bits(""), 0); // SHA-256("") starts e3
        let w = signing::work("k", "p", 1);
        assert!(signing::zero_bits(&signing::enroll_message("k", "p", 1, w)) >= signing::ENROLL_BITS);
        assert!((0..w).all(|x| signing::zero_bits(&signing::enroll_message("k", "p", 1, x)) < signing::ENROLL_BITS), "the first one");
    }
}
