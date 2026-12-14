// "Check it's me": an optional lock. When it's on, Pluck asks for Touch ID (or Windows Hello) before it
// starts watching, at most once every 30 minutes, and again after the browser was closed.
//
// The check is done by the computer, through the browser's passkey support: Pluck makes a key that only
// works after you've confirmed it's you. Pluck learns yes or no, and never sees a fingerprint or password.
export const UNLOCK_MS = 30 * 60 * 1000;

const random = (n) => crypto.getRandomValues(new Uint8Array(n));
const toText = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer)));
const toBytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const VERIFIED = 4; // the bit in the answer that says the person was checked, not just present

// Is the last check still good? One from the future (the clock was changed) isn't.
export const isFresh = (unlockedAt, now = Date.now()) =>
  typeof unlockedAt === 'number' && now >= unlockedAt && now - unlockedAt < UNLOCK_MS;

export const isOn = async () => Boolean((await chrome.storage.local.get('lock')).lock?.id);

export async function isLocked() {
  if (!(await isOn())) return false;
  return !isFresh((await chrome.storage.session.get('unlockedAt')).unlockedAt);
}

// Can this computer check who you are at all?
export async function canCheck() {
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

// What the check is called on this computer.
export async function checkName() {
  const { os } = await chrome.runtime.getPlatformInfo();
  return os === 'mac' ? 'Touch ID' : os === 'win' ? 'Windows Hello' : 'your screen lock';
}

const unlocked = () => chrome.storage.session.set({ unlockedAt: Date.now() });

// Switching it on makes the key, which already asks for the check once. Throws if you cancel.
export async function turnOn() {
  const key = await navigator.credentials.create({
    publicKey: {
      challenge: random(32),
      rp: { name: 'Pluck' },
      user: { id: random(16), name: 'Pluck', displayName: 'Pluck' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'discouraged', userVerification: 'required' },
      timeout: 60_000,
    },
  });
  if (!key) throw new Error('No key was made');
  await chrome.storage.local.set({ lock: { id: toText(key.rawId) } });
  await unlocked();
}

// Asks for the check. Throws if it's cancelled or fails.
export async function check() {
  const { lock } = await chrome.storage.local.get('lock');
  if (!lock?.id) return; // it's off
  const answer = await navigator.credentials.get({
    publicKey: {
      challenge: random(32),
      allowCredentials: [{ type: 'public-key', id: toBytes(lock.id), transports: ['internal'] }],
      userVerification: 'required',
      timeout: 60_000,
    },
  });
  if (!(new Uint8Array(answer.response.authenticatorData)[32] & VERIFIED)) throw new Error('Not checked');
  await unlocked();
}

// Switching it off asks first too. Otherwise anyone at your computer could just switch it off.
export async function turnOff() {
  await check();
  await chrome.storage.local.remove('lock');
  await chrome.storage.session.remove('unlockedAt');
}
