// The signed-in user's pages and Settings.
// Pages of titles take their Trakt sort from the Sort and filter drawer (`bar.sorts`). Pages of lists use this one.
const sortButton = sorts => `<button type="button" class="btn" data-sort-open>Sort: ${esc(chosenSort(sorts).label)}</button>`;
function bindSort(root, sorts) {
  root.querySelector('[data-sort-open]').onclick = () => {
    const now = chosenSort(sorts).value;
    const d = drawer({ title: 'Sort', width: 400, body: `<div class="list-picker">${sorts.map(s => `<button type="button" class="btn${s.value === now ? ' on' : ''}" data-sort="${esc(s.value)}">${esc(s.label)}</button>`).join('')}</div>` });
    d.querySelector('.list-picker').onclick = ev => {
      const button = ev.target.closest('[data-sort]');
      if (!button) return;
      sortChoice.set(location.hash, button.dataset.sort);
      d.close();
      route({ soft: true });
    };
  };
}
const SHOW_SORTS = [{ value: '', label: 'Default' }, { value: 'smart', label: 'Smart', how: 'desc' }, { value: 'released', label: 'Release date', how: 'desc' }, { value: 'remaining', label: 'Remaining', how: 'asc' }];
const sortQuery = sort => sort.value ? `&sort_by=${sort.value}&sort_how=${sort.how}` : '';
// The default is the person's own order on Trakt.
const LIST_SORTS = [
  { value: '', by: 'rank', how: 'asc', label: 'Default' }, { value: 'added', how: 'desc', label: 'Added date' }, { value: 'runtime', how: 'desc', label: 'Runtime' },
  { value: 'percentage', how: 'desc', label: 'Rating' }, { value: 'my_rating', how: 'desc', label: 'My rating' }, { value: 'released', how: 'desc', label: 'Release date' }, { value: 'title', how: 'asc', label: 'Title' },
];
const WATCHLIST_SORTS = [...LIST_SORTS, { value: 'rank', how: 'asc', label: 'Rank' }];
const sortPath = sort => `${sort.by ?? sort.value}/${sort.how}`;
// A summary card whose score shows what the list is sorted by.
function sortedCard(x, sort, opts) {
  const it = norm(x);
  return it ? summaryCard(it, { sortValue: sortValue(x, sort.value, myRating(traktType(it.type), it.id)), ...opts?.(it) }) : '';
}
// Trakt names single types differently on list items and on the sync routes.
const itemTypes = () => forMode('movie,show', 'show', 'movie');
const syncTypes = () => forMode('movie,show', 'shows', 'movies');

