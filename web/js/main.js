/* Démarrage, connexion au partage, réglages, télécommande. */
(function () {
  'use strict';
  const FB = window.FB;
  const $ = (id) => document.getElementById(id);
  const CONFIG = 'fb.config';
  const LIBRARY = 'fb.library';
  const platform = FB.platform;
  const storage = platform.storage;
  let run = 0;   // numéro du chargement en cours : un chargement abandonné n'écrit plus rien

  const config = () => storage.get(CONFIG);

  /* ---------- écran de connexion ---------- */
  const FIELDS = { fFreebox: 'freebox', fShare: 'share', fPort: 'port', fKey: 'key' };

  function openSetup(canCancel) {
    run++;
    const c = config() || {};
    for (const [id, k] of Object.entries(FIELDS)) $(id).value = c[k] || '';
    $('setupError').textContent = '';
    $('setupCancel').hidden = !canCancel;
    FB.ui.reset('setup');
    FB.nav.focusDefault();
  }

  function connect() {
    const values = {};
    for (const [id, k] of Object.entries(FIELDS)) values[k] = $(id).value.trim();
    let address;
    try { address = FB.freebox.address(values.freebox, values.share, values.port); } catch (e) {
      $('setupError').textContent = e.message;
      return;
    }
    // un lien complet collé dans un champ est remis à plat
    const next = { freebox: address.host.replace(/\.freeboxos\.fr$/, ''), share: address.token, port: address.port, key: values.key, url: address.url };
    const old = config();
    if (old && old.url !== next.url) storage.remove(LIBRARY);
    if (old && old.key !== next.key) storage.remove('fb.meta');
    storage.set(CONFIG, next);
    load();
  }

  /* ---------- lecture du partage ---------- */
  function showLoading() {
    FB.ui.reset('loading');
    $('spinner').hidden = false;
    $('loadingTitle').textContent = 'Lecture du partage…';
    $('loadingText').textContent = '';
    $('sample').hidden = true;
    $('loadingActions').hidden = false;
    $('retry').hidden = true;
    FB.nav.focus($('edit'));
  }

  function showFailure(title, text, sample) {
    $('spinner').hidden = true;
    $('loadingTitle').textContent = title;
    $('loadingText').textContent = text;
    $('sample').hidden = !sample;
    $('sample').textContent = sample || '';
    $('retry').hidden = false;
    FB.nav.focus($('retry'));
  }

  /** silent : la bibliothèque est déjà affichée, on la met à jour derrière */
  async function load(silent) {
    const mine = ++run;
    const c = config();
    if (!silent) showLoading(); else FB.ui.notice('Actualisation…');
    let result;
    try {
      result = await FB.freebox.scan(c.url, platform.fetchPage, (folders, files) => {
        if (mine === run && !silent) $('loadingText').textContent = folders + ' dossiers lus, ' + files + ' fichiers trouvés';
      });
    } catch (e) {
      if (mine !== run) return;
      if (silent) FB.ui.notice(e.message, 8000); else showFailure('Connexion impossible', e.message);
      return;
    }
    if (mine !== run) return;

    const items = FB.library.build(result.files);
    if (!items.length) {
      const why = result.files.length ? 'Le partage ne contient ni film, ni musique, ni image, ni PDF.'
        : 'La page de partage a été lue, mais aucun fichier n’y a été reconnu.\nDébut de la page reçue :';
      if (silent) { FB.ui.notice('Le partage ne montre plus aucun fichier.', 8000); return; }
      showFailure('Rien à afficher', why, result.sample);
      return;
    }
    // seuls les fichiers affichables sont gardés : un gros dossier d'autres fichiers ne remplit pas la mémoire
    storage.set(LIBRARY, { url: c.url, files: result.files.filter((f) => f.type || FB.names.typeOf(f.name)) });
    if (silent) { FB.ui.setItems(items); FB.ui.notice(''); } else FB.ui.openHome(items);
    let warning = '';
    if (result.errors) warning = result.errors + ' dossier(s) illisible(s).';
    if (result.truncated) warning = 'Partage très grand : tous les dossiers n’ont pas été lus.';
    await complete(items, mine, warning);
  }

  /** jaquettes et résumés, ajoutés au fil de l'eau */
  async function complete(items, mine, warning) {
    const c = config();
    const res = await FB.metadata.enrich(items, {
      key: c.key, fetchPage: platform.fetchPage, storage,
      onItem: (item) => { if (mine === run) FB.ui.updateItem(item); },
    });
    if (mine !== run) return;
    FB.ui.setItems(FB.library.merge(items));   // rangées par genre ; deux noms d'un même film se rejoignent
    const noKey = !c.key && items.some((i) => (i.kind === 'movie' || i.kind === 'series') && !i.summary)
      ? 'Ajoutez une clé TMDB (Réglages) pour les jaquettes et les résumés.' : '';
    FB.ui.notice(res.error || warning || noKey, 8000);
  }

  /** ce que la télé sait faire, relu au lancement et à l'ouverture des réglages */
  const detectScreen = () => FB.display.set(platform.screenInfo());

  function start() {
    detectScreen();
    const c = config();
    if (!c || !c.url) { openSetup(false); return; }
    const cached = storage.get(LIBRARY);
    if (cached && cached.url === c.url && cached.files.length) {
      // bibliothèque de la dernière fois tout de suite, actualisation derrière
      FB.ui.openHome(FB.library.build(cached.files));
      const mine = run;
      // sauf si, entre-temps, on est parti changer de partage
      complete(FB.ui.items(), mine, '').then(() => { if (mine === run) load(true); });
    } else load();
  }

  /* ---------- réglages ---------- */
  function openSettings() {
    const c = config();
    $('shareInfo').textContent = 'Freebox : ' + c.freebox + (c.port ? ' (port ' + c.port + ')' : '') + ' — partage ' + c.share;
    const items = FB.ui.items();
    const count = (k, one, many) => { const n = items.filter((i) => i.kind === k).length; return n ? n + ' ' + (n > 1 ? many : one) : ''; };
    $('libraryInfo').textContent = [count('movie', 'film', 'films'), count('series', 'série', 'séries'), count('video', 'vidéo', 'vidéos'),
      count('album', 'album', 'albums'), count('photo', 'photo', 'photos'), count('pdf', 'document', 'documents')].filter(Boolean).join(', ')
      + (c.key ? ' · clé TMDB renseignée' : ' · pas de clé TMDB');
    detectScreen();
    $('screenInfo').textContent = FB.display.describe();
    FB.ui.open('settings');
    FB.nav.focusDefault();
  }

  $('connect').addEventListener('click', connect);
  $('setupCancel').addEventListener('click', start);
  $('retry').addEventListener('click', () => load());
  $('edit').addEventListener('click', () => openSetup(false));
  $('refresh').addEventListener('click', () => { storage.remove('fb.meta'); load(); });
  $('change').addEventListener('click', () => openSetup(true));
  $('forget').addEventListener('click', () => {
    [CONFIG, LIBRARY, 'fb.meta', 'fb.progress'].forEach(storage.remove);
    openSetup(false);
  });

  /* Dans l'application, les champs s'éditent dans une boîte de dialogue Android. */
  if (platform.native) {
    for (const id of Object.keys(FIELDS)) {
      const input = $(id);
      input.readOnly = true;
      input.addEventListener('click', async () => {
        const value = await platform.editText(input.dataset.label, input.value);
        if (value !== null) input.value = value;
        FB.nav.focus(input);
      });
    }
  }

  /* ---------- télécommande et clavier ---------- */
  const KEYS = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'select',
    Escape: 'back', Backspace: 'back', BrowserBack: 'back', GoBack: 'back', MediaPlayPause: 'playpause',
  };

  document.addEventListener('keydown', (e) => {
    // certaines télécommandes ne nomment pas la touche OK : on reconnaît alors son code (23 ou 66)
    const unnamed = !e.key || e.key === 'Unidentified';
    const key = KEYS[e.key] || (e.key === 'Select' || (unnamed && (e.keyCode === 23 || e.keyCode === 66)) ? 'select' : '');
    const inField = e.target.tagName === 'INPUT';
    // dans un champ, au clavier d'un ordinateur : les flèches et l'effacement restent au texte
    if (inField && !platform.native && (key === 'left' || key === 'right' || e.key === 'Backspace' || !key)) return;
    if (FB.ui.handleKey(key, e)) { e.preventDefault(); return; }
    if (!key) return;
    e.preventDefault();
    if (key === 'back') { FB.ui.back(); return; }
    if (key === 'select') {
      const cur = document.activeElement;
      if (inField && !platform.native) connect();
      else if (cur && cur !== document.body) cur.click();
      else FB.nav.focusDefault();
      return;
    }
    if (key !== 'playpause') FB.nav.move(key);
  });

  /** appelé par l'application Android */
  FB.back = () => FB.ui.back();
  FB.onPlayerClosed = (entries) => FB.ui.onPlayed(entries);

  FB.app = { openSettings, load, start };
  start();
})();
