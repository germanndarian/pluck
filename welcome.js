// The welcome page: checks each setup step live and ticks it off by itself.
import { fetchAccount, feedUrl, SignedOutError } from './feed.js';
import { fillCode } from './fill.js';
import { tooOldForMail } from './helper-version.js';
import { canCheck, checkName, isOn, turnOff, turnOn } from './lock.js';
import { showToast } from './toast.js';

// Pluck loaded from its folder has this fixed ID. Pluck from the Chrome Web Store has another one,
// and only needs the Messages helper from the installer, not the extension files.
// The command runs install.sh from one fixed commit, the same one dariangermann.com/pluck shows, so a
// change on main can't change what this command does. Move both to the new commit with each release.
const DEV_ID = 'lhfcjmeiekjabacidebgfmmnbofoknah';
const INSTALL_COMMIT = 'd26c54376a206e26d06e3f5e7c15aef23d2b9272';
const INSTALL_CMD =
  `curl -fsSL https://raw.githubusercontent.com/germanndarian/pluck/${INSTALL_COMMIT}/install.sh | bash` +
  (chrome.runtime.id === DEV_ID ? '' : ' -s -- --helper-only');

const $ = (sel) => document.querySelector(sel);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const done = { pin: false, consent: false, email: false }; // email: Gmail, or the Mail app if that's what you use instead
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

// The end of the page: once every step is ticked off, with texts skipped or not there at all counting
// too, a Done button appears that goes to Pluck's website.
const WEBSITE = 'https://dariangermann.com/pluck/';
function showFinish() {
  const textsStep = $('#step-texts');
  const mailStep = $('#step-mail');
  const finished =
    Object.values(done).every(Boolean) &&
    (textsStep.hidden || ['done', 'skipped'].includes(textsStep.dataset.state)) &&
    (mailStep.hidden || mailStep.dataset.state === 'done') &&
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
    gmailOk = false;
    done.email = false;
    if (!gmailSkipped) setStep('#step-gmail', 'waiting', 'Waiting for your OK above.');
    if (!textsSkipped) setStep('#step-texts', 'waiting', 'Waiting for your OK above.');
    showMail();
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
  if (mailOn) mail = 'checking';
  showConsent();
  if (yes) {
    if (!gmailSkipped) {
      setStep('#step-gmail', 'checking', 'Checking…');
      checkGmail();
    }
    showMail();
    checkHelper();
  }
}

// --- 3. Signed in to Gmail? (On a Mac, the Mail app can take Gmail's place: see below.) ---
let account = 0;
let gmailOk = false;
let gmailSkipped = false;
const emailDone = () => (gmailSkipped ? mail === 'ready' : gmailOk);

async function checkGmail() {
  if (!consent || gmailSkipped) return;
  let view;
  try {
    const address = await fetchAccount(feedUrl(account), AbortSignal.timeout(8000));
    gmailOk = true;
    view = ['done', `Connected to ${address ?? 'Gmail'}.`];
  } catch (e) {
    gmailOk = false;
    if (e instanceof SignedOutError) view = ['todo', "You're not signed in to Gmail in this Chrome yet."];
    else view = ['problem', "Can't reach Gmail right now. Check your internet connection."];
  }
  if (gmailSkipped) return; // skipped while Gmail was being asked
  done.email = emailDone();
  setStep('#step-gmail', ...view);
  showGmailSkip();
}

const showGmailSkip = () => {
  $('#skip-gmail').textContent = gmailSkipped
    ? 'Use Gmail after all'
    : gmailOk
      ? 'Not the email you use? Use the Mail app instead'
      : 'No Gmail? Use the Mail app instead';
};

// The Mail app is the fallback for email that isn't Gmail: picking it skips Gmail, and its step
// only shows up then. Going back to Gmail switches the Mail app off again.
async function useMailApp(yes) {
  gmailSkipped = yes;
  mailOn = yes;
  gmailOk = false;
  mail = yes ? 'checking' : 'off';
  await chrome.storage.local.set({ gmailSkipped: yes, mailApp: yes });
  $('#step-mail').hidden = !yes;
  $('#reads-mail').hidden = !yes;
  renumber();
  done.email = emailDone();
  showGmailSkip();
  if (yes) setStep('#step-gmail', 'skipped', 'Skipped. Pluck reads the Mail app instead.');
  else if (!consent) setStep('#step-gmail', 'waiting', 'Waiting for your OK above.');
  else {
    setStep('#step-gmail', 'checking', 'Checking…');
    checkGmail();
  }
  showMail();
  if (yes) checkHelper();
}

// --- The helper on this Mac, which reads the Mail app and your texts ---
let texts = 'checking';
let textsSkipped = false;
let mail = 'off'; // 'off', 'checking', 'ready', or what's missing
let mailOn = false;

