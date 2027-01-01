/* node --test tests/unit.test.js — sans dépendance. Tous les noms sont des exemples. */
'use strict';
const test = require('node:test');
const assert = require('assert');

require('../web/js/names.js');
const display = require('../web/js/display.js');
const freebox = require('../web/js/freebox.js');
const library = require('../web/js/library.js');
const metadata = require('../web/js/metadata.js');
const names = globalThis.FB.names;

test('adresse : nom de Freebox, code et port', () => {
  assert.strictEqual(freebox.address('mafreebox', 'AbCd1234', '12345').url, 'https://mafreebox.freeboxos.fr:12345/share/AbCd1234/');
  assert.strictEqual(freebox.address('MaFreebox:12345', 'AbCd1234', '').url, 'https://mafreebox.freeboxos.fr:12345/share/AbCd1234/');
  assert.strictEqual(freebox.address('exemple.fbxos.fr', 'AbCd1234', '').url, 'https://exemple.fbxos.fr/share/AbCd1234/');
});

test('adresse : un lien complet collé dans un champ', () => {
  const a = freebox.address('', 'https://mafreebox.freeboxos.fr:12345/share/AbCd1234/', '');
  assert.deepStrictEqual([a.host, a.port, a.token], ['mafreebox.freeboxos.fr', '12345', 'AbCd1234']);
});

test('adresse : saisies refusées', () => {
  assert.throws(() => freebox.address('', 'AbCd', ''), /Freebox/);
  assert.throws(() => freebox.address('mafreebox', 'a/b', ''), /code/);
  assert.throws(() => freebox.address('mafreebox', 'AbCd', '99999'), /port/);
});

test('titres de films tirés de noms techniques', () => {
  const cases = {
    'Titre.Du.Film.2023.MULTi.VFF.1080p.WEB.H265-GRP': ['Titre Du Film', 2023],
    'Titre.2018.FRENCH.BRRip.XviD.AC3-GRP': ['Titre', 2018],
    'titre.and.a.subtitle.(1994).1cd.(1234567)': ['titre and a subtitle', 1994],
    'Pluie d’Été': ['Pluie d’Été', null],
    'The French Story (2021)': ['The French Story', 2021],
    'Ville 2099': ['Ville 2099', null],
    '1917 (2019)': ['1917', 2019],
    'Titre.Long.3.2023.MULTI.VFF.2160p.4K Light.HDR.x265-GRP': ['Titre Long 3', 2023],
    'First.Step.2018.IMAX.TRUEFRENCH.1080p.BluRay HDLight.x264-GRP': ['First Step', 2018],
    'Rendez-vous in L.A. (1985)': ['Rendez-vous in L.A.', 1985],
    'Site.com (2017)': ['Site.com', 2017],
  };
  for (const [name, [title, year]] of Object.entries(cases)) {
    const got = names.parseVideo(name + '.mkv');
    assert.deepStrictEqual([got.title, got.year], [title, year], name);
  }
});

test('séries : épisodes dans le nom ou dans les dossiers', () => {
  const ep = (name, dirs, alone) => { const r = names.parseVideo(name, dirs, alone); return [r.title, r.season, r.episode]; };
  assert.deepStrictEqual(ep('La.Serie.S02E05.MULTi.1080p.AV1-GRP.mkv'), ['La Serie', 2, 5]);
  assert.deepStrictEqual(ep('E03.mkv', ['La.Serie.2099.S01.MULTi.1080p.WEB-GRP']), ['La Serie 2099', 1, 3]);
  assert.deepStrictEqual(ep('02 - Le retour.avi', ['La Serie Saison 8 Final']), ['La Serie', 8, 2]);
  assert.deepStrictEqual(ep('01.mkv', ['La Serie', 'Saison 3']), ['La Serie', 3, 1]);
  assert.deepStrictEqual(ep('video.mkv', ['La.Serie.S02E07.1080p-GRP'], true), ['La Serie', 2, 7]);
});

