/* Lien de partage Freebox : adresse, lecture de la page de partage, parcours des sous-dossiers. */
(function (root) {
  'use strict';
  const FB = root.FB || (root.FB = {});
  const names = () => FB.names;

  const DOMAIN = 'freeboxos.fr';
  const MAX_FOLDERS = 600;
  const MAX_DEPTH = 10;
  const PARALLEL = 4;

  /**
   * « mafreebox » + « AbCd1234 » + « 12345 » → https://mafreebox.freeboxos.fr:12345/share/AbCd1234/
   * Un lien de partage complet collé dans un des champs est aussi accepté.
   */
  function address(freebox, share, port) {
    let host = String(freebox || '').trim();
    let token = String(share || '').trim();
    let p = String(port || '').trim();
    const link = [token, host].find((v) => /\/share\//i.test(v));
    if (link) {
      let u;
      try { u = new URL(/^[a-z]+:\/\//i.test(link) ? link : 'https://' + link); } catch (e) { throw new Error('Ce lien de partage n’est pas lisible.'); }
      const m = /\/share\/([^/?#]+)/i.exec(u.pathname);
      host = u.hostname;
      p = u.port || p;
      token = m ? m[1] : '';
    }
    host = host.replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase();
    const withPort = /^(.*):(\d+)$/.exec(host);
    if (withPort) { host = withPort[1]; p = p || withPort[2]; }
    if (!host || !/^[a-z0-9.-]+$/.test(host)) throw new Error('Indiquez le nom de la Freebox.');
    const local = host === 'localhost' || host === '127.0.0.1';   // essais sur un ordinateur
    if (!local && host.indexOf('.') < 0) host += '.' + DOMAIN;
    if (!/^[A-Za-z0-9_-]+$/.test(token)) throw new Error('Indiquez le code du partage.');
    if (p && !(/^\d+$/.test(p) && +p > 0 && +p < 65536)) throw new Error('Le port doit être un nombre entre 1 et 65535.');
    return { url: (local ? 'http' : 'https') + '://' + host + (p ? ':' + p : '') + '/share/' + token + '/', host, token, port: p };
  }

  const decode = (s) => { try { return decodeURIComponent(s); } catch (e) { return s; } };
  const SIZE = /(\d+(?:[.,]\d+)?)\s*(octets|[KMGT]i?[Bo]|[Bo])(?![a-zA-Z])/i;

  const DATE = /(\d{2})\/(\d{2})\/(\d{4})(?:\s*(\d{2}):(\d{2}))?/;

  /** taille et date de modification lues sur la ligne du lien (tableau « Nom, Taille, Date de modification ») */
  function detailsNear(a) {
    const row = a.closest('tr, li');
    if (!row) return { size: '', date: 0 };
    // les cellules sans lien : un titre comme « 2 Go.mkv » ne doit pas passer pour la taille
    const text = row.children.length > 1
      ? Array.from(row.children).filter((c) => !c.matches('a') && !c.querySelector('a')).map((c) => c.textContent).join(' ')
      : row.textContent.replace(a.textContent, ' ');
    const s = SIZE.exec(text);
    const d = DATE.exec(text);
    return { size: s ? s[1] + ' ' + s[2] : '', date: d ? new Date(+d[3], +d[2] - 1, +d[1], +(d[4] || 0), +(d[5] || 0)).getTime() : 0 };
  }

  /** nom affiché d'un lien : le dernier morceau de son adresse, ou son texte quand l'adresse ne dit rien */
  function nameOf(url, text) {
    const seg = decode(url.pathname.replace(/\/+$/, '').split('/').pop() || '');
    const label = String(text || '').replace(/\s+/g, ' ').trim().replace(/\/$/, '');
    if (names().isKnownFile(seg)) return seg;
    if (names().isKnownFile(label)) return label;
    if (url.search && label) return label;
    return seg || label;
  }

  /**
   * Liens d'une page de partage. On ne suppose pas une mise en page précise : tout lien qui descend sous la page
   * courante (ou qui porte un nom de fichier reconnu) compte ; les liens vers le dossier parent et le tri sont écartés.
   */
  function parseListing(html, pageUrl, rootUrl) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const page = new URL(pageUrl);
    const base = doc.querySelector('base[href]');
    const baseUrl = base ? new URL(base.getAttribute('href'), page).href : page.href;
    const rootPath = new URL(rootUrl).pathname;
    const pagePath = page.pathname.endsWith('/') ? page.pathname : page.pathname + '/';
    const found = new Map();
    doc.querySelectorAll('a[href]').forEach((a) => {
      const href = a.getAttribute('href').trim();
      if (!href || /^(#|javascript:|mailto:|data:|\?(c|o|sort|order)=)/i.test(href)) return;
      if (a.closest('th, thead')) return;   // en-têtes de colonnes (tri)
      let url;
      try { url = new URL(href, baseUrl); } catch (e) { return; }
      url.hash = '';
      if (url.origin !== page.origin) return;
      if (!url.search && (pagePath.startsWith(url.pathname.replace(/\/?$/, '/')))) return;   // dossier courant ou parent
      const name = nameOf(url, a.textContent);
      if (!name || name === '..' || name === '.') return;
      const under = url.pathname.startsWith(rootPath);
      if (!under && !names().typeOf(name)) return;
      const { size, date } = detailsNear(a);
      const known = found.get(url.href);
      if (known) { if (!known.size) known.size = size; return; }   // une icône et un nom mènent souvent au même fichier
      const folder = !url.search && url.pathname.endsWith('/');   // Freebox OS : seuls les dossiers finissent par « / »
      found.set(url.href, { url: url.href, name, size, date, folder, maybeFolder: !folder && under && !names().isKnownFile(name) });
    });
    return Array.from(found.values());
  }

  const isHtml = (res) => /text\/html|application\/xhtml/i.test(res.type || '');

  function dispositionName(value) {
    const v = String(value || '');
    let m = /filename\*\s*=\s*[^']*'[^']*'([^;]+)/i.exec(v);
    if (m) return decode(m[1].trim());
    m = /filename\s*=\s*"([^"]*)"/i.exec(v) || /filename\s*=\s*([^;]+)/i.exec(v);
    return m ? m[1].trim() : '';
  }

  function typeFromMime(mime) {
    const m = String(mime || '').toLowerCase();
    if (m.startsWith('video/')) return 'video';
    if (m.startsWith('audio/')) return 'audio';
    if (m.startsWith('image/')) return 'image';
    return m.startsWith('application/pdf') ? 'pdf' : null;
  }

  function httpError(res) {
    if (res.status === 404 || res.status === 403 || res.status === 410) return new Error('Partage introuvable ou expiré (erreur ' + res.status + '). Vérifiez le code du partage.');
    if (res.status) return new Error('La Freebox a répondu par une erreur ' + res.status + '.');
    return new Error('La Freebox ne répond pas. Vérifiez son nom, le port et l’accès à distance.' + (res.error ? ' (' + res.error + ')' : ''));
  }

  /**
   * Parcourt tout le partage.
   * fetchPage(url) → { ok, status, url, type, disposition, body } (body seulement pour du texte).
   */
  async function scan(rootUrl, fetchPage, progress) {
    const first = await fetchPage(rootUrl);
    if (!first.ok) throw httpError(first);
    const files = [];
    if (!isHtml(first)) {   // le partage est un seul fichier
      const name = dispositionName(first.disposition) || 'Fichier partagé';
      files.push({ name, url: rootUrl, folders: [], size: '', type: names().typeOf(name) || typeFromMime(first.type) });
      return { files, folders: 0, errors: 0, sample: '' };
    }
    const queue = [];
    const seen = new Set([rootUrl, first.url]);
    let folders = 0;
    let errors = 0;

    function take(res, path) {
      for (const e of parseListing(res.body || '', res.url || rootUrl, rootUrl)) {
        if (seen.has(e.url)) continue;
        seen.add(e.url);
        if (e.folder || e.maybeFolder) queue.push({ url: e.url, name: e.name, size: e.size, date: e.date, path, sure: e.folder });
        else files.push({ name: e.name, url: e.url, folders: path, size: e.size, date: e.date });
      }
    }

    async function visit(job) {
      let res;
      try { res = await fetchPage(job.url); } catch (e) { res = { ok: false }; }
      if (!res.ok) { errors++; return; }
      if (isHtml(res)) {
        folders++;
        if (job.path.length < MAX_DEPTH) take(res, job.path.concat(job.name));
      } else if (!job.sure) {   // un fichier sans extension connue : son type vient du serveur
        const type = typeFromMime(res.type);
        if (type) files.push({ name: job.name, url: job.url, folders: job.path, size: job.size, date: job.date, type });
      }
    }

    take(first, []);
    let active = 0;
    let visited = 0;
    await new Promise((resolve) => {
      const next = () => {
        while (active < PARALLEL && queue.length && visited < MAX_FOLDERS) {
          active++;
          visited++;
          visit(queue.shift()).catch(() => { errors++; }).then(() => {
            active--;
            if (progress) progress(folders, files.length);
            next();
          });
        }
        if (!active && (!queue.length || visited >= MAX_FOLDERS)) resolve();
      };
      next();
    });
    return { files, folders, errors, truncated: queue.length > 0, sample: files.length ? '' : String(first.body || '').slice(0, 1500) };
  }

  FB.freebox = { address, parseListing, scan, dispositionName, typeFromMime };
  if (typeof module !== 'undefined' && module.exports) module.exports = FB.freebox;
})(typeof window !== 'undefined' ? window : globalThis);
