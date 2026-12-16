// The player page, then the router and start-up.
Object.assign(pages, {
  async play(type, id, s, e) {
    const sources = playbackSources(getSources(), restricted());
    [id, s, e] = [+id, +s, +e];
    const token = routeToken;
    if (!sources.length && restricted()) {
      app.innerHTML = '<div class="page"><p>Custom servers require higher-rated content to be enabled.</p><a class="btn" href="#/settings">Settings</a></div>';
      return;
    }
    const metadata = () => Promise.all([titleData(type, id), build.store ? traktTitle(type, id) : null]);
    if (!sources.length) {
      const [d, record] = await metadata().catch(() => [null, null]);
      if (build.store && !storeTitleAllowed(d, record, build.expanded)) throw new Error(contentNotice);
      if (token !== routeToken) return;
      const name = d?.title ?? d?.name;
      const what = type === 'tv' && name ? `${name}, S${s}E${e}` : name;
      setBarTitle('Play');
      app.innerHTML = `<div class="page"><section class="no-server">
        ${d?.poster_path ? `<img class="no-server-poster" src="${IMG}w342${esc(d.poster_path)}" alt="">` : ''}
        <div class="no-server-text"><h1>Add a video server to play ${esc(what ?? 'this')}</h1>
          <p>Filmie doesn't come with any video servers. Add one and it will play here, with your place in a show kept for you.</p>
          <ol><li>Open Settings, where the form is ready to fill in.</li><li>Enter the server's link and how its movie and TV addresses are built.</li><li>Press Back to return here and start watching.</li></ol>
          <div class="no-server-actions"><a class="btn primary" href="#/settings/servers">${icon('plus')}Add a server</a><a class="btn" href="#/title/${type === 'tv' ? 'tv' : 'movie'}/${id}">View details</a></div>
          <p class="muted">Only add servers you have the right to use.</p></div></section></div>`;
      return;
    }
    const { server, auto, remembered, pool } = serverChoice(sources, getServer(sources.length), getAutoServer(), rememberedServer(type, id));
    const tt = traktType(type);
    const [d, record] = await metadata();
    if (build.store && !storeTitleAllowed(d, record, build.expanded)) {
      if (token !== routeToken) return;
      document.body.classList.remove('playing');
      app.innerHTML = `<div class="page"><p>${contentNotice}</p><a class="btn" href="#/">Home</a> <a class="btn" href="#/settings">Settings</a></div>`;
      return;
    }
    const next = type === 'tv' ? episodeAfter(d, s, e) : null;
    const episode = type === 'tv' ? (await tmdb(`/tv/${id}/season/${s}`).catch(() => null))?.episodes?.find(x => x.episode_number === e) : null;
    if (token !== routeToken) return;
    const epName = episode?.name;
    const src = fillTemplate(sources[server][type === 'movie' ? 'movie' : 'tv'], { tmdb_id: id, season: s, episode: e });
    const backHref = type === 'tv' ? `#/title/tv/${id}/${s}` : `#/title/movie/${id}`;
    const seasonOptions = (d.seasons ?? []).map(x => `<option value="${x.season_number}" ${x.season_number === s ? 'selected' : ''}>${esc(x.name)} (${x.episode_count})</option>`).join('');
    const episodeMenuHtml = type === 'tv' ? `<div class="episode-picker">
        <button id="episode-btn" class="btn episode-btn" aria-haspopup="true" aria-expanded="false" title="Choose a season and episode">
          ${icon('list')}<span class="label">Episodes</span><span class="episode-btn-now">S${s}E${e}</span>${icon('chevron')}
        </button>
        <div class="episode-menu" id="episode-menu" hidden>
          <div class="episode-menu-head"><b>Episodes</b><select id="episode-season" aria-label="Season">${seasonOptions}</select><button type="button" class="icon-btn ghost player-menu-close" aria-label="Close episodes">${icon('close')}</button></div>
          <div class="episode-list" id="episode-list"><p class="menu-note">Loading…</p></div>
        </div>
      </div>` : '';
    const btn = (id, ic, label) => `<button id="${id}" class="btn">${icon(ic)}<span class="label">${label}</span></button>`;
    const serverOptions = sources.map((x, i) => `<button type="button" class="server-option" data-server="${i}" aria-pressed="${i === server}">
        <span class="server-option-text"><b>${esc(x.name)}</b>${x.note ? `<small>${esc(x.note)}</small>` : ''}</span>
        ${icon('check')}
      </button>`).join('');
    const autoOption = pool.length > 1 ? `<button type="button" class="server-option" data-server="auto" aria-pressed="${auto}">
        <span class="server-option-text"><b>Auto</b><small>Tries every server and plays the sharpest</small></span>
        ${icon('check')}
      </button>` : '';
    // The bar sits above the iframe, never over it, so the player's own controls stay clickable.
    // The server list opens over the video only while choosing, so it costs the player no space.
    app.innerHTML = `<div class="player-page">
      <div class="player-bar">
        <a class="icon-btn ghost" href="${backHref}" data-player-back aria-label="Back" title="Back">${icon('back')}</a>
        <a class="icon-btn ghost player-extra" href="#/" aria-label="Home" title="Home">${icon('home')}</a>
        <div class="player-title"><b>${esc(d.title ?? d.name)}</b>
          <span>${type === 'tv' ? `S${s} · E${e}${epName ? ` · ${esc(epName)}` : ''}` : esc(yearOf(d))}</span></div>
        <a class="btn player-extra" href="${backHref}" title="Open the ${type === 'tv' ? 'show' : 'movie'}'s page">${icon('info')}<span class="label">Details</span></a>
        ${episodeMenuHtml}
        <div class="server-picker">
          <button id="server" class="btn server-btn" aria-haspopup="true" aria-expanded="false" title="Change server">
            ${icon('tv')}<span class="server-btn-name">${esc(sources[server].name)}</span>${icon('chevron')}
          </button>
          <div class="server-menu" id="server-menu" role="group" aria-label="Video servers" hidden>
            <div class="server-menu-head"><b>Video servers</b><button type="button" class="icon-btn ghost player-menu-close" aria-label="Close servers">${icon('close')}</button></div>
            ${autoOption}${serverOptions}
            <a class="server-menu-edit" href="#/settings">Edit servers</a>
          </div>
        </div>
        ${user ? `<span class="divider player-extra"></span>${btn('mark', 'check', 'Mark watched')}${btn('wl', 'plus', 'Watchlist')}` : ''}
        ${next ? `<a class="btn primary player-extra" href="#/play/tv/${id}/${next[0]}/${next[1]}" title="Next episode: S${next[0]} · E${next[1]}"><span class="label">Next</span>${icon('next')}</a>` : ''}
        <button id="player-more" class="icon-btn ghost player-more" aria-haspopup="true" aria-label="More actions" title="More actions">${icon('more')}</button>
        ${fsButton}
      </div>
      <iframe class="player" src="${esc(src)}" title="Video player" allow="autoplay *; fullscreen *; encrypted-media *; picture-in-picture *" allowfullscreen referrerpolicy="origin"></iframe>
      <div class="player-panel"><div class="player-actions"></div></div></div>`;
    nowPlaying = {
      entry: { kind: type, id, title: d.title ?? d.name, season: type === 'tv' ? s : null, episode: type === 'tv' ? e : null, position: 0, duration: 0 },
      runtime: type === 'movie' ? d.runtime : episode?.runtime,
    };
    savePlayed();
    const serverBtn = document.getElementById('server');
    const serverMenu = document.getElementById('server-menu');
    const playerPage = app.querySelector('.player-page');
    const playerFrame = app.querySelector('.player');
    // On a phone the bar's controls move into a strip beside the video (see the phones section of style.css);
    // the same buttons keep their ids and handlers, and only they move, never the iframe, so nothing reloads.
    const phoneMq = matchMedia('(max-width: 720px), (max-height: 500px) and (pointer: coarse)');
    let panelMoved = false;
    const ensurePanel = () => {
      if (panelMoved || !phoneMq.matches) return;
      panelMoved = true;
      const panel = playerPage.querySelector('.player-panel');
      const actions = panel.querySelector('.player-actions');
      const backLink = playerPage.querySelector('[data-player-back]');
      backLink && panel.prepend(backLink);
      [playerPage.querySelector('a.player-extra[href^="#/play/"]'), document.getElementById('mark'), document.getElementById('wl'),
        playerPage.querySelector('a.player-extra[href^="#/title/"]')].forEach(el => el && actions.append(el));
      playerPage.querySelector('.fs-btn') && actions.append(playerPage.querySelector('.fs-btn'));
      [playerPage.querySelector('.server-picker'), playerPage.querySelector('.episode-picker'), document.getElementById('player-more')].forEach(el => el && panel.append(el));
    };
    ensurePanel();
    phoneMq.addEventListener?.('change', ensurePanel);
    // Changing episode replaces the player's history entry, so Back leaves the player instead of replaying earlier episodes.
    // navigation.back() also steps over the entries the video iframe adds, which history.back() would walk through.
    playerPage.addEventListener('click', ev => {
      const a = ev.target.closest('a[href]');
      if (!a) return;
      if (a.hasAttribute('data-player-back') && window.navigation?.canGoBack) { ev.preventDefault(); navigation.back(); }
      else if (a.getAttribute('href').startsWith('#/play/')) { ev.preventDefault(); location.replace(a.getAttribute('href')); }
    });
    const sendQuality = () => {
      try { playerFrame.contentWindow.postMessage({ __filmieQuality: getQuality() }, '*'); } catch {}
    };
    const syncQuality = () => {
      sendQuality();
      setTimeout(sendQuality, 1200);
      setTimeout(sendQuality, 3500);
    };
    playerFrame.addEventListener('load', syncQuality);
    syncQuality();
    const closeMenu = () => { serverMenu.hidden = true; serverBtn.setAttribute('aria-expanded', 'false'); };
    serverBtn.onclick = () => {
      serverMenu.hidden = !serverMenu.hidden;
      serverBtn.setAttribute('aria-expanded', String(!serverMenu.hidden));
    };
    serverMenu.querySelector('.player-menu-close').onclick = closeMenu;
    const srcFor = i => fillTemplate(sources[i][type === 'movie' ? 'movie' : 'tv'], { tmdb_id: id, season: s, episode: e });
    let current = server;
    const switchTo = i => {
      current = i;
      // replace() adds no history entry, where setting src would add one that Back then walks through.
      // src keeps the first server, which is why the player's allow list uses * and not the default of src's origin.
      try { playerFrame.contentWindow.location.replace(srcFor(i)); } catch { playerFrame.src = srcFor(i); }
      syncQuality();
      serverBtn.querySelector('.server-btn-name').textContent = sources[i].name;
      serverMenu.querySelectorAll('[data-server]').forEach(o => o.setAttribute('aria-pressed', String(o.dataset.server === String(i) || (o.dataset.server === 'auto' && pool.includes(i) && getAutoServer()))));
    };
    // The race: every other server loads in a hidden, muted frame, each frame's injected script reports its video height,
    // and after a few seconds the player moves to the tallest if it beats the current one, or to any that played if it didn't.
    // shortcut: players that hide their <video> never report, so they lose the race; pin one from the menu to keep it.
    let stopRace = () => {};
    const race = () => {
      stopRace();
      if (!pool.includes(current)) switchTo(pool[0]);
      const frames = sources.map((_, i) => {
        if (i === current) return playerFrame;
        if (!pool.includes(i)) return null; // the demo, once a real server exists
        const f = document.createElement('iframe');
        f.className = 'player-probe';
        f.tabIndex = -1;
        f.setAttribute('aria-hidden', 'true');
        f.allow = 'encrypted-media'; // no autoplay, so a probe can't play sound before it hears it is one
        f.referrerPolicy = 'origin';
        f.src = srcFor(i);
        f.addEventListener('load', () => { try { f.contentWindow.postMessage({ __filmieProbe: 1 }, '*'); } catch {} });
        playerPage.append(f);
        return f;
      });
      const heights = sources.map(() => 0);
      const onMessage = ev => {
        const h = ev.data?.__filmieVideo?.h;
        if (!Number.isFinite(h) || h <= 0 || h > 10000) return;
        // The report comes from whichever nested frame holds the video, so climb to the frame this page made.
        for (let w = ev.source; w; w = w.parent) {
          const i = frames.findIndex(f => f?.contentWindow === w);
          if (i >= 0) { if (pool.includes(i)) heights[i] = Math.max(heights[i], h); return; }
          if (w === w.parent) return;
        }
      };
      addEventListener('message', onMessage);
      const timer = setTimeout(() => {
        const at = current;
        stopRace();
        if (!playerFrame.isConnected || frames[at] !== playerFrame) return;
        const best = betterServer(heights, at);
        if (best !== null) {
          switchTo(best);
          toast(`Switched to ${sources[best].name}, ${heights[best]}p`);
        }
        // Whichever is playing now and showed a video is kept for this title, so its next episodes start there.
        if (heights[current] > 0) rememberServer(type, id, sources[current]);
      }, 8000);
      stopRace = () => {
        clearTimeout(timer);
        removeEventListener('message', onMessage);
        frames.forEach(f => { if (f && f !== playerFrame) f.remove(); });
        stopRace = () => {};
      };
    };
    if (auto && remembered === null) race();
    serverMenu.onclick = ev => {
      const option = ev.target.closest('[data-server]');
      if (!option) return;
      closeMenu();
      if (option.dataset.server === 'auto') {
        setAutoServer(true);
        option.setAttribute('aria-pressed', 'true');
        race();
        return;
      }
      stopRace();
      // A manual demo plays only this time. Keep the real default and Auto preference.
      if (pool.includes(+option.dataset.server)) {
        setAutoServer(false);
        setServer(+option.dataset.server);
      }
      switchTo(+option.dataset.server);
      if (isAndroid) toast(`Loading ${sources[+option.dataset.server].name}`);
    };
    // The overflow menu is a shortcut to the same buttons, for anything the strip leaves out.
    // The hidden buttons still hold the state and the Trakt calls, so each item just presses one.
    const moreBtn = document.getElementById('player-more');
    moreBtn.onclick = () => {
      const hidden = id => document.getElementById(id);
      const on = id => hidden(id)?.classList.contains('on');
      menu(moreBtn, [
        { label: 'Home', icon: 'home', onClick: () => { location.hash = '#/'; } },
        { label: 'Details', icon: 'info', onClick: () => { location.hash = backHref; } },
        ...(hidden('mark') ? [{ label: on('mark') ? 'Watched' : 'Mark watched', icon: 'check', onClick: () => hidden('mark').click() }] : []),
        ...(hidden('wl') ? [{ label: on('wl') ? 'On watchlist' : 'Watchlist', icon: 'plus', onClick: () => hidden('wl').click() }] : []),
        ...(next ? [{ label: `Next: S${next[0]} · E${next[1]}`, icon: 'next', onClick: () => { location.replace(`#/play/tv/${id}/${next[0]}/${next[1]}`); } }] : []),
      ]);
    };
    const episodePicker = app.querySelector('.episode-picker');
    if (episodePicker) {
      const episodeBtn = document.getElementById('episode-btn');
      const episodeMenu = document.getElementById('episode-menu');
      const episodeSeason = document.getElementById('episode-season');
      const episodeList = document.getElementById('episode-list');
      const seasons = new Map();
      const loadEpisodes = async n => {
        episodeList.innerHTML = '<p class="menu-note">Loading…</p>';
        try {
          let season = seasons.get(n);
          if (!season) {
            season = await tmdb(`/tv/${id}/season/${n}`);
            seasons.set(n, season);
          }
          if (!episodeMenu.isConnected || +episodeSeason.value !== n) return;
          const eps = season.episodes ?? [];
          episodeList.innerHTML = eps.length ? eps.map(ep => {
            const active = n === s && ep.episode_number === e;
            const row = `<span class="episode-code">E${ep.episode_number}</span>
              <span class="episode-text"><b>${esc(ep.name || `Episode ${ep.episode_number}`)}</b><small>${esc(ep.air_date ?? 'TBA')}${ep.runtime ? ` · ${ep.runtime}m` : ''}</small></span>
              ${active ? icon('play') : ''}`;
            return active
              ? `<div class="episode-option current" aria-current="page">${row}</div>`
              : `<a class="episode-option" href="#/play/tv/${id}/${n}/${ep.episode_number}">${row}</a>`;
          }).join('') : '<p class="menu-note">No episodes in this season.</p>';
          // Scroll only the list itself, so showing it in the phone panel does not also scroll the page.
          episodeList.scrollTop = 0;
          const cur = episodeList.querySelector('.current');
          if (cur) episodeList.scrollTop = Math.max(0, cur.getBoundingClientRect().top - episodeList.getBoundingClientRect().top - (episodeList.clientHeight - cur.clientHeight) / 2);
        } catch (err) {
          if (episodeMenu.isConnected) episodeList.innerHTML = `<p class="menu-note">${esc(err)}</p>`;
        }
      };
      episodeBtn.onclick = () => {
        const open = episodeMenu.hidden;
        closeMenus(episodePicker);
        episodeMenu.hidden = !open;
        episodeBtn.setAttribute('aria-expanded', String(open));
        if (open) loadEpisodes(+episodeSeason.value);
      };
      episodeSeason.onchange = () => loadEpisodes(+episodeSeason.value);
      episodeMenu.querySelector('.player-menu-close').onclick = () => { episodeMenu.hidden = true; episodeBtn.setAttribute('aria-expanded', 'false'); };
      // On a phone the side sheet opens over the video, so load the list before it is asked for.
      if (phoneMq.matches) loadEpisodes(+episodeSeason.value);
      phoneMq.addEventListener?.('change', () => { if (phoneMq.matches) loadEpisodes(+episodeSeason.value); });
    }
    if (!user) return;

    // Trakt actions are manual: nothing is sent until the user presses a button.
    const $ = id => document.getElementById(id);
    const body = { [`${tt}s`]: [ids(id)] };
    let marked = tt === 'movie' && watchedMovie(id);
    let markedNow = false; // during this viewing; a rewatch is still offered the prompt
    const paint = () => {
      const set = (el, on, label, title) => { el.classList.toggle('on', on); el.querySelector('.label').textContent = label; el.title = title; };
      set($('mark'), marked, marked ? 'Watched' : 'Mark watched', marked ? 'Add another play to your Trakt history' : 'Add this to your Trakt history');
      const wl = inWatchlist(tt, id);
      set($('wl'), wl, wl ? 'On watchlist' : 'Watchlist', wl ? `Remove this ${tt} from your watchlist` : `Add this ${tt} to your watchlist`);
    };
    paint();
    busy($('mark'), async () => {
      await write('/sync/history', type === 'movie' ? body : episodeBody(id, s, e));
      if (type === 'tv') refreshProgress().catch(console.warn);
      marked = markedNow = true;
      paint();
      app.querySelector('.finish-prompt')?.remove();
      toast('Marked watched on Trakt');
    });
    // Near the end, offer to record the watch. Nothing is sent unless it is pressed, as watch tracking stays manual.
    nowPlaying.onNearlyDone = () => {
      if (markedNow || !playerPage.isConnected) return;
      const what = type === 'tv' ? `S${s} · E${e}` : esc(d.title ?? d.name);
      playerPage.insertAdjacentHTML('beforeend', `<div class="finish-prompt" role="dialog" aria-label="Finished watching?">
        <p><b>Finished ${what}?</b><small class="muted">Add it to your Trakt history.</small></p>
        <div class="finish-actions"><button type="button" class="btn primary" data-finish="add">${icon('check')}Add to history</button>
        <button type="button" class="btn ghost" data-finish="later">Not now</button></div></div>`);
      const box = playerPage.lastElementChild;
      box.onclick = ev => {
        const choice = ev.target.closest('[data-finish]')?.dataset.finish;
        if (choice === 'add') $('mark').click();
        if (choice) box.remove();
      };
    };
    busy($('wl'), async () => {
      const wl = inWatchlist(tt, id);
      await write(wl ? '/sync/watchlist/remove' : '/sync/watchlist', body);
      paint();
      toast(wl ? 'Removed from watchlist' : 'Added to watchlist');
    });
  },
});

