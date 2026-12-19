// scripts/build.mjs — rebuild the profile README's images and lists from live
// data, so nothing here is typed by hand twice:
//   • EchoOS content.json  → hero, terminal + skills windows, project cards
//   • public contribution calendar → the 3D activity skyline
// Writes assets/generated/*.svg (a light and a dark copy of each) and the
// marked sections of README.md. No dependencies: `node scripts/build.mjs`.
// Run daily by .github/workflows/refresh.yml.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const USER = 'e-choness';
const SITE = 'https://e-choness.github.io/portfolio-site/';
const root = new URL('../', import.meta.url);
const out = new URL('assets/generated/', root);

// Two short lines the site doesn't carry in a form that fits a terminal row.
const PATH = 'enterprise systems → online games → applied AI';
const WORK = 'RAG pipelines · MCP tooling · LLM gateways';

// Hero copy for recruiters and hiring managers: a problem the team has and
// how I fix it, typed in one at a time (the part after ' → ' is drawn as the
// answer), the stack as chips, and an availability pill (set to '' to hide it).
const PITCH = 'YOUR PROBLEM → MY FIX';
const BUILD = [
  "can't trust the answers? → RAG with citations",
  "agents can't reach your data? → MCP tool servers",
  'LLM bills creeping up? → a gateway with budgets',
  'stuck at the demo? → monitored production AI',
];
const STACK = ['Python', 'C#', 'C++', 'PyTorch', 'LangGraph', 'FastAPI', 'Azure AI Foundry', 'AWS', 'Docker / K8s', 'PostgreSQL'];
const OPEN = 'open to senior AI roles';

// ── EchoOS design tokens (portfolio-site/_sass/abstracts/_tokens.scss, and the
// plasma field's colours from assets/js/echoos/plasma.js) ─────────────────────
// rimMid / rimLo are the tokens' color-mix() results worked out as rgba.
const THEMES = {
  dark: {
    bg: '#0b0a16', surface: '#1c1a31', surface2: '#272443', ink: '#ecebf5', inkSoft: '#d2cfe2',
    muted: '#a09bbb', line: 'rgba(214,204,255,.13)', accent: '#a597f2',
    sheen: 'rgba(255,255,255,.07)', glass: 'rgba(28,26,49,.6)', shadow: 'rgba(0,0,0,.6)',
    haze: ['#3a3170', '#5a4bb0', '#1f4a66'], hazeA: 0.62, glow: 0.6, lift: 0.13,
    irisCool: 'rgb(120,205,235)', irisWarm: 'rgb(236,140,200)',
    rimHi: 'rgba(255,255,255,.34)', rimMid: 'rgba(182,169,246,.30)', rimLo: 'rgba(173,159,244,.50)',
    starL: 76, starA: 0.55, haloL: 78, haloA: 0.38, lineA: 0.12,
  },
  light: {
    bg: '#e6e1ef', surface: '#f6f3fb', surface2: '#ebe7f5', ink: '#1d1a2c', inkSoft: '#35314a',
    muted: '#645f7b', line: 'rgba(58,44,120,.14)', accent: '#6a5ad6',
    sheen: 'rgba(255,255,255,.42)', glass: 'rgba(246,243,251,.55)', shadow: 'rgba(40,30,90,.28)',
    haze: ['#bdb2ea', '#a99be6', '#c3dcf4'], hazeA: 0.6, glow: 0.5, lift: 0.07,
    irisCool: 'rgb(84,170,214)', irisWarm: 'rgb(214,106,176)',
    rimHi: 'rgba(255,255,255,.95)', rimMid: 'rgba(86,70,174,.28)', rimLo: 'rgba(95,79,192,.45)',
    starL: 36, starA: 0.4, haloL: 58, haloA: 0.28, lineA: 0.09,
  },
};
const SANS = `'Gothic A1','Segoe UI',-apple-system,BlinkMacSystemFont,Helvetica,Arial,sans-serif`;
const MONO = `'IBM Plex Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace`;
const CW = 0.6; // monospace advance, em; typed lines pin it with textLength

// The site's fonts (OFL; Latin subsets copied from portfolio-site/assets/fonts).
// GitHub shows these SVGs as <img>, which never fetches web fonts, so each
// image embeds the faces it uses: faces('sans', 'bold', 'mono', 'monoBold').
const face = async (family, weight, name) => `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${
  (await readFile(new URL(`assets/fonts/${name}-latin.woff2`, root))).toString('base64')}) format('woff2')}`;
const FACES = {
  sans: await face('Gothic A1', 500, 'gothic-a1-500'),
  bold: await face('Gothic A1', 800, 'gothic-a1-800'),
  mono: await face('IBM Plex Mono', 400, 'ibm-plex-mono-400'),
  monoBold: await face('IBM Plex Mono', 600, 'ibm-plex-mono-600'),
};
const faces = (...names) => `<style>${names.map((n) => FACES[n]).join('')}</style>`;

