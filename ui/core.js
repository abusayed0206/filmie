// Shared state and helpers: Tauri calls, preferences, fullscreen, the Trakt library mirror.
const { invoke } = window.__TAURI__.core;
const main = document.getElementById('app');
let app = main; // where pages render; a soft refresh points this at a hidden copy
const IMG = 'https://image.tmdb.org/t/p/';

// Rust caches responses in SQLite, so this only shares requests that are already in flight.
const inFlight = new Map();
function once(key, start) {
  if (!inFlight.has(key)) inFlight.set(key, start().finally(() => inFlight.delete(key)));
  return inFlight.get(key);
}
const tmdb = (path, query) => once(`tmdb ${path}${JSON.stringify(query ?? {})}`, () => invoke('tmdb', { path, query }));
function traktGet(path) {
  // Request certificates with the existing page, never a lookup per search hit or calendar entry.
  if (restricted() && /^\/(search\/(movie|show)\?|calendars\/|sync\/(playback|progress)\/|movies\/boxoffice)/.test(path) && !path.includes('extended=')) {
    path = addQuery(path, 'extended=full');
  }
  return once(`trakt ${path}`, () => invoke('trakt', { method: 'GET', path, body: null }));
}
const trakt = (method, path, body) => invoke('trakt', { method, path, body });

let user = null;      // Trakt /users/settings, null when signed out
let lib = null;       // Trakt library mirror from `sync`
let avatarUrl = null; // blob: URL of the cached Trakt avatar
let routeToken = 0;   // ignores async results that arrive after the page changed
let nowPlaying = null; // { entry, runtime } while the player is open
const pages = {};       // route name -> page function, filled in by the pages-*.js scripts

