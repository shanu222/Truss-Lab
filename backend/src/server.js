'use strict';
/* TrussLab API (Railway). Zero-framework Node HTTP server.
 * Every leaderboard score is re-verified here with the same structural engine the game uses. */
const http = require('http');
const crypto = require('crypto');
const config = require('./config');
const db = require('./db');
const { migrate } = require('./migrate');
const E = require('../../shared/engine.js');
const { LEVELS } = require('../../shared/levels.js');
const { PROBLEMS } = require('../../shared/calc.js');

const LEVEL_BY_ID = new Map(LEVELS.map((l) => [l.id, l]));
const ACH_IDS = new Set(['first', 'w0', 'w1', 'w2', 'w3', 'perfect', 'lean', 'buckle', 'mechanism', 'cables', 'calc5', 'calcAll']);
const CALC_IDS = new Set(PROBLEMS.map((p) => p.id));
const MAX_BODY = 256 * 1024;

// ---------- helpers ----------
class HttpError extends Error { constructor(status, msg, code) { super(msg); this.status = status; this.code = code; } }
const hashToken = (t) => crypto.createHash('sha256').update(config.tokenPepper + ':' + t).digest('hex');
const BLOCK = ['admin', 'moderator', 'fuck', 'shit', 'bitch', 'cunt', 'nazi', 'nigg', 'rape'];
function cleanName(raw) {
  if (typeof raw !== 'string') throw new HttpError(400, 'Name is required');
  const name = raw.normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (!/^[\p{L}\p{N} _.'-]{2,16}$/u.test(name)) throw new HttpError(400, 'Use 2–16 letters, numbers, spaces, dots, dashes or underscores');
  const low = name.toLowerCase().replace(/[^a-z]/g, '');
  if (BLOCK.some((b) => low.includes(b))) throw new HttpError(400, 'Please choose a different name');
  return name;
}
function clientIp(req) {
  if (config.trustProxy) { const f = req.headers['x-forwarded-for']; if (f) return String(f).split(',')[0].trim(); }
  return req.socket.remoteAddress || 'unknown';
}

// sliding-window rate limiter (per process; Railway runs one instance by default)
const hits = new Map();
function limit(key, max, windowMs) {
  const now = Date.now();
  const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (arr.length >= max) throw new HttpError(429, 'Too many requests, please slow down', 'rate_limited');
  arr.push(now); hits.set(key, arr);
}
setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (!v.some((t) => now - t < 3600e3)) hits.delete(k); }, 600e3).unref();

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0, over = false; const chunks = [];
    req.on('data', (c) => {
      if (over) return; // keep draining so we can answer with a clean 413
      size += c.length;
      if (size > MAX_BODY) { over = true; chunks.length = 0; reject(new HttpError(413, 'Request too large')); } else chunks.push(c);
    });
    req.on('end', () => {
      if (over) return;
      if (!chunks.length) return resolve({});
      try { const v = JSON.parse(Buffer.concat(chunks).toString('utf8')); if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error(); resolve(v); }
      catch (e) { reject(new HttpError(400, 'Body must be a JSON object')); }
    });
    req.on('error', reject);
  });
}
async function auth(req, required) {
  const h = req.headers.authorization || '';
  const m = /^Bearer ([a-f0-9]{64})$/.exec(h);
  if (!m) { if (required) throw new HttpError(401, 'Sign-in required', 'auth'); return null; }
  const r = await db.query('UPDATE players SET last_seen = now() WHERE token_hash = $1 RETURNING id, name, created_at', [hashToken(m[1])]);
  if (!r.rows[0]) { if (required) throw new HttpError(401, 'Unknown or revoked code', 'auth'); return null; }
  return r.rows[0];
}

