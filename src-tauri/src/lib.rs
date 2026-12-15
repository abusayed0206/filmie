mod adblock;
mod db;
mod keys;
mod nanocrowd;
mod ratings;
mod trakt;
#[cfg(all(windows, feature = "store"))]
mod ubol;

use serde_json::{Value, json};
use std::collections::BTreeMap;
use std::path::PathBuf;
use tauri::{Manager, Url, WebviewUrl, WebviewWindowBuilder, webview::NewWindowResponse};
#[cfg(desktop)]
use tauri::{Theme, window::Color};
use tauri_plugin_opener::OpenerExt;

/// The Store build keeps its data and WebView profile apart, so it never reads or changes a direct install's.
const STORE: bool = cfg!(feature = "store");

/// This build's folder under one of the app's data folders.
fn variant_dir(base: PathBuf, store: bool) -> PathBuf {
    if store { base.join("Store") } else { base }
}

const INJECT_PLAYER: &str = r##"
(() => {
  const top = (() => { try { return window.top === window; } catch { return false; } })();
  if (top || !/^https?:$/.test(location.protocol) || location.hostname === 'tauri.localhost') return;
  // Trailers. YouTube's terms forbid changing its player, and this script clicks settings menus and removes nodes.
  if (/(^|\.)youtube(-nocookie)?\.com$/.test(location.hostname)) return;

  const adSrc = /(doubleclick\.net|googlesyndication\.com|googleadservices\.com|adservice\.google|popads|popcash|propellerads|onclickads|adsterra|highperformanceformat|juicyads|exoclick|trafficjunky|revcontent|mgid\.com|taboola\.com|outbrain\.com)/i;
  const adNode = '[id*="ad-overlay" i],[class*="ad-overlay" i],[id*="ad-banner" i],[class*="ad-banner" i],[id^="div-gpt-ad" i],[id^="google_ads" i],[class*="adsbygoogle" i],[data-ad-slot],[data-ad-client],[aria-label*="advertisement" i]';
  const drop = root => {
    try {
      root.querySelectorAll('iframe').forEach(f => { if (adSrc.test(f.src || '')) f.remove(); });
      root.querySelectorAll(adNode).forEach(el => el.remove());
    } catch {}
  };
  const watchAds = () => {
    drop(document);
    try {
      new MutationObserver(ms => {
        for (const m of ms) for (const n of m.addedNodes) {
          if (n.nodeType !== 1) continue;
          if (n.tagName === 'IFRAME' && adSrc.test(n.src || '')) { n.remove(); continue; }
          if (n.matches && n.matches(adNode)) { n.remove(); continue; }
          drop(n);
        }
      }).observe(document.documentElement, { childList: true, subtree: true });
    } catch {}
  };
  const rootReady = fn => {
    if (document.documentElement) return fn();
    try {
      const mo = new MutationObserver(() => { if (document.documentElement) { mo.disconnect(); fn(); } });
      mo.observe(document, { childList: true });
    } catch {}
  };
  rootReady(watchAds);
  document.addEventListener('DOMContentLoaded', () => drop(document), { once: true });

  let quality = '1080p';
  let probe = false; // a hidden frame in the app's server race: kept muted, and only reports its video height
  // Buffers 3 minutes ahead in players built on a global hls.js, so seeking within that needs no network.
  // shortcut: players that bundle hls.js privately (or play DASH) keep their own buffer; reach them only if one exposes a config.
  const AHEAD = 180;
  const tuneConfig = c => {
    if (!c || typeof c !== 'object') return c;
    const out = { ...c };
    if (!(out.maxBufferLength >= AHEAD)) out.maxBufferLength = AHEAD;
    if (!(out.maxMaxBufferLength >= AHEAD * 2)) out.maxMaxBufferLength = AHEAD * 2;
    if (!(out.maxBufferSize >= 300e6)) out.maxBufferSize = 300e6;
    // Played-out video counts against the same memory, so keep only a minute behind.
    if (!(out.backBufferLength <= 60)) out.backBufferLength = 60;
    return out;
  };
  const tuneHls = H => {
    if (typeof H !== 'function' || H.__filmie || typeof H.isSupported !== 'function') return H;
    // Wraps the constructor rather than DefaultConfig, since a page's own `new Hls(config)` overrides the defaults.
    const T = class extends H { constructor(c, ...r) { super(tuneConfig(c || {}), ...r); } };
    try { Object.defineProperty(T, '__filmie', { value: true }); } catch {}
    return T;
  };
  try {
    let hls = tuneHls(window.Hls);
    Object.defineProperty(window, 'Hls', { configurable: true, enumerable: true, get: () => hls, set: v => { hls = tuneHls(v); } });
  } catch {}
  let applied = null;
  let timer = null;
  let tickN = 0;
  let uiN = 0;
  const target = () => quality === 'auto' ? 0 : +quality.replace(/p$/i, '');
  const visible = el => {
    try {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 1 && r.height > 1 && s.display !== 'none' && s.visibility !== 'hidden' && s.opacity !== '0';
    } catch { return false; }
  };
  const label = el => (el.getAttribute?.('aria-label') || el.title || el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  const deep = (root, sel, out = []) => {
    try { root.querySelectorAll(sel).forEach(e => out.push(e)); } catch {}
    try { root.querySelectorAll('*').forEach(e => { if (e.shadowRoot) deep(e.shadowRoot, sel, out); }); } catch {}
    return out;
  };
  const click = el => {
    try { el.scrollIntoView({ block: 'center', inline: 'center' }); } catch {}
    for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
      try { el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window })); } catch {}
    }
    try { el.click(); } catch {}
  };
  let autoDone = false;
  const autoPlay = () => {
    if (autoDone) return;
    try {
      const v = [...document.querySelectorAll('video')].find(x => x.readyState > 0);
      if (v) {
        if (!v.paused) { autoDone = true; return; }
        if (probe) v.muted = true; // probes have no autoplay permission, so only a muted video may start
        const p = v.play();
        if (p && p.then) p.then(() => { autoDone = true; }).catch(() => {});
        else autoDone = true;
        return;
      }
      const b = document.querySelector('#bigPlay, .jw-bigplay');
      if (b && visible(b)) { click(b); autoDone = true; }
    } catch {}
  };
  const startPlay = () => {
    autoPlay();
    setTimeout(autoPlay, 1500);
    setTimeout(autoPlay, 4000);
    setTimeout(autoPlay, 8000);
  };
  rootReady(startPlay);
  const norm = q => {
    const s = String(q ?? '').toLowerCase();
    if (s === 'auto') return 'auto';
    const n = +((s.match(/(\d{3,4})/) || [])[1] || 0);
    if (n >= 2160) return '2160p';
    if (n >= 1080) return '1080p';
    if (n >= 720) return '720p';
    if (n >= 480) return '480p';
    return '1080p';
  };
  const levels = p => {
    try { return (p.getQualityLevels() || []).map((l, i) => ({ i, h: +l.height || +((String(l.label || '').match(/(\d{3,4})/) || [])[1] || 0), a: /auto/i.test(String(l.label || '')), label: String(l.label || '') })); } catch { return []; }
  };
  const best = (ls, h) => {
    const exact = ls.find(l => !l.a && (l.h === h || new RegExp('^' + h + 'p?$', 'i').test(l.label)));
    if (exact) return exact.i;
    const hs = ls.filter(l => !l.a && l.h > 0);
    if (!hs.length) return -1;
    const lower = hs.filter(l => l.h <= h).sort((a, b) => b.h - a.h)[0];
    return (lower || hs.sort((a, b) => a.h - b.h)[0]).i;
  };
  const jw = () => {
    try {
      const f = window.jwplayer;
      if (typeof f !== 'function') return null;
      const p = f();
      return p && typeof p.getQualityLevels === 'function' ? p : null;
    } catch { return null; }
  };
  const apply = () => {
    if (quality === 'auto' || applied === quality) return true;
    const p = jw();
    if (p) {
      const ls = levels(p);
      if (!ls.length) return false;
      const i = best(ls, target());
      if (i < 0) return false;
      let cur = null; try { cur = p.getCurrentQuality(); } catch {}
      if (cur !== i) { try { p.setCurrentQuality(i); } catch {} }
      applied = quality;
      return true;
    }
    if (uiN >= 3) return false;
    const h = target();
    const opt = deep(document, 'button,[role="option"],[role="menuitemradio"],[role="menuitem"],li,a').find(el => visible(el) && !/auto/i.test(label(el)) && new RegExp('^' + h + 'p?$', 'i').test(label(el)));
    if (opt) {
      click(opt.closest('button,[role="option"],[role="menuitemradio"],[role="menuitem"],[tabindex],li') || opt);
      applied = quality;
      return true;
    }
    const q = deep(document, 'button,[role="button"],[aria-label],[tabindex]').find(el => visible(el) && /^(quality|settings)$/i.test(label(el)));
    if (q) { uiN++; click(q.closest('button,[role="button"],[tabindex]') || q); return false; }
    return false;
  };
  const stop = () => { if (timer) { clearInterval(timer); timer = null; } };
  const tick = () => {
    tickN++;
    if (quality === 'auto' || applied === quality) { stop(); return; }
    if (apply()) { stop(); return; }
    if (tickN >= 40) stop();
  };
  const start = () => {
    if (timer || quality === 'auto' || applied === quality) return;
    timer = setInterval(tick, 750);
    setTimeout(tick, 800);
  };
  const relay = q => {
    try {
      document.querySelectorAll('iframe').forEach(f => {
        try { f.contentWindow.postMessage({ __filmieQuality: q }, '*'); } catch {}
        if (probe) try { f.contentWindow.postMessage({ __filmieProbe: 1 }, '*'); } catch {}
      });
    } catch {}
  };
  const watchFrames = () => {
    try {
      document.querySelectorAll('iframe').forEach(f => {
        if (f.__filmieQ) return;
        f.__filmieQ = 1;
        f.addEventListener('load', () => relay(quality));
      });
      new MutationObserver(ms => {
        for (const m of ms) for (const n of m.addedNodes) {
          if (n.nodeType !== 1) continue;
          if (n.tagName === 'IFRAME') { if (!n.__filmieQ) { n.__filmieQ = 1; n.addEventListener('load', () => relay(quality)); } }
          else if (n.querySelectorAll) n.querySelectorAll('iframe').forEach(f => { if (!f.__filmieQ) { f.__filmieQ = 1; f.addEventListener('load', () => relay(quality)); } });
        }
      }).observe(document.documentElement, { childList: true, subtree: true });
    } catch {}
  };
  rootReady(watchFrames);

  // Reports playback to the app for its local "Recently played" list. Short videos are usually ads.
  let reported = -1;
  setInterval(() => {
    try {
      const list = document.querySelectorAll('video');
      const videos = list.length ? [...list] : deep(document, 'video');
      const v = videos.filter(x => Number.isFinite(x.duration) && x.duration >= 60).sort((a, b) => b.duration - a.duration)[0];
      if (probe || !v || v.currentTime < 1 || v.currentTime === reported) return;
      reported = v.currentTime;
      window.top.postMessage({ __filmieProgress: { t: v.currentTime, d: v.duration } }, '*');
    } catch {}
  }, 5000);

  // Reports the tallest main video to the app, which races its servers on it.
  let tallest = 0;
  let heightTicks = 0;
  setInterval(() => {
    // Every second through the race, then every 5 so idle frames don't walk their DOM forever.
    if (++heightTicks > 30 && heightTicks % 5) return;
    try {
      const list = document.querySelectorAll('video');
      const videos = list.length ? [...list] : deep(document, 'video');
      if (probe) videos.forEach(x => { x.muted = true; });
      const v = videos.filter(x => Number.isFinite(x.duration) && x.duration >= 60).sort((a, b) => b.duration - a.duration)[0];
      if (!v) return;
      const p = jw();
      const h = Math.max(v.videoHeight || 0, ...(p ? levels(p).map(l => l.h) : []));
      if (h <= tallest) return;
      tallest = h;
      window.top.postMessage({ __filmieVideo: { h } }, '*');
    } catch {}
  }, 1000);

  window.addEventListener('message', e => {
    const d = e.data;
    if (d && typeof d === 'object' && d.__filmieProbe && !probe) { probe = true; relay(quality); return; }
    if (!d || typeof d !== 'object' || !('__filmieQuality' in d)) return;
    const q = norm(d.__filmieQuality);
    if (q !== quality) { quality = q; applied = null; tickN = 0; uiN = 0; stop(); }
    relay(q);
    if (q === 'auto') { applied = 'auto'; stop(); return; }
    start();
  });
  setTimeout(() => { if (!applied) start(); }, 1000);
})();
"##;

