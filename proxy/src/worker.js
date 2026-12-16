// Nanocrowd proxy for Filmie Store installs: three fixed, read-only routes in front of bananastreampie.com, and
// /v1/enroll, where an install registers its own key. Every API call must be signed by an enrolled install's key. It answers only what the app shows (see
// docs/NANOCROWD-PROXY.md), keeps the guest token to itself, logs nothing and caches only projected public data briefly.

const UPSTREAM = 'https://bananastreampie.com';
const SCHEMA = 1;
const GENRES = new Set([
  'action', 'adventure', 'animation', 'biography', 'comedy', 'cops', 'documentary', 'drama', 'fantasy', 'historical', 'horror',
  'kids', 'musical', 'mystery', 'quest', 'relationships', 'romance', 'romantic-comedy', 'sci-fi', 'sports', 'spy', 'superhero',
  'thriller', 'war', 'western',
]);
const SOURCE = 'Nanocrowd (nanocrowd.com)';
const TIMEOUT_MS = 10_000;
const MAX_BYTES = 6 * 1024 * 1024; // the catalog is about 1.7 MB
// Recommendations change slowly, so every answer, a missing title included, is shared by all installs for six hours,
// and an older copy is served for up to 18 more while upstream fails or refuses.
const FRESH_S = 6 * 3600;
const STALE_S = 18 * 3600;
const CACHE_HOST = 'https://nanocrowd-proxy.cache';

// Map a path to its upstream request and projection, or null when it is not one of the three routes.
export function route(pathname) {
  if (pathname === '/v1/catalog') return { kind: 'catalog', upstream: '/api/titlesearch/', project: projectCatalog };
  let m = /^\/v1\/titles\/([1-9][0-9]{0,8})$/.exec(pathname);
  if (m) return { kind: 'title', upstream: `/api/titles/${m[1]}`, project: projectTitle };
  m = /^\/v1\/tiers\/([a-z-]{2,20})$/.exec(pathname);
  if (m && GENRES.has(m[1])) return { kind: 'tier', upstream: `/api/tiers/${m[1]}`, project: projectTier };
  return null;
}

class Bad extends Error {}
const str = (v, max) => {
  if (typeof v !== 'string' || !v.length || v.length > max) throw new Bad();
  return v;
};
const num = (v, lo, hi) => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) throw new Bad();
  return v;
};
const list = (v, max) => {
  if (!Array.isArray(v)) throw new Bad();
  return v.slice(0, max);
};
// One malformed entry is dropped; the rest still count.
const each = (items, fn) => items.flatMap(x => {
  try { return [fn(x)]; } catch (e) { if (e instanceof Bad) return []; throw e; }
});
const imdb = v => {
  if (typeof v !== 'string' || !/^tt[0-9]{1,10}$/i.test(v)) throw new Bad();
  return v.toLowerCase();
};
const obj = v => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Bad();
  return v;
};

export function projectCatalog(body) {
  const items = each(list(body, 60_000), x => ({ title: str(obj(x).title, 300), ncTitleId: num(x.ncTitleId, 1, 999_999_999) }));
  if (!items.length) throw new Bad();
  return items;
}

// A missing title is `[]` upstream and `null` here.
export function projectTitle(body) {
  const all = list(body, 1);
  if (!all.length) return null;
  const t = obj(all[0]);
  return {
    imdbId: imdb(t.imdbId),
    keywords: each(list(t.keywords ?? [], 20), k => ({ term: str(obj(k).term, 60), fpm: num(k.fpm, 0, 1e9) })),
    mostLikeTitles: each(list(t.mostLikeTitles ?? [], 20), x => ({ title: str(obj(x).title, 300), year: num(x.year, 1870, 2100) })),
  };
}

export function projectTier(body) {
  const t = obj(list(body, 1)[0]);
  return {
    subtierList: each(list(t.subtierList ?? [], 40), x => ({ subtier: str(obj(x).subtier, 60) })),
    titleList: each(list(t.titleList ?? [], 1000), x => ({
      imdbId: imdb(obj(x).imdbId),
    })),
  };
}

class Upstream extends Error {
  constructor(status, retryAfter) { super('upstream'); this.status = status; this.retryAfter = retryAfter; }
}