// With no server to play, this is an ordinary page and keeps the rail and top bar.
const showsPlayer = page => page === 'play' && playbackSources(getSources(), restricted()).length > 0;
pages.play.bar = () => showsPlayer('play') ? {} : { title: 'Play', back: true };

// ---------- router
const searchBox = document.getElementById('q');
const touchScreen = matchMedia('(hover: none) and (pointer: coarse)');

// Each history entry remembers its own scroll position, so Back can return to it.
history.scrollRestoration = 'manual';
const savedScroll = new Map();
let navType = 'push';
let traversing = false; // this page was reached with Back or Forward
window.navigation?.addEventListener('navigate', ev => {
  navType = ev.navigationType;
  savedScroll.set(navigation.currentEntry.key, scrollY);
});

// The top bar. Each page sets `bar`, or a function of its route arguments returning one.
const topbar = document.getElementById('topbar');
const filterButton = document.getElementById('filter-btn');
let bar = {};
function updateFilterButton() {
  const count = filterCount(activeFilters());
  const label = filterKinds.rank ? 'Sort and filter' : 'Filters';
  filterButton.disabled = !bar.filters;
  filterButton.title = label;
  filterButton.querySelector('.badge').textContent = count || '';
  filterButton.setAttribute('aria-label', count ? `${label}, ${count} active` : label);
  updateSortButton();
}
// The sort menu sits beside the filter button on every page that lists titles, so the order is always one click away.
const sortMenuButton = document.getElementById('sort-btn');
function updateSortButton() {
  const shown = !!bar.filters && (filterKinds.rank || !!bar.sorts);
  sortMenuButton.hidden = !shown;
  sortMenuButton.popoverTargetElement = null; // route() removed the last menu, and its choices may be stale
  if (!shown) return;
  const label = sortLabel();
  sortMenuButton.querySelector('.sort-label').textContent = label;
  sortMenuButton.classList.toggle('on', !!(filterKinds.rank && currentRank().sort));
  sortMenuButton.setAttribute('aria-label', `Sort: ${label}`);
}
// The button's own popover behaviour opens the menu right after this click.
sortMenuButton.addEventListener('click', () => { if (!sortMenuButton.popoverTargetElement) menu(sortMenuButton, sortMenuItems()); });
function setBar(next = {}) {
  bar = next;
  filterScope = next.filters ?? false;
  filterKinds = { trakt: !!next.filters && next.trakt !== false, rank: !!next.filters && next.rank !== false };
  topbar.querySelector('.topbar-left').innerHTML = `${next.back ? `<button type="button" class="icon-btn ghost" data-back aria-label="Back">${icon('back')}</button>` : ''}
    <div class="topbar-title"><b>${esc(next.title ?? '')}</b>${next.meta ? `<small>${esc(next.meta)}</small>` : ''}</div>`;
  // Kept between pages so the indicator slides and keyboard focus stays on the switch.
  const center = topbar.querySelector('.topbar-center');
  const shown = next.mode === 'bar' || next.mode === 'search' ? next.mode : '';
  if (center.dataset.shown !== shown) {
    center.dataset.shown = shown;
    center.innerHTML = shown === 'bar' ? segmented('mode', MODE_OPTIONS, getMode(), setMode, 'Media type')
      : shown === 'search' ? segmented('search-mode', SEARCH_OPTIONS.filter(o => !build.store || o.value !== 'list'), getSearchMode(), setSearchMode, 'Search for') : '';
  } else if (shown) center.querySelector(`input[value="${shown === 'search' ? getSearchMode() : getMode()}"]`).checked = true;
  updateFilterButton();
  // A phone page with no mode switch, back button or list controls does not need the bar at all.
  document.body.classList.toggle('bar-bare', !shown && !next.back && !next.filters && !next.sorts);
}
busy(filterButton, openFilterDrawer);
const setBarTitle = title => { topbar.querySelector('.topbar-title b').textContent = title; };
// navigation.back() skips the entries a video iframe left behind, which history.back() would step through one by one.
topbar.addEventListener('click', ev => { if (ev.target.closest('[data-back]')) window.navigation?.canGoBack ? navigation.back() : history.back(); });
addEventListener('scroll', () => document.body.classList.toggle('scrolled', scrollY > 0), { passive: true });

