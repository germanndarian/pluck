// The watcher. It runs in a hidden offscreen page because that page can parse XML,
// write to the clipboard, and keep running while Chrome puts the service worker to sleep.
import { fetchFeed, feedUrl, SignedOutError } from './feed.js';
import { findCode, worthOpening } from './extract.js';
import { boundSite } from './site.js';

// The plain feed is the inbox. Many code emails land in the "Updates" tab, so that
// feed is checked too. A feed Gmail refuses is dropped for the rest of the run.
const EXTRA_FEEDS = ['/%5Esq_ig_i_notification'];
const REQUEST_TIMEOUT_MS = 5000;

let current = null;

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.to !== 'offscreen') return;
  if (msg.type === 'start') watch(msg.opts);
  else if (msg.type === 'stop') stop();
  else if (msg.type === 'copy') return sendResponse({ ok: true, copied: copy(msg.text) });
  sendResponse({ ok: true });
});

const send = (type, data) =>
  chrome.runtime.sendMessage({ to: 'background', type, ...data }).catch(() => {});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function stop() {
  if (!current) return;
  current.active = false;
  current.controller?.abort();
  current = null;
}

async function watch(opts) {
  stop();
  const run = { active: true, controller: null };
  current = run;

  const { runId, account, startedAt, lookbackMs, watchMs, pollMs } = opts;
  const urls = [feedUrl(account), ...EXTRA_FEEDS.map((label) => feedUrl(account, label))];
  const used = new Set(opts.usedIds);
  const opened = new Set(); // emails already handed over to be opened
  const notBefore = startedAt - lookbackMs; // also catch a code that came in just before you pressed Run
  let failures = 0;
  let firstPoll = true;

  while (run.active && Date.now() < startedAt + watchMs) {
    const t0 = Date.now();
    run.controller = new AbortController();
    const timer = setTimeout(() => run.controller.abort(), REQUEST_TIMEOUT_MS);
    const results = await Promise.allSettled(urls.map((u) => fetchFeed(u, run.controller.signal)));
    clearTimeout(timer);
    if (!run.active) return;

    if (results[0].status === 'rejected' && results[0].reason instanceof SignedOutError) {
      run.active = false;
      send('signedout', { runId });
      return;
    }

    const entries = new Map();
    let accountEmail = null;
    results.forEach((r, i) => {
      if (r.status === 'fulfilled') {
        accountEmail ??= r.value.account;
        for (const e of r.value.entries) entries.set(e.id, e);
      } else if (i > 0 && !(r.reason instanceof TypeError) && r.reason?.name !== 'AbortError') {
        urls[i] = null; // Gmail refused this extra feed; stop asking for it
      }
    });
    for (let i = urls.length - 1; i > 0; i--) if (!urls[i]) urls.splice(i, 1);

    if (results.some((r) => r.status === 'fulfilled')) {
      if (firstPoll || failures >= 3) send('status', { runId, account: accountEmail, problem: null });
      firstPoll = false;
      failures = 0;

      const fresh = [...entries.values()]
        .filter((e) => e.issued >= notBefore && !used.has(e.id))
        .sort((a, b) => b.issued - a.issued);

      const hit = withCode(fresh);
      if (hit) {
        run.active = false;
        send('found', { runId, hit, copied: copy(hit.code), caughtAt: Date.now() });
        return;
      }
      // A sign-in or code email with no code in its preview: have it opened and read.
      for (const e of fresh) {
        if (!opened.has(e.id) && worthOpening(e.subject, e.preview)) {
          opened.add(e.id);
          send('open', { runId, entry: e });
        }
      }
    } else if (++failures === 3) {
      send('status', { runId, problem: "Can't reach Gmail right now. Still trying…" });
    }

    await sleep(Math.max(0, pollMs - (Date.now() - t0)));
  }

  if (run.active) {
    run.active = false;
    send('timeout', { runId });
  }
}

// The newest email with a code in its subject or preview wins.
function withCode(fresh) {
  for (const e of fresh) {
    const found = findCode(e.subject, e.preview);
    if (found) return { ...e, code: found.code, bound: boundSite(e.preview, found.code) };
  }
  return null;
}

function copy(text) {
  const box = document.getElementById('clip');
  box.value = text;
  box.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    box.value = '';
  }
}
