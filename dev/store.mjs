// Builds the zip to upload to the Chrome Web Store: dist/pluck-<version>.zip
// Run: node dev/store.mjs (or npm run store in dev/)
//
// It holds only the extension's own files, the same ones the installer copies, with three changes to
// manifest.json:
//   - no "key". The store gives Pluck its own ID, and refuses a key on the first upload.
//   - the store icon (icons/store-128.png), drawn with the padding the store asks for.
//   - the listing name. Several other store extensions are called Pluck, so the store name says
//     what it does. The toolbar and the welcome page still just say Pluck.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const stage = path.join(dist, 'pluck');
const problems = [];
const STORE_NAME = 'Pluck - Verification Code Autofill';

fs.rmSync(stage, { recursive: true, force: true });
fs.mkdirSync(stage, { recursive: true });
for (const f of fs.readdirSync(root)) {
  if (f === 'manifest.json' || f === 'icons' || /\.(js|html|css)$/.test(f)) {
    fs.cpSync(path.join(root, f), path.join(stage, f), { recursive: true, filter: (p) => !p.endsWith('.DS_Store') });
  }
}

const manifest = JSON.parse(fs.readFileSync(path.join(stage, 'manifest.json'), 'utf8'));
delete manifest.key;
manifest.name = STORE_NAME;
manifest.short_name = 'Pluck';
manifest.icons['128'] = 'icons/store-128.png';
fs.writeFileSync(path.join(stage, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

// Every file the manifest and the code point to must be in the zip.
const has = (p) => fs.existsSync(path.join(stage, p));
const wanted = [
  manifest.background.service_worker,
  manifest.action.default_popup,
  ...Object.values(manifest.icons),
  ...Object.values(manifest.action.default_icon),
];
for (const f of fs.readdirSync(stage).filter((f) => f.endsWith('.js') || f.endsWith('.html'))) {
  const text = fs.readFileSync(path.join(stage, f), 'utf8');
  for (const m of text.matchAll(/(?:from\s+|import\s*\(\s*|src=|href=|url:\s*)['"]\.?\/?([\w-]+\.(?:js|html|css|png))(?:#\w+)?['"]/g)) wanted.push(m[1]);
}
for (const f of new Set(wanted)) if (!has(f)) problems.push(`missing: ${f}`);

// The store refuses code from elsewhere, so check there's none.
for (const f of fs.readdirSync(stage).filter((f) => f.endsWith('.js') || f.endsWith('.html'))) {
  const text = fs.readFileSync(path.join(stage, f), 'utf8');
  if (/\beval\(|new Function\(|<script[^>]+src=["']https?:/i.test(text)) problems.push(`code from elsewhere in ${f}`);
}
if (manifest.name.length > 75) problems.push(`name is ${manifest.name.length} characters; the store allows 75`);
if (manifest.description.length > 132) problems.push(`description is ${manifest.description.length} characters; the store allows 132`);

if (problems.length) {
  console.error(`Not built:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}

const zip = path.join(dist, `pluck-${manifest.version}.zip`);
fs.rmSync(zip, { force: true });
execFileSync('zip', ['-qrX', zip, '.'], { cwd: stage });
const files = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).trim().split('\n').filter((f) => !f.endsWith('/'));
console.log(`Built ${path.relative(root, zip)}: ${manifest.name} ${manifest.version}, ${files.length} files, ${Math.round(fs.statSync(zip).size / 1024)} KB`);
console.log('Upload it at https://chrome.google.com/webstore/devconsole');
