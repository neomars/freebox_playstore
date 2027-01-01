/* Navigation à la télécommande : dans les rangées, gauche/droite suit l'ordre des vignettes et haut/bas change de
   rangée ; ailleurs, on va à l'élément le plus proche dans la direction demandée. */
(function () {
  'use strict';
  const FB = window.FB;
  const SEL = 'button:not([disabled]), input';

  const screen = () => document.querySelector('.screen:not([hidden])');
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1 && !el.closest('[hidden]'); };
  const within = (el) => Array.from(el.querySelectorAll(SEL)).filter(visible);

  /** fait défiler la rangée ou la liste pour montrer l'élément (jamais la page elle-même) */
  function reveal(el) {
    const track = el.closest('.track');
    if (track) track.scrollLeft = el.offsetLeft - parseFloat(getComputedStyle(track).paddingLeft);   // la vignette choisie reste à gauche
    const box = el.closest('[data-scroll]');
    if (!box) return;
    const row = el.closest('.row');
    if (row) { box.scrollTop = row.offsetTop; return; }
    const a = el.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (a.top < b.top + 10) box.scrollTop -= b.top + 10 - a.top;
    else if (a.bottom > b.bottom - 10) box.scrollTop += a.bottom - b.bottom + 10;
  }

  function focus(el) {
    if (!el) return false;
    el.focus({ preventScroll: true });
    reveal(el);
    return true;
  }

  function focusDefault() {
    const sc = screen();
    if (!sc) return false;
    const wanted = sc.querySelector('[data-default]');
    return focus(wanted && visible(wanted) ? wanted : within(sc)[0]);
  }

  function spatial(sc, cur, dir) {
    const dx = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
    const dy = dir === 'up' ? -1 : dir === 'down' ? 1 : 0;
    const a = cur.getBoundingClientRect();
    let best = null;
    let bestScore = Infinity;
    for (const el of within(sc)) {
      if (el === cur) continue;
      const b = el.getBoundingClientRect();
      const vx = (b.left + b.width / 2) - (a.left + a.width / 2);
      const vy = (b.top + b.height / 2) - (a.top + a.height / 2);
      const beyond = dx > 0 ? b.left >= a.right - 4 : dx < 0 ? b.right <= a.left + 4 : dy > 0 ? b.top >= a.bottom - 4 : b.bottom <= a.top + 4;
      if (!beyond) continue;
      const along = vx * dx + vy * dy;
      const gap = dx ? Math.max(0, Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom)) : Math.max(0, Math.max(a.left, b.left) - Math.min(a.right, b.right));
      const score = along + gap * 4 + Math.abs(dx ? vy : vx) * 0.3;
      if (score < bestScore) { bestScore = score; best = el; }
    }
    return focus(best);
  }

  function move(dir) {
    const sc = screen();
    if (!sc) return false;
    const cur = document.activeElement;
    if (!cur || cur === document.body || !sc.contains(cur)) return focusDefault();
    const row = cur.closest('[data-row]');
    if (!row) return spatial(sc, cur, dir);
    const list = within(row);
    if (dir === 'left' || dir === 'right') return focus(list[list.indexOf(cur) + (dir === 'left' ? -1 : 1)]);
    const rows = Array.from(sc.querySelectorAll('[data-row]')).filter((r) => within(r).length);
    const target = rows[rows.indexOf(row) + (dir === 'up' ? -1 : 1)];
    if (!target) return spatial(sc, cur, dir);   // par exemple : des boutons de la fiche vers la liste des épisodes
    const there = within(target);
    return focus(there.indexOf(target.lastFocus) >= 0 ? target.lastFocus : there[0]);
  }

  document.addEventListener('focusin', (e) => {
    const row = e.target.closest && e.target.closest('[data-row]');
    if (row) row.lastFocus = e.target;
  });

  FB.nav = { move, focus, focusDefault };
})();
