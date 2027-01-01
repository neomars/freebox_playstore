/* Faux partage Freebox et faux TMDB pour les essais sur ordinateur : node tests/mock-server.js
   puis ouvrir http://localhost:8123/ et saisir « localhost », « DEMO », port 8123.
   La page de partage reprend la mise en page de celle de Freebox OS, avec un contenu entièrement inventé. */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const WEB = path.join(__dirname, '..', 'web');

function crc(buf) {
  let c = ~0;
  for (const b of buf) { c ^= b; for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
  return ~c >>> 0;
}
/** petite image unie en dégradé, pour jouer les jaquettes et les photos */
function png(w, h, [r, g, b]) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = y * (w * 3 + 1) + 1 + x * 3;
    const k = 1 - y / h / 1.4;
    raw[o] = r * k; raw[o + 1] = g * k; raw[o + 2] = b * k;
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const NFO = '<?xml version="1.0" encoding="UTF-8"?><movie><title>Le Phare oublié</title><year>2021</year><plot>Une gardienne de phare découvre que la lumière appelle autre chose que des bateaux.</plot><genre>Mystère</genre><genre>Drame</genre></movie>';

/* contenu inventé : { nom: sous-dossier } ou { nom: taille } */
const TREE = {
  'Nuit.Polaire.2023.MULTi.VFF.1080p.WEB.H265-DEMO': { 'Nuit.Polaire.2023.MULTi.VFF.1080p.WEB.H265-DEMO.mkv': '4,2 Go', 'Sample.mkv': '30 Mo', 'Nuit.Polaire.2023.fr.srt': '80 Ko' },
  'Le Phare oublié': { 'phare.mp4': '1,4 Go', 'phare.nfo': '1 Ko', 'poster.png': '40 Ko' },
  'Les.Arpenteurs.S01.MULTi.1080p.WEB.H265-DEMO': { 'Les.Arpenteurs.S01E01.mkv': '900 Mo', 'Les.Arpenteurs.S01E02.mkv': '910 Mo' },
  'Les.Arpenteurs.S02E01.MULTi.1080p.WEBRip.AV1-DEMO': { 'Les.Arpenteurs.S02E01.MULTi.1080p.WEBRip.AV1-DEMO.mkv': '700 Mo' },
  Musique: { "Fanfare d'été": { '01 - Ouverture.mp3': '5 Mo', '02 - Marée haute.mp3': '6 Mo', 'cover.png': '40 Ko' } },
  Vacances: { 'IMG_0001.png': '2 Mo', 'plage à midi.png': '3 Mo', 'VID_20240801_120000.mp4': '120 Mo', 'repetition_chorale.mov': '15 Mo' },
  'Veilleurs Saga 2001-2004 BR': { 'Veilleurs.2001.1080p.mkv': '2 Go', 'Veilleurs.2.2004.1080p.mkv': '2,1 Go' },
  'Nuit.Polaire.2023.MULTi.2160p.4K Light.HDR.x265-DEMO.mkv': '12,4 Go',
  "Quai d'en face (2019).mp4": '800 Mo',
  'Notice lave-linge.pdf': '300 Ko',
  'A lire.txt': '1 Ko',
};

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
/* comme Freebox OS : liens relatifs « ./ », un lien sur l'icône et un sur le nom, ligne d'en-tête sans thead */
function listing(node, where) {
  const rows = Object.entries(node).map(([name, v]) => {
    const folder = typeof v === 'object';
    const href = esc('./' + encodeURIComponent(name) + (folder ? '/' : ''));
    return '<tr>\n<td><a href="' + href + '"><div class="file-icon-sprite-default file-icon-' + (folder ? 'inode file-icon-inode_directory' : 'video') + '"></div></a></td>\n'
      + '<td><a href="' + href + '">' + esc(name) + '</a></td>\n<td style="text-align: right;">' + (folder ? '' : v) + '</td>\n'
      + '<td style="text-align: center;">08/03/2024 08:48:16</td>\n</tr>';
  });
  const title = 'Contenu de ' + esc(where);
  return '<!doctype html><html lang="fr"><head><meta http-equiv="Content-Type" content="text/html; charset=UTF-8" /><title>Freebox OS :: ' + title + '</title></head>'
    + '<body class="login"><div id="content"><div class="fbxos-logo freeboxos"></div><div id="login-form"><div id="fsContent">\n<h1>' + title + '</h1>\n<table>\n'
    + '<tr style="border: 1px solid black;"><th style="width: 20px;"></th><th>Nom</th><th>Taille</th><th>Date de modification</th></tr>\n' + rows.join('\n')
    + '\n</table></div></div>\n<div class="infos"><a href="https://www.free.fr/freebox/" target="_blank">Partagé sur ma Freebox</a></div></div></body></html>';
}

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');

const TMDB = {
  '/search/movie': (q) => (/nuit polaire/i.test(q.get('query'))
    ? { results: [{ title: 'Nuit polaire', original_title: 'Nuit polaire', release_date: '2023-11-02', overview: 'Une expédition perd le soleil, puis la boussole.', genre_ids: [12, 53], poster_path: '/nuit.png', backdrop_path: '/nuit-fond.png' }] }
    : { results: [] }),
  '/search/tv': (q) => (/arpenteurs/i.test(q.get('query'))
    ? { results: [{ name: 'Les Arpenteurs', original_name: 'Les Arpenteurs', first_air_date: '2022-01-10', overview: 'Trois géomètres cartographient une vallée qui change.', genre_ids: [18], poster_path: '/arp.png' }] }
    : { results: [] }),
  '/genre/movie/list': () => ({ genres: [{ id: 12, name: 'Aventure' }, { id: 53, name: 'Thriller' }] }),
  '/genre/tv/list': () => ({ genres: [{ id: 18, name: 'Drame' }] }),
};

function handler(req, res) {
  const u = new URL(req.url, 'http://localhost');
  const send = (status, type, body) => { res.writeHead(status, { 'Content-Type': type }); res.end(body); };

  if (u.pathname.startsWith('/tmdb/3/')) {
    const f = TMDB[u.pathname.slice('/tmdb/3'.length)];
    return f ? send(200, 'application/json', JSON.stringify(f(u.searchParams))) : send(404, 'text/plain', 'absent');
  }
  if (u.pathname.startsWith('/tmdb/img/')) return send(200, 'image/png', png(160, 240, [40 + u.pathname.length * 5, 90, 160]));

  if (u.pathname.startsWith('/share/')) {
    const parts = u.pathname.split('/').filter(Boolean).slice(1).map(decodeURIComponent);
    if (parts.shift() !== 'DEMO') return send(404, 'text/plain', 'partage inconnu');
    let node = TREE;
    for (const p of parts) node = node && Object.prototype.hasOwnProperty.call(node, p) ? node[p] : undefined;
    if (node === undefined) return send(404, 'text/plain', 'absent');
    if (typeof node === 'object') return send(200, 'text/html; charset=utf-8', listing(node, '/' + parts.join('/')));
    const name = parts[parts.length - 1];
    if (name.endsWith('.nfo')) return send(200, 'application/octet-stream', NFO);
    if (name.endsWith('.png')) return send(200, 'image/png', png(320, 200, [60 + name.length * 9, 110, 90]));
    if (name.endsWith('.pdf')) return send(200, 'application/pdf', PDF);
    return send(200, 'application/octet-stream', 'demo');
  }

  const file = path.normalize(path.join(WEB, u.pathname === '/' ? 'index.html' : u.pathname));
  if (!file.startsWith(WEB + path.sep) || !fs.existsSync(file)) return send(404, 'text/plain', 'absent');
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css' };
  return send(200, types[path.extname(file)] || 'application/octet-stream', fs.readFileSync(file));
}

const start = (port) => new Promise((resolve) => { const s = http.createServer(handler); s.listen(port, '127.0.0.1', () => resolve(s)); });
module.exports = { start, png };
if (require.main === module) start(8123).then(() => console.log('http://localhost:8123/ — Freebox « localhost », partage « DEMO », port 8123'));
