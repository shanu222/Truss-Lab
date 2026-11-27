// Truss pattern generators used to author and tune level solutions.
const E = require('../shared/engine.js');
function build(pts, mems) { // pts [[x,y]], mems [[i,j,mat]]
  return { joints: pts.map(([x, y]) => ({ x, y })), members: mems.map(([a, b, mat]) => ({ a, b, mat })) };
}
// through truss above deck (Pratt/Warren/Howe), panels n, height h; deck at y=dy; ends at x0..x1
function truss(type, x0, x1, n, h, mats, dy = 0) {
  const p = (x1 - x0) / n, pts = [], mems = [];
  for (let i = 0; i <= n; i++) pts.push([x0 + i * p, dy]);
  const top = [];
  for (let i = 1; i < n; i++) { top.push(pts.length); pts.push([x0 + i * p, dy + h]); }
  for (let i = 0; i < n; i++) mems.push([i, i + 1, 'road']);
  for (let k = 0; k < top.length - 1; k++) mems.push([top[k], top[k + 1], mats.top]);
  mems.push([0, top[0], mats.end]); mems.push([top[top.length - 1], n, mats.end]);
  for (let i = 1; i < n; i++) mems.push([i, top[i - 1], mats.vert]);
  for (let i = 1; i < n - 1; i++) {
    const mid = n / 2;
    if (type === 'pratt') { if (i < mid) mems.push([top[i - 1], i + 1, mats.diag]); else mems.push([top[i], i, mats.diag]); }
    if (type === 'howe') { if (i < mid) mems.push([i, top[i], mats.diag]); else mems.push([i + 1, top[i - 1], mats.diag]); }
  }
  return build(pts, mems);
}
function report(lv, d) {
  const r = E.testBridge(d, lv);
  return `${lv.id} pass=${r.pass} cost=${r.cost} util=${r.maxUtil.toFixed(2)} defl=${(r.maxDefl*1000).toFixed(0)}/${(r.deflLimit*1000).toFixed(0)}mm ${r.failure ? r.failure.mode + ' ' + r.failure.msg : ''}`;
}
module.exports = { build, truss, report, E };
