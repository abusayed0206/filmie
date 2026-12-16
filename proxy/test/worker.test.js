import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { createHash } from 'node:crypto';
import worker, { route, signed, Nonces, Recommendations, Installs, enrollMessage, ENROLL_BITS, ENROLL_PER_ADDRESS_DAY, ENROLL_PER_DAY } from '../src/worker.js';

import { DatabaseSync } from 'node:sqlite';

function coordinator() {
  const db = new DatabaseSync(':memory:');
  let alarm = null;
  const storage = {
    sql: { exec(q, ...args) {
      const rows = db.prepare(q).all(...args.map(a => a instanceof ArrayBuffer ? new Uint8Array(a) : a));
      return { toArray: () => rows };
    } },
    transactionSync: run => run(),
    getAlarm: async () => alarm,
    setAlarm: async time => { alarm = time; },
  };
  let object = new Recommendations({ storage });
  return {
    idFromName: name => name,
    get(name) {
      assert.equal(name, 'global');
      return { fetch: url => object.fetch(new Request(url)) };
    },
    restart() { object = new Recommendations({ storage }); },
    alarm: () => object.alarm(),
    db,
  };
}

const HOME = 'https://filmie.sayed.app/';

// The vector src-tauri/src/nanocrowd.rs checks too: seed 7 x 32.
const VECTOR = Buffer.from('302e020100300506032b6570042204200707070707070707070707070707070707070707070707070707070707070707', 'hex');
const vectorKey = createPrivateKey({ key: VECTOR, format: 'der', type: 'pkcs8' });
const KID = 'ea4a6c63e29c520a';
const PUB = createPublicKey(vectorKey).export({ format: 'jwk' }).x;
const KEYS = JSON.stringify({ [KID]: PUB });

const TOKEN = 'secret-guest-token-0123456789';
const TITLE = [{
  ncTitleId: 20000, imdbId: 'TT1375666', title: 'Inception', releaseYear: 2010, type: '01-Movie', crowdSize: 4.6, crowdRating: 4.68,
  directorList: [{ ncDirectorId: 1, ncDirectorName: 'A Director' }], starringActorList: [{ ncStarringActorId: 2, ncStarringActorName: 'An Actor' }],
  mpaa: 'PG-13', youTubeTrailerId: 'abc',
  keywords: Array.from({ length: 25 }, (_, i) => ({ term: `word${i}`, fpm: 100 - i, extra: 1 })),
  mostLikeTitles: [{ ncTitleId: 3, title: 'Tenet', year: 2020, crowdRating: 3.4 }, { title: 42, year: 2000 }, ...Array.from({ length: 30 }, (_, i) => ({ ncTitleId: i, title: `T${i}`, year: 2001 }))],
}];
const TIER = [{
  tierKey: 'western', subtierList: [{ subtier: 'dusty' }, { nope: 1 }],
  titleList: [
    { imdbId: 'tt0105695', ncTitleId: 2337, title: 'Unforgiven', year: 1992, type: '01-Movie', mpaa: 'R', crowdSize: 4.5, crowdRating: 3.8, providers: [{ x: 1 }] },
    { imdbId: 'bad', crowdRating: 3 },
    { imdbId: 'tt2', crowdRating: 'x' },
  ],
}];

// A stand-in for the Durable Object's SQLite storage, enough for the two statements Nonces runs.
function fakeSql() {
  const rows = new Map();
  // Like workerd's cursor, a statement runs when it is read.
  const cursor = run => ({ toArray: run });
  return { exec(q, a, b) {
    if (q.startsWith('DELETE')) return cursor(() => { for (const [n, at] of rows) if (at < a) rows.delete(n); return []; });
    if (q.startsWith('INSERT')) return cursor(() => { if (rows.has(a)) return []; rows.set(a, b); return [{ nonce: a }]; });
    return cursor(() => []);
  } };
}
function fakeNamespace() {
  const objects = new Map();
  return {
    idFromName: n => n,
    get: id => {
      if (!objects.has(id)) objects.set(id, new Nonces({ storage: { sql: fakeSql() } }));
      const o = objects.get(id);
      return { fetch: (url, init) => o.fetch(new Request(url, init)) };
    },
  };
}

