// Pure helpers, shared by app.js and tests/ui.test.js.

// Filmie ships with no video servers: each user adds their own in Settings. The Store build alone starts with a demo
// one, which plays one of two openly licensed samples so the player can be tried. It can be removed like
// any other, and a saved list replaces it.
const DEFAULT_SOURCES = [];
const DEMO_SERVER = 'https://filmie.sayed.app/server/';
const STORE_SOURCES = [{
  id: 'demo',
  name: 'Demo (free sample film)',
  movie: 'https://filmie.sayed.app/server/movie/{tmdb_id}',
  tv: 'https://filmie.sayed.app/server/tv/{tmdb_id}/{season}/{episode}',
  note: 'Plays Big Buck Bunny (CC BY) for movies and Sintel (CC BY) for TV, so you can try the player. Add your own server to play the real title.',
}];
// By its id, or by its address for a demo saved or edited before it had one.
const isDemo = s => s?.id === 'demo' || String(s?.movie ?? '').startsWith(DEMO_SERVER);
const defaultSources = store => store ? STORE_SOURCES : DEFAULT_SOURCES;
function blockerStatus(status, wanted) {
  const current = status === 'active' ? 'uBlock Origin Lite is enabled.'
    : status === 'off' ? 'Ad blocking is off.'
      : 'Could not verify uBlock Origin Lite. Ads may load.';
  return current + (wanted === (status !== 'off') ? '' : ' Restart Filmie to apply your change.');
}

// One more try after a failure, then the second failure is the caller's.
const retryOnce = async f => { try { return await f(); } catch { return f(); } };
const QUALITIES = ['auto', '1080p', '720p', '480p'];
const qualityOf = q => QUALITIES.includes(q) ? q : '1080p';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// One source per line: "Name | movie URL | TV URL | optional note | optional #rrggbb accent".
// The note and accent belong to that server only, so every server keeps its own design.
function parseSources(text) {
  return text.split('\n').map(l => l.trim()).filter(Boolean).map(line => {
    const parts = line.split('|').map(x => x.trim());
    const [name, movie, tv] = parts;
    const valid = u => /^https:\/\/\S+$/.test(u ?? '') && u.includes('{tmdb_id}');
    if (!name || parts.length > 5 || !valid(movie) || !valid(tv)) {
      throw new Error(`Bad source line: ${line}. Use: Name | https://…{tmdb_id}… | https://…{tmdb_id}…{season}…{episode}… | note | #rrggbb`);
    }
    let note, accent;
    if (parts.length >= 5) [note, accent] = [parts[3], parts[4]];
    else if (parts.length === 4) parts[3].startsWith('#') ? accent = parts[3] : note = parts[3];
    if (accent !== undefined && !/^#[0-9a-f]{6}$/i.test(accent)) {
      throw new Error(`Bad accent on source line: ${line}. Use a hex colour like #e5484d.`);
    }
    return { name, movie, tv, ...(note ? { note } : {}), ...(accent ? { accent: accent.toLowerCase() } : {}) };
  });
}

// Writes the same format Settings uses, including each server's note and accent.
function formatSources(list) {
  return list.map(s => {
    let line = `${s.name} | ${s.movie} | ${s.tv}`;
    if (s.note || s.accent) line += ` | ${s.note ?? ''}`;
    if (s.accent) line += ` | ${s.accent}`;
    return line;
  }).join('\n');
}

function fillTemplate(template, values) {
  return template.replace(/\{(tmdb_id|season|episode)\}/g, (_, k) => encodeURIComponent(values[k] ?? ''));
}

// Common URL shapes suggested in Settings. Only paths: the server itself is always the user's own.
const MOVIE_STRUCTURES = ['/movie/{tmdb_id}', '/embed/movie/{tmdb_id}', '/embed/movie?tmdb={tmdb_id}'];
const TV_STRUCTURES = ['/tv/{tmdb_id}/{season}/{episode}', '/tv/{tmdb_id}-{season}-{episode}', '/embed/tv/{tmdb_id}/{season}/{episode}',
  '/embed/tv/{tmdb_id}?s={season}&e={episode}', '/embed/tv?tmdb={tmdb_id}&season={season}&episode={episode}'];

function joinStructure(base, structure, needed, label) {
  const s = (structure ?? '').trim();
  if (!s) throw new Error(`The ${label} structure is required.`);
  if (/[\s|]/.test(s)) throw new Error(`The ${label} structure can't contain spaces or |.`);
  for (const [p] of s.matchAll(/\{[^}]*\}/g)) if (!needed.includes(p)) throw new Error(`The ${label} structure can't use ${p}. Use ${needed.join(', ')}.`);
  const missing = needed.find(p => !s.includes(p));
  if (missing) throw new Error(`The ${label} structure needs ${missing}.`);
  if (/^https:\/\//i.test(s)) return s; // a full link, for a server that keeps movies and TV on different hosts
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) throw new Error(`The ${label} structure must be a path or an https:// link.`);
  return base + (/^[/?]/.test(s) ? s : `/${s}`);
}