// Every pop-up is denied. Only links to these sites open, in the system browser.
const EXTERNAL_HOSTS: &[&str] = &[
    "imdb.com",
    "letterboxd.com",
    "trakt.tv",
    "themoviedb.org",
    "rottentomatoes.com",
    "metacritic.com",
    "youtube.com",
    "myanimelist.net",
    "mdblist.com",
    "github.com",
];

fn is_external_allowed(url: &Url) -> bool {
    url.scheme() == "https" && url.host_str().is_some_and(|h| EXTERNAL_HOSTS.iter().any(|d| h == *d || h.ends_with(&format!(".{d}"))))
}

/// Every pop-up is denied, and a link to an allowed site opens in the system browser instead.
fn open_outside(app: &tauri::AppHandle, url: &Url) -> NewWindowResponse<tauri::Wry> {
    if is_external_allowed(url) {
        let _ = app.opener().open_url(url.as_str(), None::<&str>);
    }
    NewWindowResponse::Deny
}

fn is_app_page(url: &Url) -> bool {
    matches!(url.scheme(), "http" | "https") && url.host_str() == Some("tauri.localhost") && url.port().is_none()
}

/// The trailer window may only ever show its own page.
fn is_trailer_page(url: &Url) -> bool {
    is_app_page(url) && url.path() == "/trailer.html"
}