// ── small helpers ─────────────────────────────────────────────────────────────
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const len = (s) => [...s].length;
const r1 = (n) => Math.round(n * 10) / 10;
const clip = (s, n) => (len(s) > n ? [...s].slice(0, n - 1).join('').trimEnd() + '…' : s);
function rng(seed) { // mulberry32: same data in → same SVG out, so diffs mean something
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hex(c) { const n = parseInt(c.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
function mix(a, b, t) {
  const A = hex(a), B = hex(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
const svg = (w, h, title, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title>${body}</svg>\n`;

// Monospace text whose advance is pinned, so typed reveals and carets line up
// whatever monospace font the viewer ends up with.
const mono = (x, y, s, size, fill, extra = '') =>
  `<text x="${x}" y="${y}" font-family="${MONO}" font-size="${size}" fill="${fill}" textLength="${r1(len(s) * CW * size)}" lengthAdjust="spacing" ${extra}>${esc(s)}</text>`;

// SMIL with discrete steps: [[seconds, value], …] over a loop of D seconds.
function steps(attr, pairs, D, { type, repeat = 'indefinite' } = {}) {
  const pts = new Map();
  for (const [t, v] of pairs) pts.set(Math.min(D, Math.max(0, t)), v);
  if (!pts.has(0)) pts.set(0, pairs[0][1]);
  const list = [...pts].sort((a, b) => a[0] - b[0]);
  const kt = list.map(([t]) => +(t / D).toFixed(5)).join(';');
  const vals = list.map(([, v]) => v).join(';');
  const tag = type ? `animateTransform attributeName="transform" type="${type}"` : `animate attributeName="${attr}"`;
  return `<${tag} calcMode="discrete" dur="${D}s" repeatCount="${repeat}" keyTimes="${kt}" values="${vals}"/>`;
}

// ── shared chrome: the plasma desktop ────────────────────────────────────────
function defs(T, id) {
  const stop = (o, c, a = 1) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`;
  return `<defs>
<filter id="${id}sh" x="-10%" y="-10%" width="120%" height="140%"><feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="${T.shadow}" flood-opacity="1"/></filter>
<filter id="${id}blur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="13"/></filter>
<linearGradient id="${id}sheen" x1="0" y1="0" x2="0" y2="1">${stop(0, T.sheen)}${stop(0.65, T.sheen, 0)}</linearGradient>
<linearGradient id="${id}body" x1="0" y1="0" x2="0" y2="1">${stop(0, mix(T.surface, T.accent, T.lift))}${stop(0.4, T.surface)}</linearGradient>
<linearGradient id="${id}rim" x1="0" y1="0" x2="0" y2="1">${stop(0, T.rimHi)}${stop(0.3, T.rimMid)}${stop(1, T.rimLo)}</linearGradient>
<linearGradient id="${id}iris" x1="0" y1="0" x2="1" y2="1">${stop(0, T.accent)}${stop(0.22, T.irisCool)}${stop(0.5, T.accent)}${stop(0.78, T.irisWarm)}${stop(1, T.accent)}</linearGradient>
${T.haze.map((c, i) => `<radialGradient id="${id}haze${i}">${stop(0, c, T.hazeA)}${stop(0.45, c, T.hazeA * 0.42)}${stop(1, c, 0)}</radialGradient>`).join('')}
<radialGradient id="${id}star">${stop(0, `hsl(255,70%,${T.haloL}%)`, T.haloA)}${stop(0.35, `hsl(255,70%,${T.haloL}%)`, T.haloA * 0.35)}${stop(1, `hsl(255,70%,${T.haloL}%)`, 0)}</radialGradient>
</defs>`;
}

// The EchoOS wallpaper: the plasma field melted into drifting haze, and over it
// the starfield: dots on soft halos, faint lines between near neighbours, a few
// twinkling. `clear` lists [x, y, w, h] boxes to keep the stars out of, as the
// site does under its glass.
function wallpaper(T, id, W, H, seed, { count = 90, top = 0, rx = 16, still = false, clear = [] } = {}) {
  const rand = rng(seed);
  let s = `<rect width="${W}" height="${H}" rx="${rx}" fill="${T.bg}"/><g>`;
  for (let i = 0; i < 5; i++) {
    const x = r1(((i + 0.2 + rand() * 0.6) / 5) * W), y = r1((i % 2 ? 0.02 + rand() * 0.2 : 0.8 + rand() * 0.2) * H);
    const a = r1(W * (0.2 + rand() * 0.1)), e = r1(H * (0.55 + rand() * 0.25));
    const dx = r1(30 + rand() * 40), dy = r1(16 + rand() * 20);
    s += `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${e}" fill="url(#${id}haze${i % 3})">${still ? '' : `<animateTransform attributeName="transform" type="translate" dur="${26 + i * 7}s" repeatCount="indefinite" values="0 0;${dx} ${-dy};${-dx} ${dy};0 0" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1;.45 0 .55 1"/>`}</ellipse>`;
  }
  s += `</g>`;
  const pts = Array.from({ length: count }, () => ({
    x: rand() * W, y: top + rand() * (H - top), r: 0.8 + rand() * 1.5, h: 240 + rand() * 40,
  })).filter((p) => !clear.some(([x, y, w, h]) => p.x > x - 8 && p.x < x + w + 8 && p.y > y - 8 && p.y < y + h + 8));
  let lines = '';
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
    const dx = pts[i].x - pts[j].x, dy = pts[i].y - pts[j].y, d2 = dx * dx + dy * dy;
    if (d2 < 8100) {
      const a = ((1 - d2 / 8100) * T.lineA).toFixed(3);
      lines += `<line x1="${r1(pts[i].x)}" y1="${r1(pts[i].y)}" x2="${r1(pts[j].x)}" y2="${r1(pts[j].y)}" stroke="hsla(${Math.round((pts[i].h + pts[j].h) / 2)},42%,${T.starL - 6}%,${a})"/>`;
    }
  }
  let dots = '';
  for (const p of pts) {
    const tw = rand() < 0.35 && !still
      ? `<animate attributeName="opacity" values="1;.25;1" dur="${r1(3 + rand() * 4)}s" begin="-${r1(rand() * 6)}s" repeatCount="indefinite"/>` : '';
    const at = `cx="${r1(p.x)}" cy="${r1(p.y)}"`;
    dots += `<g>${tw}<circle ${at} r="${r1(p.r * 6)}" fill="url(#${id}star)"/><circle ${at} r="${r1(p.r)}" fill="hsla(${Math.round(p.h)},46%,${T.starL}%,${T.starA})"/></g>`;
  }
  s += still ? `<g>${lines}${dots}</g>` : `<g><animateTransform attributeName="transform" type="translate" dur="60s" repeatCount="indefinite" values="0 0;14 -8;0 0" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1"/>${lines}${dots}</g>`;
  return `<clipPath id="${id}wp"><rect width="${W}" height="${H}" rx="${rx}"/></clipPath><g clip-path="url(#${id}wp)">${s}</g>`;
}

// Path round a right-angled outline (clockwise points), every corner rounded,
// the inward ones too: how overlapping plasma windows fuse into one shape.
function outline(points, r = 14) {
  const n = points.length;
  return points.map((p, i) => {
    const a = points[(i + n - 1) % n], c = points[(i + 1) % n];
    const la = Math.hypot(p[0] - a[0], p[1] - a[1]), lc = Math.hypot(c[0] - p[0], c[1] - p[1]);
    const u = [(p[0] - a[0]) / la, (p[1] - a[1]) / la], v = [(c[0] - p[0]) / lc, (c[1] - p[1]) / lc];
    const q = Math.min(r, la / 2, lc / 2), turn = u[0] * v[1] - u[1] * v[0] > 0 ? 1 : 0;
    return `${i ? 'L' : 'M'}${r1(p[0] - u[0] * q)} ${r1(p[1] - u[1] * q)}A${q} ${q} 0 0 ${turn} ${r1(p[0] + v[0] * q)} ${r1(p[1] + v[1] * q)}`;
  }).join('') + 'Z';
}
const box = (x, y, w, h, r) => outline([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], r);

// A plasma surface: iridescent glow, tinted body, lit rim, and a glint that
// travels round the edge. `flat` leaves out what needs room outside the edge
// (glow, shadow) and the glint.
function plasma(T, id, d, { flat = false } = {}) {
  return `${flat ? '' : `<path d="${d}" fill="none" stroke="url(#${id}iris)" stroke-width="18" opacity="${T.glow}" filter="url(#${id}blur)"/>\n`}<path d="${d}" fill="url(#${id}body)"${flat ? '' : ` filter="url(#${id}sh)"`}/><path d="${d}" fill="url(#${id}iris)" opacity=".05"/>
<path d="${d}" fill="none" stroke="url(#${id}iris)" stroke-width="1.4" opacity=".6"/><path d="${d}" fill="none" stroke="url(#${id}rim)"/>${flat ? '' : `
<path d="${d}" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.6" stroke-linecap="round" pathLength="100" stroke-dasharray="5 95"><animate attributeName="stroke-dashoffset" from="100" to="0" dur="16s" repeatCount="indefinite"/></path>`}`;
}

// A small control or card on the plasma: fill, sheen, rim.
const control = (T, id, x, y, w, h, r, fill = T.surface2, a = 0.6) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" fill-opacity="${a}"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="url(#${id}sheen)" stroke="url(#${id}rim)"/>`;

// What sits on a window's plasma: title bar with dot + mono caption, maximize
// and close.
function winBar(T, id, x, y, w, caption) {
  const bx = x + w - 10 - 26, by = y + 8;
  return `<line x1="${x}" y1="${y + 42.5}" x2="${x + w}" y2="${y + 42.5}" stroke="${T.line}"/>
<circle cx="${x + 22}" cy="${y + 21}" r="4" fill="${T.accent}"/>
<text x="${x + 36}" y="${y + 25}" font-family="${MONO}" font-size="12" font-weight="600" letter-spacing="1.8" fill="${T.muted}">${esc(caption.toUpperCase())}</text>
${control(T, id, bx - 32, by, 26, 26, 8)}${control(T, id, bx, by, 26, 26, 8)}
<rect x="${bx - 23.5}" y="${by + 8.5}" width="9" height="9" rx="2" fill="none" stroke="${T.muted}" stroke-width="1.2"/>
<path d="M${bx + 9} ${by + 9}l8 8m0-8l-8 8" fill="none" stroke="${T.muted}" stroke-width="1.3" stroke-linecap="round"/>`;
}

// ── hero: menu bar, name + pitch, what I build (typed), stack chips, proof
// points under a rotating point-cloud globe ──────────────────────────────────
function hero(T, id, c) {
  const W = 1200, H = 480;
  const p = c.profile;
  const city = p.location.split(',').slice(0, 2).join(',');
  const date = new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'America/Edmonton' });

  let b = faces('sans', 'bold', 'mono', 'monoBold') + defs(T, id) + wallpaper(T, id, W, H, 17, { top: 40, clear: [[56, 90, 600, 380], [630, 380, 540, 70]] });
  // menu bar
  b += `<clipPath id="${id}bar"><rect width="${W}" height="60" rx="16"/></clipPath><g clip-path="url(#${id}bar)"><rect width="${W}" height="40" fill="${T.glass}"/><rect width="${W}" height="40" fill="url(#${id}sheen)"/><rect y="40" width="${W}" height="1.4" fill="url(#${id}iris)" opacity=".55"/></g>
<rect x="22" y="14" width="12" height="12" rx="3.5" fill="${T.accent}"/>
<text x="44" y="25" font-family="${SANS}" font-size="15" font-weight="800" fill="${T.ink}">EchoOS</text>
<text x="112" y="25" font-family="${MONO}" font-size="11" letter-spacing="1.6" fill="${T.muted}">ABOUT</text>
${control(T, id, W - 190, 10, 34, 20, 6)}
<text x="${W - 173}" y="24.5" text-anchor="middle" font-family="${MONO}" font-size="11" fill="${T.inkSoft}">⌘K</text>
<text x="${W - 22}" y="25" text-anchor="end" font-family="${MONO}" font-size="12" fill="${T.muted}">${esc(date)}</text>`;
  if (OPEN) b += pill(T, W - 202, 10, OPEN, { anchor: 'end' });

  // identity and pitch
  const tag = p.tagline.match(/^(.{1,42})\s(.*)$/) || [0, p.tagline, ''];
  b += `<text x="64" y="108" font-family="${MONO}" font-size="14" font-weight="600" letter-spacing="2.4" fill="${T.accent}">${esc(`${p.title} · ${city}`.toUpperCase())}</text>
<text x="60" y="184" font-family="${SANS}" font-size="80" font-weight="800" letter-spacing="-2" word-spacing="10" fill="${T.ink}">${esc(p.name)}</text>
<text font-family="${SANS}" font-size="22" fill="${T.inkSoft}"><tspan x="64" y="226">${esc(tag[1])}</tspan><tspan x="64" y="254">${esc(tag[2])}</tspan></text>
<text x="64" y="300" font-family="${MONO}" font-size="12" font-weight="600" letter-spacing="2.4" fill="${T.muted}">${esc(PITCH)}</text>`;

  // what I build (typed), the stack as chips, proof points under the globe
  b += typed(T, id, BUILD, 64, 312).svg;
  b += chips(T, id, STACK, 64, 378, 660);
  const proof = proofPoints(c);
  b += proofRow(T, proof, W - 44, 386);

  b += globe(T, id, 930, 214, 116);
  return svg(W, H, `${p.name}: ${p.title}, ${p.location}. ${p.tagline}. ${BUILD.join('; ')}. Stack: ${STACK.join(', ')}. ${proof.map((q) => q.join(' ').toLowerCase()).join(' · ')}.`, b);
}

// Availability pill with a pulsing dot; `anchor: 'end'` puts its right edge at x.
function pill(T, x, y, text, { anchor = 'start', pulse = 2.4 } = {}) {
  const w = r1(len(text) * CW * 11 + 34), px = anchor === 'end' ? x - w : x;
  return `<rect x="${px}" y="${y}" width="${w}" height="20" rx="10" fill="${T.accent}" fill-opacity=".14" stroke="${T.accent}" stroke-opacity=".45"/>
<circle cx="${px + 12}" cy="${y + 10}" r="3.5" fill="${T.accent}"><animate attributeName="opacity" values="1;.3;1" dur="${pulse}s" repeatCount="indefinite"/></circle>
${mono(px + 22, y + 14, text, 11, T.ink)}`;
}

// A prompt box that types each line in, holds it, clears it: 7 s per line.
// A line of the form 'problem → fix' draws the fix brighter, after an accent
// arrow; each part pins its own advance, so the reveal still lines up.
function typed(T, id, lines, bx, by, fs = 16) {
  const cw = CW * fs, D = 7 * lines.length;
  const boxW = Math.max(...lines.map(len)) * cw + 70, bh = r1(fs * 2.875), base = by + r1(fs * 1.8);
  let b = `${control(T, id, bx, by, r1(boxW), bh, 11)}
<text x="${bx + 18}" y="${base}" font-family="${MONO}" font-size="${fs}" font-weight="600" fill="${T.accent}">➜</text>`;
  const caret = [];
  lines.forEach((ln, i) => {
    const t0 = i * 7 + 0.3, n = len(ln), dt = 1.4 / n, tx = bx + 26 + fs;
    const w = [[0, 0], [t0, 0]];
    for (let k = 1; k <= n; k++) { w.push([t0 + k * dt, r1(k * cw)]); caret.push([t0 + k * dt, `${r1(k * cw)} 0`]); }
    w.push([i * 7 + 6.6, 0]);
    caret.push([t0, '0 0']);
    b += `<clipPath id="${id}ty${i}"><rect x="${tx}" y="${by + 4}" height="${bh - 8}" width="0">${steps('width', w, D)}</rect></clipPath>`;
    const [ask, fix] = ln.split(' → ');
    const text = fix === undefined ? mono(tx, base, ln, fs, T.ink)
      : mono(tx, base, ask, fs, T.inkSoft)
        + mono(r1(tx + (len(ask) + 1) * cw), base, '→', fs, T.accent, 'font-weight="600"')
        + mono(r1(tx + (len(ask) + 3) * cw), base, fix, fs, T.ink, 'font-weight="600"');
    b += `<g clip-path="url(#${id}ty${i})">${text}</g>`;
  });
  caret.sort((a, b2) => a[0] - b2[0]);
  b += `<g><rect x="${bx + 28 + fs}" y="${r1(by + fs * 0.84)}" width="${r1(fs * 0.56)}" height="${r1(fs * 1.2)}" rx="1.5" fill="${T.accent}"><animate attributeName="opacity" values="1;0" dur="1s" calcMode="discrete" repeatCount="indefinite"/></rect>${steps(0, [[0, '0 0'], ...caret], D, { type: 'translate' })}</g>`;
  return { svg: b, D, w: boxW };
}

// Stack chips, flowed into rows that wrap at maxX.
function chips(T, id, items, x0, y0, maxX, cfs = 13) {
  const h = r1(cfs * 2.15);
  let b = '', x = x0, y = y0;
  for (const k of items) {
    const w = r1(len(k) * CW * cfs + 24);
    if (x + w > maxX) { x = x0; y += h + 8; }
    b += control(T, id, x, y, w, h, 8) + mono(x + 12, y + r1(cfs * 1.42), k, cfs, T.inkSoft);
    x += w + 8;
  }
  return b;
}

// Proof points from the site's own data: years in software, years with LLMs,
// the master's degree.
function proofPoints(c) {
  const yrs = (n) => c.skills.flatMap((g) => g.items).find((k) => k.name === n)?.years;
  const msc = c.education.find((e) => /^Master/.test(e.degree));
  return [
    [`${c.profile.stats[0].display}`, 'YEARS IN SOFTWARE'],
    [`${yrs('Large Language Models')}y`, 'LLMS · RAG · AGENTS'],
    msc ? ['MSc', `COMP. SCIENCE${msc.gpa ? ` · ${msc.gpa.split('/')[0]} GPA` : ''}`] : [`${c.site.projects}`, 'OPEN-SOURCE PROJECTS'],
  ];
}

// Big number over a mono label, columns sized to their longer line, the group
// ending at xEnd; y is the top of the dividers, k scales the type.
function proofRow(T, proof, xEnd, y, k = 1) {
  const fs = 10.5 * k, big = 38 * k, gap = 34;
  const colW = proof.map(([num, label]) => Math.max(len(num) * 0.6 * big, len(label) * (CW * fs + 1.2)));
  let x = xEnd - colW.reduce((a, w) => a + w, 0) - gap * (proof.length - 1), b = '';
  proof.forEach(([num, label], i) => {
    if (i) { x += colW[i - 1] + gap; b += `<line x1="${r1(x - gap / 2)}" y1="${y}" x2="${r1(x - gap / 2)}" y2="${r1(y + 54 * k)}" stroke="${T.line}"/>`; }
    b += `<text x="${r1(x)}" y="${r1(y + 32 * k)}" font-family="${SANS}" font-size="${r1(big)}" font-weight="800" letter-spacing="-1" fill="${T.ink}">${esc(num)}</text>
<text x="${r1(x)}" y="${r1(y + 54 * k)}" font-family="${MONO}" font-size="${r1(fs)}" font-weight="600" letter-spacing="1.2" fill="${T.muted}">${esc(label)}</text>`;
  });
  return b;
}

// A sphere of points turning about a tilted axis. Each latitude is a circle
// that rotates, squashed into an ellipse by scale(1, sin tilt); each dot
// counter-rotates and is pre-stretched so it stays round. Opacity follows depth.
function globe(T, id, cx, cy, R, { D = 48, MD = 16 } = {}) {
  const tilt = (24 * Math.PI) / 180, k = Math.sin(tilt), kc = Math.cos(tilt);
  const rand = rng(5);
  let g = `<radialGradient id="${id}orb" cx=".38" cy=".3" r=".8"><stop offset="0" stop-color="${T.accent}" stop-opacity=".22"/><stop offset=".6" stop-color="${T.accent}" stop-opacity=".06"/><stop offset="1" stop-color="${T.accent}" stop-opacity="0"/></radialGradient>
<circle cx="${cx}" cy="${cy}" r="${r1(R * 1.9)}" fill="url(#${id}haze1)" opacity=".7"/>
<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="url(#${id}iris)" stroke-width="18" opacity="${T.glow}" filter="url(#${id}blur)"/>`;

  // orbit ring, back half first
  const ox = r1(R * 1.91), oy = r1(R * 0.43), rot = -14;
  const arc = (sweep) => `M${cx + ox} ${cy}A${ox} ${oy} 0 0 ${sweep} ${cx - ox} ${cy}`;
  g += `<path d="${arc(0)}" transform="rotate(${rot} ${cx} ${cy})" fill="none" stroke="${T.accent}" stroke-opacity=".22" stroke-dasharray="2 6"/>`;
  g += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="url(#${id}orb)" stroke="url(#${id}iris)" stroke-width="1.4" stroke-opacity=".75"/>`;

  // faint latitude rings
  const lats = [-72, -54, -36, -18, 0, 18, 36, 54, 72];
  for (const L of lats) {
    const lr = (L * Math.PI) / 180, rl = R * Math.cos(lr), yl = cy - R * Math.sin(lr) * kc;
    g += `<ellipse cx="${cx}" cy="${r1(yl)}" rx="${r1(rl)}" ry="${r1(rl * k)}" fill="none" stroke="${T.accent}" stroke-opacity=".09"/>`;
  }
  const spin = (from, to) => `<animateTransform attributeName="transform" type="rotate" from="${from}" to="${to}" dur="${D}s" repeatCount="indefinite" additive="sum"/>`;
  for (const L of lats) {
    const lr = (L * Math.PI) / 180, rl = R * Math.cos(lr), yl = cy - R * Math.sin(lr) * kc;
    const n = Math.max(6, Math.round(26 * Math.cos(lr)));
    const off = rand() * 360;
    g += `<g transform="translate(${cx} ${r1(yl)}) scale(1 ${k.toFixed(4)})"><g>${spin(0, 360)}`;
    for (let i = 0; i < n; i++) {
      const a0 = off + (360 * i) / n;
      const hot = rand() < 0.07;
      const op = [];
      for (let j = 0; j <= 24; j++) {
        const a = ((a0 + 15 * j) * Math.PI) / 180;
        const z = (R * Math.sin(lr) * k + rl * kc * Math.sin(a)) / R; // -1 back … 1 front
        op.push(Math.max(0.07, 0.07 + 0.9 * ((z + 1) / 2) ** 1.6).toFixed(2));
      }
      const rr = hot ? 3.2 : 1.9;
      g += `<g transform="rotate(${r1(a0)}) translate(${r1(rl)} 0) rotate(${r1(-a0)})"><g>${spin(0, -360)}<ellipse rx="${rr}" ry="${r1(rr / k)}" fill="${hot ? T.ink : T.accent}"><animate attributeName="opacity" values="${op.join(';')}" dur="${D}s" repeatCount="indefinite"/></ellipse></g></g>`;
    }
    g += `</g></g>`;
  }

  // orbit ring front half, and a moon that dims while it passes behind
  g += `<path d="${arc(1)}" transform="rotate(${rot} ${cx} ${cy})" fill="none" stroke="${T.accent}" stroke-opacity=".45"/>`;
  const mk = oy / ox, mop = [];
  for (let j = 0; j <= 36; j++) {
    const a = (j * 10 * Math.PI) / 180;
    const behind = Math.sin(a) < 0 && Math.abs(ox * Math.cos(a)) < R * 0.95;
    mop.push(behind ? '.15' : '1');
  }
  g += `<g transform="translate(${cx} ${cy}) rotate(${rot}) scale(1 ${mk.toFixed(4)})"><g><animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="${MD}s" repeatCount="indefinite"/><g transform="translate(${ox} 0)"><g><animateTransform attributeName="transform" type="rotate" from="0" to="-360" dur="${MD}s" repeatCount="indefinite"/><g transform="rotate(${-rot})"><ellipse rx="5.5" ry="${r1(5.5 / mk)}" fill="${T.ink}" transform="rotate(${rot})"/></g></g></g><animate attributeName="opacity" values="${mop.join(';')}" dur="${MD}s" repeatCount="indefinite" calcMode="discrete"/></g></g>`;
  return g;
}

// ── desktop: echo-sh running neofetch, overlapped by the Skills monitor ───────
function desktop(T, id, c) {
  const W = 1200, H = 420, D = 18, END = 16.6;
  const s = c.site, exp = c.experience;
  const games = c.arcade.length;
  const role = (e) => `${e.role}, ${e.company.split(' / ')[0]}`;
  const deployed = new Date(s.lastCommit).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const rows = [
    ['uptime', `${c.profile.stats[0].display} years in software`],
    ['path', PATH],
    ['work', WORK],
    ['recent', clip(role(exp[0]), 60)],
    ['site', `${s.posts} posts · ${s.projects} projects · ${games} games`],
    ['deployed', deployed],
  ];

  // the top two skills of each group by years
  const skills = c.skills.flatMap((g) => [...g.items].sort((a, b2) => b2.years - a.years).slice(0, 2))
    .sort((a, b2) => b2.years - a.years);
  const tx = 26, ty = 24, tw = 716, th = 340, fs = 15, lh = 25, cw = CW * fs;
  const sx = 690, sy = 56, sw = 484, rh = 26, sh = 42 + 24 + skills.length * rh + 12;

  // the two windows' plasma fuses into one outline; the Skills window lies on top
  const fused = outline([[tx, ty], [tx + tw, ty], [tx + tw, sy], [sx + sw, sy], [sx + sw, sy + sh], [sx, sy + sh], [sx, ty + th], [tx, ty + th]]);
  let b = faces('mono', 'monoBold') + defs(T, id) + wallpaper(T, id, W, H, 29, { count: 70, clear: [[tx, ty, tw, th], [sx, sy, sw, sh]] });
  b += `<clipPath id="${id}edge"><rect width="${W}" height="${H}" rx="16"/></clipPath><g clip-path="url(#${id}edge)">${plasma(T, id, fused)}</g>` + winBar(T, id, tx, ty, tw, 'terminal — echo-sh');
  const x0 = tx + 24;
  let y = ty + 42 + 34;
  b += mono(x0, y, 'EchoOS terminal — type `help` to see commands.', fs, T.muted);
  y += lh;
  const cmdY = y, cmd = 'neofetch', px = x0 + 26;
  b += `<text x="${x0}" y="${y}" font-family="${MONO}" font-size="${fs}" font-weight="600" fill="${T.accent}">➜</text>`;
  const cw0 = [[0, 0], [0.8, 0]];
  const caret = [[0, `${px} ${cmdY}`]];
  for (let k = 1; k <= cmd.length; k++) { const t = 0.8 + k * 0.09; cw0.push([t, r1(k * cw)]); caret.push([t, `${r1(px + k * cw)} ${cmdY}`]); }
  cw0.push([END, 0]);
  b += `<clipPath id="${id}cmd"><rect x="${px}" y="${cmdY - 16}" height="22" width="0">${steps('width', cw0, D)}</rect></clipPath>`;
  b += `<g clip-path="url(#${id}cmd)">${mono(px, y, cmd, fs, T.ink, 'font-weight="600"')}</g>`;

  const out = [];
  y += lh;
  out.push(mono(x0, y, c.terminal.neofetch.os, fs, T.accent, 'font-weight="600"'));
  for (const [key, val] of rows) {
    y += lh;
    out.push(`${mono(x0, y, key, fs, T.accent)}${mono(x0 + 10 * cw, y, val, fs, T.ink)}`);
  }
  const t1 = 2.0;
  out.forEach((o, i) => {
    b += `<g opacity="0">${steps('opacity', [[0, 0], [t1 + i * 0.06, 1], [END, 0]], D)}${o}</g>`;
  });
  y += lh * 1.6;
  const tEnd = t1 + out.length * 0.06 + 0.1;
  b += `<g opacity="0">${steps('opacity', [[0, 0], [tEnd, 1], [END, 0]], D)}<text x="${x0}" y="${r1(y)}" font-family="${MONO}" font-size="${fs}" font-weight="600" fill="${T.accent}">➜</text></g>`;
  caret.push([tEnd, `${px} ${r1(y)}`], [END, `${px} ${cmdY}`]);
  b += `<g><rect x="1" y="-15" width="${r1(cw - 1)}" height="19" rx="1.5" fill="${T.accent}"><animate attributeName="opacity" values="1;0" dur="1s" calcMode="discrete" repeatCount="indefinite"/></rect>${steps(0, caret, D, { type: 'translate' })}</g>`;

  // Skills monitor: bars fill in
  const maxY = Math.max(...skills.map((k) => k.years));
  b += `<path d="${box(sx, sy, sw, sh, 14)}" fill="url(#${id}body)"/><path d="${box(sx, sy, sw, sh, 14)}" fill="none" stroke="url(#${id}rim)"/>` + winBar(T, id, sx, sy, sw, 'skills — years used');
  const lx = sx + 22, bx0 = sx + 190, bw = sw - 190 - 64;
  skills.forEach((k, i) => {
    const yy = sy + 42 + 26 + i * rh, full = r1((bw * k.years) / maxY), t0 = t1 + 0.4 + i * 0.08, t2 = t0 + 1.1;
    b += `<text x="${lx}" y="${yy + 4.5}" font-family="${MONO}" font-size="13" fill="${T.inkSoft}">${esc(clip(k.name, 20))}</text>
<rect x="${bx0}" y="${yy - 5}" width="${bw}" height="10" rx="5" fill="${T.surface2}"/>
<rect x="${bx0}" y="${yy - 5}" height="10" rx="5" width="0" fill="${T.accent}"><animate attributeName="width" dur="${D}s" repeatCount="indefinite" values="0;0;${full};${full};0;0" keyTimes="0;${(t0 / D).toFixed(4)};${(t2 / D).toFixed(4)};${((END - 0.5) / D).toFixed(4)};${((END + 0.3) / D).toFixed(4)};1" calcMode="spline" keySplines="0 0 1 1;.2 .8 .2 1;0 0 1 1;.4 0 .6 1;0 0 1 1"/></rect>
<text x="${sx + sw - 22}" y="${yy + 4.5}" text-anchor="end" font-family="${MONO}" font-size="13" font-weight="600" fill="${T.muted}">${k.years}y</text>`;
  });
  return svg(W, H, `Terminal running neofetch: ${rows.map((r) => r.join(' ')).join('; ')}. Skills by years used: ${skills.map((k) => `${k.name} ${k.years}`).join(', ')}.`, b);
}

// ── activity skyline: the last year of contributions as isometric bars ────────
async function contributions() {
  const html = await (await fetch(`https://github.com/users/${USER}/contributions`)).text();
  const tips = new Map();
  for (const m of html.matchAll(/<tool-tip[^>]*for="([^"]+)"[^>]*>([^<]*)<\/tool-tip>/g)) {
    const n = m[2].match(/^(\d[\d,]*) contribution/);
    tips.set(m[1], n ? +n[1].replace(/,/g, '') : 0);
  }
  const days = [];
  for (const m of html.matchAll(/<td[^>]*data-date="([^"]+)"[^>]*id="([^"]+)"[^>]*data-level="(\d)"/g)) {
    days.push({ date: m[1], level: +m[3], count: tips.get(m[2]) ?? 0 });
  }
  if (days.length < 300) throw new Error(`contribution calendar: parsed only ${days.length} days`);
  return days.sort((a, b) => a.date.localeCompare(b.date));
}

function skyline(T, id, days) {
  const W = 1200, H = 440;
  const first = new Date(days[0].date + 'T00:00:00Z');
  const start = first.getTime() - first.getUTCDay() * 864e5;
  const cells = days.map((d) => {
    const t = new Date(d.date + 'T00:00:00Z');
    return { ...d, w: Math.floor((t - start) / 864e5 / 7), d: t.getUTCDay(), t };
  });
  const total = cells.reduce((a, c) => a + c.count, 0);
  const max = Math.max(1, ...cells.map((c) => c.count));
  const best = cells.reduce((a, c) => (c.count > a.count ? c : a), cells[0]);
  let longest = 0, run = 0;
  for (const c of cells) { run = c.count ? run + 1 : 0; longest = Math.max(longest, run); }
  let current = 0;
  for (let i = cells.length - 1; i >= 0; i--) {
    if (cells[i].count) current++;
    else if (i === cells.length - 1) continue; // today may not have started yet
    else break;
  }
  const byDay = Array(7).fill(0);
  for (const c of cells) byDay[c.d] += c.count;
  const topDay = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'][byDay.indexOf(Math.max(...byDay))];

  // projection: weeks run right and slightly down, weekdays run left and down
  const u = [13.4, 3.4], v = [-9.6, 7.2], f = 0.8, O = [462, 176];
  const P = (w, d) => [O[0] + w * u[0] + d * v[0], O[1] + w * u[1] + d * v[1]];
  const pt = (p) => `${r1(p[0])},${r1(p[1])}`;
  const shade = (col, t) => mix(col, T.bg, t);

  let b = faces('sans', 'bold', 'mono', 'monoBold') + defs(T, id) + wallpaper(T, id, W, H, 41, { count: 60, clear: [[30, 50, 280, 310]] });
  b += `<style>
.b{transform-box:fill-box;transform-origin:50% 100%;animation:rise 1s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--w)*24ms + .2s)}
.g{fill:var(--c);animation:glint 10s calc(var(--w)*50ms + 2.5s) infinite}
@keyframes rise{from{transform:scaleY(0);opacity:0}to{transform:scaleY(1);opacity:1}}
@keyframes glint{0%,6%,100%{fill:var(--c)}3%{fill:#fff}}
@media (prefers-reduced-motion:reduce){.b,.g{animation:none}}
</style>`;
  b += `<text x="40" y="70" font-family="${MONO}" font-size="13" font-weight="600" letter-spacing="2.4" fill="${T.accent}">LAST 12 MONTHS</text>
<text x="37" y="136" font-family="${SANS}" font-size="68" font-weight="800" letter-spacing="-2" fill="${T.ink}">${total.toLocaleString('en-US')}</text>
<text x="40" y="164" font-family="${SANS}" font-size="18" fill="${T.inkSoft}">contributions on GitHub</text>`;
  const facts = [
    ['busiest day', `${best.t.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })} · ${best.count}`],
    ['longest streak', `${longest} day${longest === 1 ? '' : 's'}`],
    ['current streak', `${current} day${current === 1 ? '' : 's'}`],
    ['most active on', topDay],
  ];
  facts.forEach(([k, val], i) => {
    const yy = 232 + i * 36;
    b += `<line x1="40" y1="${yy - 22}" x2="300" y2="${yy - 22}" stroke="${T.line}"/>
<text x="40" y="${yy}" font-family="${MONO}" font-size="13" fill="${T.muted}">${esc(k)}</text>
<text x="300" y="${yy}" text-anchor="end" font-family="${MONO}" font-size="14" font-weight="600" fill="${T.ink}">${esc(val)}</text>`;
  });

  // month labels along the front edge, following the week axis
  const ang = r1((Math.atan2(u[1], u[0]) * 180) / Math.PI);
  let lastM = -1;
  for (const c of cells) {
    const m = c.t.getUTCMonth();
    if (c.d === 0 && m !== lastM && c.t.getUTCDate() <= 7) {
      lastM = m;
      const [lx, ly] = P(c.w, 7.9);
      b += `<text x="${r1(lx)}" y="${r1(ly + 12)}" transform="rotate(${ang} ${r1(lx)} ${r1(ly + 12)})" font-family="${MONO}" font-size="11" fill="${T.muted}">${c.t.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })}</text>`;
    }
  }

  // back-to-front so nearer bars cover farther ones
  const order = [...cells].sort((a, c) => (a.w * u[1] + a.d * v[1]) - (c.w * u[1] + c.d * v[1]) || a.w - c.w);
  for (const c of order) {
    const p0 = P(c.w, c.d), p1 = [p0[0] + u[0] * f, p0[1] + u[1] * f], p3 = [p0[0] + v[0] * f, p0[1] + v[1] * f];
    const p2 = [p1[0] + v[0] * f, p1[1] + v[1] * f];
    const h = c.count ? 5 + 118 * Math.sqrt(c.count / max) : 2;
    const up = (p) => [p[0], p[1] - h];
    const top = c.count ? mix(T.surface2, T.accent, 0.35 + 0.65 * Math.min(1, c.level / 4)) : T.surface2;
    b += `<g class="b" style="--w:${c.w}"><polygon points="${pt(p3)} ${pt(p2)} ${pt(up(p2))} ${pt(up(p3))}" fill="${shade(top, 0.42)}"/><polygon points="${pt(p1)} ${pt(p2)} ${pt(up(p2))} ${pt(up(p1))}" fill="${shade(top, 0.25)}"/><polygon${c.count ? ` class="g" style="--c:${top}"` : ''} points="${pt(up(p0))} ${pt(up(p1))} ${pt(up(p2))} ${pt(up(p3))}" fill="${top}"/></g>`;
  }
  return svg(W, H, `${total} GitHub contributions in the last 12 months. Busiest day ${facts[0][1]}; longest streak ${longest} days.`, b);
}

// ── project bars: one slim glass bar per project, in site order ──────────────
// Site projects left off the profile, by slug; every other one is shown.
const HIDDEN = new Set([
  'the-order-of-elf',
  'the-order-of-boo',
  'wutan-rise-of-the-deceiver',
  'bubble-up',
  'relic-revival-run',
]);
const shownProjects = (c) => c.projects.filter((p) => !HIDDEN.has(p.slug));
const firstSentence = (d) => (d.match(/^.*?[.!?](\s|$)/) || [d])[0].trim();
// Drawn at the same 1200 width as the other images and shown at 100%, so it
// scales with them; a title row, a hairline, then one line of description.
function project(T, id, p) {
  const W = 1200, H = 92, cy = 26.5;
  // name, then the stack in mono; one <text> so the stack follows the name
  // whatever font the viewer gets
  const stack = p.tech.slice(0, 3).join(' · ');
  const full = p.desc.replace(/\s*Built with .*$/, ''), max = Math.floor((W - 76) / (15.5 * 0.5));
  const desc = len(full) <= max ? full : `${[...full].slice(0, max).join('').replace(/[\s,;:]*\S*$/, '')}...`;
  const d = box(1.5, 4.5, W - 3, H - 9, 14);
  const b = faces('sans', 'bold', 'mono', 'monoBold') + defs(T, id) + plasma(T, id, d, { flat: true }) + `
<line x1="1.5" y1="48.5" x2="${W - 1.5}" y2="48.5" stroke="${T.line}"/>
<text x="38" y="${cy + 46}" font-family="${SANS}" font-size="15.5" fill="${T.inkSoft}">${esc(desc)}</text>
<circle cx="22" cy="${cy}" r="4" fill="${T.accent}"/>
<text x="38" y="${cy + 6}" font-family="${SANS}" font-size="19" font-weight="800" fill="${T.ink}">${esc(p.title)}<tspan dx="14" font-family="${MONO}" font-size="15" font-weight="400" fill="${T.muted}">${esc(stack)}</tspan></text>
${control(T, id, W - 42, cy - 13, 26, 26, 8)}<path d="M${W - 33} ${cy + 4}l8-8m-6.5 0h6.5v6.5" fill="none" stroke="${T.accent}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;
  return svg(W, H, `${p.title}: ${firstSentence(p.desc)} Built with ${p.tech.join(', ')}.`, b);
}

// ── dock: one linked tile per app, like the EchoOS dock ──────────────────────
const DOCK = [
  ['about', 'id', 'About', `${SITE}#/about`],
  ['projects', '{}', 'Projects', `${SITE}#/proj`],
  ['blog', '¶', 'Blog', `${SITE}#/blog`],
  ['arcade', '▲', 'Arcade', `${SITE}#/arcade`],
  ['terminal', '>_', 'Terminal', `${SITE}#/term`],
  ['resume', 'cv', 'Résumé', `${SITE}assets/resume.pdf`],
  ['linkedin', 'in', 'LinkedIn', 'https://www.linkedin.com/in/echoyin0451/'],
  ['x', 'x', 'X', 'https://x.com/_echo_yin'],
  ['email', '@', 'Email', 'mailto:echoybl1123@gmail.com'],
];
function tile(T, id, glyph, label) {
  const b = faces('bold', 'monoBold') + defs(T, id) + `<rect x="12" y="7" width="52" height="52" rx="14" fill="none" stroke="url(#${id}iris)" stroke-width="4" opacity="${T.glow}" filter="url(#${id}soft)"/>
<filter id="${id}soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="3.5"/></filter>
<rect x="10.5" y="5.5" width="55" height="55" rx="14" fill="url(#${id}body)"/><rect x="10.5" y="5.5" width="55" height="55" rx="14" fill="none" stroke="url(#${id}iris)" stroke-width="1.4" opacity=".6"/>
<rect x="10.5" y="5.5" width="55" height="55" rx="14" fill="url(#${id}sheen)" stroke="url(#${id}rim)"/>
<text x="38" y="39" text-anchor="middle" font-family="${MONO}" font-size="18" font-weight="600" fill="${T.accent}">${esc(glyph)}</text>
<text x="38" y="79" text-anchor="middle" font-family="${SANS}" font-size="12.5" font-weight="800" fill="${T.muted}">${esc(label)}</text>`;
  return svg(76, 86, label, b);
}

// ── README sections ──────────────────────────────────────────────────────────
function projectsMd(c) {
  return shownProjects(c).map((p) =>
    `<a href="${SITE}#/proj/${p.slug}"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/generated/project-${p.slug}-dark.svg"><img src="assets/generated/project-${p.slug}-light.svg" alt="${esc(p.title)}: ${esc(firstSentence(p.desc))}" width="100%"></picture></a><br>`).join('\n');
}
function dockMd() {
  return DOCK.map(([key, , label, href]) =>
    `<a href="${href}"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/generated/dock-${key}-dark.svg"><img src="assets/generated/dock-${key}-light.svg" alt="${label}" width="76" height="86"></picture></a>`).join('\n');
}
const splice = (md, key, body) =>
  md.replace(new RegExp(`(<!-- ${key}:START -->)[\\s\\S]*?(<!-- ${key}:END -->)`), `$1\n${body}\n$2`);

export { THEMES, faces, SANS, MONO, CW, SITE, PITCH, BUILD, STACK, OPEN, esc, len, r1, svg, mono, defs, wallpaper, globe, pill, typed, chips, proofPoints, proofRow };

// ── main (only when run directly, not when imported) ─────────────────────────
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const content = await (await fetch(`${SITE}assets/data/content.json`)).json();
  const days = await contributions();
  await mkdir(out, { recursive: true });
  const files = {};
  for (const [name, T] of Object.entries(THEMES)) {
    const id = name[0];
    files[`hero-${name}.svg`] = hero(T, `h${id}`, content);
    files[`desktop-${name}.svg`] = desktop(T, `d${id}`, content);
    files[`skyline-${name}.svg`] = skyline(T, `s${id}`, days);
    for (const [key, glyph, label] of DOCK) files[`dock-${key}-${name}.svg`] = tile(T, `t${id}`, glyph, label);
    for (const p of shownProjects(content)) files[`project-${p.slug}-${name}.svg`] = project(T, `p${id}`, p);
  }
  for (const [f, body] of Object.entries(files)) await writeFile(new URL(f, out), body);

  const readmeUrl = new URL('README.md', root);
  let md = await readFile(readmeUrl, 'utf8');
  md = splice(md, 'DOCK', dockMd());
  md = splice(md, 'PROJECTS', projectsMd(content));
  await writeFile(readmeUrl, md);
  console.log(`wrote ${Object.keys(files).length} SVGs · ${days.length} days`);
}
