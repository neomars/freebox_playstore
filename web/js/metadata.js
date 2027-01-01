/* Jaquettes, résumés et thèmes : fichiers .nfo du partage d'abord, puis The Movie Database (TMDB) si une clé est donnée. */
(function (root) {
  'use strict';
  const FB = root.FB || (root.FB = {});
  const test = root.FB_TEST || {};
  const API = test.tmdbBase || 'https://api.themoviedb.org/3';
  const IMG = test.imageBase || 'https://image.tmdb.org/t/p';
  const CACHE = 'fb.meta';
  const RETRY_MISS = 7 * 24 * 3600 * 1000;

  /** fichier .nfo au format Kodi */
  function parseNfo(xml) {
    const doc = new DOMParser().parseFromString(String(xml || '').replace(/^\uFEFF/, '').trim(), 'text/xml');
    if (doc.getElementsByTagName('parsererror').length) return null;
    const top = doc.documentElement;
    if (!top || !/^(movie|tvshow|episodedetails)$/.test(top.tagName)) return null;
    const all = (tag) => Array.from(top.children).filter((c) => c.tagName === tag).map((c) => c.textContent.trim()).filter(Boolean);
    const one = (tag) => all(tag)[0] || '';
    const thumb = all('thumb').find((u) => /^https:\/\//i.test(u)) || '';
    return { title: one('title'), year: +one('year') || null, summary: one('plot') || one('outline'), genres: all('genre'), poster: thumb };
  }

  function score(result, wanted, year, first) {
    const N = FB.names;
    const q = N.norm(wanted);
    const titles = [result.title, result.original_title, result.name, result.original_name].map(N.norm).filter(Boolean);
    let s = 0;
    if (titles.indexOf(q) >= 0) s = 100;
    else if (titles.some((t) => (t.startsWith(q + ' ') || q.startsWith(t + ' ')))) s = 60;
    const y = +String(result.release_date || result.first_air_date || '').slice(0, 4) || null;
    if (year && y) {
      if (y === year) s += first ? 60 : 30;
      else if (Math.abs(y - year) === 1) s += 10;
      else s -= 50;
    }
    return s;
  }

  /** le résultat qui correspond vraiment au nom du fichier, ou rien : mieux vaut pas de jaquette qu'une mauvaise */
  function choose(results, title, year) {
    let best = null;
    let bestScore = 59;
    (results || []).forEach((r, i) => {
      const s = score(r, title, year, i === 0);
      if (s > bestScore) { best = r; bestScore = s; }
    });
    return best;
  }

  async function tmdb(key, path, params) {
    const q = new URLSearchParams(Object.assign({ language: 'fr-FR' }, params));
    const opts = {};
    if (/^eyJ/.test(key)) opts.headers = { Authorization: 'Bearer ' + key };   // jeton d'accès « v4 »
    else q.set('api_key', key);
    const res = await fetch(API + path + '?' + q.toString(), opts);
    if (!res.ok) { const e = new Error('TMDB ' + res.status); e.status = res.status; throw e; }
    return res.json();
  }

  const genreCache = {};
  async function genreNames(key, type) {
    if (!genreCache[type]) {
      const data = await tmdb(key, '/genre/' + type + '/list', {});
      genreCache[type] = new Map((data.genres || []).map((g) => [g.id, g.name]));
    }
    return genreCache[type];
  }

  async function lookup(key, item) {
    const type = item.kind === 'series' ? 'tv' : 'movie';
    const params = { query: item.title, include_adult: 'false' };
    if (item.year) params[type === 'tv' ? 'first_air_date_year' : 'primary_release_year'] = item.year;
    let data = await tmdb(key, '/search/' + type, params);
    if (!(data.results || []).length && item.year) data = await tmdb(key, '/search/' + type, { query: item.title, include_adult: 'false' });
    const r = choose(data.results, item.title, item.year);
    if (!r) return null;
    const genres = await genreNames(key, type);
    return {
      title: r.title || r.name || '',
      year: +String(r.release_date || r.first_air_date || '').slice(0, 4) || null,
      summary: r.overview || '',
      genres: (r.genre_ids || []).map((id) => genres.get(id)).filter(Boolean),
      poster: r.poster_path ? IMG + '/w342' + r.poster_path : '',
      backdrop: r.backdrop_path ? IMG + '/w1280' + r.backdrop_path : '',
    };
  }

  /** ce qui vient du partage (image posée à côté du film) l'emporte sur ce qui vient d'Internet */
  function apply(item, meta) {
    if (!meta) return;
    if (meta.title) item.title = meta.title;
    if (meta.year) item.year = meta.year;
    if (meta.summary && !item.summary) item.summary = meta.summary;
    if (meta.genres && meta.genres.length && !item.genres.length) item.genres = meta.genres;
    if (meta.poster && !item.poster) item.poster = meta.poster;
    if (meta.backdrop && !item.backdrop) item.backdrop = meta.backdrop;
  }

  /**
   * Complète les films et les séries.
   * opts : { key, fetchPage, storage, onItem(item) } — renvoie { found, error }.
   */
  async function enrich(items, opts) {
    const cache = opts.storage.get(CACHE) || {};
    const todo = items.filter((i) => i.kind === 'movie' || i.kind === 'series');
    let found = 0;
    let error = '';
    let next = 0;
    let stop = false;

    async function one(item) {
      let touched = false;
      const cacheKey = item.kind + '|' + FB.names.norm(item.title) + '|' + (item.year || '');
      if (item.nfo) {
        const res = await opts.fetchPage(item.nfo, true);
        const nfo = res.ok ? parseNfo(res.body) : null;
        if (nfo) { apply(item, nfo); touched = true; }
      }
      if (opts.key && !stop && !(item.poster && item.summary && item.genres.length)) {
        let meta = cache[cacheKey];
        if (!meta || (meta.none && Date.now() - meta.at > RETRY_MISS)) {
          meta = (await lookup(opts.key, item)) || { none: true, at: Date.now() };
          cache[cacheKey] = meta;
        }
        if (!meta.none) { apply(item, meta); touched = true; }
      }
      if (touched) { found++; if (opts.onItem) opts.onItem(item); }
    }

    async function worker() {
      while (next < todo.length) {
        const item = todo[next++];
        try { await one(item); } catch (e) {
          if (e.status === 401) { stop = true; error = 'La clé TMDB est refusée.'; }
          else if (!error) error = 'Les fiches de films ne sont pas toutes disponibles (TMDB injoignable).';
        }
      }
    }
    await Promise.all([worker(), worker(), worker(), worker()]);
    opts.storage.set(CACHE, cache);
    return { found, error };
  }

  FB.metadata = { parseNfo, choose, enrich };
  if (typeof module !== 'undefined' && module.exports) module.exports = FB.metadata;
})(typeof window !== 'undefined' ? window : globalThis);
