// Draws the animated picture at the top of the README (docs/hero.svg).
// A code email lands, the swift dives into the login page with it, the "Filled in & copied" card appears.
// Plain SVG with SMIL animation, so it plays right inside GitHub's README. Run: node dev/make-hero.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'hero.svg');

const DUR = '7s';
const CODE = '482913';
const SANS = `-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif`;
const MONO = `ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace`;
const SWIFT = `M 108 64 C 102 54, 86 50, 74 54 C 66 34, 48 18, 16 12 C 36 30, 44 46, 50 58
  C 42 58, 32 56, 20 50 L 30 64 L 20 78 C 32 72, 42 70, 50 70
  C 44 82, 36 98, 16 116 C 48 110, 66 94, 74 74 C 86 78, 102 74, 108 64 Z`;

// One SMIL animation on the shared 7-second loop.
const anim = (attr, values, times, extra = '') =>
  `<animate attributeName="${attr}" values="${values.join(';')}" keyTimes="${times.join(';')}" dur="${DUR}" repeatCount="indefinite" ${extra}/>`;
const move = (values, times) =>
  `<animateTransform attributeName="transform" type="translate" values="${values.join(';')}" keyTimes="${times.join(';')}" dur="${DUR}" repeatCount="indefinite" calcMode="spline" keySplines="${times.slice(1).map(() => '.2 .8 .2 1').join(';')}"/>`;

const IN = 0.88; // everything fades out from here, then the loop starts over
const OUT = 0.94;

// The code boxes on the login page.
const boxes = [...CODE].map((digit, i) => {
  const x = 132 + i * 76;
  const t = +(0.43 + i * 0.022).toFixed(3);
  const t2 = +(t + 0.015).toFixed(3);
  const times = [0, t, t2, IN, OUT, 1];
  return `
    <rect x="${x}" y="300" width="62" height="76" rx="13" fill="#ffffff" stroke-width="2">
      ${anim('stroke', ['#cbd5e1', '#cbd5e1', '#34d399', '#34d399', '#cbd5e1', '#cbd5e1'], times)}
    </rect>
    <text x="${x + 31}" y="351" text-anchor="middle" font-family="${MONO}" font-size="34" font-weight="700" fill="#0f172a" opacity="0">${digit}
      ${anim('opacity', [0, 0, 1, 1, 0, 0], times)}
    </text>`;
}).join('');

