// Tests for "Check it's me": when Pluck has to ask, and that nothing gets around it.
// Run: node --test dev/lock.test.mjs
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { check, isFresh, isLocked, isOn, turnOff, turnOn, UNLOCK_MS } from '../lock.js';

// A stand-in for the browser: storage, and a key whose check passes, fails or only sees a touch.
let local, session, person, asked;
const area = (get) => ({
  get: async (k) => (k in get() ? { [k]: get()[k] } : {}),
  set: async (v) => void Object.assign(get(), v),
  remove: async (k) => void delete get()[k],
});
const answer = () => {
  asked += 1;
  if (person === 'cancels') throw new Error('NotAllowedError');
  const authenticatorData = new Uint8Array(37);
  authenticatorData[32] = person === 'verified' ? 0b101 : 0b001;
  return { rawId: new Uint8Array([1, 2, 250]).buffer, response: { authenticatorData: authenticatorData.buffer } };
};
globalThis.chrome = { storage: { local: area(() => local), session: area(() => session) } };
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: { credentials: { create: async (o) => ((created = o.publicKey), answer()), get: async (o) => ((used = o.publicKey), answer()) } },
});
let created, used;
beforeEach(() => {
  local = {};
  session = {};
  person = 'verified';
  asked = 0;
});

test('a check is good for 30 minutes, and not if the clock was changed', () => {
  const now = 1_800_000_000_000;
  assert.equal(UNLOCK_MS, 30 * 60 * 1000);
  assert.equal(isFresh(now, now), true);
  assert.equal(isFresh(now - UNLOCK_MS + 1, now), true);
  assert.equal(isFresh(now - UNLOCK_MS, now), false);
  assert.equal(isFresh(now + 1, now), false);
  assert.equal(isFresh(undefined, now), false);
});

test('off until you switch it on', async () => {
  assert.equal(await isOn(), false);
  assert.equal(await isLocked(), false);
  await check();
  assert.equal(asked, 0);
});

test('switching it on asks for a real check, and counts as the first one', async () => {
  await turnOn();
  assert.equal(created.authenticatorSelection.userVerification, 'required');
  assert.equal(created.authenticatorSelection.authenticatorAttachment, 'platform');
  assert.equal(await isOn(), true);
  assert.equal(await isLocked(), false);
});

test('cancelling leaves it off', async () => {
  person = 'cancels';
  await assert.rejects(turnOn());
  assert.equal(await isOn(), false);
});

test('asks again after 30 minutes and after the browser was closed', async () => {
  await turnOn();
  session.unlockedAt -= UNLOCK_MS;
  assert.equal(await isLocked(), true);
  await check();
  assert.deepEqual([...used.allowCredentials[0].id], [1, 2, 250]);
  assert.equal(used.userVerification, 'required');
  assert.equal(await isLocked(), false);
  session = {}; // the browser was closed
  assert.equal(await isLocked(), true);
});

test('cancelling, or a touch without a check, keeps it locked', async () => {
  await turnOn();
  session = {};
  for (person of ['cancels', 'only touched']) {
    await assert.rejects(check());
    assert.equal(await isLocked(), true);
  }
});

test('switching it off needs the check too', async () => {
  await turnOn();
  person = 'cancels';
  await assert.rejects(turnOff());
  assert.equal(await isOn(), true);
  person = 'verified';
  await turnOff();
  assert.equal(await isOn(), false);
  assert.equal(await isLocked(), false);
});
