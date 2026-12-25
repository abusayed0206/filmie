// Title pages, the episode drawer and person pages.
Object.assign(pages, {
  title: (type, id, season) => showTitle(type === 'tv' ? 'tv' : 'movie', +id, season === undefined ? null : +season),
  person: id => showPerson(+id),
});

pages.title.bar = { back: true };
pages.person.bar = { back: true, title: 'Person', mode: 'bar', filters: 'local', trakt: false };

const seasonChoice = new Map(); // show id -> the season being viewed, so a refresh stays on it
const statusText = s => s ? s.replace(/\b\w/g, c => c.toUpperCase()) : '';
// The country chosen under Where to watch, else the system's.
const REGION = () => {
  try { return localStorage.getItem('region') ?? new Intl.Locale(navigator.language).region ?? 'US'; } catch { return 'US'; }
};

// Writes something for this title, then redraws it in place.
async function titleWrite(path, body, done) {
  await write(path, body);
  await refreshProgress().catch(console.warn);
  if (done) toast(done);
  await route({ soft: true });
}

function trackDrawer({ type, id, name, next, watched }) {
  const options = next ? [{ value: 'next', label: `Next: S${next[0]}E${next[1]}` }, { value: 'all', label: 'All episodes' }] : null;
  let target = options ? 'next' : 'movie';
  const d = drawer({
    title: 'Mark as watched', width: 400,
    body: `<p class="muted">${esc(name)}</p>
      ${options ? `<div class="filter-switch">${segmented('track-target', options, target, v => { target = v; }, 'What to mark')}</div>` : ''}
      <div class="list-picker">
        <button type="button" class="btn primary" data-when="now">Just now</button>
        <button type="button" class="btn" data-when="released">Release date</button>
        <label class="filter-field"><span class="filter-label">Other date</span><input type="datetime-local" id="track-date" aria-label="Date watched" max="${isoDate()}T23:59"></label>
        <button type="button" class="btn" data-when="other" disabled>Save this date</button>
        ${watched && type === 'movie' ? '<button type="button" class="btn danger" data-remove-plays>Remove all plays</button>' : ''}
      </div>`,
  });
  const dateInput = d.querySelector('#track-date');
  dateInput.oninput = () => { d.querySelector('[data-when="other"]').disabled = !dateInput.value; };
  d.querySelector('.list-picker').onclick = ev => {
    const button = ev.target.closest('button');
    if (!button) return;
    const removing = button.dataset.removePlays !== undefined;
    const save = async () => {
      button.disabled = true;
      try {
        if (removing) {
          await titleWrite('/sync/history/remove', historyBody({ type, id }), 'Removed from your history');
        } else {
          const when = { now: undefined, released: 'released', other: dateInput.value && new Date(dateInput.value).toISOString() }[button.dataset.when];
          const what = target === 'next' ? { type, id, season: next[0], episode: next[1] } : { type, id };
          await titleWrite('/sync/history', historyBody(what, when), 'Marked watched on Trakt');
        }
        d.close();
      } catch (e) { button.disabled = false; toast(e); }
    };
    if (removing) modal({ title: 'Remove all plays?', body: `<p class="muted">This removes every play of ${esc(name)} from your Trakt history.</p>`, actions: [{ label: 'Cancel' }, { label: 'Remove plays', primary: true, onClick: save }] });
    else if (watched && target !== 'next') modal({ title: 'Already watched', body: `<p class="muted">This adds another play of ${esc(name)} to your Trakt history.</p>`, actions: [{ label: 'Cancel' }, { label: 'Add another play', primary: true, onClick: save }] });
    else save();
  };
}

// Language and country codes as words. of() throws on a malformed code, so that falls back to the code itself.
function codeName(code, type) {
  if (!code) return '';
  try { return new Intl.DisplayNames(['en'], { type }).of(type === 'region' ? code.toUpperCase() : code); } catch { return code; }
}
const factRows = facts => facts.filter(([, v]) => v).map(([k, v]) => `<div class="fact"><span class="muted">${esc(k)}</span><span>${esc(v)}</span></div>`).join('');
// The essentials, beside the overview. The Details drawer repeats them with everything else.
const aboutFacts = (d, t) => [
  ['Released', fullDate(t?.released ?? t?.first_aired ?? d.release_date ?? d.first_air_date)], ['Network', t?.network], ['Language', codeName(t?.language ?? d.original_language, 'language')],
  ['Country', codeName(t?.country, 'region')], ['Genres', (d.genres ?? []).map(g => g.name).join(', ')],
];

