/* node --test tests/unit.test.js — sans dépendance. Tous les noms sont des exemples. */
'use strict';
const test = require('node:test');
const assert = require('assert');

require('../web/js/names.js');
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
    'Coup de Tête': ['Coup de Tête', null],
    'The French Story (2021)': ['The French Story', 2021],
    'Ville 2099': ['Ville 2099', null],
    '1917 (2019)': ['1917', 2019],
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

test('TMDB : on ne retient qu’un résultat qui correspond', () => {
  const results = [{ title: 'Autre chose', release_date: '2001-01-01' }, { title: 'Titre', release_date: '2020-05-01' }];
  assert.strictEqual(metadata.choose(results, 'Titre', 2020), results[1]);
  assert.strictEqual(metadata.choose(results, 'Introuvable', null), null);
});
