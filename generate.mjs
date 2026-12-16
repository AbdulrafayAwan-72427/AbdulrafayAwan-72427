#!/usr/bin/env node
// Animated "contribution squares" GitHub profile README generator.
// No dependencies — Node 22+ built-in fetch only.
//
//   node generate.mjs            use cached data (data-cache.json) if present
//   node generate.mjs --refresh  fetch fresh data from GitHub, then generate
//
// In GitHub Actions, GITHUB_TOKEN is used for the GraphQL contributions
// calendar; locally the public contributions page is parsed instead.
//
// PHOTO DROP-IN: the header portrait is a 40x40 grid of intensity levels
// (0-4). To use a real photo, create photo-grid.json next to this script:
// a JSON array of 40 rows, each row an array of 40 numbers 0-4
// (0 = empty square, 4 = brightest). Generate it by resizing a clear face
// photo to 40x40 grayscale and quantizing brightness into 5 levels.
// Without that file, a placeholder "AR" initials portrait is drawn.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const ASSETS = join(ROOT, 'assets');
const CACHE_FILE = join(ROOT, 'data-cache.json');
const REFRESH = process.argv.includes('--refresh');

const CONFIG = {
  username: 'AbdulrafayAwan-72427',
  name: 'Abdul Rafay Awan',
  subtitle: 'BS Artificial Intelligence · Riphah International University',
  location: 'Islamabad, Pakistan',
  about: [
    'BS Artificial Intelligence student @ Riphah International University, Islamabad',
    'Building CivicFix Pakistan — AI municipal complaint platform',
    'Building ChargeNear — EV charger booking for Islamabad–Rawalpindi',
    'ML projects with live demos: energy forecasting, bike demand, digit classifier',
    'Open to freelance work — portfolio below',
  ],
  stack: [
    ['C++', '#00599C', '#ffffff'],
    ['Python', '#3776AB', '#ffffff'],
    ['TypeScript', '#3178C6', '#ffffff'],
    ['React', '#149ECA', '#ffffff'],
    ['FastAPI', '#009688', '#ffffff'],
    ['scikit-learn', '#F7931E', '#1f2328'],
    ['SQLite', '#0F80CC', '#ffffff'],
    ['Supabase', '#3ECF8E', '#1f2328'],
  ],
  projects: [
    { repo: 'CivicFix-Pakistan', live: 'civicfix-pakistan.onrender.com' },
    { repo: 'ChargeNear-Pakistan', live: null },
    { repo: 'household-energy-forecast', live: 'household-energy-forecast.streamlit.app' },
    { repo: 'weather-aware-bike-rental', live: 'weather-aware-bike-rental.streamlit.app' },
  ],
  links: [
    { label: 'Portfolio', url: 'https://abdulrafayawan-portfolio.vercel.app', file: 'link-portfolio' },
    { label: 'GitHub', url: 'https://github.com/AbdulrafayAwan-72427', file: 'link-github' },
    { label: 'LinkedIn', url: 'https://www.linkedin.com/in/abdul-rafay-awan-pk/', file: 'link-linkedin' },
    { label: 'Email', url: 'mailto:abdur.rafay7373@gmail.com', file: 'link-email' },
    // Instagram intentionally omitted: handle not confirmed.
  ],
};

const THEMES = {
  dark: {
    bg: '#0d1117', border: '#30363d', text: '#e6edf3', muted: '#9198a1',
    levels: ['#161b22', '#0e4429', '#006d32', '#26a641', '#39d353'],
    accent: '#39d353', link: '#4493f8',
  },
  light: {
    bg: '#ffffff', border: '#d0d7de', text: '#1f2328', muted: '#59636e',
    levels: ['#ebedf0', '#9be9a8', '#40c463', '#30a14e', '#216e39'],
    accent: '#216e39', link: '#0969da',
  },
};

const LANG_COLORS = {
  'C++': '#f34b7d', C: '#555555', Python: '#3572A5', TypeScript: '#3178c6',
  JavaScript: '#f1e05a', HTML: '#e34c26', CSS: '#563d7c',
  'Jupyter Notebook': '#DA5B0B', Shell: '#89e051', Java: '#b07219',
  CMake: '#DA3434', Batchfile: '#C1F12E', PowerShell: '#012456',
  Dockerfile: '#384d54', Vue: '#41b883', PHP: '#4F5D95', Rust: '#dea584',
  Go: '#00ADD8', SCSS: '#c6538c', PLpgSQL: '#336791', Other: '#8b949e',
};
const FALLBACK_COLORS = ['#8250df', '#bf3989', '#9e6a03', '#116329', '#0550ae', '#953800'];

