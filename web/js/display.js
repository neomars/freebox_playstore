/* Ce que la télé sait afficher et l'appareil décoder : version d'un film proposée d'abord, avertissements. */
(function (root) {
  'use strict';
  const FB = root.FB || (root.FB = {});
  const CODEC = { avc: 'H.264', hevc: 'HEVC', av1: 'AV1' };
  const HDR = { hdr10: 'HDR10', 'hdr10+': 'HDR10+', hlg: 'HLG', dv: 'Dolby Vision' };
  /* width, height : plus grand mode de la télé ; hdr : formats affichés ; video : hauteur maximale décodée par format.
     null : l'appareil ne l'a pas dit. */
  let caps = { width: 1920, height: 1080, hdr: null, video: null };

  const set = (c) => { if (c && c.width > 0 && c.height > 0) caps = c; };
  const screenLevel = () => (caps.width >= 3840 || caps.height >= 2160 ? 2160 : caps.width >= 1920 || caps.height >= 1080 ? 1080 : 720);
  const label = (height) => (height >= 2160 ? '4K' : height + 'p');

  /** pourquoi ce fichier risque de ne pas être lu sur cet appareil, ou '' */
  function problem(name) {
    const t = FB.names.traits(name);
    const codec = t.codec || (t.res === 2160 ? 'hevc' : '');   // la 4K sans autre précision est en HEVC
    const max = caps.video && caps.video[codec];
    if (typeof max !== 'number') return '';
    if (max === 0) return 'Cet appareil ne décode pas l’' + CODEC[codec] + ' : ce fichier risque de ne pas être lu.';
    return t.res > max ? 'Cet appareil ne décode pas la ' + label(t.res) + ' : ce fichier risque de ne pas être lu.' : '';
  }

  function keys(name) {
    const t = FB.names.traits(name);
    const target = screenLevel();
    // d'abord la définition de la télé, puis en dessous ; une définition inconnue ou trop grande ensuite
    const res = !t.res ? 11440 : t.res <= target ? target - t.res : 10000 + t.res;
    let hdr = 0;
    if (caps.hdr) {
      if (t.dv && !t.hdr10 && caps.hdr.indexOf('dv') < 0) hdr = 2;   // Dolby Vision seul : couleurs fausses ailleurs
      else hdr = t.hdr === caps.hdr.length > 0 ? 0 : 1;
    }
    return [problem(name) ? 1 : 0, res, hdr];
  }

  /** ordre de préférence entre deux versions d'un même film, sur cette télé */
  function compare(a, b) {
    const x = keys(a);
    const y = keys(b);
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  }

  /** résultat de la détection, montré dans les réglages */
  function describe() {
    const lines = ['Écran détecté : ' + caps.width + ' × ' + caps.height + (screenLevel() === 2160 ? ' (4K)' : '')
      + (caps.hdr ? ' · ' + (caps.hdr.map((h) => HDR[h]).join(', ') || 'sans HDR') : '')];
    if (caps.video) lines.push('Décodage : ' + Object.keys(CODEC).map((c) => CODEC[c] + ' ' + (caps.video[c] ? label(caps.video[c]) : 'non')).join(' · '));
    lines.push('Version d’un film proposée d’abord : ' + label(screenLevel()));
    return lines.join('\n');
  }

  FB.display = { set, problem, compare, describe };
  if (typeof module !== 'undefined' && module.exports) module.exports = FB.display;
})(typeof window !== 'undefined' ? window : globalThis);
