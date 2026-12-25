import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { route, page, ranged } from '../src/worker.js';

test('route accepts only numeric movie and episode addresses', () => {
  assert.equal(route('/server/movie/603'), 'movie');
  assert.equal(route('/server/movie/603/'), 'movie');
  assert.equal(route('/server/tv/1396/1/1'), 'tv');
  for (const p of ['/server/movie/abc', '/server/movie/', '/server/tv/1396/1', '/server/tv/1396/1/x', '/server/movie/1.html', '/server', '/server/tv/1/2/3/4']) {
    assert.equal(route(p), null, p);
  }
});

test('every page credits its film', () => {
  assert.match(page('movie'), /Big Buck Bunny &copy; 2008 Blender Foundation/);
  assert.match(page('movie'), /CC BY 3\.0/);
  const tv = page('tv');
  assert.match(tv, /Sample film: Sintel &copy; 2010 Blender Foundation/);
  assert.ok(tv.includes('href="https://durian.blender.org/"'));
  assert.ok(tv.includes('href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0'));
  assert.ok(tv.includes('src="https://archive.org/download/Sintel/sintel-2048-stereo_512kb.mp4" type="video/mp4"'));
});

test('the worker serves samples, 404s the rest of /server and hands other paths to the assets', async () => {
  const env = { ASSETS: { fetch: () => new Response('asset') } };
  const get = p => worker.fetch(new Request(`https://filmie.sayed.app${p}`), env);
  const movie = await get('/server/movie/603');
  assert.equal(movie.status, 200);
  assert.match(movie.headers.get('Content-Security-Policy'), /frame-ancestors http:\/\/tauri\.localhost/);
  assert.equal((await get('/server/movie/abc')).status, 404);
  assert.equal(await (await get('/')).text(), 'asset');
});

test('every sample has a second source and the page loads the fallback script the CSP allows', async () => {
  for (const kind of ['movie', 'tv']) {
    assert.equal(page(kind).match(/<source /g).length, 2, kind);
    assert.ok(page(kind).includes('<script src="/demo-server.js" defer></script>'));
  }
  const env = { ASSETS: { fetch: () => new Response('asset') } };
  const res = await worker.fetch(new Request('https://filmie.sayed.app/server/tv/1/1/1'), env);
  assert.match(res.headers.get('Content-Security-Policy'), /script-src 'self'/);
});

test('a sample that fails after loading switches to the next source at the same time, at most four times', async () => {
  const { readFileSync } = await import('node:fs');
  const vm = await import('node:vm');
  const urls = ['https://a/1.mp4', 'https://b/2.webm'];
  const sources = urls.map(src => ({ src }));
  const listeners = {};
  const video = {
    currentSrc: urls[0], currentTime: 42, loads: 0, played: 0,
    querySelectorAll: () => sources,
    addEventListener: (type, fn) => { (listeners[type] ??= []).push(fn); },
    load() { this.loads++; this.currentSrc = this.src; this.currentTime = 0; },
    play() { this.played++; return Promise.resolve(); },
  };
  const timers = [];
  vm.runInNewContext(readFileSync(new URL('../public/demo-server.js', import.meta.url), 'utf8'),
    { document: { querySelector: () => video, addEventListener: () => {} }, setTimeout: fn => timers.push(fn) });
  const fail = target => { listeners.error[0]({ target }); timers.shift()?.(); };
  fail(sources[0]);
  assert.equal(video.loads, 0, 'a source that is not the last is left to the browser');
  fail(video);
  assert.equal(video.src, urls[1]);
  listeners.loadedmetadata.shift()();
  assert.equal(video.currentTime, 42);
  assert.equal(video.played, 1);
  for (let i = 0; i < 6; i++) fail(video);
  assert.equal(video.loads, 4);
});

test('the video is served in byte ranges, as Safari needs', async () => {
  const get = async range => {
    const res = await ranged(new Request('https://filmie.sayed.app/media/x.mp4', { headers: range ? { Range: range } : {} }), new Response('0123456789'));
    return [res.status, res.headers.get('Content-Range'), await res.text()];
  };
  assert.deepEqual(await get('bytes=0-1'), [206, 'bytes 0-1/10', '01']);
  assert.deepEqual(await get('bytes=7-'), [206, 'bytes 7-9/10', '789']);
  assert.deepEqual(await get('bytes=-3'), [206, 'bytes 7-9/10', '789']);
  assert.deepEqual(await get('bytes=8-99'), [206, 'bytes 8-9/10', '89']);
  assert.deepEqual(await get('bytes=10-'), [416, 'bytes */10', '']);
  for (const whole of [null, 'bytes=-', 'bytes=0-1,4-5']) assert.deepEqual(await get(whole), [200, null, '0123456789']);
});
