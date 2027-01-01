/* Dessine l'icône et la bannière de l'application (Playwright) : node tools/make-icons.js */
'use strict';
const path = require('path');
const { chromium } = require('playwright');

const RES = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'res');

/* trois affiches en éventail, et un bouton de lecture */
const art = (size) => '<svg width="' + size + '" height="' + size + '" viewBox="0 0 100 100">'
  + '<rect x="18" y="20" width="34" height="52" rx="5" fill="#5b1d22" transform="rotate(-14 35 46)"/>'
  + '<rect x="48" y="20" width="34" height="52" rx="5" fill="#8a2128" transform="rotate(14 65 46)"/>'
  + '<rect x="29" y="16" width="42" height="64" rx="6" fill="#e0202a"/>'
  + '<path d="M42 35 L62 48 L42 61 Z" fill="#fff"/></svg>';

const page = (body) => '<!DOCTYPE html><style>html,body{margin:0;background:#101014;color:#f4f4f6;font-family:Roboto,"Segoe UI",sans-serif}'
  + 'body{display:flex;align-items:center;justify-content:center;height:100vh}b{color:#e0202a}p{font-size:30px;line-height:1.1;margin:0 0 0 4px;font-weight:300}</style>' + body;

(async () => {
  const browser = await chromium.launch();
  const p = await browser.newPage();
  const draw = async (w, h, body, file) => {
    await p.setViewportSize({ width: w, height: h });
    await p.setContent(page(body));
    await p.screenshot({ path: path.join(RES, file) });
  };
  await draw(192, 192, art(190), 'mipmap-xxxhdpi/ic_launcher.png');
  await draw(320, 180, art(130) + '<p>Freebox<br><b>Playstore</b></p>', 'drawable-nodpi/banner.png');
  await browser.close();
})();
