// Daily check of the server list in the gist: drops rows whose movie or TV URL is gone and writes
// servers/public/servers.txt, one plain-text row per line. .github/workflows/servers.yml commits that
// file only when it changed, and the commit starts the Cloudflare build that publishes it at
// https://servers.sayed.app/servers.txt.
import { mkdir, writeFile } from 'node:fs/promises';

const GIST = 'https://gist.githubusercontent.com/abusayed0206/e6fff751eba79708c2d55543fcf04416/raw/filmie.md';
const OUT = new URL('../servers/public/servers.txt', import.meta.url);
const MOVIE = 550; // Fight Club
const SHOW = 1396; // Breaking Bad, season 1 episode 1

export function parse(md) {
  return md
    .split('\n')
    .map((line) => line.split('|').map((part) => part.trim()))
    .filter((parts) => parts.length === 5 && parts[1].startsWith('http'));
}

export function render(rows) {
  return rows.map((row) => row.join(' | ')).join('\n') + '\n';
}

// A row dies only when the host is gone or the URL is 404/410. Bot walls, rate limits and timeouts
// say nothing about a server, so those rows stay.
export function dead(status, code) {
  return status === 404 || status === 410 || code === 'ENOTFOUND';
}

export async function probe(url) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        redirect: 'follow',
        signal: AbortSignal.timeout(15000),
        headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Filmie server check' },
      });
      if (!dead(res.status) || attempt) return `${dead(res.status) ? 'dead' : 'ok'} ${res.status}`;
    } catch (err) {
      const code = err.cause?.code ?? err.name;
      if (!dead(0, code) || attempt) return `${dead(0, code) ? 'dead' : 'ok'} ${code}`;
    }
  }
}

const fill = (url, id) =>
  url.replaceAll('{tmdb_id}', id).replaceAll('{season}', '1').replaceAll('{episode}', '1');

async function main() {
  const rows = parse(await (await fetch(GIST)).text());
  if (!rows.length) throw new Error(`no rows in ${GIST}`);
  console.log(`test titles: movie ${MOVIE} (Fight Club), show ${SHOW} (Breaking Bad) season 1 episode 1`);

  const kept = [];
  for (const row of rows) {
    const [name, movie, tv] = row;
    const [m, t] = await Promise.all([probe(fill(movie, MOVIE)), probe(fill(tv, SHOW))]);
    const keep = !m.startsWith('dead') && !t.startsWith('dead');
    console.log(`${keep ? 'keep' : 'DROP'} ${name.padEnd(10)} movie=${m} tv=${t}`);
    if (keep) kept.push(row);
  }
  if (!kept.length) throw new Error('every server failed; refusing to publish an empty list');

  await mkdir(new URL('.', OUT), { recursive: true });
  await writeFile(OUT, render(kept));
  console.log(`wrote ${kept.length} servers to servers/public/servers.txt`);
}

if (import.meta.main) await main();
