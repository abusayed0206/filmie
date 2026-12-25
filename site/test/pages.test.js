import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(`../public/${path}`, import.meta.url), 'utf8');
const all = (html, re) => [...html.matchAll(re)].map(m => m[1]);
const PAGES = ['index.html', 'terms.html', 'privacy.html'];
const url = (lang, page) => `https://filmie.sayed.app/${lang === 'bn' ? 'bn/' : ''}${page.replace(/index\.html$|\.html$/, '')}`;

test('each page names itself and its translation for search engines', () => {
  for (const page of PAGES) for (const lang of ['en', 'bn']) {
    const html = read(lang === 'bn' ? `bn/${page}` : page);
    assert.ok(html.includes(`<html lang="${lang}">`), page);
    assert.ok(html.includes(`rel="canonical" href="${url(lang, page)}"`), page);
    for (const [code, target] of [['en', 'en'], ['bn', 'bn'], ['x-default', 'en']]) {
      assert.ok(html.includes(`hreflang="${code}" href="${url(target, page)}"`), `${lang} ${page} ${code}`);
    }
    assert.ok(read('sitemap.xml').includes(`<loc>${url(lang, page)}</loc>`), page);
  }
});

test('the Bangla pages keep every outside link and the same structure as the English ones', () => {
  const outside = html => new Set(all(html, /<a [^>]*href="(https:[^"]+)"/g));
  const shape = html => all(html.match(/<main[^]*<\/main>/)[0], /<(h[1-3]|li|details|figure|dt|code)\b/g).join(' ');
  for (const page of PAGES) {
    const [en, bn] = [read(page), read(`bn/${page}`)];
    assert.deepEqual([...outside(en)].filter(a => !outside(bn).has(a)), [], page);
    assert.equal(shape(bn), shape(en), page);
  }
});

test('every local link, image and anchor exists', () => {
  for (const page of [...PAGES, '404.html'].flatMap(p => [p, `bn/${p}`])) {
    const html = read(page);
    const targets = [...all(html, /(?:href|src)="([/#][^"]*)"/g), ...all(html, /srcset="([^"]+)"/g).flatMap(s => s.split(', ').map(x => x.split(' ')[0]))];
    for (const target of targets.filter(t => !t.includes('/fonts/purno-'))) {
      const [path, hash] = target.replace(/\?[^#]*/, '').split('#');
      const file = !path ? page : path.slice(1).replace(/\/$|^$/, m => `${m}index.html`);
      const found = [file, `${file}.html`].find(f => existsSync(new URL(`../public/${f}`, import.meta.url)));
      assert.ok(found, `${page}: ${target}`);
      if (hash) assert.ok(read(found).includes(`id="${hash}"`), `${page}: ${target}`);
    }
  }
});