async function readCapped(resp) {
  const declared = Number(resp.headers.get('content-length'));
  if (declared > MAX_BYTES) throw new Upstream(502);
  const reader = resp.body.getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) { await reader.cancel(); throw new Upstream(502); }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.byteLength; }
  return new TextDecoder().decode(all);
}

function retryDelay(value, minimum) {
  const seconds = /^\d+$/.test(value) ? Number(value) : Math.ceil((Date.parse(value) - Date.now()) / 1000);
  return Math.max(minimum, seconds || 0);
}

// A single named object owns all outbound calls, including token requests.
// Synchronous SQL reserves slots before yielding to the network. The output
// gate prevents outbound messages until the writes are durable.
export class Recommendations {
  constructor(state) {
    this.storage = state.storage;
    this.sql = state.storage.sql;
    this.jobs = new Map();
    this.sql.exec('CREATE TABLE IF NOT EXISTS parts (path TEXT, offsetBytes INTEGER, fresh INTEGER, expires INTEGER, body BLOB, PRIMARY KEY(path, offsetBytes))');
    this.sql.exec('CREATE TABLE IF NOT EXISTS budget (id INTEGER PRIMARY KEY, starts TEXT, day INTEGER, used INTEGER, pause INTEGER)');
    this.sql.exec("INSERT OR IGNORE INTO budget VALUES (1, '[]', 0, 0, 0)");
  }

  reserve() {
    const now = Date.now(), day = Math.floor(now / 86400000);
    const b = this.sql.exec('SELECT * FROM budget WHERE id=1').toArray()[0];
    const starts = JSON.parse(b.starts).filter(t => t > now - 60000);
    const used = day === b.day ? b.used : 0;
    const until = Math.max(b.pause, starts.length >= 30 ? starts[0] + 60000 : 0, used >= 500 ? (day + 1) * 86400000 : 0);
    if (now < until) throw new Upstream(503, Math.ceil((until - now) / 1000));
    starts.push(now);
    this.sql.exec('UPDATE budget SET starts=?, day=?, used=? WHERE id=1', JSON.stringify(starts), day, used + 1);
  }

