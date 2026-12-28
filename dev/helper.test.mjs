// Tests the Messages helper against a throwaway Messages database and a throwaway Mail folder.
// Run: node --test dev/
// Builds the helper and the fake-database tool first (needs Xcode's swiftc).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { addMail, initMail, setPreview } from './fake-mail.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pluck-helper-'));
const host = path.join(tmp, 'pluck-messages');
const fake = path.join(tmp, 'fake-messages');
const db = path.join(tmp, 'chat.db');
const mailDir = path.join(tmp, 'Mail');

before(() => {
  execFileSync('swiftc', ['-O', path.join(root, 'helper', 'messages-host.swift'), '-o', host], { stdio: 'ignore' });
  execFileSync('swiftc', ['-O', path.join(root, 'dev', 'fake-messages.swift'), '-o', fake], { stdio: 'ignore' });
  execFileSync(fake, [db, 'init']);
  initMail(mailDir);
  execFileSync(host, [], { input: '' }); // macOS checks a new program the first time it runs, which can take seconds
});
const helpers = [];
after(() => {
  for (const child of helpers) child.kill(); // a failed test may have left one running
  fs.rmSync(tmp, { recursive: true, force: true });
});

// Talks to the helper the way Chrome does: 4-byte length + JSON.
function startHelper(dbPath, mailPath = mailDir) {
  const child = spawn(host, [], { env: { ...process.env, PLUCK_CHAT_DB: dbPath, PLUCK_MAIL_DIR: mailPath } });
  helpers.push(child);
  const inbox = [];
  let buffer = Buffer.alloc(0);
  child.stdout.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 4 && buffer.length >= 4 + buffer.readUInt32LE(0)) {
      const len = buffer.readUInt32LE(0);
      inbox.push(JSON.parse(buffer.subarray(4, 4 + len).toString('utf8')));
      buffer = buffer.subarray(4 + len);
    }
  });
  const post = (obj) => {
    const json = Buffer.from(JSON.stringify(obj));
    const header = Buffer.alloc(4);
    header.writeUInt32LE(json.length);
    child.stdin.write(Buffer.concat([header, json]));
  };
  const next = async (pred, ms = 3000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const hit = inbox.find(pred);
      if (hit) return hit;
      await new Promise((r) => setTimeout(r, 50));
    }
    return null;
  };
  return { child, post, next, inbox };
}

test('reads a new incoming text (stored the modern way, in attributedBody)', async () => {
  const h = startHelper(db);
  h.post({ type: 'watch', since: Date.now() - 2 * 60000 });
  assert.ok(await h.next((m) => m.type === 'ready'), 'helper should say ready');
  execFileSync(fake, [db, 'add', '72975', 'Your Zillow verification code is 482913. Don’t share it.']);
  const got = await h.next((m) => m.type === 'messages');
  assert.ok(got, 'helper should pass the text on');
  assert.equal(got.items.length, 1, 'old texts and your own sent texts are left out');
  assert.equal(got.items[0].text, 'Your Zillow verification code is 482913. Don’t share it.');
  assert.equal(got.items[0].from, '72975');
  assert.ok(Math.abs(got.items[0].date - Date.now()) < 5000, 'date converted to unix ms');
  h.child.stdin.end();
});

test('reads a text stored the old way (plain text column)', async () => {
  const h = startHelper(db);
  const since = Date.now();
  h.post({ type: 'watch', since });
  await h.next((m) => m.type === 'ready');
  execFileSync(fake, [db, 'add', 'Acme', 'Acme: 551234 is your login code', 'plain']);
  const got = await h.next((m) => m.type === 'messages');
  assert.equal(got?.items.map((i) => i.text).join('|'), 'Acme: 551234 is your login code');
  h.child.stdin.end();
});

test('reports missing access instead of crashing', async () => {
  const locked = path.join(tmp, 'locked');
  fs.mkdirSync(locked);
  fs.copyFileSync(db, path.join(locked, 'chat.db'));
  fs.chmodSync(locked, 0o000); // like macOS blocking the Messages folder without Full Disk Access
  const h = startHelper(path.join(locked, 'chat.db'));
  h.post({ type: 'watch', since: Date.now() });
  const got = await h.next((m) => m.type === 'error');
  fs.chmodSync(locked, 0o700);
  assert.equal(got?.code, 'no-access');
  h.child.stdin.end();
});

test('exits when Chrome closes the connection', async () => {
  const h = startHelper(db);
  h.post({ type: 'watch', since: Date.now() });
  await h.next((m) => m.type === 'ready');
  const exited = new Promise((r) => h.child.on('exit', r));
  h.child.stdin.end();
  assert.equal(await exited, 0);
});

