// Starts and stops the watcher, keeps the shared state, and shows the result.
import { pageText, pickChannel } from './channel.js';
import { findCode, worthOpening } from './extract.js';
import { fillCode } from './fill.js';
import { tooOldForMail } from './helper-version.js';
import { isLocked } from './lock.js';
import { readOpenEmail } from './read.js';
import { boundSite, checkSite, siteOf } from './site.js';
import { showToast } from './toast.js';

const WATCH_MS = 3 * 60 * 1000; // give up after 3 minutes
const LOOKBACK_MS = 2 * 60 * 1000; // a code that arrived up to 2 minutes before you pressed Run still counts
const POLL_MS = 1000; // check Gmail every second
const READ_TIMEOUT_MS = 15 * 1000; // how long an opened email gets to load
const ON = ['starting', 'ok']; // texts or the Mail app are being watched (or about to be)

const getState = async () => (await chrome.storage.session.get('state')).state ?? { status: 'idle' };
const setState = (state) => chrome.storage.session.set({ state });

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.to !== 'background') return;
  handle(msg, sender).then(
    (result) => sendResponse({ ok: true, result }),
    (e) => sendResponse({ ok: false, error: String(e) }),
  );
  return true;
});

// First install: open the welcome page, which walks through setup.
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') chrome.tabs.create({ url: 'welcome.html' });
});

chrome.commands.onCommand.addListener(async (command) => {
  // Without your OK there's nothing to watch yet: open the welcome page instead.
  if (command === 'start-watching' && !(await start())) chrome.tabs.create({ url: 'welcome.html' });
});

chrome.notifications.onClicked.addListener(async (id) => {
  const { hit } = await getState();
  if (hit?.link && !hit.code) chrome.tabs.create({ url: hit.link });
  chrome.notifications.clear(id);
});

async function handle(msg, sender) {
  switch (msg.type) {
    case 'start':
      return start({ fromPopup: sender.url === chrome.runtime.getURL('popup.html') });
    case 'unlocked':
      return unlocked();
    case 'stop':
      return stop();
    case 'status':
      return update(msg.runId, (s) => ({ ...s, account: msg.account ?? s.account, problem: msg.problem }));
    case 'found':
      return found(msg);
    case 'open':
      reading = reading.then(() => openAndRead(msg.runId, msg.entry)).catch(() => {});
      return;
    case 'timeout':
      return finish(msg.runId, 'timeout');
    case 'signedout':
      return gmailSignedOut(msg.runId);
    case 'trust':
      return trustAndFill(sender);
  }
}

let turn = 0; // goes up with every start and stop, so a start that was overtaken while it waited gives up

// Returns false (and reads nothing) when you haven't given your OK on the welcome page.
// `tab` is the page you started from; without it, it's the one in front.
// `startedAt` is only given when a run starts over with other settings, so it still ends on time.
async function start({ fromPopup = false, tab, startedAt = Date.now() } = {}) {
  const { account = 0, usedIds = [], consent, gmailSkipped = false, mailApp = false, textsSkipped = false } = await chrome.storage.local.get([
    'account', 'usedIds', 'consent', 'gmailSkipped', 'mailApp', 'textsSkipped',
  ]);
  if (!consent) {
    turn += 1;
    endRun();
    await setState({ status: 'consent' });
    await closeOffscreen();
    return false;
  }
  if (await isLocked()) {
    await askFirst(fromPopup);
    return true;
  }
  const prev = await getState();
  const runId = crypto.randomUUID();
  const mine = (turn += 1);
  endRun();

  // Read the login page: did the code go to your phone, your email, or can't we tell?
  const { channel, reason } = await detectChannel(tab);
  if (turn !== mine) return true;
  // Email comes from Gmail, from the Mail app on this Mac, or from both, as set on the welcome page.
  // Texts you skipped there are never read, whatever the page says: then it's email or nothing.
  const email = channel !== 'sms' || textsSkipped;
  const texts = channel !== 'email' && !textsSkipped;
  const gmail = email && !gmailSkipped;
  const mail = email && mailApp;
  await setState({
    status: 'watching',
    runId,
    startedAt,
    accountIndex: account,
    account: gmail && prev.accountIndex === account ? prev.account : null,
    channel: channel ?? 'both',
    reason,
    email: gmail || mail,
    gmail,
    mail: mail ? 'starting' : 'off',
    sms: texts ? 'starting' : textsSkipped ? 'skipped' : 'off',
  });
  setBadge('watching');

  // Reading the page can take a while. Texts skipped in the meantime? Then start over without them.
  const now = await chrome.storage.local.get('textsSkipped');
  if (turn !== mine) return true;
  if (texts && now.textsSkipped) return start({ tab, startedAt });

  if (texts || mail) startHelper(runId, startedAt, usedIds, { texts, mail });
  await ensureOffscreen(); // also needed to copy a code from a text or the Mail app
  if (turn !== mine) return true;
  if (gmail) await startEmail(runId, account, usedIds, startedAt);
  else deadline = setTimeout(() => finish(runId, 'timeout'), Math.max(0, startedAt + WATCH_MS - Date.now()));
  if (!gmail && !mail && !texts) await finish(runId, 'nosource'); // the code went to an email, and no email is connected
  return true;
}

