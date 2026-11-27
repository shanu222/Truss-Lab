// TrussLab frontend build (no dependencies) → frontend/dist (deploy to Vercel)
// Env (build time, all optional):
//   API_URL   public URL of the Railway API, e.g. https://trusslab-api.up.railway.app  (empty = offline mode)
//   SITE_URL  public URL of this site, for canonical/Open Graph tags + sitemap
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const shared = path.join(here, '..', 'shared');
const clean = (v) => (v || '').trim().replace(/\/+$/, '');
const API_URL = clean(process.env.API_URL), SITE_URL = clean(process.env.SITE_URL);
for (const [k, v] of [['API_URL', API_URL], ['SITE_URL', SITE_URL]]) {
  if (v && !/^https?:\/\/[a-z0-9.-]+(:\d+)?(\/.*)?$/i.test(v)) { console.error(`${k} is not a valid URL: ${v}`); process.exit(1); }
}
const apiOrigin = API_URL ? new URL(API_URL).origin : '';

const resolve = (f) => {
  const local = path.join(here, f);
  if (fs.existsSync(local)) return local;
  const sh = path.join(shared, path.basename(f));
  if (fs.existsSync(sh)) return sh;
  console.error(`Missing file referenced in index.html: ${f}`); process.exit(1);
};
const html = fs.readFileSync(path.join(here, 'index.html'), 'utf8');
const css = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => fs.readFileSync(resolve(m[1]), 'utf8')).join('\n');
const js = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => `/* ${m[1]} */\n` + fs.readFileSync(resolve(m[1]), 'utf8')).join('\n;\n');
const hash = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 10);

const csp = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "font-src 'self'",
  `connect-src 'self'${apiOrigin ? ' ' + apiOrigin : ''}`, "media-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'"
].join('; ');
const meta = [
  `<meta http-equiv="Content-Security-Policy" content="${csp}">`,
  `<meta name="api-url" content="${API_URL}">`
];
const siteMeta = SITE_URL ? [
  `<link rel="canonical" href="${SITE_URL}/">`, `<meta property="og:type" content="website">`, `<meta property="og:url" content="${SITE_URL}/">`,
  `<meta property="og:image" content="${SITE_URL}/og.png">`, `<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">`,
  `<meta name="twitter:card" content="summary_large_image">`, `<meta name="twitter:image" content="${SITE_URL}/og.png">`
] : [];

const dist = path.join(here, 'dist');
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
const cssName = `assets/trusslab.${hash(css)}.css`, jsName = `assets/trusslab.${hash(js)}.js`;
fs.writeFileSync(path.join(dist, cssName), css);
fs.writeFileSync(path.join(dist, jsName), js);
const page = html
  .replace(/\s*<link rel="stylesheet" href="[^"]+">/g, '')
  .replace(/\s*<script src="[^"]+"><\/script>/g, '')
  .replace('<!--CSP-->', () => meta.join('\n  '))
  .replace('<!--SITE_META-->', () => siteMeta.join('\n  '))
  .replace('</head>', `  <link rel="stylesheet" href="/${cssName}">\n</head>`)
  .replace('</body>', `<script src="/${jsName}" defer></script>\n</body>`);
fs.writeFileSync(path.join(dist, 'index.html'), page);
fs.cpSync(path.join(here, 'public'), dist, { recursive: true });
fs.writeFileSync(path.join(dist, '404.html'), `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Not found | TrussLab</title><link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="/${cssName}"></head><body style="overflow:auto"><main class="notfound"><h1>404</h1><p>This road doesn’t go anywhere.</p><a class="btnlink" href="/">Back to TrussLab</a></main></body></html>`);
fs.writeFileSync(path.join(dist, 'robots.txt'), `User-agent: *\nAllow: /\n${SITE_URL ? `Sitemap: ${SITE_URL}/sitemap.xml\n` : ''}`);
if (SITE_URL) fs.writeFileSync(path.join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${SITE_URL}/</loc></url></urlset>\n`);
const kb = (f) => (fs.statSync(f).size / 1024).toFixed(1) + ' KB';
console.log(`frontend/dist/${jsName} ${kb(path.join(dist, jsName))}, css ${kb(path.join(dist, cssName))}`);
console.log(`API_URL: ${API_URL || '(none: offline mode)'}  SITE_URL: ${SITE_URL || '(none)'}`);

// ---- standalone single file (offline mode) for previews / embedding elsewhere ----
const inlineFonts = (c) => c.replace(/url\("\/fonts\/([^"]+)"\)/g, (_, f) => `url("data:font/woff2;base64,${fs.readFileSync(path.join(here, 'public', 'fonts', f)).toString('base64')}")`);
const standalone = html
  .replace(/\s*<link rel="stylesheet" href="[^"]+">/g, '')
  .replace(/\s*<link rel="preload"[^>]+>/, '')
  .replace(/\s*<script src="[^"]+"><\/script>/g, '')
  .replace('<!--CSP-->', '<meta name="api-url" content="">')
  .replace('<!--SITE_META-->', '')
  .replace('<link rel="icon" href="/favicon.svg" type="image/svg+xml">', () => `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(fs.readFileSync(path.join(here, 'public', 'favicon.svg'), 'utf8'))}">`)
  .replace('</head>', () => `  <style>\n${inlineFonts(css)}</style>\n</head>`)
  .replace('</body>', () => `<script>\n${js.replace(/<\/script/gi, '<\\/script')}</script>\n</body>`);
fs.mkdirSync(path.join(here, 'standalone'), { recursive: true });
fs.writeFileSync(path.join(here, 'standalone', 'trusslab.html'), standalone);
console.log(`frontend/standalone/trusslab.html ${kb(path.join(here, 'standalone', 'trusslab.html'))} (offline mode)`);
