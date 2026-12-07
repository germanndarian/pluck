// Uses Playwright's own Chromium if it's installed, else any Chromium build already in its cache.
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function browserPath() {
  const own = chromium.executablePath();
  if (fs.existsSync(own)) return own;
  const cache = path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright');
  const builds = fs.existsSync(cache) ? fs.readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse() : [];
  for (const b of builds) {
    const candidate = own.replace(/chromium-\d+/, b);
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error('No Chromium found. Run: npx playwright install chromium');
}
