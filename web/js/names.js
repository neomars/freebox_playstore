/* Reconnaissance des fichiers : type d'après l'extension ; titre, année, saison et épisode d'après le nom. */
(function (root) {
  'use strict';
  const FB = root.FB || (root.FB = {});

  const EXT = {
    video: 'mp4 m4v mkv webm avi mov ts m2ts mts mpg mpeg vob flv 3gp ogv wmv divx',
    audio: 'mp3 m4a aac flac ogg oga opus wav wma aiff mka',
    image: 'jpg jpeg png gif webp bmp heic heif',
    pdf: 'pdf',
    subtitle: 'srt vtt ass ssa',
    nfo: 'nfo',
  };
  /* connues mais non affichées : évite de prendre ces fichiers pour des dossiers */
  const OTHER = 'txt zip rar 7z gz tar iso img exe apk dmg doc docx xls xlsx ppt pptx odt ods epub cbz cbr html htm xml json url lnk ini db torrent sfv md5 sub idx sup m3u m3u8 log csv part tif tiff raw cr2 nef dng psd svg ico'.split(' ');

  const BY_EXT = {};
  Object.keys(EXT).forEach((type) => EXT[type].split(' ').forEach((e) => { BY_EXT[e] = type; }));

  const extOf = (name) => { const m = /\.([a-z0-9]{1,8})$/i.exec(name || ''); return m ? m[1].toLowerCase() : ''; };
  const baseOf = (name) => String(name || '').replace(/\.[a-z0-9]{1,8}$/i, '');
  const typeOf = (name) => BY_EXT[extOf(name)] || null;
  const isKnownFile = (name) => !!typeOf(name) || OTHER.indexOf(extOf(name)) >= 0;

  /** texte comparable : sans accents, en minuscules, sans ponctuation */
  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/[^a-z0-9]+/g, ' ').trim();

  /* mentions techniques qui ne font jamais partie d'un titre */
  const STRONG = /^(2160p|1080p|1080i|720p|576p|480p|4k|uhd|hdr|hdr10|10bit|bluray|blu-ray|bdrip|brrip|bdremux|remux|webrip|web-dl|webdl|hdtv|tvrip|dvdrip|dvdscr|hdrip|hdlight|4klight|mhd|x264|x265|h264|h265|hevc|xvid|divx|av1|ac3|eac3|dts|dts-hd|truehd|atmos|multi|vff|vfq|vfi|vostfr|vostfren|fastsub|subfrench|truefrench|sdr|aac2|6ch)(-.*)?$/i;
  /* mentions qui peuvent être des mots d'un titre : retirées seulement en fin de titre et écrites en majuscules */
  const WEAK = /^(FRENCH|VF|VF2|VO|WEB|DVD|AAC|EXTENDED|UNRATED|REMASTERED|PROPER|REPACK|COMPLETE|INTEGRALE|CUSTOM|AMZN|NF|DSNP)$/;

  function tokens(s) {
    let t = String(s || '').replace(/\[[^\]]*\]|\{[^}]*\}/g, ' ').replace(/^\s*www\.\S+\s*-\s*/i, '');
    t = /\s/.test(t.trim()) ? t.replace(/_+/g, ' ') : t.replace(/[._]+/g, ' ');
    return t.replace(/([()])/g, ' $1 ').split(/\s+/).filter(Boolean);
  }

  /** « The.Matrix.1999.1080p.x264 » → { title: 'The Matrix', year: 1999 } */
  function cleanTitle(text, now) {
    const list = tokens(text);
    const maxYear = (now || new Date()).getFullYear() + 1;
    let yearAt = -1;
    list.forEach((w, i) => { if (i > 0 && /^(19|20)\d\d$/.test(w) && +w <= maxYear) yearAt = i; });
    let cut = list.length;
    for (let i = 1; i < list.length; i++) if (STRONG.test(list[i])) { cut = i; break; }
    let year = null;
    if (yearAt >= 0 && yearAt <= cut) { year = +list[yearAt]; cut = yearAt; }
    const words = list.slice(0, cut);
    const trailing = /^[-–—:,(.]+$/;
    while (words.length > 1 && (trailing.test(words[words.length - 1]) || WEAK.test(words[words.length - 1]))) words.pop();
    const title = words.join(' ').replace(/\( /g, '(').replace(/ \)/g, ')').replace(/^[-–\s]+|[-–\s(]+$/g, '');
    return { title: title || baseOf(text), year };
  }

  const SEASON_DIR = /^(?:saison|season|s)[ ._-]*(\d{1,2})$/i;
  /* « Série.S01.1080p… » ou « Série Saison 8 » : un dossier de saison */
  const SEASON_MARK = /\b(?:S|saison[ ._-]*|season[ ._-]*)(\d{1,2})(?![a-z0-9])/i;
  const EPISODE = [
    /\bS(\d{1,2})[ ._-]?E(\d{1,3})(?!\d)/i,
    /\b(\d{1,2})x(\d{2,3})\b/i,
    /\bsaison[ ._-]*(\d{1,2})[ ._-]*[eé]pisode[ ._-]*(\d{1,3})(?!\d)/i,
  ];
  const LOOSE_EPISODE = /^(\d{1,3})(?!\d)|(?:\b|_)(?:e|ep|episode|épisode)[ ._-]*(\d{1,3})(?!\d)/i;

  /** vidéo d'appareil photo ou de téléphone : on ne lui cherche pas de jaquette de film */
  function isPersonal(name) {
    const b = baseOf(name);
    return /^(img|vid|mov|pxl|dsc|dscn|dscf|mvi|gopr|gh\d|gx\d)[ _-]?\d/i.test(b) || /^\d{4}[-_.]?\d{2}[-_.]?\d{2}([ _-]|$)/.test(b)
      || /^whatsapp (video|image)/i.test(b) || /^(0\d+|\d{5,})$/.test(b) || /^(mts|3gp)$/.test(extOf(name));
  }

  const episodeMark = (text) => {
    for (const re of EPISODE) { const m = re.exec(text); if (m) return m; }
    return null;
  };

  /** dossier nommé d'après une publication (année, qualité, saison) : ce n'est pas un thème de rangement */
  const looksLikeRelease = (name) => !!(cleanTitle(name).year || tokens(name).some((w) => STRONG.test(w)) || SEASON_MARK.test(name) || episodeMark(name));

  /** nom de la série d'après les dossiers, du plus profond au plus haut, sans les mentions de saison */
  function showFromDirs(dirs) {
    for (let i = dirs.length - 1; i >= 0; i--) {
      if (SEASON_DIR.test(dirs[i])) continue;
      const mark = episodeMark(dirs[i]) || SEASON_MARK.exec(dirs[i]);
      const source = mark ? dirs[i].slice(0, mark.index).replace(/[ ._(-]+$/, '') : dirs[i];
      if (norm(source)) return cleanTitle(source);
    }
    return null;
  }

  function episodeOf(text, mark, dirs) {
    const before = text.slice(0, mark.index).replace(/[ ._(-]+$/, '');
    const show = norm(before) ? cleanTitle(before) : showFromDirs(dirs) || cleanTitle(text);
    return { title: show.title, year: show.year, season: +mark[1], episode: +mark[2] };
  }

  /**
   * Ce que dit le nom d'une vidéo et de ses dossiers. Pour un épisode : { title: nom de la série, season, episode }.
   * alone : c'est la seule vidéo de son dossier, dont le nom peut alors être plus parlant que celui du fichier.
   */
  function parseVideo(name, folders, alone) {
    const base = baseOf(name);
    const dirs = folders || [];
    const last = dirs[dirs.length - 1] || '';
    const mark = episodeMark(base);
    if (mark) return episodeOf(base, mark, dirs);
    const dirMark = alone ? episodeMark(last) : null;
    if (dirMark) return episodeOf(last, dirMark, dirs.slice(0, -1));
    const season = SEASON_DIR.exec(last) || SEASON_MARK.exec(last);
    const loose = season ? LOOSE_EPISODE.exec(base) : null;
    if (loose) {
      const show = showFromDirs(dirs);
      if (show) return { title: show.title, year: show.year, season: +season[1], episode: +(loose[1] || loose[2]) };
    }
    let out = cleanTitle(base);
    if (alone && last && !out.year) {
      const fromDir = cleanTitle(last);
      if (fromDir.year) out = fromDir;
    }
    return { title: out.title, year: out.year, season: null, episode: null };
  }

  FB.names = { extOf, baseOf, typeOf, isKnownFile, norm, cleanTitle, parseVideo, isPersonal, looksLikeRelease };
  if (typeof module !== 'undefined' && module.exports) module.exports = FB.names;
})(typeof window !== 'undefined' ? window : globalThis);
