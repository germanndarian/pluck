// Types the code into the page's code field. Injected with chrome.scripting, so it must be
// fully self-contained. It never presses a submit button.
// Returns 'field' or 'boxes' when it filled something, null when there's no clear code field.
// With onlyLook, it types nothing and only says what it would fill.
export function fillCode(code, onlyLook = false) {
  const CODE_WORDS = /code|otp|one.?time|passcode|\bpin\b|token|verif|2fa|mfa|totp|security|bestätig|sicherheit|einmal|vérif|codice|código/i;
  // Fields that are clearly something else, judged by their name/id/autocomplete/type only.
  const OTHER_FIELD = /e-?mail|user.?name|login.?name|full.?name|first.?name|last.?name|password|passwort|search|suche|phone|telefon|address|adresse|coupon|promo|gutschein|discount|zip|postal|\bplz\b|card|cvc|cvv/i;
  const TEXT_TYPES = new Set(['text', 'tel', 'number', '']);

  const usable = (el) =>
    !el.disabled && !el.readOnly && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const labelText = (el) => {
    const ids = (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
    return [
      el.getAttribute('aria-label'), el.placeholder, el.title,
      ...[...(el.labels ?? [])].map((l) => l.textContent),
      ...ids.map((id) => document.getElementById(id)?.textContent),
    ].join(' ');
  };
  const identity = (el) => [el.name, el.id, el.getAttribute('autocomplete'), el.type].join(' ');

  const type = (el, text) => {
    el.focus();
    try {
      el.select();
    } catch {}
    try {
      document.execCommand('insertText', false, text); // looks like real typing to the page
    } catch {}
    if (el.value !== text) {
      // Fallback: set the value the way frameworks like React still notice.
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, text);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const clean = (v) => v.replace(/[\s-]/g, '');

  const inputs = [...document.querySelectorAll('input')].filter(usable);

  // 1. One box per digit (e.g. six boxes with maxlength="1").
  const singles = inputs.filter((i) => i.maxLength === 1 && (TEXT_TYPES.has(i.type) || i.type === 'password'));
  let boxes = singles.length === code.length ? singles : null;
  if (!boxes && singles.length > code.length) {
    const groups = new Map();
    for (const i of singles) {
      const key = i.closest('form, fieldset, [role="group"]') ?? i.parentElement?.parentElement;
      groups.set(key, [...(groups.get(key) ?? []), i]);
    }
    boxes = [...groups.values()].find((g) => g.length === code.length) ?? null;
  }
  if (boxes) {
    if (onlyLook) return 'boxes';
    boxes.forEach((box, k) => type(box, code[k]));
    return boxes.map((b) => b.value).join('') === code ? 'boxes' : null;
  }

  // 2. A single field. Score each one and only fill a clear winner.
  const textInputs = inputs.filter((i) => TEXT_TYPES.has(i.type) || i.type === 'password');
  let best = null;
  let bestScore = 0;
  for (const el of textInputs) {
    if (el.getAttribute('autocomplete') === 'one-time-code') {
      best = el;
      break;
    }
    if (OTHER_FIELD.test(identity(el))) continue;
    const named = CODE_WORDS.test(`${identity(el)} ${el.className} ${labelText(el)}`);
    if (el.type === 'password' && !named) continue;
    let s = 0;
    if (named) s += 50;
    if (el.inputMode === 'numeric' || el.type === 'tel' || el.type === 'number') s += 10;
    if (el.maxLength >= code.length && el.maxLength <= 12) s += 10;
    if (el === document.activeElement) s += 30;
    if (textInputs.length === 1) s += 20;
    if (s > bestScore) {
      best = el;
      bestScore = s;
    }
  }
  if (!best || (bestScore < 40 && best.getAttribute('autocomplete') !== 'one-time-code')) return null;

  if (onlyLook) return 'field';
  type(best, code);
  return clean(best.value).includes(code) ? 'field' : null;
}