// ---------- deterministic pseudo-random (stable output between runs) ----------
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- data fetching ----------
async function gh(path) {
  const headers = { 'User-Agent': 'profile-readme-generator', Accept: 'application/vnd.github+json' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(`https://api.github.com${path}`, { headers });
  if (!res.ok) throw new Error(`GitHub API ${path} -> ${res.status}`);
  return res.json();
}

async function fetchContributions(username) {
  if (process.env.GITHUB_TOKEN) {
    const query = `query($login:String!){user(login:$login){contributionsCollection{
      contributionCalendar{totalContributions weeks{contributionDays{date contributionCount}}}}}}`;
    const res = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
        'Content-Type': 'application/json',
        'User-Agent': 'profile-readme-generator',
      },
      body: JSON.stringify({ query, variables: { login: username } }),
    });
    if (res.ok) {
      const json = await res.json();
      const cal = json?.data?.user?.contributionsCollection?.contributionCalendar;
      if (cal) {
        const days = cal.weeks.flatMap((w) =>
          w.contributionDays.map((d) => ({
            date: d.date,
            count: d.contributionCount,
            level: d.contributionCount === 0 ? 0 : d.contributionCount <= 2 ? 1
              : d.contributionCount <= 5 ? 2 : d.contributionCount <= 9 ? 3 : 4,
          })));
        return { total: cal.totalContributions, days };
      }
    }
    console.warn('GraphQL contributions failed, falling back to public page');
  }
  const res = await fetch(`https://github.com/users/${username}/contributions`, {
    headers: { 'User-Agent': 'Mozilla/5.0 (profile-readme-generator)' },
  });
  if (!res.ok) throw new Error(`contributions page -> ${res.status}`);
  const html = await res.text();
  const counts = {};
  for (const m of html.matchAll(/for="(contribution-day-component-[\d-]+)"[^>]*>([^<]+)</g)) {
    const text = m[2].trim();
    counts[m[1]] = text.startsWith('No contributions') ? 0
      : parseInt(text.replace(/,/g, ''), 10) || 0;
  }
  const days = [];
  for (const m of html.matchAll(/data-date="([\d-]+)" id="(contribution-day-component-[\d-]+)" data-level="(\d)"/g)) {
    days.push({ date: m[1], count: counts[m[2]] ?? 0, level: Number(m[3]) });
  }
  days.sort((a, b) => a.date.localeCompare(b.date));
  const totalMatch = html.match(/([\d,]+)\s+contributions?\s+in the last year/);
  const total = totalMatch ? parseInt(totalMatch[1].replace(/,/g, ''), 10)
    : days.reduce((s, d) => s + d.count, 0);
  return { total, days };
}

async function fetchData() {
  const u = CONFIG.username;
  const user = await gh(`/users/${u}`);
  const reposRaw = await gh(`/users/${u}/repos?per_page=100`);
  const repos = reposRaw.map((r) => ({
    name: r.name, description: r.description || '', language: r.language,
    stars: r.stargazers_count, fork: r.fork, url: r.html_url,
  }));
  const languages = {};
  for (const r of repos.filter((r) => !r.fork)) {
    try { languages[r.name] = await gh(`/repos/${u}/${r.name}/languages`); }
    catch { languages[r.name] = {}; }
  }
  let prs = null, issues = null;
  try { prs = (await gh(`/search/issues?q=author:${u}+type:pr`)).total_count; } catch { /* omit */ }
  try { issues = (await gh(`/search/issues?q=author:${u}+type:issue`)).total_count; } catch { /* omit */ }
  const contributions = await fetchContributions(u);
  return {
    fetchedAt: new Date().toISOString(),
    user: {
      name: user.name, publicRepos: user.public_repos,
      followers: user.followers, following: user.following,
    },
    repos, languages, prs, issues, contributions,
  };
}