// Texts skipped on the welcome page while they're being watched: start over without them.
chrome.storage.local.onChanged.addListener(async ({ textsSkipped }) => {
  if (!textsSkipped?.newValue || !helper?.texts) return;
  const { status, startedAt } = await getState();
  if (status === 'watching') await start({ startedAt });
});

async function startEmail(runId, account, usedIds, startedAt) {
  await ensureOffscreen();
  await toOffscreen({
    type: 'start',
    opts: { runId, account, usedIds, startedAt, lookbackMs: LOOKBACK_MS, watchMs: WATCH_MS, pollMs: POLL_MS },
  });
}

const tabInFront = async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];

async function detectChannel(from) {
  const tab = from ?? (await tabInFront());
  try {
    const [frame] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: pageText });
    return pickChannel(frame?.result ?? '');
  } catch {
    return { channel: null, reason: null }; // no access to this page (e.g. a chrome:// page): watch both
  }
}

// --- "Check it's me" (lock.js): a small window asks before anything is read ---

const lockWindow = async () =>
  (await chrome.runtime.getContexts({ contextTypes: ['TAB'], documentUrls: [chrome.runtime.getURL('lock.html')] }))[0];

let asking = null;
const askFirst = (fromPopup) => (asking ??= openCheck(fromPopup).finally(() => (asking = null)));

async function openCheck(fromPopup) {
  // Remember the page you're on: that's where the code goes once you've passed.
  const [tab, open] = [await tabInFront(), await lockWindow()];
  const waiting = tab ? { tabId: tab.id, fromPopup } : null;
  if (open) {
    if (waiting && tab.windowId !== open.windowId) await setState({ status: 'locked', waiting });
    return chrome.windows.update(open.windowId, { focused: true });
  }
  turn += 1;
  endRun();
  await setState({ status: 'locked', waiting });
  setBadge('none');
  await closeOffscreen();

  const size = { width: 440, height: 500 };
  const around = tab && (await chrome.windows.get(tab.windowId).catch(() => null));
  const place = around?.width
    ? { left: Math.round(around.left + (around.width - size.width) / 2), top: Math.round(around.top + Math.max(0, (around.height - size.height) / 3)) }
    : {};
  await chrome.windows.create({ url: 'lock.html', type: 'popup', focused: true, ...size, ...place });
}

// The window says you passed. Don't take its word for it: start() looks at the lock again.
async function unlocked() {
  if (await isLocked()) return;
  const { status, waiting } = await getState();
  const open = await lockWindow();
  if (open) await chrome.windows.remove(open.windowId).catch(() => {});
  if (status !== 'locked') return;

  const tab = waiting && (await chrome.tabs.get(waiting.tabId).catch(() => null));
  if (tab) await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
  await start({ tab: tab ?? undefined });
  // You clicked Pluck, and its popup made way for the check: show it again (Chrome 127 and later).
  if (tab && waiting.fromPopup) await chrome.action.openPopup?.({ windowId: tab.windowId }).catch(() => {});
}