async function detailsDrawer({ d, t, tt, links }) {
  const facts = [['Status', statusText(t?.status ?? d.status)], ['Certification', t?.certification], ['Runtime', runtimeText(t?.runtime ?? d.runtime)], ...aboutFacts(d, t)];
  const box = drawer({ title: 'Details', body: `<div class="fact-list">${factRows(facts)}</div><div id="details-more"></div>
    <h3 class="filter-section">Elsewhere</h3><div class="links">${links.map(([n, u]) => `<a href="${esc(u)}" target="_blank">${esc(n)}</a>`).join('')}</div>` });
  if (!t) return;
  const base = `/${tt}s/${t.ids.trakt}`;
  const none = () => null;
  // Only movies have /releases in the API.
  const [stats, studios, aliases, watching, translations, releases] = await Promise.all([
    traktGet(`${base}/stats`).catch(none), traktGet(`${base}/studios`).catch(none), traktGet(`${base}/aliases`).catch(none), traktGet(`${base}/watching`).catch(none),
    traktGet(`${base}/translations`).catch(none), tt === 'movie' ? traktGet(`${base}/releases/${REGION().toLowerCase()}`).catch(none) : null,
  ]);
  const statLine = stats && [['Watchers', stats.watchers], ['Plays', stats.plays], ['Collectors', stats.collectors], ['Lists', stats.lists], ['Favorited', stats.favorited], ['Comments', stats.comments]].filter(([, v]) => v);
  const more = [
    statLine?.length && `<h3 class="filter-section">On Trakt</h3><div class="fact-list">${watching?.length ? `<div class="fact"><span class="muted">Watching now</span><span>${num(watching.length)}</span></div>` : ''}${statLine.map(([k, v]) => `<div class="fact"><span class="muted">${k}</span><span>${num(v)}</span></div>`).join('')}</div>`,
    releases?.length && `<h3 class="filter-section">Releases in ${esc(REGION())}</h3><div class="fact-list">${releases.map(r => `<div class="fact"><span class="muted">${esc(statusText(r.release_type) || 'Release')}${r.note ? ` · ${esc(r.note)}` : ''}</span><span>${esc(fullDate(r.release_date))}</span></div>`).join('')}</div>`,
    studios?.length && `<h3 class="filter-section">Studios</h3><p>${esc(studios.map(s => s.name).join(', '))}</p>`,
    aliases?.length && `<h3 class="filter-section">Also known as</h3><p class="muted">${esc([...new Set(aliases.map(a => a.title))].slice(0, 12).join(', '))}</p>`,
    translations?.length && `<h3 class="filter-section">Translated into</h3><p class="muted">${esc([...new Set(translations.map(x => codeName(x.language, 'language')))].join(', '))}</p>`,
  ].filter(Boolean).join('');
  box.querySelector('#details-more').innerHTML = more;
}

async function historyDrawer(title, tt, t) {
  const d = drawer({ title: `Your history`, width: 400, body: `<p class="muted">${esc(title)}</p><p class="muted" id="plays">Loading…</p>` });
  const plays = await traktGet(`/sync/history/${tt}s/${t.ids.trakt}?limit=100`).catch(() => null);
  const box = d.querySelector('#plays');
  if (!plays?.length) { box.textContent = 'No plays yet.'; return; }
  box.outerHTML = `<div class="fact-list">${plays.map(p => `<div class="fact"><span>${esc(p.episode ? episodeLine(p.episode) : title)}</span><span class="muted">${esc(new Date(p.watched_at).toLocaleDateString())}</span></div>`).join('')}</div>`;
}

// A real link underneath, so it's still a link to the keyboard and screen readers. A press plays it here instead.
const videoLink = (key, title) => `href="https://www.youtube.com/watch?v=${esc(key)}" target="_blank" data-video="${esc(key)}" data-video-title="${esc(title)}"`;
const publicListCard = l => `<a class="list-tile" href="#/list/${l.ids.trakt}/public"><b>${esc(l.name)}</b><span>${num(l.item_count)} items${l.user?.username ? ` · ${esc(l.user.username)}` : ''}</span>${l.description ? `<p>${esc(l.description)}</p>` : ''}</a>`;