async function loadData() {
  if (!REFRESH && existsSync(CACHE_FILE)) {
    console.log('Using cached data (pass --refresh to refetch)');
    return JSON.parse(readFileSync(CACHE_FILE, 'utf8'));
  }
  const data = await fetchData();
  writeFileSync(CACHE_FILE, JSON.stringify(data, null, 2));
  return data;
}

// ---------- derived stats ----------
function derive(data) {
  const own = data.repos.filter((r) => !r.fork);
  const totalStars = own.reduce((s, r) => s + r.stars, 0);

  const langBytes = {};
  for (const langs of Object.values(data.languages))
    for (const [lang, bytes] of Object.entries(langs))
      langBytes[lang] = (langBytes[lang] || 0) + bytes;
  const totalBytes = Object.values(langBytes).reduce((s, b) => s + b, 0);
  let langList = Object.entries(langBytes)
    .map(([name, bytes]) => ({ name, bytes, pct: (bytes / totalBytes) * 100 }))
    .sort((a, b) => b.bytes - a.bytes);
  if (langList.length > 7) {
    const rest = langList.slice(7);
    langList = langList.slice(0, 7);
    langList.push({
      name: 'Other',
      bytes: rest.reduce((s, l) => s + l.bytes, 0),
      pct: rest.reduce((s, l) => s + l.pct, 0),
    });
  }
  // allocate exactly 100 squares by largest remainder
  for (const l of langList) { l.squares = Math.floor(l.pct); l.rem = l.pct - l.squares; }
  let left = 100 - langList.reduce((s, l) => s + l.squares, 0);
  for (const l of [...langList].sort((a, b) => b.rem - a.rem)) {
    if (left <= 0) break;
    l.squares++; left--;
  }

  const days = data.contributions.days;
  let longest = 0, run = 0, longestEnd = -1;
  days.forEach((d, i) => {
    run = d.count > 0 ? run + 1 : 0;
    if (run > longest) { longest = run; longestEnd = i; }
  });
  const longestSet = new Set();
  for (let i = longestEnd; i > longestEnd - longest && i >= 0; i--) longestSet.add(days[i].date);
  let current = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].count > 0) current++;
    else if (i === days.length - 1) continue; // today may still be empty
    else break;
  }
  return { own, totalStars, langList, longest, current, longestSet };
}

// ---------- SVG helpers ----------
const LOOP = 10; // seconds per build/hold/clear cycle
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Negative delay puts the element at the right phase from t=0 and keeps
// the stagger identical on every loop iteration.
const delay = (sec) => `animation-delay:${(sec - LOOP).toFixed(2)}s`;

function cardCss(t) {
  return `
  text{font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;fill:${t.text}}
  .mono{font-family:'SF Mono',Consolas,'Liberation Mono',monospace}
  .muted{fill:${t.muted}} .accent{fill:${t.accent}} .link{fill:${t.link}}
  .sq{opacity:0;transform-box:fill-box;transform-origin:center;animation:sq ${LOOP}s ease-in-out infinite}
  @keyframes sq{0%{opacity:0;transform:scale(.3)}5%{opacity:1;transform:scale(1)}80%{opacity:1;transform:scale(1)}90%{opacity:0;transform:scale(.3)}100%{opacity:0}}
  .fade{opacity:0;animation:fade ${LOOP}s ease infinite}
  @keyframes fade{0%{opacity:0;transform:translateY(6px)}6%{opacity:1;transform:translateY(0)}80%{opacity:1;transform:translateY(0)}90%{opacity:0}100%{opacity:0}}
  .flick{animation:flick ${LOOP}s linear infinite}
  @keyframes flick{0%{opacity:.12}12%{opacity:.5}24%{opacity:.08}36%{opacity:.45}48%{opacity:.15}60%{opacity:.4}72%{opacity:.2}82%{opacity:.25}90%{opacity:0}100%{opacity:0}}
  .drop{opacity:0;transform-box:fill-box;transform-origin:center;animation:drop ${LOOP}s ease infinite}
  @keyframes drop{0%{opacity:0;transform:translateY(-26px)}6%{opacity:1;transform:translateY(0)}80%{opacity:1;transform:translateY(0)}90%{opacity:0}100%{opacity:0}}
  .flip{opacity:0;transform-box:fill-box;transform-origin:center;animation:flip ${LOOP}s ease infinite}
  @keyframes flip{0%{opacity:0;transform:rotateX(90deg)}7%{opacity:1;transform:rotateX(0deg)}80%{opacity:1;transform:rotateX(0deg)}90%{opacity:0}100%{opacity:0}}
  .pulse{animation:pulse ${LOOP}s ease-in-out infinite}
  @keyframes pulse{0%,55%{opacity:1}65%{opacity:.35}75%{opacity:1}85%{opacity:.35}92%,100%{opacity:0}}`;
}

