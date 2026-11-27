// API integration tests against a real PostgreSQL database.
// Usage: TEST_DATABASE_URL=postgres://user:pass@host:port/db npm run test:api   (use a disposable database!)
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { LEVELS } = require('../shared/levels.js');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DB = process.env.TEST_DATABASE_URL;
if (!DB) { console.error('Set TEST_DATABASE_URL to a disposable Postgres database.'); process.exit(2); }
const PORT = 4501, BASE = `http://localhost:${PORT}`, ORIGIN = 'https://trusslab.example.com';

let fails = 0, passes = 0;
const check = (name, cond, detail) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? '  [' + detail + ']' : ''}`); cond ? passes++ : fails++; };
async function call(method, p, { body, token, origin, raw } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (origin) headers.Origin = origin;
  const res = await fetch(BASE + p, { method, headers, body: raw !== undefined ? raw : body ? JSON.stringify(body) : undefined });
  let data = null; try { data = await res.json(); } catch (e) { /* empty */ }
  return { status: res.status, data, headers: res.headers };
}

// reset schema so the run is repeatable
const pg = require('pg');
const admin = new pg.Client({ connectionString: DB });
await admin.connect();
await admin.query('DROP TABLE IF EXISTS scores, progress, players, schema_migrations CASCADE');
await admin.end();

const srv = spawn(process.execPath, [path.join(root, 'backend/src/server.js')], {
  env: { ...process.env, PORT: String(PORT), DATABASE_URL: DB, ALLOWED_ORIGINS: ORIGIN, TOKEN_PEPPER: 'test-pepper-test-pepper-test-pepper-123', NODE_ENV: 'production', DATABASE_SSL: 'disable' },
  stdio: ['ignore', 'pipe', 'pipe']
});
let log = '';
srv.stdout.on('data', (d) => { log += d; }); srv.stderr.on('data', (d) => { log += d; });
for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/api/health'); break; } catch (e) { await new Promise((r) => setTimeout(r, 150)); } }

try {
  // health & migrations
  let r = await call('GET', '/api/health');
  check('health returns ok with database', r.status === 200 && r.data.ok === true && r.data.levels === 15);
  check('migration applied on boot', /applied 001_init\.sql/.test(log));

  // CORS
  let pre = await fetch(BASE + '/api/players', { method: 'OPTIONS', headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'POST' } });
  check('CORS preflight allows configured origin', pre.status === 204 && pre.headers.get('access-control-allow-origin') === ORIGIN);
  pre = await fetch(BASE + '/api/players', { method: 'OPTIONS', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' } });
  check('CORS refuses unknown origin', !pre.headers.get('access-control-allow-origin'));

  // registration & auth
  r = await call('POST', '/api/players', { body: { name: 'x' } });
  check('rejects too-short name', r.status === 400);
  r = await call('POST', '/api/players', { body: { name: '<script>' } });
  check('rejects HTML in name', r.status === 400);
  r = await call('POST', '/api/players', { body: { name: 'Shanu Engineer' }, origin: ORIGIN });
  check('registers player (201) with 64-hex token', r.status === 201 && /^[a-f0-9]{64}$/.test(r.data.token) && r.data.name === 'Shanu Engineer');
  const A = r.data;
  r = await call('GET', '/api/players/me', { token: A.token });
  check('token authenticates /me', r.status === 200 && r.data.id === A.id);
  r = await call('GET', '/api/players/me', { token: 'f'.repeat(64) });
  check('unknown token is 401', r.status === 401);
  r = await call('GET', '/api/players/me');
  check('missing token is 401', r.status === 401);

  // score verification
  const lv = LEVELS.find((l) => l.id === '2-1');
  r = await call('POST', '/api/scores', { token: A.token, body: { levelId: '2-1', design: lv.initial || { joints: lv.anchors.map((a) => ({ x: a.x, y: a.y })), members: [] } } });
  check('server rejects a design that fails analysis (422)', r.status === 422 && r.data.code === 'not_passing', r.data && r.data.error);
  const broken = JSON.parse(JSON.stringify(lv.solution));
  broken.members.forEach((m) => { if (m.mat === 's100') m.mat = 's50'; });
  r = await call('POST', '/api/scores', { token: A.token, body: { levelId: '2-1', design: broken } });
  check('server catches an under-designed bridge (buckling)', r.status === 422, r.data && r.data.error);
  r = await call('POST', '/api/scores', { token: A.token, body: { levelId: '2-1', design: { joints: [{ x: 0, y: 0 }], members: [{ a: 0, b: 5, mat: 'road' }] } } });
  check('rejects malformed design (400)', r.status === 400);
  r = await call('POST', '/api/scores', { token: A.token, body: { levelId: '2-1', design: { joints: lv.solution.joints, members: lv.solution.members.map((m) => ({ ...m, mat: 'unobtainium' })) } } });
  check('rejects unknown material (400)', r.status === 400);
  r = await call('POST', '/api/scores', { token: A.token, body: { levelId: '9-9', design: lv.solution } });
  check('unknown level is 404', r.status === 404);
  r = await call('POST', '/api/scores', { token: A.token, body: { levelId: '2-1', design: lv.solution, cost: 1 } });
  check('accepts passing design; server computes cost & stars', r.status === 200 && r.data.accepted && r.data.cost > 1000 && r.data.stars === 3 && r.data.rank === 1, JSON.stringify(r.data));
  const bestCost = r.data.cost;
  const pricier = JSON.parse(JSON.stringify(lv.solution)); pricier.members.forEach((m) => { if (m.mat === 's50') m.mat = 's80'; });
  r = await call('POST', '/api/scores', { token: A.token, body: { levelId: '2-1', design: pricier } });
  check('a more expensive design does not replace the best', r.status === 200 && r.data.improved === false && r.data.best === bestCost, JSON.stringify(r.data));

  // second player & ranking
  r = await call('POST', '/api/players', { body: { name: 'Maryam' } });
  const B = r.data;
  r = await call('POST', '/api/scores', { token: B.token, body: { levelId: '2-1', design: pricier } });
  check('second player ranked behind cheaper design', r.status === 200 && r.data.rank === 2 && r.data.total === 2, JSON.stringify(r.data));
  r = await call('GET', '/api/leaderboard/2-1', { token: B.token });
  check('level leaderboard ordered by cost with my rank', r.status === 200 && r.data.rows.length === 2 && r.data.rows[0].name === 'Shanu Engineer' && r.data.rows[0].cost <= r.data.rows[1].cost && r.data.me.rank === 2);
  r = await call('GET', '/api/leaderboard/' + encodeURIComponent("2-1' OR 1=1--"));
  check('SQL-ish level id is just a 404', r.status === 404);
  const lv1 = LEVELS.find((l) => l.id === '1-1');
  await call('POST', '/api/scores', { token: B.token, body: { levelId: '1-1', design: lv1.solution } });
  r = await call('GET', '/api/leaderboard-global', { token: A.token });
  check('global leaderboard ranks by stars', r.status === 200 && r.data.rows[0].name === 'Maryam' && r.data.rows[0].stars === 5 && r.data.me.rank === 2, JSON.stringify(r.data.rows.map((x) => [x.name, x.stars])));

  // progress sync & merge
  r = await call('PUT', '/api/progress', { token: A.token, body: { data: { stars: { '1-1': 3, '2-1': 2, 'zz': 3 }, ach: { first: 1, bogus: 1 }, calc: { c1: true, cX: true } } } });
  check('progress saved & sanitised', r.status === 200 && r.data.data.stars['1-1'] === 3 && !r.data.data.stars.zz && !r.data.data.ach.bogus && !r.data.data.calc.cX);
  r = await call('PUT', '/api/progress', { token: A.token, body: { data: { stars: { '1-1': 1, '2-1': 3 }, calc: { c2: true } } } });
  check('progress merge keeps max stars & unions calc', r.data.data.stars['1-1'] === 3 && r.data.data.stars['2-1'] === 3 && r.data.data.calc.c1 && r.data.data.calc.c2);
  r = await call('GET', '/api/progress', { token: A.token });
  check('progress restore returns merged data', r.status === 200 && r.data.data.stars['2-1'] === 3);
  r = await call('GET', '/api/progress', { token: B.token });
  check('players cannot see each other’s progress', r.status === 200 && Object.keys(r.data.data.stars).length === 0);

  // rename
  r = await call('PATCH', '/api/players/me', { token: B.token, body: { name: 'Maryam B' } });
  check('rename works', r.status === 200 && r.data.name === 'Maryam B');

  // robustness
  r = await call('POST', '/api/players', { raw: '{not json' });
  check('invalid JSON is 400', r.status === 400);
  r = await call('PUT', '/api/progress', { token: A.token, raw: JSON.stringify({ data: { pad: 'x'.repeat(300 * 1024) } }) });
  check('oversized body is 413', r.status === 413);
  r = await call('GET', '/api/nope');
  check('unknown route is 404', r.status === 404);
  r = await call('DELETE', '/api/health');
  check('wrong method is 405', r.status === 405);
  let limited = false;
  for (let i = 0; i < 6; i++) { r = await call('POST', '/api/players', { body: { name: 'Spam' + i } }); if (r.status === 429) limited = true; }
  check('registration is rate-limited per IP', limited);
  r = await call('GET', '/api/health');
  check('security headers on API responses', r.headers.get('x-content-type-options') === 'nosniff' && r.headers.get('cache-control') === 'no-store');
  check('tokens are never logged', !log.includes(A.token) && !log.includes(B.token));
} catch (e) {
  fails++; console.error('TEST CRASH', e);
} finally {
  srv.kill('SIGTERM');
}
console.log(fails ? `\n${fails} FAILURE(S), ${passes} passed` : `\nALL ${passes} API CHECKS PASS (real PostgreSQL)`);
process.exit(fails ? 1 : 0);
