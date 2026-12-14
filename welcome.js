// The welcome page: checks each setup step live and ticks it off by itself.
import { fetchAccount, feedUrl, SignedOutError } from './feed.js';
import { fillCode } from './fill.js';
import { canCheck, checkName, isOn, turnOff, turnOn } from './lock.js';
import { showToast } from './toast.js';

// Pluck loaded from its folder has this fixed ID. Pluck from the Chrome Web Store has another one,
// and only needs the Messages helper from the installer, not the extension files.
// The command runs install.sh from one fixed commit, the same one dariangermann.com/pluck shows, so a
// change on main can't change what this command does. Move both to the new commit with each release.
const DEV_ID = 'lhfcjmeiekjabacidebgfmmnbofoknah';
const INSTALL_COMMIT = '6a82b8c11ec1cd1f998d0a3daa2edbabb042ed49';
const INSTALL_CMD =
  `curl -fsSL https://raw.githubusercontent.com/germanndarian/pluck/${INSTALL_COMMIT}/install.sh | bash` +
  (chrome.runtime.id === DEV_ID ? '' : ' -s -- --helper-only');

const $ = (sel) => document.querySelector(sel);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const done = { pin: false, consent: false, gmail: false };
let consent = false; // nothing is read before you click Allow

function setStep(sel, state, status) {
  const step = $(sel);
  step.dataset.state = state;
  if (status != null) step.querySelector('.status').textContent = status;
  const left = Object.values(done).filter((ok) => !ok).length;
  $('#overall').classList.toggle('done', left === 0);
  $('#overall-text').textContent = left === 0 ? "You're all set" : `${left} step${left > 1 ? 's' : ''} left`;
  showFinish();
}

// The end of the page: once every step is ticked off, with texts skipped or not there at all counting too,
// a Done button appears that goes to Pluck's website.
const WEBSITE = 'https://dariangermann.com/pluck/';
function showFinish() {
  const textsStep = $('#step-texts');
  const finished =
    Object.values(done).every(Boolean) &&
    (textsStep.hidden || ['done', 'skipped'].includes(textsStep.dataset.state)) &&
    $('#step-try').dataset.state === 'done';
  const finish = $('#finish');
  if (finish.hidden !== finished) return; // already right
  finish.hidden = !finished;
  if (!finished) return;
  // Let the last tick be seen first, then bring the button into view.
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  setTimeout(() => finish.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }), 900);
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
    setStep('#step-pin', isOnToolbar ? 'done' : 'todo', isOnToolbar ? 'Pinned. Pluck is in your toolbar.' : 'Not pinned yet.');
  } catch {
    done.pin = true; // this Chrome can't tell us; don't hold anyone up over it
    setStep('#step-pin', 'done', 'Pluck is installed.');
  }
}

// --- 2. Your OK ---
function showConsent() {
  done.consent = consent;
  setStep('#step-consent', consent ? 'done' : 'todo', consent ? 'Done. Pluck may read your codes while it watches.' : 'Pluck needs your OK before it reads anything.');
  if (!consent) {
    done.gmail = false;
    setStep('#step-gmail', 'waiting', 'Waiting for your OK above.');
    if (!textsSkipped) setStep('#step-texts', 'waiting', 'Waiting for your OK above.');
  }
}

async function setConsent(yes) {
  consent = yes;
  if (yes) await chrome.storage.local.set({ consent: { at: Date.now() } });
  else {
    await chrome.storage.local.remove('consent');
    chrome.runtime.sendMessage({ to: 'background', type: 'stop' }).catch(() => {});
  }
  texts = 'checking';
  showConsent();
  if (yes) {
    setStep('#step-gmail', 'checking', 'Checking…');
    checkGmail();
    if (!textsSkipped) checkTexts();
  }
}

// --- 3. Signed in to Gmail? ---
let account = 0;
async function checkGmail() {
  if (!consent) return;
  try {
    const address = await fetchAccount(feedUrl(account), AbortSignal.timeout(8000));
    done.gmail = true;
    setStep('#step-gmail', 'done', `Connected to ${address ?? 'Gmail'}.`);
  } catch (e) {
    done.gmail = false;
    if (e instanceof SignedOutError) setStep('#step-gmail', 'todo', "You're not signed in to Gmail in this Chrome yet.");
    else setStep('#step-gmail', 'problem', "Can't reach Gmail right now. Check your internet connection.");
  }
}

