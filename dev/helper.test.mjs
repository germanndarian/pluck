// Tests the Messages helper against a throwaway database. Run: node --test dev/
// Builds the helper and the fake-database tool first (needs Xcode's swiftc).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'swoop-helper-'));
const host = path.join(tmp, 'swoop-messages');
const fake = path.join(tmp, 'fake-messages');
const db = path.join(tmp, 'chat.db');

before(() => {
  execFileSync('swiftc', ['-O', path.join(root, 'helper', 'messages-host.swift'), '-o', host], { stdio: 'ignore' });
  execFileSync('swiftc', ['-O', path.join(root, 'dev', 'fake-messages.swift'), '-o', fake], { stdio: 'ignore' });
  execFileSync(fake, [db, 'init']);
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// Talks to the helper the way Chrome does: 4-byte length + JSON.
function startHelper(dbPath) {
  const child = spawn(host, [], { env: { ...process.env, SWOOP_CHAT_DB: dbPath } });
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
