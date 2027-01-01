/* Transforme la liste des fichiers en fiches : films, séries, vidéos, albums, photos, documents. */
(function (root) {
  'use strict';
  const FB = root.FB || (root.FB = {});

  const GENERIC = /^(films?|movies?|videos?|series?|tv|musiques?|music|photos?|images?|pictures?|documents?|pdf|partage|share|telechargements?|downloads?)$/;
  const SUB_DIRS = /^(subs?|subtitles?|sous titres?)$/;
  const byName = (a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true, sensitivity: 'base' });

  function build(files) {
    const N = FB.names;
    const dirs = new Map();
    for (const f of files) {
      const type = f.type || N.typeOf(f.name);
      if (!type) continue;
      const key = f.folders.join('/');
      if (!dirs.has(key)) dirs.set(key, { folders: f.folders, video: [], audio: [], image: [], pdf: [], subtitle: [], nfo: [] });
      dirs.get(key)[type].push(f);
    }

    const items = [];
    const series = new Map();
    const covers = new Set();   // images utilisées comme jaquettes : elles ne sont pas rangées dans les photos

    const key = (f) => N.norm(N.baseOf(f.name));
    const pick = (list, wanted) => {
      for (const w of wanted) {
        const found = list.find((f) => key(f) === w);
        if (found) { covers.add(found.url); return found.url; }
      }
      return '';
    };

    /** thème tiré des dossiers : le dernier dossier qui ne répète pas le titre et n'est pas un nom passe-partout */
    const themeOf = (folders, title) => {
      const t = N.norm(title);
      for (let i = folders.length - 1; i >= 0; i--) {
        const n = N.norm(folders[i]);
        if (!n || N.looksLikeRelease(folders[i]) || N.sagaName(folders[i]) || SUB_DIRS.test(n) || GENERIC.test(n)) continue;
        if (t && (n.includes(t) || t.includes(n))) continue;
        return folders[i];
      }
      return '';
    };

    const sagaOf = (folders) => {
      for (let i = folders.length - 1; i >= 0; i--) { const saga = N.sagaName(folders[i]); if (saga) return saga; }
      return '';
    };

    const subtitlesFor = (dir, dirKey, video, only) => {
      let subs = dir.subtitle.slice();
      for (const [k, d] of dirs) {
        const last = d.folders[d.folders.length - 1];
        if (d.folders.length === dir.folders.length + 1 && k.startsWith(dirKey) && SUB_DIRS.test(N.norm(last))) subs = subs.concat(d.subtitle);
      }
      const base = key(video);
      return subs.filter((s) => only || key(s) === base || key(s).startsWith(base + ' ')).sort(byName)
        .map((s) => ({ url: s.url, name: s.name, lang: langOf(s.name) }));
    };

    for (const [dirKey, dir] of dirs) {
      // les extraits (« sample ») livrés avec un film ne sont pas des films
      const full = dir.video.filter((v) => !/(^|[ ._-])sample([ ._-]|$)/i.test(N.baseOf(v.name)));
      const videos = full.length ? full : dir.video;
      const only = videos.length === 1;
      for (const v of videos.slice().sort(byName)) {
        const base = key(v);
        const info = N.parseVideo(v.name, dir.folders, only);
        const file = { url: v.url, name: v.name, size: v.size, date: v.date || 0, subs: subtitlesFor(dir, dirKey, v, only) };
        const nfo = dir.nfo.find((f) => key(f) === base) || (only ? dir.nfo[0] : null);
        const poster = pick(dir.image, [base, base + ' poster'].concat(only ? ['poster', 'folder', 'cover', 'affiche', 'jaquette'] : []));
        const backdrop = pick(dir.image, [base + ' fanart', base + ' backdrop'].concat(only ? ['fanart', 'backdrop'] : []));

        if (info.episode !== null) {
          const id = 'series:' + N.norm(info.title);
          let s = series.get(id);
          if (!s) {
            s = newItem('series', id, info.title, info.year, themeOf(dir.folders, info.title));
            series.set(id, s);
            items.push(s);
          }
          file.season = info.season;
          file.episode = info.episode;
          file.title = 'S' + pad(info.season) + ' · É' + pad(info.episode);
          s.files.push(file);
          if (!s.year) s.year = info.year;
          // affiche de la série : dans le dossier de l'épisode ou dans celui de la série, au-dessus
          for (let depth = dir.folders.length; depth > 0 && !s.poster; depth--) {
            const d = dirs.get(dir.folders.slice(0, depth).join('/'));
            if (d) s.poster = pick(d.image, ['poster', 'folder', 'cover', 'affiche', 'jaquette']);
            if (d && !s.backdrop) s.backdrop = pick(d.image, ['fanart', 'backdrop']);
            if (d && !s.nfo) { const n = d.nfo.find((f) => key(f) === 'tvshow'); if (n) s.nfo = n.url; }
          }
          continue;
        }
        const personal = N.isPersonal(v.name);
        const title = personal ? N.baseOf(v.name) : info.title;
        const item = newItem(personal ? 'video' : 'movie', 'video:' + v.url, title, personal ? null : info.year, themeOf(dir.folders, title));
        if (!personal) item.saga = sagaOf(dir.folders);
        item.poster = poster;
        item.backdrop = backdrop;
        item.nfo = nfo ? nfo.url : '';
        item.files.push(file);
        items.push(item);
      }

      if (dir.audio.length) {
        const folder = dir.folders[dir.folders.length - 1] || 'Musique';
        const album = newItem('album', 'album:' + dirKey, folder, null, themeOf(dir.folders.slice(0, -1), folder));
        const cover = pick(dir.image, ['cover', 'folder', 'front', 'albumart', 'pochette']) || (dir.image.length === 1 && !dir.video.length ? dir.image[0].url : '');
        if (cover) covers.add(cover);
        album.poster = cover;
        album.files = dir.audio.slice().sort(byName).map((a) => ({ url: a.url, name: a.name, title: N.baseOf(a.name), size: a.size, date: a.date || 0, subs: [] }));
        items.push(album);
      }

      for (const p of dir.pdf.slice().sort(byName)) {
        const doc = newItem('pdf', 'pdf:' + p.url, N.baseOf(p.name), null, themeOf(dir.folders, ''));
        doc.files.push({ url: p.url, name: p.name, size: p.size, date: p.date || 0, subs: [] });
        items.push(doc);
      }
    }

    for (const [, dir] of dirs) {
      for (const p of dir.image.slice().sort(byName)) {
        if (covers.has(p.url)) continue;
        const folder = dir.folders[dir.folders.length - 1] || '';
        const photo = newItem('photo', 'photo:' + p.url, N.baseOf(p.name), null, folder);
        photo.poster = p.url;
        photo.files.push({ url: p.url, name: p.name, size: p.size, date: p.date || 0, subs: [] });
        items.push(photo);
      }
    }

    for (const s of series.values()) s.files.sort((a, b) => a.season - b.season || a.episode - b.episode);
    for (const it of items) it.added = it.files.reduce((max, f) => Math.max(max, f.date || 0), 0);
    items.sort((a, b) => a.title.localeCompare(b.title, 'fr', { numeric: true, sensitivity: 'base' }));
    return merge(items);
  }

  /* version proposée d'abord : celle que toutes les Fire TV savent lire */
  const RANK = { '1080p': 0, '720p': 1, '4K': 3 };
  const rank = (f) => { const r = RANK[FB.names.quality(f.name).split(' · ')[0]]; return r === undefined ? 2 : r; };

  /** plusieurs fichiers d'un même film (même titre, même année) : une seule fiche, les versions au choix */
  function merge(items) {
    const movies = new Map();
    return items.filter((item) => {
      if (item.kind !== 'movie' || !item.year) return true;
      const id = FB.names.norm(item.title) + '|' + item.year;
      const first = movies.get(id);
      if (!first) { movies.set(id, item); return true; }
      first.files = first.files.concat(item.files).sort((a, b) => rank(a) - rank(b) || byName(a, b));
      for (const k of ['theme', 'saga', 'summary', 'poster', 'backdrop', 'nfo']) if (!first[k]) first[k] = item[k];
      if (!first.genres.length) first.genres = item.genres;
      first.added = Math.max(first.added, item.added);
      return false;
    });
  }

  const pad = (n) => (n < 10 ? '0' : '') + n;

  function newItem(kind, id, title, year, theme) {
    return { id, kind, title, year: year || null, theme: theme || '', saga: '', genres: [], summary: '', poster: '', backdrop: '', nfo: '', added: 0, files: [] };
  }

  function langOf(name) {
    const words = FB.names.norm(FB.names.baseOf(name)).split(' ');
    const last = words.slice(-3);
    if (last.some((w) => /^(fr|fre|fra|french|francais|vf|vff)$/.test(w))) return 'fr';
    if (last.some((w) => /^(en|eng|english|anglais)$/.test(w))) return 'en';
    return '';
  }

  /** thèmes d'une fiche : la saga, puis les genres trouvés, sinon le dossier */
  const themes = (item) => {
    const list = item.genres.length ? item.genres : item.theme ? [item.theme] : [];
    return item.saga ? [item.saga].concat(list.filter((t) => t !== item.saga)) : list;
  };

  /** recherche sans accents ; tous les mots tapés doivent se trouver dans la fiche */
  function search(items, query) {
    const words = FB.names.norm(query).split(' ').filter(Boolean);
    if (!words.length) return [];
    const hits = [];
    for (const it of items) {
      const title = FB.names.norm(it.title);
      const all = FB.names.norm([it.title, it.year, themes(it).join(' '), it.theme, it.summary, it.files.map((f) => f.name).join(' ')].join(' '));
      if (words.every((w) => all.includes(w))) hits.push({ it, rank: words.every((w) => title.includes(w)) ? 0 : 1 });
    }
    return hits.sort((a, b) => a.rank - b.rank).map((h) => h.it);
  }

  FB.library = { build, merge, themes, search };
  if (typeof module !== 'undefined' && module.exports) module.exports = FB.library;
})(typeof window !== 'undefined' ? window : globalThis);