// design shape validation before running the solver
function parseDesign(d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.joints) || !Array.isArray(d.members)) throw new HttpError(400, 'Design must have joints and members');
  if (d.joints.length > 120 || d.members.length > 300) throw new HttpError(400, 'Design too large');
  const joints = d.joints.map((j) => {
    if (!j || !Number.isFinite(j.x) || !Number.isFinite(j.y) || Math.abs(j.x) > 1000 || Math.abs(j.y) > 1000) throw new HttpError(400, 'Invalid joint');
    return { x: Math.round(j.x * 2) / 2, y: Math.round(j.y * 2) / 2 };
  });
  const members = d.members.map((m) => {
    if (!m || !Number.isInteger(m.a) || !Number.isInteger(m.b) || typeof m.mat !== 'string' || !E.MATERIALS[m.mat]) throw new HttpError(400, 'Invalid member');
    if (m.a < 0 || m.b < 0 || m.a >= joints.length || m.b >= joints.length) throw new HttpError(400, 'Member references a missing joint');
    return { a: m.a, b: m.b, mat: m.mat };
  });
  return { joints, members };
}

// progress merge (mirrors the client): max stars, cheapest best, union of achievements & calc
function sanitizeProgress(data) {
  const out = { stars: {}, best: {}, ach: {}, calc: {} };
  if (!data || typeof data !== 'object') return out;
  for (const [k, v] of Object.entries(data.stars || {})) if (LEVEL_BY_ID.has(k) && Number.isInteger(v) && v >= 0 && v <= 3) out.stars[k] = v;
  for (const [k, v] of Object.entries(data.best || {})) {
    if (!LEVEL_BY_ID.has(k) || !v || !Number.isFinite(v.cost) || v.cost <= 0) continue;
    let design = null;
    try { design = v.design ? parseDesign(v.design) : null; } catch (e) { design = null; }
    out.best[k] = { cost: Math.round(v.cost), design, at: Number.isFinite(v.at) ? v.at : Date.now() };
  }
  for (const [k, v] of Object.entries(data.ach || {})) if (ACH_IDS.has(k)) out.ach[k] = Number.isFinite(v) ? v : Date.now();
  for (const k of Object.keys(data.calc || {})) if (CALC_IDS.has(k)) out.calc[k] = true;
  return out;
}
function mergeProgress(a, b) {
  const out = sanitizeProgress(a);
  const add = sanitizeProgress(b);
  for (const [k, v] of Object.entries(add.stars)) out.stars[k] = Math.max(out.stars[k] || 0, v);
  for (const [k, v] of Object.entries(add.best)) if (!out.best[k] || v.cost < out.best[k].cost) out.best[k] = v;
  for (const [k, v] of Object.entries(add.ach)) out.ach[k] = out.ach[k] || v;
  for (const k of Object.keys(add.calc)) out.calc[k] = true;
  return out;
}

// ---------- routes ----------
const routes = [];
const route = (method, pattern, handler) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), handler });

route('GET', '/api/health', async () => {
  await db.query('SELECT 1');
  return { ok: true, service: 'trusslab-api', levels: LEVELS.length, time: new Date().toISOString() };
});

route('POST', '/api/players', async (req, ctx) => {
  limit('reg:' + ctx.ip, 5, 3600e3);
  const body = await readBody(req);
  const name = cleanName(body.name);
  const token = crypto.randomBytes(32).toString('hex');
  const r = await db.query('INSERT INTO players (name, token_hash) VALUES ($1, $2) RETURNING id, name, created_at', [name, hashToken(token)]);
  return { status: 201, body: { id: r.rows[0].id, name: r.rows[0].name, token } };
});

route('GET', '/api/players/me', async (req) => {
  const me = await auth(req, true);
  return { id: me.id, name: me.name, createdAt: me.created_at };
});

route('PATCH', '/api/players/me', async (req, ctx) => {
  const me = await auth(req, true);
  limit('name:' + me.id, 10, 3600e3);
  const name = cleanName((await readBody(req)).name);
  await db.query('UPDATE players SET name = $1 WHERE id = $2', [name, me.id]);
  return { id: me.id, name };
});

