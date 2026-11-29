// Renders Google Play store assets + legacy launcher icons with a headless Chromium (Edge or Chrome).
//   npm i --no-save playwright-core   (or have it somewhere on NODE_PATH)
//   node tools/store-assets.mjs            (needs `npm run preview` running on :4173 for screenshots)
// Output: store/ (icon, feature graphic, screenshots) and android/app/src/main/res/mipmap-*/ic_launcher*.png
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(process.env.PW_FROM || import.meta.url);
const { chromium } = require('playwright-core');
const BROWSER = process.env.BROWSER_PATH || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome'].find((p) => fs.existsSync(p));
const BASE = process.env.PREVIEW_URL || 'http://localhost:4173';
const out = path.join(root, 'store');
fs.mkdirSync(path.join(out, 'screenshots'), { recursive: true });
const font = (f) => `url("data:font/woff2;base64,${fs.readFileSync(path.join(root, 'frontend/public/fonts', f)).toString('base64')}")`;
const FONTS = `@font-face{font-family:Barlow;font-weight:800;src:${font('barlow-condensed-latin-800-normal.woff2')}}
@font-face{font-family:Barlow;font-weight:600;src:${font('barlow-condensed-latin-600-normal.woff2')}}
@font-face{font-family:Inter;font-weight:600;src:${font('inter-latin-600-normal.woff2')}}`;