document.addEventListener('click', ev => {
  const video = ev.target.closest('[data-video]');
  if (video) {
    ev.preventDefault();
    playVideo(video.dataset.video, video.dataset.videoTitle);
  }
});

// Nanocrowd's keywords as a circular word cloud, sized by how often viewers use each word.
// Its genres can list films, so those link to the Vibes page.
function vibeCloud(keywords) {
  const box = 320;
  const input = keywords.slice(0, 20).map(k => ({ term: k.term, weight: k.fpm }));
  // Long words may not fit at full size, so smaller sizes are tried until every word has a place.
  let words = [];
  for (const max of [40, 34, 29, 25, 22]) {
    words = cloudLayout(input, box, { max, min: Math.min(12, max - 10) });
    if (words.length === input.length) break;
  }
  const text = (w, i) => {
    const t = `<text x="${w.x}" y="${w.y}" font-size="${w.size}" class="cloud-word tone-${i === 0 ? 0 : i < 6 ? 1 : 2}">${esc(w.term)}</text>`;
    return VIBES_GENRES.includes(w.term) ? `<a href="#/discover/vibes/${w.term}" aria-label="${esc(w.term)} films">${t}</a>` : t;
  };
  return `<svg class="vibe-cloud" viewBox="0 0 ${box} ${box}" role="img" aria-label="Viewer vibes from Nanocrowd: ${esc(words.map(w => w.term).join(', '))}">
${words.map(text).join('')}</svg>`;
}