  async upstream(path, headers) {
    this.reserve();
    let resp;
    try {
      resp = await fetch(UPSTREAM + path, { headers, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (resp.status === 200) return JSON.parse(await readCapped(resp));
    } catch (e) {
      throw new Upstream(e?.name === 'TimeoutError' ? 504 : 502);
    }
    resp.body?.cancel().catch(() => {});
    const retry = resp.headers.get('retry-after');
    if (resp.status === 403 || resp.status === 429 || retry !== null) {
      const seconds = retryDelay(retry, resp.status === 403 ? 3600 : 60);
      const until = Math.min(Number.MAX_SAFE_INTEGER, Date.now() + seconds * 1000);
      this.sql.exec('UPDATE budget SET pause=max(pause, ?) WHERE id=1', until);
      throw new Upstream(503, Math.ceil((until - Date.now()) / 1000));
    }
    throw new Upstream(resp.status === 401 ? 401 : 502);
  }

  async guestToken() {
    if (this.token) return this.token;
    this.minting ??= this.upstream('/api/init/token', { Accept: 'application/json' })
      .then(b => {
        if (typeof b?.token !== 'string' || !/^[\x21-\x7e]{10,500}$/.test(b.token)) throw new Upstream(502);
        return (this.token = b.token);
      })
      .finally(() => { this.minting = null; });
    return this.minting;
  }

  async projected(r) {
    for (let attempt = 0; ; attempt++) {
      const used = await this.guestToken();
      try {
        const body = await this.upstream(r.upstream, { Authorization: `Bearer ${used}`, Accept: 'application/json' });
        return r.project(body);
      } catch (e) {
        if (e.status !== 401) throw e;
        if (this.token === used) this.token = null;
        if (attempt) throw new Upstream(502);
      }
    }
  }

  async refresh(path, r) {
    try {
      const data = await this.projected(r);
      const bytes = new TextEncoder().encode(JSON.stringify({ v: SCHEMA, source: SOURCE, data }));
      if (bytes.length > (r.kind === 'catalog' ? MAX_BYTES : 65536)) throw new Upstream(502);
      const now = Date.now();
      const fresh = now + FRESH_S * 1000;
      const expires = fresh + STALE_S * 1000;
      if (await this.storage.getAlarm() === null) await this.storage.setAlarm(now + 600000);
      this.storage.transactionSync(() => {
        this.sql.exec('DELETE FROM parts WHERE path=?', path);
        for (let i = 0; i < bytes.length; i += 524288) {
          this.sql.exec('INSERT INTO parts VALUES (?, ?, ?, ?, ?)', path, i, fresh, expires, bytes.slice(i, i + 524288).buffer);
        }
      });
      return { bytes, fresh, result: 'miss' };
    } catch (e) {
      // Briefly suppress repeated failures, including invalid JSON and timeouts.
      if (e.status !== 503) this.sql.exec('UPDATE budget SET pause=max(pause, ?) WHERE id=1', Date.now() + 15000);
      throw e;
    }
  }

  async alarm() {
    this.sql.exec('DELETE FROM parts WHERE expires<=?', Date.now());
    if (this.sql.exec('SELECT 1 FROM parts LIMIT 1').toArray().length) await this.storage.setAlarm(Date.now() + 600000);
  }

  async fetch(request) {
    const path = new URL(request.url).pathname, r = route(path);
    if (!r) return fail(404, 'not_found');
    let job = this.jobs.get(path);
    if (!job) {
      job = this.lookup(path, r).finally(() => this.jobs.delete(path));
      this.jobs.set(path, job);
    }
    try {
      const { bytes, fresh, result } = await job;
      return new Response(bytes, { headers: { 'x-cache': result, 'x-fresh-until': String(fresh) } });
    } catch (e) {
      if (e.status === 503) return fail(503, 'upstream_busy', { 'retry-after': String(e.retryAfter) });
      return fail(e.status === 504 ? 504 : 502, 'upstream_unavailable');
    }
  }

  async lookup(path, r) {
    const rows = this.sql.exec('SELECT * FROM parts WHERE path=? AND expires>? ORDER BY offsetBytes', path, Date.now()).toArray();
    const cached = rows[0];
    if (!cached || cached.fresh <= Date.now()) {
      if (this.jobs.size >= 3) {
        if (!cached) throw new Upstream(503, 5);
      } else {
        try { return await this.refresh(path, r); }
        catch (e) { if (!cached || cached.expires <= Date.now()) throw e; }
      }
    }
    const bytes = new Uint8Array(rows.reduce((n, row) => n + row.body.byteLength, 0));
    for (const row of rows) bytes.set(new Uint8Array(row.body), row.offsetBytes);
    return { bytes, fresh: cached.fresh, result: cached.fresh > Date.now() ? 'shared' : 'stale' };
  }
}

const HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cross-origin-resource-policy': 'same-origin',
};
const reply = (status, body, extra = {}) => new Response(JSON.stringify(body), { status, headers: { ...HEADERS, ...extra } });
const fail = (status, error, extra) => reply(status, { v: SCHEMA, error }, extra);

// Browsers visiting the host go to the website; the target is fixed and nothing of the request is carried over.
const HOME = 'https://filmie.sayed.app/';
const isBrowser = (request, url) =>
  url.pathname === '/' || request.headers.get('sec-fetch-mode') === 'navigate' || (request.headers.get('accept') ?? '').includes('text/html');

// Per-install Ed25519 signatures. KEYS is a Worker secret: JSON { keyId: base64url raw public key }.
const SKEW_S = 60;
const NONCE_TTL_S = 2 * SKEW_S;
export function signed(kid, ts, nonce, method, path) {
  return `filmie-nanocrowd-v1\n${kid}\n${ts}\n${nonce}\n${method}\n${path}`;
}
const b64url = s => {
  // workerd's atob wants the padding that base64url leaves out.
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
};
// Owner-enrolled keys from the optional KEYS secret, JSON { keyId: base64url raw public key }.
function ownerKeys(env) {
  try {
    const keys = JSON.parse(env?.KEYS ?? '');
    return keys && typeof keys === 'object' && !Array.isArray(keys) ? keys : {};
  } catch { return {}; }
}

// Self-enrolled keys, remembered per isolate so most calls skip the Installs object: found ones for ten minutes,
// unknown ones for a minute.
const known = new Map();
async function publicKey(env, kid) {
  const owner = ownerKeys(env);
  if (Object.hasOwn(owner, kid) && typeof owner[kid] === 'string') return owner[kid];
  if (!env.INSTALLS) return null;
  const memo = known.get(kid);
  if (memo && memo.until > Date.now()) return memo.pub;
  const r = await env.INSTALLS.get(env.INSTALLS.idFromName('global')).fetch(`https://installs/key/${kid}`);
  const pub = r.status === 200 ? (await r.json()).pub : null;
  if (known.size > 10_000) known.clear();
  known.set(kid, { pub, until: Date.now() + (pub ? 600_000 : 60_000) });
  return pub;
}

async function verifyEd25519(pub, sig, message) {
  try {
    const key = await crypto.subtle.importKey('raw', b64url(pub), { name: 'Ed25519' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'Ed25519' }, key, b64url(sig), new TextEncoder().encode(message));
  } catch { return false; }
}

// Returns the key id when the request is signed by an enrolled install and its nonce is new, else null.
async function authenticate(request, url, env) {
  const h = n => request.headers.get(n) ?? '';
  const kid = h('x-filmie-key'), ts = h('x-filmie-time'), nonce = h('x-filmie-nonce'), sig = h('x-filmie-signature');
  if (!/^[a-z0-9-]{4,40}$/.test(kid) || !/^[0-9]{9,11}$/.test(ts) || !/^[A-Za-z0-9_-]{22,64}$/.test(nonce) || !/^[A-Za-z0-9_-]{86}$/.test(sig)) return null;
  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - Number(ts)) > SKEW_S) return null;
  const pub = await publicKey(env, kid);
  if (typeof pub !== 'string' || !(await verifyEd25519(pub, sig, signed(kid, ts, nonce, 'GET', url.pathname)))) return null;
  // Checked last, so a forged request can't fill the nonce book.
  const book = env.NONCES.get(env.NONCES.idFromName(kid));
  const seen = await book.fetch(`https://nonces/${nonce}?at=${now}`, { method: 'POST' });
  return seen.status === 201 ? kid : null;
}

