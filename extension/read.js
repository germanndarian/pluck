// Runs inside a Gmail tab that has an email open, and returns that email's text
// (or null while Gmail is still loading). Injected with chrome.scripting, so it must be
// fully self-contained.
export function readOpenEmail(loose) {
  // Gmail puts each opened message's body in a ".a3s" element; the last one is the newest.
  const bodies = [...document.querySelectorAll('.a3s')].map((n) => n.innerText.trim()).filter(Boolean);
  if (bodies.length) return bodies[bodies.length - 1];

  // If Gmail ever renames that class, fall back to the whole message block after a few seconds.
  if (loose) {
    const messages = document.querySelectorAll('[data-message-id]');
    const last = messages[messages.length - 1];
    if (last?.innerText.trim()) return last.innerText.trim();
  }
  return null;
}