function svgCard(t, w, h, body, extraCss = '') {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img">
<style>${cardCss(t)}${extraCss}</style>
<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="10" fill="${t.bg}" stroke="${t.border}"/>
${body}
</svg>
`;
}

const sq = (x, y, size, fill, cls = 'sq', d = 0, rx = 2) =>
  `<rect class="${cls}" style="${delay(d)}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${size}" height="${size}" rx="${rx}" fill="${fill}"/>`;

// 5x7 pixel font for the letters we need
const FONT = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
};

// ---------- portrait (40x40 grid of levels 0-4) ----------
function loadPortraitGrid() {
  const photoFile = join(ROOT, 'photo-grid.json');
  if (existsSync(photoFile)) {
    const grid = JSON.parse(readFileSync(photoFile, 'utf8'));
    if (Array.isArray(grid) && grid.length === 40 && grid.every((r) => r.length === 40)) return grid;
    console.warn('photo-grid.json is not 40x40, using placeholder');
  }
  // Placeholder: "AR" initials over faint random squares.
  const rand = mulberry32(72427);
  const grid = Array.from({ length: 40 }, () =>
    Array.from({ length: 40 }, () => (rand() < 0.08 ? 1 : 0)));
  const drawLetter = (ch, ox, oy, scale) => {
    FONT[ch].forEach((row, ry) => {
      [...row].forEach((c, rx) => {
        if (c !== '#') return;
        for (let dy = 0; dy < scale; dy++)
          for (let dx = 0; dx < scale; dx++)
            grid[oy + ry * scale + dy][ox + rx * scale + dx] = 3 + ((rx + ry) % 2);
      });
    });
  };
  drawLetter('A', 3, 9, 3);
  drawLetter('R', 21, 9, 3);
  return grid;
}

// ---------- card 1: header ----------
function headerCard(t) {
  const W = 830, H = 240;
  const rand = mulberry32(1234);
  let body = '';
  // portrait
  const grid = loadPortraitGrid();
  const px = 24, py = 20, cell = 4, gap = 1, pitch = cell + gap;
  for (let r = 0; r < 40; r++)
    for (let c = 0; c < 40; c++) {
      const lvl = grid[r][c];
      const d = (Math.abs(c - 20) + Math.abs(r - 20)) * 0.012 + rand() * 0.15;
      body += sq(px + c * pitch, py + r * pitch, cell, t.levels[lvl], 'sq', d, 1);
    }
  // name in squares, two lines, over a flickering random-square field
  const lines = ['ABDUL', 'RAFAY AWAN'];
  const nCell = 7, nGap = 2, nPitch = nCell + nGap, charW = 5 * nPitch - nGap, advance = charW + 14;
  const nx = 252;
  lines.forEach((line, li) => {
    const ny = 34 + li * 78;
    const fieldW = line.length * advance - 14;
    for (let r = 0; r < 7; r++)
      for (let cx = 0; cx < fieldW; cx += nPitch) {
        if (rand() < 0.45) continue;
        body += sq(nx + cx, ny + r * nPitch, nCell, t.levels[1 + Math.floor(rand() * 2)], 'flick', rand() * 3, 1.5);
      }
    [...line].forEach((ch, ci) => {
      FONT[ch].forEach((row, ry) => {
        [...row].forEach((c, rx) => {
          if (c !== '#') return;
          const d = 0.4 + li * 0.5 + ci * 0.09 + rx * 0.03 + ry * 0.02;
          body += sq(nx + ci * advance + rx * nPitch, ny + ry * nPitch, nCell,
            t.levels[3 + ((rx + ry) % 2)], 'sq', d, 1.5);
        });
      });
    });
  });
  body += `<text class="fade" style="${delay(1.6)}" x="${nx}" y="206" font-size="17" font-weight="600">${esc(CONFIG.subtitle)}</text>`;
  body += `<text class="fade muted" style="${delay(1.9)}" x="${nx}" y="228" font-size="14">${esc(CONFIG.location)} · @${CONFIG.username}</text>`;
  return svgCard(t, W, H, body);
}

// ---------- card 2: about (git log) ----------
function aboutCard(t) {
  const W = 830, H = 262;
  const hash = (s) => {
    let h = 0;
    for (const c of s) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0;
    return h.toString(16).padStart(7, '0').slice(0, 7);
  };
  let body = `<text class="mono muted fade" style="${delay(0.1)}" x="28" y="36" font-size="14">$ git log --oneline --graph</text>`;
  const x = 44, top = 62, rowH = 38;
  const lineLen = (CONFIG.about.length - 1) * rowH;
  body += `<line x1="${x}" y1="${top}" x2="${x}" y2="${top + lineLen}" stroke="${t.accent}" stroke-width="2"
    stroke-dasharray="${lineLen}" stroke-dashoffset="${lineLen}" class="branch"/>`;
  CONFIG.about.forEach((line, i) => {
    const y = top + i * rowH;
    const d = 0.5 + i * 0.45;
    body += sq(x - 5, y - 5, 10, t.levels[4], 'sq', d, 2);
    body += `<text class="mono fade" style="${delay(d + 0.15)}" x="${x + 22}" y="${y + 5}" font-size="13.5"><tspan class="accent">${hash(line)}</tspan><tspan>  ${esc(line)}</tspan></text>`;
  });
  const css = `.branch{animation:branch ${LOOP}s ease infinite}
  @keyframes branch{0%{stroke-dashoffset:${lineLen}}22%{stroke-dashoffset:0}80%{stroke-dashoffset:0}90%,100%{stroke-dashoffset:${lineLen}}}`;
  return svgCard(t, W, H, body, css);
}

// ---------- card 3: stack ----------
function stackCard(t) {
  const W = 830, H = 196;
  let body = `<text class="fade" style="${delay(0.1)}" x="28" y="38" font-size="19" font-weight="700">Tech Stack</text>`;
  const cols = 4, bw = 186, bh = 54, gx = 12, gy = 12, x0 = 24, y0 = 56;
  CONFIG.stack.forEach(([label, color, fg], i) => {
    const x = x0 + (i % cols) * (bw + gx);
    const y = y0 + Math.floor(i / cols) * (bh + gy);
    const d = 0.3 + i * 0.22;
    let deco = '';
    for (let s = 0; s < 4; s++)
      deco += `<rect x="${x + 14 + s * 13}" y="${y + bh - 16}" width="9" height="9" rx="2" fill="${fg}" opacity="${0.25 + s * 0.2}"/>`;
    body += `<g class="flip" style="${delay(d)}">
      <rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="9" fill="${color}"/>
      <text x="${x + 14}" y="${y + 26}" font-size="16.5" font-weight="700" fill="${fg}">${esc(label)}</text>${deco}</g>`;
  });
  return svgCard(t, W, H, body);
}

// ---------- card 4: stats towers ----------
function statsCard(t, data, derived) {
  const W = 830, H = 262;
  const stats = [
    ['Public repos', data.user.publicRepos],
    ['Total stars', derived.totalStars],
    ['Followers', data.user.followers],
    ['Following', data.user.following],
  ];
  if (data.prs !== null) stats.push(['Pull requests', data.prs]);
  if (data.issues !== null) stats.push(['Issues', data.issues]);
  const maxVal = Math.max(...stats.map((s) => s[1]), 1);
  const maxBlocks = 9, block = 12, bgap = 2.5, baseY = 208;
  let body = `<text class="fade" style="${delay(0.1)}" x="28" y="38" font-size="19" font-weight="700">GitHub Stats</text>`;
  const colW = (W - 48) / stats.length;
  stats.forEach(([label, value], i) => {
    const cx = 24 + colW * i + colW / 2;
    const blocks = value === 0 ? 0 : Math.max(1, Math.round((value / maxVal) * maxBlocks));
    for (let b = 0; b < blocks; b++) {
      const y = baseY - (b + 1) * (block + bgap);
      const lvl = 1 + Math.min(3, Math.floor((b / maxBlocks) * 4));
      body += sq(cx - block / 2, y, block, t.levels[lvl], 'drop', 0.3 + i * 0.15 + b * 0.09, 2.5);
    }
    if (blocks === 0)
      body += `<rect x="${cx - block / 2}" y="${baseY - block}" width="${block}" height="${block}" rx="2.5" fill="none" stroke="${t.border}" stroke-dasharray="3 3"/>`;
    const numY = baseY - blocks * (block + bgap) - 12;
    body += `<text class="fade" style="${delay(0.5 + i * 0.15)}" x="${cx}" y="${numY}" font-size="21" font-weight="700" text-anchor="middle">${value}</text>`;
    body += `<text class="fade muted" style="${delay(0.6 + i * 0.15)}" x="${cx}" y="${baseY + 24}" font-size="13.5" text-anchor="middle">${esc(label)}</text>`;
  });
  body += `<line x1="24" y1="${baseY + 4}" x2="${W - 24}" y2="${baseY + 4}" stroke="${t.border}"/>`;
  return svgCard(t, W, H, body);
}

// ---------- card 5: languages (100 squares = 100%) ----------
function languagesCard(t, derived) {
  const W = 830, H = 264;
  let body = `<text class="fade" style="${delay(0.1)}" x="28" y="38" font-size="19" font-weight="700">Languages</text>`;
  body += `<text class="fade muted" style="${delay(0.25)}" x="150" y="38" font-size="13.5">100 squares = 100% of code by bytes</text>`;
  const cell = 16, gap = 3, pitch = cell + gap, x0 = 28, y0 = 56;
  const cells = [];
  derived.langList.forEach((l, li) => {
    const color = LANG_COLORS[l.name] || FALLBACK_COLORS[li % FALLBACK_COLORS.length];
    for (let s = 0; s < l.squares; s++) cells.push(color);
  });
  while (cells.length < 100) cells.push(t.levels[0]);
  cells.slice(0, 100).forEach((color, i) => {
    const x = x0 + (i % 10) * pitch;
    const y = y0 + Math.floor(i / 10) * pitch;
    body += sq(x, y, cell, color, 'sq', 0.3 + i * 0.018, 3);
  });
  // legend
  const lx = x0 + 10 * pitch + 36;
  derived.langList.forEach((l, i) => {
    const y = y0 + 6 + i * 26;
    const color = LANG_COLORS[l.name] || FALLBACK_COLORS[i % FALLBACK_COLORS.length];
    const d = 0.8 + i * 0.18;
    body += sq(lx, y - 11, 13, color, 'sq', d, 3);
    body += `<text class="fade" style="${delay(d + 0.1)}" x="${lx + 22}" y="${y}" font-size="15">${esc(l.name)} <tspan class="muted">${l.pct.toFixed(1)}%</tspan></text>`;
  });
  return svgCard(t, W, H, body);
}

// ---------- card 6: contribution streak ----------
function streakCard(t, data, derived) {
  const W = 830, H = 248;
  const days = data.contributions.days;
  // build week columns (Sunday-start, like GitHub)
  const first = new Date(days[0].date + 'T00:00:00Z');
  const startSunday = new Date(first);
  startSunday.setUTCDate(first.getUTCDate() - first.getUTCDay());
  const byDate = new Map(days.map((d) => [d.date, d]));
  const weeks = [];
  for (let w = 0; ; w++) {
    const col = [];
    let any = false;
    for (let r = 0; r < 7; r++) {
      const dt = new Date(startSunday);
      dt.setUTCDate(startSunday.getUTCDate() + w * 7 + r);
      const key = dt.toISOString().slice(0, 10);
      const day = byDate.get(key);
      if (day) any = true;
      col.push(day ? { ...day, key } : null);
    }
    if (!any && w > 0) break;
    weeks.push(col);
    if (w > 60) break;
  }
  const cell = 11, gap = 3, pitch = cell + gap;
  const gridW = weeks.length * pitch - gap;
  const x0 = Math.max(24, (W - gridW) / 2), y0 = 78;
  let body = `<text class="fade" style="${delay(0.1)}" x="28" y="38" font-size="19" font-weight="700">Contributions</text>`;
  body += `<text class="fade muted" style="${delay(0.25)}" x="28" y="60" font-size="14">${data.contributions.total} contributions in the last year · Longest streak: ${derived.longest} day${derived.longest === 1 ? '' : 's'} · Current streak: ${derived.current} day${derived.current === 1 ? '' : 's'}</text>`;
  const streakOrder = [...derived.longestSet].sort();
  weeks.forEach((col, wi) => {
    col.forEach((day, ri) => {
      if (!day) return;
      const x = x0 + wi * pitch, y = y0 + ri * pitch;
      const inStreak = derived.longestSet.has(day.key);
      const d = 0.3 + wi * 0.03 + ri * 0.015;
      body += sq(x, y, cell, t.levels[day.level], 'sq', d, 2.5);
      if (inStreak) {
        const sd = 2.6 + streakOrder.indexOf(day.key) * 0.35;
        body += `<rect class="pulse" style="${delay(sd)}" x="${x - 1.5}" y="${y - 1.5}" width="${cell + 3}" height="${cell + 3}" rx="3.5" fill="none" stroke="${t.accent}" stroke-width="1.8" opacity="0"/>`;
      }
    });
  });
  const ly = y0 + 7 * pitch + 22;
  body += `<text class="fade muted" style="${delay(1.2)}" x="${x0}" y="${ly}" font-size="12.5">Less</text>`;
  t.levels.forEach((c, i) => {
    body += sq(x0 + 38 + i * (cell + 3), ly - 10, cell, c, 'sq', 1.3 + i * 0.1, 2.5);
  });
  body += `<text class="fade muted" style="${delay(1.2)}" x="${x0 + 38 + 5 * (cell + 3) + 6}" y="${ly}" font-size="12.5">More</text>`;
  body += `<text class="fade muted" style="${delay(1.4)}" x="${W - 28}" y="${ly}" font-size="12.5" text-anchor="end">outlined = longest streak</text>`;
  return svgCard(t, W, H, body);
}

// ---------- card 7: project cards (separate files so each can be a link) ----------
function wrapText(text, maxChars, maxLines) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    if ((line + ' ' + w).trim().length > maxChars) { lines.push(line.trim()); line = w; }
    else line += ' ' + w;
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines && line.trim()) lines.push(line.trim());
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length)
    lines[maxLines - 1] = lines[maxLines - 1].replace(/\.?$/, '…');
  return lines;
}

function projectCard(t, repo, live, idx) {
  const W = 410, H = 152;
  let body = '';
  for (let s = 0; s < 8; s++)
    body += sq(20 + s * 15, 18, 10, t.levels[1 + (s % 4)], 'sq', 0.2 + idx * 0.15 + s * 0.07, 2.5);
  body += `<text class="fade link" style="${delay(0.4 + idx * 0.15)}" x="20" y="56" font-size="18" font-weight="700">${esc(repo.name)}</text>`;
  wrapText(repo.description || '', 54, 2).forEach((line, i) => {
    body += `<text class="fade muted" style="${delay(0.55 + idx * 0.15 + i * 0.12)}" x="20" y="${80 + i * 19}" font-size="13.5">${esc(line)}</text>`;
  });
  const langColor = LANG_COLORS[repo.language] || '#8b949e';
  let meta = `<circle cx="26" cy="${H - 24}" r="6" fill="${langColor}"/>`;
  meta += `<text class="fade" style="${delay(0.8 + idx * 0.15)}" x="38" y="${H - 19}" font-size="13">${esc(repo.language || '')}</text>`;
  meta += `<text class="fade muted" style="${delay(0.9 + idx * 0.15)}" x="168" y="${H - 19}" font-size="13">★ ${repo.stars}</text>`;
  if (live)
    meta += `<text class="fade accent" style="${delay(1.0 + idx * 0.15)}" x="20" y="120" font-size="12.5">live: ${esc(live)}</text>`;
  body += meta;
  return svgCard(t, W, H, body);
}

// ---------- card 8: link buttons (separate files so each can be a link) ----------
function linkButton(t, label, idx) {
  const W = 210, H = 48;
  let body = '';
  for (let r = 0; r < 2; r++)
    for (let c = 0; c < 2; c++)
      body += sq(16 + c * 13, 12 + r * 13, 10, t.levels[2 + ((r + c) % 3)], 'sq', 0.2 + idx * 0.15 + (r * 2 + c) * 0.08, 2.5);
  body += `<text class="fade" style="${delay(0.5 + idx * 0.15)}" x="56" y="30" font-size="16" font-weight="600">${esc(label)}</text>`;
  return svgCard(t, W, H, body);
}

// ---------- card 9: footer ----------
function footerCard(t) {
  const W = 830, H = 96;
  let body = `<text class="mono fade" style="${delay(0.1)}" x="28" y="38" font-size="15"><tspan class="accent">$</tspan><tspan> git push origin main</tspan></text>`;
  const n = 44, cell = 13, gap = 4, pitch = cell + gap, x0 = 28, y = 54;
  for (let i = 0; i < n; i++)
    body += sq(x0 + i * pitch, y, cell, t.levels[1 + Math.min(3, Math.floor((i / n) * 4))], 'sq', 0.6 + i * 0.045, 3);
  body += `<text class="mono fade accent" style="${delay(2.9)}" x="${W - 28}" y="38" font-size="15" text-anchor="end">Everything up-to-date</text>`;
  return svgCard(t, W, H, body);
}

// ---------- README ----------
function picture(name, width, alt) {
  return `<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/${name}-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="assets/${name}-light.svg">
  <img alt="${alt}" src="assets/${name}-dark.svg" width="${width}">
</picture>`;
}

function readme(data) {
  const projCells = CONFIG.projects.map((p) => {
    const repo = data.repos.find((r) => r.name === p.repo);
    const file = `project-${p.repo.toLowerCase()}`;
    return `<td><a href="${repo.url}">${picture(file, 410, p.repo)}</a></td>`;
  });
  const linkWidth = CONFIG.links.length > 3 ? 200 : 210;
  const linkImgs = CONFIG.links
    .map((l) => `<a href="${l.url}">${picture(l.file, linkWidth, l.label)}</a>`)
    .join('\n');
  return `<!-- Animated contribution-squares profile README.
     Generated by generate.mjs; a GitHub Action refreshes the cards daily
     with real GitHub data. Do not edit the SVGs by hand. -->

<p align="center">
${picture('header', 830, CONFIG.name)}
</p>

<p align="center">
${picture('about', 830, 'About')}
</p>

<p align="center">
${picture('stack', 830, 'Tech stack')}
</p>

<p align="center">
${picture('stats', 830, 'GitHub stats')}
</p>

<p align="center">
${picture('languages', 830, 'Languages')}
</p>

<p align="center">
${picture('streak', 830, 'Contribution streak')}
</p>

<table align="center">
<tr>
${projCells[0]}
${projCells[1]}
</tr>
<tr>
${projCells[2]}
${projCells[3]}
</tr>
</table>

<p align="center">
${linkImgs}
</p>

<p align="center">
${picture('footer', 830, 'git push origin main — everything up-to-date')}
</p>
`;
}

// ---------- main ----------
async function main() {
  mkdirSync(ASSETS, { recursive: true });
  const data = await loadData();
  const derived = derive(data);
  console.log(`Data fetched at ${data.fetchedAt}`);
  console.log(`Repos: ${data.user.publicRepos} public, stars: ${derived.totalStars}, ` +
    `followers: ${data.user.followers}, following: ${data.user.following}, ` +
    `PRs: ${data.prs}, issues: ${data.issues}`);
  console.log('Languages:', derived.langList.map((l) => `${l.name} ${l.pct.toFixed(1)}% (${l.squares} sq)`).join(', '));
  console.log(`Contributions: ${data.contributions.total} total, longest streak ${derived.longest}d, current ${derived.current}d`);

  for (const [themeName, t] of Object.entries(THEMES)) {
    const write = (name, svg) => writeFileSync(join(ASSETS, `${name}-${themeName}.svg`), svg);
    write('header', headerCard(t));
    write('about', aboutCard(t));
    write('stack', stackCard(t));
    write('stats', statsCard(t, data, derived));
    write('languages', languagesCard(t, derived));
    write('streak', streakCard(t, data, derived));
    CONFIG.projects.forEach((p, i) => {
      const repo = data.repos.find((r) => r.name === p.repo);
      if (!repo) throw new Error(`Project repo not found in API data: ${p.repo}`);
      write(`project-${p.repo.toLowerCase()}`, projectCard(t, repo, p.live, i));
    });
    CONFIG.links.forEach((l, i) => write(l.file, linkButton(t, l.label, i)));
    write('footer', footerCard(t));
  }
  writeFileSync(join(ROOT, 'README.md'), readme(data));
  console.log('Generated assets/*.svg (dark + light) and README.md');
}

main().catch((err) => { console.error(err); process.exit(1); });
