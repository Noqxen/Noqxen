// Draws every profile card twice (light + dark) into profile/cards/ and writes README.md.
// Run: node profile/render.mjs

import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import * as simpleIcons from 'simple-icons';
import subsetFont from 'subset-font';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(await readFile(join(root, 'profile', 'config.json'), 'utf8'));
const outDir = join(root, 'profile', 'cards');
await mkdir(outDir, { recursive: true });

let data = null;
try {
  data = JSON.parse(await readFile(join(root, 'profile', 'data', 'github.json'), 'utf8'));
} catch {
  data = null;
}
const isSample = !data;

const PALETTES = {
  light: {
    card: '#FBF3EC',
    border: '#EAD3CC',
    text: '#1E0B0C',
    muted: '#7A5E5A',
    stops: ['#F1E2DD', '#F7C6BF', '#F08A80', '#E1141A', '#9A0B10'],
  },
  dark: {
    card: '#140A0B',
    border: '#2E1A1C',
    text: '#FBF3EC',
    muted: '#A98F8B',
    stops: ['#24100F', '#5A0D12', '#9A1218', '#E1141A', '#FF5A5E'],
  },
};

const FONT_PATH = join(
  root,
  'node_modules',
  '@fontsource',
  'jetbrains-mono',
  'files',
  'jetbrains-mono-latin-400-normal.woff2'
);

let fontBuffer = null;
try {
  fontBuffer = await readFile(FONT_PATH);
} catch {
  console.log('JetBrains Mono font not found; using system monospace.');
}
const fontCache = new Map();
async function fontFace(chars) {
  if (!fontBuffer) return '';
  const key = [...new Set([...chars].sort())].join('');
  if (fontCache.has(key)) return fontCache.get(key);
  const subset = await subsetFont(fontBuffer, key, { targetFormat: 'woff2' });
  const css =
    "@font-face{font-family:'JetBrains Mono';src:url('data:font/woff2;base64," +
    subset.toString('base64') +
    "') format('woff2');font-weight:400;font-display:block}";
  fontCache.set(key, css);
  return css;
}

const iconBySlug = new Map(
  Object.values(simpleIcons)
    .filter((i) => i && typeof i.slug === 'string')
    .map((i) => [i.slug, i])
);

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const fixed = (n) => Number(n.toFixed(2));

function hashHex(str, len = 7) {
  let h = 2166136261;
  for (const ch of str) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  let out = '';
  while (out.length < len) {
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    out += ((h >>> 0) % 16).toString(16);
  }
  return out.slice(0, len);
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgb(hex) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}
function rgbToHex(rgb) {
  return '#' + rgb.map((n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0')).join('');
}
function mix(a, b, t) {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex(x.map((v, i) => v + (y[i] - v) * t));
}
function shades(stops, count) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const pos = (i / (count - 1)) * (stops.length - 1);
    const idx = Math.min(Math.floor(pos), stops.length - 2);
    out.push(mix(stops[idx], stops[idx + 1], pos - idx));
  }
  return out;
}

const rect = (x, y, w, h, fill, rx = 0, extra = '') =>
  `<rect x="${fixed(x)}" y="${fixed(y)}" width="${fixed(w)}" height="${fixed(h)}" rx="${fixed(rx)}" fill="${fill}"${extra}/>`;

const sq = (x, y, size, fill, delay, rx = 2, opacity = 1) =>
  `<rect class="sq" style="animation-delay:${fixed(delay)}s" x="${fixed(x)}" y="${fixed(y)}" width="${fixed(size)}" height="${fixed(size)}" rx="${fixed(rx)}" fill="${fill}" opacity="${opacity}"/>`;

const block = (x, y, w, h, fill, delay, rx = 2) =>
  `<rect class="sq" style="animation-delay:${fixed(delay)}s" x="${fixed(x)}" y="${fixed(y)}" width="${fixed(w)}" height="${fixed(h)}" rx="${fixed(rx)}" fill="${fill}"/>`;