route('GET', '/api/progress', async (req) => {
  const me = await auth(req, true);
  const r = await db.query('SELECT data, updated_at FROM progress WHERE player_id = $1', [me.id]);
  return { data: r.rows[0] ? r.rows[0].data : sanitizeProgress({}), updatedAt: r.rows[0] ? r.rows[0].updated_at : null };
});

route('PUT', '/api/progress', async (req) => {
  const me = await auth(req, true);
  limit('prog:' + me.id, 60, 60e3);
  const body = await readBody(req);
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const cur = await client.query('SELECT data FROM progress WHERE player_id = $1 FOR UPDATE', [me.id]);
    const merged = mergeProgress(cur.rows[0] ? cur.rows[0].data : {}, body.data);
    await client.query('INSERT INTO progress (player_id, data, updated_at) VALUES ($1, $2, now()) ON CONFLICT (player_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()', [me.id, merged]);
    await client.query('COMMIT');
    return { data: merged };
  } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
});

route('POST', '/api/scores', async (req) => {
  const me = await auth(req, true);
  limit('score:' + me.id, 30, 60e3);
  const body = await readBody(req);
  const level = LEVEL_BY_ID.get(body.levelId);
  if (!level) throw new HttpError(404, 'Unknown level');
  const design = parseDesign(body.design);
  const result = E.testBridge(design, level); // authoritative server-side verification
  if (!result.pass) throw new HttpError(422, `Design does not pass: ${result.failure ? result.failure.msg : 'failed'}`, 'not_passing');
  const stars = E.starsFor(level, result);
  const up = await db.query(
    `INSERT INTO scores (player_id, level_id, cost, stars, members, max_util, design) VALUES ($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT (player_id, level_id) DO UPDATE SET cost = EXCLUDED.cost, stars = EXCLUDED.stars, members = EXCLUDED.members,
       max_util = EXCLUDED.max_util, design = EXCLUDED.design, updated_at = now()
     WHERE EXCLUDED.cost < scores.cost
     RETURNING cost`, [me.id, level.id, result.cost, stars, design.members.length, result.maxUtil, design]);
  const improved = up.rowCount > 0;
  const rank = await db.query(
    `WITH r AS (SELECT player_id, cost, RANK() OVER (ORDER BY cost ASC, updated_at ASC) AS rank, COUNT(*) OVER () AS total FROM scores WHERE level_id = $1)
     SELECT rank, total, cost FROM r WHERE player_id = $2`, [level.id, me.id]);
  const row = rank.rows[0];
  return { accepted: true, improved, cost: result.cost, stars, best: row.cost, rank: Number(row.rank), total: Number(row.total) };
});

route('GET', '/api/leaderboard/:levelId', async (req, ctx) => {
  const level = LEVEL_BY_ID.get(decodeURIComponent(ctx.params.levelId));
  if (!level) throw new HttpError(404, 'Unknown level');
  limit('lb:' + ctx.ip, 120, 60e3);
  const me = await auth(req, false);
  const r = await db.query(
    `SELECT s.player_id, p.name, s.cost, s.stars, s.members, RANK() OVER (ORDER BY s.cost ASC, s.updated_at ASC) AS rank
     FROM scores s JOIN players p ON p.id = s.player_id WHERE s.level_id = $1 ORDER BY s.cost ASC, s.updated_at ASC LIMIT 25`, [level.id]);
  let mine = null;
  if (me) {
    const m = await db.query(`WITH r AS (SELECT player_id, cost, RANK() OVER (ORDER BY cost ASC, updated_at ASC) AS rank FROM scores WHERE level_id = $1)
      SELECT rank, cost FROM r WHERE player_id = $2`, [level.id, me.id]);
    if (m.rows[0]) mine = { rank: Number(m.rows[0].rank), cost: m.rows[0].cost, name: me.name };
  }
  return { level: level.id, rows: r.rows.map((x) => ({ playerId: x.player_id, name: x.name, cost: x.cost, stars: x.stars, members: x.members, rank: Number(x.rank) })), me: mine };
});

