// Makes Pluck's pictures for dariangermann.com and for this README, from Pluck's real popup, card and
// welcome page (see pictures.mjs), so they never show an older look.
// Run: node dev/make-site-images.mjs [folder]   (or: npm run site-images -- [folder] in dev/)
// The website's pictures go to the folder (public/assets in its repo), or to dist/site-images/ without one.
// The README's always go to docs/.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bird, digits, draw, icon, popup, welcome, win } from './pictures.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = path.resolve(process.argv[2] ?? path.join(root, 'dist', 'site-images'));

const STYLE = `<style>
  .full, .win:has(.sign) { background: #f5f9f7; }
  .sign .boxes i, .sign .field { background: #fff; }
  .full .bar { height: 46px; }
  .full .url { height: 30px; font-size: 14.5px; flex: 0 1 360px; }
  .full .url svg { width: 12px; height: 12px; }
  .full .bar > i { width: 11px; height: 11px; }
  .full .bar img { width: 24px; height: 24px; margin-left: auto; border-radius: 7px; box-shadow: 0 0 0 5px transparent; }
  .full.open .bar img { box-shadow: 0 0 0 5px rgba(19, 29, 32, 0.14); }
  .acme { display: flex; align-items: center; gap: 9px; margin-bottom: 26px; font-size: 17px; font-weight: 700; letter-spacing: -0.02em; }
  .acme::before { content: ""; width: 21px; height: 21px; border-radius: 50% 50% 4px 50%; background: var(--on-paper); }
  .sign { position: absolute; left: 56px; top: 78px; width: 340px; }
  .sign h2 { font-size: 30px; }
  .sign p { font-size: 15.5px; }
  .sign .boxes { gap: 8px; margin-top: 20px; }
  .sign .boxes i { height: 58px; border-radius: 11px; border-width: 1.5px; border-color: rgba(19, 29, 32, 0.22); font-size: 27px; }
  .sign .boxes.filled i, .sign .boxes .now { border-color: var(--on-paper); border-width: 2px; }
  .sign .boxes .now::after { content: ""; width: 1.5px; height: 26px; background: var(--on-paper); }
  .sign .verify { height: 50px; margin-top: 14px; border-radius: 11px; font-size: 16px; }
  .sign .field { height: 54px; font-size: 24px; border-radius: 11px; border-width: 2px; }
  .sign .field.empty { font-size: 18px; border-width: 1.5px; }
  .pop { position: absolute; right: 18px; top: 54px; width: 280px; border-radius: 14px; overflow: hidden; box-shadow: 0 24px 60px rgba(19, 40, 44, 0.32); line-height: 0; }
  .mail { position: absolute; right: 18px; bottom: 20px; width: 280px; padding: 14px 16px; border-radius: 16px; }
  .mail .label { margin-bottom: 8px; font-size: 12.5px; }
  .mail .from { gap: 10px; font-size: 14.5px; } .mail .from i { width: 30px; height: 30px; font-size: 13px; } .mail .from small { font-size: 12.5px; }
  .mail p { margin-top: 8px; font-size: 15px; } .mail p b { padding: 1px 5px; border-radius: 6px; }
  .corner { position: absolute; right: 20px; bottom: 20px; }
  .pointer { position: absolute; right: 8px; top: 24px; width: 24px; height: 24px; filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.35)); }
</style>`;

const page = (body, { host = 'acme.com', rest = '/login', off, open } = {}) =>
  STYLE + win({ style: 'left:0;top:0;width:100%;height:100%;border-radius:0;box-shadow:none', host, rest, off, body }).replace('class="win"', `class="win full${open ? ' open' : ''}"`);
const boxes = (state) =>
  `<div class="boxes ${state}">${[...digits].map((d, i) => (state === 'filled' ? `<i>${d}</i>` : i === 0 && state === 'ready' ? '<i class="now"></i>' : '<i></i>')).join('')}</div>`;
const sign = (state) => `<div class="login sign"><div class="acme">Acme</div><h2>Check your email</h2><p>We sent a 6-digit code to y••••@example.com</p>${boxes(state)}<div class="verify">Verify</div></div>`;
const watching = (elapsed) =>
  `<div class="pop">${popup('watching', { 'watch-title': 'Watching your inbox', elapsed, shortcut: 'Tip: ⌥⇧C starts this from any tab' }, 'width:320px;height:347px;zoom:0.875')}</div>`;