const txt = (x, y, str, o = {}) => {
  const {
    size = 16,
    fill = '#000',
    anchor = 'start',
    weight = 400,
    opacity = 1,
    cls = '',
    delay = 0,
    spacing = 0,
  } = o;
  const clsAttr = cls ? ` class="${cls}"` : '';
  const style = cls === 'fade' ? ` style="animation-delay:${fixed(delay)}s"` : '';
  return `<text x="${fixed(x)}" y="${fixed(y)}" font-size="${size}" fill="${fill}" text-anchor="${anchor}" font-weight="${weight}" opacity="${opacity}" letter-spacing="${spacing}"${clsAttr}${style}>${esc(str)}</text>`;
};

function icon(slug, x, y, size, fill) {
  const item = iconBySlug.get(slug);
  if (item) {
    return `<svg x="${fixed(x)}" y="${fixed(y)}" width="${fixed(size)}" height="${fixed(size)}" viewBox="0 0 24 24"><path d="${item.path}" fill="${fill}"/></svg>`;
  }
  // Line-icon fallback when simple-icons has no logo for the slug.
  const s = size / 24;
  return `<g transform="translate(${fixed(x)},${fixed(y)}) scale(${fixed(s)})"><rect x="2" y="2" width="20" height="20" rx="4" fill="none" stroke="${fill}" stroke-width="2"/><path d="M8 16V8h4a3 3 0 0 1 0 6H8" fill="none" stroke="${fill}" stroke-width="2" stroke-linecap="round"/></g>`;
}

