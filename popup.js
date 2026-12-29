// Opening the popup starts watching right away. It shows whatever the watcher is doing.
import { isLocked } from './lock.js';

const WATCH_MS = 3 * 60 * 1000;
const KEEP_RESULT_MS = 20 * 1000; // reopening the popup within 20s shows the last code instead of restarting

const MAIL_BROKEN = ['missing', 'old', 'no-access', 'no-db', 'unsupported', 'stopped'];

const $ = (sel) => document.querySelector(sel);
const send = (type) => chrome.runtime.sendMessage({ to: 'background', type });
let state = { status: 'idle' };

const ago = (ms) => (ms < 60000 ? `${Math.max(1, Math.round(ms / 1000))}s ago` : `${Math.round(ms / 60000)} min ago`);
const clock = (ms) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function render() {
  for (const section of document.querySelectorAll('section')) {
    section.classList.toggle('active', section.dataset.view === state.status);
  }
  $('#account').textContent = state.account ?? '';
  // What's being watched, and whether text messages work.
  const textsOn = state.sms === 'ok' || state.sms === 'starting';
  const textsBroken = ['missing', 'no-access', 'no-db', 'stopped'].includes(state.sms);
  $('#watch-title').textContent =
    state.email && textsOn ? 'Watching email and texts' : textsOn ? 'Watching your texts' : 'Watching your inbox';
  $('#reason').hidden = !state.reason;
  $('#reason').textContent = state.reason ?? '';
  const textsMissed = state.sms === 'skipped' && state.channel === 'sms'; // the code was texted, and you skipped texts
  const textsProblem = textsMissed
    ? 'You skipped text messages, so your email is watched instead.'
    : textsBroken && state.channel === 'sms'
      ? state.sms === 'no-access'
        ? "Pluck's Messages helper needs Full Disk Access, so your email is watched instead."
        : "Text messages aren't set up yet, so your email is watched instead."
      : null;
  // The Mail app is switched on but can't be read (helper missing or too old, no Full Disk Access…).
  const mailBroken = MAIL_BROKEN.includes(state.mail);
  const mailProblem = mailBroken
    ? state.gmail
      ? "The Mail app can't be read yet, so only Gmail is watched."
      : "The Mail app can't be read yet."
    : null;
  const problem = state.problem ?? (textsMissed && mailProblem ? `You skipped text messages. ${mailProblem}` : (textsProblem ?? mailProblem));
  $('#problem').hidden = !problem;
  $('#problem').textContent = problem ?? '';
  $('#setup-texts').hidden = !textsBroken && !textsMissed;
  $('#setup-texts').textContent = state.sms === 'no-access' ? 'Fix text messages' : 'Set up text messages';
  $('#setup-mail').hidden = !mailBroken;
  const note = state.reading
    ? `Opening ${state.reading}'s email to read the code…`
    : state.unreadable
      ? `${state.unreadable.from}'s email had no code in it. Still watching.`
      : '';
  $('#reading').hidden = !note;
  $('#reading').textContent = note;

  const hit = state.hit;
  if (state.status === 'found' && hit) {
    $('#code').textContent = hit.code;
    const held = Boolean(state.warn && !state.filled);
    $('#copied').classList.toggle('held', held);
    $('#copied-label').textContent = state.filled
      ? (state.copied ? 'Filled in and copied' : 'Filled in')
      : held
        ? (state.copied ? 'Copied, not filled in' : 'Not filled in')
        : (state.copied ? 'Copied to clipboard' : 'Click the code to copy it');
    // The site check: why the code wasn't typed in, and the way to fill it in anyway.
    const w = state.warn;
    const why = !held
      ? ''
      : w.why === 'other-site'
        ? `It came from ${w.from}, but this page is ${w.page}. Check the address before you paste.`
        : w.why === 'public-page'
          ? `Anyone can make a page on ${w.host}.`
          : `Pluck can't tell if this ${hit.source === 'sms' ? 'text' : 'email'} is for ${w.page}.`;
    $('#site-warn').hidden = !why;
    $('#site-warn').textContent = why;
    $('#trust').hidden = !(held && w.canFill && state.held);
    $('#trust').textContent = w?.remember ? `Fill in & trust ${w.page}` : 'Fill in once';
    if (!state.copied) copy(); // the background copy failed; the popup has focus, so try here
  }
  if (state.status === 'nocode' && hit) {
    // An email from the Mail app has no link to open; it's waiting in the Mail app.
    const inMail = hit.source === 'mail';
    $('#nocode-meta').textContent = `Pluck couldn't find the code in ${hit.from}'s email.${inMail ? ' Have a look in the Mail app.' : ''}`;
    $('#open-email').hidden = inMail;
  }
  if (state.status === 'nosource') {
    $('#nosource-meta').textContent = MAIL_BROKEN.includes(state.mail)
      ? "Pluck can't read the Mail app yet. Setup shows what's missing."
      : 'Connect your email in setup, and Pluck can catch your codes.';
  }
  tick();
}