/// Capabilities only cover plugins: a window without one could still call these commands, so only "main" may.
fn may_invoke(label: &str) -> bool {
    label == "main"
}

fn main_only<R: tauri::Runtime>(
    commands: impl Fn(tauri::ipc::Invoke<R>) -> bool + Send + Sync + 'static,
) -> impl Fn(tauri::ipc::Invoke<R>) -> bool + Send + Sync + 'static {
    move |invoke| {
        if !may_invoke(invoke.message.webview_ref().label()) {
            invoke.resolver.reject("only Filmie's main window may call its commands");
            return true;
        }
        commands(invoke)
    }
}

async fn tmdb_fetch(s: &trakt::State, path: &str, query: &BTreeMap<String, String>) -> Result<Value, String> {
    let res = s
        .http
        .get(format!("https://api.themoviedb.org/3{path}"))
        .query(&[("api_key", keys::TMDB.as_str())])
        .query(query)
        .send()
        .await
        // reqwest names the URL in its errors, and this one carries the API key.
        .map_err(|e| e.without_url().to_string())?;
    let status = res.status();
    trakt::log_request("tmdb", "GET", status.as_u16(), path);
    // An error page may not be JSON; the status still says what went wrong, and art() needs to see a 404.
    let body: Value = if status.is_success() {
        res.json().await.map_err(|e| e.without_url().to_string())?
    } else {
        res.json().await.unwrap_or(Value::Null)
    };
    if status.is_success() {
        Ok(body)
    } else {
        Err(format!("{} TMDB: {}", status.as_u16(), body["status_message"].as_str().unwrap_or("request failed")))
    }
}