// ---------- the TrussLab mark (same geometry as the adaptive icon vectors) ----------
const TRUSS = 'M24,66 L34,42 L44,66 L54,42 L64,66 L74,42 L84,66 M34,42 L74,42 M24,66 L84,66';
const JOINTS = [[24, 66], [44, 66], [64, 66], [84, 66], [34, 42], [54, 42], [74, 42]];
const mark = (shadow = true) => `${shadow ? `<path d="M24,68 L34,44 L44,68 L54,44 L64,68 L74,44 L84,68 M34,44 L74,44 M24,68 L84,68" stroke="rgba(0,0,0,.22)" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
  <path d="${TRUSS}" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M19,74 L89,74" stroke="#ff7a1a" stroke-width="5" stroke-linecap="round"/>
  ${JOINTS.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.4" fill="#ffc93c"/>`).join('')}`;
const grid = [18, 30, 42, 54, 66, 78, 90].map((v) => `M0,${v}H108M${v},0V108`).join('');
const iconSvg = (shape) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108" width="100%" height="100%">
  <defs><clipPath id="c">${shape === 'round' ? '<circle cx="54" cy="54" r="54"/>' : shape === 'rounded' ? '<rect width="108" height="108" rx="20"/>' : '<rect width="108" height="108"/>'}</clipPath>
  <linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#119152"/><stop offset=".5" stop-color="#0e8247"/><stop offset=".5" stop-color="#0b6b3a"/><stop offset="1" stop-color="#095a31"/></linearGradient></defs>
  <g clip-path="url(#c)"><rect width="108" height="108" fill="url(#g)"/><path d="${grid}" stroke="rgba(255,255,255,.08)" stroke-width=".6"/>
  <g transform="translate(54 56) scale(${shape === 'full' ? 1.18 : 1.05}) translate(-54 -56)">${mark()}</g></g></svg>`;

const browser = await chromium.launch({ executablePath: BROWSER, headless: true });
async function renderHtml(html, w, h, file) {
  const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await p.setContent(`<!doctype html><html><head><style>${FONTS} html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden;background:transparent}</style></head><body>${html}</body></html>`);
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: file, omitBackground: true });
  await p.close();
}

// ---------- icons ----------
await renderHtml(iconSvg('full'), 512, 512, path.join(out, 'icon-512.png')); // Play applies its own mask
const DENS = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
for (const [d, px] of Object.entries(DENS)) {
  const dir = path.join(root, 'android/app/src/main/res', `mipmap-${d}`);
  if (!fs.existsSync(dir)) continue;
  await renderHtml(iconSvg('rounded'), px, px, path.join(dir, 'ic_launcher.png'));
  await renderHtml(iconSvg('round'), px, px, path.join(dir, 'ic_launcher_round.png'));
}
console.log('icons ✓');

// ---------- feature graphic 1024 × 500 ----------
const bridge = (() => {
  // a long Warren truss crossing a canyon, drawn in the game's style
  const x0 = 650, x1 = 1010, y = 372, top = 296, n = 5, w = (x1 - x0) / n;
  let m = `M${x0},${y}H${x1}M${x0 + w / 2},${top}H${x1 - w / 2}`;
  for (let i = 0; i < n; i++) m += `M${x0 + i * w},${y}L${x0 + i * w + w / 2},${top}L${x0 + (i + 1) * w},${y}`;
  const j = []; for (let i = 0; i <= n; i++) j.push([x0 + i * w, y]); for (let i = 0; i < n; i++) j.push([x0 + i * w + w / 2, top]);
  const col = (i) => ['#4f9dff', '#ff5a4e', '#ff5a4e', '#4f9dff'][i % 4];
  let colored = '';
  for (let i = 0; i < n; i++) colored += `<path d="M${x0 + i * w},${y}L${x0 + i * w + w / 2},${top}" stroke="${col(i)}" stroke-width="7" stroke-linecap="round"/><path d="M${x0 + i * w + w / 2},${top}L${x0 + (i + 1) * w},${y}" stroke="${col(i + 1)}" stroke-width="7" stroke-linecap="round"/>`;
  return `<path d="${m}" stroke="#0d1117" stroke-width="13" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity=".5"/>
    <path d="M${x0},${y}H${x1}" stroke="#4f9dff" stroke-width="8" stroke-linecap="round"/><path d="M${x0 + w / 2},${top}H${x1 - w / 2}" stroke="#ff5a4e" stroke-width="8" stroke-linecap="round"/>${colored}
    <path d="M${x0 - 20},${y + 10}H${x1 + 30}" stroke="#ff7a1a" stroke-width="7" stroke-linecap="round"/>
    ${j.map(([a, b]) => `<circle cx="${a}" cy="${b}" r="6" fill="#ffc93c" stroke="#0d1117" stroke-width="2"/>`).join('')}
    <g transform="translate(760 340)"><rect x="0" y="0" width="74" height="30" rx="4" fill="#f4f6f8"/><rect x="74" y="8" width="28" height="22" rx="4" fill="#ff7a1a"/><rect x="80" y="11" width="14" height="9" rx="2" fill="#9fd8ff"/>
      <circle cx="18" cy="34" r="8" fill="#0d1117" stroke="#555" stroke-width="3"/><circle cx="84" cy="34" r="8" fill="#0d1117" stroke="#555" stroke-width="3"/></g>`;
})();
await renderHtml(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="500" viewBox="0 0 1024 500">
  <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff9d6e"/><stop offset=".65" stop-color="#ffd9a8"/></linearGradient>
  <linearGradient id="dark" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#0d1117" stop-opacity=".92"/><stop offset=".5" stop-color="#0d1117" stop-opacity=".6"/><stop offset=".62" stop-color="#0d1117" stop-opacity="0"/></linearGradient>
  <linearGradient id="water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f8fd8"/><stop offset="1" stop-color="#174d80"/></linearGradient></defs>
  <rect width="1024" height="500" fill="url(#sky)"/><circle cx="880" cy="110" r="46" fill="#fff3d6" opacity=".85"/>
  <path d="M0,300 C120,250 220,280 330,240 S560,230 700,250 S900,210 1024,240 V500 H0Z" fill="#c9714f" opacity=".55"/>
  <path d="M0,380 L650,372 L632,500 H0Z" fill="#8a4a32"/><path d="M1010,372 L1024,370 V500 H1016Z" fill="#8a4a32"/>
  <rect x="632" y="446" width="384" height="54" fill="url(#water)"/>
  ${bridge}
  <rect width="1024" height="500" fill="url(#dark)"/>
  <g transform="translate(56 70)"><rect width="84" height="84" rx="18" fill="#0b6b3a"/><rect x="4" y="4" width="76" height="76" rx="15" fill="none" stroke="#fff" stroke-width="3"/>
    <g transform="translate(-12 -14) scale(1)"><g transform="translate(54 56) scale(.82) translate(-54 -56)">${mark(false)}</g></g></g>
  <text x="56" y="250" font-family="Barlow" font-weight="800" font-size="112" letter-spacing="6" fill="#fff">TRUSS<tspan fill="#ffc93c">LAB</tspan></text>
  <text x="60" y="300" font-family="Barlow" font-weight="800" font-size="30" letter-spacing="3" fill="#ff9a3c">REAL ENGINEERING. REAL COLLAPSE.</text>
  <text x="60" y="346" font-family="Inter" font-weight="600" font-size="22" fill="#e8edf3">Build bridges. Test them with real physics.</text>
  <text x="60" y="378" font-family="Inter" font-weight="600" font-size="22" fill="#e8edf3">Watch them stand, or fall.</text>
</svg>`, 1024, 500, path.join(out, 'feature-graphic-1024x500.png'));
console.log('feature graphic ✓');

