// Finds a verification code in an email's subject + preview text.
// Pure functions with no browser APIs, so the same file runs in the extension and in Node tests.

// Word stems that show up near verification codes (English, German, French, Italian, Spanish).
const KEYWORD_RE = new RegExp(
  [
    'code', 'verif', 'otp', 'one[- ]?time', 'pass ?code', '\\bpin\\b', 'security', 'log[- ]?in',
    'sign[- ]?in', 'confirm', 'authenti', '2fa', 'mfa', 'two[- ]?factor', 'token',
    'bestätig', 'bestaetig', 'sicherheit', 'anmeld', 'einmal', 'zugang', 'zwei[- ]?faktor',
    'vérif', 'connexion', 'codice', 'accesso', 'código',
  ].join('|'),
  'giu',
);

// Phrases that only appear in emails whose whole point is a code. Used to tell
// "a code email whose code is cut off in the preview" apart from ordinary mail.
const CODE_EMAIL_RE =
  /(verification|security|login|log-in|sign[- ]?in|confirmation|access|one[- ]?time|temporary|authentication|2fa|your)\s+(pass)?code|passcode|\botp\b|bestätigungs?code|verifizierungscode|sicherheitscode|anmeldecode|einmal(pass)?code|zugangscode|code de (vérification|sécurité|connexion)|codice (di verifica|di sicurezza|di accesso)|código de (verificación|seguridad|acceso)/iu;

// A code candidate: 4–8 digits, "123 456"/"123-456", Google-style "G-123456",
// Slack-style "XKF-7Q2", or 5–10 uppercase letters+digits mixed ("A7K9QZ").
const CANDIDATE_RE =
  /(?<![\p{L}\p{N}@.,:/#$€£¥+\-_=&?%*])(?:G-)?(\d{3}[  -]\d{3}|\d{4,8}|[A-Z0-9]{3,4}-[A-Z0-9]{3,4}|(?=[A-Z0-9]*[A-Z])(?=[A-Z0-9]*\d)[A-Z0-9]{5,10})(?![\p{L}\p{N}@/\-_%*]|[.,]\d)/gu;

const CURRENCY_BEFORE = /(chf|usd|eur|gbp|sfr\.?|fr\.|\$|€|£|¥)\s*$/i;
const REFERENCE_BEFORE = /(order|bestellung|bestell-?nr|invoice|rechnung|ticket|tracking|sendung|reference|referenz|\bnr\.?|\bno\.?|#)\s*:?\s*$/i;
const PROMO_TEXT = /promo|coupon|discount|rabatt|gutschein|voucher|% off|\boff\b|\bsale\b/i;
const YEAR = /^(19|20)\d\d$/;

function keywordSpans(text) {
  const spans = [];
  for (const m of text.matchAll(KEYWORD_RE)) spans.push([m.index, m.index + m[0].length]);
  return spans;
}

function score(text, start, end, raw, prefixed, subjectEnd, spans, promo) {
  const digitsOnly = /^\d+$/.test(raw);
  const spaced = /^\d{3}[  -]\d{3}$/.test(raw);
  let s = 0;

  if (prefixed) s += 3;
  else if (digitsOnly) s += raw.length === 6 ? 3 : 2;
  else if (spaced) s += 2;
  else if (raw.includes('-')) s += 2;
  else s += 1;

  if (start < subjectEnd) s += 2;

  // Distance to the nearest keyword before ("code is 123456") or after ("123456 is your code").
  let before = Infinity;
  let after = Infinity;
  for (const [ks, ke] of spans) {
    if (ke <= start) before = Math.min(before, start - ke);
    else if (ks >= end) after = Math.min(after, ks - end);
  }
  if (before <= 25) s += 5;
  else if (before <= 60) s += 3;
  else if (before <= 120) s += 1;
  if (after <= 25) s += 4;

  const lead = text.slice(Math.max(0, start - 30), start);
  const tail = text.slice(end, end + 6);
  if (YEAR.test(raw) && before > 25) s -= 5;
  if (CURRENCY_BEFORE.test(lead)) s -= 10;
  if (REFERENCE_BEFORE.test(lead)) s -= 6;
  if (/\d[\s ]?$/.test(lead) || /^[\s ]?\d/.test(tail)) s -= 6; // part of a phone number etc.
  if (promo) s -= digitsOnly ? 3 : 6;
  return s;
}

const MIN_SCORE = 5;

// Email text often arrives squashed ("code is:756403This code…") or padded with invisible
// characters (hidden "preheader" text). Tidy that up before looking for a code.
const tidy = (s) =>
  s
    .replace(/[​-‍⁠﻿͏­]/g, '')
    .replace(/(\D):(?=\d)/g, '$1: ')
    .replace(/(\d)(?=[A-Z][a-z])/g, '$1 ');

/**
 * @param {string} subject
 * @param {string} body  The preview Gmail shows under the subject, or the full email text.
 * @returns {{code: string, score: number} | null}
 */
export function findCode(subject = '', body = '') {
  const cleanSubject = tidy(subject);
  const text = `${cleanSubject}\n${tidy(body)}`;
  const spans = keywordSpans(text);
  if (spans.length === 0) return null; // not a code email at all

  const subjectEnd = cleanSubject.length;
  const promo = PROMO_TEXT.test(text);
  let best = null;

  for (const m of text.matchAll(CANDIDATE_RE)) {
    const raw = m[1];
    const prefixed = m[0].startsWith('G-');
    const start = m.index + (prefixed ? 2 : 0);
    const end = start + raw.length;
    const s = score(text, start, end, raw, prefixed, subjectEnd, spans, promo);
    if (s >= MIN_SCORE && (!best || s > best.score)) {
      const code = /^\d{3}[  -]\d{3}$/.test(raw) ? raw.replace(/[  -]/, '') : raw;
      best = { code, score: s };
    }
  }
  return best;
}

/** True when the email is clearly about a code, even if no code was found in the preview. */
export function looksLikeCodeEmail(subject = '', preview = '') {
  return CODE_EMAIL_RE.test(`${subject}\n${preview}`);
}

// Subjects of sign-in / verification emails. Only the subject is checked, because
// footers of ordinary emails often say things like "Log in to manage your settings".
const LOGIN_SUBJECT_RE =
  /sign[- ]?in|log[- ]?in|login|verif|confirm (your|this|my)|authenticat|one[- ]?time|2-step|two-step|two-factor|security|access|passcode|anmeld|einlogg|bestätig|verifizier|sicherheit|zugang|connexion|vérif|accedi|iniciar sesi/i;

/** True when an email whose preview has no code is worth opening to look for one. */
export function worthOpening(subject = '', preview = '') {
  return looksLikeCodeEmail(subject, preview) || LOGIN_SUBJECT_RE.test(subject);
}