const mail = `<div class="card mail"><p class="label">In your inbox</p><div class="from"><i>A</i>Acme<small>now</small></div><p>Your verification code is <b>${digits}</b></p></div>`;
const pointer = `<svg class="pointer" viewBox="0 0 24 24"><path d="M5 2.5v16.2l4.3-4 2.7 6.2 2.9-1.3-2.7-6h5.9z" fill="#131d20" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
const card = (zoom) => `<div class="toast corner"><div id="toast" style="zoom:${zoom}"></div></div>`;

const filledIn = { code: digits, from: 'Acme', link: '', source: 'email', copied: true, filled: 'boxes', ageMs: 1000, pasteKey: '⌘V' };
const heldBack = {
  ...filledIn, filled: null,
  warn: { why: 'other-site', page: 'acme-login.net', host: 'acme-login.net', from: 'acme.com', canFill: true, remember: true },
};
const fake = (zoom) => page(`<div class="login sign"><div class="acme">Acme</div><h2>Check your email</h2><p>Enter the 6-digit code Acme sent you.</p><div class="field empty">Enter code</div></div>${card(zoom)}`, { host: 'acme-login.net', rest: '/verify', off: true });

const flow = { size: [800, 496], scale: 2 };
draw(site, [
  { ...flow, file: 'pluck-flow-1.jpg', html: page(sign('ready')) },
  { ...flow, file: 'pluck-flow-2.jpg', html: page(sign('') + watching('0:02'), { open: true }) + pointer },
  { ...flow, file: 'pluck-flow-3.jpg', html: page(sign('') + watching('0:05') + mail, { open: true }) },
  { ...flow, file: 'pluck-flow-4.jpg', html: page(sign('filled') + card(1)), toast: filledIn },
  {
    ...flow, file: 'pluck-flow-5.jpg',
    html: page(`<div class="login sign"><div class="acme">Acme</div><h2>You're in.</h2><p>Welcome back to Acme.</p>
      <div style="display:grid;gap:12px;margin-top:28px">${[100, 100, 62].map((w) => `<div style="width:${w}%;height:14px;border-radius:7px;background:#e3eae8"></div>`).join('')}</div></div>`, { rest: '/home' }),
  },
  { file: 'pluck-safe.jpg', size: [700, 470], scale: 2, html: fake(1), toast: heldBack },
  {
    file: 'pluck-setup.jpg', size: [665, 605], scale: 2,
    html: welcome('width:665px;height:605px', { only: 'steps', css: 'main { padding: 20px 20px; max-width: none; }' }),
  },
  {
    // The home page's tile: email, bird, page.
    file: 'pluck-shot.jpg', size: [800, 450], scale: 2,
    html: `${STYLE}
      <svg class="wire" viewBox="0 0 800 450"><path d="M236 268 C204 266 190 208 206 170"/></svg>
      <div class="card mail" style="left:32px;right:auto;bottom:auto;top:250px;width:270px"><div class="from"><i>A</i>Acme<small>now</small></div><p>Your verification code is <b>${digits}</b></p></div>
      ${bird('left:192px;top:60px;width:92px;height:92px', 10)}
      <div class="tag" style="left:196px;top:150px;font-size:16px;border-radius:9px;padding:4px 9px">${digits}</div>
      <div class="win" style="left:336px;top:70px;width:560px;height:420px;border-radius:16px">
        <div class="bar" style="height:44px"><i></i><i></i><i></i><div class="url" style="height:28px;font-size:14px;flex:0 1 250px">acme.com/login</div></div>
        <div class="login sign" style="left:36px;top:78px"><h2>Check your email</h2><p>We sent a 6-digit code to y••••@example.com</p>${boxes('filled')}<div class="verify">Verify</div></div>
      </div>`,
  },
]);

draw(path.join(root, 'docs'), [
  { file: 'in-action.png', size: [900, 600], scale: 2, html: page(sign('filled') + card(1.15)), toast: filledIn },
  { file: 'site-check.png', size: [900, 600], scale: 2, html: fake(1.2), toast: heldBack },
  {
    file: 'popup.png', size: [320, 309], scale: 2,
    html: popup('found', { code: digits, 'copied-label': 'Filled in and copied', 'found-meta': 'From Acme · arrived 2s ago' }, 'left:0;top:0;width:320px;height:309px'),
  },
  { file: 'welcome.png', size: [1240, 1230], scale: 2, html: welcome('left:0;top:0;width:1240px;height:1230px') },
]);
console.log(`wrote the website's pictures to ${site} and the README's to docs/`);