// The dive: from the email notification, down and up into the code boxes.
const ARC = 'M 905 214 C 880 470, 600 520, 420 336';

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 600" width="1200" height="600" role="img" aria-label="A verification code arrives by email and Pluck fills it into the login page">
  <defs>
    <radialGradient id="glow" cx="50%" cy="0%" r="75%">
      <stop offset="0" stop-color="#34d399" stop-opacity=".22"/>
      <stop offset="1" stop-color="#34d399" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glow2" cx="95%" cy="15%" r="45%">
      <stop offset="0" stop-color="#22d3ee" stop-opacity=".12"/>
      <stop offset="1" stop-color="#22d3ee" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="ink" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6ee7b7"/><stop offset="1" stop-color="#22d3ee"/></linearGradient>
    <clipPath id="page"><rect x="70" y="148" width="640" height="372" rx="0"/></clipPath>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="18" stdDeviation="22" flood-color="#000" flood-opacity=".5"/></filter>
  </defs>

  <rect width="1200" height="600" rx="28" fill="#0b0b0e"/>
  <rect width="1200" height="600" rx="28" fill="url(#glow)"/>
  <rect width="1200" height="600" rx="28" fill="url(#glow2)"/>

  <!-- Browser window with a login page -->
  <g filter="url(#shadow)">
    <rect x="70" y="100" width="640" height="420" rx="18" fill="#f8fafc"/>
    <path d="M70 118 a18 18 0 0 1 18 -18 h604 a18 18 0 0 1 18 18 v30 h-640 z" fill="#1c1c22"/>
  </g>
  <circle cx="98" cy="124" r="6" fill="#ff5f57" opacity=".85"/>
  <circle cx="118" cy="124" r="6" fill="#febc2e" opacity=".85"/>
  <circle cx="138" cy="124" r="6" fill="#28c840" opacity=".85"/>
  <rect x="172" y="112" width="400" height="24" rx="12" fill="#0f0f13"/>
  <text x="192" y="128.5" font-family="${SANS}" font-size="13" fill="#a1a1aa">acme.com/login</text>
  <g clip-path="url(#page)">
    <text x="132" y="232" font-family="${SANS}" font-size="28" font-weight="700" fill="#0f172a" letter-spacing="-0.5">Check your email</text>
    <text x="132" y="266" font-family="${SANS}" font-size="16" fill="#64748b">We sent a 6-digit code to d••••@gmail.com</text>
    ${boxes}
    <rect x="132" y="304" width="2.5" height="0" fill="#0f172a"/>
    <rect x="162" y="320" width="2" height="36" rx="1" fill="#0f172a">
      ${anim('opacity', [0, 1, 0, 1, 0, 1, 0, 0], [0, 0.06, 0.12, 0.18, 0.24, 0.3, 0.42, 1], 'calcMode="discrete"')}
    </rect>
    <rect x="132" y="410" width="442" height="52" rx="12" fill="#0f172a"/>
    <text x="353" y="442" text-anchor="middle" font-family="${SANS}" font-size="16" font-weight="600" fill="#ffffff">Verify</text>
  </g>

  <!-- The dive trail -->
  <path d="${ARC}" pathLength="1" fill="none" stroke="url(#ink)" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 1" stroke-dashoffset="1" opacity="0">
    ${anim('stroke-dashoffset', [1, 1, 0, 0, 0], [0, 0.2, 0.42, 0.6, 1], 'calcMode="spline" keySplines="0 0 1 1;.45 0 .25 1;0 0 1 1;0 0 1 1"')}
    ${anim('opacity', [0, 0, 0.55, 0.55, 0, 0], [0, 0.2, 0.24, 0.42, 0.56, 1])}
  </path>

  <!-- Email notification -->
  <g opacity="0">
    ${anim('opacity', [0, 0, 1, 1, 0, 0], [0, 0.08, 0.14, IN, OUT, 1])}
    ${move(['70 0', '70 0', '0 0', '0 0', '0 0', '70 0'], [0, 0.08, 0.16, IN, OUT, 1])}
    <rect x="760" y="112" width="370" height="96" rx="18" fill="#17171c" stroke="#ffffff" stroke-opacity=".08"/>
    <rect x="780" y="132" width="56" height="56" rx="14" fill="#34d399" fill-opacity=".14" stroke="#34d399" stroke-opacity=".3"/>
    <path d="M794 150 h28 a3 3 0 0 1 3 3 v14 a3 3 0 0 1 -3 3 h-28 a3 3 0 0 1 -3 -3 v-14 a3 3 0 0 1 3 -3 z M793 152 l15 11 l15 -11" fill="none" stroke="url(#ink)" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>
    <text x="852" y="153" font-family="${SANS}" font-size="17" font-weight="700" fill="#f4f4f5">Acme</text>
    <text x="1108" y="153" text-anchor="end" font-family="${SANS}" font-size="13" fill="#71717a">now</text>
    <text x="852" y="180" font-family="${SANS}" font-size="15" fill="#a1a1aa">Your verification code is <tspan fill="#f4f4f5" font-weight="600">${CODE}</tspan></text>
  </g>

  <!-- The swift -->
  <g opacity="0">
    ${anim('opacity', [0, 0, 1, 1, 0, 0], [0, 0.2, 0.22, 0.4, 0.43, 1])}
    <animateMotion path="${ARC}" rotate="auto" keyPoints="0;0;1;1" keyTimes="0;0.2;0.42;1" calcMode="spline" keySplines="0 0 1 1;.45 0 .25 1;0 0 1 1" dur="${DUR}" repeatCount="indefinite"/>
    <path d="${SWIFT}" fill="url(#ink)" transform="scale(0.42) translate(-62 -64)"/>
  </g>

  <!-- The "Filled in & copied" card -->
  <g opacity="0">
    ${anim('opacity', [0, 0, 1, 1, 0, 0], [0, 0.56, 0.61, IN, OUT, 1])}
    ${move(['0 26', '0 26', '0 0', '0 0', '0 0', '0 26'], [0, 0.56, 0.63, IN, OUT, 1])}
    <rect x="760" y="404" width="370" height="104" rx="18" fill="#141418" stroke="#ffffff" stroke-opacity=".09"/>
    <rect x="780" y="426" width="44" height="44" rx="13" fill="#34d399" fill-opacity=".13" stroke="#34d399" stroke-opacity=".3"/>
    <path d="M791 448.5 l7 7 l15 -15" fill="none" stroke="#34d399" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
    <text x="842" y="440" font-family="${SANS}" font-size="14" font-weight="600" fill="#a1a1aa">Filled in &amp; copied</text>
    <text x="842" y="477" font-family="${MONO}" font-size="30" font-weight="700" fill="#fafafa" letter-spacing="5">${CODE}</text>
    <text x="842" y="497" font-family="${SANS}" font-size="12.5" fill="#71717a">from Acme · 1s after it arrived</text>
    <rect x="762" y="504" width="366" height="3" rx="1.5" fill="url(#ink)">
      ${anim('width', [366, 366, 366, 0, 0, 366], [0, 0.56, 0.61, IN, OUT, 1])}
    </rect>
  </g>
</svg>
`;

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, svg);
console.log('wrote', out);
