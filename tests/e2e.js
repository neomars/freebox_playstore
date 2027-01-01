/* Parcours complet dans un navigateur (Playwright), au clavier comme à la télécommande, sur le faux partage.
   node tests/e2e.js [dossier des captures d'écran] */
'use strict';
const assert = require('assert');
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const { start } = require('./mock-server');

const shots = process.argv[2];

(async () => {
  const server = await start(0);
  const port = String(server.address().port);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: shots ? 2 : 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const television = (width, height, hdr) => ({ width, height, hdr, video: { avc: 2160, hevc: 2160, av1: 0 } });
  const prepare = (p, screenInfo) => p.addInitScript((s) => { window.FB_TEST = { tmdbBase: '/tmdb/3', imageBase: '/tmdb/img', screen: s }; }, screenInfo);
  await prepare(page, television(1920, 1080, []));

  const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.waitForTimeout(400); await page.screenshot({ path: path.join(shots, name + '.png') }); } };
  const key = async (k, n = 1) => { for (let i = 0; i < n; i++) await page.keyboard.press(k); };
  const focused = () => page.evaluate(() => { const e = document.activeElement; return e.title || e.textContent.trim() || e.id; });
  const screen = () => page.evaluate(() => document.querySelector('.screen:not([hidden])').id);
  const rows = () => page.$$eval('#rows .row h2', (l) => l.map((e) => e.textContent));

  await page.goto('http://127.0.0.1:' + port + '/');
  assert.strictEqual(await screen(), 'setup');
  await page.fill('#fFreebox', '127.0.0.1');
  await page.fill('#fShare', 'FAUX');
  await page.fill('#fPort', port);
  await page.click('#connect');
  await page.waitForSelector('#loadingTitle:has-text("Connexion impossible")');
  assert.match(await page.textContent('#loadingText'), /introuvable/);
  errors.length = 0;   // le navigateur signale lui-même le 404 attendu

  await page.click('#edit');
  await page.fill('#fShare', 'DEMO');
  await page.fill('#fKey', 'cle-de-demonstration');
  await shot('1-connexion');
  await page.click('#connect');
  await page.waitForSelector('#rows .row h2:has-text("Drame")');
  const titles = await rows();
  for (const t of ['Ajouts récents', 'Films', 'Séries', 'Drame', 'Veilleurs Saga', 'Vidéos', 'Musique', 'Photos', 'Documents']) assert.ok(titles.includes(t), 'rangée absente : ' + t + ' / ' + titles);

  const items = await page.evaluate(() => FB.ui.items().map((i) => [i.kind, i.title, i.files.length]));
  assert.deepStrictEqual(items.filter((i) => i[0] === 'movie').map((i) => i[1]),
    ['Le Phare oublié', 'Nuit polaire', 'Quai d\'en face', 'Veilleurs', 'Veilleurs 2']);
  assert.deepStrictEqual(items.filter((i) => i[0] === 'series'), [['series', 'Les Arpenteurs', 3]]);
  assert.deepStrictEqual(items.filter((i) => i[0] === 'photo').map((i) => i[1]).sort(), ['IMG_0001', 'plage à midi']);
  assert.strictEqual(items.filter((i) => i[0] === 'video').length, 2);
  assert.strictEqual(items.filter((i) => i[0] === 'pdf').length, 1);
  const night = await page.evaluate(() => FB.ui.items().find((i) => i.title === 'Nuit polaire'));
  assert.deepStrictEqual(night.genres, ['Aventure', 'Thriller']);
  assert.deepStrictEqual(night.files.map((f) => f.size), ['4,2 Go', '12,4 Go']);   // deux versions, la 1080p d'abord
  assert.strictEqual(night.files[0].subs.length, 1);
  assert.strictEqual(night.files[0].subs[0].lang, 'fr');

  // télécommande : descendre jusqu'à la rangée « Films », aller à droite, ouvrir la fiche
  const rowOf = () => page.evaluate(() => { const r = document.activeElement.closest('.row'); return r ? r.dataset.key : ''; });
  for (let i = 0; i < 6 && (await rowOf()) !== 'Films'; i++) await key('ArrowDown');
  assert.strictEqual(await rowOf(), 'Films');
  await key('ArrowLeft', 5);
  assert.strictEqual(await focused(), 'Le Phare oublié');
  await page.waitForFunction(() => document.getElementById('heroTitle').textContent === 'Le Phare oublié');
  assert.match(await page.textContent('#heroText'), /gardienne de phare/);
  await shot('2-accueil');
  await key('ArrowRight');
  assert.strictEqual(await focused(), 'Nuit polaire');
  await key('Enter');
  assert.strictEqual(await screen(), 'details');
  assert.match(await page.textContent('#detailsText'), /boussole/);
  assert.deepStrictEqual(await page.$$eval('#episodes .n', (l) => l.map((e) => e.textContent)), ['1080p · MULTI', '4K · HDR · MULTI']);
  await shot('3-fiche');
  await key('Escape');
  assert.strictEqual(await screen(), 'home');
  assert.strictEqual(await focused(), 'Nuit polaire');

  // reprise de lecture
  await page.evaluate(() => FB.onPlayerClosed([{ url: FB.ui.items().find((i) => i.title === 'Nuit polaire').files[0].url, position: 600000, duration: 5400000 }]));
  assert.ok((await rows()).includes('Reprendre la lecture'));
  assert.strictEqual(await focused(), 'Nuit polaire');
  await key('Enter');
  assert.match(await page.textContent('#detailsActions'), /Reprendre à 10 min/);
  await key('Escape');

  // série
  await page.click('#topbar button:has-text("Séries")');
  await key('Enter');
  assert.strictEqual(await screen(), 'details');
  assert.strictEqual(await page.$$eval('#episodes button', (l) => l.length), 3);
  await key('ArrowDown', 2);
  assert.match(await focused(), /S01 · É02/);
  await shot('4-serie');
  await key('Escape');
  await key('Escape');   // de l'onglet Séries à l'accueil
  assert.strictEqual(await page.textContent('#topbar button.on'), 'Accueil');

  // recherche avec le clavier à l'écran puis au clavier, sans accents
  await page.click('#topbar button:has-text("Rechercher")');
  assert.strictEqual(await focused(), 'a');
  await key('Enter');
  assert.strictEqual(await page.textContent('#query'), 'a');
  await key('Backspace');
  await page.keyboard.type('oublie');
  assert.strictEqual(await page.$$eval('#results .card', (l) => l.length), 1);
  await page.click('#keys button:has-text("Effacer")');
  await page.keyboard.type('thriller');
  assert.strictEqual(await page.textContent('#results .card .label'), 'Nuit polaire');
  await shot('5-recherche');
  await key('ArrowRight', 6);
  assert.strictEqual(await focused(), 'Nuit polaire');
  await key('Escape');

  // photos
  await page.click('#topbar button:has-text("Photos")');
  await key('Enter');
  assert.strictEqual(await screen(), 'viewer');
  const first = await page.textContent('#photoCaption');
  await key('ArrowRight');
  assert.notStrictEqual(await page.textContent('#photoCaption'), first);
  await key('Escape');
  assert.strictEqual(await screen(), 'home');

  // réglages, puis relance : la bibliothèque mémorisée revient sans repasser par la connexion
  await page.click('#topbar button:has-text("Réglages")');
  assert.match(await page.textContent('#libraryInfo'), /5 films, 1 série/);
  await page.reload();
  await page.waitForSelector('#rows .card');
  assert.strictEqual(await screen(), 'home');

  // le lecteur ne doit pas enchaîner les versions d'un film
  await key('Escape');
  await page.evaluate(() => { window.played = []; const play = FB.platform.play; FB.platform.play = (list) => { window.played.push(list); FB.platform.play = play; }; });
  await page.click('#rows .card[title="Nuit polaire"]');
  await key('Enter');
  assert.deepStrictEqual(await page.evaluate(() => window.played[0].items.map((i) => i.title)), ['Nuit polaire']);
  await key('Escape');

  // un titre qui ressemble à une taille ne remplace pas celle de la colonne
  assert.strictEqual(await page.evaluate(() => FB.freebox.parseListing('<table><tr><td><a href="./Les%202%20o.mkv"><div></div></a></td>'
    + '<td><a href="./Les%202%20o.mkv">Les 2 o.mkv</a></td><td>1,5 Go</td></tr></table>', location.origin + '/share/X/', location.origin + '/share/X/')[0].size), '1,5 Go');

  // autre forme de page possible : des liens en « ?chemin=… », un fil d'Ariane et des en-têtes de tri
  const listed = await page.evaluate(() => {
    const html = '<a href="/">Freebox OS</a><a href="?sort=name">Tri</a><table><thead><tr><th><a href="?x=1">Nom</a></th></tr></thead>'
      + '<tr><td><a href="?chemin=Dossier">Dossier</a></td><td></td><td>08/03/2024<br>08:48:16</td></tr>'
      + '<tr><td><a href="film.mkv">film.mkv</a></td><td>1,5 Go</td></tr></table>';
    return FB.freebox.parseListing(html, location.origin + '/share/X/', location.origin + '/share/X/').map((e) => [e.name, e.size, e.maybeFolder, e.date > 0]);
  });
  assert.deepStrictEqual(listed, [['Dossier', '', true, true], ['film.mkv', '1,5 Go', false, false]]);

  assert.deepStrictEqual(errors, []);

  // télé 4K HDR : la version 4K passe devant, et les réglages disent ce qui a été détecté
  const uhd = await (await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: shots ? 2 : 1 })).newPage();
  uhd.on('pageerror', (e) => errors.push(e.message));
  await prepare(uhd, television(3840, 2160, ['hdr10', 'dv']));
  await uhd.goto('http://127.0.0.1:' + port + '/');
  await uhd.fill('#fFreebox', '127.0.0.1');
  await uhd.fill('#fShare', 'DEMO');
  await uhd.fill('#fPort', port);
  await uhd.click('#connect');
  await uhd.waitForSelector('#rows .card');
  const versions = await uhd.evaluate(() => FB.ui.items().find((i) => i.files.length > 1 && i.kind === 'movie').files.map((f) => f.size));
  assert.deepStrictEqual(versions, ['12,4 Go', '4,2 Go']);
  await uhd.click('#topbar button:has-text("Réglages")');
  assert.match(await uhd.textContent('#screenInfo'), /3840 × 2160 \(4K\) · HDR10, Dolby Vision[\s\S]*AV1 non[\s\S]*d’abord : 4K/);
  if (shots) await uhd.screenshot({ path: path.join(shots, '6-reglages-4k.png') });

  // l'interface garde la même mise en page, agrandie, quelle que soit la définition de l'écran
  for (const [width, height] of [[1280, 720], [1920, 1080], [3840, 2160]]) {
    const tv = await (await browser.newContext({ viewport: { width, height }, isMobile: true })).newPage();
    await tv.goto('http://127.0.0.1:' + port + '/');
    const seen = await tv.evaluate(() => [window.innerWidth, window.innerHeight, Math.round(window.visualViewport.scale * 1000) / 1000]);
    assert.deepStrictEqual(seen, [960, 540, Math.round((width / 960) * 1000) / 1000], width + ' × ' + height);
  }

  assert.deepStrictEqual(errors, []);
  await browser.close();
  server.close();
  console.log('Parcours complet : OK');
})().catch((e) => { console.error(e); process.exit(1); });
