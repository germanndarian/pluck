// Reads Gmail's Atom inbox feed (unread mail: subject, preview, sender, time).
// It uses the Gmail login already in Chrome, so there is no OAuth setup.

export class SignedOutError extends Error {}

export const feedUrl = (account, label = '') =>
  `https://mail.google.com/mail/u/${account}/feed/atom${label}`;

async function load(url, signal) {
  const res = await fetch(url, { credentials: 'include', cache: 'no-store', signal });
  if (res.status === 401 || res.status === 403) throw new SignedOutError('Not signed in to Gmail');
  if (!res.ok) throw new Error(`Gmail answered ${res.status}`);
  const body = await res.text();
  if (!/<feed[\s>]/.test(body)) {
    if (/accounts\.google\.com/.test(res.url) || /<html/i.test(body)) throw new SignedOutError('Not signed in to Gmail');
    throw new Error('Gmail sent something that is not a feed');
  }
  const doc = new DOMParser().parseFromString(body, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('Could not read the Gmail feed');
  return doc;
}

const text = (el, tag) => el.getElementsByTagName(tag)[0]?.textContent?.trim() ?? '';
const accountIn = (doc) => text(doc.documentElement, 'title').match(/\S+@\S+/)?.[0] ?? null; // "Gmail - Inbox for you@gmail.com"

// Only which account is signed in, for the welcome page. It doesn't look at the emails in the feed.
export const fetchAccount = async (url, signal) => accountIn(await load(url, signal));

export async function fetchFeed(url, signal) {
  const doc = await load(url, signal);
  const entries = [...doc.getElementsByTagName('entry')].map((e) => {
    const time = text(e, 'issued') || text(e, 'modified') || text(e, 'published') || text(e, 'updated');
    return {
      id: text(e, 'id'),
      subject: text(e, 'title'),
      preview: text(e, 'summary'),
      from: text(e, 'name') || text(e, 'email') || 'Unknown sender',
      fromEmail: text(e, 'email'), // the sender's address, used by the site check
      issued: Date.parse(time) || 0,
      link: e.getElementsByTagName('link')[0]?.getAttribute('href') ?? '',
    };
  });
  return { account: accountIn(doc), entries };
}