// A chosen sort keeps Trakt's order for shows, so paused movies go first rather than being mixed in by date.
const mergeProgress = (shows, movies, sorted) => sorted ? [...movies, ...shows] : mergeContinue(shows, movies);
function progressGridCard(x) {
  const it = norm(x, x.show ? 'show' : 'movie');
  if (!it) return '';
  if (!x.show) return summaryCard(it, { play: `#/play/movie/${it.id}`, line: `${Math.round(x.progress)}% watched`, action: watchAction(it) });
  const ep = x.progress.next_episode;
  if (!ep) return '';
  return summaryCard(it, { play: `#/play/tv/${it.id}/${ep.season}/${ep.number}`, line: episodeLine(ep), label: `${x.progress.aired - x.progress.completed} left`, action: watchAction(it, ep.season, ep.number) });
}
Object.assign(pages, {
  async progress() {
    if (!user) { app.innerHTML = signInPrompt('progress'); return; }
    const sort = chosenSort(SHOW_SORTS);
    app.innerHTML = '<div class="page"><h1 class="sr-only">Continue Watching</h1></div>';
    const into = app.firstElementChild;
    const query = sortQuery(sort);
    await renderGrid(into, {
      cls: 'summary-grid', empty: 'Nothing in progress. Start something and it will show here.',
      pageSize: getMode() === 'movie' ? Infinity : 100,
      // Paused movies all come with the first page.
      load: async page => {
        const shows = getMode() === 'movie' ? [] : await traktGet(`/sync/progress/up_next_nitro?page=${page}&limit=100${query}`);
        const movies = page > 1 || getMode() === 'show' ? [] : await traktGet('/sync/playback/movies?limit=100');
        return mergeProgress(shows ?? [], movies ?? [], !!sort.value);
      },
      card: progressGridCard,
    });
  },

  // Week by default, or one day. Trakt's calendar takes a start date and a number of days.
  async calendar() {
    if (!user) { app.innerHTML = signInPrompt('calendar'); return; }
    const kind = getMode() === 'movie' ? 'all' : calendarPageKind;
    const path = kind === 'all' ? forMode('media', 'shows', 'movies') : `shows/${kind}`;
    const anchor = calendarDate ?? isoDate();
    const week = calendarView === 'week';
    const start = week ? weekStart(anchor) : anchor;
    const label = week ? `${shortDate(start)} – ${shortDate(addDays(start, 6))}` : fullDate(anchor);
    app.innerHTML = `<div class="page"><h1 class="sr-only">Calendar</h1>
      <div class="page-tools calendar-tools">
        <button type="button" class="icon-btn ghost" id="calendar-prev" aria-label="Previous ${calendarView}">${icon('back')}</button>
        <button type="button" class="btn" id="calendar-today">Today</button>
        <button type="button" class="icon-btn ghost" id="calendar-next" aria-label="Next ${calendarView}">${icon('forward')}</button>
        <b class="calendar-label" aria-live="polite">${esc(label)}</b>
        <span class="calendar-switches">${getMode() === 'movie' ? '' : segmented('calendar-page-kind', RELEASE_KINDS, kind, v => { calendarPageKind = v; route({ soft: true }); }, 'Episode type')}
          ${segmented('calendar-view', [{ value: 'week', label: 'Week' }, { value: 'day', label: 'Day' }], calendarView, v => { calendarView = v; route({ soft: true }); }, 'Calendar view')}</span>
      </div></div>`;
    const into = app.firstElementChild;
    const go = (id, date) => {
      into.querySelector(`#${id}`).onclick = () => {
        calendarDate = date;
        route({ soft: true });
      };
    };
    go('calendar-prev', addDays(start, week ? -7 : -1));
    go('calendar-today', null);
    go('calendar-next', addDays(start, week ? 7 : 1));
    const fetchDays = async (from, days) => (await traktGet(withFilters(`/calendars/my/${path}/${from}/${days}`)) ?? []).sort(byAirDate);
    if (!week) {
      return renderGrid(into, {
        cls: 'landscape-grid', filtered: true, empty: 'Nothing on this day.', pageSize: Infinity,
        load: async () => fetchDays(anchor, 1), card: calendarCard,
      });
    }
    // More weeks load on scroll. Quiet weeks are skipped, but only so far, because each one costs a request.
    let next = 0;
    await renderGrid(into, {
      cls: 'landscape-grid', filtered: true, empty: 'Nothing coming up in the next two months.', pageSize: 1,
      load: async () => {
        for (let tries = 0; tries < 8; tries++) {
          const items = await fetchDays(addDays(start, 7 * next++), 7);
          if (items.length) return items;
        }
        return [];
      },
      // Each card carries its date. A heading per day left one card on a wide, otherwise empty line.
      card: calendarCard,
    });
  },

  async history() {
    if (!user) { app.innerHTML = signInPrompt('history'); return; }
    app.innerHTML = '<div class="page"><h1 class="sr-only">History</h1></div>';
    await renderGrid(app.firstElementChild, {
      cls: 'landscape-grid', empty: 'What you mark watched will show here.',
      load: page => traktGet(`/sync/history${forMode('', '/episodes', '/movies')}?page=${page}&limit=100&extended=full`),
      card: x => historyCard(x, { removable: true }),
    });
  },

  async library() {
    if (!user) { app.innerHTML = signInPrompt('library'); return; }
    app.innerHTML = '<div class="page"><h1 class="sr-only">Library</h1></div>';
    const type = forMode('media', 'shows', 'movies');
    const seen = new Set(); // Media lists each collected episode, and a show only needs one card.
    await renderGrid(app.firstElementChild, {
      cls: 'summary-grid', empty: 'Nothing in your library yet. Titles can be added from their page, under More.',
      // Trakt doesn't page the show collection.
      pageSize: type === 'shows' ? Infinity : 100,
      load: page => traktGet(`/sync/collection/${type}?page=${page}&limit=100&extended=full`),
      card: x => {
        const it = norm(x);
        if (!it || seen.has(it.type + it.id)) return '';
        seen.add(it.type + it.id);
        return summaryCard(it, { label: x.collected_at ? fullDate(x.collected_at) : '', action: removeAction(it, '/sync/collection/remove', 'Remove from library') });
      },
    });
  },

  async profile(sub) {
    if (!user) return signedOutProfile();
    if (Object.hasOwn(PROFILE_VIEWS, sub ?? '')) return PROFILE_VIEWS[sub].open();
    const token = routeToken;
    const stats = await invoke('stats', { kind: forMode(null, 'episode', 'movie') });
    if (token !== routeToken) return;
    runHistorySync();
    app.innerHTML = `<div class="page">${profileHeader(stats)}
      <p class="muted history-progress" id="history-progress" role="status">${esc(historyProgressText(stats))}</p>
      ${statsCharts(stats)}
      <h2>Your Trakt activity</h2>
      <div class="tiles">${Object.entries(PROFILE_VIEWS).map(([key, v]) => `<a class="list-tile" href="#/profile/${key}"><b>${esc(v.title)}</b><p>${esc(v.about)}</p></a>`).join('')}</div></div>`;
  },

  async lists(kind) {
    if (!user) { app.innerHTML = signInPrompt('lists'); return; }
    if (Object.hasOwn(LIST_KINDS, kind ?? '')) return listsOfKind(kind);
    const token = routeToken;
    const shared = await traktGet('/users/me/lists/collaborations').catch(() => null);
    if (token !== routeToken) return;
    const options = Object.entries(LIST_KINDS).filter(([key]) => key !== 'shared' || shared).map(([value, k]) => ({ value, label: k.switch }));
    if (!options.some(o => o.value === listsKind)) listsKind = 'personal';
    app.innerHTML = '<div class="page"><h1 class="sr-only">Lists</h1></div>';
    await renderRows([
      {
        id: 'lists-watchlist', title: 'Watchlist', more: '#/watchlist', empty: 'Your watchlist is empty.',
        load: () => traktGet(`/sync/watchlist/${syncTypes()}/rank/asc?limit=${rowLimit(ROW_ITEMS)}&extended=full`).then(posters).catch(listLoadError),
      },
      {
        id: 'lists-mine', title: 'My Lists', more: `#/lists/${listsKind}`, kind: 'list', empty: LIST_KINDS[listsKind].empty,
        actions: `${segmented('lists-kind', options, listsKind, v => { listsKind = v; route({ soft: true }); }, 'List type')}<button type="button" class="btn" data-create-list>${icon('plus')}New list</button>`,
        load: () => loadLists(listsKind).then(lists => lists.map(l => listTile(l, listHref(l, listsKind))).join('')).catch(listLoadError),
      },
    ], app.firstElementChild);
  },

  async watchlist() {
    if (!user) { app.innerHTML = signInPrompt('watchlist'); return; }
    const sort = chosenSort(WATCHLIST_SORTS);
    app.innerHTML = '<div class="page"><h1 class="sr-only">Watchlist</h1></div>';
    const into = app.firstElementChild;
    await renderGrid(into, {
      cls: 'summary-grid', empty: 'Your watchlist is empty.',
      load: page => traktGet(`/sync/watchlist/${syncTypes()}/${sortPath(sort)}?page=${page}&limit=100&extended=full`),
      card: x => sortedCard(x, sort),
    });
  },

  // scope is "public" for lists reached from a title or person, which may belong to anyone,
  // and "user" for a list someone else shares with this account.
  async list(id, scope, owner) {
    if (!user && scope !== 'public') { app.innerHTML = signInPrompt('lists'); return; }
    const token = routeToken;
    const own = !scope;
    const base = scope === 'public' ? `/lists/${+id}` : scope === 'user' ? `/users/${encodeURIComponent(owner)}/lists/${+id}` : `/users/me/lists/${+id}`;
    const meta = await traktGet(base);
    if (token !== routeToken) return;
    setBarTitle(meta.name);
    const sort = chosenSort(LIST_SORTS);
    app.innerHTML = `<div class="page"><h1 class="sr-only">${esc(meta.name)}</h1>
      <p class="muted list-meta">${num(meta.item_count)} items${meta.description ? ` · ${esc(meta.description)}` : ''}</p>
      ${own ? '<div class="page-tools"><button type="button" class="btn" id="list-edit">Edit</button><button type="button" class="btn danger" id="list-delete">Delete</button></div>' : ''}</div>`;
    const into = app.firstElementChild;
    if (own) {
      into.querySelector('#list-edit').onclick = () => openListForm(meta);
      into.querySelector('#list-delete').onclick = () => confirmDeleteList(meta);
    }
    await renderGrid(into, {
      cls: 'summary-grid', filtered: true, empty: 'This list is empty.',
      load: page => traktGet(withFilters(`${base}/items/${itemTypes()}/${sortPath(sort)}?page=${page}&limit=100&extended=full`)),
      card: x => sortedCard(x, sort, it => own ? { action: removeAction(it, `/users/me/lists/${+id}/items/remove`, 'Remove from list') } : {}),
    });
  },

  async hidden() {
    if (!user) { app.innerHTML = signInPrompt('hidden items'); return; }
    const section = HIDDEN_SECTIONS.find(s => s.value === hiddenSection) ?? HIDDEN_SECTIONS[0];
    app.innerHTML = `<div class="page"><h1 class="sr-only">Hidden items</h1>
      <div class="page-tools">${segmented('hidden-section', HIDDEN_SECTIONS, section.value, v => { hiddenSection = v; route({ soft: true }); }, 'Hidden from')}</div></div>`;
    await renderGrid(app.firstElementChild, {
      cls: 'summary-grid', empty: `Nothing is hidden from ${section.label}.`,
      load: page => traktGet(`/users/hidden/${section.value}?page=${page}&limit=100&extended=full`),
      // shortcut: a hidden season has no card, since Filmie has no season cards. Upgrade if people hide single seasons.
      card: x => {
        const it = x.season ? null : norm(x);
        return it && forMode(true, it.type === 'tv', it.type === 'movie') ? summaryCard(it, { label: x.hidden_at ? fullDate(x.hidden_at) : '', action: removeAction(it, `/users/hidden/${section.value}/remove`, 'Unhide', 'Unhidden') }) : '';
      },
    });
  },

  async settings(sub) {
    const limits = user?.limits;
    const field = (title, help, control) => `<div class="field"><div><b>${title}</b><p class="muted">${help}</p></div>${control}</div>`;
    app.innerHTML = `<div class="page settings"><h1 class="sr-only">Settings</h1>
      <section class="card" id="trakt-box">
        <div class="card-head"><h2>Trakt account</h2><p class="muted">Your watchlist, lists, recommendations and watch history.</p></div>
        ${user ? `<div class="account-row">${avatar('big')}
            <div class="who"><b>${esc(user.user.name || user.user.username)}</b><span class="muted">@${esc(user.user.username)}${user.user.vip ? ' · VIP' : ''}</span>
              ${limits ? `<small class="muted">Limits: ${num(limits.watchlist?.item_count)} watchlist items · ${num(limits.list?.count)} lists of ${num(limits.list?.item_count)} items</small>` : ''}</div>
            <div class="row-actions"><a class="btn" href="#/hidden">Hidden items</a><button id="sync" class="btn">${icon('sync')}Sync now</button><button id="signout" class="btn">${icon('logout')}Sign out</button></div></div>`
          : `<div class="account-row"><p class="muted">Not connected.</p><div class="row-actions"><button id="connect" class="btn primary">Sign in with Trakt</button></div></div>`}
      </section>
      ${isAndroid ? `<section class="card">
        <div class="card-head"><h2>Connection</h2><p class="muted">Check that this build can reach TMDB and Trakt.</p></div>
        <div class="row-actions"><button id="api-test" class="btn">Test connections</button></div>
        <p class="muted" id="api-test-out"></p>
      </section>` : ''}
      <section class="card" id="servers"></section>
      <section class="card" id="ratings"></section>
      <section class="card">
        <div class="card-head"><h2>Playback</h2><p class="muted">Nothing is marked watched on Trakt until you press Mark watched.</p></div>
        ${field('Preferred quality', 'The player starts at this quality when the server supports it. Default: 1080p.',
          `<select id="quality" aria-label="Preferred quality">${QUALITIES.map(q => `<option value="${q}" ${q === getQuality() ? 'selected' : ''}>${q === 'auto' ? 'Auto' : q}</option>`).join('')}</select>`)}
        ${field('Ad blocking', isAndroid ? '<span id="adblock-info">Checking…</span>'
          : 'uBlock Origin Lite blocks ads and pop-ups inside embedded players. New windows are always denied.', `${isAndroid ? '<button id="adblock-update" class="btn">Update now</button>' : ''}
            <select id="adblock" aria-label="Ad blocking"><option value="on">On</option><option value="off" ${getAdblock() ? '' : 'selected'}>Off</option></select>`)}
        ${isAndroid ? '' : field('Fullscreen', 'Fill the whole screen. Shortcut: <kbd>F11</kbd>, and <kbd>Esc</kbd> to leave.', `<button class="btn fs-btn">${icon('expand')}Toggle fullscreen</button>`)}
      </section>
      <section class="card">
        <div class="card-head"><h2>Saved on this ${isAndroid ? 'device' : 'PC'}</h2><p class="muted">Pages load faster and work offline from a local database.</p></div>
        ${field('Cache', '<span id="cache-info">Checking…</span>', '<button id="clear-cache" class="btn">Clear cache</button>')}
        ${field('Recently played', 'Your local list and progress, separate from Trakt and never sent anywhere.', '<button id="clear-recent" class="btn">Clear list</button>')}
        ${user ? field('Trakt history and ratings', '<span id="history-info">Checking…</span> A copy kept here so your stats work offline. Signing out deletes it.', '') : ''}
      </section>
      <section class="card about">
        <div class="card-head"><h2>About</h2></div>
        <p>Filmie uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.
        <a href="https://www.themoviedb.org/" target="_blank">themoviedb.org</a></p>
        <p>Filmie uses Trakt but is not endorsed or certified by Trakt.</p>
        <p>Vibes and audience ratings from Nanocrowd. Other ratings, with your own key, from <a href="https://mdblist.com/" target="_blank">MDBList</a>. The Filmie score is Filmie's own average of them.</p>
        ${isAndroid ? '<p>Ad block lists by <a href="https://github.com/hagezi/dns-blocklists" target="_blank">HaGeZi</a> and <a href="https://github.com/AdguardTeam/AdGuardSDNSFilter" target="_blank">AdGuard</a> (GPLv3). Your own servers are never blocked.</p>' : '<p>Ad blocking by uBlock Origin Lite (GPLv3), <a href="https://github.com/uBlockOrigin/uBOL-home" target="_blank">source</a>.</p>'}
        <p class="muted">Privacy: your Trakt tokens and MDBList key are kept in ${isAndroid ? 'private app storage until removed or uninstalled' : 'Windows Credential Manager'}, and your library copy and avatar in this app's data folder. Signing out deletes the Trakt ones, and Remove key deletes the MDBList key. Only TMDB ids are sent to MDBList. Your Recently played list, cached pages, and a copy of your Trakt history and ratings are kept in a local database. You can clear the first two above, and signing out deletes the copy of your history and ratings.</p></section></div>`;
    const $ = id => document.getElementById(id);
    if (pendingTrakt) showTraktCode($('trakt-box'), pendingTrakt);
    else busy($('connect'), () => connectTrakt($('trakt-box')));
    const signOut = async () => { await invoke('sign_out'); await refreshUser(); route(); };
    busy($('signout'), () => {
      if (!isAndroid) return signOut();
      modal({ title: 'Sign out of Trakt?', body: '<p>Filmie will remove the local copy of your Trakt library, history and ratings.</p>',
        actions: [{ label: 'Cancel' }, { label: 'Sign out', primary: true, onClick: () => signOut().catch(toast) }] });
    });
    busy($('sync'), async () => { lib = await invoke('sync'); await refreshProgress(); toast('Synced'); });
    const showCache = () => invoke('cache_info').then(c => {
      const info = $('cache-info');
      if (info) info.textContent = `${num(c.count)} saved responses, ${(c.bytes / 1048576).toFixed(1)} MB.`; // gone if the page was left
    }, console.warn);
    showCache();
    if (user) invoke('stats', { kind: null }).then(s => {
      const info = $('history-info');
      if (info) info.textContent = `${num(s.synced)} plays saved.`;
    }, console.warn);
    busy($('clear-cache'), async () => { await invoke('cache_clear'); await showCache(); toast('Cache cleared'); });
    busy($('clear-recent'), async () => { await invoke('history_clear'); toast('Recently played cleared'); });
    if (isAndroid) {
      const showAdblock = async () => {
        const i = await invoke('adblock_info');
        const info = $('adblock-info');
        if (info) info.textContent = !getAdblock() ? 'Off. Ads from known addresses can load.'
          : i.count ? `Blocks ${num(i.count)} known ad and pop-up addresses inside players. List updated ${shortDate(new Date(i.updated * 1000).toISOString())}, and weekly by itself.`
            : 'The block list has not downloaded yet. Press Update now.';
      };
      showAdblock().catch(console.warn);
      busy($('adblock-update'), async () => { await updateAdblock(); await showAdblock(); toast('Ad block list updated'); });
      $('adblock').onchange = ev => { setAdblock(ev.target.value === 'on'); showAdblock().catch(console.warn); toast(`Ad blocking ${ev.target.value}`); };
    } else {
      $('adblock').onchange = ev => setAdblock(ev.target.value === 'on').then(() => toast(`Ad blocking turns ${ev.target.value} the next time you open Filmie`), toast);
    }
    $('quality').onchange = ev => { setQuality(ev.target.value); toast('Preferred quality saved'); };
    busy($('api-test'), async () => {
      const out = $('api-test-out');
      const lines = [];
      try { const d = await tmdb('/movie/550'); lines.push(`TMDB ok: ${d.title ?? d.id}`); } catch (e) { lines.push(`TMDB failed: ${e}`); }
      try { await traktGet('/movies/trending?limit=1'); lines.push('Trakt ok'); } catch (e) { lines.push(`Trakt failed: ${e}`); }
      out.textContent = lines.join(' · ');
    });
    renderServers($('servers'));
    renderRatingSettings($('ratings'));
    if (isAndroid) {
      const connection = $('api-test').closest('section');
      const account = $('trakt-box');
      const settings = account.parentElement;
      settings.append(connection);
      if (user) account.querySelector('.account-row').after(Object.assign(document.createElement('nav'), {
        className: 'account-links',
        innerHTML: [['profile', 'user', 'Profile'], ['history', 'history', 'History'], ['library', 'library', 'Library'], ['calendar', 'list', 'Calendar']]
          .map(([path, glyph, label]) => `<a href="#/${path}">${icon(glyph)}${label}${icon('forward')}</a>`).join(''),
      }));
      const panels = [...settings.querySelectorAll(':scope > section')];
      const glyphs = ['user', 'video', 'star', 'play', 'library', 'info', 'sync'];
      const nav = document.createElement('nav');
      nav.className = 'settings-nav';
      nav.setAttribute('aria-label', 'Settings');
      nav.innerHTML = panels.map((panel, i) => `<button data-panel="${i}">${icon(glyphs[i])}${esc(panel.querySelector('h2').textContent)}${icon('forward')}</button>`).join('');
      settings.prepend(nav);
      const select = index => {
        panels.forEach((panel, i) => {
          panel.hidden = i !== index;
          nav.children[i].setAttribute('aria-pressed', String(i === index));
        });
        panels[index].scrollTop = 0;
      };
      nav.onclick = ev => {
        const button = ev.target.closest('[data-panel]');
        if (button) select(+button.dataset.panel);
      };
      select(sub === 'servers' || sub === 'ratings' ? panels.indexOf($(sub)) : 0);
    } else if (sub === 'servers' || sub === 'ratings') $(sub).scrollIntoView({ block: 'start' });
  },
});