// The services a title is on in one country. TMDB gives one link per title, its own page, which leads to each service.
function watchList(providers, type, id) {
  const entry = providers[REGION()];
  const options = watchOptions(entry);
  if (!options.length) return `<p class="muted">No streaming, rental or purchase options found in ${esc(codeName(REGION(), 'region'))}.</p>`;
  const link = entry.link ?? `https://www.themoviedb.org/${type}/${id}/watch`;
  return options.map(o => `<a class="watch-option" href="${esc(link)}" target="_blank" title="${esc(o.name)}: see the offers on TMDB">
    ${o.logo ? `<img src="${IMG}w92${esc(o.logo)}" alt="" loading="lazy">` : ''}<span><b>${esc(o.name)}</b><small class="muted">${esc(o.kinds.join(' · '))}</small></span></a>`).join('');
}
function watchRow(providers, type, id) {
  const countries = [...new Set([REGION(), ...Object.keys(providers)])].map(c => [c, codeName(c, 'region')]).sort((a, b) => a[1].localeCompare(b[1]));
  return `<section class="row"><div class="row-head"><div class="row-heading"><h2>Where to watch</h2><small class="muted">Data from JustWatch</small></div>
      <div class="row-tools"><select id="watch-region" aria-label="Country">${countries.map(([c, n]) => `<option value="${esc(c)}"${c === REGION() ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></div></div>
    <div class="watch-list" id="watch-list" aria-live="polite">${watchList(providers, type, id)}</div></section>`;
}

async function showTitle(type, id, season = null) {
  const token = routeToken;
  const tt = traktType(type);
  const none = e => { console.warn('Trakt lookup failed', e); return null; };
  const [d, t] = await Promise.all([
    tmdb(`/${type}/${id}`, { append_to_response: 'external_ids,videos,credits,watch/providers' }),
    traktGet(`/search/tmdb/${id}?type=${tt}`).then(r => {
      const found = r[0]?.[tt];
      return found ? traktGet(`/${tt}s/${found.ids.trakt}?extended=full`) : null;
    }).catch(none),
  ]);
  if (token !== routeToken) return;
  const name = d.title ?? d.name;
  const imdb = d.external_ids?.imdb_id;
  const trailerKey = pickTrailer(d.videos?.results)?.key ?? youtubeKey(t?.trailer);
  const trailerLink = trailerKey && videoLink(trailerKey, `${name}: Trailer`);
  const q = encodeURIComponent(name);
  const links = [
    t && ['Trakt', `https://app.trakt.tv/${tt}s/${encodeURIComponent(t.ids.slug)}`],
    imdb && ['IMDb', `https://www.imdb.com/title/${imdb}/`],
    type === 'movie' && ['Letterboxd', `https://letterboxd.com/tmdb/${id}/`],
    ['TMDB', `https://www.themoviedb.org/${type}/${id}`],
    ['Rotten Tomatoes', `https://www.rottentomatoes.com/search?search=${q}`],
    ['Metacritic', `https://www.metacritic.com/search/${q}/`],
  ].filter(Boolean);
  const next = type === 'tv' ? nextEps.get(id) : null;
  const started = !!next;
  const watched = type === 'movie' ? watchedMovie(id) : !!watchedShow(id) && !started;
  const listed = inWatchlist(tt, id);
  const status = statusTag({ dropped: type === 'tv' && droppedShow(id), watched, started, postCredits: t?.after_credits || t?.during_credits, watchlisted: listed });
  const credits = type === 'movie'
    ? ['Directed by', (d.credits?.crew ?? []).filter(c => c.job === 'Director')]
    : ['Created by', d.created_by ?? []];
  const people = credits[1].slice(0, 2);
  const length = runtimeText(t?.runtime ?? d.runtime);
  const airing = t?.status ?? d.status;
  const line = [yearOf(d), length, type === 'tv' && (t?.aired_episodes ?? d.number_of_episodes) && `${t?.aired_episodes ?? d.number_of_episodes} episodes`, t?.certification, statusText(t?.genres?.[0] ?? d.genres?.[0]?.name), airing && !/^released$/i.test(airing) && statusText(airing)].filter(Boolean);
  const canPlay = playHref(type, id);
  const tagline = t?.tagline ?? d.tagline;
  const providers = d['watch/providers']?.results ?? {};
  setBarTitle(name); // only a phone shows it, once the page has scrolled past the name

  app.innerHTML = `<section class="summary">
    <div class="hero-back"${d.backdrop_path ? ` style="background-image:url('${IMG}w780${esc(d.backdrop_path)}')"` : ''}></div>
    <div class="summary-inner">
      <div class="hero-poster">${trailerLink ? `<a ${trailerLink} aria-label="Watch the trailer">` : '<div>'}
        ${d.poster_path ? `<img class="summary-poster" src="${IMG}w500${esc(d.poster_path)}" alt="">` : `<div class="summary-poster no-poster">${esc(name)}</div>`}${trailerLink ? '</a>' : '</div>'}
        ${status ? `<i class="status-tag">${esc(status)}</i>` : ''}</div>
      <div class="summary-info">
        <h1>${esc(name)}</h1>
        ${people.length ? `<p class="credit-line">${esc(credits[0])} ${people.map(p => `<a href="#/person/${+p.id}">${esc(p.name)}</a>`).join(', ')}</p>` : ''}
        <p class="meta-line muted"><span>${esc(line.join(' • '))}</span> <button type="button" class="link-btn" id="open-details">Details</button></p>
        <div class="title-ratings" id="title-ratings" aria-busy="true">${titleRatingsStart(type, id)}</div>
        ${tagline ? `<p class="tagline">${esc(tagline)}</p>` : ''}
        <p class="overview" id="overview">${esc(t?.overview ?? d.overview)}</p>
        <div class="action-bar">
          <a class="action-play" href="${canPlay}">${icon('play')}<span>${next ? `S${next[0]}E${next[1]}` : 'Play'}</span></a>
          ${user ? `<button type="button" class="action-btn track-btn${watched ? ' on' : ''}" id="track" title="Mark as watched" aria-label="Mark as watched">${icon('check')}</button>
            <button type="button" class="action-btn${listed ? ' on' : ''}" id="watchlist" title="${listed ? 'On your watchlist' : 'Add to watchlist'}" aria-label="${listed ? 'Remove from watchlist' : 'Add to watchlist'}" aria-pressed="${!!listed}">${icon('bookmark')}</button>` : ''}
          ${trailerLink ? `<a class="action-btn" ${trailerLink} title="Trailer" aria-label="Watch the trailer">${icon('video')}</a>` : ''}
          ${user ? `<button type="button" class="action-btn" id="favorite" title="Favorite" aria-label="Favorite" aria-pressed="false">${icon('heart')}</button>
            <button type="button" class="action-btn" id="more-actions" title="More" aria-label="More actions">${icon('more')}</button>` : ''}
        </div>
      </div>
      <aside class="title-side" id="vibes" hidden></aside>
    </div></section>
    <div class="page title-rows" id="title-rows">${watchRow(providers, type, id)}</div>`;

  const $ = s => document.getElementById(s);
  $('watch-region').onchange = ev => {
    try { localStorage.setItem('region', ev.target.value); } catch {}
    $('watch-list').innerHTML = watchList(providers, type, id);
  };
  $('open-details').onclick = () => detailsDrawer({ d, t, tt, links });
  const body = { [`${tt}s`]: [ids(id)] };
  if (user) {
    busy($('track'), () => trackDrawer({ type, id, name, next, watched }));
    busy($('watchlist'), () => titleWrite(listed ? '/sync/watchlist/remove' : '/sync/watchlist', body, listed ? 'Removed from watchlist' : 'Added to watchlist'));
    const moreItems = [
      { label: 'Add to list', icon: 'list', onClick: () => openListPicker({ type, id, title: name }) },
      { label: 'Add to library', icon: 'library', onClick: () => titleWrite('/sync/collection', body, 'Added to your library').catch(toast) },
      t && { label: 'Your history', icon: 'history', onClick: () => historyDrawer(name, tt, t) },
      // shortcut: no way to add a note here, because Trakt's contract doesn't say what the note's `item` must hold. Upgrade once a real POST /notes is confirmed.
      type === 'tv' && droppedShow(id) && { label: 'Undrop this show', icon: 'plus', onClick: () => titleWrite('/users/hidden/dropped/remove', body, 'Back in your progress').catch(toast) },
      type === 'tv' && !droppedShow(id) && { label: 'Drop this show', icon: 'close', danger: true, onClick: () => modal({
        title: 'Drop this show?',
        body: `<p class="muted">${esc(name)} will move to your dropped shows, and leave Continue Watching.</p>`,
        actions: [{ label: 'Cancel' }, { label: 'Drop show', primary: true, onClick: () => titleWrite('/users/hidden/dropped', body, 'Show dropped').catch(toast) }],
      }) },
    ].filter(Boolean);
    menu($('more-actions'), moreItems);
    const favorite = $('favorite');
    // Favourites aren't in the library mirror, so this asks once the page is up.
    traktGet(`/sync/favorites/${tt}s/rank/asc?limit=100`).then(list => {
      const on = (list ?? []).some(x => x[tt]?.ids?.tmdb === id);
      favorite.classList.toggle('on', on);
      favorite.setAttribute('aria-pressed', String(on));
    }).catch(console.warn);
    busy(favorite, async () => {
      const on = favorite.getAttribute('aria-pressed') === 'true';
      await trakt('POST', on ? '/sync/favorites/remove' : '/sync/favorites', body);
      favorite.classList.toggle('on', !on);
      favorite.setAttribute('aria-pressed', String(!on));
      toast(on ? 'Removed from favorites' : 'Added to favorites');
    });
  }

  // Nanocrowd: what viewers say the title is about, titles that feel like it, and its audience rating. Its catalog
  // holds movies and shows, and spells titles without accents.
  const vibes = imdb && yearOf(d)
    ? invoke('nanocrowd_title_info', { title: plainTitle(name), year: +yearOf(d), imdbId: imdb }).catch(e => { console.warn(e); return null; })
    : null;
  titleRatings($('title-ratings'), { type, id, imdb, name, year: yearOf(d), t, d, links, info: vibes });
  vibes?.then(info => {
    const box = $('vibes');
    if (!box || token !== routeToken || !info?.keywords?.length) return;
    box.innerHTML = vibeCloud(info.keywords);
    box.hidden = false;
  });

  const base = t && `/${tt}s/${t.ids.trakt}`;
  const into = $('title-rows');
  const seasons = type === 'tv' ? await seasonRail({ d, id, t, into, season, next }) : null;
  if (token !== routeToken) return;
  const cast = d.credits?.cast?.slice(0, 20) ?? [];
  // One row of similar titles from both Nanocrowd (titles it knows) and Trakt's Related, taking turns, each title once.
  // A show's similar titles in Nanocrowd are shows, and a movie's are movies.
  const fromTrakt = async () => t ? (await traktGet(`${base}/related?limit=20&extended=full`)).map(x => norm(x, tt)).filter(Boolean) : [];
  const fromNanocrowd = async () => vibes ? (await Promise.all(((await vibes)?.mostLikeTitles ?? []).slice(0, 20).map(r => tmdbMatch(type, r.title, r.year)))).filter(Boolean) : [];
  const similar = (t || vibes) && (async () => {
    const [nanocrowd, trakt] = await Promise.all([fromNanocrowd().catch(() => []), fromTrakt().catch(() => [])]);
    // Each card names its source, so it's clear what Nanocrowd added.
    return mergeSimilar([{ from: 'Nanocrowd', items: nanocrowd }, { from: 'Trakt', items: trakt }], { type, id }).map(it => posterCard(it, { label: it.from })).join('');
  });
  const rows = renderRows([
    cast.length && { id: 'cast', title: 'Cast', load: async () => cast.map(personCard).join('') },
    similar && { id: 'similar', title: 'More like this', bright: true, load: similar },
    t && { id: 'lists', title: 'Lists', kind: 'list', load: async () => (await traktGet(`${base}/lists/personal/popular?limit=10`)).map(publicListCard).join('') },
  ], into);
  await rows;
}