#[tauri::command]
async fn tmdb(s: tauri::State<'_, trakt::State>, path: String, query: Option<BTreeMap<String, String>>) -> Result<Value, String> {
    if !path.starts_with('/') {
        return Err("bad path".into());
    }
    tmdb_cached(&s, &path, &query.unwrap_or_default()).await
}

/// A TMDB GET through the local cache, for the frontend and for other commands.
pub(crate) async fn tmdb_cached(s: &trakt::State, path: &str, query: &BTreeMap<String, String>) -> Result<Value, String> {
    // Airing shows gain episodes; a movie's details rarely change. TMDB's terms allow caching for up to 6 months.
    let ttl = if path.starts_with("/find/") || path.ends_with("/external_ids") {
        30 * 86_400 // an IMDb id always maps to the same TMDB id
    } else if path.starts_with("/movie/") {
        7 * 86_400
    } else {
        86_400
    };
    // The key leaves out the API key, and BTreeMap keeps the query in a stable order.
    let key = format!("tmdb {path} {}", serde_json::to_string(query).map_err(|e| e.to_string())?);
    s.db.through(&key, ttl, false, tmdb_fetch(s, path, query)).await
}

/// A title's external ids, for the ratings lookup. A 404 is remembered as `{}`, as `art` does, so a title TMDB has
/// dropped isn't asked for again, and only a few run at once, since one page of cards can ask for many.
pub(crate) async fn tmdb_ids(s: &trakt::State, kind: &str, id: u64) -> Result<Value, String> {
    static TURNS: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(6);
    let path = format!("/{kind}/{id}/external_ids");
    // The same key tmdb_cached would use, so either fills the cache for the other.
    let fetch = async {
        let _turn = TURNS.acquire().await.map_err(|e| e.to_string())?;
        match tmdb_fetch(s, &path, &BTreeMap::new()).await {
            Err(e) if e.starts_with("404") => Ok(json!({})),
            other => other,
        }
    };
    s.db.through(&format!("tmdb {path} {{}}"), 30 * 86_400, false, fetch).await
}