// --- 4. Text messages (Mac only, optional) ---
let texts = 'checking';
let textsSkipped = false;

// Starts the helper, waits for its first answer, and closes it. It asks for texts from an
// hour in the future, so it never reads any messages.
function askHelper() {
  return new Promise((resolve) => {
    let port;
    try {
      port = chrome.runtime.connectNative('com.pluck.messages');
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
  if (!consent || textsSkipped || texts === 'ready') return;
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
  if (skip) setStep('#step-texts', 'skipped', 'Skipped. Pluck watches your email only.');
  else if (!consent) setStep('#step-texts', 'waiting', 'Waiting for your OK above.');
  else {
    texts = 'checking';
    setStep('#step-texts', 'checking', 'Checking…');
    checkTexts();
  }
}

// --- 5. Try it ---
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
  showToast({ code, from: 'Pluck demo', link: '', source: 'email', copied, filled, ageMs: 1000, pasteKey });
  button.disabled = false;
  button.textContent = 'Send another';
  $('#demo-done').hidden = false;
  $('#step-try').dataset.state = 'done';
  showFinish();
}

// --- Check it's me: asks for Touch ID (or Windows Hello) before Pluck starts. Off until you switch it on. ---
async function showLock(problem) {
  const [on, possible, name] = await Promise.all([isOn(), canCheck(), checkName()]);
  $('#step-lock').dataset.state = on ? 'done' : 'off';
  $('#lock-switch').setAttribute('aria-checked', String(on));
  $('#lock-switch').disabled = !on && !possible;
  $('#lock-status').textContent =
    problem ??
    (on
      ? `On. Pluck asks for ${name} when you use it, at most once every 30 minutes.`
      : possible
        ? `Let Pluck ask for ${name} when you use it, at most once every 30 minutes.`
        : `This browser can't use ${name} on this computer.`);
}

async function switchLock() {
  const on = await isOn();
  const name = await checkName();
  $('#lock-switch').disabled = true;
  $('#lock-status').textContent = `Waiting for ${name}…`;
  let problem;
  try {
    await (on ? turnOff() : turnOn());
  } catch {
    problem = `That didn't go through, so it's still ${on ? 'on' : 'off'}. Click the switch to try again.`;
  }
  await showLock(problem);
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
  consent: () => setConsent(true),
  revoke: () => setConsent(false),
  finish: () => {
    location.href = WEBSITE;
  },
  lock: switchLock,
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
    chrome.storage.local.get(['account', 'textsSkipped', 'consent']),
    chrome.commands.getAll(),
  ]);
  account = saved.account ?? 0;
  consent = Boolean(saved.consent);
  $('#account-index').value = String(account);
  $('#install-cmd').textContent = INSTALL_CMD;
  pasteKey = os === 'mac' ? '⌘V' : 'Ctrl+V';
  const shortcut = commands.find((c) => c.name === 'start-watching')?.shortcut;
  if (shortcut) $('#shortcut-hint').textContent = `(or press ${shortcut}) `;

  showTrusted();
  showLock();
  if (os === 'mac') $('#step-texts').hidden = false;
  renumber();
  showConsent();
  keepChecking(checkPin, () => (done.pin ? 10000 : 1500));
  // Once Gmail is connected there's nothing left to ask it, until you come back to this page.
  keepChecking(async () => done.gmail || checkGmail(), () => 3000);
  document.addEventListener('visibilitychange', () => document.hidden || checkGmail());

  if (os === 'mac') {
    if (saved.textsSkipped) await setTextsSkipped(true);
    keepChecking(checkTexts, () => 2500);
    if (location.hash === '#texts') {
      if (textsSkipped) await setTextsSkipped(false);
      $('#step-texts').scrollIntoView({ block: 'center' });
    }
  }
})();

// Numbers the steps that are shown (texts only appear on a Mac).
function renumber() {
  let n = 1;
  for (const step of document.querySelectorAll('.step:not(.extra)')) {
    if (!step.hidden) step.querySelector('.num').textContent = n++;
  }
}