// Trakt's filters only appear where its endpoint takes them, which leaves out the sync routes behind most of these
// pages (`trakt: false`). The rating sort and filters work on any page of titles not in date order.
pages.progress.bar = { title: 'Continue Watching', mode: 'bar', filters: 'local', trakt: false, sorts: SHOW_SORTS };
pages.calendar.bar = { title: 'Calendar', mode: 'bar', filters: 'local' };
pages.history.bar = { title: 'History', mode: 'bar', filters: 'local', trakt: false };
pages.library.bar = { title: 'Library', mode: 'bar', filters: 'local', trakt: false };
pages.profile.bar = sub => {
  const view = Object.hasOwn(PROFILE_VIEWS, sub ?? '') ? PROFILE_VIEWS[sub] : null;
  return view ? { title: view.title, back: true, mode: view.mode, ...view.bar } : { title: 'Profile', mode: user ? 'bar' : false };
};
pages.lists.bar = kind => ({ title: Object.hasOwn(LIST_KINDS, kind ?? '') ? LIST_KINDS[kind].title : 'Lists', mode: 'bar', filters: 'local', trakt: false });
pages.watchlist.bar = () => {
  const count = forMode(['movies', 'shows'], ['shows'], ['movies']).reduce((n, t) => n + (lib?.[`watchlist_${t}`]?.length ?? 0), 0);
  return { title: 'Watchlist', meta: user ? `${num(count)} items` : '', mode: 'bar', filters: 'local', trakt: false, sorts: WATCHLIST_SORTS };
};
pages.list.bar = { title: 'List', back: true, mode: 'bar', filters: 'local', sorts: LIST_SORTS };
pages.hidden.bar = { title: 'Hidden items', back: true, mode: 'bar', filters: 'local', trakt: false };
// #/settings/servers is where the player sends someone with no servers, so Back returns them to what they wanted to play.
pages.settings.bar = sub => ({ title: 'Settings', back: sub === 'servers' || sub === 'ratings' });

