import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, render, dead } from '../scripts/servers-check.mjs';

const gist =
  '```text\n' +
  'Vidy | https://a.st/movie/{tmdb_id} | https://a.st/tv/{tmdb_id}/{season}/{episode} | 1080p | #10b981\n' +
  'Bard | https://b.to/movie/{tmdb_id} | https://b.to/tv/{tmdb_id} | 480p | #d4a72c\n' +
  '```\n';

test('parse keeps only the five-field rows', () => {
  const rows = parse(gist);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], [
    'Vidy',
    'https://a.st/movie/{tmdb_id}',
    'https://a.st/tv/{tmdb_id}/{season}/{episode}',
    '1080p',
    '#10b981',
  ]);
});

test('render writes one plain line per server, with no fence', () => {
  assert.equal(
    render(parse(gist)),
    'Vidy | https://a.st/movie/{tmdb_id} | https://a.st/tv/{tmdb_id}/{season}/{episode} | 1080p | #10b981\n' +
      'Bard | https://b.to/movie/{tmdb_id} | https://b.to/tv/{tmdb_id} | 480p | #d4a72c\n',
  );
});

test('only a gone host or 404/410 counts as dead', () => {
  for (const status of [200, 301, 403, 429, 500, 503]) assert.equal(dead(status), false, String(status));
  assert.equal(dead(404), true);
  assert.equal(dead(410), true);
  assert.equal(dead(0, 'ENOTFOUND'), true);
  assert.equal(dead(0, 'TimeoutError'), false);
  assert.equal(dead(0, 'ECONNRESET'), false);
});
