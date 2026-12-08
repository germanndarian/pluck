// Renders the toolbar icon at each size. Run: node dev/make-icons.mjs
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { browserPath } from './browser.mjs';

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'icons');

// A swift (a very fast bird) diving down to the right, mint on a dark tile.
// The bird is drawn pointing right, then tilted 20° into a dive. Small sizes get a slightly bigger bird.
const SWIFT = `M 108 64 C 102 54, 86 50, 74 54 C 66 34, 48 18, 16 12 C 36 30, 44 46, 50 58
  C 42 58, 32 56, 20 50 L 30 64 L 20 78 C 32 72, 42 70, 50 70
  C 44 82, 36 98, 16 116 C 48 110, 66 94, 74 74 C 86 78, 102 74, 108 64 Z`;

// padded: the Chrome Web Store's icon, with the tile at 96×96 and 16 px of space around it.
const svg = (size, padded = false) => {
  const small = size <= 32;
  const view = padded ? '-18.67 -18.67 165.33 165.33' : '0 0 128 128';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}" width="${size}" height="${size}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#202027"/><stop offset="1" stop-color="#0b0b0e"/></linearGradient>
    <linearGradient id="ink" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6ee7b7"/><stop offset="1" stop-color="#22d3ee"/></linearGradient>
  </defs>
  <rect x="2" y="2" width="124" height="124" rx="${small ? 30 : 28}" fill="url(#bg)"/>
  <path d="${SWIFT}" fill="url(#ink)" transform="translate(66 66) rotate(20) scale(${small ? 0.88 : 0.82}) translate(-62 -64)"/>
</svg>`;
};

const browser = await chromium.launch({ executablePath: browserPath() });
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const [name, size, padded] of [['16', 16], ['32', 32], ['48', 48], ['128', 128], ['store-128', 128, true]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg(size, padded)}</body></html>`);
  await page.locator('svg').screenshot({ path: path.join(out, `${name}.png`), omitBackground: true });
}
await browser.close();
console.log('icons written to', out);