function tick() {
  if (state.status === 'watching') $('#elapsed').textContent = clock(Date.now() - state.startedAt);
  if (state.status === 'found' && state.hit) {
    const by = state.hit.source === 'sms' ? 'Text from' : 'From';
    $('#found-meta').textContent = `${by} ${state.hit.from} · arrived ${ago(Date.now() - state.hit.issued)}`;
  }
}

async function copy() {
  try {
    await navigator.clipboard.writeText(state.hit.code);
    $('#copied-label').textContent = state.copied ? 'Copied again' : 'Copied to clipboard';
    state.copied = true;
  } catch {
    $('#copied-label').textContent = 'Select the code and copy it';
  }
}

function startWatching() {
  // Show the watching screen at once; the real state follows a moment later.
  state = { ...state, status: 'watching', startedAt: Date.now(), problem: null };
  render();
  send('start');
}

const actions = {
  start: startWatching,
  stop: () => send('stop'),
  unlock: () => send('start'),
  copy,
  open: () => chrome.tabs.create({ url: state.hit?.link || 'https://mail.google.com/' }),
  gmail: () => chrome.tabs.create({ url: `https://mail.google.com/mail/u/${$('#account-index').value}/` }),
  shortcuts: () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }),
  setup: () => chrome.tabs.create({ url: chrome.runtime.getURL('welcome.html#texts') }),
  'setup-mail': () => chrome.tabs.create({ url: chrome.runtime.getURL('welcome.html#mail') }),
  welcome: () => chrome.tabs.create({ url: chrome.runtime.getURL('welcome.html') }),
  trust: () => chrome.runtime.sendMessage({ to: 'background', type: 'trust' }),
};

document.addEventListener('click', (e) => {
  const target = e.target.closest('[data-action], #code');
  if (!target) return;
  if (target.id === 'code') return copy();
  actions[target.dataset.action]?.();
});

$('#autofill').addEventListener('change', (e) => chrome.storage.local.set({ autofill: e.target.checked }));

$('#account-index').addEventListener('change', async (e) => {
  await chrome.storage.local.set({ account: Number(e.target.value) });
  state.account = null;
  startWatching();
});

// Gmail skipped or taken back on the welcome page while the popup is open.
chrome.storage.local.onChanged.addListener((changes) => {
  if (changes.gmailSkipped) $('#account-picker').hidden = Boolean(changes.gmailSkipped.newValue);
});

chrome.storage.session.onChanged.addListener((changes) => {
  if (!changes.state) return;
  state = changes.state.newValue ?? { status: 'idle' };
  render();
});

async function init() {
  const [{ state: saved }, { account = 0, autofill = true, consent, gmailSkipped = false }, commands] = await Promise.all([
    chrome.storage.session.get('state'),
    chrome.storage.local.get(['account', 'autofill', 'consent', 'gmailSkipped']),
    chrome.commands.getAll(),
  ]);
  $('#account-index').value = String(account);
  $('#account-picker').hidden = gmailSkipped; // it picks the Gmail account, and Gmail isn't watched
  $('#autofill').checked = autofill;

  const shortcut = commands.find((c) => c.name === 'start-watching')?.shortcut;
  $('#shortcut').textContent = shortcut ? `Tip: ${shortcut} starts this from any tab` : 'Set a keyboard shortcut';

  state = saved ?? { status: 'idle' };
  setInterval(tick, 250);
  if (!consent) {
    // Nothing is read before you say OK on the welcome page.
    state = { status: 'consent' };
    return render();
  }
  const stuck = state.status === 'watching' && Date.now() - state.startedAt > WATCH_MS + 15000;
  const recent = state.status === 'found' && Date.now() - (state.finishedAt ?? 0) < KEEP_RESULT_MS;

  if ((state.status === 'watching' && !stuck) || recent) return render();
  if (await isLocked()) {
    // The background opens the small window that asks for Touch ID, and starts watching after it.
    state = { status: 'locked' };
    render();
    return send('start');
  }
  startWatching();
}

init();