// ---------- seasons
async function seasonRail({ d, id, t, into, season, next }) {
  const token = routeToken;
  const list = (d.seasons ?? []).filter(s => s.episode_count > 0);
  if (!list.length) return;
  const requested = season ?? seasonChoice.get(id);
  const fallback = (next ?? [list.find(s => s.season_number > 0)?.season_number ?? list[0].season_number])[0];
  let current = list.some(s => s.season_number === requested) ? requested : fallback;
  // Per-episode watched state, fetched fresh; null when signed out.
  const progress = user && t ? await trakt('GET', `/shows/${t.ids.trakt}/progress/watched`, null).catch(() => null) : null;
  if (token !== routeToken) return;
  into.insertAdjacentHTML('beforeend', `<section class="row" id="season-row"><div class="row-head"><div class="row-heading"><h2>Seasons</h2></div>
      <div class="row-tools season-tools"><select id="season" aria-label="Season">${list.map(s => `<option value="${s.season_number}">${esc(s.name)} (${s.episode_count})</option>`).join('')}</select>
      <button type="button" class="btn" id="view-seasons">View All</button></div></div>
    <div class="row-body"><div class="track kind-landscape" id="episodes">${skeletonCards(6, 'landscape')}</div></div></section>`);
  const select = document.getElementById('season');
  select.value = String(current);
  const seasonDone = n => {
    const s = progress?.seasons?.find(x => x.number === n);
    return s ? `${s.completed}/${s.aired}` : '';
  };
  const load = async n => {
    current = n;
    seasonChoice.set(id, n);
    select.value = String(n);
    const data = await tmdb(`/tv/${id}/season/${n}`);
    if (token !== routeToken) return;
    const eps = progress?.seasons?.find(x => x.number === n)?.episodes ?? [];
    const isWatched = e => eps.some(x => x.number === e && x.completed);
    const track = document.getElementById('episodes');
    track.innerHTML = (data.episodes ?? []).map(e => `<div class="media-card landscape-card episode-card${isWatched(e.episode_number) ? ' is-watched' : ''}">
      <button type="button" class="episode-open" data-episode="${e.episode_number}" aria-label="Episode ${e.episode_number}: ${esc(e.name)}">
        <div class="art${e.still_path ? ' has-art' : ''}"${e.still_path ? ` style="background-image:url('${IMG}w500${esc(e.still_path)}')"` : ''}><span class="cover-title">${esc(e.name)}</span>${isWatched(e.episode_number) ? '<i class="status-tag">Watched</i>' : ''}</div>
        <b>${e.episode_number}. ${esc(e.name)}</b><small class="muted">${esc(shortDate(e.air_date) || 'TBA')}${e.runtime ? ` · ${runtimeText(e.runtime)}` : ''}</small></button></div>`).join('');
    track.onclick = ev => {
      const open = ev.target.closest('[data-episode]');
      if (!open) return;
      const e = data.episodes.find(x => x.episode_number === +open.dataset.episode);
      episodeDrawer({ id, season: n, e, watched: isWatched(e.episode_number), name: d.name ?? d.title, onChange: () => route({ soft: true }) });
    };
    // Opens on the next episode to watch.
    const target = next && next[0] === n ? track.querySelector(`[data-episode="${next[1]}"]`)?.closest('.media-card') : null;
    track.scrollLeft = target ? target.offsetLeft - track.offsetLeft : 0;
  };
  select.onchange = () => load(+select.value).catch(toast);
  document.getElementById('view-seasons').onclick = () => {
    const box = drawer({ title: 'Seasons', width: 400, body: `<div class="list-picker">${list.map(s => `<button type="button" class="btn${s.season_number === current ? ' on' : ''}" data-season="${s.season_number}"><span>${esc(s.name)}</span><small class="muted">${s.episode_count} episodes${seasonDone(s.season_number) ? ` · ${seasonDone(s.season_number)} watched` : ''}</small></button>`).join('')}</div>` });
    box.querySelector('.list-picker').onclick = ev => {
      const button = ev.target.closest('[data-season]');
      if (!button) return;
      box.close();
      load(+button.dataset.season).catch(toast);
    };
  };
  await load(current).catch(toast);
}

