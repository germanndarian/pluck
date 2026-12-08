// The site check. Pluck only types a code into a page that belongs to whoever sent the code.
// A fake look-alike login page (say zi11ow-login.com) can make Zillow send you a real code,
// but Pluck won't type that code into it. Anywhere else, the code is only copied and Pluck asks.
// Pure functions with no browser APIs, so the same file runs in the extension and in Node tests.

// Endings under which anyone can get a name of their own: country endings like co.uk, and
// hosting services like github.io. A "site" is the name right in front of one of these
// (bbc.co.uk, someone.github.io); otherwise it's the last two parts (zillow.com).
const SHARED_ENDINGS = new Set(`
  co.uk org.uk ac.uk gov.uk me.uk ltd.uk plc.uk net.uk sch.uk nhs.uk
  com.au net.au org.au edu.au gov.au co.nz org.nz net.nz govt.nz co.za org.za gov.za
  co.jp ne.jp or.jp ac.jp go.jp co.kr or.kr co.in net.in org.in gov.in ac.in firm.in
  co.id co.il org.il co.th ac.th com.sg com.my com.ph com.vn com.pk com.bd com.np com.lk
  com.cn net.cn org.cn gov.cn com.hk com.tw com.tr gov.tr com.ua com.pl com.eg com.sa com.qa
  com.kw com.ng com.gh co.ke co.tz co.ug co.at or.at ac.at gv.at
  com.br net.br org.br gov.br com.mx org.mx gob.mx com.ar gob.ar com.co com.pe com.uy com.ve com.ec
  github.io gitlab.io vercel.app netlify.app pages.dev workers.dev r2.dev web.app firebaseapp.com
  appspot.com googleusercontent.com herokuapp.com azurewebsites.net azurestaticapps.net cloudfront.net
  amazonaws.com blogspot.com wordpress.com wixsite.com myshopify.com onrender.com fly.dev glitch.me
  repl.co replit.app replit.dev ngrok.io ngrok.app ngrok-free.app surge.sh webflow.io framer.app
  framer.website carrd.co notion.site squarespace.com weebly.com godaddysites.com deno.dev railway.app
  streamlit.app hf.space codesandbox.io csb.app stackblitz.io neocities.org sharepoint.com
  000webhostapp.com duckdns.org ddns.net translate.goog
`.split(/\s+/).filter(Boolean));

// Pages where anyone can publish a form under a big company's name, such as a Google Form on
// docs.google.com. Codes are never typed in here without asking, and that OK isn't remembered.
const ANYONE_CAN_PUBLISH = new Set([
  'docs.google.com', 'sites.google.com', 'script.google.com', 'drive.google.com', 'forms.gle',
  'forms.office.com', 'forms.microsoft.com', 'forms.cloud.microsoft', 'sway.office.com', 'sway.cloud.microsoft',
]);

// Sites that belong to the same company, so a code from one may be typed into another
// (Microsoft sends from microsoft.com, but you sign in on live.com).
const SAME_OWNER = [
  'google.com youtube.com android.com',
  'microsoft.com live.com microsoftonline.com outlook.com office.com microsoft365.com cloud.microsoft xbox.com skype.com bing.com hotmail.com msn.com azure.com',
  'apple.com icloud.com',
  'facebook.com facebookmail.com instagram.com meta.com messenger.com whatsapp.com threads.net threads.com',
  'x.com twitter.com',
  'steampowered.com steamcommunity.com',
  'amazon.com amazon.de amazon.co.uk amazon.fr amazon.it amazon.es amazon.nl amazon.se amazon.pl amazon.com.be amazon.ca amazon.com.au amazon.co.jp amazon.in amazon.com.br amazon.com.mx amazon.ae amazon.sa amazon.sg amazon.com.tr amazon.eg primevideo.com audible.com',
  'ebay.com ebay.de ebay.co.uk ebay.ch ebay.at ebay.fr ebay.it ebay.es ebay.nl ebay.ca ebay.com.au',
  'airbnb.com airbnb.ch airbnb.de airbnb.at airbnb.co.uk airbnb.fr airbnb.it airbnb.es airbnb.nl airbnb.ca airbnb.com.au',
  'openai.com chatgpt.com',
  'anthropic.com claude.ai claude.com',
  'notion.so notion.com',
  'discord.com discordapp.com',
  'epicgames.com unrealengine.com fortnite.com',
  'playstation.com sony.com sonyentertainmentnetwork.com',
  'battle.net blizzard.com',
  'ea.com origin.com',
  'riotgames.com leagueoflegends.com',
  'proton.me protonmail.com',
  'uber.com ubereats.com',
  'dropbox.com dropboxmail.com',
].map((group) => new Set(group.split(' ')));

/** The site a web address or mail domain belongs to: "login.zillow.com" → "zillow.com". */
export function siteOf(host) {
  const h = String(host ?? '').trim().toLowerCase().replace(/\.$/, '');
  if (!h) return null;
  if (/^[\d.]+$/.test(h) || h.includes(':')) return h; // an IP address
  const parts = h.split('.');
  let site = parts.slice(-2).join('.');
  for (let n = 2; n < parts.length; n++) {
    if (SHARED_ENDINGS.has(parts.slice(-n).join('.'))) site = parts.slice(-n - 1).join('.');
  }
  return site;
}

const sameOwner = (a, b) => SAME_OWNER.some((group) => group.has(a) && group.has(b));

// "@acme.com #123456" on its own line names the site a code is for. It's the format Apple and
// Google suggest for codes sent by text and email, so phones only offer the code on that site.
const BOUND_RE = /(?:^|\s)@([a-z0-9-]+(?:\.[a-z0-9-]+)+)\s+#([a-z0-9-]+)/gi;

/** The site a message says its code is for, or null. */
export function boundSite(text, code) {
  for (const m of String(text ?? '').matchAll(BOUND_RE)) {
    if (m[2].toLowerCase() === String(code).toLowerCase()) return siteOf(m[1]);
  }
  return null;
}

/**
 * May the code be typed into the page at `pageUrl`?
 * @param {string} pageUrl  the page you're on
 * @param {{source?: string, fromEmail?: string, bound?: string}} hit  the message the code came from
 * @param {string[]} trusted  "page site|sender" pairs you said yes to before
 * @returns {{fill: boolean, why: string, page: string|null, from: string|null, key: string|null}}
 *   why: 'same-site' | 'same-owner' | 'trusted' | 'other-site' | 'unknown' | 'public-page' | 'no-page'
 *   from: the site that sent the code, or null when Pluck can't tell (most texts)
 *   key: what to remember when you say yes (null on public pages, which are never remembered)
 */
export function checkSite(pageUrl, hit, trusted = []) {
  let url = null;
  try {
    url = new URL(pageUrl);
  } catch {}
  if (!url || !/^https?:$/.test(url.protocol)) return { fill: false, why: 'no-page', page: null, from: null, key: null };

  const page = siteOf(url.hostname);
  const from = hit.bound ?? (hit.fromEmail?.includes('@') ? siteOf(hit.fromEmail.split('@').pop()) : null);
  const key = `${page}|${from ?? (hit.source === 'sms' ? 'texts' : 'email')}`;
  const verdict = (fill, why) => ({ fill, why, page, from, key: why === 'public-page' ? null : key });

  if (ANYONE_CAN_PUBLISH.has(url.hostname)) return verdict(false, 'public-page');
  if (from && from === page) return verdict(true, 'same-site');
  if (from && sameOwner(from, page)) return verdict(true, 'same-owner');
  if (trusted.includes(key)) return verdict(true, 'trusted');
  return verdict(false, from ? 'other-site' : 'unknown');
}