// soft: refresh this page in place, for changes the user didn't navigate to. It renders into a hidden copy,
// which comes first in the document so the pages' getElementById calls find it, then swaps in one step.
async function route({ soft = false } = {}) {
  if (build.pending) return;
  const token = ++routeToken;
  nowPlaying = null;
  document.getElementById('soft-render')?.remove();
  document.querySelectorAll('.menu').forEach(m => m.remove()); // their actions belong to the page being left
  growGrid = null;
  app = main;
  const [page, ...args] = location.hash.slice(2).split('/');
  // Shows and Movies are now Discover in that mode.
  if (page === 'shows' || page === 'movies') {
    saveMode(page === 'shows' ? 'show' : 'movie');
    location.replace('#/discover');
    return;
  }
  const name = Object.hasOwn(pages, page || 'home') ? page || 'home' : 'home';
  const open = pages[name];
  const opening = navType;
  traversing = opening === 'traverse';
  navType = 'push'; // route() also runs without a navigation, as after signing out
  setBar(typeof open.bar === 'function' ? open.bar(...args) : open.bar);
  if (soft) {
    app = main.cloneNode(false);
    app.id = 'soft-render';
    app.hidden = true;
    main.before(app);
  } else {
    document.querySelectorAll('dialog.video-dialog[open]').forEach(d => d.close()); // or its sound carries on behind the new page
    const current = navFor(page, args[0]);
    document.querySelectorAll('[data-nav]').forEach(a => {
      const i = current.indexOf(a.dataset.nav);
      a.classList.toggle('active', i >= 0);
      if (i < 0) a.removeAttribute('aria-current');
      else a.setAttribute('aria-current', i === 0 ? 'page' : 'true');
    });
    document.body.classList.toggle('playing', showsPlayer(page));
    syncRailGroups();
    setSubnav();
    document.body.classList.toggle('searching', page === 'search');
    if (page !== 'search') searchBox.value = '';
    scrollTo(0, 0);
    main.innerHTML = skeleton(SKELETONS[name]);
    // On a touch screen the keyboard would cover the top searches and squeeze the page, so it waits for a tap.
    (page === 'search' && !touchScreen.matches ? searchBox : main).focus({ preventScroll: true });
    main.setAttribute('aria-busy', 'true');
  }
  restoreTarget = soft ? 0 : scrollTarget(opening, savedScroll.get(window.navigation?.currentEntry.key));
  try { await open(...args); }
  catch (e) { if (token === routeToken) app.innerHTML = `<div class="page"><p class="error">${esc(e?.message ?? e)}</p></div>`; }
  if (token !== routeToken) return;
  main.removeAttribute('aria-busy'); // a soft refresh can overtake a page that was still loading
  if (soft) {
    // The swap replaces whatever had keyboard focus, so it moves to the same control in the new copy.
    const focused = main.contains(document.activeElement) ? document.activeElement : null;
    const again = focused?.id ? `#${CSS.escape(focused.id)}` : focused?.name ? `[name="${CSS.escape(focused.name)}"]:checked` : focused?.hasAttribute('data-sort-open') ? '[data-sort-open]' : null;
    main.replaceChildren(...app.childNodes);
    app.remove();
    app = main;
    if (again) main.querySelector(again)?.focus({ preventScroll: true });
    return;
  }
  if (restoreTarget) scrollTo(0, restoreTarget);
}