let calls, answers, store, env;
const json = (body, init = {}) => new Response(JSON.stringify(body), { status: 200, ...init });
beforeEach(() => {
  calls = [];
  store = new Map();
  env = { KEYS, NONCES: fakeNamespace(), RECOMMENDATIONS: coordinator(), LIMIT: { limit: async () => ({ success: true }) } };
  answers = {
    '/api/init/token': () => json({ token: TOKEN }),
    '/api/titlesearch/': () => json([{ title: 'Inception (2010)', ncTitleId: 20000 }, { title: 'No id (2000)' }]),
    '/api/titles/20000': () => json(TITLE),
    '/api/titles/5': () => json([]),
    '/api/tiers/western': () => json(TIER),
  };
  globalThis.fetch = async (url, init) => {
    const path = new URL(url).pathname;
    calls.push({ path, auth: init.headers.Authorization, redirect: init.redirect });
    return (answers[path] ?? (() => json({ response: 'nope' })))();
  };
  globalThis.caches = { default: {
    match: async req => store.has(req.url) ? new Response(store.get(req.url)) : undefined,
    put: async (req, resp) => { store.set(req.url, await resp.text()); },
  } };
});

const authHeaders = (path, { key = vectorKey, kid = KID, ts = Math.floor(Date.now() / 1000), nonce = randomBytes(16).toString('base64url') } = {}) => ({
  'x-filmie-key': kid, 'x-filmie-time': String(ts), 'x-filmie-nonce': nonce,
  'x-filmie-signature': sign(null, Buffer.from(signed(kid, ts, nonce, 'GET', path)), key).toString('base64url'),
});
const call = (path, init = {}) => worker.fetch(new Request(`https://recommender.sayed.app${path}`, init), env, { waitUntil: p => p });
const get = (path, opts) => call(path, { headers: authHeaders(new URL(path, 'https://x').pathname, opts) });
const settle = () => new Promise(r => setTimeout(r, 0));

test('the signed message matches the Rust vector', () => {
  assert.equal(sign(null, Buffer.from(signed(KID, 1800000000, 'AAAAAAAAAAAAAAAAAAAAAA', 'GET', '/v1/titles/20000')), vectorKey).toString('base64url'),
    '31y7fpsb0tQ6Xn4rtGnF0nKB4t3R-yhdBPyVsMXXvfbwGx5GkSMv8F-APQ-UWwbyhlWnoIonFZYrIelG8qUbCg');
  assert.equal(PUB, '6kpsY-KcUgq-9VB7Ey7F-ZVHdq6-vnuSQh7qaRRG0iw');
});

test('browsers go to the website, with nothing carried over', async () => {
  for (const [path, headers] of [['/', {}], ['/?next=https://evil.example', {}], ['/v1/catalog', { 'sec-fetch-mode': 'navigate' }], ['/x', { accept: 'text/html,*/*' }]]) {
    const r = await call(path, { headers });
    assert.equal(r.status, 302, path);
    assert.equal(r.headers.get('location'), HOME);
  }
  assert.equal(calls.length, 0);
});

test('unsigned, forged, stale, unknown-key and replayed calls are refused before cache or upstream', async () => {
  store.set('https://nanocrowd-proxy.cache/recommendations-only/v1/catalog', '{"v":1,"data":[]}');
  const other = generateKeyPairSync('ed25519').privateKey;
  const now = Math.floor(Date.now() / 1000);
  const refused = [
    call('/v1/catalog'),
    get('/v1/catalog', { key: other }),
    get('/v1/catalog', { ts: now - 120 }),
    get('/v1/catalog', { ts: now + 120 }),
    get('/v1/catalog', { kid: 'not-enrolled' }),
    call('/v1/catalog', { headers: { ...authHeaders('/v1/titles/5') } }), // signed for another path
  ];
  for (const r of await Promise.all(refused)) assert.equal(r.status, 401);
  const headers = authHeaders('/v1/catalog');
  assert.equal((await call('/v1/catalog', { headers })).status, 200);
  assert.equal((await call('/v1/catalog', { headers })).status, 401, 'a replayed nonce');
  assert.equal(calls.length, 0, 'the one accepted call was a cache hit');
});