// Self-enrollment. Every layer is meant to make registering keys by the thousand slow and costly, while one real
// install registers once, in a few seconds, with nothing to type:
// - a proof of work: SHA-256 of the message must start with ENROLL_BITS zero bits, about 4 million hashes;
// - the key's own signature over the same message, so the key can't be someone else's;
// - a timestamp within five minutes, so work can't be stockpiled;
// - no cloud or hosting networks, where bots run and real installs don't;
// - a per-address burst limit, a per-address daily cap and a daily cap for everyone, counted in the Installs object
//   with a salted hash of the address that is replaced every day, and the address itself never stored.
export const ENROLL_BITS = 22;
const ENROLL_SKEW_S = 300;
export const ENROLL_PER_ADDRESS_DAY = 3;
export const ENROLL_PER_DAY = 5000;
const KEY_IDLE_DAYS = 90;
// Amazon, Google, Microsoft, Oracle, Alibaba, Tencent, DigitalOcean, Hetzner, OVH, Linode/Akamai, Vultr, Contabo,
// Scaleway, Leaseweb, M247, Datacamp, Hostinger, IONOS, Choopa, Psychz.
const HOSTING_ASNS = new Set([16509, 14618, 8987, 15169, 396982, 19527, 8075, 31898, 45102, 37963, 132203, 14061, 24940, 213230,
  16276, 63949, 20473, 51167, 12876, 60781, 28753, 9009, 60068, 212238, 47583, 8560, 46562, 40676]);