// ---------- calendar and hidden-item state, kept until the app closes
let calendarView = 'week';
let calendarPageKind = 'all';
let calendarDate = null; // null is today
const HIDDEN_SECTIONS = [{ value: 'progress_watched', label: 'Progress' }, { value: 'calendar', label: 'Calendar' }, { value: 'recommendations', label: 'Recommendations' }];
let hiddenSection = HIDDEN_SECTIONS[0].value;

// ---------- lists
const LIST_KINDS = {
  personal: { title: 'My Lists', switch: 'Personal', empty: 'You have no lists yet.' },
  liked: { title: 'Liked', switch: 'Liked', empty: "You haven't liked any lists yet." },
  shared: { title: 'Shared', switch: 'Shared', empty: 'Nobody has shared a list with you yet.' },
};
let listsKind = 'personal';
const PERSONAL_SORTS = [{ value: '', label: 'Rank' }, { value: 'name', label: 'Name' }, { value: 'updated', label: 'Updated' }, { value: 'created', label: 'Created' }];
// A failed row normally disappears. Keep Lists usable when both requests fail offline.
function listLoadError(error) {
  if (!isAndroid) throw error;
  return '<div class="row-empty"><p class="muted">Could not load this list.</p><button class="btn" data-retry-lists>Try again</button></div>';
}
async function loadLists(kind) {
  if (kind === 'liked') return ((await traktGet('/users/likes/lists?limit=100')) ?? []).map(x => x.list).filter(Boolean);
  return (await traktGet(kind === 'shared' ? '/users/me/lists/collaborations' : '/users/me/lists')) ?? [];
}
// Whose address a list lives at depends on how it reached this account.
const listRoute = (l, kind) => {
  const owner = l.user?.ids?.slug;
  return kind === 'personal' ? { href: `#/list/${+l.ids.trakt}`, base: `/users/me/lists/${+l.ids.trakt}` }
    : kind === 'shared' && owner ? { href: `#/list/${+l.ids.trakt}/user/${encodeURIComponent(owner)}`, base: `/users/${encodeURIComponent(owner)}/lists/${+l.ids.trakt}` }
    : { href: `#/list/${+l.ids.trakt}/public`, base: `/lists/${+l.ids.trakt}` };
};
const listHref = (l, kind) => listRoute(l, kind).href;