// Turns the Settings form into a saved server. Whatever passes here also survives parseSources.
function buildServer({ link, movie, tv, name, note, accent }) {
  const text = (link ?? '').trim();
  let url;
  try { url = new URL(text); } catch { throw new Error('Enter the server link, like https://example.com.'); }
  if (url.protocol !== 'https:') throw new Error('The server link must start with https://.');
  if (/[{}|\s]/.test(text) || url.search || url.hash) throw new Error('The server link is only the address, like https://example.com. The rest goes in the structures.');
  const base = url.origin + url.pathname.replace(/\/+$/, '');
  const [cleanName, cleanNote] = [name, note].map(x => (x ?? '').trim());
  if (cleanName.includes('|') || cleanNote.includes('|')) throw new Error("The name and note can't contain |.");
  if (accent && !/^#[0-9a-f]{6}$/i.test(accent)) throw new Error('The accent must be a hex colour like #e5484d.');
  return {
    name: cleanName || url.hostname.replace(/^www\./, ''),
    movie: joinStructure(base, movie, ['{tmdb_id}'], 'movie'),
    tv: joinStructure(base, tv, ['{tmdb_id}', '{season}', '{episode}'], 'TV'),
    ...(cleanNote ? { note: cleanNote } : {}),
    ...(accent ? { accent: accent.toLowerCase() } : {}),
  };
}

// The reverse, for editing. A link on another host stays whole in its structure.
function splitServer(s) {
  const origin = u => { try { return new URL(u).origin; } catch { return ''; } };
  const link = origin(s.movie);
  const rest = u => origin(u) === link && u.toLowerCase().startsWith(link) ? u.slice(link.length) : u;
  return { link, movie: rest(s.movie), tv: rest(s.tv) };
}

// The default server is saved as an index, so it has to follow the list when one is removed.
const serverAfterRemove = (current, removed) => current === removed ? 0 : current > removed ? current - 1 : current;
// The server race: heights[i] is the tallest video server i reported, 0 if none. Returns the server to switch to,
// or null to stay. A tie keeps the current server, then the earlier one in the list.
// Which server the player opens and which ones Auto may race. Once a real server exists the demo is manual only:
// Auto never races or probes it, never starts on it, and ignores a title's remembered win for it.
function serverChoice(sources, saved, autoOn, rememberedName) {
  const real = sources.flatMap((s, i) => isDemo(s) ? [] : [i]);
  const pool = real.length ? real : sources.map((_, i) => i);
  const auto = autoOn && pool.length > 1;
  const remembered = auto ? pool.find(i => sources[i].name === rememberedName) ?? null : null;
  const pick = Math.max(0, Math.min(saved, sources.length - 1));
  const server = remembered ?? (!pool.includes(pick) ? pool[0] : pick);
  return { server, auto, remembered, pool };
}
function betterServer(heights, current) {
  let best = current;
  heights.forEach((h, i) => { if ((h || 0) > (heights[best] || 0)) best = i; });
  return best === current ? null : best;
}

// Episode after s/e using TMDB's season list, or null at the end of the show.
function episodeAfter(show, s, e) {
  const count = n => show.seasons?.find(x => x.season_number === n)?.episode_count ?? 0;
  return e < count(s) ? [s, e + 1] : count(s + 1) ? [s + 1, 1] : null;
}

// Trakt items come bare ({title, ids}) or wrapped ({movie}, {show}, {type, movie}). Returns null without a TMDB id.
// US certificates are a screening signal, independent of Filmie's eventual IARC ratings.
function storeAllows(item, expanded) {
  if (!item || item.adult || item.genres?.includes('adult')) return false;
  const cert = String(item.certification ?? '').trim().toUpperCase();
  return ['G', 'PG', 'TV-Y', 'TV-Y7', 'TV-Y7-FV', 'TV-G', 'TV-PG'].includes(cert)
    || (expanded && ['', 'NR', 'UNRATED', 'PG-13', 'R', 'TV-14', 'TV-MA'].includes(cert));
}

function storeTitleAllowed(d, t, expanded) {
  if (d?.adult !== false || (t && !storeAllows(t, true))) return false;
  const us = rows => (rows ?? []).filter(r => r.iso_3166_1 === 'US');
  const certs = [
    t?.certification,
    ...us(d.release_dates?.results).flatMap(r => r.release_dates.map(x => x.certification)),
    ...us(d.content_ratings?.results).map(x => x.rating),
  ].filter(Boolean);
  return certs.length ? certs.every(certification => storeAllows({ certification }, expanded)) : expanded;
}

function playbackSources(sources, restricted) {
  // A saved demo ID alone proves nothing about its editable URLs.
  const demo = STORE_SOURCES[0];
  return restricted ? (sources.some(s => s.movie === demo.movie && s.tv === demo.tv) ? [demo] : []) : sources;
}

function normalizeTitle(x, bareType) {
  // /media/popular returns bare items with no type, and only shows have aired_episodes.
  const tt = x?.movie ? 'movie' : x?.show ? 'show' : x?.aired_episodes !== undefined ? 'show' : bareType;
  const m = x?.movie ?? x?.show ?? x;
  if (!m?.ids?.tmdb || !tt) return null;
  // Lists only carry the extra details when asked for with extended=full.
  const released = m.released ?? m.first_aired;
  return {
    type: tt === 'show' ? 'tv' : 'movie', id: m.ids.tmdb, title: m.title, year: m.year,
    ...(m.runtime ? { runtime: m.runtime } : {}),
    ...(m.aired_episodes ? { episodes: m.aired_episodes } : {}),
    ...(released ? { released } : {}),
    ...(m.ids.imdb ? { imdb: m.ids.imdb } : {}),
    ...(m.rating ? { rating: m.rating } : {}),
    ...(m.votes ? { votes: m.votes } : {}),
    ...(m.genres?.length ? { genres: m.genres } : {}),
    ...(m.after_credits || m.during_credits ? { postCredits: true } : {}),
  };
}

// YYYY-MM-DD in the person's own timezone, as calendars take it.
const isoDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// A date with no time (a movie's release) means that calendar day everywhere, so it mustn't shift with the timezone.
const shortDate = s => !s ? '' : new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(s.length === 10 ? { timeZone: 'UTC' } : {}) });

