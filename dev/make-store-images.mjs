// Makes the Chrome Web Store pictures: five 1280×800 screenshots and the 440×280 promo tile.
// They use the look of dariangermann.com/pluck: light and dark taking turns, two-tone headlines, and the
// bird carrying the code. Pluck's card and welcome page in them are the real ones (see pictures.mjs).
// Run: node dev/make-store-images.mjs [folder]   (or: npm run store-images -- [folder] in dev/)
// Without a folder, they go to dist/store-images/.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bird, digits, draw, name, welcome, win } from './pictures.mjs';

const out = path.resolve(process.argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'store-images'));

const screens = [
  {
    file: 'screenshot-1.png',
    html: `
      <svg class="wire" viewBox="0 0 1280 800"><path d="M496 226 C546 222 500 112 562 106"/></svg>
      <div class="card" style="left:64px;top:132px;width:430px">
        <div class="from"><i>A</i>Acme<small>now</small></div>
        <p>Your verification code is <b>${digits}</b></p>
      </div>
      ${win({
        style: 'left:690px;top:84px;width:526px;height:388px',
        host: 'acme.com',
        rest: '/login',
        body: `<div class="login" style="padding:36px 40px"><h2>Check your email</h2><p>We sent a 6-digit code to y••••@example.com</p><div class="boxes">${[...digits].map((d) => `<i>${d}</i>`).join('')}</div><div class="verify">Verify</div></div>`,
      })}
      ${bird('left:546px;top:44px;width:132px;height:132px', 14)}
      <div class="tag" style="left:549px;top:170px">${digits}</div>
      <h1 style="left:60px;top:528px;font-size:116px">Verification codes,<br><span>caught mid-air.</span></h1>`,
  },
  {
    file: 'screenshot-2.png',
    body: 'black',
    html: `
      <h1 style="left:64px;top:84px">It won't fall<br><span>for fake sites.</span></h1>
      <p class="sub" style="left:66px;bottom:60px;width:440px">${name} only types a code into the site that sent it. On a look-alike page, it holds the code back and warns you.</p>
      ${win({
        style: 'left:640px;top:84px;width:760px;height:800px',
        host: 'acme-login.net',
        rest: '/verify',
        off: true,
        body: '<div class="login" style="padding:40px 44px;width:594px"><h2>Check your email</h2><p>Enter the 6-digit code Acme sent you.</p><div class="field empty">Enter code</div></div>',
      })}
      <div class="toast" style="left:722px;top:388px"><div style="zoom:1.62" id="toast"></div></div>`,
    toast: {
      code: digits, from: 'Acme', link: '', source: 'email', copied: true, filled: null, ageMs: 1000, pasteKey: '⌘V',
      warn: { why: 'other-site', page: 'acme-login.net', host: 'acme-login.net', from: 'acme.com', canFill: true, remember: true },
    },
  },
  {
    file: 'screenshot-3.png',
    html: `
      <h1 style="left:60px;top:64px">From your inbox,<br><span>or your texts.</span></h1>
      <p class="sub" style="left:842px;top:78px;width:374px">${name} reads the page to know where the code went. Texts need a Mac that gets your iPhone's messages.</p>
      <svg class="wire" viewBox="0 0 1280 800"><path d="M502 400 C600 400 590 496 688 500"/><path d="M502 612 C600 612 590 508 688 504"/></svg>
      <div class="card" style="left:64px;top:312px;width:436px">
        <p class="label">Gmail</p>
        <div class="from"><i>A</i>Acme<small>now</small></div>
        <p>Your verification code is <b>${digits}</b></p>
      </div>
      <div class="card" style="left:64px;top:540px;width:436px">
        <p class="label">Messages</p>
        <span class="bubble">Acme: ${digits} is your code.</span>
      </div>
      ${win({
        style: 'left:690px;top:312px;width:700px;height:600px',
        host: 'acme.com',
        rest: '/login',
        body: `<div class="login" style="padding:38px 40px;width:520px"><h2>Enter your code</h2><div class="field">${digits}</div></div>`,
      })}
      <div class="toast" style="left:758px;top:572px"><div style="zoom:1.46" id="toast"></div></div>`,
    toast: { code: digits, from: 'Acme', link: '', source: 'email', copied: true, filled: 'field', ageMs: 1000, pasteKey: '⌘V' },
  },
  {
    file: 'screenshot-4.png',
    body: 'mint',
    html: `
      <h1 style="left:64px;top:84px">Ready in<br><span>a minute.</span></h1>
      <p class="sub" style="left:66px;bottom:60px;width:410px">The welcome page checks each step and ticks it off. No passwords, no keys.</p>
      <div class="win" style="left:530px;top:84px;width:690px;height:760px;background:var(--paper)">
        ${welcome('width:690px;height:760px', { only: 'steps', css: 'body { zoom: 1.04; } main { padding: 24px 22px; max-width: none; }' })}
      </div>`,
  },
  {
    file: 'screenshot-5.png',
    html: `
      <style>
        .cell { top: 356px; height: 380px; width: 276px; padding: 26px 28px; border-radius: 30px; background: var(--card-paper); box-shadow: 0 0 0 1px var(--line-paper); display: flex; flex-direction: column; }
        .cell.black { background: var(--black); color: var(--ink); --soft: var(--soft-black); box-shadow: none; }
        .cell.mint { background: var(--mint); --soft: #2f574e; box-shadow: none; }
        .cell h3 { font-size: 22px; font-weight: 600; color: var(--soft); }
        .cell strong { margin-top: 14px; font-size: 128px; line-height: 0.95; font-weight: 800; letter-spacing: -0.065em; white-space: nowrap; }
        .cell strong small { margin-left: 8px; font-size: 40px; letter-spacing: -0.04em; }
        .cell strong.word { font-size: 43px; line-height: 1.02; letter-spacing: -0.045em; white-space: normal; }
        .cell p { margin-top: auto; font-size: 22px; line-height: 1.32; color: var(--soft); }
      </style>
      <h1 style="left:60px;top:84px">Everything stays<br><span>on your computer.</span></h1>
      <div class="cell black" style="left:64px"><h3>Servers</h3><strong>0</strong><p>No account, no analytics and no ads.</p></div>
      <div class="cell" style="left:356px"><h3>Watching</h3><strong>3<small>min</small></strong><p>At most, and only after you click it.</p></div>
      <div class="cell" style="left:648px"><h3>Fresh only</h3><strong>2<small>min</small></strong><p>Older messages are ignored.</p></div>
      <div class="cell mint" style="left:940px"><h3>Your OK first</h3><strong class="word">Nothing is read until you allow it.</strong><p>It can ask for Touch ID first, too.</p></div>`,
  },
  {
    file: 'promo-small.png',
    size: [440, 280],
    body: 'black',
    html: `
      <svg class="wire" viewBox="0 0 440 280"><path d="M-10 128 C70 160 130 74 236 94"/></svg>
      ${bird('left:230px;top:16px;width:168px;height:168px', 12)}
      <h1 style="left:24px;top:156px;font-size:104px;line-height:1">${name}</h1>`,
  },
];

draw(out, screens);
console.log(`wrote ${screens.length - 1} screenshots and the promo tile to ${out}`);