test('with no enrolled keys every call fails closed', async () => {
  for (const keys of [undefined, '', '{}', 'not json']) {
    env.KEYS = keys;
    assert.equal((await get('/v1/catalog')).status, 503);
  }
  env.KEYS = KEYS;
  delete env.NONCES;
  assert.equal((await get('/v1/catalog')).status, 503, 'no nonce book');
  assert.equal(calls.length, 0);
});

test('only the three routes, with whitelisted ids and genres', async () => {
  assert.equal(route('/v1/titles/20000').upstream, '/api/titles/20000');
  assert.equal(route('/v1/tiers/sci-fi').upstream, '/api/tiers/sci-fi');
  for (const p of ['/v1/titles/0', '/v1/titles/01', '/v1/titles/1234567890', '/v1/titles/1/', '/v1/tiers/dream', '/v1/tiers/../x', '/api/titles/1', '/v1/catalog/', '/']) {
    assert.equal(route(p), null, p);
  }
  assert.equal((await get('/v1/tiers/dream')).status, 404);
  assert.equal((await get('/v1/catalog?x=1')).status, 400);
  assert.equal((await call('/v1/catalog', { method: 'POST', body: '{}', headers: authHeaders('/v1/catalog') })).status, 405);
  assert.equal(calls.length, 0);
});

test('a title keeps only what the app shows, and never the token', async () => {
  const r = await get('/v1/titles/20000');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('access-control-allow-origin'), null);
  assert.equal(r.headers.get('set-cookie'), null);
  const text = await r.text();
  assert.ok(!text.includes(TOKEN));
  const body = JSON.parse(text);
  assert.equal(body.v, 1);
  assert.match(body.source, /Nanocrowd/);
  assert.deepEqual(Object.keys(body.data), ['imdbId', 'keywords', 'mostLikeTitles']);
  assert.equal(body.data.imdbId, 'tt1375666');
  assert.equal(body.data.keywords.length, 20);
  assert.deepEqual(body.data.keywords[0], { term: 'word0', fpm: 100 });
  assert.equal(body.data.mostLikeTitles.length, 19); // 20 taken, the malformed one dropped
  assert.deepEqual(body.data.mostLikeTitles[0], { title: 'Tenet', year: 2020 });
  assert.deepEqual(calls.map(c => c.path), ['/api/init/token', '/api/titles/20000']);
  assert.equal(calls[1].auth, `Bearer ${TOKEN}`);
  assert.ok(calls.every(c => c.redirect === 'manual'));
});

test('tiers and the catalog are projected too, and a missing title is null', async () => {
  const tier = (await (await get('/v1/tiers/western')).json()).data;
  assert.deepEqual(tier, { subtierList: [{ subtier: 'dusty' }], titleList: [{ imdbId: 'tt0105695' }, { imdbId: 'tt2' }] });
  const catalog = (await (await get('/v1/catalog')).json()).data;
  assert.deepEqual(catalog, [{ title: 'Inception (2010)', ncTitleId: 20000 }]);
  assert.equal((await (await get('/v1/titles/5')).json()).data, null);
});

test('only successes are cached, and a cached answer asks nothing upstream', async () => {
  await get('/v1/titles/20000');
  await settle();
  const again = await get('/v1/titles/20000');
  assert.equal(again.headers.get('x-cache'), 'hit');
  assert.equal(calls.length, 2);
  assert.ok([...store.values()].every(v => !v.includes(TOKEN)));
  answers['/api/titles/7'] = () => json({ response: 'nope' });
  assert.equal((await get('/v1/titles/7')).status, 502);
  await settle();
  assert.equal(store.size, 1);
});

for (const count of [100, 500]) test(count + ' signed requests with cold edge caches share one upstream fetch', async () => {
  globalThis.caches.default.match = async () => undefined;
  const all = await Promise.all(Array.from({ length: count }, () => get('/v1/tiers/western')));
  assert.ok(all.every(r => r.status === 200));
  assert.deepEqual(calls.map(c => c.path), ['/api/init/token', '/api/tiers/western']);
});

