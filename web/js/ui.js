/* Les écrans : accueil à rangées façon vidéothèque, fiche, recherche, grille, photos, réglages.
   Les noms de fichiers viennent du partage : ils ne sont jamais interprétés comme du HTML. */
(function () {
  'use strict';
  const FB = window.FB;
  const $ = (id) => document.getElementById(id);
  const PROGRESS = 'fb.progress';
  const ROW_MAX = 40;

  const TABS = [
    ['home', 'Accueil'], ['movie', 'Films'], ['series', 'Séries'], ['video', 'Vidéos'],
    ['album', 'Musique'], ['photo', 'Photos'], ['pdf', 'Documents'],
  ];
  const KIND_LABEL = { movie: 'Film', series: 'Série', video: 'Vidéo', album: 'Musique', photo: 'Photo', pdf: 'Document' };
  const SHAPE = { movie: '', series: '', video: ' wide', album: ' square', photo: ' wide', pdf: '' };

  let items = [];
  let byId = new Map();
  let tab = 'home';
  let current = null;        // fiche ouverte
  let query = '';
  const history = [];        // écrans à retrouver avec Retour : { screen, focus }

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };

  /* ---------- écrans ---------- */
  const active = () => { const s = document.querySelector('.screen:not([hidden])'); return s ? s.id : ''; };

  function show(id) {
    document.querySelectorAll('.screen').forEach((s) => { s.hidden = s.id !== id; });
  }
  /** ouvre un écran par-dessus le précédent, qu'on retrouvera avec Retour */
  function open(id) {
    history.push({ screen: active(), focus: document.activeElement });
    show(id);
  }
  function reset(id) { history.length = 0; show(id); }

  function back() {
    if (!$('player').hidden) { const v = $('video'); v.pause(); v.removeAttribute('src'); v.load(); }
    if (!$('viewer').hidden) stopSlideshow();
    const prev = history.pop();
    if (!prev || !prev.screen) {
      if (active() === 'home' && tab !== 'home') { setTab('home'); return true; }
      return false;
    }
    show(prev.screen);
    if (prev.focus && document.contains(prev.focus)) FB.nav.focus(prev.focus); else FB.nav.focusDefault();
    return true;
  }

  /* ---------- images chargées seulement quand elles approchent de l'écran (mémoire d'une télé) ---------- */
  const lazy = new IntersectionObserver((entries) => {
    for (const en of entries) {
      const img = en.target.querySelector('img');
      if (!img) continue;
      if (en.isIntersecting) { if (!img.getAttribute('src')) img.src = img.dataset.src; }
      else img.removeAttribute('src');
    }
  }, { rootMargin: '250px' });

  function hue(text) { let h = 0; for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 360; return h; }

  /** jaquette : l'image si on en a une, par-dessus une affiche composée avec le titre */
  function fillArt(box, item) {
    box.textContent = '';
    const h = hue(item.title);
    box.style.background = 'linear-gradient(150deg, hsl(' + h + ',45%,34%), hsl(' + ((h + 40) % 360) + ',50%,14%))';
    const ph = el('span', 'ph');
    ph.appendChild(el('small', '', KIND_LABEL[item.kind]));
    ph.appendChild(el('span', '', item.title.length > 60 ? item.title.slice(0, 58) + '…' : item.title));
    box.appendChild(ph);
    if (item.poster) {
      const img = el('img');
      img.alt = '';
      img.decoding = 'async';
      img.dataset.src = item.poster;
      img.addEventListener('error', () => { if (img.getAttribute('src')) img.remove(); });
      box.appendChild(img);
    }
  }

  const progressOf = (file) => (FB.platform.storage.get(PROGRESS) || {})[file.url];
  /** reprise possible : entamé depuis plus de 30 s et pas encore au générique */
  const resumable = (p) => !!p && p.position > 30000 && (!p.duration || p.position < p.duration * 0.95);

  function card(item) {
    const b = el('button', 'card' + SHAPE[item.kind]);
    b.dataset.id = item.id;
    b.title = item.title;
    const art = el('span', 'art');
    fillArt(art, item);
    b.appendChild(art);
    b.appendChild(el('span', 'label', item.title));
    if (item.kind === 'movie' || item.kind === 'video') {
      const p = progressOf(item.files[nextUp(item)]);
      if (resumable(p) && p.duration) {
        const bar = el('span', 'bar');
        const fill = el('i');
        fill.style.width = Math.round((100 * p.position) / p.duration) + '%';
        bar.appendChild(fill);
        art.appendChild(bar);
      }
    }
    b.addEventListener('click', () => choose(item, b));
    b.addEventListener('focus', () => { if ($('home').contains(b)) hero(item); });
    lazy.observe(b);
    return b;
  }

  /* ---------- accueil ---------- */
  const size = (item) => (item.files.length === 1 ? item.files[0].size || '' : '');

  function metaLine(item) {
    const parts = [KIND_LABEL[item.kind]];
    if (item.year) parts.push(item.year);
    const themes = FB.library.themes(item);
    if (themes.length) parts.push(themes.slice(0, 3).join(', '));
    if (item.kind === 'series') parts.push(item.files.length + (item.files.length > 1 ? ' épisodes' : ' épisode'));
    if (item.kind === 'album') parts.push(item.files.length + (item.files.length > 1 ? ' titres' : ' titre'));
    if (item.kind === 'movie' && item.files.length > 1) parts.push(item.files.length + ' versions');
    if (size(item)) parts.push(size(item));
    return parts.join(' · ');
  }

  let heroTimer = 0;
  function hero(item) {
    clearTimeout(heroTimer);
    heroTimer = setTimeout(() => {
      $('heroTitle').textContent = item.title;
      $('heroMeta').textContent = metaLine(item);
      $('heroText').textContent = item.summary || (item.files.length === 1 ? item.files[0].name : '');
      setBackdrop($('backdrop'), item);
    }, 90);
  }

  function setBackdrop(box, item) {
    const url = item.backdrop || (item.kind === 'photo' ? item.poster : '');
    box.style.backgroundImage = url ? 'url("' + url.replace(/["\\\n]/g, encodeURIComponent) + '")' : 'none';
  }

  function groupByTheme(list) {
    const groups = new Map();
    for (const it of list) {
      for (const t of FB.library.themes(it)) {
        if (!groups.has(t)) groups.set(t, []);
        groups.get(t).push(it);
      }
    }
    // une saga se regarde dans l'ordre des sorties
    for (const [theme, l] of groups) if (l.every((i) => i.saga === theme)) l.sort((a, b) => (a.year || 0) - (b.year || 0));
    return Array.from(groups).sort((a, b) => a[0].localeCompare(b[0], 'fr'));
  }

  function rowsFor(which) {
    const of = (kind) => items.filter((i) => i.kind === kind);
    const rows = [];
    const add = (title, list) => { if (list.length) rows.push({ title, list }); };
    const recent = (list) => list.filter((i) => i.added && i.kind !== 'photo').sort((a, b) => b.added - a.added).slice(0, 20);

    if (which === 'home') {
      const progress = FB.platform.storage.get(PROGRESS) || {};
      add('Reprendre la lecture', items.filter((i) => i.files.some((f) => resumable(progress[f.url])))
        .sort((a, b) => lastSeen(b, progress) - lastSeen(a, progress)));
      add('Ajouts récents', recent(items));
      add('Films', of('movie'));
      add('Séries', of('series'));
      for (const [theme, list] of groupByTheme(items.filter((i) => i.kind === 'movie' || i.kind === 'series'))) if (list.length > 1) add(theme, list);
      add('Vidéos', of('video'));
      add('Musique', of('album'));
      add('Photos', of('photo'));
      add('Documents', of('pdf'));
    } else {
      const list = of(which);
      const label = TABS.find((t) => t[0] === which)[1];
      add('Ajouts récents', recent(list));
      add(which === 'video' || which === 'album' || which === 'photo' || which === 'pdf' ? label : 'Tous : ' + label.toLowerCase(), list);
      const groups = groupByTheme(list);
      if (groups.length > 1 || (groups.length === 1 && groups[0][1].length < list.length)) for (const [theme, l] of groups) add(theme, l);
    }
    return rows;
  }

  const lastSeen = (item, progress) => Math.max(0, ...item.files.map((f) => (progress[f.url] ? progress[f.url].at : 0)));

  function renderTopbar() {
    const bar = $('topbar');
    bar.textContent = '';
    const brand = el('span', 'brand', 'Freebox ');
    brand.appendChild(el('b', '', 'Playstore'));
    bar.appendChild(brand);
    for (const [id, label] of TABS) {
      if (id !== 'home' && !items.some((i) => i.kind === id)) continue;
      const b = el('button', id === tab ? 'on' : '', label);
      b.dataset.id = 'tab:' + id;
      b.addEventListener('click', () => setTab(id));
      bar.appendChild(b);
    }
    bar.appendChild(el('span', 'spacer'));
    const s = el('button', '', '🔍 Rechercher');
    s.dataset.id = 'search';
    s.addEventListener('click', openSearch);
    const r = el('button', '', '⚙ Réglages');
    r.dataset.id = 'settings';
    r.addEventListener('click', () => FB.app.openSettings());
    bar.appendChild(s);
    bar.appendChild(r);
  }

  function renderRows() {
    const box = $('rows');
    lazy.disconnect();
    box.textContent = '';
    for (const row of rowsFor(tab)) {
      const section = el('div', 'row');
      section.dataset.key = row.title;
      section.appendChild(el('h2', '', row.title));
      const track = el('div', 'track');
      track.setAttribute('data-row', '');
      for (const it of row.list.slice(0, ROW_MAX)) track.appendChild(card(it));
      if (row.list.length > ROW_MAX) {
        const more = el('button', 'card' + SHAPE[row.list[0].kind]);
        more.dataset.id = 'more:' + row.title;
        more.appendChild(el('span', 'art')).appendChild(el('span', 'ph', 'Tout voir (' + row.list.length + ')'));
        more.addEventListener('click', () => openGrid(row.title, row.list));
        track.appendChild(more);
      }
      section.appendChild(track);
      box.appendChild(section);
    }
  }

  /** redessine l'accueil en gardant la vignette sélectionnée */
  function refreshHome() {
    const focused = document.activeElement;
    const mine = focused && $('home').contains(focused);
    const id = mine ? focused.dataset.id : '';
    const row = mine && focused.closest('.row') ? focused.closest('.row').dataset.key : '';
    renderTopbar();
    renderRows();
    if (!mine) return;
    const rows = Array.from($('rows').children);
    const scope = rows.find((r) => r.dataset.key === row) || $('home');
    const again = Array.from(scope.querySelectorAll('button')).find((b) => b.dataset.id === id)
      || Array.from($('home').querySelectorAll('button')).find((b) => b.dataset.id === id);
    if (again) FB.nav.focus(again); else focusFirstCard();
  }

  function focusFirstCard() {
    const first = $('rows').querySelector('.card');
    if (first) FB.nav.focus(first); else FB.nav.focusDefault();
  }

  function setTab(id) {
    tab = id;
    renderTopbar();
    renderRows();
    focusFirstCard();
  }

  /** nouvelle bibliothèque (connexion, actualisation) */
  function setItems(list) {
    // les titres changent quand les fiches arrivent : on retrie à chaque fois
    items = list.sort((a, b) => a.title.localeCompare(b.title, 'fr', { numeric: true, sensitivity: 'base' }));
    byId = new Map(items.map((i) => [i.id, i]));
    if (tab !== 'home' && !items.some((i) => i.kind === tab)) tab = 'home';
    if (active() === 'home') refreshHome();
  }

  function openHome(list) {
    tab = 'home';
    reset('home');
    setItems(list);
    renderTopbar();
    renderRows();
    if (!items.length) { $('heroTitle').textContent = 'Partage vide'; $('heroText').textContent = ''; $('heroMeta').textContent = ''; }
    focusFirstCard();
  }

  /** une jaquette vient d'arriver : on met la vignette à jour sans rien déplacer */
  function updateItem(item) {
    document.querySelectorAll('.card').forEach((c) => {
      if (c.dataset.id !== item.id) return;
      fillArt(c.querySelector('.art'), item);
      c.querySelector('.label').textContent = item.title;
      lazy.unobserve(c);
      lazy.observe(c);
      if (c === document.activeElement && $('home').contains(c)) hero(item);
    });
  }

  let noticeTimer = 0;
  function notice(text, ms) {
    clearTimeout(noticeTimer);
    $('notice').textContent = text || '';
    if (text && ms) noticeTimer = setTimeout(() => { $('notice').textContent = ''; }, ms);
  }

  /* ---------- choisir une fiche ---------- */
  function choose(item) {
    if (item.kind === 'photo') openViewer(item);
    else if (item.kind === 'pdf') FB.platform.openPdf(item.files[0].url, item.title);
    else openDetails(item);
  }

  const sameEpisode = (a, b) => a.season === b.season && a.episode === b.episode;

  /** ce que le lecteur enchaîne : les épisodes ou les pistes ; jamais les versions d'un film, ni deux fois un épisode */
  function queue(item, index) {
    const chosen = item.files[index];
    if (item.kind === 'album') return item.files;
    if (item.kind !== 'series') return [chosen];
    const others = item.files.filter((f, i) => !sameEpisode(f, chosen) && item.files.findIndex((g) => sameEpisode(f, g)) === i);
    return others.concat(chosen).sort((a, b) => a.season - b.season || a.episode - b.episode);
  }

  function play(item, index, fromStart) {
    const progress = FB.platform.storage.get(PROGRESS) || {};
    const p = progress[item.files[index].url];
    const files = queue(item, index);
    FB.platform.play({
      audio: item.kind === 'album',
      index: files.indexOf(item.files[index]),
      position: !fromStart && resumable(p) ? p.position : 0,
      items: files.map((f) => ({
        url: f.url,
        title: item.kind === 'series' || item.kind === 'album' ? item.title + ' — ' + f.title : item.title,
        art: item.poster || '',
        subs: f.subs || [],
      })),
    });
  }

  const clock = (ms) => {
    const s = Math.floor(ms / 1000);
    const h = Math.floor(s / 3600);
    const m = Math.floor(s / 60) % 60;
    return (h ? h + ' h ' : '') + (h && m < 10 ? '0' : '') + m + ' min';
  };

  function button(label, cls, action, isDefault) {
    const b = el('button', cls, label);
    if (isDefault) b.setAttribute('data-default', '');
    b.addEventListener('click', action);
    return b;
  }

  /** l'épisode ou la piste à proposer : le dernier regardé, ou le suivant s'il est fini */
  function nextUp(item) {
    const progress = FB.platform.storage.get(PROGRESS) || {};
    let best = -1;
    item.files.forEach((f, i) => { if (progress[f.url] && (best < 0 || progress[f.url].at > progress[item.files[best].url].at)) best = i; });
    if (best < 0) return 0;
    // un film : la version déjà choisie
    if (item.kind === 'movie' || resumable(progress[item.files[best].url])) return best;
    let next = best + 1;
    while (item.kind === 'series' && next < item.files.length && sameEpisode(item.files[next], item.files[best])) next++;
    return next < item.files.length ? next : best;
  }

  function renderDetails() {
    const item = current;
    setBackdrop($('detailsBackdrop'), item);
    const poster = $('detailsPoster');
    fillArt(poster, item);
    const img = poster.querySelector('img');
    if (img) img.src = img.dataset.src;
    $('detailsTitle').textContent = item.title;
    $('detailsMeta').textContent = metaLine(item);
    const chips = $('detailsGenres');
    chips.textContent = '';
    FB.library.themes(item).forEach((t) => chips.appendChild(el('span', '', t)));
    $('detailsText').textContent = item.summary || (item.files.length === 1 ? item.files[0].name : '');
    const actions = $('detailsActions');
    const list = $('episodes');
    actions.textContent = '';
    list.textContent = '';
    const index = item.files.length > 1 ? nextUp(item) : 0;
    // le fichier que « Lecture » va lancer convient-il à cet appareil ?
    $('detailsWarning').textContent = item.kind === 'album' ? '' : FB.display.problem(item.files[index].name);
    const p = progressOf(item.files[index]);
    const label = item.kind === 'series' ? ' ' + item.files[index].title : '';
    if (resumable(p)) {
      actions.appendChild(button('▶ Reprendre' + label + ' à ' + clock(p.position), 'primary', () => play(item, index, false), true));
      actions.appendChild(button('Depuis le début', '', () => play(item, index, true)));
    } else {
      actions.appendChild(button('▶ Lecture' + label, 'primary', () => play(item, index, true), true));
    }
    actions.appendChild(button('Retour', '', back));

    if (item.files.length > 1) {
      item.files.forEach((f, i) => {
        const b = el('button');
        const movie = item.kind === 'movie';
        b.appendChild(el('span', movie ? 'n wide' : 'n', item.kind === 'series' ? f.title : movie ? (FB.names.quality(f.name) || 'Version ' + (i + 1)) + (FB.display.problem(f.name) ? ' ⚠' : '') : String(i + 1)));
        b.appendChild(el('span', 't', item.kind === 'series' || movie ? f.name : f.title));
        b.appendChild(el('span', 's', f.size || ''));
        b.addEventListener('click', () => play(item, i, false));
        const li = el('li');
        li.appendChild(b);
        list.appendChild(li);
      });
    }
  }

  function openDetails(item) {
    current = item;
    open('details');
    renderDetails();
    $('sheet').scrollTop = 0;
    FB.nav.focusDefault();
  }

  /* ---------- recherche ---------- */
  function renderResults() {
    $('query').textContent = query;
    const box = $('results');
    box.textContent = '';
    const found = FB.library.search(items, query);
    $('resultsTitle').textContent = !query.trim() ? 'Titre, genre, année ou dossier'
      : found.length ? found.length + (found.length > 1 ? ' résultats' : ' résultat') : 'Aucun résultat';
    for (const it of found.slice(0, 60)) box.appendChild(card(it));
  }

  function type(key) {
    if (key === '⌫') query = query.slice(0, -1);
    else if (key === 'Effacer') query = '';
    else if (key === 'Espace') query += ' ';
    else query += key;
    renderResults();
  }

  function openSearch() {
    open('search');
    const keys = $('keys');
    if (!keys.children.length) {
      for (const k of 'abcdefghijklmnopqrstuvwxyz0123456789'.split('').concat('Espace', '⌫', 'Effacer')) {
        const b = el('button', k.length > 1 ? 'long' : '', k);
        b.addEventListener('click', () => type(k));
        keys.appendChild(b);
      }
      keys.firstChild.setAttribute('data-default', '');
    }
    renderResults();
    FB.nav.focusDefault();
  }

  /* ---------- grille « Tout voir » ---------- */
  function openGrid(title, list) {
    open('grid');
    $('gridTitle').textContent = title;
    const box = $('gridItems');
    box.textContent = '';
    for (const it of list) box.appendChild(card(it));
    box.scrollTop = 0;
    FB.nav.focusDefault();
  }

  /* ---------- photos ---------- */
  let photos = [];
  let photoAt = 0;
  let slideshow = 0;

  function showPhoto() {
    const p = photos[photoAt];
    $('photo').src = p.files[0].url;
    $('photoCaption').textContent = p.title + ' — ' + (photoAt + 1) + ' / ' + photos.length + (slideshow ? ' · diaporama' : '');
  }
  function stepPhoto(d) { photoAt = (photoAt + d + photos.length) % photos.length; showPhoto(); }
  function stopSlideshow() { clearInterval(slideshow); slideshow = 0; FB.platform.keepAwake(false); }
  function toggleSlideshow() {
    if (slideshow) stopSlideshow();
    else {
      slideshow = setInterval(() => stepPhoto(1), 5000);
      FB.platform.keepAwake(true);
    }
    showPhoto();
  }

  /** les photos du même dossier défilent ensemble */
  function openViewer(item) {
    photos = items.filter((i) => i.kind === 'photo' && i.theme === item.theme);
    photoAt = Math.max(0, photos.indexOf(item));
    open('viewer');
    showPhoto();
    FB.nav.focusDefault();
  }

  /* ---------- touches propres à un écran ---------- */
  function handleKey(key, event) {
    const id = active();
    if (id === 'viewer') {
      if (key === 'left' || key === 'right') { stepPhoto(key === 'left' ? -1 : 1); return true; }
      if (key === 'select' || key === 'playpause') { toggleSlideshow(); return true; }
    }
    if (id === 'player' && key !== 'back') return true;
    if (id === 'search' && !key) {
      if (/^[\p{L}\p{N}]$/u.test(event.key)) { type(event.key.toLowerCase()); return true; }
      if (event.key === ' ') { type('Espace'); return true; }
    }
    if (id === 'search' && event.key === 'Backspace') { type('⌫'); return true; }
    return false;
  }

  /* ---------- lecture dans un navigateur (essais sur ordinateur) ---------- */
  function browserPlay(list) {
    const it = list.items[list.index];
    open('player');
    const v = $('video');
    v.src = it.url;
    $('playerCaption').textContent = it.title;
    v.addEventListener('loadedmetadata', () => { if (list.position) v.currentTime = list.position / 1000; }, { once: true });
  }

  /** l'application revient de la lecture : on retient où l'on en est */
  function onPlayed(entries) {
    const progress = FB.platform.storage.get(PROGRESS) || {};
    for (const e of entries) progress[e.url] = { position: e.position, duration: e.duration, at: Date.now() };
    FB.platform.storage.set(PROGRESS, progress);
    if (!$('details').hidden && current) { renderDetails(); FB.nav.focusDefault(); }
    if (!$('home').hidden) refreshHome();
    // l'accueil, masqué, sera redessiné avec la rangée « Reprendre » à son retour
    else history.forEach((h) => { h.stale = h.screen === 'home'; });
  }

  function backAndRefresh() {
    const stale = history.length && history[history.length - 1].stale;
    const done = back();
    if (done && stale) refreshHome();
    return done;
  }

  FB.ui = {
    show, reset, open, back: backAndRefresh, active, openHome, setItems, refreshHome, updateItem, notice, handleKey, browserPlay, onPlayed,
    items: () => items, item: (id) => byId.get(id),
  };
})();