// Every list of one kind, stacked as its own row.
async function listsOfKind(kind) {
  const token = routeToken;
  const lists = await loadLists(kind).catch(e => {
    if (kind === 'shared') return []; // the contract's route for shared lists is unproven, so a failure just reads as none
    throw e;
  });
  if (token !== routeToken) return;
  const personal = kind === 'personal';
  const sorted = personal ? sortLists(lists, chosenSort(PERSONAL_SORTS).value) : lists;
  app.innerHTML = `<div class="page"><h1 class="sr-only">${esc(LIST_KINDS[kind].title)}</h1>
    ${personal ? `<div class="page-tools">${sortButton(PERSONAL_SORTS)}<button type="button" class="btn" data-create-list>${icon('plus')}New list</button></div>` : ''}
    ${sorted.length ? '' : `<div class="row-empty"><p class="muted">${esc(LIST_KINDS[kind].empty)}</p></div>`}</div>`;
  const into = app.firstElementChild;
  if (personal) bindSort(into, PERSONAL_SORTS);
  await renderRows(sorted.map(l => {
    const { href, base } = listRoute(l, kind);
    return {
      id: `list-${l.ids.trakt}`, title: l.name, meta: `${num(l.item_count)} items`, more: href, empty: 'Nothing here yet.',
      load: () => traktGet(`${base}/items/${itemTypes()}/rank/asc?limit=${rowLimit(ROW_ITEMS)}&extended=full`).then(posters).catch(listLoadError),
    };
  }), into);
}