// --- Email from the Mail app ---

// Every test gets a Mail folder of its own, so one test's emails don't turn up in the next.
let folders = 0;
const freshMail = (options) => {
  const dir = path.join(tmp, `Mail-${++folders}`);
  initMail(dir, options);
  return dir;
};

const watchMail = async (dir = freshMail(), since = Date.now() - 2 * 60000) => {
  const h = startHelper(db, dir);
  h.dir = dir;
  h.post({ type: 'watch', since, texts: false, mail: true });
  assert.ok(await h.next((m) => m.type === 'mail-ready'), 'helper should say the Mail app can be read');
  return h;
};

test('reads a new email from the Mail app: sender, subject, preview and time', async () => {
  const h = await watchMail();
  assert.equal(h.inbox.some((m) => m.type === 'ready' || m.type === 'messages'), false, 'texts were not asked for');
  assert.equal(h.inbox.some((m) => m.type === 'mail'), false, 'the old email and the one you sent are left out');
  const id = addMail(h.dir, { from: 'Swisscom', address: 'no-reply@swisscom.ch', subject: 'Ihr Bestätigungscode', preview: 'Ihr Code lautet 482913. Er ist 10 Minuten gültig.' });
  const got = await h.next((m) => m.type === 'mail');
  assert.ok(got, 'helper should pass the email on');
  assert.deepEqual(
    got.items.map(({ date, ...rest }) => rest),
    [{ id, subject: 'Ihr Bestätigungscode', preview: 'Ihr Code lautet 482913. Er ist 10 Minuten gültig.', from: 'Swisscom', fromEmail: 'no-reply@swisscom.ch' }],
  );
  assert.ok(Math.abs(got.items[0].date - Date.now()) < 5000, 'time in unix ms');
  assert.equal(got.v, 2, 'answers say which helper this is');
  h.child.stdin.end();
});

test('skips junk, the trash and deleted mail, and keeps "Re:" on the subject', async () => {
  const h = await watchMail();
  addMail(h.dir, { from: 'Scam', address: 'x@scam.example', subject: 'Code', preview: 'Your code is 666666', mailbox: 'Junk' });
  addMail(h.dir, { from: 'Gone', address: 'x@gone.example', subject: 'Code', preview: 'Your code is 777777', deleted: 1 });
  addMail(h.dir, { from: 'Acme', address: 'hi@acme.com', prefix: 'Re: ', subject: 'Presents', preview: 'Your code is 135790', mailbox: 'Presents' });
  const got = await h.next((m) => m.type === 'mail');
  assert.deepEqual(got?.items.map((i) => `${i.subject}|${i.preview}`), ['Re: Presents|Your code is 135790']);
  h.child.stdin.end();
});

test('passes an email on again once Mail has filled in its preview', async () => {
  const h = await watchMail();
  const id = addMail(h.dir, { from: 'Acme', address: 'no-reply@acme.com', subject: 'Sign in to Acme' });
  const first = await h.next((m) => m.type === 'mail' && m.items.some((i) => i.id === id));
  assert.equal(first?.items[0].preview, '');
  setPreview(h.dir, id, 'Use 902817 to sign in.');
  const second = await h.next((m) => m.type === 'mail' && m.items.some((i) => i.id === id && i.preview));
  assert.equal(second?.items[0].preview, 'Use 902817 to sign in.');
  await new Promise((r) => setTimeout(r, 1200));
  assert.equal(h.inbox.filter((m) => m.type === 'mail').length, 2, 'and then never again');
  h.child.stdin.end();
});

