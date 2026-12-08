// Makes the Chrome Web Store pictures: five 1280×800 screenshots and the 440×280 promo tile.
// They're built from the README's pictures (docs/), so run the end-to-end test first if those changed.
// Run: node dev/make-store-images.mjs [folder]   (or: npm run store-images -- [folder] in dev/)
// Without a folder, they go to dist/store-images/.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserPath } from './browser.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(process.argv[2] ?? path.join(root, 'dist', 'store-images'));
fs.mkdirSync(out, { recursive: true });
const { name } = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const img = (file) => {
  const type = file.endsWith('.svg') ? 'image/svg+xml' : 'image/png';
  return `data:${type};base64,${fs.readFileSync(path.join(root, file)).toString('base64')}`;
};

const BASE = `
  * { box-sizing: border-box; margin: 0; }
  body {
    width: 100vw; height: 100vh; overflow: hidden; color: #f4f4f5;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif; -webkit-font-smoothing: antialiased;
    background:
      radial-gradient(900px 480px at 50% -160px, rgba(52, 211, 153, 0.20), transparent 70%),
      radial-gradient(600px 360px at 92% 8%, rgba(34, 211, 238, 0.10), transparent 70%),
      #0b0b0e;
  }
  .stack { height: 100%; display: flex; flex-direction: column; align-items: center; padding: 56px 64px 0; text-align: center; }
  .split { height: 100%; display: flex; align-items: center; gap: 64px; padding: 0 88px; }
  h1 { font-size: 50px; line-height: 1.08; letter-spacing: -0.035em; font-weight: 750; }
  h1 em { font-style: normal; background: linear-gradient(90deg, #6ee7b7, #22d3ee); -webkit-background-clip: text; color: transparent; }
  .sub { margin-top: 14px; font-size: 21px; line-height: 1.45; color: #a1a1aa; max-width: 820px; }
  .shot { margin-top: 36px; border-radius: 18px 18px 0 0; box-shadow: 0 30px 80px -20px rgba(0, 0, 0, 0.7), 0 0 0 1px rgba(255, 255, 255, 0.08); }
  .brand { display: inline-flex; align-items: center; gap: 10px; margin-bottom: 18px; font-size: 17px; font-weight: 650; color: #d4d4d8; }
  .brand img { width: 28px; height: 28px; }
  ul { margin-top: 28px; padding: 0; list-style: none; display: grid; gap: 16px; font-size: 20px; color: #d4d4d8; }
  li { display: flex; gap: 14px; align-items: flex-start; line-height: 1.4; }
  li b { color: #fafafa; }
  .win { margin-top: 34px; width: 700px; height: 470px; zoom: 1.12; border-radius: 16px 16px 0 0; overflow: hidden; background: #f8fafc;
         box-shadow: 0 30px 80px -20px rgba(0, 0, 0, 0.7), 0 0 0 1px rgba(255, 255, 255, 0.08); text-align: left; }
  .win-bar { height: 40px; display: flex; align-items: center; gap: 7px; padding: 0 14px; background: #1c1c22; }
  .win-bar > span { width: 10px; height: 10px; border-radius: 50%; }
  .win-url { margin-left: 12px; width: 360px; height: 24px; border-radius: 12px; background: #0f0f13; color: #a1a1aa; font-size: 12.5px;
             display: flex; align-items: center; gap: 6px; padding: 0 12px; }
  .win-url b { color: #e4e4e7; font-weight: 600; margin-right: -6px; }
  .win-url b.warn { color: #fbbf24; }
  .win-page { position: relative; height: 430px; padding: 70px 0 0 44px; background: linear-gradient(135deg, #eef2ff, #fdf2f8); }
  .login { width: 300px; padding: 26px 28px; border-radius: 14px; background: #fff; box-shadow: 0 10px 40px rgba(0, 0, 0, 0.08); color: #0f172a; }
  .login h2 { font-size: 20px; letter-spacing: -0.01em; }
  .login p { margin: 6px 0 16px; font-size: 13px; color: #64748b; line-height: 1.4; }
  .login input { width: 100%; height: 42px; padding: 0 12px; border-radius: 10px; border: 1px solid #cbd5e1; font: 18px -apple-system, system-ui, sans-serif; color: #0f172a; }
  .login input.filled { border: 2px solid #2563eb; }
  #page #pluck-toast { position: absolute !important; right: 16px !important; bottom: 16px !important; }
  li i { flex: none; width: 26px; height: 26px; margin-top: 1px; border-radius: 8px; display: grid; place-items: center;
         font-style: normal; font-size: 14px; color: #34d399; background: rgba(52, 211, 153, 0.13); box-shadow: inset 0 0 0 1px rgba(52, 211, 153, 0.3); }
`;
const brand = `<div class="brand"><img src="${img('icons/128.png')}" alt="">${name}</div>`;
const toastSource = fs.readFileSync(path.join(root, 'toast.js'), 'utf8').replace('export function', 'function');

// A browser window with a sign-in page. Pluck's real card is added to it after the page loads.
const win = ({ host, rest, warn = false, value = '' }) => `
  <div class="win">
    <div class="win-bar"><span style="background:#ff5f57"></span><span style="background:#febc2e"></span><span style="background:#28c840"></span>
      <div class="win-url">🔒 <b class="${warn ? 'warn' : ''}">${host}</b>${rest}</div></div>
    <div class="win-page" id="page">
      <div class="login"><h2>Check your email</h2><p>Enter the 6-digit code Acme sent you.</p>
        <input class="${value ? 'filled' : ''}" value="${value}" placeholder="Enter code"></div>
    </div>
  </div>`;

