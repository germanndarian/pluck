// The small window that asks for Touch ID (or Windows Hello) before Pluck starts. It asks right away;
// once you've passed, the background starts watching on the page you came from and closes this window.
import { check, checkName } from './lock.js';

const $ = (sel) => document.querySelector(sel);
let fails = 0;

// The browser only shows the check for a window that's in front.
const inFront = () =>
  document.hasFocus() ? Promise.resolve() : new Promise((r) => addEventListener('focus', r, { once: true }));

async function ask() {
  $('#lock-again').hidden = true;
  $('#lock-text').textContent = `Confirm with ${await checkName()}, and Pluck starts watching.`;
  await inFront();
  try {
    await check();
  } catch {
    fails += 1;
    $('#lock-text').textContent = "That didn't go through, so Pluck isn't watching.";
    $('#lock-again').hidden = false;
    $('#lock-again').focus();
    $('#lock-help').hidden = fails < 2;
    return;
  }
  $('#lock-text').textContent = 'Got it.';
  chrome.runtime.sendMessage({ to: 'background', type: 'unlocked' }).catch(() => {}); // this window closes now
}

$('#lock-again').addEventListener('click', ask);
ask();
