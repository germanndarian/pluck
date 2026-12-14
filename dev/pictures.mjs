// The parts shared by Pluck's pictures (make-store-images.mjs, make-site-images.mjs): the look of
// dariangermann.com/pluck, a browser window, the bird, and Pluck's real card, popup and welcome page.
// Drawn by the installed Google Chrome, or CHROME=/path/to/a/chromium. Needs nothing else.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const dataUrl = (file) => `data:image/png;base64,${fs.readFileSync(path.join(root, file)).toString('base64')}`;
export const { name } = JSON.parse(read('manifest.json'));
export const digits = '482913';
export const icon = dataUrl('icons/128.png');

const chrome = [
  process.env.CHROME,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => p && fs.existsSync(p));
if (!chrome) throw new Error('No Chrome found. Set CHROME to the path of a Chrome or Chromium.');

const BASE = `
  :root {
    --paper: #edf2f0; --on-paper: #131d20; --soft-paper: #56676a; --card-paper: #fbfdfc; --line-paper: rgba(19, 40, 44, 0.12);
    --black: #0f171a; --ink: #e9f1ef; --soft-black: #9db0ae; --card-black: #172225; --mint: #b4ded0;
    --mono: ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    position: relative; width: 100vw; height: 100vh; overflow: hidden; background: var(--paper); color: var(--on-paper); --soft: var(--soft-paper);
    font: 24px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif; letter-spacing: -0.012em; -webkit-font-smoothing: antialiased;
  }
  body.black { background: var(--black); color: var(--ink); --soft: var(--soft-black); }
  body.mint { background: var(--mint); --soft: #2f574e; }
  body > * { position: absolute; }
  h1 { font-size: 92px; line-height: 0.98; letter-spacing: -0.046em; font-weight: 800; white-space: nowrap; }
  h1 span { color: var(--soft); }
  .sub { font-size: 27px; line-height: 1.38; color: var(--soft); text-wrap: pretty; }

  .card { padding: 24px 26px; border-radius: 26px; background: var(--card-paper); color: var(--on-paper); box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.07), 0 26px 60px rgba(19, 40, 44, 0.12); }
  .from { display: flex; align-items: center; gap: 14px; font-size: 22px; font-weight: 700; }
  .from i { flex: none; display: grid; place-items: center; width: 46px; height: 46px; border-radius: 50%; background: var(--on-paper); color: var(--paper); font-style: normal; font-size: 20px; }
  .from small { margin-left: auto; font-size: 18px; font-weight: 400; color: #778689; }
  .card p { margin-top: 14px; font-size: 24px; line-height: 1.3; font-weight: 600; letter-spacing: -0.02em; }
  .card p b { padding: 1px 7px; border-radius: 8px; background: var(--mint); font-weight: 700; }
  .card .label { margin: 0 0 12px; font-size: 18px; font-weight: 500; letter-spacing: 0; color: #778689; }
  .bubble { display: inline-block; padding: 14px 20px; border-radius: 24px 24px 24px 7px; background: #e3eae8; font-size: 23px; line-height: 1.3; }

  .win { overflow: hidden; border-radius: 22px; background: #fff; color: var(--on-paper); box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.08), 0 34px 80px rgba(19, 40, 44, 0.18); }
  .black .win { box-shadow: 0 34px 80px rgba(0, 0, 0, 0.5); }
  .bar { display: flex; align-items: center; gap: 9px; height: 58px; padding: 0 18px; background: #dfe7e5; }
  .bar > i { width: 13px; height: 13px; border-radius: 50%; background: rgba(19, 29, 32, 0.2); }
  .url { flex: 1; display: flex; align-items: center; gap: 9px; height: 36px; margin: 0 8px 0 12px; padding: 0 16px; border-radius: 18px; background: var(--card-paper); font-size: 19px; color: #778689; }
  .url b { margin-right: -9px; color: var(--on-paper); font-weight: 600; }
  .url b.off { color: #a85b00; }
  .url svg { width: 15px; height: 15px; fill: none; stroke: #778689; stroke-width: 2.2; stroke-linecap: round; }
  .bar img { width: 32px; height: 32px; }
  .login h2 { font-size: 34px; line-height: 1.15; letter-spacing: -0.035em; font-weight: 750; }
  .login p { margin-top: 6px; font-size: 20px; color: var(--soft-paper); }
  .boxes { display: flex; gap: 10px; margin-top: 24px; }
  .boxes i { flex: 1; display: grid; place-items: center; height: 78px; border-radius: 14px; border: 2.5px solid var(--on-paper); font: 600 36px/1 var(--mono); }
  .verify { display: grid; place-items: center; height: 64px; margin-top: 18px; border-radius: 14px; background: var(--on-paper); color: var(--paper); font-size: 21px; font-weight: 600; }
  .field { display: flex; align-items: center; height: 66px; margin-top: 22px; padding: 0 20px; border-radius: 14px; border: 2.5px solid var(--on-paper); font: 600 30px/1 var(--mono); letter-spacing: 0.1em; }
  .field.empty { border: 2px solid rgba(19, 29, 32, 0.22); color: #8a989a; font: 400 23px/1 -apple-system, system-ui, sans-serif; letter-spacing: 0; }

  /* Pluck's real card sits in a corner of the page; here it's put where the picture needs it. */
  .toast #pluck-toast { position: static !important; display: block !important; }
  .wire { left: 0; top: 0; width: 100%; height: 100%; fill: none; stroke: rgba(19, 29, 32, 0.5); stroke-width: 3.5; stroke-linecap: round; stroke-dasharray: 0.1 11; }
  .black .wire { stroke: rgba(233, 241, 239, 0.45); }
  .tag { padding: 5px 13px; border-radius: 12px; background: var(--on-paper); color: var(--paper); font: 700 24px/1.25 var(--mono); letter-spacing: 0.04em; }
`;