test('bibliothèque : un dossier par film, jaquette, sous-titres, extrait ignoré', () => {
  const file = (folders, name) => ({ folders, name, url: 'https://x/' + folders.concat(name).join('/'), size: '' });
  const dir = ['Action', 'Titre.2020.1080p-GRP'];
  const items = library.build([
    file(dir, 'abc.mkv'), file(dir, 'Sample.mkv'), file(dir, 'poster.jpg'), file(dir, 'abc.fr.srt'),
    file([], 'notice.pdf'), file(['Photos'], 'plage.jpg'),
  ]);
  const movie = items.find((i) => i.kind === 'movie');
  assert.deepStrictEqual([movie.title, movie.year, movie.theme], ['Titre', 2020, 'Action']);
  assert.match(movie.poster, /poster\.jpg$/);
  assert.strictEqual(movie.files[0].subs[0].lang, 'fr');
  assert.deepStrictEqual(items.map((i) => i.kind).sort(), ['movie', 'pdf', 'photo']);
  assert.deepStrictEqual(library.search(items, 'ACTION titre').map((i) => i.title), ['Titre']);
});

test('vidéos personnelles : ni les films datés, ni l’inverse', () => {
  for (const name of ['IMG_1234.mov', '20240801_120000.mp4', '2024-08-01 anniversaire.mp4', 'repetition_chorale.mov']) assert.ok(names.isPersonal(name), name);
  for (const name of ['2022-06-08_Un-Film-Special---EDITION-4K-VOSTFR.mkv', 'Vieux.Film.1999.mov', 'Titre.mkv']) assert.ok(!names.isPersonal(name), name);
  assert.strictEqual(names.cleanTitle('2022-06-08_Un-Film-Special---EDITION-4K-VOSTFR').title, 'Un Film Special EDITION');
});

test('versions d’un même film réunies, sagas rangées ensemble', () => {
  const file = (folders, name) => ({ folders, name, url: 'https://x/' + folders.concat(name).join('/'), size: '' });
  const items = library.build([
    file([], 'Titre.2020.2160p.HDR.MULTi.mkv'), file([], 'Titre.2020.1080p.MULTi.mkv'), file([], 'Titre.1990.mkv'),
    file(['Titre Saga 2008-2012 BR'], 'Titre.2008.mkv'), file(['Le.Heros.Complete.Collection.1987.1998.MULTi'], 'Heros.1987.mkv'),
  ]);
  const twice = items.find((i) => i.title === 'Titre' && i.year === 2020);
  assert.deepStrictEqual(twice.files.map((f) => names.quality(f.name)), ['1080p · MULTI', '4K · HDR · MULTI']);
  assert.strictEqual(items.length, 4);
  assert.deepStrictEqual(library.themes(items.find((i) => i.year === 2008)), ['Titre Saga']);
  assert.deepStrictEqual(library.themes(items.find((i) => i.year === 1987)), ['Le Heros Complete Collection']);
  assert.strictEqual(names.sagaName('Titre Original Trilogy (1977-83) BD'), 'Titre Original Trilogy');
  assert.strictEqual(names.sagaName('Action'), '');
});

test('écran : la version proposée d’abord et les avertissements', () => {
  const files = ['T.2020.720p.mkv', 'T.2020.1080p.x264.mkv', 'T.2020.2160p.x265.mkv', 'T.2020.2160p.HDR.x265.mkv', 'T.2020.mkv'];
  const order = (screen) => { display.set(screen); return files.slice().sort(display.compare); };
  const video = { avc: 2160, hevc: 2160, av1: 0 };
  assert.deepStrictEqual(order({ width: 3840, height: 2160, hdr: ['hdr10'], video }), [files[3], files[2], files[1], files[0], files[4]]);
  assert.strictEqual(order({ width: 3840, height: 2160, hdr: [], video })[0], files[2]);
  assert.deepStrictEqual(order({ width: 1920, height: 1080, hdr: [], video }), [files[1], files[0], files[4], files[2], files[3]]);
  assert.strictEqual(order({ width: 1280, height: 720, hdr: null, video: null })[0], files[0]);

  // télé 4K, mais appareil limité au 1080p
  assert.strictEqual(order({ width: 3840, height: 2160, hdr: null, video: { avc: 1080, hevc: 1080, av1: 0 } })[0], files[1]);
  assert.match(display.problem(files[2]), /la 4K/);
  assert.match(display.problem('T.1080p.AV1.mkv'), /l’AV1/);
  assert.strictEqual(display.problem(files[1]), '');
  display.set({ width: 1920, height: 1080, hdr: null, video: null });
  assert.strictEqual(display.problem(files[2]), '');
});

test('TMDB : on ne retient qu’un résultat qui correspond', () => {
  const results = [{ title: 'Autre chose', release_date: '2001-01-01' }, { title: 'Titre', release_date: '2020-05-01' }];
  assert.strictEqual(metadata.choose(results, 'Titre', 2020), results[1]);
  assert.strictEqual(metadata.choose(results, 'Introuvable', null), null);
});
