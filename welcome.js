// The welcome page: checks each setup step live and ticks it off by itself.
import { fetchFeed, feedUrl, SignedOutError } from './feed.js';
import { fillCode } from './fill.js';
import { showToast } from './toast.js';

const INSTALL_CMD = 'curl -fsSL https://raw.githubusercontent.com/germanndarian/swoop/main/install.sh | bash';

const $ = (sel) => document.querySelector(sel);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const done = { pin: false, gmail: false };

function setStep(sel, state, status) {
  const step = $(sel);
  step.dataset.state = state;
  if (status != null) step.querySelector('.status').textContent = status;
  const left = Object.values(done).filter((ok) => !ok).length;
  $('#overall').classList.toggle('done', left === 0);
  $('#overall-text').textContent = left === 0 ? "You're all set" : `${left} step${left > 1 ? 's' : ''} left`;
}

// Runs a check now and then again and again; `next` says how long to wait (ms) after each run.
function keepChecking(check, next) {
  (async function loop() {
    await check();
    setTimeout(loop, next());
  })();
}

// --- 1. Pinned to the toolbar? ---
async function checkPin() {
  try {
    const { isOnToolbar } = await chrome.action.getUserSettings();
    done.pin = isOnToolbar;
    setStep('#step-pin', isOnToolbar ? 'done' : 'todo', isOnToolbar ? 'Pinned. Swoop is in your toolbar.' : 'Not pinned yet.');
  } catch {
    done.pin = true; // this Chrome can't tell us; don't hold anyone up over it
    setStep('#step-pin', 'done', 'Swoop is installed.');
  }
}

// --- 2. Signed in to Gmail? ---
let account = 0;
async function checkGmail() {
  try {
    const feed = await fetchFeed(feedUrl(account), AbortSignal.timeout(8000));
    done.gmail = true;
    setStep('#step-gmail', 'done', `Connected to ${feed.account ?? 'Gmail'}.`);
  } catch (e) {
    done.gmail = false;
    if (e instanceof SignedOutError) setStep('#step-gmail', 'todo', "You're not signed in to Gmail in this Chrome yet.");
    else setStep('#step-gmail', 'problem', "Can't reach Gmail right now. Check your internet connection.");
  }
}

// --- 3. Text messages (Mac only, optional) ---
let texts = 'checking';
let textsSkipped = false;

// Starts the helper, waits for its first answer, and closes it. It asks for texts from an
// hour in the future, so it never reads any messages.
function askHelper() {
  return new Promise((resolve) => {
    let port;
    try {
      port = chrome.runtime.connectNative('com.swoop.messages');
    } catch {
      return resolve({ state: 'missing' });
    }
    let settled = false;
    const end = (result) => {
      if (settled) return;
      settled = true;
      try {
        port.disconnect();
      } catch {}
      resolve(result);
    };
    port.onMessage.addListener((m) => {
      if (m.type === 'ready') end({ state: 'ready', path: m.path });
      else if (m.type === 'error') end({ state: m.code === 'no-db' ? 'no-db' : 'no-access', path: m.path });
    });
    port.onDisconnect.addListener(() => {
      const error = chrome.runtime.lastError?.message ?? '';
      end({ state: /not found|forbidden|access/i.test(error) ? 'missing' : 'stopped' });
    });
    port.postMessage({ type: 'watch', since: Date.now() + 60 * 60 * 1000 });
    setTimeout(() => end({ state: 'stopped' }), 5000);
  });
}

async function checkTexts() {
  if (textsSkipped || texts === 'ready') return;
  const { state, path } = await askHelper();
  texts = state;
  if (path) $('#helper-path').textContent = path;
  const step = $('#step-texts');
  step.dataset.need = state === 'stopped' ? 'missing' : state;
  const view = {
    ready: ['done', 'Texts connected.'],
    missing: ['todo', 'Not set up yet.'],
    'no-access': ['problem', 'Almost there: macOS needs your OK.'],
    'no-db': ['problem', "Your Mac isn't receiving texts yet."],
    stopped: ['problem', "The helper didn't answer. Run the install command again:"],
  }[state];
  setStep('#step-texts', ...view);
}

async function setTextsSkipped(skip) {
  textsSkipped = skip;
  await chrome.storage.local.set({ textsSkipped: skip });
  const step = $('#step-texts');
  step.querySelector('.skip').textContent = skip ? 'Set up text messages after all' : 'Skip, I only need email';
  if (skip) setStep('#step-texts', 'skipped', 'Skipped. Swoop watches your email only.');
  else {
    texts = 'checking';
    setStep('#step-texts', 'checking', 'Checking…');
    checkTexts();
  }
}