/// All a card draws from TMDB's record for a title: its pictures, and TMDB's own rating out of 10.
fn art_of(d: &Value) -> Value {
    json!({
        "poster": d["poster_path"].as_str().or(d["profile_path"].as_str()),
        "backdrop": d["backdrop_path"].as_str(),
        "logo": d["images"]["logos"][0]["file_path"].as_str(),
        "vote": d["vote_average"].as_f64(),
        "votes": d["vote_count"].as_u64(),
    })
}

/// Artwork for a card. Pictures rarely change, so one small entry lasts a month, whichever kind of card asks,
/// where storing the whole record for each card cost a request a day per show and many times the disk space.
#[tauri::command]
async fn art(s: tauri::State<'_, trakt::State>, kind: String, id: u64) -> Result<Value, String> {
    if !["movie", "tv", "person"].contains(&kind.as_str()) {
        return Err("bad art kind".into());
    }
    card_entry(&s, &kind, id).await
}

/// TMDB's rating for a card, `{ rating, votes }` or null, from the same entry as its pictures, so it costs no request
/// a card doesn't already make.
pub(crate) async fn tmdb_rating(s: &trakt::State, kind: &str, id: u64) -> Value {
    match card_entry(s, kind, id).await {
        Ok(a) if a["votes"].as_u64().unwrap_or(0) > 0 => json!({ "rating": a["vote"], "votes": a["votes"] }),
        _ => Value::Null,
    }
}

async fn card_entry(s: &trakt::State, kind: &str, id: u64) -> Result<Value, String> {
    // Ranking a long list asks for many at once, where cards on screen ask a few at a time.
    static TURNS: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(6);
    let query = BTreeMap::from([
        ("append_to_response".to_string(), "images".to_string()),
        ("include_image_language".to_string(), "en,null".to_string()),
    ]);
    let path = format!("/{kind}/{id}");
    let fetch = async {
        let _turn = TURNS.acquire().await.map_err(|e| e.to_string())?;
        match tmdb_fetch(s, &path, &query).await {
            Ok(d) if STORE && d["adult"].as_bool() != Some(false) => Ok(json!({})),
            Ok(d) => Ok(art_of(&d)),
            // Gone from TMDB, so remember that rather than asking again for every card.
            Err(e) if e.starts_with("404") => Ok(json!({})),
            Err(e) => Err(e),
        }
    };
    // Never serve Store artwork cached before the adult flag was checked.
    let prefix = if STORE { "screened-card" } else { "card" };
    s.db.through(&format!("{prefix} {kind} {id}"), 30 * 86_400, false, fetch).await
}

/// What the page can't know by itself: whether this is the Store build, and whether Nanocrowd is on.
#[tauri::command]
async fn build_info(app: tauri::AppHandle) -> Value {
    let nc = app.state::<nanocrowd::NanocrowdState>();
    let mut info = json!({ "store": STORE, "nanocrowd": nc.is_on(), "pilot": cfg!(feature = "store-pilot") });
    if let Some(status) = app.try_state::<tokio::sync::watch::Receiver<&'static str>>() {
        let mut status = status.inner().clone();
        let ready = tokio::time::timeout(std::time::Duration::from_secs(8), status.wait_for(|s| !s.is_empty())).await;
        info["ubol"] = json!(ready.ok().and_then(Result::ok).map_or("failed", |s| *s));
    }
    info
}

