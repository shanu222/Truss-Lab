// Verifies every level is solvable within budget, Failure Files really fail at the start,
// and every Calc Challenge has a determinate, solvable answer.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../shared/engine.js');
const { LEVELS } = require('../shared/levels.js');
const { PROBLEMS } = require('../shared/calc.js');

let fails = 0;
function check(name, cond, detail) { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? '  [' + detail + ']' : ''}`); if (!cond) fails++; }

for (const lv of LEVELS) {
  const r = E.testBridge(lv.solution, lv);
  check(`${lv.id} ${lv.name}: reference solution passes with ★★★`, r.pass && E.starsFor(lv, r) === 3,
    `$${r.cost} / budget $${lv.budget}, peak utilisation ${(r.maxUtil * 100).toFixed(0)}%`);
  check(`${lv.id}: reference uses only allowed materials`, lv.solution.members.every((m) => lv.materials.includes(m.mat)));
  // every anchor exists in solution and level geometry is sane
  check(`${lv.id}: anchors inside zone`, lv.anchors.every((a) => a.x >= lv.zone.x0 - 1e-9 && a.x <= lv.zone.x1 + 1e-9));
  if (lv.initial) {
    const ri = E.testBridge(lv.initial, lv);
    check(`${lv.id}: Failure File starts broken`, !ri.pass, ri.failure && `${ri.failure.mode}: ${ri.failure.msg}`);
  } else {
    const empty = { joints: lv.anchors.map((a) => ({ x: a.x, y: a.y })), members: [] };
    check(`${lv.id}: empty site cannot pass`, !E.testBridge(empty, lv).pass);
  }
}
// a naive flat road must fail (it is a mechanism)
{
  const lv = LEVELS[0];
  const flat = { joints: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 8, y: 0 }], members: [{ a: 0, b: 1, mat: 'road' }, { a: 1, b: 2, mat: 'road' }] };
  const r = E.testBridge(flat, lv);
  check('flat road without triangles is unstable', !r.pass && r.failure.mode === 'unstable');
}
// over budget is rejected
{
  const lv = LEVELS[1];
  const r = E.testBridge(lv.solution, Object.assign({}, lv, { budget: 10 }));
  check('over-budget design fails with budget message', !r.pass && r.failure.mode === 'budget');
}
for (const p of PROBLEMS) {
  const r = E.analyse(p.j.map(([x, y]) => ({ x, y })), p.m, p.s, p.f);
  let ok = !r.unstable, detail = '';
  if (ok && p.q.type === 'member') { detail = `${r.N[p.q.member].toFixed(3)} kN`; ok = Math.abs(r.N[p.q.member]) > 0.01; }
  if (ok && p.q.type === 'reaction') { const v = r.reactions[p.q.joint][p.q.dir]; detail = `${v.toFixed(3)} kN`; ok = Math.abs(v) > 0.01; }
  if (ok && p.q.type === 'zero') { const z = r.N.map((n, i) => (Math.abs(n) < 1e-6 ? i : -1)).filter((i) => i >= 0); detail = `${z.length} zero members`; ok = z.length > 0; }
  check(`calc ${p.id} ${p.title}: solvable, non-trivial answer`, ok, detail);
}
console.log(fails ? `\n${fails} FAILURE(S)` : `\nALL ${LEVELS.length} LEVELS + ${PROBLEMS.length} CALC CHALLENGES VERIFIED`);
process.exit(fails ? 1 : 0);