// The keyboard's search key has nothing left to do but uncover the results.
searchBox.addEventListener('keydown', ev => { if (ev.key === 'Enter' && touchScreen.matches) searchBox.blur(); });

// Search as you type. The box only shows on the search page, so each query replaces the last in history,
// and the results swap in place so the page doesn't flash between keystrokes.
let searchTimer;
let typing = false;
searchBox.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    if (!location.hash.startsWith('#/search')) return; // the person left before the timer ran
    const q = searchBox.value.trim();
    const target = q ? `#/search/${encodeURIComponent(q)}` : '#/search';
    if (target === location.hash) return;
    typing = true;
    location.replace(target);
  }, 130);
});

// Ctrl+K toggles the palette and / opens it, except in the player. / is still a character inside a text field.
const TEXT_FIELD = 'input:not([type="radio"], [type="range"], [type="checkbox"]), textarea, select, [contenteditable]';
document.addEventListener('keydown', ev => {
  if (document.body.classList.contains('playing')) return;
  const toggle = ev.ctrlKey && ev.key.toLowerCase() === 'k';
  const slash = ev.key === '/' && !ev.ctrlKey && !ev.altKey && !ev.metaKey && !ev.target.closest?.(TEXT_FIELD);
  if (!toggle && !slash) return;
  ev.preventDefault();
  togglePalette();
});