const fullDate = s => !s ? '' : new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', ...(s.length === 10 ? { timeZone: 'UTC' } : {}) });
// Date arithmetic on YYYY-MM-DD. It's done in UTC so a clock change can't move a day.
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);
const weekStart = iso => addDays(iso, -((new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7));

// What a summary card shows in place of the rating under a given sort. Undefined keeps the rating.
function sortValue(x, by, mine) {
  const m = x?.movie ?? x?.show ?? x;
  if (by === 'added') return fullDate(x?.listed_at) || undefined;
  if (by === 'runtime') return runtimeText(m?.runtime) || undefined;
  if (by === 'my_rating') return mine ? `${mine}/10` : undefined;
  if (by === 'released') return fullDate(m?.released ?? m?.first_aired) || undefined;
  if (by === 'rank') return x?.rank ? `#${x.rank}` : undefined;
  return undefined;
}

// Trakt's progress page splits finished shows on whether more episodes can come.
const hasEnded = status => status === 'ended' || status === 'canceled';

// Trakt returns lists in the person's own order, so 'rank' keeps it.
function sortLists(lists, by) {
  const newest = key => (a, b) => (b[key] ?? '').localeCompare(a[key] ?? '');
  const order = { name: (a, b) => a.name.localeCompare(b.name), updated: newest('updated_at'), created: newest('created_at') }[by];
  return order ? [...lists].sort(order) : lists;
}

// Consecutive watched days ending today or yesterday, so a streak survives until a day is really missed.
function streakFrom(days, today) {
  const seen = new Set(days);
  let day = seen.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (seen.has(day)) {
    streak++;
    day = addDays(day, -1);
  }
  return streak;
}
// The last seven days, today last.
const weekHeatmap = (days, today) => [6, 5, 4, 3, 2, 1, 0].map(n => days.includes(addDays(today, -n)));

// A long total reads better in days than in hundreds of hours.
function durationText(minutes) {
  const m = minutes ?? 0;
  if (m < 60) return `${m}m`;
  if (m < 1440) return runtimeText(m);
  return [`${Math.floor(m / 1440)}d`, m % 1440 >= 60 && `${Math.floor(m % 1440 / 60)}h`].filter(Boolean).join(' ');
}

// The last n months, oldest first, including those with no plays so the chart's time axis is even.
function recentMonths(byMonth, today, n) {
  const plays = new Map(byMonth.map(x => [x.month, x.plays]));
  const [year, month] = today.split('-').map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(year, month - 1 - (n - 1 - i), 1));
    const key = d.toISOString().slice(0, 7);
    return { month: key, plays: plays.get(key) ?? 0 };
  });
}

// Trakt's exact search still returns near-matches, so true title matches go first. The rest keep their order.
function exactFirst(items, query) {
  const q = query.toLowerCase();
  const exact = x => (x.movie ?? x.show)?.title?.toLowerCase() === q;
  return [...items].sort((a, b) => exact(b) - exact(a));
}

// Continue Watching mixes shows in progress with paused movies, most recent first.
const continueTime = x => x.progress?.last_watched_at ?? x.paused_at ?? '';
const mergeContinue = (shows, movies) => [...shows, ...movies].sort((a, b) => continueTime(b).localeCompare(continueTime(a)));

// Start Watching is the watchlist without what isn't out yet or has already been started. showsInProgress holds TMDB ids.
function startWatching(items, today, showsInProgress) {
  return items.filter(x => {
    const m = x.movie ?? x.show;
    const released = m?.released ?? m?.first_aired;
    return released && released.slice(0, 10) <= today && !(x.show && showsInProgress.has(m.ids?.tmdb));
  });
}

