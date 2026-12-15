// Live checks against the deployed proxy: node scripts/nanocrowd-proxy/smoke.mjs
// Enrolls a throwaway key that exists only in this process's memory, checks redirects, refusals, replay, projection
// and caching, then revokes the key, leaving the enrolled list as it was.
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = 'https://recommender.sayed.app';
const enroll = (...args) => {
  const r = spawnSync(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), 'enroll.mjs'), ...args], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`enroll ${args[0]} failed`);
};

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const pub = publicKey.export({ format: 'jwk' }).x;
const kid = Buffer.from(pub, 'base64url').subarray(0, 8).toString('hex');
const message = (ts, nonce, path) => `filmie-nanocrowd-v1\n${kid}\n${ts}\n${nonce}\nGET\n${path}`;
const signedHeaders = (path, key = privateKey) => {
  const ts = Math.floor(Date.now() / 1000), nonce = randomBytes(16).toString('base64url');
  return { 'x-filmie-key': kid, 'x-filmie-time': String(ts), 'x-filmie-nonce': nonce, 'x-filmie-signature': sign(null, Buffer.from(message(ts, nonce, path)), key).toString('base64url') };
};
const go = (path, headers = {}, init = {}) => fetch(BASE + path, { headers, redirect: 'manual', ...init });
const check = async (name, fn) => { await fn(); console.log(`ok  ${name}`); };

const dir = mkdtempSync(join(tmpdir(), 'nc-smoke-'));
writeFileSync(join(dir, 'nanocrowd-proxy.pub'), `${kid} ${pub}\n`);
enroll('add', join(dir, 'nanocrowd-proxy.pub'));
rmSync(dir, { recursive: true });
try {
  await new Promise(r => setTimeout(r, 15_000)); // a new secret takes a few seconds to reach every location
  await check('root redirects to the website', async () => {
    const r = await go('/?next=https://evil.example');
    assert.equal(r.status, 302);
    assert.equal(r.headers.get('location'), 'https://filmie.sayed.app/');
  });
  await check('browser navigation redirects', async () => {
    const r = await go('/v1/catalog?x=1', { accept: 'text/html', 'sec-fetch-mode': 'navigate' });
    assert.equal(r.status, 302);
    assert.equal(r.headers.get('location'), 'https://filmie.sayed.app/');
  });
  await check('anonymous calls are refused', async () => assert.equal((await go('/v1/catalog')).status, 401));
  await check('a forged signature is refused', async () =>
    assert.equal((await go('/v1/catalog', signedHeaders('/v1/catalog', generateKeyPairSync('ed25519').privateKey))).status, 401));
  await check('POST is refused', async () => assert.equal((await go('/v1/catalog', signedHeaders('/v1/catalog'), { method: 'POST' })).status, 405));
  await check('a genre off the list is not found', async () => assert.equal((await go('/v1/tiers/dream', signedHeaders('/v1/tiers/dream'))).status, 404));
  let replay;
  await check('a signed title is projected', async () => {
    replay = signedHeaders('/v1/titles/20000');
    const r = await go('/v1/titles/20000', replay);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('access-control-allow-origin'), null);
    const body = await r.json();
    assert.equal(body.v, 1);
    assert.deepEqual(Object.keys(body.data), ['imdbId', 'crowdRating', 'crowdSize', 'keywords', 'mostLikeTitles']);
    assert.equal(body.data.imdbId, 'tt1375666');
    assert.ok(body.data.keywords.length > 0 && body.data.mostLikeTitles.every(t => Object.keys(t).join() === 'title,year'));
  });
  await check('a replayed request is refused', async () => assert.equal((await go('/v1/titles/20000', replay)).status, 401));
  await check('the second ask is a cache hit', async () => {
    const r = await go('/v1/titles/20000', signedHeaders('/v1/titles/20000'));
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('x-cache'), 'hit');
  });
  await check('a genre list is projected', async () => {
    const body = await (await go('/v1/tiers/western', signedHeaders('/v1/tiers/western'))).json();
    assert.ok(body.data.titleList.length > 100);
    assert.deepEqual(Object.keys(body.data.titleList[0]), ['imdbId', 'crowdRating', 'crowdSize']);
  });
  await check('the catalog is projected', async () => {
    const body = await (await go('/v1/catalog', signedHeaders('/v1/catalog'))).json();
    assert.ok(body.data.length > 30_000);
    assert.deepEqual(Object.keys(body.data[0]), ['title', 'ncTitleId']);
  });
} finally {
  enroll('revoke', kid);
}