// The rail starts narrow, and a saved 'wide' is the only thing that widens it.
const railToggle = document.getElementById('rail-toggle');
function setRail(wide) {
  document.body.classList.toggle('rail-wide', wide);
  railToggle.setAttribute('aria-expanded', String(wide));
  railToggle.setAttribute('aria-label', wide ? 'Collapse navigation' : 'Expand navigation');
}
try { setRail(localStorage.getItem('rail') === 'wide'); } catch {}
railToggle.onclick = () => {
  const wide = !document.body.classList.contains('rail-wide');
  setRail(wide);
  try { localStorage.setItem('rail', wide ? 'wide' : 'narrow'); } catch {}
};

// On a wide rail one group's sub-pages show at a time, starting with the group of the current page.
const railGroups = [...document.querySelectorAll('.rail-group')];
function openRailGroup(group) {
  for (const g of railGroups) {
    const on = g === group;
    g.classList.toggle('open', on);
    const toggle = g.querySelector('.rail-group-toggle');
    toggle.setAttribute('aria-expanded', String(on));
    toggle.setAttribute('aria-label', `${on ? 'Hide' : 'Show'} ${g.dataset.group} pages`);
  }
}
function syncRailGroups() {
  const current = railGroups.find(g => g.querySelector('.active'));
  if (current) openRailGroup(current);
}
for (const g of railGroups) g.querySelector('.rail-group-toggle').onclick = () => openRailGroup(g.classList.contains('open') ? null : g);
openRailGroup(null);