function wrap(str, max) {
  const words = String(str).split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    if ((line + ' ' + w).trim().length > max && line) {
      lines.push(line);
      line = w;
    } else {
      line = (line + ' ' + w).trim();
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

const STYLE = `
text{font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace}
.sq{transform-box:fill-box;transform-origin:center;animation:pop 12s linear infinite both}
.fade{animation:fadeIn 12s linear infinite both}
.sweep{animation:sweep 12s ease-in-out infinite both}
@keyframes pop{
0%{opacity:0;transform:scale(.25)}
3%{opacity:1;transform:scale(1.18)}
6%,82%{opacity:1;transform:scale(1)}
88%,100%{opacity:0;transform:scale(.25)}
}
@keyframes fadeIn{
0%{opacity:0}
4%,82%{opacity:1}
88%,100%{opacity:0}
}
@keyframes sweep{
0%{opacity:0;transform:translateX(-100%)}
6%{opacity:.5}
14%,82%{opacity:0;transform:translateX(120%)}
100%{opacity:0}
}
@media (prefers-reduced-motion: reduce){
.sq,.fade{animation:none!important;opacity:1!important;transform:none!important}
.sweep{display:none!important}
}
`;

async function cardSvg(name, w, h, theme, label, body) {
  const p = PALETTES[theme];
  const plain = body.replace(/<[^>]+>/g, ' ') + label + ' ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 !@#$%^&*()_+-=[]{}|;:,.<>?/~·→★✓•';
  const face = await fontFace([...new Set([...plain])].join(''));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">
<title>${esc(label)}</title>
<style>${face}${STYLE}</style>
${rect(1, 1, w - 2, h - 2, p.card, 18, ` stroke="${p.border}" stroke-width="2"`)}
${body}
</svg>
`;
}

// 5x7 pixel font for the header name.
const GLYPHS = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
};

// 40x40 square photo grid. Returns an array of 1600 entries: null (empty) or shade index 0..6.
async function avatarGrid(theme) {
  const N = 40;
  const avatarPath = config.avatar ? join(root, config.avatar) : null;
  const p = PALETTES[theme];
  const out = new Array(N * N).fill(null);

  if (avatarPath) {
    try {
      await access(avatarPath);
      const { data, info } = await sharp(avatarPath)
        .resize(N, N, { fit: 'cover', position: sharp.strategy.attention })
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const ch = info.channels;
      // Sample the four corners to estimate the plain background colour.
      const corners = [[0, 0], [N - 1, 0], [0, N - 1], [N - 1, N - 1]];
      let bg = [0, 0, 0];
      for (const [cx, cy] of corners) {
        const i = (cy * N + cx) * ch;
        bg = bg.map((v, k) => v + data[i + k] / 4);
      }
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          const i = (y * N + x) * ch;
          const r = data[i], g = data[i + 1], b = data[i + 2];
          const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
          const dist = Math.hypot(r - bg[0], g - bg[1], b - bg[2]);
          if (dist < 24 && lum > 0.72) continue;
          const shade = clamp(Math.round((1 - lum) * 6), 0, 6);
          out[y * N + x] = shade;
        }
      }
      return out;
    } catch (err) {
      console.log(`Could not read avatar (${err.message}); using placeholder grid.`);
    }
  }

  // Placeholder: 40x40 head-and-shoulders silhouette plus a pixel "N".
  const r = rng(hashHex(config.username));
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const head = ((x - 20) / 9) ** 2 + ((y - 15) / 11) ** 2 < 1;
      const shoulders = y >= 27 && y <= 39 && Math.abs(x - 20) < (y - 25) * 1.5;
      if (head || shoulders) {
        const edge = head ? Math.min(6, 2 + Math.floor(r() * 4)) : 3 + Math.floor(r() * 3);
        out[y * N + x] = edge;
      } else if (r() > 0.965) {
        out[y * N + x] = 0;
      }
    }
  }
  void p;
  return out;
}

function sampleStats() {
  const end = new Date();
  const r = rng(hashHex(config.username + 'sample'));
  const days = [];
  for (let i = 364; i >= 0; i--) {
    const d = new Date(end.getTime() - i * 86400000);
    const wd = d.getUTCDay();
    const count = r() > 0.42 ? Math.floor(r() * 7) : 0;
    days.push({ date: d.toISOString().slice(0, 10), count, weekday: wd });
  }
  let longest = 0, bestStart = null, bestEnd = null, run = 0, start = null;
  for (const d of days) {
    if (d.count > 0) {
      if (!run) start = d.date;
      run++;
      if (run > longest) { longest = run; bestStart = start; bestEnd = d.date; }
    } else run = 0;
  }
  let current = 0;
  for (let i = days.length - 1; i >= 0 && days[i].count > 0; i--) current++;
  return {
    commits: 128, prs: 12, issues: 8, stars: 51, repos: 4, followers: 3,
    totalContributions: days.reduce((s, d) => s + d.count, 0),
    days,
    streaks: { longest, longestStart: bestStart, longestEnd: bestEnd, current, currentStart: null },
    languages: [
      { name: 'CSS', percent: 45 }, { name: 'JavaScript', percent: 30 },
      { name: 'TypeScript', percent: 20 }, { name: 'HTML', percent: 5 },
    ],
  };
}

const stats = isSample ? sampleStats() : {
  ...data,
  days: data.days.map((d) => ({ ...d, weekday: new Date(d.date + 'T00:00:00Z').getUTCDay() })),
};

function sampleTag(theme) {
  if (!isSample) return '';
  const p = PALETTES[theme];
  return txt(1228, 34, 'SAMPLE DATA', { size: 11, fill: p.muted, anchor: 'end', spacing: 1 });
}

const cards = [];

// 1. HEADER ------------------------------------------------------------------
cards.push({
  name: 'header', w: 1280, h: 420,
  label: () => `${config.name} - ${config.role}`,
  render: async (theme) => {
    const p = PALETTES[theme];
    const sh = shades(p.stops, 7);
    const grid = await avatarGrid(theme);
    const step = 9, ox = 44, oy = 30;
    let body = '';
    for (let y = 0; y < 40; y++) {
      for (let x = 0; x < 40; x++) {
        const v = grid[y * 40 + x];
        if (v === null) continue;
        body += sq(ox + x * step, oy + y * step, 8, sh[v], 0.02 * (x + y));
      }
    }
    body += txt(ox, 410, `@${config.username}`, { size: 15, fill: p.muted });

    const name = (config.name || config.username).toUpperCase().slice(0, 8);
    const cell = 14, gap = 2, pitch = cell + gap;
    const gx = 456, gy = 76;
    const r = rng(hashHex(config.username + 'bg'));
    for (let c = 0; c < 48; c++) {
      for (let row = 0; row < 7; row++) {
        const val = r();
        if (val < 0.34) continue;
        const col = sh[val < 0.6 ? 0 : val < 0.85 ? 1 : 2];
        body += rect(gx + c * pitch, gy + row * pitch, cell, cell, col, 2, ' opacity="0.55"');
      }
    }
    for (let ci = 0; ci < name.length; ci++) {
      const glyph = GLYPHS[name[ci]] || GLYPHS.N;
      for (let row = 0; row < 7; row++) {
        for (let c = 0; c < 5; c++) {
          if (glyph[row][c] !== '1') continue;
          const col = ci * 6 + c;
          body += sq(gx + col * pitch, gy + row * pitch, cell, sh[6], 0.035 * col);
        }
      }
    }
    const gradId = `sweep-${theme}`;
    body += `<defs><linearGradient id="${gradId}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${sh[5]}" stop-opacity="0"/><stop offset="0.5" stop-color="${sh[5]}" stop-opacity="0.9"/><stop offset="1" stop-color="${sh[5]}" stop-opacity="0"/></linearGradient><clipPath id="clip-${theme}">${rect(gx, gy, 48 * pitch, 7 * pitch, '#fff', 0)}</clipPath></defs>`;
    body += `<g clip-path="url(#clip-${theme})">${rect(gx, gy, 200, 7 * pitch, `url(#${gradId})`, 0, ' class="sweep"')}</g>`;
    body += txt(gx, 285, config.role, { size: 20, fill: p.text, cls: 'fade', delay: 0.5 });
    body += txt(gx, 325, config.location, { size: 16, fill: p.muted, cls: 'fade', delay: 0.7 });
    body += txt(gx, 385, `${stats.followers} followers  ·  ${stats.totalContributions} contributions in the last year`, { size: 14, fill: p.muted, cls: 'fade', delay: 0.9 });
    return body;
  },
});

// 2. ABOUT (git log) ---------------------------------------------------------
cards.push({
  name: 'about', w: 1280, h: 300,
  label: () => 'About as a git log',
  render: (theme) => {
    const p = PALETTES[theme];
    const sh = shades(p.stops, 7);
    let body = txt(44, 48, 'git log --graph --oneline', { size: 15, fill: p.muted });
    body += sampleTag(theme);
    body += rect(44, 66, 1192, 1, p.border);
    body += `<line x1="80" y1="92" x2="80" y2="256" stroke="${sh[4]}" stroke-width="2" stroke-dasharray="4 4"/>`;
    config.about.slice(0, 4).forEach((item, i) => {
      const y = 110 + i * 46;
      const hash = hashHex(item.message + item.date);
      body += sq(72, y - 11, 16, sh[6], 0.1 * i, 8);
      body += txt(112, y, hash, { size: 15, fill: sh[4], cls: 'fade', delay: 0.1 * i });
      body += txt(190, y, item.message, { size: 17, fill: p.text, cls: 'fade', delay: 0.1 * i + 0.1 });
      if (i === 0) body += txt(420 + Math.min(item.message.length, 40) * 10, y, '(HEAD -> main)', { size: 14, fill: sh[6], cls: 'fade', delay: 0.25 });
      body += txt(1220, y, `(${item.date})`, { size: 13, fill: p.muted, anchor: 'end', cls: 'fade', delay: 0.1 * i + 0.15 });
    });
    return body;
  },
});

// 3. STACK -------------------------------------------------------------------
cards.push({
  name: 'stack', w: 1280, h: 280,
  label: () => 'Tech stack',
  render: (theme) => {
    const p = PALETTES[theme];
    const sh = shades(p.stops, 7);
    let body = txt(44, 52, 'STACK', { size: 22, fill: p.text, spacing: 3 });
    body += txt(170, 52, `${config.stack.length} tools`, { size: 14, fill: p.muted });
    const tileW = 145, tileH = 82, gap = 12, ox = 44, oy = 76;
    config.stack.slice(0, 16).forEach((item, i) => {
      const col = i % 8, row = Math.floor(i / 8);
      const x = ox + col * (tileW + gap), y = oy + row * (tileH + gap);
      const delay = 0.06 * i;
      body += sq(x, y, 6, sh[5], delay, 2);
      body += rect(x + 14, y, tileW - 14, tileH, p.card, 8, ` stroke="${p.border}" stroke-width="1"`);
      body += `<g class="fade" style="animation-delay:${fixed(delay)}s">${icon(item.icon, x + 22, y + 24, 30, p.text)}</g>`;
      body += txt(x + 60, y + 44, item.name, { size: 14, fill: p.text, cls: 'fade', delay });
    });
    return body;
  },
});

// 4. STATS (half width) ------------------------------------------------------
cards.push({
  name: 'stats', w: 630, h: 300,
  label: () => 'GitHub stats in blocks',
  render: (theme) => {
    const p = PALETTES[theme];
    const sh = shades(p.stops, 7);
    let body = txt(36, 48, 'BY THE NUMBERS', { size: 18, fill: p.text, spacing: 2 });
    body += sampleTag(theme);
    const metrics = [
      ['commits', stats.commits], ['PRs', stats.prs], ['issues', stats.issues],
      ['stars', stats.stars], ['repos', stats.repos],
    ];
    const base = 238, blockH = 10, gap = 3, pitch = blockH + gap;
    metrics.forEach(([label, value], i) => {
      const x = 40 + i * 114;
      const blocks = clamp(Math.round(Math.log10((value || 0) + 1) * 4.5), 1, 11);
      for (let b = 0; b < blocks; b++) {
        const y = base - (b + 1) * pitch;
        body += block(x, y, 72, blockH, sh[b < 3 ? 2 : b < 7 ? 4 : 6], 0.05 * i + 0.03 * b, 2);
      }
      const topY = base - blocks * pitch - 14;
      body += txt(x + 36, topY, String(value), { size: 18, fill: p.text, anchor: 'middle', cls: 'fade', delay: 0.05 * i + 0.4 });
      body += txt(x + 36, 264, label.toUpperCase(), { size: 12, fill: p.muted, anchor: 'middle', spacing: 1 });
    });
    return body;
  },
});

// 5. LANGUAGES (half width) --------------------------------------------------
cards.push({
  name: 'languages', w: 630, h: 300,
  label: () => 'Languages as 100 squares',
  render: (theme) => {
    const p = PALETTES[theme];
    const sh = shades(p.stops, 7);
    let body = txt(36, 48, 'LANGUAGES', { size: 18, fill: p.text, spacing: 2 });
    body += txt(592, 48, '1 SQUARE = 1%', { size: 11, fill: p.muted, anchor: 'end', spacing: 1 });
    const langs = stats.languages.slice(0, 6);
    const colors = [sh[6], sh[4], sh[2], sh[1], sh[0], mix(p.border, p.text, 0.25)];
    const cell = 18, gap = 3, pitch = cell + gap, ox = 36, oy = 70;
    let index = 0;
    langs.forEach((lang, li) => {
      const count = clamp(Math.round(lang.percent), 0, 100 - index);
      for (let k = 0; k < count; k++) {
        const c = index % 10, row = Math.floor(index / 10);
        body += sq(ox + c * pitch, oy + row * pitch, cell, colors[li], 0.012 * index, 2);
        index++;
      }
    });
    for (; index < 100; index++) {
      const c = index % 10, row = Math.floor(index / 10);
      body += rect(ox + c * pitch, oy + row * pitch, cell, cell, sh[0], 2, ' opacity="0.45"');
    }
    const lx = 276, ly = 80;
    langs.forEach((lang, li) => {
      const y = ly + li * 30;
      body += rect(lx, y - 10, 12, 12, colors[li], 2);
      body += txt(lx + 22, y, lang.name, { size: 14, fill: p.text, cls: 'fade', delay: 0.06 * li });
      body += txt(592, y, `${Math.round(lang.percent)}%`, { size: 14, fill: p.muted, anchor: 'end', cls: 'fade', delay: 0.06 * li });
    });
    return body;
  },
});

// 6. STREAK (full year graph) ------------------------------------------------
cards.push({
  name: 'streak', w: 1280, h: 300,
  label: () => 'Year of contributions and longest streak',
  render: (theme) => {
    const p = PALETTES[theme];
    const sh = shades(p.stops, 7);
    let body = txt(44, 48, 'CONTRIBUTION STREAK', { size: 18, fill: p.text, spacing: 2 });
    body += sampleTag(theme);
    const days = stats.days.slice(-371);
    const firstWeekday = days[0]?.weekday ?? 0;
    const offset = (7 - firstWeekday) % 7;
    const cell = 12, gap = 3, pitch = cell + gap, ox = 44, oy = 84;
    const longestDays = new Set();
    if (stats.streaks.longestStart && stats.streaks.longestEnd) {
      for (const d of days) {
        if (d.date >= stats.streaks.longestStart && d.date <= stats.streaks.longestEnd && d.count > 0) {
          longestDays.add(d.date);
        }
      }
    }
    const shadeFor = (count) => count === 0 ? sh[0] : sh[clamp(Math.ceil(count * 1.3), 2, 6)];
    days.forEach((d, i) => {
      const idx = i + offset;
      const col = Math.floor(idx / 7), row = idx % 7;
      const x = ox + col * pitch, y = oy + row * pitch;
      const isStreak = longestDays.has(d.date);
      body += isStreak
        ? sq(x, y, cell, sh[6], (i % 60) * 0.02, 2)
        : rect(x, y, cell, cell, shadeFor(d.count), 2, ` opacity="${d.count ? '0.8' : '0.55'}"`);
    });
    const sx = 972;
    body += rect(sx - 20, 74, 1, 180, p.border);
    body += txt(sx, 108, String(stats.totalContributions), { size: 34, fill: p.text });
    body += txt(sx, 130, 'CONTRIBUTIONS', { size: 12, fill: p.muted, spacing: 1 });
    body += txt(sx, 182, `${stats.streaks.current}d`, { size: 28, fill: sh[4] });
    body += txt(sx, 204, 'CURRENT STREAK', { size: 12, fill: p.muted, spacing: 1 });
    body += txt(sx, 246, `${stats.streaks.longest}d`, { size: 28, fill: sh[6] });
    body += txt(sx, 268, 'LONGEST', { size: 12, fill: p.muted, spacing: 1 });
    if (stats.streaks.longestStart) {
      body += txt(44, 274, `Longest streak: ${stats.streaks.longestStart} → ${stats.streaks.longestEnd}`, { size: 12, fill: p.muted });
    }
    return body;
  },
});

// 7. PROJECTS heading --------------------------------------------------------
cards.push({
  name: 'projects-heading', w: 1280, h: 90,
  label: () => 'Projects heading',
  render: (theme) => {
    const p = PALETTES[theme];
    const sh = shades(p.stops, 7);
    let body = '';
    for (let i = 0; i < 12; i++) body += sq(44 + i * 16, 33, 11, sh[i % 2 ? 6 : 2], i * 0.03, 2);
    body += txt(254, 52, 'PROJECTS', { size: 22, fill: p.text, spacing: 3 });
    body += txt(1236, 52, `${config.projects.length} REPOSITORIES`, { size: 13, fill: p.muted, anchor: 'end', spacing: 1 });
    return body;
  },
});

// 8. PROJECT cards (half width, linked in README) ----------------------------
config.projects.slice(0, 4).forEach((proj, i) => {
  cards.push({
    name: `project-${i + 1}`, w: 630, h: 170,
    label: () => `${proj.name}: ${proj.description}`,
    render: (theme) => {
      const p = PALETTES[theme];
      const sh = shades(p.stops, 7);
      let body = `<rect x="0" y="0" width="6" height="170" fill="${sh[6]}"/>`;
      body += txt(34, 46, proj.name, { size: 20, fill: p.text });
      body += txt(594, 44, '↗', { size: 24, fill: sh[6], anchor: 'end', cls: 'fade', delay: 0.2 });
      wrap(proj.description, 54).forEach((line, li) => {
        body += txt(34, 78 + li * 22, line, { size: 14, fill: p.muted, cls: 'fade', delay: 0.05 * li });
      });
      body += sq(34, 136, 10, sh[4], 0.1, 5);
      body += txt(52, 146, proj.language || 'Code', { size: 13, fill: p.text });
      let tx = 130;
      (proj.tags || []).slice(0, 3).forEach((tag, ti) => {
        const w = Math.max(48, tag.length * 8 + 18);
        body += rect(tx, 128, w, 24, sh[0], 4, ` stroke="${p.border}" stroke-width="1"`);
        body += txt(tx + w / 2, 144, tag, { size: 11, fill: p.muted, anchor: 'middle', cls: 'fade', delay: 0.08 * ti });
        tx += w + 8;
      });
      return body;
    },
  });
});

// 9. LINK buttons ------------------------------------------------------------
config.links.slice(0, 4).forEach((link, i) => {
  cards.push({
    name: `link-${i + 1}`, w: 230, h: 72,
    label: () => `${link.label} link`,
    render: (theme) => {
      const p = PALETTES[theme];
      const sh = shades(p.stops, 7);
      let body = sq(18, 24, 24, sh[0], 0.05 * i, 4);
      body += `<g class="fade" style="animation-delay:${fixed(0.05 * i)}s">${icon(link.icon, 22, 28, 16, sh[6])}</g>`;
      body += txt(58, 42, link.label, { size: 14, fill: p.text, cls: 'fade', delay: 0.05 * i });
      body += txt(212, 42, '→', { size: 16, fill: sh[4], anchor: 'end', cls: 'fade', delay: 0.08 * i });
      return body;
    },
  });
});

// 10. FOOTER -----------------------------------------------------------------
cards.push({
  name: 'footer', w: 1280, h: 100,
  label: () => 'git push origin main - Everything up-to-date',
  render: (theme) => {
    const p = PALETTES[theme];
    const sh = shades(p.stops, 7);
    let body = txt(44, 44, '$ git push origin main', { size: 16, fill: p.text });
    for (let i = 0; i < 40; i++) {
      body += sq(330 + i * 15, 32, 10, sh[6], 0.02 * i, 2);
    }
    body += txt(1236, 44, 'Everything up-to-date ✓', { size: 15, fill: p.muted, anchor: 'end', cls: 'fade', delay: 0.9 });
    return body;
  },
});

// Render both themes.
for (const theme of ['light', 'dark']) {
  for (const card of cards) {
    const svg = await cardSvg(card.name, card.w, card.h, theme, card.label(), await card.render(theme));
    await writeFile(join(outDir, `${card.name}-${theme}.svg`), svg);
  }
}

const picture = (name, width, alt) =>
  `<picture>
    <source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="profile/cards/${name}-light.svg">
    <img src="profile/cards/${name}-dark.svg" alt="${esc(alt)}" width="${width}">
  </picture>`;

const linked = (url, html) => `<a href="${esc(url)}">${html}</a>`;

const lines = ['<div align="center">', '', picture('header', '100%', `${config.name} - ${config.role}`), '', picture('about', '100%', 'About as a git log'), '', picture('stack', '100%', 'Tech stack'), ''];
lines.push('<p>');
lines.push(picture('stats', '49%', 'GitHub stats'));
lines.push(picture('languages', '49%', 'Languages'));
lines.push('</p>', '');
lines.push(picture('streak', '100%', 'Contribution streak'), '');
lines.push(picture('projects-heading', '100%', 'Projects'), '');
for (let i = 0; i < 4; i += 2) {
  const a = config.projects[i], b = config.projects[i + 1];
  if (!a) break;
  lines.push('<p>');
  lines.push(linked(a.url, picture(`project-${i + 1}`, '49%', `${a.name} - ${a.description}`)));
  if (b) lines.push(linked(b.url, picture(`project-${i + 2}`, '49%', `${b.name} - ${b.description}`)));
  lines.push('</p>', '');
}
lines.push('<p>');
config.links.slice(0, 4).forEach((l, i) => {
  lines.push(linked(l.url, picture(`link-${i + 1}`, '23%', l.label)));
});
lines.push('</p>', '');
lines.push(picture('footer', '100%', 'Everything up-to-date'), '', '</div>', '');

await writeFile(join(root, 'README.md'), lines.join('\n'));
console.log(`Rendered ${cards.length * 2} SVG cards into profile/cards/ and wrote README.md (${isSample ? 'sample data' : 'live GitHub data'}).`);