// Stops everything that belongs to the current run.
function endRun() {
  stopHelper();
  clearTimeout(deadline);
  deadline = null;
}

async function stop() {
  turn += 1;
  const s = await getState();
  endRun();
  await setState({ ...s, status: 'idle', runId: null });
  setBadge('none');
  await closeOffscreen();
}

// Gmail says you're signed out. If the Mail app or texts are being watched, carry on with those alone.
async function gmailSignedOut(runId) {
  const s = await getState();
  if (s.runId !== runId || s.status !== 'watching') return;
  const mailOn = ON.includes(s.mail);
  const textsOn = helper?.runId === runId && helper.texts;
  if (mailOn || textsOn) {
    const rest = mailOn && textsOn ? 'the Mail app and texts are' : mailOn ? 'the Mail app is' : 'texts are';
    await setState({ ...s, gmail: false, email: mailOn, problem: `You're signed out of Gmail, so only ${rest} watched.` });
    deadline = setTimeout(() => finish(runId, 'timeout'), Math.max(0, s.startedAt + WATCH_MS - Date.now()));
    return;
  }
  return finish(runId, 'signedout');
}

async function update(runId, fn) {
  const s = await getState();
  if (s.runId === runId) await setState(fn(s));
}

async function finish(runId, status) {
  await reading; // an email still being opened may yet have the code
  const s = await getState();
  if (s.runId !== runId || s.status !== 'watching' || claimed.has(runId)) return;
  claimed.add(runId);
  endRun();

  // Time's up, but a code email came in whose code couldn't be read: offer to open it.
  if (status === 'timeout' && s.unreadable) {
    await setState({ ...s, status: 'nocode', hit: s.unreadable, reading: null, finishedAt: Date.now() });
    setBadge('nocode');
    await announce(s.unreadable, false, Date.now());
    return closeOffscreen();
  }
  await setState({ ...s, status, reading: null, finishedAt: Date.now() });
  setBadge(status === 'timeout' ? 'none' : 'nocode');
  await closeOffscreen();
}

const claimed = new Set(); // runs that already have their result, so a code is never announced twice

async function found({ runId, hit, copied, caughtAt }) {
  const s = await getState();
  if (s.runId !== runId || claimed.has(runId)) return;
  claimed.add(runId);
  endRun();

  // Fill and show the card first: that's what you're waiting for.
  const { filled, warn, held } = await announce(hit, copied, caughtAt);
  await setState({ ...s, status: hit.code ? 'found' : 'nocode', hit, copied, filled, warn, held, reading: null, finishedAt: caughtAt });

  await remember(hit.id);

  setBadge(hit.code ? 'found' : 'nocode');
  await closeOffscreen();
}

// Emails and texts that were used (or checked and had no code) are skipped next time.
async function remember(id) {
  const { usedIds = [] } = await chrome.storage.local.get('usedIds');
  await chrome.storage.local.set({ usedIds: [id, ...usedIds.filter((u) => u !== id)].slice(0, 100) });
}

// --- The helper on this Mac: text messages, and email from the Mail app ---

let helper = null; // { port, runId, since, used, texts, mail, opened } while the helper is running
let deadline = null; // ends a run that doesn't watch Gmail (Gmail's watcher has its own)
const bodies = new Map(); // emails the helper was asked to read: its number -> who's waiting for the text