// ---------- screenshots from the real game ----------
const { LEVELS } = require(path.join(root, 'shared/levels.js'));
const L = (id) => LEVELS.find((l) => l.id === id);
const seed = () => {
  const stars = {}, best = {}, designs = {};
  designs['3-3'] = L('3-3').solution;
  ['1-1', '1-2', '1-3', '1-4', '2-1', '2-2', '2-3', '3-1'].forEach((id, i) => { stars[id] = i % 3 === 2 ? 2 : 3; best[id] = { cost: L(id).stars[1] * 0.97, design: L(id).solution, at: Date.now() }; designs[id] = L(id).solution; });
  return JSON.stringify({ v: 1, stars, best, designs, ach: { first: 1, w0: 1, buckle: 1, lean: 1, mechanism: 1, calc5: 1 }, calc: { c1: true, c2: true, c3: true, c4: true, c5: true }, skips: {}, stats: { tests: 40, collapses: 12 },
    settings: { music: 0, sfx: 0, labels: false, exaggerate: 30, reduced: false, voice: false }, player: null, seenHelp: true, seenZoomTip: true });
};
const HIDE = '#t-online,.title-foot{visibility:hidden!important}';

async function shoot(vw, vh, dpr, tag, shots) {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: dpr, hasTouch: true, isMobile: vw < 900 });
  await ctx.addInitScript((s) => { localStorage.setItem('trusslab.v1', s); }, seed());
  const p = await ctx.newPage();
  await p.goto(BASE + '/', { waitUntil: 'load' });
  await p.addStyleTag({ content: HIDE });
  await p.waitForTimeout(1500);
  const G = (fn, arg) => p.evaluate(fn, arg);
  for (const s of shots) {
    await s.run(p, G);
    await p.screenshot({ path: path.join(out, 'screenshots', `${tag}-${s.name}.png`) });
    console.log(`  ${tag}-${s.name}`);
  }
  await ctx.close();
}
const start = (id) => async (p, G) => {
  await G((id) => { const g = TL._g; if (!document.getElementById('modal').hidden) g.closeModal(); g.startLevel(TL.levels.LEVELS.find((l) => l.id === id)); }, id);
  await p.waitForTimeout(700);
  await G(() => { const b = document.getElementById('p-brief-x'); if (b && !document.getElementById('p-brief').hidden) b.click(); if (!document.getElementById('modal').hidden) TL._g.closeModal(); });
  await p.waitForTimeout(500);
};
const SHOTS = [
  { name: '1-title', run: async (p) => { await p.waitForTimeout(800); } },
  { name: '2-build', run: start('3-3') },
  { name: '3-test', run: async (p, G) => { await start('2-3')(p, G); await G(() => TL._g.runTest()); await p.waitForTimeout(2600); } },
  { name: '4-collapse', run: async (p, G) => {
      // Failure File 4-2 (Quebec 1907) ships with its historically flawed design: run it and catch the collapse
      await G(() => { TL._g.stopTest(); });
      await start('4-2')(p, G);
      await G(() => TL._g.runTest());
      await p.waitForFunction(() => TL._g.app.collapse, null, { timeout: 30000 }).catch(() => {});
      await p.waitForTimeout(1300);
      await G(() => { if (!document.getElementById('modal').hidden) TL._g.closeModal(); });
    } },
  { name: '5-win', run: async (p, G) => { await G(() => { TL._g.closeModal(); TL._g.stopTest(); }); await start('1-4')(p, G); await G(() => TL._g.runTest()); await p.waitForFunction(() => !document.getElementById('modal').hidden, null, { timeout: 30000 }); await p.waitForTimeout(1800); } },
  { name: '6-map', run: async (p, G) => { await G(() => { TL._g.closeModal(); TL._g.stopTest(); TL._g.app.mapWorld = 1; TL._g.go('map'); }); await p.waitForTimeout(900); } },
  { name: '7-calc', run: async (p, G) => { await G(() => TL._g.go('calclist')); await p.waitForTimeout(400); await G(() => { const c = document.querySelector('#calc-grid button, #calc-grid .ccard'); if (c) c.click(); }); await p.waitForTimeout(900); } },
  { name: '8-achievements', run: async (p, G) => { await G(() => TL._g.go('ach')); await p.waitForTimeout(900); } }
];
await shoot(360, 640, 3, 'phone', SHOTS);          // 1080 × 1920
await shoot(640, 360, 3, 'phone-land', SHOTS);     // 1920 × 1080
await shoot(960, 600, 2, 'tablet7', SHOTS);        // 1920 × 1200
await shoot(1280, 800, 2, 'tablet10', SHOTS);      // 2560 × 1600

