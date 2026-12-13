// Renders ui/ at a 923x411 phone viewport with mocked Tauri data and saves screenshots.
// Run: npm --prefix scripts/android/ui run check
// Some pages only: npm --prefix scripts/android/ui run check -- title search
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const ui = path.join(repo, 'ui');
const out = path.join(repo, 'artifacts/ui-phone');
fs.mkdirSync(out, { recursive: true });
const mock = fs.readFileSync(path.join(repo, 'scripts/site-shots/mock.js'), 'utf8');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.svg': 'image/svg+xml' };

// Same deterministic artwork as scripts/site-shots/shoot.js.
const PALETTES = [['#2b1a3f', '#e0567a', '#f6c177'], ['#0e2a3b', '#2d8fa8', '#d8f3ff'], ['#2a1810', '#c4622d', '#ffd29d'], ['#13261a', '#3f9a5a', '#d9f7c4'],
  ['#1c1d3a', '#6b5cff', '#ffb8f0'], ['#301018', '#b8323f', '#ffd0a8'], ['#10222a', '#e2a33a', '#fff2c8'], ['#1d1d22', '#8a8fa8', '#f1e9dc'], ['#0f2a2a', '#22b39a', '#ffe08a'], ['#2a1530', '#9b4bd1', '#ffd36b']];