route('GET', '/api/leaderboard-global', async (req, ctx) => {
  limit('lb:' + ctx.ip, 120, 60e3);
  const me = await auth(req, false);
  const base = `SELECT s.player_id, p.name, SUM(s.stars)::int AS stars, COUNT(*)::int AS levels, SUM(s.cost)::int AS total_cost
     FROM scores s JOIN players p ON p.id = s.player_id GROUP BY s.player_id, p.name`;
  const r = await db.query(`SELECT *, RANK() OVER (ORDER BY stars DESC, levels DESC, total_cost ASC) AS rank FROM (${base}) t ORDER BY rank LIMIT 25`);
  let mine = null;
  if (me) {
    const m = await db.query(`SELECT * FROM (SELECT *, RANK() OVER (ORDER BY stars DESC, levels DESC, total_cost ASC) AS rank FROM (${base}) t) z WHERE player_id = $1`, [me.id]);
    if (m.rows[0]) mine = { rank: Number(m.rows[0].rank), stars: m.rows[0].stars, name: me.name };
  }
  return { rows: r.rows.map((x) => ({ playerId: x.player_id, name: x.name, stars: x.stars, levels: x.levels, totalCost: x.total_cost, rank: Number(x.rank) })), me: mine };
});

// ---------- server ----------
function cors(req, res) {
  const origin = req.headers.origin;
  if (origin && config.allowedOrigins.includes(origin.replace(/\/+$/, ''))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Max-Age', '600');
  }
}
function send(res, status, body) {
  const json = JSON.stringify(body);
  if (status === 413) res.setHeader('Connection', 'close');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(json), 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'"
  });
  res.end(json);
}

const server = http.createServer(async (req, res) => {
  const t0 = Date.now();
  const url = new URL(req.url, 'http://x');
  cors(req, res);
  let status = 500;
  try {
    if (req.method === 'OPTIONS') { status = 204; res.writeHead(204); res.end(); return; }
    const r = routes.find((x) => x.method === req.method && x.re.test(url.pathname));
    if (!r) {
      const any = routes.some((x) => x.re.test(url.pathname));
      throw new HttpError(any ? 405 : 404, any ? 'Method not allowed' : 'Not found');
    }
    const params = url.pathname.match(r.re).groups || {};
    const out = await r.handler(req, { ip: clientIp(req), params, query: url.searchParams });
    if (out && out.status && out.body) { status = out.status; send(res, status, out.body); }
    else { status = 200; send(res, 200, out); }
  } catch (e) {
    if (e instanceof HttpError) { status = e.status; send(res, e.status, { error: e.message, code: e.code }); }
    else { status = 500; console.error('[error]', req.method, url.pathname, e.stack || e.message); send(res, 500, { error: 'Internal server error' }); }
  } finally {
    if (url.pathname !== '/api/health') console.log(`${req.method} ${url.pathname} ${status} ${Date.now() - t0}ms`);
  }
});

async function start() {
  if (config.problems.length) { config.problems.forEach((p) => console.error('[config]', p)); process.exit(1); }
  if (!config.tokenPepper) console.warn('[config] TOKEN_PEPPER is empty: fine for local dev, never in production');
  await migrate();
  server.listen(config.port, () => console.log(`[trusslab-api] listening on :${config.port} · origins: ${config.allowedOrigins.join(', ') || '(none)'}`));
}
function shutdown() { server.close(() => db.pool.end().then(() => process.exit(0))); setTimeout(() => process.exit(0), 8000).unref(); }
process.on('SIGTERM', shutdown); process.on('SIGINT', shutdown);

if (require.main === module) start().catch((e) => { console.error('[fatal]', e.message); process.exit(1); });
module.exports = { server, start, mergeProgress, sanitizeProgress, cleanName };