function episodeDrawer({ id, season, e, watched, name, onChange }) {
  const d = drawer({
    title: e.name,
    body: `${e.still_path ? `<img class="episode-still" src="${IMG}w780${esc(e.still_path)}" alt="">` : ''}
      <p class="muted">${esc(name)} · S${season}E${e.episode_number}${e.air_date ? ` · ${esc(shortDate(e.air_date))}` : ''}${e.runtime ? ` · ${runtimeText(e.runtime)}` : ''}</p>
      <div class="episode-actions"><a class="btn primary" href="#/play/tv/${id}/${season}/${e.episode_number}" data-close>${icon('play')}Play</a>
        ${user ? `<button type="button" class="btn${watched ? ' on' : ''}" id="episode-watch">${icon('check')}${watched ? 'Watched' : 'Mark watched'}</button>` : ''}</div>
      <p class="overview">${esc(e.overview)}</p>`,
  });
  d.querySelector('a[data-close]').addEventListener('click', () => d.close());
  if (!user) return;
  busy(d.querySelector('#episode-watch'), async () => {
    await write(watched ? '/sync/history/remove' : '/sync/history', episodeBody(id, season, e.episode_number));
    await refreshProgress().catch(console.warn);
    toast(watched ? 'Removed from your history' : 'Marked watched on Trakt');
    d.close();
    onChange();
  });
}