function art(file) {
  const id = [...file].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) % 99991, 7);
  const [a, b, c] = PALETTES[id % PALETTES.length];
  const portrait = file.includes('poster') || file.includes('person');
  const [w, h] = portrait ? [500, 750] : [1280, 720];
  const seed = id * 9301 % 233;
  const sun = `<circle cx="${w * (0.25 + (seed % 50) / 100)}" cy="${h * (portrait ? 0.38 : 0.42)}" r="${(portrait ? w : h) * 0.22}" fill="${c}" opacity=".9"/>`;
  const hills = [0, 1, 2].map(k => {
    const y = h * (0.58 + k * 0.12);
    return `<path d="M0 ${y} C ${w * 0.3} ${y - 60 - k * 20 - seed % 40}, ${w * 0.6} ${y + 40}, ${w} ${y - 30 - seed % 30} L${w} ${h} L0 ${h}Z" fill="${k === 2 ? a : b}" opacity="${0.45 + k * 0.25}"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>
    <rect width="100%" height="100%" fill="url(#g)"/>${sun}${hills}</svg>`;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const file = path.join(ui, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
  if (!file.startsWith(ui) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

const PHONE = { width: 923, height: 411 }; // the app is landscape only
const SMALL = { width: 800, height: 360 };
// What mock.js leaves out because the website's screenshots don't show it.
const extra = () => {
  if (location.hash.endsWith('?out')) { window.__signedOut = true; location.hash = location.hash.slice(0, -4); }
  const { core } = window.__TAURI__;
  const { invoke } = core;
  const WORDS = ['mystery', 'drama', 'coastal', 'slow burn', 'family', 'secrets', 'moody', 'winter', 'quest', 'town', 'memory', 'grief'];
  core.invoke = async (cmd, a = {}) => {
    if (cmd === 'nanocrowd_title_info') return { keywords: WORDS.map((term, i) => ({ term, fpm: 900 - i * 60 })), crowdRating: 4.1, mostLikeTitles: [] };
    if (cmd === 'nanocrowd_tier') return { subtierList: ['tense', 'clever', 'stylish', 'gritty', 'fast', 'bleak', 'funny', 'loud', 'epic'].map(subtier => ({ subtier })), titleList: Array.from({ length: 15 }, (_, i) => ({ imdbId: `tt${2000 + i}` })) };
    if (cmd === 'trakt' && a.path.startsWith('/search/recent_by_id/')) return invoke(cmd, { path: a.path.includes('/shows') ? '/shows/trending' : '/movies/trending' });
    if (cmd === 'ratings') return a.items.map((_, i) => ({ nanocrowd: { rating: 3 + (i % 9) / 5 } }));
    const r = await invoke(cmd, a);
    if (cmd !== 'tmdb') return r;
    const found = a.path.match(/^\/find\/tt(\d+)/);
    if (found) return { movie_results: [{ id: +found[1], title: window.__mockTitles.get(+found[1])[1].title, release_date: '2020-01-01' }] };
    if (a.path.startsWith('/person/')) return { name: 'Ana Lowe', birthday: '1984-03-12', place_of_birth: 'Bergen, Norway', profile_path: '/person-0.svg', biography: 'An invented actor used to show Filmie. She began on stage, moved to television with a run of quiet coastal dramas, and is best known for playing lighthouse keepers.' };
    if (r.videos) return { ...r, external_ids: { imdb_id: 'tt1' }, vote_average: 7.6, vote_count: 900, videos: { results: [{ site: 'YouTube', type: 'Trailer', official: true, key: 'abc' }] } };
    return r;
  };
};
// name, hash ('?out' at the end: signed out), with video servers, viewport, and what to press before the picture.
const SHOTS = [
  ['home', '#/'],
  ['discover', '#/discover'],
  ['title', '#/title/tv/1000'],
  ['settings', '#/settings'],
  ['sign-in', '#/settings'],
  ['sign-in-small', '#/settings', false, { width: 800, height: 360 }],
  ['sign-in-wide', '#/settings', false, { width: 915, height: 412 }],
  ['search', '#/search'],
  ['lists', '#/lists'],
  // The player is landscape-only: a control strip beside a full-height video, at the phone sizes it must fit.
  ['landscape-player', '#/play/tv/1000/2/3', true, { width: 923, height: 411 }],
  ['player-servers', '#/play/tv/1000/2/3', true, { width: 923, height: 411 }, '#server'],
  ['player-episodes', '#/play/tv/1000/2/3', true, { width: 800, height: 360 }, '#episode-btn'],
  ['player-finish', '#/play/tv/1000/2/3', true, { width: 923, height: 411 }, 'finish'],
  ['player-800', '#/play/tv/1000/2/3', true, { width: 800, height: 360 }],
  ['player-915', '#/play/tv/1000/2/3', true, { width: 915, height: 412 }],
  // A phone held sideways is wider than 720px, so this guards the short-viewport browse layout.
  ...[[923, 411], [800, 360], [915, 412]].map(([width, height]) => [`${width}-account`, '#/', false, { width, height }]),
  ['landscape-home', '#/', false, { width: 844, height: 390 }],
  ['landscape-no-server', '#/play/movie/2000', false, { width: 800, height: 360 }],
  ['home-scrolled', '#/', false, PHONE, page => page.evaluate(() => scrollTo(0, 560))],
  ['home-signed-out', '#/?out'],
  ['trending', '#/discover/trending'],
  ['releases', '#/discover/releases'],
  ['vibes', '#/discover/vibes/mystery'],
  ['results', '#/search/a'],
  ['movie', '#/title/movie/2003'],
  ['person', '#/person/9000'],
  ['title-scrolled', '#/title/tv/1000', false, PHONE, page => page.evaluate(() => scrollTo(0, 300))],
  ['title-menu', '#/title/tv/1000', false, PHONE, page => page.tap('#more-actions')],
  ['title-details', '#/title/tv/1000', false, PHONE, page => page.tap('#open-details')],
  ['title-episode', '#/title/tv/1000', false, PHONE, page => page.tap('.episode-open')],
  ['title-trailer', '#/title/tv/1000', false, PHONE, page => page.tap('.action-btn[data-video]')],
  ['filters', '#/discover', false, PHONE, page => page.tap('#filter-btn')],
  ['sort-menu', '#/discover', false, PHONE, page => page.tap('#sort-btn')],
  // The player bar carries the most controls, so a phone needs its own shot.
  ['player', '#/play/tv/1000/2/3', true],
  ['small-home', '#/', false, SMALL],
  ['adblock', '#/settings', false, PHONE, page => page.evaluate(() => { [...document.querySelectorAll('.settings-nav button')].find(b => /Playback/.test(b.textContent)).click(); })],
  ['camera', '#/', false, PHONE, page => page.evaluate(() => setCamera({ top: 184, bottom: 227, right: 58 }))],
  ['camera-player', '#/play/tv/1000/2/3', true, PHONE, page => page.evaluate(() => setCamera({ top: 184, bottom: 227, right: 58 }))],
  ['small-title', '#/title/tv/1000', false, SMALL],
  ['small-person', '#/person/9000', false, SMALL],
  ['small-search', '#/search/a', false, SMALL],
  ['small-filters', '#/discover', false, SMALL, page => page.tap('#filter-btn')],
  ['small-player', '#/play/tv/1000/2/3', true, SMALL],
];
const SOURCES = [
  { name: 'Northlight', movie: 'https://player.example/movie/{tmdb_id}', tv: 'https://player.example/tv/{tmdb_id}/{season}/{episode}', note: '1080p' },
  { name: 'Harbourlight', movie: 'https://player.example/movie/{tmdb_id}', tv: 'https://player.example/tv/{tmdb_id}/{season}/{episode}', note: '720p' },
];

let browser;
try {
  browser = await chromium.launch({ channel: 'msedge', headless: true });
} catch (error) {
  console.error('Could not launch Microsoft Edge. Install Edge, or install Playwright Chromium with: npx playwright install chromium');
  console.error(error.message);
  process.exit(1);
}

await new Promise(resolve => server.listen(0, resolve));
const base = `http://127.0.0.1:${server.address().port}/`;
let failed = false;

const only = process.argv.slice(2);
for (const [name, hash, sources, viewport = PHONE, act] of SHOTS) {
  if (only.length && !only.includes(name)) continue;
  const context = await browser.newContext({
    viewport,
    userAgent: 'Mozilla/5.0 (Linux; Android 17) AppleWebKit/537.36 Chrome/158.0.0.0 Mobile Safari/537.36',
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    colorScheme: 'dark',
  });
  await context.route('https://image.tmdb.org/**', route => {
    const file = new URL(route.request().url()).pathname.split('/').pop();
    return route.fulfill({ contentType: 'image/svg+xml', body: art(file) });
  });
  // A player that never answers would stall the shot, so the video source is a dark placeholder.
  await context.route('https://player.example/**', route => route.fulfill({
    contentType: 'text/html',
    body: '<body style="margin:0;display:grid;place-items:center;height:100vh;background:#000;color:#555;font:600 13px system-ui">video</body>',
  }));
  await context.route('https://www.youtube.com/**', route => route.fulfill({ contentType: 'text/html', body: '<body style="background:#000">' }));
  if (name.startsWith('sign-in')) {
    await context.addInitScript({ content: mock + `
      window.__signedOut = true;
      const originalInvoke = window.__TAURI__.core.invoke;
      window.__TAURI__.core.invoke = async (cmd, args) => {
        if (cmd === 'device_start') return { user_code: 'K4J8P7NZ', interval: 1, expires_in: 60, verification_url: 'https://trakt.tv/activate' };
        if (cmd === 'device_poll') return window.__signedOut ? 'pending' : 'ok';
        return originalInvoke(cmd, args);
      };` });
  } else await context.addInitScript(mock);
  await context.addInitScript(extra);
  await context.addInitScript(srcs => {
    localStorage.setItem('mode', 'media');
    localStorage.setItem('rail', 'narrow');
    if (srcs) localStorage.setItem('sources', JSON.stringify(srcs));
  }, sources ? SOURCES : null);

  const page = await context.newPage();
  page.on('pageerror', error => {
    failed = true;
    console.error(`${name}: ${error.message}`);
  });
  // The status bar, the gesture bar and the camera cutout, on a different side at each size.
  const insets = { top: 24, left: viewport === PHONE ? 40 : 0, right: viewport === SMALL ? 32 : 0, bottom: 16 };
  await (await context.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets });
  await page.goto(base + hash);
  if (name.endsWith('-account')) {
    for (const route of ['', 'lists', 'watchlist', 'lists/personal', 'list/1', 'lists/liked', 'lists/shared', 'calendar', 'history',
      'library', 'progress', 'profile', 'profile/progress', 'discover/recommended', 'settings', 'settings/servers', 'settings/ratings', 'hidden']) {
      if (route) await page.goto(base + '#/' + route);
      await page.waitForTimeout(500);
      const file = path.join(out, `${viewport.width}-${route.replace('/', '-') || 'home'}.png`);
      await page.screenshot({ path: file, scale: 'css' });
      console.log(`${route || 'home'}: ${file}`);
      if (!route || route === 'lists') {
        for (const row of route ? ['lists-mine'] : ['start', 'recent']) {
          await page.locator(`[data-row="${row}"]`).evaluate(el => el.scrollIntoView({ block: 'center' }));
          await page.waitForTimeout(300);
          await page.screenshot({ path: path.join(out, `${viewport.width}-${row}.png`), scale: 'css' });
        }
      }
    }
    await context.close();
    continue;
  }
  if (name.startsWith('sign-in')) {
    await page.click('#connect');
    await page.waitForSelector('#trakt-box .code');
    await page.goto(base + '#/');
    await page.waitForSelector('#trakt-box', { state: 'detached' });
    await page.goto(base + hash);
    await page.waitForSelector('#trakt-box .code');
  }
  await page.waitForTimeout(2500);
  if (act === 'finish') await page.evaluate(() => window.dispatchEvent(new MessageEvent('message', { data: { __filmieProgress: { t: 2700, d: 2760 } } })));
  else if (act) await (typeof act === 'string' ? page.click(act) : act(page));
  if (act) await page.waitForTimeout(900);
  const file = path.join(out, `${name}.png`);
  await page.screenshot({ path: file });
  if (name.startsWith('sign-in')) {
    const cancel = page.getByRole('button', { name: 'Cancel', exact: true });
    const bounds = await cancel.boundingBox();
    if (!bounds || bounds.y + bounds.height > viewport.height - 24) throw new Error('Sign-in actions need scrolling');
    await page.click('#copy-trakt');
    await page.waitForSelector('#copy-trakt:text("Copied!")');
    await cancel.click();
    await page.click('#connect');
    await page.waitForSelector('#trakt-box .code');
    await page.evaluate(() => { window.__signedOut = false; });
    await page.waitForURL(base + '#/');
  }
  console.log(`${name}: ${file}`);
  await context.close();
}

await browser.close();
server.close();
if (failed) process.exitCode = 1;