// `want` says what the helper should watch: { texts, mail }.
function startHelper(runId, startedAt, usedIds, want) {
  stopHelper(); // never two at once
  let port;
  try {
    port = chrome.runtime.connectNative('com.pluck.messages');
  } catch {
    return helperGone(runId, 'missing', want);
  }
  helper = { port, runId, since: startedAt - LOOKBACK_MS, used: new Set(usedIds), opened: new Set(), ...want };
  port.onMessage.addListener((msg) => onHelper(runId, port, msg));
  port.onDisconnect.addListener(() => {
    const error = chrome.runtime.lastError?.message ?? '';
    if (helper?.port !== port) return; // closed on purpose
    const was = helper;
    helper = null;
    helperGone(runId, /not found|forbidden|access/i.test(error) ? 'missing' : 'stopped', was);
  });
  port.postMessage(watchRequest(helper.since, want));
}

// The first helper ignores `texts` and only looks at `since`. So when texts aren't wanted, that's
// a moment in the future, and it finds none to read. The Mail app's own moment is in `mailSince`.
const watchRequest = (since, { texts, mail }) =>
  ({ type: 'watch', since: texts ? since : Date.now() + 60 * 60 * 1000, mailSince: since, texts, mail });

function stopHelper() {
  for (const answer of bodies.values()) answer(undefined);
  bodies.clear();
  if (!helper) return;
  const { port } = helper;
  helper = null;
  port.disconnect();
}

// The helper isn't there (or stopped): neither texts nor the Mail app can be read.
async function helperGone(runId, why, was) {
  for (const answer of bodies.values()) answer(undefined);
  bodies.clear();
  if (was.texts) await textsUnavailable(runId, why);
  if (was.mail) await mailUnavailable(runId, why);
}

async function onHelper(runId, port, msg) {
  const h = helper;
  if (h?.port !== port) return;
  if (h.mail && tooOldForMail(msg)) {
    h.mail = false;
    await mailUnavailable(runId, 'old');
  }
  if (msg.type === 'ready' && h.texts) await update(runId, (s) => ({ ...s, sms: 'ok' }));
  else if (msg.type === 'error' && h.texts) {
    h.texts = false;
    await textsUnavailable(runId, msg.code === 'no-db' ? 'no-db' : 'no-access');
  } else if (msg.type === 'messages' && h.texts) await onTexts(runId, msg, h.used);
  else if (msg.type === 'mail-ready' && h.mail) await update(runId, (s) => ({ ...s, mail: 'ok' }));
  else if (msg.type === 'mail-error' && h.mail) {
    h.mail = false;
    await mailUnavailable(runId, ['no-db', 'unsupported'].includes(msg.code) ? msg.code : 'no-access');
  } else if (msg.type === 'mail' && h.mail) await onMail(runId, msg, h);
  else if (msg.type === 'body') {
    bodies.get(msg.id)?.(msg.text ?? null);
    bodies.delete(msg.id);
  }
  // Nothing left for it to watch (texts and the Mail app both failed): let it go.
  if (helper === h && !h.texts && !h.mail) stopHelper();
}

async function onTexts(runId, msg, used) {
  for (const m of [...msg.items].reverse()) {
    const id = `sms:${m.id}`;
    const match = used.has(id) ? null : findCode('', m.text);
    if (!match) continue;
    const reply = await copyCode(match.code);
    const bound = boundSite(m.text, match.code);
    return found({
      runId,
      hit: { id, source: 'sms', from: m.from, subject: '', preview: m.text, issued: m.date, link: '', code: match.code, bound },
      copied: Boolean(reply?.copied),
      caughtAt: Date.now(),
    });
  }
}

// New emails from the Mail app: the newest with a code in its subject or preview wins. A sign-in
// or code email with no code in its preview is read in full, like Gmail's are.
async function onMail(runId, msg, h) {
  for (const m of [...msg.items].reverse()) {
    const id = `mail:${m.id}`;
    if (h.used.has(id)) continue;
    const entry = { id, source: 'mail', from: m.from || 'Unknown sender', fromEmail: m.fromEmail, subject: m.subject, preview: m.preview, issued: m.date, link: '' };
    const match = findCode(m.subject, m.preview);
    if (match) {
      const reply = await copyCode(match.code);
      return found({
        runId,
        hit: { ...entry, code: match.code, bound: boundSite(m.preview, match.code) },
        copied: Boolean(reply?.copied),
        caughtAt: Date.now(),
      });
    }
    if (!h.opened.has(id) && worthOpening(m.subject, m.preview)) {
      h.opened.add(id);
      reading = reading.then(() => readFromMail(runId, entry, m.id)).catch(() => {});
    }
  }
}