test("reads one email's text when asked, from its file", async () => {
  const h = await watchMail();
  const html = `<html><head><style>.c{color:red}</style><title>Zillow</title></head><body><div>Hi Z&uuml;rich &amp; co,</div>
    <p>Your verification code is:</p><table><tr><td><span>7</span><span>5</span><span>6</span><span>4</span><span>0</span><span>3</span></td></tr></table>
    <p>This code expires in 10&nbsp;minutes &#8211; don&#39;t share it.</p></body></html>`;
  const id = addMail(h.dir, { from: 'Zillow', address: 'no-reply@zillow.com', subject: 'Sign in to Zillow', preview: 'Hi, here is what you asked for', html });
  assert.ok(id >= 1000, 'a message number that Mail files away in nested folders');
  await h.next((m) => m.type === 'mail' && m.items.some((i) => i.id === id));
  h.post({ type: 'read', id });
  const html1 = await h.next((m) => m.type === 'body' && m.id === id);
  assert.match(html1?.text ?? '', /Your verification code is:\n\s*756403\s*\nThis code expires in 10 minutes – don't share it\./);
  assert.doesNotMatch(html1.text, /color:red|Zillow<|&amp;/);

  const plain = addMail(h.dir, { from: 'Bank', address: 'info@bank.ch', subject: 'Anmeldung', preview: 'Guten Tag', body: 'Grüezi\n\nIhr Sicherheitscode für die Anmeldung = 240681. Bitte geben Sie ihn nicht weiter, auch nicht an uns.\n' });
  await h.next((m) => m.type === 'mail' && m.items.some((i) => i.id === plain));
  h.post({ type: 'read', id: plain });
  const text = await h.next((m) => m.type === 'body' && m.id === plain);
  assert.equal(text?.text, 'Grüezi\r\n\r\nIhr Sicherheitscode für die Anmeldung = 240681. Bitte geben Sie ihn nicht weiter, auch nicht an uns.');
  h.child.stdin.end();
});

test("won't read an email that didn't arrive while it was watching", async () => {
  const dir = freshMail();
  const old = addMail(dir, { from: 'Old', address: 'a@old.example', subject: 'Old code', preview: 'x', body: 'Your code is 121212', at: Date.now() - 10 * 60000 });
  const h = await watchMail(dir);
  h.post({ type: 'read', id: old });
  const got = await h.next((m) => m.type === 'body' && m.id === old);
  assert.ok(got && !('text' in got), 'answers without any text');
  h.child.stdin.end();
});

test('understands arrival times counted from 2001 as well', async () => {
  const dir = freshMail({ firstId: 1, appleTime: true });
  const h = await watchMail(dir);
  assert.equal(h.inbox.some((m) => m.type === 'mail'), false, 'the old email is still left out');
  const id = addMail(dir, { from: 'Acme', address: 'no-reply@acme.com', subject: 'Code', preview: 'Your code is 314159', body: 'Your code is 314159', appleTime: true });
  const got = await h.next((m) => m.type === 'mail');
  assert.equal(got?.items[0].preview, 'Your code is 314159');
  assert.ok(Math.abs(got.items[0].date - Date.now()) < 5000, 'time in unix ms');
  h.post({ type: 'read', id });
  assert.equal((await h.next((m) => m.type === 'body'))?.text, 'Your code is 314159', 'a low message number sits in Data/Messages');
  h.child.stdin.end();
});

test('texts and email together, each with its own answer', async () => {
  const dir = freshMail();
  const h = startHelper(db, dir);
  h.post({ type: 'watch', since: Date.now() - 1000, mail: true });
  assert.ok(await h.next((m) => m.type === 'ready'));
  assert.ok(await h.next((m) => m.type === 'mail-ready'));
  execFileSync(fake, [db, 'add', '72975', 'Your code is 808080']);
  addMail(dir, { from: 'Acme', address: 'no-reply@acme.com', subject: 'Code', preview: 'Your code is 909090' });
  assert.ok(await h.next((m) => m.type === 'messages' && m.items.some((i) => i.text === 'Your code is 808080')));
  assert.equal((await h.next((m) => m.type === 'mail'))?.items[0].preview, 'Your code is 909090');
  h.child.stdin.end();
});

test('says what is wrong with Mail instead of crashing', async () => {
  const locked = path.join(tmp, 'Mail-locked');
  fs.mkdirSync(locked, { mode: 0o000 }); // like ~/Library/Mail without Full Disk Access
  let h = startHelper(db, locked);
  h.post({ type: 'watch', since: Date.now(), mail: true });
  const denied = await h.next((m) => m.type === 'mail-error');
  fs.chmodSync(locked, 0o700);
  assert.equal(denied?.code, 'no-access');
  assert.ok(await h.next((m) => m.type === 'ready'), 'texts still work');
  h.child.stdin.end();

  h = startHelper(db, path.join(tmp, 'no-such-folder')); // the Mail app was never set up
  h.post({ type: 'watch', since: Date.now(), texts: false, mail: true });
  assert.equal((await h.next((m) => m.type === 'mail-error'))?.code, 'no-db');
  h.child.stdin.end();

  const odd = path.join(tmp, 'Mail-odd'); // an index Pluck doesn't know its way around
  fs.mkdirSync(path.join(odd, 'V12', 'MailData'), { recursive: true });
  execFileSync('/usr/bin/sqlite3', [path.join(odd, 'V12', 'MailData', 'Envelope Index'), 'CREATE TABLE messages (ROWID INTEGER PRIMARY KEY, arrived INTEGER);']);
  h = startHelper(db, odd);
  h.post({ type: 'watch', since: Date.now(), texts: false, mail: true });
  assert.equal((await h.next((m) => m.type === 'mail-error'))?.code, 'unsupported');
  h.child.stdin.end();
});
