// Tests that texts you skipped on the welcome page are never asked for, whichever way a run goes.
// It runs the real background.js in a stand-in for Chrome, and looks at what it asks the helper.
// Run: node --test dev/texts-skipped.test.mjs
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { MAIL_HELPER } from '../helper-version.js';

const PAGES = {
  sms: 'Enter the code we texted to your phone, ending in 4821',
  email: 'Check your inbox. We sent an email to you@example.com',
  unclear: 'Enter the code',
};

let page, ports, installed, onMessage;
let reading = null; // set to a promise to make reading the page take a while
const listeners = { local: [], session: [] };
const event = () => ({ addListener() {} });
const area = (name) => {
  let data = {};
  return {
    onChanged: { addListener: (fn) => listeners[name].push(fn) },
    get: async (keys) => Object.fromEntries([keys].flat().filter((k) => k in data).map((k) => [k, data[k]])),
    set: async (values) => {
      const changes = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, { oldValue: data[k], newValue: v }]));
      data = { ...data, ...values };
      for (const fn of listeners[name]) fn(changes);
    },
    reset: (values = {}) => (data = values),
  };
};
const local = area('local'), session = area('session');

globalThis.chrome = {
  storage: { local, session },
  runtime: {
    onMessage: { addListener: (fn) => (onMessage = fn) },
    onInstalled: event(),
    getURL: (p) => `chrome-extension://test/${p}`,
    getContexts: async () => [{}], // the offscreen page is always there
    sendMessage: async () => ({ ok: true, copied: true }),
    getPlatformInfo: async () => ({ os: 'mac' }),
    connectNative: () => {
      if (!installed) throw new Error('not found');
      const port = { asked: [], open: true, postMessage: (m) => port.asked.push(m), disconnect: () => (port.open = false), onDisconnect: event() };
      port.onMessage = { addListener: (fn) => (port.answer = fn) };
      ports.push(port);
      return port;
    },
  },
  commands: { onCommand: event() },
  notifications: { onClicked: event(), create() {}, clear() {} },
  offscreen: { createDocument: async () => {}, closeDocument: async () => {} },
  action: { setBadgeText() {}, setBadgeBackgroundColor() {} },
  tabs: { query: async () => [{ id: 1, windowId: 1 }] },
  scripting: { executeScript: async () => (await reading, [{ result: page }]) },
};
await import('../background.js');

const send = (type) => new Promise((resolve) => onMessage({ to: 'background', type }, { url: '' }, resolve));
const settle = () => new Promise((r) => setTimeout(r, 20));
const state = async () => (await session.get('state')).state;
const start = async (settings, text) => {
  local.reset({ consent: { at: 1 }, ...settings });
  page = text;
  assert.deepEqual(await send('start'), { ok: true, result: true });
  await settle();
  return state();
};
const MAIL_ONLY = { gmailSkipped: true, mailApp: true };
const asked = () => ports.flatMap((p) => p.asked);
const noTexts = () => {
  for (const m of asked()) {
    assert.equal(m.texts, false);
    assert.ok(m.since > Date.now(), 'an old helper, which ignores "texts", finds none to read either');
  }
};

beforeEach(async () => {
  await send('stop');
  session.reset();
  ports = [];
  installed = true;
});

for (const [kind, text] of Object.entries(PAGES)) {
  test(`texts skipped, Mail app, ${kind} page: only the Mail app is asked for`, async () => {
    const s = await start({ textsSkipped: true, ...MAIL_ONLY }, text);
    assert.equal(asked().length, 1);
    assert.equal(asked()[0].mail, true);
    assert.equal(asked()[0].mailSince, s.startedAt - 2 * 60 * 1000);
    noTexts();
    assert.equal(s.sms, 'skipped');
    assert.equal(s.email, true);
  });

  test(`texts skipped, Gmail, ${kind} page: the helper isn't started at all`, async () => {
    const s = await start({ textsSkipped: true }, text);
    assert.equal(ports.length, 0);
    assert.equal(s.status, 'watching');
    assert.equal(s.gmail, true);
  });
}

test('texts skipped: a text the helper sends anyway is ignored', async () => {
  await start({ textsSkipped: true, ...MAIL_ONLY }, PAGES.unclear);
  ports[0].answer({ type: 'messages', v: MAIL_HELPER, items: [{ id: 1, from: 'Acme', text: 'Your code is 482913', date: Date.now() }] });
  await settle();
  assert.equal((await state()).status, 'watching');
});