// What goes to /sync/history. watchedAt is left out for "now", or is a UTC time or 'released'.
function historyBody({ type, id, season, episode }, watchedAt) {
  const at = watchedAt ? { watched_at: watchedAt } : {};
  if (type === 'movie') return { movies: [{ ids: { tmdb: id }, ...at }] };
  if (season === undefined) return { shows: [{ ids: { tmdb: id }, ...at }] };
  return { shows: [{ ids: { tmdb: id }, seasons: [{ number: season, episodes: [{ number: episode, ...at }] }] }] };
}
// A YouTube video's id, which goes into an embed address, so nothing else gets through.
function youtubeKey(url) {
  return /^https:\/\/(?:(?:www\.|m\.)?youtube\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/)|youtu\.be\/)([\w-]{1,32})(?:[&?#/]|$)/.exec(url ?? '')?.[1] ?? null;
}
// TMDB lists videos in no useful order: an official trailer first, then any trailer, then a teaser.
function pickTrailer(videos) {
  const rank = v => ({ Trailer: 0, Teaser: 2 })[v.type] + (v.official ? 0 : 1);
  return (videos ?? []).filter(v => v.site === 'YouTube' && /^[\w-]{1,32}$/.test(v.key ?? '') && rank(v) >= 0).sort((a, b) => rank(a) - rank(b))[0] ?? null;
}
// A person's credits, newest first, with each title once however many characters they played.
function newestCredits(credits) {
  const seen = new Set();
  return [...(credits ?? [])].sort((a, b) => ((b.movie ?? b.show)?.year ?? 0) - ((a.movie ?? a.show)?.year ?? 0)).filter(x => {
    const id = (x.movie ?? x.show)?.ids?.tmdb;
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

const runtimeText = min => !min ? '' : [Math.floor(min / 60) && `${Math.floor(min / 60)}h`, min % 60 && `${min % 60}m`].filter(Boolean).join(' ');

// A card shows one status at most, in Trakt's order of importance.
const STATUS_ORDER = [['dropped', 'Dropped'], ['watched', 'Watched'], ['started', 'Started'], ['postCredits', 'Post-credits'], ['watchlisted', 'Watchlist']];
const statusTag = flags => STATUS_ORDER.find(([key]) => flags[key])?.[1] ?? '';

// A progress report comes from a third-party page, so only well-formed numbers count. Anything much shorter
// than the title's runtime is probably an ad.
function validProgress(p, runtimeMinutes) {
  const { t, d } = p ?? {};
  if (!Number.isFinite(t) || !Number.isFinite(d) || t < 0 || t > d) return null;
  return d >= Math.max(60, (runtimeMinutes ?? 0) * 30) ? { t, d } : null;
}

// The hosts of someone's video servers.
const sourceHosts = sources => [...new Set(sources.flatMap(s => [s.movie, s.tv]).map(u => { try { return new URL(u).hostname; } catch { return ''; } }).filter(Boolean))];

// Where the phone rail curves around a camera hole on its edge: the hole's middle and depth. Null for a hole away from the
// middle or a long notch, where the rail leaves the whole strip free instead.
function cameraCurve(hole, height) {
  if (!hole) return null;
  const y = (hole.top + hole.bottom) / 2;
  return hole.bottom - hole.top <= 64 && Math.abs(y - height / 2) <= 40 ? { y, x: hole.right } : null;
}

// The rail items a route highlights, the exact one first. Title and player pages belong to none.
const RAIL_ITEMS = {
  '': [''], search: ['search'], progress: ['progress', ''], calendar: ['calendar', ''], discover: ['discover'],
  lists: ['lists'], list: ['lists'], watchlist: ['watchlist', 'lists'], history: ['history'], library: ['library'], settings: ['settings'], hidden: ['settings'], profile: ['profile'],
};
function navFor(page, sub) {
  if (page === 'discover' && sub) return sub === 'recommended' ? ['discover/recommended', ''] : [`discover/${sub}`, 'discover'];
  if (page === 'lists' && sub) return [`lists/${sub}`, 'lists'];
  return Object.hasOwn(RAIL_ITEMS, page) ? RAIL_ITEMS[page] : [];
}

const MODES = ['media', 'show', 'movie'];
const modeOf = m => MODES.includes(m) ? m : 'media';

// Filters. The state is { param: value } exactly as the API takes it, so a preset is expanded when it's picked.
// Facts from the 2026-11-03 probe: `statuses` works and `status` is ignored; parental filters only take numeric ranges.
function decadeOptions(year = new Date().getFullYear()) {
  const decades = [];
  for (let d = Math.floor(year / 10) * 10; d >= 1960; d -= 10) decades.push({ label: `${d}s`, value: `${d}-${d + 9}` });
  return [{ label: 'This year', value: String(year) }, ...decades];
}
// ---------- ratings
// Every rating Filmie shows. `max` is the source's own scale, and each value also gets a 0-100 score so sources
// can be compared and averaged. `free` ones need no setup: Nanocrowd (while "Deep recommendations" is on), Trakt and
// TMDB, which come with the titles' own records. The rest come from MDBList with the person's own key, and `mdb`
// names the source there.
// `minVotes`: below this many votes (or reviews, for critics) a rating says too little to show or rank by, as a
// brand-new title with one 10/10 vote would otherwise top every list. A source that gives no count passes.
// `trust`: for sorting, how many votes it takes before a rating counts mostly for itself (see rankScore).
const RATING_SOURCES = [
  { key: 'filmie', label: 'Filmie score', tag: 'Filmie', max: 100, free: true, about: 'the average of the others, each out of 100' },
  { key: 'nanocrowd', label: 'Nanocrowd', tag: 'NC', max: 5, free: true, about: 'audience rating from what viewers write' },
  { key: 'imdb', label: 'IMDb', tag: 'IMDb', max: 10, mdb: ['imdb'], minVotes: 25, trust: 5000 },
  { key: 'tomatoes', label: 'Rotten Tomatoes', tag: 'RT', max: 100, unit: '%', mdb: ['tomatoes'], about: 'critics', minVotes: 5, trust: 40 },
  { key: 'popcorn', label: 'RT Audience', tag: 'Aud', max: 100, unit: '%', mdb: ['tomatoesaudience', 'popcorn', 'audience'], minVotes: 25, trust: 1000 },
  { key: 'metacritic', label: 'Metacritic', tag: 'MC', max: 100, mdb: ['metacritic'], minVotes: 4, trust: 15 },
  { key: 'letterboxd', label: 'Letterboxd', tag: 'LB', max: 5, mdb: ['letterboxd'], minVotes: 25, trust: 5000 },
  { key: 'trakt', label: 'Trakt', tag: 'Trakt', max: 100, unit: '%', mdb: ['trakt'], free: true, minVotes: 10, trust: 500 },
  { key: 'tmdb', label: 'TMDB', tag: 'TMDB', max: 100, unit: '%', mdb: ['tmdb'], free: true, minVotes: 20, trust: 500 },
  { key: 'mdblist', label: 'MDBList score', tag: 'MDB', max: 100, about: "MDBList's own blend" },
  { key: 'rogerebert', label: 'Roger Ebert', tag: 'Ebert', max: 4, mdb: ['rogerebert'] },
  { key: 'mal', label: 'MyAnimeList', tag: 'MAL', max: 10, mdb: ['myanimelist', 'mal'], minVotes: 25, trust: 2000 },
];
const ratingSource = key => RATING_SOURCES.find(s => s.key === key);
// Whether a source works without an MDBList key. Trakt only does on cards from Trakt's own lists.
const freeRating = key => !!ratingSource(key)?.free;
// Whether a source can be offered at all: Nanocrowd only while its switch is on, and the sources only MDBList provides
// only with the person's own key.
function ratingUsable(key, { mdb = false, nanocrowd = true, store = false } = {}) {
  if (store) return key === 'tmdb' || key === 'trakt';
  const src = ratingSource(key);
  return !!src && (key === 'nanocrowd' ? nanocrowd : !!src.free || mdb);
}
// The rating cards show until the person picks one.
const defaultCardRating = nanocrowd => nanocrowd ? 'nanocrowd' : 'tmdb';
// A source only MDBList provides says so wherever it is offered.
const ratingLabel = key => freeRating(key) ? ratingSource(key).label : `${ratingSource(key).label} (via MDBList)`;
// A saved rating sort or filter on a source that can't be used now is left out, rather than hiding every title.
const usableRank = (spec, usable) => ({ ...spec, sort: spec.sort && usable(spec.sort) ? spec.sort : null, ranges: spec.ranges.filter(r => usable(r.key)) });

// raw: the `ratings` command's answer for one title. extra: { trakt, traktVotes, tmdb, tmdbVotes }, each rating out
// of 10, from the title's own record, and `usable`, which leaves out sources the settings turned off, from the Filmie
// score too. Returns { source: { value, score, votes? } } for the sources that have one.
function ratingsOf(raw, extra = {}) {
  const out = {};
  const put = (key, value, votes) => {
    const { max, minVotes = 0 } = ratingSource(key);
    if (!(value > 0) || (votes != null && votes < minVotes) || (extra.usable && !extra.usable(key))) return;
    const v = Math.round(Math.min(value, max) * 100) / 100;
    out[key] = { value: v, score: Math.round(v / max * 1000) / 10, ...(votes ? { votes } : {}) };
  };
  put('nanocrowd', raw?.nanocrowd?.rating);
  const m = extra.store ? null : raw?.mdblist;
  for (const src of RATING_SOURCES.filter(s => s.mdb)) {
    const r = src.mdb.map(name => m?.ratings?.[name]).find(Boolean);
    // Batch answers can give Letterboxd out of 10 rather than 5.
    if (r) put(src.key, src.key === 'letterboxd' && r.value > 5 ? r.value / 2 : r.value, r.votes);
  }
  put('mdblist', m?.score);
  if (!out.tmdb) put('tmdb', raw?.tmdb?.rating * 10, raw?.tmdb?.votes);
  if (!out.trakt) put('trakt', extra.trakt * 10, extra.traktVotes);
  if (!out.tmdb && extra.tmdbVotes) put('tmdb', extra.tmdb * 10, extra.tmdbVotes);
  // Filmie's own combined score. Trakt's terms allow one only labeled as Filmie's and naming its sources: `from` does.
  const from = Object.keys(out).filter(k => k !== 'mdblist');
  if (from.length && (!extra.usable || extra.usable('filmie'))) {
    const avg = from.reduce((n, k) => n + out[k].score, 0) / from.length;
    out.filmie = { value: Math.round(avg), score: Math.round(avg * 10) / 10, from };
  }
  return out;
}

// "4.7", "8.8", "94%" or "81", as each source writes its own.
function ratingText(key, r) {
  const src = ratingSource(key);
  if (!r || !src) return '';
  return src.max <= 10 ? r.value.toFixed(1) : `${Math.round(r.value)}${src.unit ?? ''}`;
}
// The tooltip: what the number is, out of what, and how many voted.
function ratingTitle(key, r) {
  const src = ratingSource(key);
  if (!r || !src) return '';
  const of = src.unit === '%' ? '' : ` out of ${src.max}`;
  const votes = r.votes ? ` from ${compactNumber(r.votes)} votes` : '';
  const about = r.from ? `, the average of ${r.from.map(k => ratingSource(k).label).join(', ')}` : src.about ? ` (${src.about})` : '';
  return `${src.label}: ${ratingText(key, r)}${of}${votes}${about}${src.free ? '' : ', via MDBList'}`;
}
const compactNumber = n => n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${+(n / 1e3).toFixed(1)}K` : String(n);

// A rating range filter, in the source's own scale.
function ratingFilter(key) {
  const { label, max } = ratingSource(key);
  return { key: `rate_${key}`, label, local: true, rating: key, range: [0, max], step: max <= 5 ? .1 : max <= 10 ? .5 : 5 };
}

// What a sort orders by: the score weighted toward an average one (RANK_PRIOR, out of 100) until it has `trust`
// votes, as IMDb's Top 250 does, so 8.4 from 300 votes doesn't beat 8.3 from two million. `raw` turns that off.
const RANK_PRIOR = 60;
function rankScore(key, r, raw = false) {
  const trust = ratingSource(key)?.trust;
  if (raw || !trust || !r.votes) return r.score;
  return (r.votes * r.score + trust * RANK_PRIOR) / (r.votes + trust);
}

// The local sort and filters in a set of filters: { sort, asc, raw, ranges: [{ key, lo, hi }], keepUnrated }.
// `rank` is the source, then `.asc` for lowest first and `.raw` for no weighting by votes, as in 'imdb.asc.raw'.
function rankSpec(filters) {
  const f = cleanFilters(filters);
  const [sort, ...how] = (f.rank ?? '').split('.');
  const ranges = Object.entries(f).filter(([k]) => filterDef(k).rating).map(([k, v]) => {
    const [lo, hi] = v.split('-').map(Number);
    return { key: filterDef(k).rating, lo: lo || 0, hi: Number.isFinite(hi) ? hi : Infinity };
  });
  return { sort: ratingSource(sort) ? sort : null, asc: how.includes('asc'), raw: how.includes('raw'), ranges, keepUnrated: f.rate_unrated === 'true' };
}
const rankValue = ({ sort, asc, raw }) => [sort, asc && 'asc', raw && 'raw'].filter(Boolean).join('.');
const rankActive = spec => !!(spec?.sort || spec?.ranges.length);
const rankSources = spec => [...new Set([spec.sort, ...spec.ranges.map(r => r.key)].filter(Boolean))];

// entries: [{ ratings }] from ratingsOf. Leaves out those outside a range (or without that rating, unless kept),
// then sorts by the chosen source. Titles without it go last. Equal scores put the more-voted first, then keep their
// original order.
function rankItems(entries, spec) {
  const kept = entries.filter(({ ratings }) => spec.ranges.every(({ key, lo, hi }) => {
    const r = ratings?.[key];
    return r ? r.value >= lo && r.value <= hi : spec.keepUnrated;
  }));
  if (!spec.sort) return kept;
  const dir = spec.asc ? 1 : -1;
  const votes = e => e.ratings?.[spec.sort]?.votes ?? 0;
  const score = e => { const r = e.ratings?.[spec.sort]; return r ? rankScore(spec.sort, r, spec.raw) : undefined; };
  return kept.map((e, i) => [e, i, score(e)]).sort(([a, i, x], [b, j, y]) => {
    if (x === undefined || y === undefined) return x === y ? i - j : x === undefined ? 1 : -1;
    return (x - y) * dir || votes(b) - votes(a) || i - j;
  }).map(([e]) => e);
}

const GRADES = ['None', 'Mild', 'Moderate', 'Severe'];
const parental = (key, label) => ({ key: `parental_${key}`, label, range: [0, 3], grades: GRADES, advancedOnly: true });
const FILTERS = [
  // shortcut: Trakt's "My favorites" option is left out of Genre and Availability, upgrade once Settings can show those favourites.
  { key: 'genres', label: 'Genre', source: 'genres', exclude: true },
  // shortcut: no individual streaming services, because their list returned 403 in the probe. Upgrade if Trakt opens /watchnow/sources.
  { key: 'watchnow', label: 'Availability', options: [{ label: 'Streaming now', value: 'subscriptions' }, { label: 'Free', value: 'free' }, { label: 'All digital releases', value: 'any' }] },
  { key: 'years', label: 'Decade', advancedLabel: 'Released', options: decadeOptions(), range: [1930, 2030] },
  { key: 'runtimes', label: 'Runtime', options: ['0-30', '31-60', '61-90', '91-120'].map(r => ({ label: `${r} min`, value: r })).concat({ label: '121+ min', value: '121-' }), range: [0, 500], unit: ' min' },
  { key: 'ratings', label: 'Trakt rating', advancedLabel: 'Ratings', range: [0, 100], unit: '%', simpleRange: true },
  { key: 'certifications', label: 'Certification', source: 'certifications', exclude: true, options: [
    { label: 'All Ages', value: 'g,tv-y,tv-y7,tv-g' }, { label: 'Parental Guidance', value: 'pg,tv-pg' }, { label: 'Teens', value: 'pg-13,tv-14' }, { label: 'Mature', value: 'r,tv-ma' }, { label: 'Unrated', value: 'nr' },
  ] },
  { key: 'countries', label: 'Region', advancedLabel: 'Country', source: 'countries', options: [
    { label: 'North America', value: 'us,ca' },
    { label: 'Latin America', value: 'mx,br,ar,cl,co,pe,ve,uy,cu' },
    { label: 'Europe', value: 'gb,fr,de,it,es,dk,ie,se,be,ru,no,pl,nl,at,fi,ro,gr,hu,is,ch,cz,ua,pt' },
    { label: 'Middle East', value: 'tr,il,ir,ae,sa,lb,iq,jo,kw,qa' },
    { label: 'Africa', value: 'za,ng,eg,ke,ma,gh,et,dz,tn,sn' },
    { label: 'Asia', value: 'in,jp,kr,hk,cn,tw,th,sg,my,id,ph,vn,pk,bd' },
    { label: 'Oceania', value: 'au,nz' },
  ] },
  { key: 'statuses', label: 'Status', options: [
    { label: 'Released', value: 'returning series,continuing,released' }, { label: 'Upcoming', value: 'upcoming,in production,planned,post production' },
    { label: 'Ended', value: 'ended' }, { label: 'Canceled', value: 'canceled' }, { label: 'Rumored', value: 'rumored' },
  ], multi: ['returning series', 'released', 'continuing', 'upcoming', 'in production', 'post production', 'planned', 'ended', 'canceled', 'rumored'] },
  parental('nudity', 'Nudity'), parental('violence', 'Violence'), parental('profanity', 'Profanity'), parental('alcohol', 'Alcohol'), parental('frightening', 'Frightening'),
  // Asking to see watched titles means not ignoring them, so Yes sends false.
  { key: 'ignore_watched', label: 'Watched', display: true, auth: true, flag: true, options: [{ label: 'Yes', value: 'false' }, { label: 'No', value: 'true' }] },
  { key: 'ignore_watchlisted', label: 'Watchlisted', display: true, auth: true, flag: true, options: [{ label: 'Yes', value: 'false' }, { label: 'No', value: 'true' }] },
  // Local ones: Filmie sorts and filters on these itself, over the titles it has loaded. They're never sent to Trakt.
  { key: 'rank', label: 'Sort by rating', local: true, sort: true },
  ...['nanocrowd', 'filmie', 'tmdb', 'trakt', 'imdb', 'tomatoes', 'popcorn', 'metacritic', 'letterboxd', 'mdblist'].map(ratingFilter),
  { key: 'rate_unrated', label: 'Without that rating', local: true, flag: true, options: [{ label: 'Keep', value: 'true' }] },
  // Advanced's ratings slider also sets these, so they count as one filter.
  { key: 'imdb_ratings', alias: true, range: [0, 10] }, { key: 'rt_meters', alias: true, range: [0, 100] }, { key: 'rt_user_meters', alias: true, range: [0, 100] },
];
const filterDef = key => FILTERS.find(f => f.key === key);

function cleanFilters(filters) {
  const clean = {};
  if (!filters || typeof filters !== 'object' || Array.isArray(filters)) return clean;
  for (const [key, value] of Object.entries(filters)) {
    const def = filterDef(key);
    if (!def || typeof value !== 'string') continue;
    const valid = def.flag ? /^(true|false)$/.test(value) : /^-?[\w +.-]+(,-?[\w +.-]+)*$/.test(value);
    const fullRange = def.range && value === def.range.join('-');
    if (valid && !fullRange) clean[key] = value;
  }
  return clean;
}

// Commas separate multiple values in Trakt's query strings, so they stay readable.
const filterQuery = (filters, store = false) => Object.entries(cleanFilters(filters)).filter(([k]) => !filterDef(k).local && !(store && filterDef(k).alias))
  .map(([k, v]) => `${k}=${encodeURIComponent(v).replace(/%2C/g, ',')}`).join('&');
const filterCount = filters => Object.keys(cleanFilters(filters)).filter(k => !filterDef(k).alias).length;
const addQuery = (path, query) => query ? `${path}${path.includes('?') ? '&' : '?'}${query}` : path;

// Whether Simple's controls can show these values. If not, leaving Advanced has to clear them.
function fitsSimple(filters) {
  return Object.entries(cleanFilters(filters)).every(([key, value]) => {
    const def = filterDef(key);
    if (def.local) return true; // shown outside the Simple and Advanced tabs
    if (def.alias || def.advancedOnly) return false;
    if (def.simpleRange) return true;
    if (def.options) return def.options.some(o => o.value === value);
    return !value.includes(',') && !value.startsWith('-');
  });
}

// Where a page starts: back and forward return to the saved spot, anything else opens at the top.
const scrollTarget = (navType, saved) => navType === 'traverse' ? saved ?? 0 : 0;

// The small print on a Recently played card.
function playedNote(p, now = Date.now() / 1000) {
  if (p.duration > 0) {
    if (p.position / p.duration >= 0.95) return 'Finished';
    return `${Math.max(1, Math.round((p.duration - p.position) / 60))} min left`;
  }
  const mins = Math.floor((now - p.updated_at) / 60);
  if (mins < 1) return 'Opened just now';
  if (mins < 60) return `Opened ${mins} min ago`;
  if (mins < 1440) return `Opened ${Math.floor(mins / 60)} h ago`;
  return `Opened ${Math.floor(mins / 1440)} d ago`;
}

// Lays out a word cloud inside a circle, the strongest word in the middle. Each word is sized by its weight and set
// down at the first free spot on a spiral out from the centre; one that fits nowhere is left out.
// Returns { term, x, y, size } in a box `box` units square, with x and y at the word's centre.
function cloudLayout(words, box = 320, { min = 12, max = 40, width = .56 } = {}) {
  const sorted = [...words].filter(w => w.weight > 0).sort((a, b) => b.weight - a.weight);
  if (!sorted.length) return [];
  const top = Math.sqrt(sorted[0].weight);
  const r = box / 2;
  const placed = [];
  const overlaps = (a, b) => Math.abs(a.x - b.x) * 2 < a.w + b.w + 10 && Math.abs(a.y - b.y) * 2 < a.h + b.h + 8;
  const inside = c => [[-1, -1], [1, -1], [-1, 1], [1, 1]].every(([sx, sy]) => Math.hypot(c.x + sx * c.w / 2 - r, c.y + sy * c.h / 2 - r) <= r - 4);
  for (const w of sorted) {
    const size = Math.round(min + (max - min) * Math.sqrt(w.weight) / top);
    const c = { term: w.term, size, w: w.term.length * size * width, h: size * .9, x: r, y: r };
    for (let t = 0; t < 600; t++) {
      const a = t * .35;
      c.x = r + a * 1.6 * Math.cos(a);
      c.y = r + a * 1.1 * Math.sin(a); // flatter than a circle, since words are wide
      if (inside(c) && !placed.some(p => overlaps(c, p))) { placed.push({ ...c }); break; }
    }
  }
  return placed.map(({ term, x, y, size, w, h }) => ({ term, x: Math.round(x), y: Math.round(y), size, w, h }));
}

// Takes one title from each list in turn, so every source shows near the start, and keeps each title once.
// Each list is { from, items }; a title gets `from` naming its source, or 'Both' when both lists have it.
// The title the page is about is left out.
function mergeSimilar(lists, self) {
  const seen = new Map([[`${self.type}:${self.id}`, null]]);
  const out = [];
  for (let i = 0; i < Math.max(0, ...lists.map(l => l.items.length)); i++) {
    for (const { from, items } of lists) {
      const it = items[i];
      if (!it) continue;
      const key = `${it.type}:${it.id}`;
      const kept = seen.get(key);
      if (kept && kept.from !== from) kept.from = 'Both';
      if (seen.has(key)) continue;
      const entry = { ...it, from };
      seen.set(key, entry);
      out.push(entry);
    }
  }
  return out;
}

if (typeof module !== 'undefined') module.exports = { rankScore, rankValue, RATING_SOURCES, ratingSource, freeRating, ratingUsable, defaultCardRating, ratingLabel, usableRank, ratingsOf, ratingText, ratingTitle, compactNumber, rankSpec, rankActive, rankSources, rankItems, mergeSimilar, cloudLayout, validProgress, cameraCurve, sourceHosts, playedNote, historyBody, youtubeKey, pickTrailer, newestCredits, isoDate, shortDate, fullDate, addDays, weekStart, sortValue, hasEnded, sortLists, exactFirst, streakFrom, weekHeatmap, durationText, recentMonths, mergeContinue, startWatching, runtimeText, statusTag, navFor, modeOf, FILTERS, decadeOptions, cleanFilters, filterQuery, filterCount, addQuery, fitsSimple, scrollTarget, DEFAULT_SOURCES, defaultSources, blockerStatus, retryOnce, isDemo, serverChoice, QUALITIES, qualityOf, esc, parseSources, formatSources, fillTemplate, buildServer, splitServer, serverAfterRemove, betterServer, MOVIE_STRUCTURES, TV_STRUCTURES, episodeAfter, norm: normalizeTitle, storeAllows, storeTitleAllowed, playbackSources };
