// Run: node --test dev/
// Page texts below are made-up samples of "enter your code" screens.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickChannel } from '../extension/channel.js';

const cases = [
  ['texted, masked number', 'Enter the code we texted to (•••) •••-4821', 'sms'],
  ['SMS, swiss number', 'Wir haben dir einen Code per SMS an +41 79 ••• •• 12 gesendet.', 'sms'],
  ['ending in', 'We sent a verification code to your phone number ending in 4821.', 'sms'],
  ['text message', 'Check your text messages for a 6-digit code', 'sms'],
  ['masked email', 'We sent a 6-digit code to d•••••@gmail.com', 'email'],
  ['check inbox', 'Check your inbox. We emailed you a sign-in code.', 'email'],
  ['german email', 'Gib den Code ein, den wir an deine E-Mail-Adresse gesendet haben.', 'email'],
  ['full email address', 'We sent a code to test.user@example.com', 'email'],
  ['no hint', 'Enter your verification code', null],
  ['both mentioned equally', 'We sent a code to your phone and your email.', null],
  ['email code, option to use phone', 'We sent a code to d•••@gmail.com. Didn’t get it? Use your phone instead.', 'email'],
];

for (const [name, text, want] of cases) {
  test(`channel: ${name}`, () => {
    assert.equal(pickChannel(text).channel, want);
  });
}
