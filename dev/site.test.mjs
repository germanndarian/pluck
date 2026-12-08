// Tests for the site check: Pluck may only type a code into the site that sent it.
// Run: node --test dev/site.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boundSite, checkSite, siteOf } from '../site.js';

const email = (fromEmail) => ({ source: 'email', fromEmail });
const sms = (bound = null) => ({ source: 'sms', bound });

test('siteOf: the name a site is registered under', () => {
  assert.equal(siteOf('login.zillow.com'), 'zillow.com');
  assert.equal(siteOf('ZILLOW.COM.'), 'zillow.com');
  assert.equal(siteOf('www.bbc.co.uk'), 'bbc.co.uk');
  assert.equal(siteOf('mail.service.com.au'), 'service.com.au');
  assert.equal(siteOf('someone.github.io'), 'someone.github.io');
  assert.equal(siteOf('app.someone.vercel.app'), 'someone.vercel.app');
  assert.equal(siteOf('localhost'), 'localhost');
  assert.equal(siteOf('127.0.0.1'), '127.0.0.1');
  assert.equal(siteOf(''), null);
});

test('a code from the same site is filled in', () => {
  const r = checkSite('https://www.zillow.com/user/acct/login', email('no-reply@mail.zillow.com'));
  assert.equal(r.fill, true);
  assert.equal(r.why, 'same-site');
});

test('a code from another company that owns the page is filled in (Microsoft → live.com)', () => {
  assert.equal(checkSite('https://login.live.com/ppsecure', email('account-security-noreply@accountprotection.microsoft.com')).why, 'same-owner');
  assert.equal(checkSite('https://www.instagram.com/accounts/login', email('security@mail.instagram.com')).why, 'same-site');
  assert.equal(checkSite('https://www.facebook.com/checkpoint', email('security@facebookmail.com')).why, 'same-owner');
});

test('look-alike pages never get the code', () => {
  for (const page of [
    'https://zi11ow-login.com/verify', // typo
    'https://zillow.xyz/verify', // same name, other ending
    'https://zillow.com.secure-check.io/verify', // the real name in front of someone else's
    'https://zillow-com.translate.goog/verify', // a proxy
    'https://zillow.github.io/verify', // free hosting
  ]) {
    const r = checkSite(page, email('no-reply@mail.zillow.com'));
    assert.equal(r.fill, false, page);
    assert.equal(r.why, 'other-site', page);
    assert.equal(r.from, 'zillow.com', page);
  }
});

test('pages anyone can publish on never get a code by themselves, not even from that company', () => {
  const r = checkSite('https://docs.google.com/forms/d/e/1FAIpQL/viewform', email('no-reply@accounts.google.com'));
  assert.equal(r.fill, false);
  assert.equal(r.why, 'public-page');
  assert.equal(r.key, null); // a yes there is never remembered
  assert.equal(checkSite('https://accounts.google.com/signin', email('no-reply@accounts.google.com')).fill, true);
});

test("a text with no site in it isn't filled in until you say so", () => {
  const r = checkSite('https://www.zillow.com/verify', sms());
  assert.equal(r.fill, false);
  assert.equal(r.why, 'unknown');
  assert.equal(r.key, 'zillow.com|texts');
  assert.equal(checkSite('https://www.zillow.com/verify', sms(), ['zillow.com|texts']).why, 'trusted');
  // Saying yes on one site says nothing about another.
  assert.equal(checkSite('https://zi11ow-login.com/verify', sms(), ['zillow.com|texts']).fill, false);
});

test('"@site #code" in a message decides where the code goes', () => {
  const text = 'Your Acme code is 123456.\n\n@acme.com #123456';
  assert.equal(boundSite(text, '123456'), 'acme.com');
  assert.equal(boundSite('Code: AB12CD\n@login.acme.co.uk #ab12cd', 'AB12CD'), 'acme.co.uk');
  assert.equal(boundSite(text, '654321'), null); // the line is about a different code
  assert.equal(boundSite('Email us at help@acme.com #123456', '123456'), null); // an address, not the format
  assert.equal(checkSite('https://auth.acme.com/otp', sms(boundSite(text, '123456'))).fill, true);
  const r = checkSite('https://acme-auth.net/otp', sms(boundSite(text, '123456')));
  assert.equal(r.why, 'other-site');
  assert.equal(r.from, 'acme.com');
});

test('you can trust a site + sender pair you checked yourself', () => {
  const hit = email('noreply@id.service-mail.com');
  const r = checkSite('https://app.service.io/login', hit);
  assert.equal(r.why, 'other-site');
  assert.equal(r.key, 'service.io|service-mail.com');
  assert.equal(checkSite('https://app.service.io/login', hit, [r.key]).fill, true);
  // The same yes doesn't cover a different sender.
  assert.equal(checkSite('https://app.service.io/login', email('x@attacker.net'), [r.key]).fill, false);
});

test('pages that are not websites are never filled', () => {
  assert.equal(checkSite('chrome://settings', email('a@b.com')).why, 'no-page');
  assert.equal(checkSite('not a url', email('a@b.com')).why, 'no-page');
});