export const bird = (style, rotate = 0) => `<svg viewBox="0 0 128 128" style="${style}" aria-hidden="true">
  <defs><linearGradient id="ink" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4fd1a5"/><stop offset="1" stop-color="#17b6cf"/></linearGradient></defs>
  <path fill="url(#ink)" transform="rotate(${rotate} 64 64)" d="M108 64C102 54 86 50 74 54C66 34 48 18 16 12C36 30 44 46 50 58C42 58 32 56 20 50L30 64L20 78C32 72 42 70 50 70C44 82 36 98 16 116C48 110 66 94 74 74C86 78 102 74 108 64Z"/></svg>`;
export const win = ({ style, host, rest = '', off = false, body }) => `<div class="win" style="${style}">
  <div class="bar"><i></i><i></i><i></i><div class="url"><svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg><b class="${off ? 'off' : ''}">${host}</b>${rest}</div><img src="${icon}" alt=""></div>
  ${body}</div>`;

// One of Pluck's own pages as a frame, so its styles stay apart. Its script is left out; what it would
// fill in comes from `text` (by id), and every animation stands still.
const frame = (html, css, style) =>
  `<iframe srcdoc="${html.replace('</head>', `<style>${css} * { animation: none !important; transition: none !important; }</style></head>`).replaceAll('&', '&amp;').replaceAll('"', '&quot;')}" style="border:0;${style}"></iframe>`;
const ownPage = (file, text) => {
  let html = read(file)
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<link rel="(?:stylesheet|icon)"[^>]*>/g, '')
    .replace(/src="(icons\/[\w-]+\.png)"/g, (_, f) => `src="${dataUrl(f)}"`);
  for (const [id, value] of Object.entries(text)) html = html.replace(new RegExp(`(id="${id}"[^>]*>)[^<]*`), `$1${value}`);
  return html;
};

// The popup, showing one of its views.
export const popup = (view, text, style) =>
  frame(ownPage('popup.html', { account: 'you@example.com', ...text }).replace(`<section data-view="${view}">`, '<section class="active">'), read('popup.css'), style);

// The welcome page with every step ticked off. `only: 'steps'` leaves out the headline beside them.
export const welcome = (style, { only, css = '' } = {}) => {
  let html = ownPage('welcome.html', {
    'pin-status': `Pinned. ${name} is in your toolbar.`,
    'consent-status': `Done. ${name} may read your codes while it watches.`,
    'gmail-status': 'Connected to you@example.com.',
    'texts-status': 'Texts connected.',
    'lock-status': `Let ${name} ask for Touch ID when you use it, at most once every 30 minutes.`,
    'overall-text': "You're all set",
  })
    .replaceAll('data-state="checking"', 'data-state="done"')
    .replace('data-state="done" hidden>', 'data-state="done">')
    .replace('class="pill"', 'class="pill done"')
    .replace('aria-labelledby="lock-title" disabled', 'aria-labelledby="lock-title"');
  if (only === 'steps') html = html.replace(/<header[\s\S]*?<\/header>/, '').replace(/<footer[\s\S]*?<\/footer>/, '').replace('<main>', '<main style="display:block">');
  return frame(html, `${read('welcome.css')} body { overflow: hidden; } .badge svg { stroke-dashoffset: 0 !important; } ${css}`, style);
};

const toastSource = read('toast.js').replace('export function', 'function');

// Draws each screen: { file, html, body (a class), toast (the card's data, shown in #toast), size, scale }.
// A .jpg is made from the picture with macOS's own sips.
export function draw(out, screens) {
  fs.mkdirSync(out, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pluck-pictures-'));
  try {
    for (const { file, html, body = '', toast, size = [1280, 800], scale = 1 } of screens) {
      // The card's animations are stopped one second in, so it has slid in and every run looks the same.
      const script = toast ? `<script>${toastSource}
        let card; const attach = Element.prototype.attachShadow;
        Element.prototype.attachShadow = function (o) { return (card = attach.call(this, o)); };
        showToast(${JSON.stringify(toast)});
        document.getElementById('toast').append(document.getElementById('pluck-toast'));
        for (const a of card.getAnimations()) { a.pause(); a.currentTime = 1000; }</script>` : '';
      const page = path.join(tmp, 'page.html');
      const png = path.join(tmp, 'page.png');
      fs.writeFileSync(page, `<!doctype html><html><head><meta charset="utf-8"><style>${BASE}</style></head><body class="${body}">${html}${script}</body></html>`);
      execFileSync(chrome, [
        '--headless=new', `--user-data-dir=${path.join(tmp, 'profile')}`, '--no-first-run', '--hide-scrollbars', `--force-device-scale-factor=${scale}`,
        `--window-size=${size.join(',')}`, '--virtual-time-budget=500', `--screenshot=${png}`, `file://${page}`,
      ], { stdio: 'ignore', timeout: 60_000 });
      const head = fs.readFileSync(png);
      const got = [head.readUInt32BE(16), head.readUInt32BE(20)].join('×');
      const want = size.map((n) => n * scale).join('×');
      if (got !== want) throw new Error(`${file} is ${got}, not ${want}`);
      const to = path.join(out, file);
      if (file.endsWith('.jpg')) execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '86', png, '--out', to], { stdio: 'ignore' });
      else fs.copyFileSync(png, to);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