// ---------- helpers
const traktType = type => type === 'tv' ? 'show' : 'movie';
const ids = id => ({ ids: { tmdb: +id } });
const yearOf = d => (d.release_date ?? d.first_air_date ?? '').slice(0, 4);
const num = n => (n ?? 0).toLocaleString();
const icon = name => `<svg class="i" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const isAndroid = /Android/i.test(navigator.userAgent);
const fsButton = `<button class="icon-btn ghost fs-btn" title="Fullscreen${isAndroid ? '' : ' (F11)'}" aria-label="Toggle fullscreen">
  <svg class="i fs-on" aria-hidden="true"><use href="#i-expand"/></svg><svg class="i fs-off" aria-hidden="true"><use href="#i-shrink"/></svg></button>`;

// Runs a button's action with the button disabled; errors go to the toast.
const busy = (el, fn) => el && (el.onclick = async () => { el.disabled = true; try { await fn(); } catch (e) { toast(e); } el.disabled = false; });

let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = String(msg?.message ?? msg);
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 5000);
}

function getSources() {
  try {
    const saved = localStorage.getItem('sources');
    return saved === null ? defaultSources(build.store) : JSON.parse(saved);
  } catch { return []; }
}
function getServer(count) {
  try { return Math.min(+localStorage.getItem('server') || 0, count - 1); } catch { return 0; }
}
function getMode() {
  try { return modeOf(localStorage.getItem('mode')); } catch { return 'media'; }
}
const saveMode = m => { try { localStorage.setItem('mode', modeOf(m)); } catch {} };
const setMode = m => { saveMode(m); route({ soft: true }); };
const forMode = (media, show, movie) => ({ media, show, movie })[getMode()];
// Search adds People and Lists to the switch. They mean nothing elsewhere, so picking one leaves the saved mode alone.
let searchOnly = null;
const getSearchMode = () => searchOnly ?? getMode();
function setSearchMode(m) {
  if (build.store && m === 'list') return;
  searchOnly = MODES.includes(m) ? null : m;
  if (!searchOnly) saveMode(m);
  route({ soft: true });
}

// Filters: pages with `filters: 'global'` share one saved set. 'local' pages keep their own until the app closes, and
// any other name is a set shared by the pages using it, also until the app closes. A person's saved default is where
// all start. A set holds Trakt's filters and Filmie's local rating sort and filters, and each page says which it takes.
function readStoredFilters(key) {
  try { return cleanFilters(JSON.parse(localStorage.getItem(key))); } catch { return {}; }
}
function hasStored(key) {
  try { return localStorage.getItem(key) !== null; } catch { return false; }
}
const savedDefaultFilters = () => readStoredFilters('filters-default');
const localFilters = new Map();
let filterScope = false; // this page's `bar.filters`
let filterKinds = { trakt: false, rank: false }; // whether it takes Trakt's filters, and the local rating ones
const scopeKey = () => filterScope === 'local' ? location.hash : filterScope;
function storedFilters() {
  if (filterScope === 'global') return hasStored('filters') ? readStoredFilters('filters') : savedDefaultFilters();
  return localFilters.get(scopeKey()) ?? savedDefaultFilters();
}
const filterApplies = key => {
  const def = filterDef(key);
  return (def.local ? filterKinds.rank : filterKinds.trakt) && (user || !def.auth);
};
// Filters that need an account would fail, or mean nothing, when signed out.
function activeFilters() {
  if (!filterScope) return {};
  return Object.fromEntries(Object.entries(storedFilters()).filter(([k]) => filterApplies(k)));
}
// Keeps what this page can't show, such as Trakt's filters while on a page that only takes the rating ones.
const keepHidden = (stored, next) => ({ ...Object.fromEntries(Object.entries(stored).filter(([k]) => !filterApplies(k))), ...cleanFilters(next) });
function setActiveFilters(filters) {
  const all = keepHidden(storedFilters(), filters);
  if (filterScope === 'global') { try { localStorage.setItem('filters', JSON.stringify(all)); } catch {} }
  else localFilters.set(scopeKey(), all);
}
const saveDefaultFilters = f => { try { localStorage.setItem('filters-default', JSON.stringify(keepHidden(savedDefaultFilters(), f))); } catch {} };
const defaultFiltersHere = () => Object.fromEntries(Object.entries(savedDefaultFilters()).filter(([k]) => filterApplies(k)));
const withFilters = path => addQuery(path, filterQuery(activeFilters(), build.store));
// The local rating sort and filters on this page.
const currentRank = () => usableRank(rankSpec(activeFilters()), usableRating);
// Trakt's own sort orders, where a page has them (`bar.sorts`). Each page remembers its choice until the app closes,
// so Back returns to the same order. The filter drawer sets it.
const sortChoice = new Map();
const chosenSort = sorts => sorts.find(s => s.value === sortChoice.get(location.hash)) ?? sorts[0];
const setServer = i => { try { localStorage.setItem('server', i); } catch {} };
// Auto races the servers each time the player opens. It is on until a server is picked by hand in the player.
function getAutoServer() {
  try { return localStorage.getItem('server-auto') !== 'off'; } catch { return true; }
}
// With Auto on, a title keeps the server that won its race, by name, so its next episodes skip the race.
// shortcut: kept for the last 200 titles, oldest dropped first; raise it if people ask.
const serverMemory = () => { try { return JSON.parse(localStorage.getItem('server-for')) ?? {}; } catch { return {}; } };
const rememberedServer = (type, id) => serverMemory()[`${type}:${id}`];
function rememberServer(type, id, source) {
  const memory = serverMemory();
  delete memory[`${type}:${id}`];
  memory[`${type}:${id}`] = source.name;
  const keys = Object.keys(memory);
  for (const k of keys.slice(0, Math.max(0, keys.length - 200))) delete memory[k];
  try { localStorage.setItem('server-for', JSON.stringify(memory)); } catch {}
}
// From Rust: whether this is the Store build, and whether Nanocrowd ("Deep recommendations") is on.
const restricted = () => build.store && !build.expanded;
const norm = (x, type) => build.pending || build.store && !storeAllows(x?.movie ?? x?.show ?? x, build.expanded) ? null : normalizeTitle(x, type);
const contentNotice = 'Hidden by the Store content filter. See Settings for higher-rated content.';
async function traktTitle(type, id) {
  const tt = traktType(type);
  try {
    const matches = await traktGet(`/search/tmdb/${id}?type=${tt}`);
    const found = matches[0]?.[tt];
    return found ? await traktGet(`/${tt}s/${found.ids.trakt}?extended=full`) : null;
  } catch (e) {
    console.warn('Trakt lookup failed', e);
    return null;
  }
}
function titleData(type, id, details = false) {
  if (!build.store) return tmdb(`/${type}/${id}`, details ? { append_to_response: 'external_ids,videos,credits' } : undefined);
  if (!['movie', 'tv'].includes(type) || !Number.isSafeInteger(id) || id < 1) throw new Error(contentNotice);
  const ratings = type === 'tv' ? 'content_ratings' : 'release_dates';
  return tmdb(`/${type}/${id}`, { append_to_response: 'external_ids,videos,credits,' + ratings });
}

let build = { store: false, nanocrowd: true, pending: true };
// Guessing would be worse than stopping: the Store build's defaults (the demo server, Nanocrowd off, the trailer
// window) differ, so a second failure is thrown for start-up to show.
const refreshBuild = async () => {
  build = await retryOnce(() => invoke('build_info'));
  if (build.store) {
    try { build.expanded = localStorage.getItem('store-expanded') === 'yes'; } catch { build.expanded = false; }
  }
  if (build.ubol) {
    build.blockerWanted = build.ubol !== 'off';
    if (build.ubol === 'failed') toast(blockerStatus(build.ubol, true));
  }
  if (build.store) document.querySelectorAll('[data-nav="lists/liked"], [data-nav="lists/shared"]').forEach(a => a.remove());
  showNanocrowd();
};
// Vibes lists only Nanocrowd's films, so its rail item goes while Nanocrowd is off.
const showNanocrowd = () => document.querySelectorAll('[data-nav="discover/vibes"]').forEach(a => { a.hidden = !build.nanocrowd; });
async function setNanocrowd(on) {
  await invoke('nanocrowd_set', { on });
  build = { ...build, nanocrowd: on };
  clearRatingMemo();
  showNanocrowd();
}
const getVibesUnwatched = () => { try { return localStorage.getItem('vibes-show') === 'unwatched'; } catch { return false; } };
const setVibesUnwatched = on => { try { localStorage.setItem('vibes-show', on ? 'unwatched' : 'all'); } catch {} };
const setAutoServer = on => { try { localStorage.setItem('server-auto', on ? 'on' : 'off'); } catch {} };
const setSources = list => { localStorage.setItem('sources', JSON.stringify(list)); syncAdblock(); };
const getAdblock = () => { if (build.ubol) return build.blockerWanted; try { return localStorage.getItem('adblock') !== 'off'; } catch { return true; } };
const setAdblock = async on => {
  if (!isAndroid) await invoke('adblock_off', { off: !on });
  if (build.ubol) build.blockerWanted = on;
  else localStorage.setItem('adblock', on ? 'on' : 'off');
  syncAdblock();
};
// AdBlocker.kt refuses the requests. It never blocks the servers someone added themselves, whatever the list says.
function syncAdblock() {
  if (isAndroid) window.FilmiePlayer?.postMessage(`adblock ${JSON.stringify({ on: getAdblock(), allow: sourceHosts(getSources()) })}`);
}
const updateAdblock = () => invoke('adblock_update').then(syncAdblock);
function getQuality() {
  try { return qualityOf(localStorage.getItem('quality')); } catch { return '1080p'; }
}
const setQuality = q => { try { localStorage.setItem('quality', qualityOf(q)); } catch {} };
const closeMenus = except => document.querySelectorAll('.server-picker, .episode-picker').forEach(p => {
  if (p === except) return;
  p.querySelector('.server-menu, .episode-menu').hidden = true;
  p.querySelector('[aria-haspopup="true"]').setAttribute('aria-expanded', 'false');
});
document.addEventListener('click', ev => closeMenus(ev.target.closest('.server-picker, .episode-picker')));
// Clicks inside the video iframe never reach this page; they only show up as focus moving to the iframe.
window.addEventListener('blur', () => { if (document.activeElement?.tagName === 'IFRAME') closeMenus(); });
document.addEventListener('keydown', ev => {
  if (ev.key !== 'Escape') return;
  if (!document.querySelector('.server-menu:not([hidden]), .episode-menu:not([hidden])')) return;
  ev.stopImmediatePropagation(); // Escape closes the menu first; another press leaves fullscreen
  closeMenus();
});

// ---------- fullscreen: F11, the fullscreen buttons, and the player's own fullscreen button fill the screen
const appWindow = window.__TAURI__.window.getCurrentWindow();
function syncAndroidPlayer() {
  const full = !!document.fullscreenElement;
  document.body.classList.toggle('fullscreen', full);
  window.FilmiePlayer?.postMessage(full ? 'fullscreen' : document.body.classList.contains('playing') ? 'player' : 'idle');
}
if (isAndroid) {
  // MainActivity.kt's answer to 'camera'. The app is landscape, but at start-up the screen can still report its upright size.
  window.setCamera = hole => {
    const at = cameraCurve(hole, Math.min(screen.width, screen.height));
    document.body.classList.toggle('cam', !!at);
    if (at) { document.body.style.setProperty('--cam-y', `${at.y}px`); document.body.style.setProperty('--cam-x', `${at.x}px`); }
  };
  // Turning the phone over changes no size, so this watches the cutout's own inset. It also fires once at the start.
  const cutout = document.createElement('div');
  cutout.style.cssText = 'position:fixed;visibility:hidden;height:1px;width:env(safe-area-inset-left)';
  document.body.append(cutout);
  new ResizeObserver(() => window.FilmiePlayer?.postMessage('camera')).observe(cutout);
  syncAdblock();
  // Ad addresses change all the time, so the list renews itself weekly. Without one yet, this is the first download.
  invoke('adblock_info').then(i => { if (getAdblock() && Date.now() / 1000 - i.updated > 7 * 86400) return updateAdblock(); }).catch(console.warn);
  // The router owns the playing class, including when Back removes the player.
  new MutationObserver(syncAndroidPlayer).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  syncAndroidPlayer();
  window.addEventListener('resize', () => {
    const field = document.activeElement;
    if (field?.matches('input, textarea, [contenteditable]')) field.scrollIntoView({ block: 'center' });
  });
}
let fullscreenByPlayer = false; // the window went fullscreen because the player iframe asked for it
async function setFullscreen(on) {
  if (isAndroid) {
    if (on && !document.fullscreenElement) return document.querySelector('.player-page .player')?.requestFullscreen();
    if (!on && document.fullscreenElement) return document.exitFullscreen();
    return;
  }
  await appWindow.setFullscreen(on);
  document.body.classList.toggle('fullscreen', on);
}
const toggleFullscreen = () => isAndroid ? setFullscreen(!document.fullscreenElement).catch(toast) : appWindow.isFullscreen().then(on => setFullscreen(!on)).catch(toast);
document.addEventListener('click', ev => { if (ev.target.closest('.fs-btn')) toggleFullscreen(); });
// Outside links open through window.open: on the Store build (WebView2, 2026-12-16) a click on a target="_blank" link
// never reached on_new_window, while window.open did, and on_new_window hands allowed hosts to the default browser.
document.addEventListener('click', ev => {
  const a = ev.target.closest('a[target="_blank"]');
  if (!a || ev.defaultPrevented || a.dataset.video !== undefined) return;
  ev.preventDefault();
  window.open(a.href);
});
document.addEventListener('keydown', ev => {
  if (!isAndroid && ev.key === 'F11') { ev.preventDefault(); toggleFullscreen(); }
  // A press that closes a drawer or menu shouldn't also leave fullscreen.
  else if (ev.key === 'Escape' && document.body.classList.contains('fullscreen') && !document.fullscreenElement && !document.querySelector('dialog[open], [popover]:popover-open')) setFullscreen(false).catch(toast);
});
document.addEventListener('fullscreenchange', async () => {
  if (isAndroid) return syncAndroidPlayer();
  const el = !!document.fullscreenElement;
  if (el && !(await appWindow.isFullscreen())) { fullscreenByPlayer = true; await setFullscreen(true); }
  else if (!el && fullscreenByPlayer) { fullscreenByPlayer = false; await setFullscreen(false); }
});

// ---------- recently played: local progress, reported by the script injected into the player's frames
const savePlayed = () => nowPlaying && invoke('history_save', { entry: nowPlaying.entry }).catch(console.warn);
window.addEventListener('message', ev => {
  const progress = nowPlaying && validProgress(ev.data?.__filmieProgress, nowPlaying.runtime);
  if (!progress) return;
  nowPlaying.entry.position = progress.t;
  nowPlaying.entry.duration = progress.d;
  savePlayed();
  if (!nowPlaying.offered && progress.d > 0 && progress.t / progress.d >= .9) {
    nowPlaying.offered = true;
    nowPlaying.onNearlyDone?.();
  }
});

// ---------- Trakt library lookups (TMDB ids)
const watchedMovie = id => lib?.watched_movies?.some(m => m.movie.ids.tmdb === id);
const watchedShow = id => lib?.watched_shows?.find(x => x.show.ids.tmdb === id);
const inWatchlist = (tt, id) => lib?.[`watchlist_${tt}s`]?.some(x => x[tt].ids.tmdb === id);
const myRating = (tt, id) => lib?.[`ratings_${tt}s`]?.find(x => x[tt].ids.tmdb === id)?.rating;
const droppedShow = id => lib?.dropped_shows?.some(x => x.show?.ids?.tmdb === id);

// Trakt's own "next episode" per show in progress. /sync/watched no longer includes episodes.
let nextEps = new Map(); // show TMDB id -> [season, episode]
async function refreshProgress() {
  const items = user ? await trakt('GET', '/sync/progress/watched?hide_completed=true&limit=100', null) : [];
  nextEps = new Map(items.filter(p => p.progress?.next_episode && p.show?.ids?.tmdb).map(p => [p.show.ids.tmdb, [p.progress.next_episode.season, p.progress.next_episode.number]]));
}

// Keeps the local history current, a step a second, for as long as this person stays signed in. It carries on
// across pages, because the first sync of a long history takes a while. Profile redraws if anything arrived.
let historyRun = null;
function runHistorySync() {
  return historyRun ??= (async () => {
    const me = user?.user?.username;
    let before = null;
    while (me && user?.user?.username === me) {
      const p = await invoke('history_sync');
      before ??= p.synced;
      const onProfile = location.hash === '#/profile';
      if (onProfile) document.getElementById('history-progress')?.replaceChildren(historyProgressText(p));
      if (p.complete) {
        if (onProfile && p.synced !== before) route({ soft: true });
        return;
      }
      await new Promise(r => setTimeout(r, 1000));
    }
  })().catch(console.warn).finally(() => { historyRun = null; });
}
const historyProgressText = p => p.complete ? '' : `Copying your Trakt history to this ${isAndroid ? 'device' : 'PC'}: ${num(p.synced)}${p.total ? ` of ${num(p.total)}` : ''} plays so far.`;

async function refreshUser() {
  user = await invoke('status');
  lib = user ? await invoke('library') : null;
  if (user && !lib?.activities) lib = await invoke('sync'); // first sign-in: no local copy to draw from yet
  await refreshProgress().catch(console.warn);
  if (avatarUrl) URL.revokeObjectURL(avatarUrl);
  avatarUrl = null;
  const url = user?.user?.images?.avatar?.full;
  if (url) avatarUrl = await invoke('avatar', { url }).then(b => URL.createObjectURL(new Blob([b])), () => null);
  const account = document.getElementById('account');
  account.innerHTML = user ? `${avatar('small')}<span class="nav-label">${esc(user.user.username)}</span>` : `${icon('user')}<span class="nav-label">Sign in</span>`;
  account.href = user ? '#/profile' : '#/settings';
  account.setAttribute('aria-label', user ? `Profile: ${user.user.username}` : 'Sign in');
  document.body.classList.toggle('signed-in', !!user);
}

// Checks Trakt in the background. A change refreshes the page unless that would interrupt the user.
async function syncInBackground() {
  if (!user) return;
  const before = lib?.activities?.all;
  lib = await invoke('sync');
  runHistorySync();
  if (lib?.activities?.all === before) return;
  await refreshProgress();
  if (!nowPlaying && !location.hash.startsWith('#/settings')) route({ soft: true }); // Settings may hold a half-typed server
}

function avatar(size) {
  return avatarUrl ? `<img class="avatar ${size}" src="${avatarUrl}" alt="">`
    : `<span class="avatar ${size}" aria-hidden="true">${esc((user?.user?.username ?? '?')[0].toUpperCase())}</span>`;
}

// Every Trakt write re-syncs so the mirror always matches Trakt.
async function write(path, body) {
  await trakt('POST', path, body);
  lib = await invoke('sync');
}

const episodeBody = (id, s, e) => ({ shows: [{ ...ids(id), seasons: [{ number: +s, episodes: [{ number: +e }] }] }] });

// Where "Play" goes: a movie, or the next unwatched episode of a show (S1E1 when new).
function playHref(type, id) {
  if (type === 'movie') return `#/play/movie/${id}`;
  const [s, e] = nextEps.get(id) ?? [1, 1];
  return `#/play/tv/${id}/${s}/${e}`;
}