test('texts skipped: when the Mail app fails, Pluck stops rather than read texts', async () => {
  await start({ textsSkipped: true, ...MAIL_ONLY }, PAGES.sms);
  ports[0].answer({ type: 'mail-error', v: MAIL_HELPER, code: 'no-access' });
  await settle();
  assert.equal((await state()).status, 'nosource');
  assert.equal(ports.length, 1);
  noTexts();

  installed = false; // and the same without a helper
  assert.equal((await start({ textsSkipped: true, ...MAIL_ONLY }, PAGES.sms)).status, 'nosource');
});

test('texts skipped while they are being watched: the helper is closed, and the run goes on without them', async () => {
  const before = await start(MAIL_ONLY, PAGES.sms);
  assert.equal(asked()[0].texts, true);
  await local.set({ textsSkipped: true });
  await settle();
  assert.equal(ports[0].open, false);
  const after = await state();
  assert.equal(after.status, 'watching');
  assert.equal(after.startedAt, before.startedAt, 'it still ends 3 minutes after you clicked');
  ports.shift();
  assert.equal(ports.length, 1);
  noTexts();
});

// Holds up the reading of the page, does something in the meantime, then lets it go on.
const meanwhile = async (settings, act) => {
  local.reset({ consent: { at: 1 }, ...settings });
  page = PAGES.sms;
  let go;
  reading = new Promise((r) => (go = r));
  const starts = [send('start')];
  await settle();
  starts.push(await act());
  reading = null;
  go();
  await Promise.all(starts.flat());
  await settle();
};
const open = () => ports.filter((p) => p.open);

test('texts skipped while the page is still being read: they are never asked for', async () => {
  await meanwhile(MAIL_ONLY, () => local.set({ textsSkipped: true }));
  assert.equal((await state()).status, 'watching');
  assert.equal(open().length, 1);
  noTexts();
});

test('started twice in a row: only one helper is left running', async () => {
  await meanwhile(MAIL_ONLY, () => [send('start')]);
  assert.equal(open().length, 1);
  await send('stop');
  assert.equal(open().length, 0);
});

test('stopped while the page is still being read: no helper is started', async () => {
  await meanwhile(MAIL_ONLY, () => send('stop'));
  assert.equal(ports.length, 0);
  assert.equal((await state()).status, 'idle');
});

test('texts skipped while an email is being read: that email is not counted as used', async () => {
  await start(MAIL_ONLY, PAGES.unclear);
  ports[0].answer({ type: 'mail', v: MAIL_HELPER, items: [{ id: 7, from: 'Acme', fromEmail: 'a@acme.com', subject: 'Your sign-in code', preview: 'Hello', date: Date.now() }] });
  await settle();
  assert.deepEqual(ports[0].asked[1], { type: 'read', id: 7 });
  await local.set({ textsSkipped: true });
  await settle();
  assert.equal((await local.get('usedIds')).usedIds, undefined);
  assert.equal((await state()).status, 'watching');
});

test('texts not skipped: they are asked for from 2 minutes back, and email is the fallback', async () => {
  const s = await start(MAIL_ONLY, PAGES.sms);
  const since = s.startedAt - 2 * 60 * 1000;
  assert.deepEqual(asked(), [{ type: 'watch', since, mailSince: since, texts: true, mail: false }]);
  ports[0].answer({ type: 'error', v: MAIL_HELPER, code: 'no-access' });
  await settle();
  assert.equal(asked().length, 2);
  assert.equal(asked()[1].texts, false);
  assert.equal(asked()[1].mail, true);
  assert.equal(asked()[1].mailSince, since);
  assert.equal((await state()).mail, 'starting');
});

test('email page: texts are not asked for, skipped or not', async () => {
  await start(MAIL_ONLY, PAGES.email);
  assert.equal(asked().length, 1);
  noTexts();
});

test('a helper that misses some junk and trash folders is asked to update before it may read the Mail app', async () => {
  for (const v of [undefined, MAIL_HELPER - 1]) {
    await start({ textsSkipped: true, ...MAIL_ONLY }, PAGES.email);
    const port = ports.at(-1);
    port.answer({ type: 'mail', v, items: [{ id: 5, from: 'Acme', fromEmail: 'a@acme.com', subject: 'Code', preview: 'Your code is 482913', date: Date.now() }] });
    await settle();
    const s = await state();
    assert.equal(s.mail, 'old');
    assert.equal(s.status, 'nosource');
    assert.equal(port.open, false);
  }
});