// The trailer has its own window, so reloading Settings alone would leave it playing.
#[tauri::command]
async fn trailer_close(app: tauri::AppHandle) -> Result<(), String> {
    #[cfg(mobile)]
    let _ = app;
    #[cfg(desktop)]
    if let Some(old) = app.get_webview_window("trailer") {
        old.destroy().map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Plays a YouTube video in a window of its own, whose WebView2 profile runs no extensions and no INJECT_PLAYER, so
/// YouTube's player plays exactly as YouTube serves it. The window holds only `trailer.html` with YouTube's iframe,
/// has no IPC (capabilities name only "main", and `may_invoke` refuses it the app's commands), stays on trailer.html,
/// and keeps the main window's rule for pop-ups.
#[tauri::command]
async fn trailer_open(app: tauri::AppHandle, key: String, title: String) -> Result<(), String> {
    if key.is_empty() || key.len() > 20 || !key.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_') {
        return Err("not a YouTube video id".into());
    }
    #[cfg(mobile)]
    return Err(format!("no trailer window on this platform for {title}"));
    #[cfg(desktop)]
    {
        trailer_close(app.clone()).await?;
        let main = app.get_webview_window("main").ok_or("no main window")?;
        let dir = variant_dir(app.path().app_local_data_dir().map_err(|e| e.to_string())?, STORE).join("Trailer");
        let handle = app.clone();
        let window_title = if title.trim().is_empty() { "Trailer".to_string() } else { title.clone() };
        WebviewWindowBuilder::new(&app, "trailer", WebviewUrl::App("trailer.html".into()))
            .title(window_title)
            .initialization_script(format!("window.__filmieTrailer = {};", json!({ "key": key, "title": title })))
            .data_directory(dir)
            .on_navigation(is_trailer_page)
            .on_new_window(move |url, _| open_outside(&handle, &url))
            .inner_size(1024.0, 576.0)
            .min_inner_size(400.0, 225.0)
            .background_color(Color(0, 0, 0, 255))
            .theme(Some(Theme::Dark))
            .parent(&main)
            .map_err(|e| e.to_string())?
            .build()
            .map_err(|e| e.to_string())?;
        Ok(())
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            #[cfg(windows)]
            keyring_core::set_default_store(windows_native_keyring_store::Store::new()?);
            let data_dir = match trakt::test_dir() {
                Some(dir) => dir,
                None => variant_dir(app.path().app_data_dir()?, STORE),
            };
            std::fs::create_dir_all(&data_dir)?;
            #[cfg(desktop)]
            let adblock_off = data_dir.join(adblock::OFF_FILE).exists();
            app.manage(trakt::State::new(data_dir.join("library.json"), db::Db::open(data_dir.join("filmie.sqlite3"))));
            let saved = std::fs::read_to_string(data_dir.join(nanocrowd::SWITCH_FILE)).ok();
            app.manage(nanocrowd::NanocrowdState::new(nanocrowd::starts_on(saved.as_deref(), STORE)));
            app.manage(ratings::MdbState::default());
            // Ready before the first title page asks: from the database after the first launch, so usually no request.
            // The rating index follows: from the database too, except about once a week, when it costs 25 requests.
            let warm = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let (nc, s) = (warm.state::<nanocrowd::NanocrowdState>(), warm.state::<trakt::State>());
                if nc.is_on()
                    && let Err(e) = nc.token(&s).await.and(nc.rating_index(&s).await.map(|_| ()))
                {
                    eprintln!("{e}");
                }
            });

            let handle = app.handle().clone();
            #[allow(unused_mut)]
            let mut window = WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
                .title("Filmie")
                .initialization_script_for_all_frames(INJECT_PLAYER)
                // Stops embedded players from redirecting the whole app to an ad.
                .on_navigation(is_app_page)
                .on_new_window(move |url, _| open_outside(&handle, &url));
            #[cfg(all(windows, feature = "store"))]
            let extension = ubol::prepare(app, adblock_off);
            // Sizing, theme and browser extensions are desktop-only; Android uses the activity's window.
            #[cfg(desktop)]
            {
                window = window
                    .inner_size(1280.0, 820.0)
                    .min_inner_size(800.0, 500.0)
                    // Matches --bg in style.css, so the window never flashes white or gets a light title bar.
                    .background_color(Color(21, 20, 24, 255))
                    .theme(Some(Theme::Dark));
                if STORE {
                    window = window.data_directory(variant_dir(app.path().app_local_data_dir()?, true));
                }
                #[cfg(all(windows, feature = "store"))]
                {
                    window = window.browser_extensions_enabled(extension.is_some());
                }
                #[cfg(not(all(windows, feature = "store")))]
                {
                    let extensions = app.path().resource_dir().ok().map(|p| p.join("extensions")).filter(|p| p.is_dir()).or_else(|| {
                        let p = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("extensions");
                        p.is_dir().then_some(p)
                    });
                    if let Some(extensions) = extensions.filter(|_| !adblock_off) {
                        window = window.browser_extensions_enabled(true).extensions_path(extensions);
                    }
                }
            }
            let _main = window.build()?;
            #[cfg(all(windows, feature = "store"))]
            if let Some((path, status)) = extension
                && let Err(e) = _main.with_webview(move |view| ubol::register(view, path, status))
            {
                eprintln!("uBOL webview: {e}");
            }
            Ok(())
        })
        .invoke_handler(main_only(tauri::generate_handler![
            tmdb,
            art,
            build_info,
            trailer_open,
            trailer_close,
            trakt::trakt,
            trakt::device_start,
            trakt::device_poll,
            trakt::sign_out,
            trakt::status,
            trakt::sync,
            trakt::library,
            trakt::avatar,
            trakt::history_sync,
            db::history_save,
            db::history_list,
            db::history_clear,
            db::cache_info,
            db::cache_clear,
            db::stats,
            nanocrowd::nanocrowd_title_info,
            nanocrowd::nanocrowd_tier,
            nanocrowd::nanocrowd_set,
            ratings::ratings,
            ratings::mdblist_status,
            ratings::mdblist_set_key,
            ratings::mdblist_forget_key,
            adblock::adblock_info,
            adblock::adblock_off,
            adblock::adblock_update
        ]))
        .run(tauri::generate_context!())
        .expect("error while running Filmie");
}
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_store_build_moves_its_data() {
        let base = PathBuf::from("data");
        assert_eq!(variant_dir(base.clone(), false), base);
        assert_eq!(variant_dir(base.clone(), true), base.join("Store"));
    }

    #[test]
    fn art_keeps_only_what_a_card_draws() {
        let movie = json!({ "title": "x", "poster_path": "/p.jpg", "backdrop_path": "/b.jpg", "images": { "logos": [{ "file_path": "/l.png" }, { "file_path": "/m.png" }] } });
        let mut movie = movie;
        movie["vote_average"] = json!(7.5);
        movie["vote_count"] = json!(1200);
        assert_eq!(art_of(&movie), json!({ "poster": "/p.jpg", "backdrop": "/b.jpg", "logo": "/l.png", "vote": 7.5, "votes": 1200 }));
        assert_eq!(
            art_of(&json!({ "profile_path": "/f.jpg" })),
            json!({ "poster": "/f.jpg", "backdrop": null, "logo": null, "vote": null, "votes": null })
        );
        assert_eq!(
            art_of(&json!({ "poster_path": null, "images": { "logos": [] } })),
            json!({ "poster": null, "backdrop": null, "logo": null, "vote": null, "votes": null })
        );
    }

    #[test]
    fn external_links_allowlist() {
        let ok = |u: &str| is_external_allowed(&Url::parse(u).unwrap());
        assert!(ok("https://www.imdb.com/title/tt0372784/"));
        assert!(ok("https://letterboxd.com/tmdb/272/"));
        assert!(ok("https://auth.trakt.tv/activate"));
        assert!(!ok("http://www.imdb.com/")); // https only
        assert!(!ok("https://evilimdb.com/")); // suffix must be a real subdomain
        assert!(!ok("https://imdb.com.evil.io/"));
        assert!(!ok("https://ads.example.com/pop"));
    }

    #[test]
    fn only_app_pages_navigate() {
        assert!(is_app_page(&Url::parse("http://tauri.localhost/index.html").unwrap()));
        assert!(!is_app_page(&Url::parse("https://ads.example.com/").unwrap()));
        assert!(!is_app_page(&Url::parse("http://tauri.localhost:8080/").unwrap()));
        assert!(!is_app_page(&Url::parse("ftp://tauri.localhost/").unwrap()));
    }

    #[test]
    fn the_trailer_window_stays_on_its_page_and_calls_nothing() {
        let trailer = |u: &str| is_trailer_page(&Url::parse(u).unwrap());
        assert!(trailer("http://tauri.localhost/trailer.html"));
        assert!(!trailer("http://tauri.localhost/index.html"));
        assert!(!trailer("http://tauri.localhost:1/trailer.html"));
        assert!(!trailer("https://www.youtube.com/trailer.html"));
        assert!(may_invoke("main"));
        assert!(!may_invoke("trailer"));
    }
}