test('failures come back as short errors with nothing from upstream', async () => {
  Object.assign(answers, {
    '/api/titles/11': () => new Response('<html>oops</html>', { status: 200 }),
    '/api/titles/12': () => new Response('', { status: 302, headers: { location: 'https://elsewhere.example/' } }),
    '/api/titles/13': () => new Response('slow down', { status: 429, headers: { 'retry-after': '99999' } }),
    '/api/titles/14': () => new Response('boom', { status: 500 }),
    '/api/titles/15': () => new Response('x', { status: 200, headers: { 'content-length': String(64 * 1024 * 1024) } }),
    '/api/titles/16': () => json([{ imdbId: 'not-an-id' }]),
  });
  const expect = { 11: 502, 12: 502, 13: 503, 14: 502, 15: 502, 16: 502 };
  for (const [id, status] of Object.entries(expect)) {
    env.RECOMMENDATIONS = coordinator();
    const r = await get(`/v1/titles/${id}`);
    if (id === '13') assert.equal(r.headers.get('retry-after'), '99999');
    assert.equal(r.status, status, id);
    const body = await r.text();
    assert.ok(!/oops|boom|slow|elsewhere|token/i.test(body), body);
  }
  await settle();
  assert.equal(store.size, 0);
});

test('a refused token is replaced once, then the request fails cleanly', async () => {
  let refusals = 1;
  answers['/api/titles/20000'] = () => (refusals-- > 0 ? new Response('', { status: 401 }) : json(TITLE));
  assert.equal((await get('/v1/titles/20000')).status, 200);
  assert.deepEqual(calls.map(c => c.path), ['/api/init/token', '/api/titles/20000', '/api/init/token', '/api/titles/20000']);
  answers['/api/tiers/western'] = () => new Response('', { status: 403 });
  assert.equal((await get('/v1/tiers/western')).status, 503);
  assert.equal(calls.length, 5);
  env.RECOMMENDATIONS.restart();
  assert.equal((await get('/v1/catalog')).status, 503);
  assert.equal(calls.length, 5);
});

test('a broken token answer is never used', async () => {
  answers['/api/init/token'] = () => json({ token: '' });
  assert.equal((await get('/v1/catalog')).status, 502);
  assert.deepEqual(calls.map(c => c.path), ['/api/init/token']);
});

test('the per-key rate limit answers 429 before the cache', async () => {
  let key;
  env.LIMIT = { limit: async o => { key = o.key; return { success: false }; } };
  const r = await get('/v1/catalog');
  assert.equal(r.status, 429);
  assert.equal(key, KID);
  assert.equal(calls.length, 0);
});

test('cold edges share a large projected catalog across object restarts', async () => {
  const rows = Array.from({ length: 30000 }, (_, i) => ({ ncTitleId: i + 1, title: '星'.repeat(16), extra: TOKEN }));
  answers['/api/titlesearch/'] = () => json(rows);
  globalThis.caches = undefined;
  const first = await (await get('/v1/catalog')).text();
  assert.ok(!first.includes(TOKEN));
  assert.equal(JSON.parse(first).data.length, rows.length);
  const sizes = env.RECOMMENDATIONS.db.prepare('SELECT length(body) AS size FROM parts').all();
  assert.ok(sizes.length > 4 && sizes.every(x => x.size <= 524288));
  env.RECOMMENDATIONS.restart();
  const response = await get('/v1/catalog');
  assert.equal(response.headers.get('x-cache'), 'shared');
  assert.equal(await response.text(), first);
  assert.equal(calls.length, 2);
});

test('answers stay fresh for six hours, then stale copies cover failures for 18 more without refilling the edge', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  await get('/v1/titles/20000');
  await settle();
  store.clear();
  now += 6 * 3600000 - 1000;
  assert.equal((await get('/v1/titles/20000')).headers.get('x-cache'), 'shared', 'still fresh just before six hours');
  await settle();
  store.clear();
  now += 2000;
  answers['/api/titles/20000'] = () => new Response(null, { status: 429, headers: { 'retry-after': '99999' } });
  const results = await Promise.all(Array.from({ length: 10 }, () => get('/v1/titles/20000')));
  assert.ok(results.every(r => r.headers.get('x-cache') === 'stale'));
  await settle();
  assert.equal(store.size, 0);
  env.RECOMMENDATIONS.restart();
  now += 18 * 3600000;
  assert.equal((await get('/v1/titles/20000')).status, 503);
  assert.equal(calls.length, 3);
  await env.RECOMMENDATIONS.alarm();
  assert.equal(env.RECOMMENDATIONS.db.prepare('SELECT * FROM parts').all().length, 0);
});