// Asks the helper for one email's text. Answers null when it can't be read (in time), and undefined
// when the helper was closed before it could answer.
function mailText(number) {
  return new Promise((resolve) => {
    if (!helper) return resolve(undefined);
    bodies.set(number, resolve);
    helper.port.postMessage({ type: 'read', id: number });
    setTimeout(() => {
      if (bodies.get(number) !== resolve) return;
      bodies.delete(number);
      resolve(null);
    }, READ_TIMEOUT_MS);
  });
}

async function readFromMail(runId, entry, number) {
  let s = await getState();
  if (s.runId !== runId || s.status !== 'watching' || claimed.has(runId)) return;
  await setState({ ...s, reading: entry.from });

  const text = await mailText(number);
  const match = text ? findCode(entry.subject, text) : null;

  s = await getState();
  if (s.runId !== runId || s.status !== 'watching' || claimed.has(runId)) return;
  if (text === undefined) return setState({ ...s, reading: null }); // not read, so not used up either
  if (!match) {
    // No code in this one. Keep watching, and don't read it again.
    await setState({ ...s, reading: null, unreadable: entry });
    await remember(entry.id);
    return;
  }
  if (s.gmail) await toOffscreen({ type: 'stop' });
  const reply = await copyCode(match.code);
  const hit = { ...entry, code: match.code, bound: boundSite(text, match.code) };
  await found({ runId, hit, copied: Boolean(reply?.copied), caughtAt: Date.now() });
}

// Texts can't be read (helper not installed, no Full Disk Access…). If the page said the
// code went to your phone, watch email after all rather than nothing.
async function textsUnavailable(runId, why) {
  const s = await getState();
  if (s.runId !== runId || s.status !== 'watching') return;
  await setState({ ...s, sms: why });
  if (!s.email && s.channel === 'sms') await emailAfterAll(runId);
  await endIfNothingLeft(runId);
}

async function emailAfterAll(runId) {
  const { usedIds = [], gmailSkipped = false, mailApp = false } = await chrome.storage.local.get(['usedIds', 'gmailSkipped', 'mailApp']);
  const s = await getState();
  if (s.runId !== runId || s.status !== 'watching') return;
  const gmail = !gmailSkipped;
  const viaHelper = mailApp && helper?.runId === runId; // the helper is running; only Messages can't be read
  await setState({ ...s, email: gmail || viaHelper, gmail, mail: viaHelper ? 'starting' : mailApp ? s.sms : 'off' });
  if (viaHelper) {
    helper.mail = true;
    helper.port.postMessage(watchRequest(helper.since, { texts: false, mail: true }));
  }
  if (gmail) {
    clearTimeout(deadline);
    deadline = null;
    await startEmail(runId, s.accountIndex, usedIds, s.startedAt);
  }
}

// The Mail app can't be read (helper missing or too old, no Full Disk Access, Mail not set up).
async function mailUnavailable(runId, why) {
  const s = await getState();
  if (s.runId !== runId || s.status !== 'watching') return;
  await setState({ ...s, mail: why, email: s.gmail });
  await endIfNothingLeft(runId);
}

// Gmail isn't watched and neither the Mail app nor texts can be read: say so now, rather than
// after three minutes of watching nothing.
async function endIfNothingLeft(runId) {
  const s = await getState();
  if (s.runId !== runId || s.status !== 'watching') return;
  if (!s.gmail && !ON.includes(s.mail) && !ON.includes(s.sms)) await finish(runId, 'nosource');
}

async function copyCode(code) {
  await ensureOffscreen();
  return toOffscreen({ type: 'copy', text: code });
}