// --- 4. Try it ---
let pasteKey = '⌘V';
async function demo() {
  const button = $('#demo');
  button.disabled = true;
  button.textContent = 'Waiting for the code…';
  $('#demo-code').value = '';
  await sleep(1300);
  const code = String(100000 + Math.floor(Math.random() * 900000));
  const filled = fillCode(code);
  let copied = false;
  try {
    await navigator.clipboard.writeText(code);
    copied = true;
  } catch {}
  showToast({ code, from: 'Swoop demo', link: '', source: 'email', copied, filled, ageMs: 1000, pasteKey });
  button.disabled = false;
  button.textContent = 'Send another';
  $('#demo-done').hidden = false;
  $('#step-try').dataset.state = 'done';
}

// --- Site check: the sites you said yes to anyway, and a way to take that back ---
async function showTrusted() {
  const { trusted = [] } = await chrome.storage.local.get('trusted');
  $('#trusted-wrap').hidden = trusted.length === 0;
  $('#trusted').replaceChildren(
    ...trusted.map((key) => {
      const [page, from] = key.split('|');
      const li = document.createElement('li');
      const what = document.createElement('span');
      const b = document.createElement('b');
      b.textContent = page;
      const source = from === 'texts' ? 'codes sent by text' : from === 'email' ? 'code emails' : `codes from ${from}`;
      what.append(b, ` · ${source}`);
      const forget = document.createElement('button');
      forget.className = 'copy';
      forget.textContent = 'Forget';
      forget.dataset.forget = key;
      li.append(what, forget);
      return li;
    }),
  );
}

async function forget(key) {
  const { trusted = [] } = await chrome.storage.local.get('trusted');
  await chrome.storage.local.set({ trusted: trusted.filter((k) => k !== key) });
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.trusted) showTrusted();
});

// --- Buttons ---
const actions = {
  gmail: () => chrome.tabs.create({ url: `https://mail.google.com/mail/u/${account}/` }),
  fda: () => {
    location.href = 'x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles';
  },
  'skip-texts': () => setTextsSkipped(!textsSkipped),
  demo,
};

document.addEventListener('click', async (e) => {
  const forgetButton = e.target.closest('[data-forget]');
  if (forgetButton) return forget(forgetButton.dataset.forget);
  const copyButton = e.target.closest('[data-copy]');
  if (copyButton) {
    await navigator.clipboard.writeText($(`#${copyButton.dataset.copy}`).textContent.trim());
    copyButton.textContent = 'Copied';
    copyButton.classList.add('copied');
    setTimeout(() => {
      copyButton.textContent = 'Copy';
      copyButton.classList.remove('copied');
    }, 1600);
    return;
  }
  const action = e.target.closest('[data-action]')?.dataset.action;
  if (action) actions[action]?.();
});

$('#account-index').addEventListener('change', async (e) => {
  account = Number(e.target.value);
  await chrome.storage.local.set({ account });
  setStep('#step-gmail', 'checking', 'Checking…');
  checkGmail();
});

// --- Start ---
(async () => {
  const [{ os }, saved, commands] = await Promise.all([
    chrome.runtime.getPlatformInfo(),
    chrome.storage.local.get(['account', 'textsSkipped']),
    chrome.commands.getAll(),
  ]);
  account = saved.account ?? 0;
  $('#account-index').value = String(account);
  $('#install-cmd').textContent = INSTALL_CMD;
  pasteKey = os === 'mac' ? '⌘V' : 'Ctrl+V';
  const shortcut = commands.find((c) => c.name === 'start-watching')?.shortcut;
  if (shortcut) $('#shortcut-hint').textContent = `(or press ${shortcut}) `;

  showTrusted();
  keepChecking(checkPin, () => (done.pin ? 10000 : 1500));
  keepChecking(checkGmail, () => (done.gmail ? 15000 : 3000));

  if (os === 'mac') {
    $('#step-texts').hidden = false;
    if (saved.textsSkipped) await setTextsSkipped(true);
    keepChecking(checkTexts, () => 2500);
    if (location.hash === '#texts') {
      if (textsSkipped) await setTextsSkipped(false);
      $('#step-texts').scrollIntoView({ block: 'center' });
    }
  } else {
    $('#try-num').textContent = '3';
  }
})();