const screens = [
  {
    file: 'screenshot-1.png',
    html: `<div class="stack">${brand}
      <h1>Verification codes, <em>caught mid-air</em></h1>
      <p class="sub">Click ${name}. The code from your email or texts is typed into the page the moment it lands, and copied too.</p>
      ${win({ host: 'acme.com', rest: '/login', value: '482913' })}</div>`,
    toast: { code: '482913', from: 'Acme', link: '', source: 'email', copied: true, filled: 'field', ageMs: 1000, pasteKey: '⌘V' },
  },
  {
    file: 'screenshot-2.png',
    html: `<div class="stack">${brand}
      <h1>Won't fall for <em>fake sites</em></h1>
      <p class="sub">${name} only types a code into the site that sent it. On a look-alike page it holds the code back and warns you.</p>
      ${win({ host: 'acme-login.net', rest: '/verify', warn: true })}</div>`,
    toast: {
      code: '482913', from: 'Acme', link: '', source: 'email', copied: true, filled: null, ageMs: 1000, pasteKey: '⌘V',
      warn: { why: 'other-site', page: 'acme-login.net', host: 'acme-login.net', from: 'acme.com', canFill: true, remember: true },
    },
  },
  {
    file: 'screenshot-3.png',
    html: `<div class="stack">${brand}
      <h1>From inbox to code field <em>in under a second</em></h1>
      <p class="sub">It checks Gmail every second, and on a Mac your texts too. It reads the page to know which one to watch.</p>
      <img class="shot" id="hero" src="${img('docs/hero.svg')}" width="1000" style="border-radius:18px" alt=""></div>`,
    pauseHero: true,
  },
  {
    file: 'screenshot-4.png',
    html: `<div class="stack">${brand}
      <h1>Set up in <em>a minute</em></h1>
      <p class="sub">A welcome page checks each step for you and ticks it off. No passwords, no API keys, no Google Cloud project.</p>
      <div class="shot" style="width:820px;height:500px;background:#0c0c0f url(${img('docs/welcome.png')}) center -278px/900px auto no-repeat"></div></div>`,
  },
  {
    file: 'screenshot-5.png',
    html: `<div class="split">
      <div style="flex:1">${brand}
        <h1>Private <em>by design</em></h1>
        <ul>
          <li><i>✓</i><span><b>Nothing leaves your computer.</b> No ${name} server, no account, no analytics.</span></li>
          <li><i>✓</i><span><b>Only when you ask.</b> It watches for at most 3 minutes after you click it.</span></li>
          <li><i>✓</i><span><b>Only fresh messages.</b> Anything older than 2 minutes is ignored.</span></li>
          <li><i>✓</i><span><b>Open source.</b> Every line is on GitHub.</span></li>
        </ul>
      </div>
      <img src="${img('docs/popup.png')}" width="380" style="border-radius:16px;box-shadow:0 30px 80px -20px rgba(0,0,0,.7),0 0 0 1px rgba(255,255,255,.08)" alt="">
    </div>`,
  },
];

const browser = await chromium.launch({ executablePath: browserPath() });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
for (const s of screens) {
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${BASE}</style></head><body>${s.html}</body></html>`);
  if (s.toast) {
    // Pluck's real card, moved from the corner of the screen into the window's page.
    await page.addScriptTag({ content: toastSource });
    await page.evaluate((p) => {
      showToast(p);
      document.getElementById('page').append(document.getElementById('pluck-toast'));
    }, s.toast);
    await page.waitForTimeout(700); // let it slide in
  }
  if (s.pauseHero) {
    // Show the animation's last moment: code filled in and the card shown. An <img> SVG can't be
    // paused, so swap in the SVG itself and stop it there.
    const svg = fs.readFileSync(path.join(root, 'docs/hero.svg'), 'utf8');
    await page.evaluate((svg) => {
      const hero = document.getElementById('hero');
      const box = document.createElement('div');
      box.className = 'shot';
      box.style.cssText = 'width:1000px;border-radius:18px;overflow:hidden;line-height:0';
      box.innerHTML = svg;
      const el = box.querySelector('svg');
      el.setAttribute('width', '1000');
      el.setAttribute('height', '500');
      hero.replaceWith(box);
      el.pauseAnimations();
      el.setCurrentTime(5.2);
    }, svg);
  }
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(out, s.file) });
}

// The small promo tile.
await page.setViewportSize({ width: 440, height: 280 });
await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${BASE}
  .tile { height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
  .tile img { width: 84px; height: 84px; filter: drop-shadow(0 14px 24px rgba(52, 211, 153, 0.35)); }
  .tile h1 { margin-top: 14px; font-size: 38px; }
  .tile p { margin-top: 6px; font-size: 16px; color: #a1a1aa; }
</style></head><body><div class="tile"><img src="${img('icons/128.png')}" alt=""><h1>${name}</h1><p>Verification codes, caught mid-air</p></div></body></html>`);
await page.waitForTimeout(100);
await page.screenshot({ path: path.join(out, 'promo-small.png') });

await browser.close();
console.log(`wrote ${screens.length} screenshots and the promo tile to ${out}`);