// Starts the helper, waits for its answers, and closes it. It asks for texts and emails from an
// hour in the future, so it never reads any messages. `want` says what to ask about: { texts, mail }.
function askHelper(want) {
  return new Promise((resolve) => {
    let port;
    try {
      port = chrome.runtime.connectNative('com.pluck.messages');
    } catch {
      return resolve({ texts: 'missing', mail: 'missing' });
    }
    const got = { texts: want.texts ? null : 'not asked', mail: want.mail ? null : 'not asked', path: null };
    let settled = false;
    const end = (rest) => {
      if (settled) return;
      settled = true;
      try {
        port.disconnect();
      } catch {}
      resolve({ texts: got.texts ?? rest, mail: got.mail ?? rest, path: got.path });
    };
    port.onMessage.addListener((m) => {
      got.path = m.path ?? got.path;
      if (tooOldForMail(m)) got.mail ??= 'old';
      if (m.type === 'ready' || m.type === 'error') {
        got.texts ??= m.type === 'ready' ? 'ready' : m.code === 'no-db' ? 'no-db' : 'no-access';
      } else if (m.type === 'mail-ready') got.mail ??= 'ready';
      else if (m.type === 'mail-error') got.mail ??= ['no-db', 'unsupported'].includes(m.code) ? m.code : 'no-access';
      if (got.texts && got.mail) end();
    });
    port.onDisconnect.addListener(() => {
      const error = chrome.runtime.lastError?.message ?? '';
      end(/not found|forbidden|access/i.test(error) ? 'missing' : 'stopped');
    });
    port.postMessage({ type: 'watch', since: Date.now() + 60 * 60 * 1000, texts: want.texts, mail: want.mail });
    setTimeout(() => end('stopped'), 5000);
  });
}

// Asks the helper about whatever isn't connected yet: your texts, the Mail app, or both.
async function checkHelper() {
  if (!consent) return;
  const want = { texts: !textsSkipped && texts !== 'ready', mail: mailOn && mail !== 'ready' };
  if (!want.texts && !want.mail) return;
  const answer = await askHelper(want);
  if (answer.path) for (const id of ['#helper-path', '#mail-helper-path']) $(id).textContent = answer.path;
  if (want.texts && consent && !textsSkipped) showTexts(answer.texts);
  if (want.mail && consent && mailOn) {
    mail = answer.mail;
    showMail();
  }
}

// --- 4. The Mail app (Mac only): only there when you use it instead of Gmail ---
function showMail() {
  const step = $('#step-mail');
  done.email = emailDone();
  if (step.hidden) return;
  if (!consent) {
    step.dataset.need = '';
    return setStep('#step-mail', 'waiting', 'Waiting for your OK above.');
  }
  step.dataset.need = mail === 'stopped' ? 'missing' : mail;
  const view = {
    checking: ['checking', 'Checking…'],
    ready: ['done', 'Mail app connected.'],
    missing: ['todo', 'One thing left: the helper.'],
    old: ['problem', 'The helper on your Mac needs an update first.'],
    'no-access': ['problem', 'Almost there: macOS needs your OK.'],
    'no-db': ['problem', 'The Mail app has no email on this Mac yet.'],
    unsupported: ['problem', "Pluck can't read this version of the Mail app yet."],
    stopped: ['problem', "The helper didn't answer. Run the install command again:"],
  }[mail];
  setStep('#step-mail', ...view);
}

// --- 5. Text messages (Mac only, optional) ---
function showTexts(state) {
  texts = state;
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
    checkHelper();
  }
}

// --- 6. Try it ---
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
  'skip-gmail': () => useMailApp(!gmailSkipped),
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
    chrome.storage.local.get(['account', 'textsSkipped', 'consent', 'gmailSkipped', 'mailApp']),
    chrome.commands.getAll(),
  ]);
  account = saved.account ?? 0;
  consent = Boolean(saved.consent);
  textsSkipped = Boolean(saved.textsSkipped); // known before the helper is first asked anything
  $('#account-index').value = String(account);
  for (const id of ['#install-cmd', '#mail-install-cmd', '#mail-update-cmd']) $(id).textContent = INSTALL_CMD;
  pasteKey = os === 'mac' ? '⌘V' : 'Ctrl+V';
  const shortcut = commands.find((c) => c.name === 'start-watching')?.shortcut;
  if (shortcut) $('#shortcut-hint').textContent = `(or press ${shortcut}) `;

  showTrusted();
  showLock();
  if (os === 'mac') {
    // Texts and the Mail app are read by a helper that only exists for the Mac.
    for (const el of document.querySelectorAll('#step-texts, .mac-only')) el.hidden = false;
  }
  renumber();
  showConsent();
  // The Mail app takes Gmail's place or is off: one switch, kept as two settings for the watcher.
  if (os === 'mac' && saved.gmailSkipped) await useMailApp(true);
  else if (saved.mailApp || saved.gmailSkipped) await chrome.storage.local.set({ gmailSkipped: false, mailApp: false });
  keepChecking(checkPin, () => (done.pin ? 10000 : 1500));
  // Once Gmail is connected there's nothing left to ask it, until you come back to this page.
  keepChecking(async () => gmailOk || checkGmail(), () => 3000);
  document.addEventListener('visibilitychange', () => document.hidden || checkGmail());

  if (os === 'mac') {
    if (saved.textsSkipped) await setTextsSkipped(true);
    keepChecking(checkHelper, () => 2500);
    if (location.hash === '#texts') {
      if (textsSkipped) await setTextsSkipped(false);
      history.replaceState(null, '', location.pathname); // only this once: a reload doesn't undo a later "Skip"
      $('#step-texts').scrollIntoView({ block: 'center' });
    }
    if (location.hash === '#mail') $(gmailSkipped ? '#step-mail' : '#step-gmail').scrollIntoView({ block: 'center' });
  }
})();

// Numbers the steps that are shown (texts only appear on a Mac, the Mail app only when you use it).
function renumber() {
  let n = 1;
  for (const step of document.querySelectorAll('.step:not(.extra)')) {
    if (!step.hidden) step.querySelector('.num').textContent = n++;
  }
}