// --- Reading an email whose preview doesn't show the code ---

let reading = Promise.resolve(); // emails are opened one at a time

async function openAndRead(runId, entry) {
  let s = await getState();
  if (s.runId !== runId || s.status !== 'watching' || claimed.has(runId)) return;
  await setState({ ...s, reading: entry.from });

  const text = await readEmailInTab(entry, s.accountIndex);
  const match = text ? findCode(entry.subject, text) : null;

  s = await getState();
  if (s.runId !== runId || s.status !== 'watching' || claimed.has(runId)) return;
  if (!match) {
    // No code in this one (a sign-in alert, a magic link…). Keep watching, and don't open it again.
    await setState({ ...s, reading: null, unreadable: entry });
    await remember(entry.id);
    return;
  }
  await toOffscreen({ type: 'stop' });
  const reply = await copyCode(match.code);
  const hit = { ...entry, code: match.code, bound: boundSite(text, match.code) };
  await found({ runId, hit, copied: Boolean(reply.copied), caughtAt: Date.now() });
}

// Opens the email in a background tab at the end of the tab strip, reads the newest
// message's text, and closes the tab again. Your current tab stays in front.
async function readEmailInTab(entry, accountIndex) {
  // The feed's link opens the email; if it's missing, build one from the id (given in decimal).
  const url =
    entry.link || `https://mail.google.com/mail/u/${accountIndex}/#all/${BigInt(entry.id.split(':').pop()).toString(16)}`;
  const tab = await chrome.tabs.create({ url, active: false, index: 9999 });
  const started = Date.now();
  try {
    while (Date.now() - started < READ_TIMEOUT_MS) {
      await new Promise((r) => setTimeout(r, 200));
      const [frame] = await chrome.scripting
        .executeScript({ target: { tabId: tab.id }, func: readOpenEmail, args: [Date.now() - started > 6000] })
        .catch(() => []); // the page is still loading
      if (frame?.result) return frame.result;
    }
    return null;
  } finally {
    chrome.tabs.remove(tab.id).catch(() => {});
  }
}

// Types the code into the page you're on (if it has a code field and auto-fill is on),
// then shows the card there. Chrome only lets the extension into that page when you
// started it from there (toolbar or shortcut) and haven't switched tabs, and never into
// chrome:// pages; otherwise a system notification is shown instead.
//
// The site check: the code is only typed in when the page belongs to whoever sent it
// (or you said yes to that pair before). Otherwise it's only copied, and the card says why
// and offers "Fill in & trust".
// Returns { filled: 'field' | 'boxes' | null, warn, held }.
async function announce(hit, copied, caughtAt) {
  const [[tab], { autofill = true, trusted = [] }, { os }] = await Promise.all([
    chrome.tabs.query({ active: true, lastFocusedWindow: true }),
    chrome.storage.local.get(['autofill', 'trusted']),
    chrome.runtime.getPlatformInfo(),
  ]);
  const inject = (func, args) =>
    chrome.scripting.executeScript({ target: { tabId: tab.id }, func, args }).then(
      ([frame]) => frame?.result ?? null,
      () => null, // no access to this tab
    );

  const site = hit.code && tab?.url ? checkSite(tab.url, hit, trusted) : null;
  let filled = null;
  let held = null; // a code Pluck could have typed in but didn't, because the site didn't match
  if (tab?.id && hit.code && autofill && site && site.why !== 'no-page') {
    if (site.fill) filled = await inject(fillCode, [hit.code]);
    else if (await inject(fillCode, [hit.code, true])) held = { tabId: tab.id, code: hit.code, page: site.page, key: site.key };
  }
  // Say why it wasn't filled in. A code from a different site gets a warning even when
  // there's nothing to fill: you may be on a fake copy of the real site.
  const warn =
    held || ['other-site', 'public-page'].includes(site?.why)
      ? { why: site.why, page: site.page, host: new URL(tab.url).hostname, from: site.from, canFill: Boolean(held), remember: Boolean(site.key) }
      : null;

  const payload = {
    code: hit.code,
    from: hit.from,
    link: hit.link,
    source: hit.source,
    copied,
    filled,
    warn,
    ageMs: Math.max(0, caughtAt - hit.issued),
    pasteKey: os === 'mac' ? '⌘V' : 'Ctrl+V',
  };

  if (tab?.id) {
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: showToast, args: [payload] });
      return { filled, warn, held };
    } catch {
      // No access to this tab; fall through to a system notification.
    }
  }

  chrome.notifications.create(`code-${Date.now()}`, {
    type: 'basic',
    iconUrl: 'icons/128.png',
    title: hit.code ? `${hit.code}${copied ? ' copied' : ''}` : 'Code email arrived',
    message: hit.code
      ? `From ${hit.from}. Paste with ${payload.pasteKey}.`
      : hit.link
        ? `From ${hit.from}. Pluck couldn't find the code in it; click to open the email.`
        : `From ${hit.from}. Pluck couldn't find the code in it; have a look in the Mail app.`,
    priority: 2,
  });
  return { filled, warn, held };
}

