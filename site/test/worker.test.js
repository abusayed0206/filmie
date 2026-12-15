import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { route, page } from '../src/worker.js';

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
  assert.match(page('tv'), /CC BY-NC-SA 3\.0/);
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