test('token refusal pauses every route until the HTTP date, even after restart', async t => {
  let now = Math.floor(Date.now() / 1000) * 1000;
  t.mock.method(Date, 'now', () => now);
  const mint = answers['/api/init/token'];
  answers['/api/init/token'] = () => new Response(null, { status: 403, headers: { 'retry-after': new Date(now + 7200000).toUTCString() } });
  assert.equal((await get('/v1/catalog')).headers.get('retry-after'), '7200');
  env.RECOMMENDATIONS.restart();
  answers['/api/init/token'] = mint;
  now += 7199000;
  assert.equal((await get('/v1/titles/5')).headers.get('retry-after'), '1');
  assert.equal(calls.length, 1);
  now += 1000;
  assert.equal((await get('/v1/titles/5')).status, 200);
});

test('rolling and UTC budgets count mints and survive restarts', async t => {
  let now = Date.UTC(2026, 11, 16, 12);
  t.mock.method(Date, 'now', () => now);
  for (let id = 1; id <= 29; id++) {
    answers['/api/titles/' + id] = () => json([]);
    assert.equal((await get('/v1/titles/' + id)).status, 200);
  }
  env.RECOMMENDATIONS.restart();
  assert.equal((await get('/v1/catalog')).headers.get('retry-after'), '60');
  assert.equal(calls.length, 30);
  now += 60000;
  env.RECOMMENDATIONS.db.exec('UPDATE budget SET used=499');
  assert.equal((await get('/v1/catalog')).status, 503);
  assert.equal(calls.length, 31);
  now = Date.UTC(2026, 11, 17);
  assert.equal((await get('/v1/catalog')).status, 200);
});

test('distinct cold fills are bounded and concurrent callers share token minting', async () => {
  const gate = Promise.withResolvers();
  answers['/api/init/token'] = () => gate.promise;
  const pending = ['/v1/catalog', '/v1/titles/5', '/v1/tiers/western', '/v1/titles/20000'].map(path => get(path));
  const busy = await Promise.race(pending);
  gate.resolve(json({ token: TOKEN }));
  assert.equal(busy.status, 503);
  assert.equal((await Promise.all(pending)).filter(r => r.ok).length, 3);
  assert.equal(calls.length, 4);
});

test('missing bindings and coordinator outages never fall back to direct calls', async () => {
  for (const binding of ['LIMIT', 'RECOMMENDATIONS']) {
    const saved = env[binding];
    delete env[binding];
    assert.equal((await get('/v1/catalog')).status, 503);
    env[binding] = saved;
  }
  env.RECOMMENDATIONS.get = () => { throw new Error('unavailable'); };
  assert.equal((await get('/v1/catalog')).status, 503);
  assert.equal(calls.length, 0);
});

// --- self-enrollment ---

function registry() {
  const db = new DatabaseSync(':memory:');
  let alarm = null;
  const storage = {
    sql: { exec(q, ...args) { const rows = db.prepare(q).all(...args); return { toArray: () => rows }; } },
    transactionSync: run => run(),
    getAlarm: async () => alarm,
    setAlarm: async time => { alarm = time; },
  };
  const object = new Installs({ storage });
  return { idFromName: n => n, get: () => ({ fetch: (url, init) => object.fetch(new Request(url, init)) }), object, db };
}

// Finds a proof of work the way the app does, by counting up from 0.
function work(kid, pub, ts) {
  for (let n = 0; ; n++) {
    const d = createHash('sha256').update(enrollMessage(kid, pub, ts, String(n))).digest();
    const bits = d.readUInt32BE(0) === 0 ? 32 : Math.clz32(d.readUInt32BE(0));
    if (bits >= ENROLL_BITS) return String(n);
  }
}
const fresh = () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const pub = publicKey.export({ format: 'jwk' }).x;
  return { privateKey, pub, kid: Buffer.from(pub, 'base64url').subarray(0, 8).toString('hex') };
};
const enrollBody = ({ privateKey, pub, kid }, ts = Math.floor(Date.now() / 1000), w = work(kid, pub, ts)) =>
  ({ kid, pub, ts, work: w, sig: sign(null, Buffer.from(enrollMessage(kid, pub, ts, w)), privateKey).toString('base64url') });
