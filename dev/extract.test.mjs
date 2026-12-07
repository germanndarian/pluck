// Run: node --test dev/
// All emails below are made-up samples.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findCode, looksLikeCodeEmail, worthOpening } from '../extension/extract.js';

const finds = [
  ['code in preview', 'Your verification code', 'Hi there, Your verification code is 482913. It expires in 10 minutes.', '482913'],
  ['code in subject, first', '482913 is your Instagram code', 'Hi, someone tried to log in to your account.', '482913'],
  ['google G- prefix', 'G-583920 is your Google verification code', 'Do not share this code with anyone.', '583920'],
  ['4 digits after label', 'Microsoft account security code', 'Microsoft account Security code Please use the following security code for the Microsoft account da*****@example.com. Security code: 7391 If you don\'t recognize the account', '7391'],
  ['slack style', 'Slack confirmation code: XKF-7Q2', 'Your confirmation code is below — enter it in your open browser window.', 'XKF-7Q2'],
  ['german, spaced', 'Ihr Bestätigungscode', 'Hallo, Ihr Bestätigungscode lautet: 905 172. Er ist 10 Minuten gültig.', '905172'],
  ['alphanumeric', 'Your one-time passcode', 'Use this passcode to sign in: A7K9QZ. Do not share it.', 'A7K9QZ'],
  ['phone number nearby', 'Your security code', 'Call us at +41 44 668 18 00 if this wasn\'t you. Code: 551234', '551234'],
  ['french', 'Code de vérification', 'Bonjour, votre code de vérification est 334455.', '334455'],
  ['steam style', 'Your Steam account: Access from new computer', 'Dear user, Here is the Steam Guard code you need to login to account xyz: 7KX2P', '7KX2P'],
  ['8 digits', 'Sign in to Acme', 'Your temporary login code: 84021173 (valid for 5 minutes)', '84021173'],
  ['code + date', 'Your login code', 'Requested on 07.12.2026 at 10:32. Your code is 660218.', '660218'],
  ['code next to year', 'Verify your sign-in', 'Enter 271828 to finish signing in. © 2026 Acme Inc.', '271828'],
  ['glued to a colon', 'Your Zillow one-time code', 'Your Zillow one-time code is:756403', '756403'],
  ['glued on both sides', 'Here’s your one-time code', 'Your Zillow one-time code is:756403This code will expire in 15 minutes.', '756403'],
  ['invisible padding', 'Your code', '\u200c\u00a0\u200cYour code is 4\u200c81\u200c234\u200c.', '481234'],
  ['full email body', 'Here’s your one-time code', 'Here’s your one-time code\nYour Zillow one-time code is:\n756403\nThis code will expire in 15 minutes.\n\nZillow, Inc.\n1301 Second Avenue, Floor 36\nSeattle, WA 98101\n©2006–2026', '756403'],
];

for (const [name, subject, preview, want] of finds) {
  test(`finds: ${name}`, () => {
    assert.equal(findCode(subject, preview)?.code, want);
  });
}

const ignores = [
  ['order email', 'Your order #482913 has shipped', 'Total: CHF 1299.00. Track your parcel with the link below.'],
  ['sign-in alert with date', 'New sign-in on Mac', 'We noticed a new sign-in to your account on December 7, 2026 at 10:32. If this was you, you don\'t need to do anything.'],
  ['promo code', 'Black Friday: 30% off everything', 'Use code SAVE30 at checkout. Offer ends 2026-12-01.'],
  ['newsletter', 'Weekly digest', '3 new stories from 2026 you might like, plus 12500 readers joined.'],
  ['price near keyword', 'Your invoice', 'Payment confirmed: CHF 4500 for order 1182.'],
  ['ip address', 'Security alert', 'Sign-in from IP 85.195.12.34 in Zurich, Switzerland.'],
];

for (const [name, subject, preview] of ignores) {
  test(`ignores: ${name}`, () => {
    assert.equal(findCode(subject, preview), null);
  });
}

test('code email whose code is not in the preview', () => {
  const subject = 'Your verification code';
  const preview = 'Thanks for signing up! To finish creating your account, please enter the verification code below in the window where you started signing up. This code expires';
  assert.equal(findCode(subject, preview), null);
  assert.equal(looksLikeCodeEmail(subject, preview), true);
});

test('which emails are worth opening when the preview has no code', () => {
  assert.equal(worthOpening('Here’s your one-time code', 'Use this code to finish signing in'), true);
  assert.equal(worthOpening('Sign in to Zillow', 'Click below'), true);
  assert.equal(worthOpening('Bestätige deine Anmeldung', 'Hallo'), true);
  assert.equal(worthOpening('Lunch tomorrow?', 'Log in to see the menu'), false); // only the subject counts for login words
  assert.equal(worthOpening('Your order has shipped', 'Track it here.'), false);
});

test('ordinary mail does not look like a code email', () => {
  assert.equal(looksLikeCodeEmail('Lunch tomorrow?', 'Hey, are you free at 12?'), false);
  assert.equal(looksLikeCodeEmail('Your order has shipped', 'Track it here.'), false);
});
