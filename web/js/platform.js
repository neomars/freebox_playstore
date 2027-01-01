/* Ce qui dépend de l'appareil : l'application Android (pont « FreeboxNative ») ou, pour les essais, un navigateur. */
(function () {
  'use strict';
  const FB = window.FB;
  const bridge = window.FreeboxNative || null;
  const pending = new Map();
  let seq = 0;

  const storage = {
    get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* mémoire pleine : tant pis pour le cache */ } },
    remove(key) { try { localStorage.removeItem(key); } catch (e) { /* ignoré */ } },
  };

  function ask(run) {
    return new Promise((resolve) => {
      const id = 'r' + (++seq);
      pending.set(id, resolve);
      run(id);
    });
  }

  /** réponse de l'application à fetchPage ou editText */
  function done(id, result) {
    const resolve = pending.get(id);
    pending.delete(id);
    if (resolve) resolve(result);
  }

  async function browserFetch(url, asText) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      const type = res.headers.get('content-type') || '';
      const out = { ok: res.ok, status: res.status, url: res.url, type, disposition: res.headers.get('content-disposition') || '', body: '' };
      if (asText || /^text\/|xml|json/i.test(type)) out.body = await res.text();
      else if (res.body) res.body.cancel();
      return out;
    } catch (e) {
      return { ok: false, status: 0, error: e.message };
    }
  }

  const fetchPage = (url, asText) => (bridge ? ask((id) => bridge.fetchPage(id, url, !!asText)) : browserFetch(url, asText));

  /** écran et décodeurs : demandés à l'application ; dans un navigateur, ceux de l'ordinateur */
  function screenInfo() {
    try {
      if (window.FB_TEST && window.FB_TEST.screen) return window.FB_TEST.screen;
      if (bridge) return JSON.parse(bridge.screenInfo());
      const ratio = window.devicePixelRatio || 1;
      return { width: Math.round(window.screen.width * ratio), height: Math.round(window.screen.height * ratio), hdr: null, video: null };
    } catch (e) { return null; }
  }

  FB.platform = {
    native: !!bridge,
    screenInfo,
    storage,
    done,
    fetchPage,
    /** list : { items: [{url, title, art, subs}], index, position (ms), audio } */
    play(list) { if (bridge) bridge.play(JSON.stringify(list)); else FB.ui.browserPlay(list); },
    openPdf(url, title) { if (bridge) bridge.openPdf(url, title); else window.open(url, '_blank', 'noopener'); },
    /** saisie par une boîte de dialogue Android : plus fiable à la télécommande qu'un champ dans la page */
    editText: (label, value) => ask((id) => bridge.editText(id, label, value)),
    /** pendant un diaporama, la télé ne doit pas passer en veille */
    keepAwake(on) { if (bridge) bridge.keepAwake(on); },
  };
})();