function openListForm(list) {
  const d = drawer({
    title: list ? 'Edit list' : 'New list', width: 400,
    body: `<form id="list-form" novalidate>
      <label class="form-field"><b>Name</b><input id="list-name" value="${esc(list?.name)}" required autocomplete="off"></label>
      <label class="form-field"><b>Description (optional)</b><textarea id="list-description" rows="3">${esc(list?.description)}</textarea></label>
      <label class="form-field"><b>Privacy</b><select id="list-privacy">${[['private', 'Private'], ['link', 'Anyone with the link'], ['friends', 'Friends'], ['public', 'Public']].map(([v, label]) => `<option value="${v}"${(list?.privacy ?? 'private') === v ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
      <p class="error" id="list-error" hidden></p>
      <div class="card-actions"><button type="submit" class="btn primary">${list ? 'Save list' : 'Create list'}</button></div></form>`,
  });
  const form = d.querySelector('#list-form');
  const error = form.querySelector('#list-error');
  const fail = message => { error.textContent = message; error.hidden = false; };
  form.querySelector('#list-name').focus();
  form.onsubmit = async ev => {
    ev.preventDefault();
    const name = form.querySelector('#list-name').value.trim();
    if (!name) return fail('A list needs a name.');
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    const body = { name, description: form.querySelector('#list-description').value.trim(), privacy: form.querySelector('#list-privacy').value };
    try {
      await (list ? trakt('PUT', `/users/me/lists/${+list.ids.trakt}`, body) : trakt('POST', '/users/me/lists', body));
      d.close();
      toast(list ? 'List saved' : 'List created');
      route({ soft: true });
    } catch (e) {
      button.disabled = false;
      fail(listLimitMessage(e, 'count', `Your Trakt account can have ${num(user?.limits?.list?.count)} lists. Delete one to make room.`));
    }
  };
}
document.addEventListener('click', ev => {
  if (ev.target.closest('[data-create-list]')) openListForm();
  if (ev.target.closest('[data-retry-lists]')) route();
});

function confirmDeleteList(list) {
  modal({
    title: 'Delete this list?',
    body: `<p class="muted">${esc(list.name)} and its ${num(list.item_count)} items will be deleted from Trakt. This can't be undone.</p>`,
    actions: [{ label: 'Cancel' }, { label: 'Delete list', primary: true, onClick: async () => {
      try {
        await trakt('DELETE', `/users/me/lists/${+list.ids.trakt}`, null);
        toast('List deleted');
        location.hash = '#/lists';
      } catch (e) { toast(e); }
    } }],
  });
}

// ---------- Profile: stats worked out on this PC, since Trakt's own are VIP only
const barStyle = (n, most) => `--h:${most ? Math.round(100 * n / most) : 0}%`;
// Plays per month as a line over a shaded area, one hover cell per month under it
function activityChart(months, top, label) {
  const w = 600, h = 140, step = w / months.length;
  const points = months.map((m, i) => `${((i + 0.5) * step).toFixed(1)},${(h - (h - 4) * m.plays / top).toFixed(1)}`).join(' ');
  const [first, last] = [(step / 2).toFixed(1), (w - step / 2).toFixed(1)];
  return `<div class="stat-line" role="img" aria-label="${esc(label)}">
    <svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polygon class="stat-area" points="${first},${h} ${points} ${last},${h}"/><polyline class="stat-stroke" points="${points}"/></svg>
    <div class="stat-months">${months.map((m, i) => `<span title="${esc(m.name)}: ${num(m.plays)} plays">${i % 6 === 5 ? `<small class="muted">${esc(m.name)}</small>` : ''}</span>`).join('')}</div></div>`;
}
function statsCharts(s) {
  const most = list => Math.max(0, ...list);
  const monthName = m => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  const months = recentMonths(s.by_month, isoDate(), 24).map(m => ({ ...m, name: monthName(m.month) }));
  const ratings = Array.from({ length: 10 }, (_, i) => ({ rating: i + 1, count: s.ratings.find(r => r.rating === i + 1)?.count ?? 0 }));
  const topPlays = most(s.top_genres.map(g => g.plays));
  const topRating = most(ratings.map(r => r.count));
  const topMonth = most(months.map(m => m.plays));
  const empty = what => `<p class="muted">${what}</p>`;
  return `<div class="stat-charts">
    <section class="stat-chart"><h2>Top genres</h2>${s.top_genres.length ? `<ol class="stat-rank">${s.top_genres.map(g => `<li><span>${esc(statusText(g.genre))}</span><small class="muted">${num(g.plays)}</small><i style="--w:${100 * g.plays / topPlays}%"></i></li>`).join('')}</ol>` : empty('Nothing yet.')}</section>
    <section class="stat-chart"><h2>Your ratings</h2>${topRating ? `<div class="stat-columns lollipop" role="img" aria-label="${esc(ratings.map(r => `${r.count} rated ${r.rating}`).join(', '))}">${ratings.map(r => `<div title="${num(r.count)} rated ${r.rating}"><i style="${barStyle(r.count, topRating)}"></i><small class="muted">${r.rating}</small></div>`).join('')}</div>` : empty('Nothing rated yet.')}</section>
    <section class="stat-chart stat-wide"><h2>Activity</h2>${topMonth ? activityChart(months, topMonth, `Plays in the last 24 months, with ${num(months.reduce((n, m) => n + m.plays, 0))} in total`) : empty('No plays in the last 24 months.')}</section></div>`;
}

// Signed out there's no Trakt history, but this PC's own Recently played still has something to say.
async function signedOutProfile() {
  const token = routeToken;
  const played = await invoke('history_list', { limit: 100 }).catch(() => []);
  if (token !== routeToken) return;
  const count = kind => played.filter(p => p.kind === kind).length;
  app.innerHTML = `${signInPrompt('stats and streak')}<div class="page"><h1 class="sr-only">Profile</h1>
    <h2>Played on this ${isAndroid ? 'device' : 'PC'}</h2>
    <div class="stats totals"><div><b>${num(count('movie'))}</b><span>movies</span></div><div><b>${num(count('tv'))}</b><span>shows</span></div></div></div>`;
}

// ---------- views reached from Profile
let progressTab = 'in-progress';
const PROGRESS_TABS = [{ value: 'completed', label: 'Completed' }, { value: 'ended', label: 'Ended' }, { value: 'in-progress', label: 'In progress' }, { value: 'dropped', label: 'Dropped' }];
async function progressView() {
  const tab = progressTab;
  const dropped = tab === 'dropped';
  const sort = chosenSort(SHOW_SORTS);
  app.innerHTML = `<div class="page"><h1 class="sr-only">Progress</h1>
    <div class="page-tools">${segmented('progress-tab', PROGRESS_TABS, tab, v => { progressTab = v; route({ soft: true }); }, 'Progress')}</div></div>`;
  const into = app.firstElementChild;
  await renderGrid(into, {
    cls: 'summary-grid', empty: { completed: "You're not up to date on any airing shows.", ended: "You haven't finished any ended shows.", 'in-progress': 'Nothing in progress.', dropped: "You haven't dropped any shows." }[tab],
    load: page => traktGet(dropped ? `/users/hidden/dropped?page=${page}&limit=100&extended=full`
      : `/sync/progress/up_next_nitro?page=${page}&limit=100&intent=${tab === 'in-progress' ? 'continue' : 'completed'}${sortQuery(sort)}`),
    card: x => {
      if (tab === 'in-progress') return progressGridCard(x);
      const it = norm(x, 'show');
      if (!it) return '';
      if (dropped) return summaryCard(it, { label: 'Dropped', action: removeAction(it, '/users/hidden/dropped/remove', 'Undrop', 'Back in your progress') });
      if (hasEnded(x.show?.status) !== (tab === 'ended')) return ''; // one Trakt bucket holds both tabs
      return summaryCard(it, { line: x.progress ? `${num(x.progress.completed)} of ${num(x.progress.aired)} episodes` : '' });
    },
  });
}

// From the library mirror, so this needs no request.
async function ratingsView() {
  app.innerHTML = '<div class="page"><h1 class="sr-only">Ratings</h1></div>';
  const movies = lib?.ratings_movies ?? [];
  const shows = lib?.ratings_shows ?? [];
  const all = forMode([...movies, ...shows], shows, movies).toSorted((a, b) => (b.rated_at ?? '').localeCompare(a.rated_at ?? ''));
  await renderGrid(app.firstElementChild, {
    cls: 'summary-grid', empty: "You haven't rated anything yet.", pageSize: 60,
    load: async page => all.slice((page - 1) * 60, page * 60),
    card: x => { const it = norm(x); return it ? summaryCard(it, { sortValue: `${x.rating}/10` }) : ''; },
  });
}

async function favoritesView() {
  app.innerHTML = '<div class="page"><h1 class="sr-only">Favorites</h1></div>';
  await renderGrid(app.firstElementChild, {
    cls: 'summary-grid', empty: "You haven't added any favorites yet.",
    load: page => traktGet(`/sync/favorites/${syncTypes()}/rank/asc?page=${page}&limit=100&extended=full`),
    card: x => { const it = norm(x); return it ? summaryCard(it, { action: removeAction(it, '/sync/favorites/remove', 'Remove from favorites') }) : ''; },
  });
}

// The contract only says a note has an `item`, and older responses wrap the note and put the title beside it, so this takes either.
const noteCard = n => {
  const note = n.note ?? n;
  const it = norm(n.item ?? n);
  return `<article class="media-card note-card" data-note="${+note.id}" data-note-text="${esc(note.notes)}">
    ${it ? `<a href="#/title/${it.type}/${it.id}"><b>${esc(it.title)}</b></a>` : ''}
    <small class="muted">${esc(fullDate(note.updated_at ?? note.created_at))}${note.spoiler ? ' · Spoiler' : ''}</small>
    <p class="note-text">${esc(note.notes)}</p>
    <div class="note-actions"><button type="button" class="btn" data-note-edit>Edit</button><button type="button" class="btn danger" data-note-delete>Delete</button></div></article>`;
};
async function notesView() {
  app.innerHTML = '<div class="page"><h1 class="sr-only">Notes</h1></div>';
  const into = app.firstElementChild;
  await renderGrid(into, {
    cls: 'note-grid', empty: "You haven't written any notes yet.",
    load: page => traktGet(`/users/me/notes/all?page=${page}&limit=100&extended=full`),
    // A note on anything but a movie or show has no type to filter on, so it only shows in Media.
    card: n => { const type = norm(n.item ?? n)?.type; return forMode(true, type === 'tv', type === 'movie') ? noteCard(n) : ''; },
  });
  into.onclick = ev => {
    const card = ev.target.closest('[data-note]');
    if (!card) return;
    const id = +card.dataset.note;
    if (ev.target.closest('[data-note-edit]')) {
      const d = drawer({ title: 'Edit note', width: 400, body: `<form id="note-form"><label class="form-field"><b>Note</b><textarea id="note-text" rows="8" maxlength="500">${esc(card.dataset.noteText)}</textarea></label>
        <div class="card-actions"><button type="submit" class="btn primary">Save note</button></div></form>` });
      d.querySelector('#note-form').onsubmit = async e => {
        e.preventDefault();
        const notes = d.querySelector('#note-text').value.trim();
        if (!notes) return;
        try {
          await trakt('PUT', `/notes/${id}`, { notes });
          d.close();
          toast('Note saved');
          route({ soft: true });
        } catch (err) { toast(err); }
      };
    } else if (ev.target.closest('[data-note-delete]')) {
      modal({
        title: 'Delete this note?', body: '<p class="muted">It will be deleted from Trakt.</p>',
        actions: [{ label: 'Cancel' }, { label: 'Delete note', primary: true, onClick: async () => {
          try {
            await trakt('DELETE', `/notes/${id}`, null);
            toast('Note deleted');
            route({ soft: true });
          } catch (err) { toast(err); }
        } }],
      });
    }
  };
}

const PROFILE_VIEWS = {
  progress: { title: 'Progress', about: 'Shows you finished, are watching or dropped.', open: progressView, bar: { filters: 'local', trakt: false, sorts: SHOW_SORTS } },
  ratings: { title: 'Ratings', about: 'Everything you have rated.', open: ratingsView, mode: 'bar', bar: { filters: 'local', trakt: false } },
  favorites: { title: 'Favorites', about: 'The titles you love most.', open: favoritesView, mode: 'bar', bar: { filters: 'local', trakt: false } },
  notes: { title: 'Notes', about: 'Notes you wrote on Trakt.', open: notesView, mode: 'bar' },
};

// The Video servers card. editing: null for just the list, -1 for a new server, or the index being edited.
// Downloads a server list from a link and adds its servers, remembering the link to fill the field next time.
const savedImportUrl = () => { try { return localStorage.getItem('sources-url') ?? ''; } catch { return ''; } };
async function importServers(url) {
  const result = importSources(await invoke('servers_fetch', { url }), getSources());
  if (result.added) setSources(result.list);
  try { localStorage.setItem('sources-url', url.trim()); } catch {}
  return result;
}
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const importNote = ({ added, skipped }) => added ? `Imported ${plural(added, 'server')}${skipped ? `, skipped ${plural(skipped, 'line')}` : ''}`
  : skipped ? `Nothing new: skipped ${plural(skipped, 'line')}` : 'No servers found in that file';

// On a first start with no servers saved, offers once to import a list or add a server by hand.
function offerServers() {
  try {
    if (localStorage.getItem('sources') !== null || localStorage.getItem('servers-offered')) return;
    localStorage.setItem('servers-offered', '1');
  } catch { return; }
  const d = modal({
    title: 'Add video servers',
    body: `<p class="muted">Filmie includes no servers. Only add ones you have the right to use.</p>
      <label class="form-field" for="offer-import-url"><b>Import servers</b>
        <input id="offer-import-url" type="url" inputmode="url" value="${EXAMPLE_LIST}" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" aria-label="Server list link">
        <small class="muted">A plain text file with one server per line. Replace the example with your own link.</small></label>`,
    actions: [
      { label: 'Not now' },
      { label: 'Add by hand', onClick: () => { location.hash = '#/settings/servers'; } },
      { label: 'Import servers', primary: true, onClick: () => {
        // Read before the dialog closes; the result shows as a toast.
        importServers(d.querySelector('#offer-import-url').value)
          .then(result => { toast(importNote(result)); if (result.added) route({ soft: true }); }, toast);
      } },
    ],
  });
}

// Which way of adding servers the card shows: 'link', 'one' or 'text'. Editing a server always shows its form.
let serverPanel = 'link';
const EXAMPLE_LIST = 'https://example.com/servers.txt';

function renderServers(card, editing = null) {
  const list = getSources();
  if (editing === null && serverPanel === 'one') editing = -1; // the One server panel is the add form
  const current = getServer(list.length);
  const host = s => { try { return new URL(s.movie).hostname; } catch { return ''; } };
  const rows = list.map((s, i) => `<li class="server-row">
      <input type="radio" name="default-server" value="${i}" ${i === current ? 'checked' : ''} title="Default server" aria-label="Use ${esc(s.name)} by default">
      <div class="server-row-text"><b>${esc(s.name)}</b><small class="muted">${esc([host(s), s.note].filter(Boolean).join(' · '))}</small></div>
      <span class="tag">Default</span>
      ${isAndroid && list.length > 1 ? `<button type="button" class="icon-btn ghost" data-up="${i}" aria-label="Move ${esc(s.name)} up" ${i ? '' : 'disabled'}>${icon('chevron')}</button>` : ''}
      <button type="button" class="btn ghost" data-edit="${i}">Edit</button>
      <button type="button" class="btn ghost" data-remove="${i}">Remove</button></li>`).join('');
  const saved = list[editing];
  const draft = saved ? { ...saved, ...splitServer(saved) } : { link: '', movie: MOVIE_STRUCTURES[0], tv: TV_STRUCTURES[0] };
  const options = items => items.map(x => `<option value="${esc(x)}"></option>`).join('');
  const input = (id, label, hint, value, attrs = '') => `<label class="form-field" for="${id}"><b>${label}</b>
      <input id="${id}" value="${esc(value ?? '')}" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" enterkeyhint="${id === 'server-note' ? 'done' : 'next'}" ${attrs}><small class="muted">${hint}</small></label>`;
  const oneHtml = `<form id="server-form" novalidate>
      ${input('server-link', 'Server link', 'Just the address of the server.', draft.link, 'type="url" inputmode="url" placeholder="https://example.com" required')}
      <div class="form-grid">
        ${input('server-movie', 'Movie structure', 'Needs <code>{tmdb_id}</code>.', draft.movie, 'inputmode="url" list="movie-structures" required')}
        ${input('server-tv', 'TV structure', 'Needs <code>{tmdb_id}</code>, <code>{season}</code> and <code>{episode}</code>.', draft.tv, 'inputmode="url" list="tv-structures" required')}
      </div>
      <datalist id="movie-structures">${options(MOVIE_STRUCTURES)}</datalist><datalist id="tv-structures">${options(TV_STRUCTURES)}</datalist>
      <div class="form-grid optional">
        ${input('server-name', 'Name (optional)', 'Uses the address if left empty.', draft.name)}
        ${input('server-note', 'Note (optional)', 'Shown in the player\'s server menu.', draft.note)}
      </div>
      <div class="server-preview" id="server-preview" role="status"></div>
      <div class="card-actions">${saved ? '<button type="button" id="server-cancel" class="btn">Cancel</button>' : ''}<button type="submit" class="btn primary">${saved ? 'Save server' : 'Add server'}</button></div>
    </form>`;
  const linkHtml = `<form id="server-import" novalidate>
      ${input('import-url', 'Server list link', 'A plain text file with one server per line. Replace the example with your own link; its servers are added to your list.', savedImportUrl() || EXAMPLE_LIST, 'type="url" inputmode="url" enterkeyhint="go" aria-label="Server list link"')}
      <div class="card-actions"><button type="submit" class="btn primary">${icon('plus')}Import servers</button></div></form>`;
  const textHtml = `<div class="server-text">
      <p class="muted">One server per line: <code>Name | movie URL | TV URL | note | #rrggbb</code>. Saving replaces the list above.</p>
      <textarea id="sources" autocapitalize="off" autocorrect="off" enterkeyhint="enter" aria-label="Video servers as text" spellcheck="false" rows="6">${esc(formatSources(list))}</textarea>
      <p class="error" id="sources-error" role="alert" hidden></p>
      <div class="card-actions"><button type="button" id="save-sources" class="btn primary">Save text</button></div></div>`;
  const panels = [{ value: 'link', label: 'From a link' }, { value: 'one', label: 'One server' }, { value: 'text', label: 'As text' }];
  card.innerHTML = `<div class="card-head"><h2>Video servers</h2>
      <p class="muted">Filmie includes no servers. Only add ones you have the right to use.</p></div>
    ${rows ? `<ul class="server-list">${rows}</ul>` : '<p class="muted server-empty">No servers yet.</p>'}
    <section class="server-add" aria-label="${saved ? `Edit ${esc(saved.name)}` : 'Add servers'}">
      ${saved ? `<h3>Edit ${esc(saved.name)}</h3>${oneHtml}`
        : `<h3>Add servers</h3>${segmented('server-panel', panels, serverPanel, v => { serverPanel = v; renderServers(card); }, 'How to add servers')}
      ${serverPanel === 'one' ? oneHtml : serverPanel === 'text' ? textHtml : linkHtml}`}
    </section>`;

  const redraw = next => {
    renderServers(card, next);
    if (isAndroid && next != null) card.querySelector('#server-form').scrollIntoView({ block: 'start' });
  };
  const afterSave = () => {
    const nav = window.navigation;
    if (isAndroid && location.hash === '#/settings/servers' && getSources().length &&
        nav?.entries()[nav.currentEntry.index - 1]?.url?.includes('#/play/')) return history.back();
    redraw();
  };
  card.onclick = ev => {
    const up = ev.target.closest('[data-up]');
    if (up) {
      const i = +up.dataset.up;
      const selected = list[getServer(list.length)];
      [list[i - 1], list[i]] = [list[i], list[i - 1]];
      setSources(list);
      setServer(list.indexOf(selected));
      return redraw();
    }
    const edit = ev.target.closest('[data-edit]');
    if (edit) return redraw(+edit.dataset.edit);
    const remove = ev.target.closest('[data-remove]');
    if (remove && !remove.dataset.armed) { // second press confirms: there is no undo
      remove.dataset.armed = '1';
      remove.textContent = 'Press again to remove';
      return;
    }
    if (remove) {
      const i = +remove.dataset.remove;
      setSources(list.filter((_, n) => n !== i));
      setServer(serverAfterRemove(getServer(list.length), i));
      toast(`Removed ${list[i].name}`);
      return redraw();
    }
    if (ev.target.closest('#server-cancel')) return redraw();
    if (ev.target.closest('#save-sources')) {
      try {
        setSources(parseSources(card.querySelector('#sources').value));
        toast('Servers saved');
        afterSave();
      } catch (e) {
        if (!isAndroid) return toast(e.message);
        const error = card.querySelector('#sources-error');
        error.textContent = e.message;
        error.hidden = false;
        error.scrollIntoView({ block: 'center' });
      }
    }
  };
  card.onchange = ev => {
    if (ev.target.name !== 'default-server') return;
    setServer(ev.target.value);
    toast('Default server saved');
  };

  const importForm = card.querySelector('#server-import');
  if (importForm) importForm.onsubmit = async ev => {
    ev.preventDefault();
    const button = importForm.querySelector('button');
    button.disabled = true;
    try {
      const result = await importServers(importForm.querySelector('#import-url').value);
      toast(importNote(result));
      if (result.added) return afterSave();
    } catch (e) { toast(e); }
    button.disabled = false;
  };

  const form = card.querySelector('#server-form');
  if (!form) return;
  const value = id => form.querySelector(`#server-${id}`).value;
  const read = () => buildServer({ link: value('link'), movie: value('movie'), tv: value('tv'), name: value('name'), note: value('note'), accent: saved?.accent });
  const preview = form.querySelector('#server-preview');
  const showError = e => {
    preview.innerHTML = `<p class="error">${esc(e.message)}</p>`;
    if (isAndroid) {
      const field = /movie structure/i.test(e.message) ? 'movie' : /TV structure/i.test(e.message) ? 'tv' : /name and note/i.test(e.message) ? 'note' : 'link';
      const invalid = form.querySelector(`#server-${field}`);
      invalid.after(preview);
      if (invalid === document.activeElement) preview.scrollIntoView({ block: 'nearest' });
    }
  };
  form.oninput = () => {
    if (!value('link').trim()) { preview.innerHTML = ''; return; }
    try {
      const s = read();
      form.querySelector('.card-actions').before(preview);
      const sample = template => `<code>${esc(fillTemplate(template, { tmdb_id: 27205, season: 1, episode: 2 }))}</code>`;
      preview.innerHTML = `<p class="muted">Example links for this server:</p><p>Movie ${sample(s.movie)}</p><p>TV ${sample(s.tv)}</p>`;
    } catch (e) { showError(e); }
  };
  form.oninput();
  form.onsubmit = ev => {
    ev.preventDefault();
    try {
      const s = read();
      setSources(saved ? list.map((x, i) => i === editing ? s : x) : [...list, s]);
      toast(`${saved ? 'Saved' : 'Added'} ${s.name}`);
      afterSave();
    } catch (e) {
      showError(e);
      if (isAndroid) preview.scrollIntoView({ block: 'center' });
    }
  };
  if (!isAndroid && !saved) form.querySelector('#server-link').focus({ preventScroll: true });
}

let pendingTrakt = null;

async function copyTraktCode(code) {
  try {
    await navigator.clipboard.writeText(code);
  } catch {
    // WebView can withhold the Clipboard API on http://tauri.localhost.
    const el = document.querySelector('#trakt-box .code');
    if (!el) return;
    const selection = getSelection();
    selection.selectAllChildren(el);
    if (!document.execCommand('copy')) return toast(isAndroid ? 'Press and hold the code to copy it.' : 'Select the code and press Ctrl+C to copy it.');
    selection.removeAllRanges();
  }
  const button = document.getElementById('copy-trakt');
  if (button) {
    button.textContent = 'Copied!';
    setTimeout(() => { button.textContent = 'Copy code'; }, 2500);
  }
}

function showTraktCode(box, c) {
  box.innerHTML = `<div class="card-head"><h2>Trakt account</h2><p class="muted" role="status">Enter this code on Trakt, then return to Filmie.</p></div>
    <p class="code">${esc(c.user_code)}</p>
    <div class="row-actions"><button class="btn primary">Open Trakt</button><button id="copy-trakt" class="btn" aria-live="polite">Copy code</button><button class="btn ghost">Cancel</button></div>`;
  const [open, copy, cancel] = box.querySelectorAll('button');
  busy(open, () => invoke('plugin:opener|open_url', { url: c.verification_url }));
  busy(copy, () => copyTraktCode(c.user_code));
  cancel.onclick = () => { pendingTrakt = null; route(); };
  c.cancel = cancel;
  cancel.disabled = !!c.polling;
  if (c.finishing) box.querySelector('.row-actions').textContent = 'Signing in…';
}

async function connectTrakt(box) {
  const c = await invoke('device_start');
  if (isAndroid) {
    if (pendingTrakt || !document.getElementById('trakt-box')) return;
    pendingTrakt = c;
    showTraktCode(document.getElementById('trakt-box'), c);
    await copyTraktCode(c.user_code).catch(toast);
    if (pendingTrakt !== c) return;
    invoke('plugin:opener|open_url', { url: c.verification_url }).catch(toast);
  } else {
    box.innerHTML = `<div class="card-head"><h2>Trakt account</h2></div><p>Open <a href="${esc(c.verification_url)}" target="_blank">${esc(c.verification_url)}</a> and enter this code:</p>
      <p class="code">${esc(c.user_code)}</p><div class="row-actions"><button id="copy-trakt" class="btn" aria-live="polite">Copy code</button></div><p class="muted">Waiting for approval…</p>`;
    box.querySelector('#copy-trakt').onclick = () => copyTraktCode(c.user_code);
    // Copied before the browser opens and takes focus, which makes the Clipboard API refuse.
    await copyTraktCode(c.user_code).catch(() => {});
    window.open(c.verification_url);
  }
  let interval = c.interval * 1000;
  const deadline = Date.now() + c.expires_in * 1000;
  try {
    while (Date.now() < deadline) {
      await new Promise(r => setTimeout(r, interval));
      if (isAndroid ? pendingTrakt !== c : !box.isConnected) return;
      if (isAndroid && document.hidden) continue;
      // A successful poll stores the token before returning. Don't offer cancellation mid-commit.
      if (isAndroid) c.cancel.disabled = c.polling = true;
      const r = await invoke('device_poll', { deviceCode: c.device_code });
      if (isAndroid) c.cancel.disabled = c.polling = false;
      if (r === 'ok') {
        c.finishing = true;
        const actions = document.querySelector('#trakt-box .row-actions');
        if (isAndroid && actions) actions.textContent = 'Signing in…';
        await refreshUser();
        runHistorySync();
        toast(`Signed in as ${user?.user?.username}`);
        if (!isAndroid || document.getElementById('trakt-box')) location.hash = '#/';
        return;
      }
      if (r === 'slow_down') interval += 1000;
    }
    throw new Error('The code expired. Try again.');
  } catch (e) {
    if (isAndroid && pendingTrakt !== c) return;
    pendingTrakt = null;
    if (!isAndroid || document.getElementById('trakt-box')) route();
    throw e;
  } finally {
    if (pendingTrakt === c) pendingTrakt = null;
  }
}
