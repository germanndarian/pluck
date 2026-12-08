// The "Code copied" card shown in the bottom-right of the page you're on.
// Injected with chrome.scripting, so it must be fully self-contained: no imports,
// no outside variables. Email text is only ever set with textContent.
// When the site check held the code back (p.warn), the card is amber, says why, and offers
// "Fill in & trust". That button only reacts to a real click, and not in the first moment
// after the card appears, so a page can't click it for you or trick you into clicking it.
export function showToast(p) {
  const HOST_ID = 'pluck-toast';
  document.getElementById(HOST_ID)?.remove();

  const host = document.createElement('div');
  host.id = HOST_ID;
  host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;right:24px;bottom:24px;';
  const root = host.attachShadow({ mode: 'closed' });

  const style = document.createElement('style');
  style.textContent = `
    .card {
      position: relative; display: flex; gap: 14px; align-items: flex-start;
      width: 312px; box-sizing: border-box; padding: 16px 40px 18px 16px;
      border-radius: 16px; overflow: hidden;
      background: rgba(17, 17, 21, 0.88);
      -webkit-backdrop-filter: blur(20px) saturate(170%); backdrop-filter: blur(20px) saturate(170%);
      border: 1px solid rgba(255, 255, 255, 0.08);
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06), 0 24px 48px -12px rgba(0, 0, 0, 0.45), 0 8px 16px -8px rgba(0, 0, 0, 0.35);
      color: #f4f4f5; font: 13px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
      -webkit-font-smoothing: antialiased; text-align: left;
      animation: in 480ms cubic-bezier(0.32, 0.72, 0, 1) both;
    }
    .card.out { animation: out 200ms cubic-bezier(0.4, 0, 1, 1) both; }
    @keyframes in { from { opacity: 0; transform: translateY(18px) scale(0.96); } }
    @keyframes out { to { opacity: 0; transform: translateY(8px) scale(0.98); } }

    .icon { flex: none; width: 34px; height: 34px; border-radius: 11px; display: grid; place-items: center; }
    .icon.ok { color: #34d399; background: rgba(52, 211, 153, 0.13); box-shadow: inset 0 0 0 1px rgba(52, 211, 153, 0.28); }
    .icon.warn { color: #fbbf24; background: rgba(251, 191, 36, 0.13); box-shadow: inset 0 0 0 1px rgba(251, 191, 36, 0.28); }
    .icon svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; }
    .icon.ok path { stroke-dasharray: 24; stroke-dashoffset: 24; animation: draw 420ms 160ms cubic-bezier(0.65, 0, 0.35, 1) forwards; }
    @keyframes draw { to { stroke-dashoffset: 0; } }

    .body { flex: 1; min-width: 0; }
    .title { display: flex; align-items: center; gap: 8px; font-size: 12.5px; font-weight: 600; color: #a1a1aa; }
    kbd {
      font: 600 11px/1 -apple-system, BlinkMacSystemFont, system-ui, sans-serif; color: #d4d4d8;
      padding: 3px 6px; border-radius: 6px; background: rgba(255, 255, 255, 0.07); border: 1px solid rgba(255, 255, 255, 0.1);
    }
    .code {
      all: unset; display: block; margin: 3px 0 4px; cursor: pointer; color: #fafafa;
      font: 600 27px/1.15 ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace; letter-spacing: 0.14em;
      transition: opacity 150ms;
    }
    .code:hover { opacity: 0.8; }
    .note { margin: 3px 0 4px; color: #e4e4e7; }
    .why { margin: 2px 0 8px; color: #d4d4d8; font-size: 12.5px; line-height: 1.45; overflow-wrap: anywhere; }
    .why b { color: #fbbf24; font-weight: 600; }
    .act {
      all: unset; box-sizing: border-box; display: block; max-width: 100%; margin: 0 0 8px; padding: 6px 11px; border-radius: 9px;
      cursor: pointer; font-size: 12.5px; font-weight: 600; color: #1c1405; background: #fbbf24;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: filter 150ms, transform 120ms;
    }
    .act:hover { filter: brightness(1.08); }
    .act:active { transform: scale(0.97); }
    .act:focus-visible { outline: 2px solid #fde68a; outline-offset: 2px; }
    .act[disabled] { opacity: 0.6; cursor: default; }
    .meta { font-size: 12px; color: #71717a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .meta a { color: #fbbf24; font-weight: 600; text-decoration: none; }
    .meta a:hover { text-decoration: underline; }

    .close {
      all: unset; position: absolute; top: 10px; right: 10px; width: 24px; height: 24px; border-radius: 7px;
      display: grid; place-items: center; color: #71717a; cursor: pointer; opacity: 0; transition: opacity 150ms, background 150ms, color 150ms;
    }
    .card:hover .close, .close:focus-visible { opacity: 1; }
    .close:hover { background: rgba(255, 255, 255, 0.08); color: #e4e4e7; }
    .close svg { width: 12px; height: 12px; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }

    .bar {
      position: absolute; left: 0; bottom: 0; height: 2px; width: 100%; transform-origin: left;
      background: linear-gradient(90deg, #34d399, #22d3ee); opacity: 0.9;
      animation: shrink var(--life) linear forwards;
    }
    .bar.warn { background: linear-gradient(90deg, #fbbf24, #f97316); }
    .card:hover .bar { animation-play-state: paused; }
    @keyframes shrink { to { transform: scaleX(0); } }

    @media (prefers-reduced-motion: reduce) {
      .card, .card.out, .icon.ok path { animation-duration: 1ms; animation-delay: 0ms; }
    }
  `;

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const svg = (d, viewBox = '0 0 24 24') => {
    const NS = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', viewBox);
    s.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    s.append(path);
    return s;
  };
  const ago = (ms) => (ms < 60000 ? `${Math.max(1, Math.round(ms / 1000))}s ago` : `${Math.round(ms / 60000)} min ago`);

  const card = el('div', 'card');
  card.setAttribute('role', 'status');
  card.setAttribute('aria-live', 'polite');

  const OK_PATH = 'M5 12.5l4.5 4.5L19 7.5';
  const WARN_PATH = 'M12 7.5v5.5M12 16.8v.2';
  const warned = Boolean(p.code && p.warn);
  const icon = el('div', p.code && !warned ? 'icon ok' : 'icon warn');
  icon.append(svg(p.code && !warned ? OK_PATH : WARN_PATH));

  const body = el('div', 'body');
  const title = el('div', 'title');

  const meta = () => el('div', 'meta', `${p.source === 'sms' ? 'text from' : 'from'} ${p.from} · ${ago(p.ageMs)}`);
  // Writes "text <b>bold</b> text" with textContent only.
  const sentence = (cls, parts) => {
    const n = el('div', cls);
    parts.forEach((part, i) => n.append(i % 2 ? el('b', null, part) : document.createTextNode(part)));
    return n;
  };

  if (warned) {
    const w = p.warn;
    const label = el('span', null, 'Not filled in');
    title.append(label);
    if (p.copied) title.append(el('kbd', null, p.pasteKey));
    const code = el('button', 'code', p.code);
    code.title = 'Copy again';
    code.addEventListener('click', () => navigator.clipboard.writeText(p.code).then(() => (label.textContent = 'Copied again'), () => {}));
    const message = sentence(
      'why',
      w.why === 'other-site'
        ? ['This code came from ', w.from, ', but this page is ', w.page, '. Check the address before you paste.']
        : w.why === 'public-page'
          ? ['Anyone can make a page on ', w.host, ', so Pluck never fills codes in here by itself.']
          : [`Pluck can't tell if this ${p.source === 'sms' ? 'text' : 'email'} is for `, w.page, '.'],
    );
    body.append(title, code, message);

    if (w.canFill) {
      const act = el('button', 'act', w.remember ? `Fill in & trust ${w.page}` : 'Fill in once');
      const shownAt = performance.now();
      act.addEventListener('click', async (e) => {
        if (!e.isTrusted || performance.now() - shownAt < 700) return;
        act.disabled = true;
        const reply = await chrome.runtime.sendMessage({ to: 'background', type: 'trust' }).catch(() => null);
        if (reply?.result) {
          label.textContent = p.copied ? 'Filled in & copied' : 'Code filled in';
          label.parentElement.querySelector('kbd')?.remove();
          icon.className = 'icon ok';
          icon.replaceChildren(svg(OK_PATH));
          bar.className = 'bar';
          message.replaceChildren(w.remember ? 'Trusted. Next time Pluck fills it in right away.' : 'Filled in.');
          act.remove();
        } else {
          message.replaceChildren(`Couldn't fill it in. Paste it with ${p.pasteKey}.`);
          act.remove();
        }
      });
      body.append(act);
    }
    body.append(meta());
  } else if (p.code) {
    const label = el('span', null, p.filled ? (p.copied ? 'Filled in & copied' : 'Code filled in') : p.copied ? 'Code copied' : 'Code found · click to copy');
    title.append(label);
    if (p.copied && !p.filled) title.append(el('kbd', null, p.pasteKey));
    const code = el('button', 'code', p.code);
    code.title = 'Copy again';
    code.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(p.code);
        label.textContent = 'Copied again';
      } catch {
        label.textContent = 'Select and copy the code';
      }
    });
    body.append(title, code, meta());
  } else {
    title.append(el('span', null, 'Code email arrived'));
    const meta = el('div', 'meta');
    const open = el('a', null, 'Open email →');
    open.href = p.link;
    open.target = '_blank';
    open.rel = 'noopener noreferrer';
    meta.append(open);
    body.append(title, el('div', 'note', `Couldn’t find the code in ${p.from}’s email.`), meta);
  }

  const close = el('button', 'close');
  close.setAttribute('aria-label', 'Dismiss');
  close.append(svg('M2 2l8 8M10 2l-8 8', '0 0 12 12'));

  const bar = el('div', p.code && !warned ? 'bar' : 'bar warn');
  card.style.setProperty('--life', warned ? '20s' : p.code ? '6s' : '12s');

  let gone = false;
  const dismiss = () => {
    if (gone) return;
    gone = true;
    card.classList.add('out');
    setTimeout(() => host.remove(), 220);
  };
  close.addEventListener('click', dismiss);
  bar.addEventListener('animationend', dismiss);

  card.append(icon, body, close, bar);
  root.append(style, card);
  document.documentElement.append(host);
}