// A phone has no rail, so the Home or Discover group of the current page becomes a strip of tabs under the top bar.
const subnav = document.getElementById('subnav');
function setSubnav() {
  const group = railGroups.find(g => g.dataset.group !== 'Lists' && g.querySelector('.active'));
  const links = [...group?.querySelectorAll('a') ?? []].filter(a => !a.hidden && (user || !a.hasAttribute('data-auth')));
  subnav.classList.toggle('shown', links.length > 1);
  subnav.innerHTML = links.map(a => `<a href="${esc(a.getAttribute('href'))}"${a.getAttribute('aria-current') === 'page' ? ' aria-current="page"' : ''}>${esc(a.textContent.trim())}</a>`).join('');
}

// On a narrow rail the groups and the bottom menu open beside it, on hover or keyboard focus. The delay lets the pointer cross the gap.
const railFlyouts = [...railGroups, document.getElementById('rail-bottom')];
for (const el of railFlyouts) {
  let timer;
  const open = () => {
    clearTimeout(timer);
    railFlyouts.forEach(other => other.classList.toggle('flyout', other === el));
  };
  const close = () => { timer = setTimeout(() => el.classList.remove('flyout'), 150); };
  el.addEventListener('mouseenter', open);
  el.addEventListener('focusin', open);
  el.addEventListener('mouseleave', close);
  el.addEventListener('focusout', close);
}