// "Fill in & trust", clicked on the card or in the popup: remember this site + sender pair,
// then type the held code in. Only the card in that same tab (or Pluck's own popup) may ask,
// and only while the tab is still on the same site.
async function trustAndFill(sender) {
  const s = await getState();
  const held = s.held;
  const fromPopup = sender.url?.startsWith(chrome.runtime.getURL('')); // the popup
  const fromCard = sender.tab?.id === held?.tabId && sender.frameId === 0; // the card on that page
  if (!held || !(fromPopup || fromCard)) return null;
  const tab = await chrome.tabs.get(held.tabId).catch(() => null);
  let page = null;
  try {
    page = siteOf(new URL(tab.url).hostname);
  } catch {}
  if (page !== held.page) return null;

  if (held.key) {
    const { trusted = [] } = await chrome.storage.local.get('trusted');
    await chrome.storage.local.set({ trusted: [held.key, ...trusted.filter((k) => k !== held.key)].slice(0, 200) });
  }
  const [frame] = await chrome.scripting
    .executeScript({ target: { tabId: held.tabId }, func: fillCode, args: [held.code] })
    .catch(() => []);
  const filled = frame?.result ?? null;
  const now = await getState();
  if (now.runId === s.runId && now.held) {
    await setState({ ...now, filled, held: null, warn: { ...now.warn, canFill: false, trusted: Boolean(filled) } });
  }
  return filled;
}

function setBadge(kind) {
  const look = {
    watching: ['•••', '#3f3f46'],
    found: ['✓', '#10b981'],
    nocode: ['!', '#f59e0b'],
    none: ['', '#3f3f46'],
  }[kind];
  chrome.action.setBadgeText({ text: look[0] });
  chrome.action.setBadgeBackgroundColor({ color: look[1] });
  if (kind === 'found') setTimeout(() => chrome.action.setBadgeText({ text: '' }), 8000);
}

// --- Offscreen page (where the watcher runs) ---

let creating = null;
let closing = null;

async function ensureOffscreen() {
  await closing;
  const open = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (open.length) return;
  creating ??= chrome.offscreen
    .createDocument({
      url: 'offscreen.html',
      reasons: ['DOM_PARSER', 'CLIPBOARD'],
      justification: 'Read the Gmail inbox feed and copy the code to the clipboard.',
    })
    .finally(() => {
      creating = null;
    });
  await creating;
}

async function closeOffscreen() {
  await creating;
  closing ??= chrome.offscreen
    .closeDocument()
    .catch(() => {})
    .finally(() => {
      closing = null;
    });
  await closing;
}

async function toOffscreen(msg) {
  // The page may need a moment before it listens; retry until it answers.
  for (let i = 0; i < 20; i++) {
    const reply = await chrome.runtime.sendMessage({ to: 'offscreen', ...msg }).catch(() => null);
    if (reply?.ok) return reply;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('The watcher did not start');
}