// ---------- captioned phone screenshots for the listing ----------
const CAP = { '1-title': ['Real engineering.', 'Real collapse.'], '2-build': ['Design truss bridges', 'with steel, timber & cables'], '3-test': ['See every force', 'tension in blue, compression in red'],
  '4-collapse': ['Watch weak designs fail', 'buckling, snapping, folding'], '5-win': ['Learn real lessons', 'from a structural engineer'], '6-map': ['15 crossings in 4 worlds', 'from creeks to canyons'],
  '7-calc': ['12 Calc Challenges', 'method of joints & sections'], '8-achievements': ['12 achievements', 'and global leaderboards'] };
fs.mkdirSync(path.join(out, 'listing'), { recursive: true });
for (const [k, [a, b]] of Object.entries(CAP)) {
  const img = fs.readFileSync(path.join(out, 'screenshots', `phone-${k}.png`)).toString('base64');
  await renderHtml(`<div style="width:1080px;height:1920px;background:linear-gradient(180deg,#0e8247,#0b6b3a 30%,#0d1117 30.1%);display:flex;flex-direction:column;align-items:center;font-family:Barlow">
    <div style="height:400px;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;color:#fff">
      <div style="font-weight:800;font-size:96px;letter-spacing:3px;text-transform:uppercase;line-height:1">${a}</div>
      <div style="font-family:Inter;font-weight:600;font-size:44px;color:#ffc93c;margin-top:18px">${b}</div></div>
    <div style="width:840px;height:1493px;border-radius:44px;overflow:hidden;border:10px solid #1d2531;box-shadow:0 30px 80px rgba(0,0,0,.6);background:url(data:image/png;base64,${img}) center/cover"></div>
  </div>`, 1080, 1920, path.join(out, 'listing', `phone-${k}.png`));
}
console.log('captioned screenshots ✓');
await browser.close();