// ---------- people. Cast comes from TMDB, so a person's address is their TMDB id.
async function showPerson(id) {
  const token = routeToken;
  const none = () => null;
  const [photo, found] = await Promise.all([tmdb(`/person/${id}`).catch(none), traktGet(`/search/tmdb/${id}?type=person`).catch(none)]);
  if (token !== routeToken) return;
  const slug = found?.[0]?.person?.ids?.trakt;
  const p = slug ? await traktGet(`/people/${slug}?extended=full`).catch(none) : null;
  if (token !== routeToken) return;
  const name = p?.name ?? photo?.name;
  if (!name) throw new Error('This person could not be found.');
  setBarTitle(name);
  const born = p?.birthday ?? photo?.birthday;
  const died = p?.death ?? photo?.deathday;
  const facts = [born && `Born ${shortDate(born)}, ${born.slice(0, 4)}`, died && `Died ${shortDate(died)}, ${died.slice(0, 4)}`, p?.birthplace ?? photo?.place_of_birth].filter(Boolean);
  app.innerHTML = `<section class="summary"><div class="summary-inner">
      <div class="hero-poster">${photo?.profile_path ? `<img class="summary-poster" src="${IMG}w500${esc(photo.profile_path)}" alt="">` : `<div class="summary-poster no-poster">${icon('user')}</div>`}</div>
      <div class="summary-info"><h1>${esc(name)}</h1><p class="meta-line muted">${esc(facts.join(' • '))}</p><p class="overview">${esc(p?.biography ?? photo?.biography ?? '')}</p></div>
    </div></section><div class="page title-rows" id="person-rows"></div>`;
  const credits = (kind, type) => ({
    id: `person-${kind}`, title: kind === 'movies' ? 'Movies' : 'Shows', bright: true,
    load: async () => (slug ? posters(newestCredits((await traktGet(`/people/${slug}/${kind}?extended=full`)).cast), type, x => x.character || '') : ''),
  });
  await renderRows([getMode() !== 'show' && credits('movies', 'movie'), getMode() !== 'movie' && credits('shows', 'show')], app.querySelector('#person-rows'));
}