window.addEventListener('hashchange', () => {
  const soft = typing;
  typing = false;
  if (soft) scrollTo(0, 0);
  route({ soft });
});
// Only text fields and selected text get a menu; the rest of the app shouldn't offer "Reload" or "Save as".
document.addEventListener('contextmenu', ev => { if (!ev.target.closest('input, textarea') && !String(getSelection())) ev.preventDefault(); });
// Android's back gesture closes the top dialog or menu first, then steps through the app's history, then leaves.
// The listener replaces the webview's own behaviour, which would leave a page that has a drawer open.
try {
  window.__TAURI__?.app?.onBackButtonPress?.(({ canGoBack }) => {
    const popover = document.querySelector(':popover-open');
    if (popover) return popover.hidePopover();
    if (document.querySelector('.server-menu:not([hidden]), .episode-menu:not([hidden])')) return closeMenus();
    if (document.fullscreenElement) return document.exitFullscreen().catch(toast);
    const top = [...document.querySelectorAll('dialog[open]')].at(-1);
    if (top) return top.close();
    if (!canGoBack) return window.__TAURI__.app.exit();
    return window.navigation?.canGoBack ? navigation.back() : history.back();
  })?.catch(() => {});
} catch {}
setInterval(() => syncInBackground().catch(console.warn), 15 * 60e3);
// The MDBList status comes from memory and the credential store, so it costs no request.
Promise.all([refreshUser().catch(toast), refreshMdb(), refreshBuild()]).then(() => { route(); syncInBackground().catch(console.warn); }, e => {
  app.innerHTML = `<div class="page"><section class="no-server"><div class="no-server-text"><h1>Filmie couldn't start</h1>
    <p>It couldn't learn which build this is, so it stopped rather than guess its settings.</p><p class="muted">${esc(e?.message ?? e)}</p>
    <div class="no-server-actions"><button type="button" class="btn primary" id="start-again">Try again</button></div></div></section></div>`;
  document.getElementById('start-again').onclick = () => location.reload();
});
