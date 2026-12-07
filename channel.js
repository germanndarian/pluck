// Works out from the login page whether the code went to your phone or your email.

/**
 * Runs in the page (injected with chrome.scripting, so it must be self-contained).
 * Returns the text around the code field, or the start of the page if there's none.
 */
export function pageText() {
  const field =
    document.querySelector('input[autocomplete="one-time-code"]') ||
    [...document.querySelectorAll('input')].find(
      (i) =>
        i.getClientRects().length > 0 &&
        (i.maxLength === 1 || /code|otp|pin|token|verif|2fa|mfa/i.test(`${i.name} ${i.id} ${i.placeholder} ${i.getAttribute('aria-label')}`)),
    );
  if (field) {
    // Climb from the field until the block around it has some text in it.
    let box = field.parentElement;
    while (box && box !== document.body && box.innerText.trim().length < 80) box = box.parentElement;
    if (box) return box.innerText.slice(0, 3000);
  }
  return (document.body?.innerText ?? '').slice(0, 4000);
}

const SMS_WORDS =
  /\b(sms|text messages?|texted|text(ed)? (you|a code)|sent (you )?a text|by text|via text|mobile( number| phone)?|cell ?phone|phone( number)?|handy|natel|mobilnummer|telefonnummer|téléphone|portable|cellulare|teléfono|whatsapp)\b/gi;
const MASKED_PHONE = /(\+\d{1,3}[\s\d•·*xX().-]{4,}\d{2,4}|[•·*xX]{2,}[\s().-]*[•·*xX\d\s().-]*\d{2,4}\b(?!\s*@)|ending in \d{2,4})/i;
const EMAIL_WORDS = /\b(e-?mail(-?adresse)?|inbox|posteingang|mailbox|courriel)\b/gi;
const EMAIL_ADDRESS = /[\w.*•+-]+@[\w-]+\.[a-z]{2,}/i;

/**
 * @param {string} text  Page text from pageText().
 * @returns {{channel: 'sms' | 'email' | null, reason: string | null}}  null means "can't tell, watch both".
 */
export function pickChannel(text = '') {
  const sms = (text.match(SMS_WORDS)?.length ?? 0) * 2 + (MASKED_PHONE.test(text) ? 4 : 0);
  const email = (text.match(EMAIL_WORDS)?.length ?? 0) * 2 + (EMAIL_ADDRESS.test(text) ? 4 : 0);
  if (sms && sms >= email * 2) return { channel: 'sms', reason: 'The page says the code went to your phone.' };
  if (email && email >= sms * 2) return { channel: 'email', reason: 'The page says the code went to your email.' };
  return { channel: null, reason: null };
}