const enrollCall = (body, { asn = 3320, ip = '198.51.100.7', method = 'POST' } = {}) => worker.fetch(
  Object.assign(new Request('https://recommender.sayed.app/v1/enroll', { method, body: method === 'POST' ? JSON.stringify(body) : undefined, headers: { 'cf-connecting-ip': ip } }), { cf: { asn } }),
  env, { waitUntil: p => p });

test('an install enrolls itself once with work and its own signature, then its signed calls are served', async () => {
  env = { NONCES: fakeNamespace(), RECOMMENDATIONS: coordinator(), LIMIT: { limit: async () => ({ success: true }) }, ENROLL_LIMIT: { limit: async () => ({ success: true }) }, INSTALLS: registry() };
  const me = fresh();
  const body = enrollBody(me);
  const at = (path, key = me) => call(path, { headers: authHeaders(path, { key: key.privateKey, kid: key.kid }) });
  assert.equal((await at('/v1/catalog')).status, 401, 'not enrolled yet');
  const r = await enrollCall(body);
  assert.equal(r.status, 200);
  assert.equal((await enrollCall(body)).status, 200, 'enrolling again changes nothing');
  assert.equal((await at('/v1/catalog')).status, 200);
  assert.equal(env.INSTALLS.db.prepare('SELECT COUNT(*) AS n FROM keys').get().n, 1);
  assert.equal(JSON.stringify(env.INSTALLS.db.prepare('SELECT * FROM addresses').all()).includes('198.51.100.7'), false, 'the address is never stored');
});

test('enrollment refuses hosting networks, bursts, missing work, foreign or stale signatures and wrong ids', async () => {
  const limited = { n: 0 };
  env = { ...env, INSTALLS: registry(), ENROLL_LIMIT: { limit: async () => ({ success: limited.n++ < 100 }) } };
  const me = fresh();
  const ts = Math.floor(Date.now() / 1000);
  const good = enrollBody(me, ts);
  const other = fresh();
  const cases = [
    [await enrollCall(good, { asn: 16509 }), 403],
    [await enrollCall(good, { method: 'GET' }), 405],
    [await enrollCall({ ...good, work: String(Number(good.work) + 1) }), 400],
    [await enrollCall({ ...good, sig: enrollBody(other, ts, good.work).sig }), 400],
    [await enrollCall({ ...good, kid: other.kid }), 400],
    [await enrollCall({ ...good, ts: ts - 600 }), 400],
    [await enrollCall('x'.repeat(2000)), 413],
  ];
  for (const [r, status] of cases) assert.equal(r.status, status);
  assert.equal(env.INSTALLS.db.prepare('SELECT COUNT(*) AS n FROM keys').get().n, 0);
  limited.n = 1000;
  assert.equal((await enrollCall(good)).status, 429, 'the per-address burst limit');
});

test('the registry caps enrollments per address and per day, forgets addresses daily and drops idle keys', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const reg = registry();
  const add = (kid, address) => reg.object.fetch(new Request('https://installs/enroll', { method: 'POST', body: JSON.stringify({ kid, pub: `pub-${kid}`, address }) }));
  for (let i = 0; i < ENROLL_PER_ADDRESS_DAY; i++) assert.equal((await add(`k${i}`, '203.0.113.1')).status, 200);
  assert.equal((await add('kx', '203.0.113.1')).status, 429);
  assert.equal((await add('ky', '203.0.113.2')).status, 200, 'another address');
  assert.equal((await reg.object.fetch(new Request('https://installs/enroll', { method: 'POST', body: JSON.stringify({ kid: 'k0', pub: 'other', address: '1' }) }))).status, 409);
  reg.db.prepare('UPDATE today SET n=?').run(ENROLL_PER_DAY);
  assert.equal((await add('kz', '203.0.113.3')).status, 503, 'the daily cap');
  now += 86_400_000;
  assert.equal((await add('kx', '203.0.113.1')).status, 200, 'a new day forgets addresses and the count');
  assert.equal((await reg.object.fetch(new Request('https://installs/key/k1'))).status, 200);
  now += 91 * 86_400_000;
  await reg.object.alarm();
  assert.equal((await reg.object.fetch(new Request('https://installs/key/k1'))).status, 404, 'unused for 90 days');
});