export function enrollMessage(kid, pub, ts, work) {
  return `filmie-enroll-v1\n${kid}\n${pub}\n${ts}\n${work}`;
}
export async function zeroBits(message) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(message)));
  let n = 0;
  for (const byte of d) {
    if (byte === 0) { n += 8; continue; }
    n += Math.clz32(byte) - 24;
    break;
  }
  return n;
}
const hexOf = bytes => [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');

async function enroll(request, env) {
  if (request.method !== 'POST') return fail(405, 'method_not_allowed', { allow: 'POST' });
  if (!env.INSTALLS || !env.ENROLL_LIMIT) return fail(503, 'not_configured');
  if (HOSTING_ASNS.has(request.cf?.asn)) return fail(403, 'network_refused');
  const address = request.headers.get('cf-connecting-ip') ?? '';
  if (!(await env.ENROLL_LIMIT.limit({ key: address })).success) return fail(429, 'rate_limited', { 'retry-after': '60' });
  if (Number(request.headers.get('content-length')) > 1024) return fail(413, 'too_large');
  let b;
  try {
    const text = await request.text();
    if (text.length > 1024) return fail(413, 'too_large');
    b = JSON.parse(text);
  } catch { return fail(400, 'bad_request'); }
  const { kid, pub, ts, work, sig } = b ?? {};
  if (typeof pub !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(pub) || typeof sig !== 'string' || !/^[A-Za-z0-9_-]{86}$/.test(sig)
    || !Number.isSafeInteger(ts) || typeof work !== 'string' || !/^[0-9]{1,20}$/.test(work) || kid !== hexOf(b64url(pub).slice(0, 8))) {
    return fail(400, 'bad_request');
  }
  if (Math.abs(Math.floor(Date.now() / 1000) - ts) > ENROLL_SKEW_S) return fail(400, 'stale');
  const message = enrollMessage(kid, pub, ts, work);
  if ((await zeroBits(message)) < ENROLL_BITS) return fail(400, 'not_enough_work');
  if (!(await verifyEd25519(pub, sig, message))) return fail(400, 'bad_signature');
  const ns = env.INSTALLS;
  const r = await ns.get(ns.idFromName('global')).fetch('https://installs/enroll', {
    method: 'POST', body: JSON.stringify({ kid, pub, address }),
  });
  known.delete(kid);
  return r.status === 200 ? reply(200, { v: SCHEMA, enrolled: true }) : fail(r.status, (await r.json()).error, r.status === 429 || r.status === 503 ? { 'retry-after': '3600' } : {});
}

// The one registry of self-enrolled keys: each key's public half, the day it enrolled and the day it was last used.
// Keys unused for KEY_IDLE_DAYS are dropped, and that install simply enrolls again.
export class Installs {
  constructor(state) {
    this.storage = state.storage;
    this.sql = state.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS keys (kid TEXT PRIMARY KEY, pub TEXT NOT NULL, created INTEGER NOT NULL, used INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS addresses (hash TEXT PRIMARY KEY, n INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS today (id INTEGER PRIMARY KEY, day INTEGER NOT NULL, salt TEXT NOT NULL, n INTEGER NOT NULL)');
  }

  // Today's counters. A new day gets a new salt and forgets yesterday's address hashes.
  day() {
    const day = Math.floor(Date.now() / 86_400_000);
    let t = this.sql.exec('SELECT * FROM today WHERE id=1').toArray()[0];
    if (!t || t.day !== day) {
      const salt = hexOf(crypto.getRandomValues(new Uint8Array(16)));
      this.sql.exec('DELETE FROM addresses');
      this.sql.exec('INSERT OR REPLACE INTO today VALUES (1, ?, ?, 0)', day, salt);
      t = { day, salt, n: 0 };
    }
    return t;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const t = this.day();
    if (url.pathname.startsWith('/key/')) {
      const row = this.sql.exec('SELECT pub, used FROM keys WHERE kid=?', url.pathname.slice(5)).toArray()[0];
      if (!row) return new Response(null, { status: 404 });
      if (row.used !== t.day) this.sql.exec('UPDATE keys SET used=? WHERE kid=?', t.day, url.pathname.slice(5));
      return Response.json({ pub: row.pub });
    }
    const { kid, pub, address } = await request.json();
    const had = this.sql.exec('SELECT pub FROM keys WHERE kid=?', kid).toArray()[0];
    if (had) return had.pub === pub ? Response.json({}) : Response.json({ error: 'key_conflict' }, { status: 409 });
    const hash = hexOf(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${t.salt}\n${address}`))));
    const seen = this.sql.exec('SELECT n FROM addresses WHERE hash=?', hash).toArray()[0]?.n ?? 0;
    if (seen >= ENROLL_PER_ADDRESS_DAY) return Response.json({ error: 'address_limit' }, { status: 429 });
    if (t.n >= ENROLL_PER_DAY) return Response.json({ error: 'daily_limit' }, { status: 503 });
    this.storage.transactionSync(() => {
      this.sql.exec('INSERT INTO keys VALUES (?, ?, ?, ?)', kid, pub, t.day, t.day);
      this.sql.exec('INSERT INTO addresses VALUES (?, 1) ON CONFLICT(hash) DO UPDATE SET n=n+1', hash);
      this.sql.exec('UPDATE today SET n=n+1 WHERE id=1');
    });
    if (await this.storage.getAlarm() === null) await this.storage.setAlarm(Date.now() + 86_400_000);
    return Response.json({});
  }

  async alarm() {
    this.day();
    this.sql.exec('DELETE FROM keys WHERE used < ?', Math.floor(Date.now() / 86_400_000) - KEY_IDLE_DAYS);
    await this.storage.setAlarm(Date.now() + 86_400_000);
  }
}

// One per key: remembers nonces for twice the allowed clock skew, and refuses any it has seen.
export class Nonces {
  constructor(state) {
    this.sql = state.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS seen (nonce TEXT PRIMARY KEY, at INTEGER NOT NULL)');
  }
  async fetch(request) {
    const url = new URL(request.url);
    const nonce = url.pathname.slice(1), at = Number(url.searchParams.get('at'));
    this.sql.exec('DELETE FROM seen WHERE at < ?', at - NONCE_TTL_S).toArray();
    // RETURNING gives a row only when the nonce was new; rowsWritten would count the index write too.
    const fresh = this.sql.exec('INSERT OR IGNORE INTO seen (nonce, at) VALUES (?, ?) RETURNING nonce', nonce, at).toArray().length === 1;
    return new Response(null, { status: fresh ? 201 : 409 });
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/v1/enroll' && !url.search) return enroll(request, env);
    if (request.method === 'GET' && isBrowser(request, url)) return new Response(null, { status: 302, headers: { location: HOME, 'cache-control': 'no-store' } });
    if (request.method !== 'GET') return fail(405, 'method_not_allowed', { allow: 'GET' });
    if ((!env.INSTALLS && !Object.keys(ownerKeys(env)).length) || !env.NONCES || !env.RECOMMENDATIONS || !env.LIMIT) return fail(503, 'not_configured');
    // Per address before any key lookup, so a flood of made-up keys costs its sender, not the registry.
    if (env.LIMIT_ADDRESS && !(await env.LIMIT_ADDRESS.limit({ key: request.headers.get('cf-connecting-ip') ?? '' })).success) {
      return fail(429, 'rate_limited', { 'retry-after': '60' });
    }
    const kid = await authenticate(request, url, env);
    if (!kid) return fail(401, 'unauthorized');
    if (url.search || url.username || url.password) return fail(400, 'bad_request');
    const r = route(url.pathname);
    if (!r) return fail(404, 'not_found');
    const { success } = await env.LIMIT.limit({ key: kid });
    if (!success) return fail(429, 'rate_limited', { 'retry-after': '60' });
    const cache = globalThis.caches?.default;
    const key = new Request(CACHE_HOST + '/recommendations-only' + url.pathname);
    const hit = cache && (await cache.match(key));
    if (hit) return new Response(hit.body, { status: 200, headers: { ...HEADERS, 'x-cache': 'hit' } });
    try {
      const ns = env.RECOMMENDATIONS;
      const response = await ns.get(ns.idFromName('global')).fetch('https://internal' + url.pathname);
      if (!response.ok) return response;
      const ttl = Math.floor((Number(response.headers.get('x-fresh-until')) - Date.now()) / 1000);
      if (cache && ttl > 0) {
        const stored = new Response(response.clone().body, { headers: { 'content-type': HEADERS['content-type'], 'cache-control': `public, max-age=${ttl}` } });
        ctx.waitUntil(cache.put(key, stored).catch(() => {}));
      }
      return new Response(response.body, { headers: { ...HEADERS, 'x-cache': response.headers.get('x-cache') } });
    } catch {
      return fail(503, 'upstream_unavailable');
    }
  },
};
