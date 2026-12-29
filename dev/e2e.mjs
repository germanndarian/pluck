// End-to-end test: loads the real extension in Chromium and points mail.google.com at a
// local fake Gmail that serves the same Atom feed format. The helper reads a throwaway Messages
// database and a throwaway Mail folder. Run: node dev/e2e.mjs
//
// One difference from real use: the test copy of the extension may also open https://site.test,
// because a test can't click the toolbar button (which is what normally grants access to the tab).
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserPath } from './browser.mjs';
import { addMail, initMail } from './fake-mail.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const shots = path.join(here, 'shots');
fs.mkdirSync(shots, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pluck-e2e-'));

// --- Test copy of the extension ---
const ext = path.join(tmp, 'ext');
const root = path.join(here, '..');
// Only the extension's own files, the way the installer copies them.
fs.mkdirSync(ext);
for (const f of fs.readdirSync(root)) {
  if (f === 'icons' || /\.(js|html|css)$/.test(f) || f === 'manifest.json') fs.cpSync(path.join(root, f), path.join(ext, f), { recursive: true });
}
const manifest = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json'), 'utf8'));
manifest.host_permissions.push('https://site.test/*');
fs.writeFileSync(path.join(ext, 'manifest.json'), JSON.stringify(manifest, null, 2));

// --- Fake Messages: the real helper, pointed at a throwaway database ---
const helperBin = path.join(tmp, 'pluck-messages');
const fakeTool = path.join(tmp, 'fake-messages');
const chatDb = path.join(tmp, 'chat.db');
execFileSync('swiftc', ['-O', '-suppress-warnings', path.join(root, 'helper', 'messages-host.swift'), '-o', helperBin]);
execFileSync('swiftc', ['-O', '-suppress-warnings', path.join(here, 'fake-messages.swift'), '-o', fakeTool]);
execFileSync(fakeTool, [chatDb, 'init']);
const text = (from, body) => execFileSync(fakeTool, [chatDb, 'add', from, body]);
// Fake Mail app: the same helper, pointed at a throwaway Mail folder.
const mailDir = path.join(tmp, 'Mail');
initMail(mailDir);
const mailIn = (message) => addMail(mailDir, message);
const wrapper = path.join(tmp, 'helper.sh');
fs.writeFileSync(wrapper, `#!/bin/sh\nexport PLUCK_CHAT_DB="${chatDb}"\nexport PLUCK_MAIL_DIR="${mailDir}"\nexec "${helperBin}" "$@"\n`, { mode: 0o755 });
const lockedDir = path.join(tmp, 'locked');
fs.mkdirSync(lockedDir, { mode: 0o000 }); // like ~/Library/Messages without Full Disk Access
const lockedWrapper = path.join(tmp, 'helper-locked.sh');
fs.writeFileSync(lockedWrapper, `#!/bin/sh\nexport PLUCK_CHAT_DB="${lockedDir}/chat.db"\nexport PLUCK_MAIL_DIR="${lockedDir}/Mail"\nexec "${helperBin}" "$@"\n`, { mode: 0o755 });
// A stand-in for the helper from before Pluck could read the Mail app: it answers about texts
// only, and doesn't say which version it is.
const oldHelper = path.join(tmp, 'old-helper.mjs');
fs.writeFileSync(oldHelper, `process.stdin.once('data', () => {
  const json = Buffer.from(JSON.stringify({ type: 'ready', path: '${helperBin}' }));
  const header = Buffer.alloc(4);
  header.writeUInt32LE(json.length);
  process.stdout.write(Buffer.concat([header, json]));
});
process.stdin.on('end', () => process.exit(0));
`);
const oldWrapper = path.join(tmp, 'helper-old.sh');
fs.writeFileSync(oldWrapper, `#!/bin/sh\nexec "${process.execPath}" "${oldHelper}"\n`, { mode: 0o755 });
const hostDir = path.join(tmp, 'profile', 'NativeMessagingHosts'); // Chrome reads helpers from here too
const hostFile = path.join(hostDir, 'com.pluck.messages.json');
const extId = 'lhfcjmeiekjabacidebgfmmnbofoknah';
const registerHelper = (helperPath = wrapper) => fs.writeFileSync(hostFile, JSON.stringify({
  name: 'com.pluck.messages', description: 'test', path: helperPath, type: 'stdio', allowed_origins: [`chrome-extension://${extId}/`],
}));
fs.mkdirSync(hostDir, { recursive: true });
registerHelper();

// --- Fake Gmail ---
execFileSync('openssl', [
  'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=mail.google.com',
  '-addext', 'subjectAltName=DNS:mail.google.com,DNS:site.test',
  '-keyout', path.join(tmp, 'key.pem'), '-out', path.join(tmp, 'cert.pem'),
], { stdio: 'ignore' });

const gmail = { inbox: [], updates: [], signedOut: false, updatesBroken: false, hits: [], opened: [] };
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const iso = (t) => new Date(t).toISOString().replace(/\.\d+Z$/, 'Z');
let nextId = 1797000000000000000n;
// Code emails come from the site under test (site.test) unless a test says otherwise.
const email = (from, subject, preview, body = preview, issued = Date.now(), address = 'no-reply@site.test') =>
  ({ id: String(nextId++), from, subject, preview, body, issued, address });
const feed = (label, entries) => `<?xml version="1.0" encoding="UTF-8"?>
<feed version="0.3" xmlns="http://purl.org/atom/ns#"><title>Gmail - ${label} for test.user@example.com</title>
<tagline>New messages in your Gmail Inbox</tagline><fullcount>${entries.length}</fullcount>
<link rel="alternate" href="https://mail.google.com/mail" type="text/html" /><modified>${iso(Date.now())}</modified>
${entries.map((e) => `<entry><title>${esc(e.subject)}</title><summary>${esc(e.preview)}</summary>
<link rel="alternate" href="https://mail.google.com/mail/u/0?account_id=test.user@example.com&amp;message_id=${e.id}&amp;view=conv&amp;extsrc=atom" type="text/html" />
<modified>${iso(e.issued)}</modified><issued>${iso(e.issued)}</issued><id>tag:gmail.google.com,2004:${e.id}</id>
<author><name>${esc(e.from)}</name><email>${esc(e.address)}</email></author></entry>`).join('\n')}
</feed>`;

// Pages on the fake site, like real "enter your code" screens.
const page = (body, script = '') => `<!doctype html><html><head><meta charset="utf-8"><title>Acme sign in</title><style>
  body{margin:0;height:100vh;display:grid;place-items:center;font:15px -apple-system,system-ui,sans-serif;background:linear-gradient(135deg,#eef2ff,#fdf2f8)}
  .box{background:#fff;padding:32px 36px;border-radius:16px;box-shadow:0 10px 40px rgba(0,0,0,.08);width:340px}
  h2{margin:0 0 6px}p{color:#666;margin:0 0 18px}
  input{width:100%;box-sizing:border-box;font-size:20px;padding:10px 12px;border:1px solid #ddd;border-radius:10px;margin-bottom:10px}
  .digits{display:flex;gap:8px}.digits input{width:44px;text-align:center;padding:10px 0}
</style></head><body><div class="box">${body}</div><script>window.__inputEvents = 0;
document.addEventListener('input', () => window.__inputEvents++);${script}</script></body></html>`;

const pages = {
  // One code field, no autofocus; the page counts input events like React's onChange would.
  '/': page(`<h2>Check your email</h2><p>We sent a 6-digit code to test.user@example.com</p>
    <input name="otp" inputmode="numeric" maxlength="6" placeholder="Enter code">`),
  // Six one-digit boxes that jump to the next box as you type.
  '/boxes': page(`<h2>Enter the code</h2><p>Check your inbox for a 6-digit code.</p>
    <div class="digits">${'<input inputmode="numeric" maxlength="1">'.repeat(6)}</div>`,
    `const boxes=[...document.querySelectorAll('.digits input')];
     boxes.forEach((b,i)=>b.addEventListener('input',()=>{ if(b.value && boxes[i+1]) boxes[i+1].focus(); }));`),
  // No code field: newsletter email, search and a comment box must stay untouched.
  // The code was texted to a phone.
  '/sms': page(`<h2>Check your phone</h2><p>Enter the code we texted to (•••) •••-4821</p>
    <input name="otp" inputmode="numeric" maxlength="6" placeholder="Enter code">`),
  '/news': page(`<h2>Newsletter</h2><p>Stay in the loop.</p>
    <input type="email" name="email" placeholder="Your email">
    <input type="search" name="q" placeholder="Search">
    <input name="comment" placeholder="Leave a comment">`),
};

const server = https.createServer(
  { key: fs.readFileSync(path.join(tmp, 'key.pem')), cert: fs.readFileSync(path.join(tmp, 'cert.pem')) },
  (req, res) => {
    const host = (req.headers.host || '').split(':')[0];
    if (host === 'site.test') return res.writeHead(pages[req.url] ? 200 : 404, { 'content-type': 'text/html' }).end(pages[req.url] ?? '');
    gmail.hits.push({ t: Date.now(), url: req.url, cookie: Boolean(req.headers.cookie) });
    if (gmail.signedOut) return res.writeHead(401).end('Unauthorized');
    if (req.url.startsWith('/mail/u/0?')) {
      const id = new URL(req.url, 'https://mail.google.com').searchParams.get('message_id');
      const e = [...gmail.inbox, ...gmail.updates].find((m) => m.id === id);
      gmail.opened.push(id);
      const body = JSON.stringify(e ? e.body : '');
      return res.writeHead(200, { 'content-type': 'text/html; charset=UTF-8' }).end(
        `<!doctype html><meta charset="utf-8"><title>Gmail</title><div role="main">Loading…</div><script>
         setTimeout(() => { document.querySelector('[role=main]').innerHTML =
           '<div data-message-id="#msg-f:${id}"><div class="a3s aiL"></div></div>';
           document.querySelector('.a3s').innerText = ${body}; }, 900);</script>`);
    }
    if (req.url === '/mail/u/0/feed/atom') {
      return res.writeHead(200, { 'content-type': 'text/xml; charset=UTF-8' }).end(feed('Inbox', gmail.inbox));
    }
    if (req.url === '/mail/u/0/feed/atom/%5Esq_ig_i_notification') {
      if (gmail.updatesBroken) return res.writeHead(400).end('Bad label');
      return res.writeHead(200, { 'content-type': 'text/xml; charset=UTF-8' }).end(feed("Label '^sq_ig_i_notification'", gmail.updates));
    }
    res.writeHead(404).end();
  },
);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

// --- Browser ---
const context = await chromium.launchPersistentContext(path.join(tmp, 'profile'), {
  executablePath: browserPath(),
  headless: true,
  viewport: { width: 900, height: 600 },
  deviceScaleFactor: 2, // sharp screenshots for the README
  args: [
    `--disable-extensions-except=${ext}`,
    `--load-extension=${ext}`,
    `--host-resolver-rules=MAP mail.google.com 127.0.0.1:${port}, MAP site.test 127.0.0.1:${port}`,
    '--ignore-certificate-errors',
  ],
});
let [worker] = context.serviceWorkers();
worker ??= await context.waitForEvent('serviceworker');
if (worker.url().split('/')[2] !== extId) throw new Error('extension ID is not the fixed one');
// A fresh install opens the welcome page by itself. Close it for now; it's tested further down.
const welcomeOnInstall = context.pages().find((p) => p.url().endsWith('/welcome.html'))
  ?? (await context.waitForEvent('page', { predicate: (p) => p.url().endsWith('/welcome.html'), timeout: 5000 }).catch(() => null));
const openedWelcome = Boolean(welcomeOnInstall);
await welcomeOnInstall?.close();
await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://site.test' });

const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? '✔' : '✘'} ${name}${detail ? ` (${detail})` : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The card lives in a closed shadow root that page scripts (and Playwright's selectors) can't
// see into. Chrome's DevTools protocol can: find the button there and click it like a person.
const clickInCard = async (tab, label) => {
  const cdp = await context.newCDPSession(tab);
  const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  const text = (n) => (n.nodeType === 3 ? n.nodeValue : (n.children ?? []).map(text).join(''));
  const find = (n) => {
    if (n.nodeName === 'BUTTON' && text(n).startsWith(label)) return n;
    for (const c of [...(n.shadowRoots ?? []), ...(n.children ?? [])]) {
      const hit = find(c);
      if (hit) return hit;
    }
    return null;
  };
  const button = find(root);
  if (!button) throw new Error(`no "${label}" button on the card`);
  const { model } = await cdp.send('DOM.getBoxModel', { backendNodeId: button.backendNodeId });
  const [x1, y1, , , x3, y3] = model.content;
  await tab.mouse.click((x1 + x3) / 2, (y1 + y3) / 2);
  await cdp.detach();
};
const trusted = async () => (await popup.evaluate(() => chrome.storage.local.get('trusted'))).trusted ?? [];
let popup;
const view = (popup) => popup.evaluate(() => document.querySelector('section.active')?.dataset.view);

try {
  // An old code email (10 minutes ago) and normal mail are already in the inbox; both must be ignored.
  gmail.inbox.push(email('Old Service', 'Your verification code', 'Your verification code is 111111.', undefined, Date.now() - 10 * 60000));
  gmail.inbox.push(email('Mia', 'Lunch tomorrow?', 'Are you free at 12? Table for 2 at 12:30.', undefined, Date.now() - 30000));

  // 0. Nothing is read before you give your OK on the welcome page.
  const before = await context.newPage();
  await before.setViewportSize({ width: 320, height: 330 });
  await before.goto(`chrome-extension://${extId}/popup.html`);
  await before.waitForFunction(() => document.querySelector('section.active')?.dataset.view === 'consent');
  await before.screenshot({ path: path.join(shots, 'popup-consent.png') });
  const okPage = await context.newPage();
  await okPage.setViewportSize({ width: 900, height: 1000 });
  await okPage.goto(`chrome-extension://${extId}/welcome.html`);
  await okPage.waitForFunction(() => document.querySelector('#step-gmail').dataset.state === 'waiting');
  await okPage.evaluate(() => document.querySelector('#step-consent').scrollIntoView({ block: 'center' }));
  await okPage.screenshot({ path: path.join(shots, 'welcome-consent.png') });
  check('no OK yet: the popup asks for it, and nothing is read', gmail.hits.length === 0, `${gmail.hits.length} Gmail requests`);
  await okPage.click('[data-action="consent"]');
  await okPage.waitForFunction(() => document.querySelector('#step-gmail').dataset.state === 'done', null, { timeout: 8000 });
  check('after the OK, the welcome page connects to Gmail', gmail.hits.length > 0);
  await okPage.close();
  await before.close();
  gmail.hits.length = 0; // the timing check below only looks at the watcher's own requests

  const site = await context.newPage();
  await site.goto('https://site.test/');

  // 1. Opening the popup starts watching.
  popup = await context.newPage();
  await popup.setViewportSize({ width: 320, height: 330 });
  await popup.goto(`chrome-extension://${extId}/popup.html`);
  await popup.waitForFunction(() => document.querySelector('section.active')?.dataset.view === 'watching');
  check('popup starts watching on open', true);
  await sleep(2600);
  await popup.screenshot({ path: path.join(shots, 'popup-watching.png') });
  check('account email shown', (await popup.textContent('#account')) === 'test.user@example.com');
  check('old code email ignored', (await view(popup)) === 'watching');
  check('popup: no setup link while texts work', !(await popup.isVisible('#setup-texts')));

  const feedHits = gmail.hits.filter((h) => h.url === '/mail/u/0/feed/atom');
  const gaps = feedHits.slice(1).map((h, i) => h.t - feedHits[i].t);
  check('checks Gmail about once a second', gaps.length >= 2 && gaps.every((g) => g >= 900 && g < 1600), `gaps ${gaps.join('/')}ms`);

  // 2. The code email lands in the Updates tab while the login page is in front.
  await site.bringToFront();
  const arrived = Date.now();
  gmail.updates.push(email('Acme', 'Your Acme verification code', 'Hi, your verification code is 482913. It expires in 10 minutes.', undefined, arrived));
  await site.waitForFunction(() => document.getElementById('pluck-toast'), null, { timeout: 5000 });
  const latency = Date.now() - arrived;
  check('toast shown on the page', true);
  check('caught within ~1 second of arrival', latency < 1500, `${latency}ms`);
  const clip = await site.evaluate(() => navigator.clipboard.readText());
  check('code is on the clipboard', clip === '482913', `clipboard="${clip}"`);
  const field = await site.evaluate(() => ({ value: document.querySelector('[name=otp]').value, events: window.__inputEvents }));
  check('auto-fill: code typed into the code field', field.value === '482913' && field.events > 0, `value="${field.value}", ${field.events} input event(s)`);
  await sleep(700);
  await site.screenshot({ path: path.join(shots, 'toast.png') });
  await site.screenshot({ path: path.join(shots, 'toast-closeup.png'), clip: { x: 540, y: 440, width: 360, height: 160 } });

  await popup.waitForFunction(() => document.querySelector('section.active')?.dataset.view === 'found');
  check('popup shows the code', (await popup.textContent('#code')) === '482913');
  check('popup says it filled it in', (await popup.textContent('#copied-label')) === 'Filled in and copied');
  check('popup: no site warning or "Fill in" button for a normal code', !(await popup.isVisible('#trust')) && !(await popup.isVisible('#site-warn')));
  await popup.screenshot({ path: path.join(shots, 'popup-found.png') });
  await site.waitForFunction(() => !document.getElementById('pluck-toast'), null, { timeout: 9000 });
  check('toast goes away by itself', true);

  // Starts a new run from the popup, opens a page, and delivers a code email.
  const runOn = async (pagePath, from, subject, preview, address) => {
    await popup.bringToFront();
    await popup.click('section.active [data-action="start"]');
    await popup.waitForFunction(() => document.querySelector('section.active')?.dataset.view === 'watching');
    await site.goto(`https://site.test${pagePath}`);
    await site.bringToFront();
    await sleep(1200);
    (gmail.updatesBroken ? gmail.inbox : gmail.updates).push(email(from, subject, preview, undefined, undefined, address));
    await site.waitForFunction(() => document.getElementById('pluck-toast'), null, { timeout: 5000 });
    await popup.waitForFunction(() => ['found', 'nocode'].includes(document.querySelector('section.active')?.dataset.view));
  };

  // 2b. One box per digit.
  await runOn('/boxes', 'Shop', '735104 is your Shop login code', 'Use it to finish signing in.');
  const digits = await site.evaluate(() => [...document.querySelectorAll('.digits input')].map((b) => b.value).join(''));
  check('auto-fill: six digit boxes', digits === '735104', `boxes="${digits}"`);
  await sleep(700);
  await site.screenshot({ path: path.join(shots, 'autofill-boxes.png') });

  // 2c. A page with no code field: nothing gets typed anywhere, the code is still copied.
  await runOn('/news', 'Acme', 'Your Acme verification code', 'Your verification code is 560812.');
  const untouched = await site.evaluate(() => [...document.querySelectorAll('input')].every((i) => i.value === '') && window.__inputEvents === 0);
  const clip2 = await site.evaluate(() => navigator.clipboard.readText());
  check('auto-fill: leaves pages without a code field alone', untouched && clip2 === '560812', `clipboard="${clip2}"`);

  // 2d. Auto-fill switched off: copy only.
  await popup.bringToFront();
  await popup.click('.switch');
  check('auto-fill switch turns off', (await popup.isChecked('#autofill')) === false);
  await runOn('/', 'Acme', 'Your Acme verification code', 'Your verification code is 908172.');
  const offValue = await site.evaluate(() => document.querySelector('[name=otp]').value);
  const clip3 = await site.evaluate(() => navigator.clipboard.readText());
  check('auto-fill off: field stays empty, code copied', offValue === '' && clip3 === '908172', `field="${offValue}", clipboard="${clip3}"`);
  await popup.click('.switch');

  // 3. Zillow-style: the preview is only hidden filler text, the code is in the email itself.
  //    Pluck must open the email in a background tab, read the code, fill it in and close the tab.
  await popup.bringToFront();
  await popup.click('section.active [data-action="start"]');
  await popup.waitForFunction(() => document.querySelector('section.active')?.dataset.view === 'watching');
  await site.goto('https://site.test/');
  await site.bringToFront();
  await sleep(1200);
  const zillowArrived = Date.now();
  const zillow = email('Zillow', 'Here’s your one-time code', 'Use this code to finish signing in \u200c\u00a0\u200c\u00a0\u200c\u00a0\u200c\u00a0\u200c\u00a0',
    'Here’s your one-time code\nYour Zillow one-time code is:\n756403\nThis code will expire in 15 minutes. If you didn’t request a code, email Zillow Customer Care.\n\nZillow, Inc.\n1301 Second Avenue, Floor 36\nSeattle, WA 98101\n©2006–2026');
  gmail.updates.push(zillow);
  await popup.waitForFunction(() => document.getElementById('reading').textContent.includes('Opening Zillow'), null, { timeout: 4000 });
  await popup.screenshot({ path: path.join(shots, 'popup-reading.png') });
  await site.waitForFunction(() => document.getElementById('pluck-toast'), null, { timeout: 15000 });
  const deepLatency = Date.now() - zillowArrived;
  const zField = await site.evaluate(() => document.querySelector('[name=otp]').value);
  const zClip = await site.evaluate(() => navigator.clipboard.readText());
  check('code read from inside the email (not in preview)', zField === '756403' && zClip === '756403', `field="${zField}", clipboard="${zClip}", ${deepLatency}ms after arrival`);
  check('it opened that email once', gmail.opened.filter((id) => id === zillow.id).length === 1);
  await sleep(300);
  check('the Gmail tab it opened is closed again', !context.pages().some((p) => p.url().includes('message_id')));

  // 4. A sign-in alert with no code inside: Pluck opens it, finds nothing, keeps watching,
  //    and still catches the real code that comes in after. The Updates feed now fails too,
  //    which must not break the inbox feed.
  gmail.updatesBroken = true;
  await popup.bringToFront();
  await popup.click('section.active [data-action="start"]');
  await sleep(1500);
  check('same email not caught twice', (await view(popup)) === 'watching');
  gmail.inbox.push(email('Google', 'Security alert: new sign-in', 'A new sign-in on Mac. You can review your account activity.',
    'Security alert\nA new sign-in on Mac\nWe noticed a new sign-in to your Google Account on a Mac device. If this was you, you don’t need to do anything.'));
  await popup.waitForFunction(() => document.getElementById('reading').textContent.includes('had no code'), null, { timeout: 8000 });
  check('email without a code: keeps watching', (await view(popup)) === 'watching');
  gmail.inbox.push(email('Acme', 'Your Acme login code', 'Your login code is 314159.'));
  await popup.waitForFunction(() => document.querySelector('section.active')?.dataset.view === 'found', null, { timeout: 4000 });
  check('then catches the real code', (await popup.textContent('#code')) === '314159');

  // Starts a run the way the popup does when it's opened over a page: that page is the active tab,
  // so Pluck can read it to decide between email and texts.
  const startOn = async (pagePath, waitUntilWatching = true) => {
    await site.goto(`https://site.test${pagePath}`);
    await site.bringToFront();
    await popup.evaluate(() => chrome.runtime.sendMessage({ to: 'background', type: 'start' }));
    if (!waitUntilWatching) return;
    await popup.waitForFunction(() => document.querySelector('section.active')?.dataset.view === 'watching');
    await sleep(800);
  };
  const title = () => popup.textContent('#watch-title');

  // 5. The page says the code was texted: watch texts only, and catch the code from a text.
  await startOn('/sms');
  check('texted page -> watches texts', (await title()) === 'Watching your texts', await title());
  check('says why', (await popup.textContent('#reason')).includes('phone'));
  const textSent = Date.now();
  text('72975', 'Your Acme verification code is 246810. Don’t share it with anyone.\n\n@site.test #246810');
  await site.waitForFunction(() => document.getElementById('pluck-toast'), null, { timeout: 5000 });
  const tField = await site.evaluate(() => document.querySelector('[name=otp]').value);
  const tClip = await site.evaluate(() => navigator.clipboard.readText());
  check('code from a text: filled in and copied', tField === '246810' && tClip === '246810', `field="${tField}", clipboard="${tClip}", ${Date.now() - textSent}ms`);
  await popup.waitForFunction(() => document.querySelector('section.active')?.dataset.view === 'found');
  check('popup says it came by text', (await popup.textContent('#found-meta')).startsWith('Text from 72975'));
  await sleep(500);
  await site.screenshot({ path: path.join(shots, 'toast-text.png') });
  await popup.screenshot({ path: path.join(shots, 'popup-found-text.png') });

  // 6. The page says email: only Gmail is watched.
  await startOn('/');
  check('email page -> watches the inbox only', (await title()) === 'Watching your inbox', await title());
  gmail.inbox.push(email('Acme', 'Your Acme login code', 'Your login code is 161803.'));
  await popup.waitForFunction(() => document.querySelector('section.active')?.dataset.view === 'found', null, { timeout: 4000 });

  // 7. Texted page, but the helper isn't installed: fall back to email and offer setup.
  fs.rmSync(hostFile);
  await startOn('/sms');
  await popup.waitForFunction(() => !document.getElementById('setup-texts').hidden, null, { timeout: 4000 });
  check('no helper -> watches email instead', (await title()) === 'Watching your inbox', await title());
  check('no helper -> explains and offers setup', (await popup.textContent('#problem')).includes("aren't set up") && (await popup.isVisible('#setup-texts')) && (await popup.textContent('#setup-texts')) === 'Set up text messages');
  await popup.screenshot({ path: path.join(shots, 'popup-texts-missing.png') });
  gmail.inbox.push(email('Acme', 'Your Acme login code', 'Your login code is 141421.'));
  await popup.waitForFunction(() => document.querySelector('section.active')?.dataset.view === 'found', null, { timeout: 4000 });
  check('...and still catches the emailed code', (await popup.textContent('#code')) === '141421');
  registerHelper();

  // 8. The site check. A code from another site is copied but not typed in, and Pluck says why.
  await runOn('/', 'Other', 'Your verification code', 'Your verification code is 271828.', 'security@other.test');
  await sleep(300);
  const heldField = await site.evaluate(() => document.querySelector('[name=otp]').value);
  const heldClip = await site.evaluate(() => navigator.clipboard.readText());
  check('site check: code from another site is not typed in', heldField === '' && heldClip === '271828', `field="${heldField}", clipboard="${heldClip}"`);
  check('site check: popup says so', (await popup.textContent('#copied-label')) === 'Copied, not filled in');
  const warnText = await popup.textContent('#site-warn');
  check('site check: popup names both sites', warnText.includes('other.test') && warnText.includes('site.test'), warnText);
  await sleep(500);
  await site.screenshot({ path: path.join(shots, 'toast-warning.png') });
  await site.screenshot({ path: path.join(shots, 'toast-warning-closeup.png'), clip: { x: 540, y: 340, width: 360, height: 260 } });
  await popup.screenshot({ path: path.join(shots, 'popup-warning.png') });
  // "Fill in & trust" in the popup types it in and remembers the pair.
  check('site check: popup offers "Fill in & trust site.test"', (await popup.textContent('#trust')) === 'Fill in & trust site.test');
  await popup.click('#trust');
  await site.waitForFunction(() => document.querySelector('[name=otp]').value === '271828', null, { timeout: 3000 });
  check('site check: "Fill in & trust" fills it in', true);
  check('site check: remembers the site + sender pair', (await trusted()).includes('site.test|other.test'));
  await popup.waitForFunction(() => document.getElementById('copied-label').textContent === 'Filled in and copied');
  // Next time the same pair fills in by itself.
  await runOn('/', 'Other', 'Your verification code', 'Your verification code is 577215.', 'security@other.test');
  check('site check: a trusted pair fills in by itself', (await site.evaluate(() => document.querySelector('[name=otp]').value)) === '577215');

  // 9. A text that doesn't name its site: the card on the page asks, and a real click there fills it in.
  await startOn('/sms');
  text('72975', 'Your Acme verification code is 161616.');
  await site.waitForFunction(() => document.getElementById('pluck-toast'), null, { timeout: 5000 });
  await popup.waitForFunction(() => document.querySelector('section.active')?.dataset.view === 'found');
  check('site check: unnamed text is not typed in', (await site.evaluate(() => document.querySelector('[name=otp]').value)) === '');
  // A page script can't press the button for you.
  await site.evaluate(() => document.getElementById('pluck-toast').click());
  await sleep(900); // the button ignores clicks in the first moment after the card appears
  check('site check: the page itself cannot press the button', (await site.evaluate(() => document.querySelector('[name=otp]').value)) === '');
  await clickInCard(site, 'Fill in & trust');
  await site.waitForFunction(() => document.querySelector('[name=otp]').value === '161616', null, { timeout: 3000 });
  check('site check: "Fill in & trust" on the card fills it in', true);
  check('site check: remembers texts for this site', (await trusted()).includes('site.test|texts'));
  await sleep(400);
  await site.screenshot({ path: path.join(shots, 'toast-trusted.png') });
  await startOn('/sms');
  text('72975', 'Your Acme verification code is 252525.');
  await popup.waitForFunction(() => document.querySelector('section.active')?.dataset.view === 'found', null, { timeout: 5000 });
  await sleep(200);
  check('site check: next text fills in by itself', (await site.evaluate(() => document.querySelector('[name=otp]').value)) === '252525');

  // The welcome page: opens on install, checks each step live, and has a working demo.
  check('welcome page opens by itself after install', openedWelcome);
  const welcome = await context.newPage();
  await welcome.setViewportSize({ width: 900, height: 1000 });
  await welcome.goto(`chrome-extension://${extId}/welcome.html`);
  const stepState = (id) => welcome.evaluate((sel) => document.querySelector(sel).dataset.state, id);
  await welcome.waitForFunction(() => document.querySelector('#step-gmail').dataset.state === 'done', null, { timeout: 8000 });
  check('welcome: Gmail ticked off', (await welcome.textContent('#gmail-status')) === 'Connected to test.user@example.com.');
  await welcome.waitForFunction(() => document.querySelector('#step-texts').dataset.state === 'done', null, { timeout: 8000 });
  check('welcome: texts ticked off', (await welcome.textContent('#texts-status')) === 'Texts connected.');
  check('welcome: pin step shows how', ['todo', 'done'].includes(await stepState('#step-pin')));
  check('welcome: no Done button while a step is open', await welcome.isHidden('#finish'));
  await welcome.click('#demo');
  await welcome.waitForFunction(() => document.getElementById('pluck-toast') && /^\d{6}$/.test(document.getElementById('demo-code').value), null, { timeout: 5000 });
  check('welcome: demo fills in a code and shows the card', true);
  // For the README picture only: a test browser has no toolbar to pin to, so pretend it's pinned.
  await welcome.evaluate(() => { chrome.action.getUserSettings = async () => ({ isOnToolbar: true }); });
  await welcome.waitForFunction(() => document.getElementById('overall').classList.contains('done'), null, { timeout: 5000 });
  check('welcome: Done button once every step is ticked off', await welcome.isVisible('#finish [data-action=finish]'));
  const listed = await welcome.$$eval('#trusted li', (lis) => lis.map((li) => li.textContent));
  check('welcome: lists the sites you trusted', listed.length === 2 && listed.some((t) => t.includes('codes sent by text')), listed.join(' / '));
  // The README picture shows a fresh install, which hasn't trusted any sites yet.
  await welcome.evaluate(() => { document.getElementById('trusted-wrap').hidden = true; });
  await sleep(900);
  await welcome.screenshot({ path: path.join(shots, 'welcome-done.png'), fullPage: true });

  // Helper missing: the texts step shows the install command, and ticks itself once it's back.
  fs.rmSync(hostFile);
  await welcome.reload();
  await welcome.waitForFunction(() => document.querySelector('#step-texts').dataset.need === 'missing', null, { timeout: 8000 });
  check('welcome: no helper -> shows the install command', (await welcome.textContent('#install-cmd')).includes('install.sh | bash'));
  // Helper there but no Full Disk Access: shows the steps and the exact path to paste.
  registerHelper(lockedWrapper);
  await welcome.waitForFunction(() => document.querySelector('#step-texts').dataset.need === 'no-access', null, { timeout: 8000 });
  check('welcome: no access -> shows Full Disk Access steps with the helper path', (await welcome.textContent('#helper-path')).endsWith('pluck-messages'));
  await welcome.evaluate(() => document.querySelector('#step-texts').scrollIntoView({ block: 'center' }));
  await welcome.screenshot({ path: path.join(shots, 'welcome-fda.png') });
  registerHelper();
  await welcome.waitForFunction(() => document.querySelector('#step-texts').dataset.state === 'done', null, { timeout: 8000 });
  check('welcome: ticks itself off once access is given', true);
  await welcome.click('[data-forget="site.test|texts"]');
  await welcome.waitForFunction(() => document.querySelectorAll('#trusted li').length === 1);
  check('welcome: "Forget" takes a trusted site back', !(await trusted()).includes('site.test|texts'));
  await welcome.close();

  // 10. The Mail app, the fallback for email that isn't Gmail: its step only shows up once you pick it
  // in the Gmail step, and then it takes Gmail's place.
  const mailSetup = await context.newPage();
  await mailSetup.setViewportSize({ width: 900, height: 1000 });
  await mailSetup.goto(`chrome-extension://${extId}/welcome.html#mail`);
  const mailStep = () => mailSetup.evaluate(() => {
    const step = document.querySelector('#step-mail');
    return `${step.dataset.state}|${step.dataset.need}|${document.querySelector('#mail-status').textContent}`;
  });
  const mailNeeds = (need) => mailSetup.waitForFunction((n) => document.querySelector('#step-mail').dataset.need === n, need, { timeout: 8000 });
  const mailDone = () => mailSetup.waitForFunction(() => document.querySelector('#step-mail').dataset.state === 'done', null, { timeout: 8000 });
  const settings = () => popup.evaluate(() => chrome.storage.local.get(['mailApp', 'gmailSkipped']));
  await mailSetup.waitForFunction(() => document.querySelector('#step-gmail').dataset.state === 'done', null, { timeout: 8000 });
  const inReadsList = () => mailSetup.$eval('#reads-mail', (li) => !li.hidden); // in the list of what Pluck reads, under "Give Pluck your OK"
  const numbers = () => mailSetup.$$eval('.step:not(.extra):not([hidden]) .num', (nums) => nums.map((n) => n.textContent).join(''));
  check('Mail app: with Gmail connected, there is no Mail step at all', (await mailSetup.isHidden('#step-mail')) && (await inReadsList()) === false && (await numbers()) === '12345', await numbers());
  check('Mail app: the Gmail step has a quiet way to it', (await mailSetup.textContent('#skip-gmail')) === 'Not the email you use? Use the Mail app instead');
  await mailSetup.evaluate(() => document.querySelector('#step-gmail').scrollIntoView({ block: 'center' }));
  await sleep(300);
  await mailSetup.screenshot({ path: path.join(shots, 'welcome-gmail-normal.png') });

  // The watcher can take both at once (a setting from an earlier build): a code that arrives in the
  // Mail app is caught like any other.
  await popup.evaluate(() => chrome.storage.local.set({ mailApp: true }));
  await startOn('/');
  const mailSent = Date.now();
  mailIn({ from: 'Acme', address: 'no-reply@site.test', subject: 'Ihr Bestätigungscode', preview: 'Ihr Code lautet 618033. Er ist 10 Minuten gültig.' });
  await site.waitForFunction(() => document.getElementById('pluck-toast'), null, { timeout: 5000 });
  const mField = await site.evaluate(() => document.querySelector('[name=otp]').value);
  const mClip = await site.evaluate(() => navigator.clipboard.readText());
  check('Mail app: code filled in and copied', mField === '618033' && mClip === '618033', `field="${mField}", clipboard="${mClip}", ${Date.now() - mailSent}ms`);
  await popup.waitForFunction(() => document.querySelector('section.active')?.dataset.view === 'found');
  check('Mail app: popup says who sent it', (await popup.textContent('#found-meta')).startsWith('From Acme'), await popup.textContent('#found-meta'));

  // No Gmail (a Bluewin address, say): one click in the Gmail step, and the Mail app takes its place.
  await mailSetup.click('#skip-gmail');
  await mailSetup.waitForFunction(() => document.querySelector('#step-gmail').dataset.state === 'skipped');
  await mailDone();
  const picked = await settings();
  check('Mail app: one click swaps Gmail for the Mail app', picked.gmailSkipped === true && picked.mailApp === true && (await mailSetup.textContent('#skip-gmail')) === 'Use Gmail after all');
  check('Mail app: its step shows up, connected, and your OK lists it', (await mailStep()) === 'done|ready|Mail app connected.' && (await inReadsList()) === true && (await numbers()) === '123456', `${await mailStep()} ${await numbers()}`);
  await mailSetup.evaluate(() => { chrome.action.getUserSettings = async () => ({ isOnToolbar: true }); });
  await mailSetup.waitForFunction(() => document.getElementById('overall').classList.contains('done'), null, { timeout: 5000 });
  check('Mail app: with Gmail skipped, the Mail app counts as your email', true);
  await mailSetup.evaluate(() => { document.getElementById('trusted-wrap').hidden = true; window.scrollTo(0, 0); });
  await sleep(900);
  await mailSetup.screenshot({ path: path.join(shots, 'welcome-mail.png'), fullPage: true });
  await sleep(1200);
  gmail.hits.length = 0;
  await startOn('/');
  check('Mail app only: still says it watches your inbox', (await title()) === 'Watching your inbox', await title());
  // The preview doesn't show the code, so the email itself is read. Each digit has its own tag.
  mailIn({
    from: 'Zillow', address: 'no-reply@site.test', subject: 'Sign in to Zillow', preview: 'Hi there, here is what you asked for.',
    html: `<html><body><p>Your verification code is:</p><p>${[...'904512'].map((d) => `<b>${d}</b>`).join('')}</p><p>It expires in 10 minutes.</p></body></html>`,
  });
  await site.waitForFunction(() => document.getElementById('pluck-toast'), null, { timeout: 8000 });
  const dField = await site.evaluate(() => document.querySelector('[name=otp]').value);
  check('Mail app only: code read from inside the email', dField === '904512', `field="${dField}"`);
  check('Mail app only: Gmail is left alone', gmail.hits.length === 0, `${gmail.hits.length} Gmail requests`);
  await sleep(500);
  await site.screenshot({ path: path.join(shots, 'toast-mail.png') });
  await popup.waitForFunction(() => document.querySelector('section.active')?.dataset.view === 'found');
  await popup.screenshot({ path: path.join(shots, 'popup-found-mail.png') });

  // Texts skipped, with the helper there for the Mail app: a texted page falls back to email, and a
  // text that comes in is left alone.
  // The button is only on show while texts aren't connected, so it's pressed from inside the page here.
  const pressSkip = (tab) => tab.evaluate(() => document.querySelector('[data-action="skip-texts"]').click());
  await mailSetup.bringToFront();
  await pressSkip(mailSetup);
  await mailSetup.waitForFunction(() => document.querySelector('#step-texts').dataset.state === 'skipped');
  await startOn('/sms');
  check('texts skipped: a texted page watches the inbox, and says why', (await title()) === 'Watching your inbox' && (await popup.textContent('#problem')).startsWith('You skipped text messages'), await popup.textContent('#problem'));
  await popup.screenshot({ path: path.join(shots, 'popup-texts-skipped.png') });
  text('72975', 'Your Acme verification code is 979797.\n\n@site.test #979797');
  await sleep(1500);
  check('texts skipped: a text with a code is not read', (await view(popup)) === 'watching' && (await site.evaluate(() => document.querySelector('[name=otp]').value)) === '');
  mailIn({ from: 'Spam', address: 'no-reply@site.test', subject: 'Your code', preview: 'Your login code is 868686.', mailbox: 'Posta indesiderata' });
  await sleep(1200);
  check('Mail app: a code in a junk folder with an Italian name is left alone', (await view(popup)) === 'watching');
  mailIn({ from: 'Acme', address: 'no-reply@site.test', subject: 'Your code', preview: 'Your login code is 757575.' });
  await popup.waitForFunction(() => document.querySelector('section.active')?.dataset.view === 'found', null, { timeout: 5000 });
  check('texts skipped: an emailed code is still caught', (await popup.textContent('#code')) === '757575');
  // That unread text is still recent enough to be caught once texts are back: count it as used.
  await popup.evaluate(async () => {
    const { usedIds = [] } = await chrome.storage.local.get('usedIds');
    await chrome.storage.local.set({ usedIds: [...Array.from({ length: 20 }, (_, i) => `sms:${i + 1}`), ...usedIds] });
  });
  // Undone and skipped again in the middle of a run: texts are dropped from that run as well.
  await mailSetup.bringToFront();
  await pressSkip(mailSetup);
  await mailSetup.waitForFunction(() => document.querySelector('#step-texts').dataset.state === 'done', null, { timeout: 8000 });
  await startOn('/sms');
  check('texts taken back: a texted page watches texts again', (await title()) === 'Watching your texts', await title());
  await mailSetup.bringToFront();
  await pressSkip(mailSetup);
  await popup.waitForFunction(() => document.getElementById('watch-title').textContent === 'Watching your inbox', null, { timeout: 5000 });
  for (let i = 0; i < 20; i++) text('72975', 'Your Acme verification code is 646464.'); // past the numbers counted as used
  await sleep(1500);
  check('texts skipped during a run: they stop being read right away', (await view(popup)) === 'watching');
  await popup.evaluate(() => chrome.runtime.sendMessage({ to: 'background', type: 'stop' }));
  // The popup's setup link undoes the skip once. Skipping again after that survives a reload.
  const textsPage = await context.newPage();
  await textsPage.goto(`chrome-extension://${extId}/welcome.html#texts`);
  await textsPage.waitForFunction(() => document.querySelector('#step-texts').dataset.state === 'done', null, { timeout: 8000 });
  await pressSkip(textsPage);
  await textsPage.reload();
  await sleep(1000);
  check('texts skipped: a reload of the setup page keeps it that way', (await textsPage.evaluate(() => chrome.storage.local.get('textsSkipped'))).textsSkipped === true && (await textsPage.evaluate(() => document.querySelector('#step-texts').dataset.state)) === 'skipped');
  await pressSkip(textsPage); // the checks below use texts again
  await textsPage.waitForFunction(() => document.querySelector('#step-texts').dataset.state === 'done', null, { timeout: 8000 });
  await textsPage.close();
  await mailSetup.reload();
  await mailDone();

  // The site check works on the sender's address, here too.
  await startOn('/');
  mailIn({ from: 'Elsewhere', address: 'login@elsewhere.test', subject: 'Your code', preview: 'Your login code is 112358.' });
  await popup.waitForFunction(() => document.querySelector('section.active')?.dataset.view === 'found', null, { timeout: 5000 });
  const eField = await site.evaluate(() => document.querySelector('[name=otp]').value);
  check('Mail app: a code from another site is not typed in', eField === '' && (await popup.textContent('#copied-label')) === 'Copied, not filled in', `field="${eField}"`);

  // A helper from before the Mail app could be read: setup asks for an update, and the popup says so.
  registerHelper(oldWrapper);
  await mailSetup.reload();
  await mailNeeds('old');
  check('Mail app: an old helper -> setup shows the update command', (await mailSetup.textContent('#mail-update-cmd')).includes('install.sh | bash'), await mailStep());
  await startOn('/', false);
  await popup.waitForFunction(() => document.querySelector('section.active')?.dataset.view === 'nosource', null, { timeout: 5000 });
  check('Mail app: nothing to watch -> the popup says so at once', (await popup.textContent('#nosource-meta')).includes("can't read the Mail app"));
  await sleep(300);
  await popup.screenshot({ path: path.join(shots, 'popup-nosource.png') });
  // No Full Disk Access yet: the steps, with the helper's path to paste.
  registerHelper(lockedWrapper);
  await mailNeeds('no-access');
  check('Mail app: no access -> shows Full Disk Access steps with the helper path', (await mailSetup.textContent('#mail-helper-path')).endsWith('pluck-messages'));
  await mailSetup.evaluate(() => document.querySelector('#step-mail').scrollIntoView({ block: 'center' }));
  await mailSetup.screenshot({ path: path.join(shots, 'welcome-mail-fda.png') });
  registerHelper();
  await mailDone();
  check('Mail app: ticks itself off once access is given', true);

  // Both at once again, with Gmail signed out: the Mail app carries on alone.
  await popup.evaluate(() => chrome.storage.local.set({ gmailSkipped: false }));
  gmail.signedOut = true;
  await startOn('/');
  check('signed out of Gmail -> the Mail app carries on', (await popup.textContent('#problem')).includes('only the Mail app is watched'), await popup.textContent('#problem'));
  mailIn({ from: 'Acme', address: 'no-reply@site.test', subject: 'Your Acme code', preview: 'Your login code is 223606.' });
  await popup.waitForFunction(() => document.querySelector('section.active')?.dataset.view === 'found', null, { timeout: 5000 });
  check('...and still catches the code', (await popup.textContent('#code')) === '223606');
  gmail.signedOut = false;
  // Back to Gmail: the Mail step goes away again, and the Mail app is no longer read.
  await mailSetup.click('#skip-gmail');
  await mailSetup.waitForFunction(() => document.querySelector('#step-gmail').dataset.state === 'done', null, { timeout: 8000 });
  const back = await settings();
  check('Mail app: "Use Gmail after all" switches it off again', back.mailApp === false && back.gmailSkipped === false && (await mailSetup.isHidden('#step-mail')), JSON.stringify(back));
  await mailSetup.close();

  // 11. Signed out of Gmail (on an email page, so texts aren't watched).
  gmail.signedOut = true;
  await startOn('/', false);
  await popup.waitForFunction(() => document.querySelector('section.active')?.dataset.view === 'signedout', null, { timeout: 4000 });
  check('signed out -> asks you to sign in', true);
  await sleep(400);
  await popup.screenshot({ path: path.join(shots, 'popup-signedout.png') });

  check('Gmail requests went to the fake server', gmail.hits.length > 0, `${gmail.hits.length} requests`);

  // 12. "Check it's me": switched on from the welcome page, with a stand-in for Touch ID.
  gmail.signedOut = false;
  gmail.updatesBroken = false;
  const fingerprint = async (tab, keys = []) => {
    const cdp = await context.newCDPSession(tab);
    await cdp.send('WebAuthn.enable');
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: { protocol: 'ctap2', transport: 'internal', hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
    });
    for (const credential of keys) await cdp.send('WebAuthn.addCredential', { authenticatorId, credential });
    return {
      matches: (yes) => cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: yes }),
      keys: async () => (await cdp.send('WebAuthn.getCredentials', { authenticatorId })).credentials,
    };
  };
  const setup = await context.newPage();
  await setup.goto(`chrome-extension://${extId}/welcome.html`);
  const sensor = await fingerprint(setup);
  await setup.reload();
  await setup.waitForFunction(() => !document.getElementById('lock-switch').disabled, null, { timeout: 4000 });
  check('lock: off until you switch it on', (await setup.evaluate(() => document.getElementById('lock-switch').ariaChecked)) === 'false');
  await setup.click('#lock-switch');
  await setup.waitForFunction(() => document.getElementById('step-lock').dataset.state === 'done', null, { timeout: 4000 });
  check('lock: switches on after a fingerprint', true);

  const lockPage = () => context.pages().find((p) => p.url().endsWith('/lock.html'));
  const until = async (test, ms = 4000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (await test()) return true;
    return false;
  };
  await startOn('/');
  check('lock: a fresh check lets you straight in', !lockPage());
  await popup.evaluate(() => chrome.runtime.sendMessage({ to: 'background', type: 'stop' }));

  await popup.evaluate(() => chrome.storage.session.set({ unlockedAt: Date.now() - 31 * 60 * 1000 }));
  gmail.hits.length = 0;
  await startOn('/', false);
  check('lock: asks again after 30 minutes', await until(() => lockPage()));
  const asking = lockPage();
  const finger = await fingerprint(asking, await sensor.keys());
  await finger.matches(false);
  await asking.reload();
  await asking.waitForFunction(() => !document.getElementById('lock-again').hidden, null, { timeout: 8000 });
  await asking.screenshot({ path: path.join(shots, 'lock.png') });
  await popup.evaluate(() => chrome.runtime.sendMessage({ to: 'background', type: 'unlocked' }));
  check('lock: the wrong finger gets nowhere, and nothing is read', (await view(popup)) === 'locked' && gmail.hits.length === 0, `${gmail.hits.length} Gmail requests`);
  await finger.matches(true);
  await asking.click('#lock-again');
  await popup.waitForFunction(() => document.querySelector('section.active')?.dataset.view === 'watching', null, { timeout: 5000 });
  check('lock: the right one starts watching and closes the window', await until(() => !lockPage()));
  await sleep(1200);
  gmail.updates.push(email('Acme', 'Your Acme verification code', 'Your verification code is 606060.'));
  await site.waitForFunction(() => document.querySelector('[name=otp]').value === '606060', null, { timeout: 5000 });
  check('lock: the code goes into the page you started from', true);

  await setup.bringToFront();
  await sensor.matches(false);
  await setup.click('#lock-switch');
  await setup.waitForFunction(() => document.getElementById('lock-status').textContent.includes('still on'), null, { timeout: 8000 });
  check("lock: can't be switched off without the check", (await popup.evaluate(() => chrome.storage.local.get('lock'))).lock?.id);
  await sensor.matches(true);
  await setup.click('#lock-switch');
  await setup.waitForFunction(() => document.getElementById('step-lock').dataset.state === 'off', null, { timeout: 4000 });
  check('lock: switches off with it', true);
  await setup.close();

  // 13. Taking the OK back: Pluck won't watch again until you allow it.
  const again = await context.newPage();
  await again.goto(`chrome-extension://${extId}/welcome.html`);
  await again.waitForFunction(() => document.querySelector('#step-consent').dataset.state === 'done');
  await again.click('[data-action="revoke"]');
  await again.waitForFunction(() => document.querySelector('#step-gmail').dataset.state === 'waiting');
  await startOn('/', false);
  await popup.waitForFunction(() => document.querySelector('section.active')?.dataset.view === 'consent', null, { timeout: 4000 });
  check("OK taken back: Pluck won't start watching", true);
  await again.close();
} catch (e) {
  check('test run', false, e.message);
  // What Pluck itself thought was going on, to make a failure easier to explain.
  const state = await popup?.evaluate(() => chrome.storage.session.get('state')).catch(() => null);
  console.log('Pluck state at the failure:', JSON.stringify(state?.state ?? null, null, 2));
  console.log(e.stack?.split('\n').find((l) => l.includes('e2e.mjs')) ?? '');
} finally {
  await context.close();
  server.close();
  fs.chmodSync(lockedDir, 0o700);
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

const failed = results.filter((r) => !r).length;
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
