// Authors shared/levels.js: level geometry + reference solutions. Budgets and star targets are
// derived from the verified reference solution so every level is provably achievable.
const fs = require('fs');
const path = require('path');
const { build, truss, E } = require('./gen.cjs');
const T = (n) => n; // readability

const W = [
  { id: 'creek', name: 'Willow Creek', tag: 'Timber & triangles', color: '#7bd389', sky: ['#9fd8ff', '#e9f7ff'] },
  { id: 'river', name: 'Iron River', tag: 'Steel & trucks', color: '#5fb4ff', sky: ['#ffb37a', '#ffe3c4'] },
  { id: 'canyon', name: 'Red Canyon', tag: 'Cables & long spans', color: '#ff8a5c', sky: ['#ff9d6e', '#ffd9a8'] },
  { id: 'files', name: 'Failure Files', tag: 'Fix real-world flaws', color: '#c79bff', sky: ['#3a3f6b', '#8a8fc0'] }
];
const pins = (span, extra) => [{ x: 0, y: 0, type: 'pin' }, { x: span, y: 0, type: 'roller' }].concat(extra || []);
const mats = (top, end, vert, diag) => ({ top, end, vert, diag });

const L = [];
const add = (o) => L.push(Object.assign({ deckY: 0, deflLimit: 300 }, o));

// ---------- World 1: Willow Creek ----------
add({ id: '1-1', world: 0, name: 'First Crossing', vehicle: 'car', gap: [0, 8], anchors: pins(8), zone: { x0: 0, x1: 8, y0: 0, y1: 4 }, water: -2.5,
  materials: ['road', 'timber'], brief: 'Span the creek. A flat road alone will fold. Lift a triangle above it.',
  lesson: ['Triangles don’t fold', 'A triangle is the only shape whose angles are locked by its side lengths. Squares and flat chains of pinned members are mechanisms; trusses are built entirely from triangles.'],
  solution: build([[0, 0], [4, 0], [8, 0], [4, 3]], [[0, 1, 'road'], [1, 2, 'road'], [0, 3, 'timber'], [3, 2, 'timber'], [1, 3, 'timber']]) });
add({ id: '1-2', world: 0, name: 'Triangle Run', vehicle: 'car', gap: [0, 12], anchors: pins(12), zone: { x0: 0, x1: 12, y0: 0, y1: 4 }, water: -2.5,
  materials: ['road', 'timber'], brief: 'A longer creek. Chain triangles into a truss.',
  lesson: ['Chords and web', 'Top and bottom chords act like the flanges of a beam: one squeezed, one stretched. The diagonal web members carry the shear between them.'],
  solution: truss('pratt', 0, 12, 3, 3, mats('timber', 'timber', 'timber', 'timber')) });
add({ id: '1-3', world: 0, name: 'Delivery Van', vehicle: 'van', gap: [0, 12], anchors: pins(12), zone: { x0: 0, x1: 12, y0: 0, y1: 4 }, water: -2.5,
  materials: ['road', 'timber', 's50'], brief: 'Heavier van, tighter budget. Thin steel is cheap… but can it take compression?',
  lesson: ['Slender members buckle', 'Thin members fail in compression long before the steel itself yields. Euler’s buckling load P = π²EI/L² drops with the square of length: double the length, quarter the strength.'],
  solution: build([[0, 0], [4, 0], [8, 0], [12, 0], [2, 3], [6, 3], [10, 3]], [[0, 1, 'road'], [1, 2, 'road'], [2, 3, 'road'], [0, 4, 'timber'], [4, 1, 's50'], [1, 5, 's50'], [5, 2, 's50'], [2, 6, 's50'], [6, 3, 'timber'], [4, 5, 'timber'], [5, 6, 'timber']]) });
add({ id: '1-4', world: 0, name: 'Power Lines', vehicle: 'van', gap: [0, 12], anchors: pins(12, [{ x: 0, y: -3, type: 'pin' }, { x: 12, y: -3, type: 'pin' }]), zone: { x0: 0, x1: 12, y0: -3, y1: 0 }, water: -4,
  materials: ['road', 'timber', 's50'], brief: 'Power lines overhead: nothing above the road. Use the lower rock anchors.',
  lesson: ['Deck trusses and struts', 'When there’s no headroom, support the deck from below. Inclined struts from the banks shorten the span the road has to carry.'],
  solution: build([[0, 0], [4, 0], [8, 0], [12, 0], [0, -3], [12, -3]], [[0, 1, 'road'], [1, 2, 'road'], [2, 3, 'road'], [4, 1, 'timber'], [5, 2, 'timber']]) });

// ---------- World 2: Iron River ----------
add({ id: '2-1', world: 1, name: 'Steel Works', vehicle: 'truck', gap: [0, 16], anchors: pins(16), zone: { x0: 0, x1: 16, y0: 0, y1: 5 }, water: -3,
  materials: ['road', 's50', 's80', 's100'], brief: 'First truck. Steel only. Put strength where the forces are.',
  lesson: ['Pratt truss', 'In a Pratt truss the diagonals slope toward the centre so they carry tension, and the shorter verticals take compression. Steel loves tension: no buckling.'],
  solution: truss('pratt', 0, 16, 4, 4, mats('s100', 's100', 's80', 's80')) });
add({ id: '2-2', world: 1, name: 'Low Bridge', vehicle: 'truck', gap: [0, 16], anchors: pins(16), zone: { x0: 0, x1: 16, y0: 0, y1: 2.5 }, water: -3,
  materials: ['road', 's50', 's80', 's100', 's150'], brief: 'An airport flight path limits height to 2.5 m. Shallow trusses need strong chords.',
  lesson: ['Depth is strength', 'Chord force ≈ bending moment ÷ truss depth. Halve the depth and the chords carry double the force, so shallow bridges cost more steel.'],
  solution: truss('pratt', 0, 16, 4, 2, mats('s150', 's150', 's80', 's100')) });
add({ id: '2-3', world: 1, name: 'Long Haul', vehicle: 'truck', gap: [0, 24], anchors: pins(24), zone: { x0: 0, x1: 24, y0: 0, y1: 6 }, water: -3.5,
  materials: ['road', 's50', 's80', 's100', 's150'], brief: '24 metres. Long compression members will buckle. Brace them short.',
  lesson: ['Panel length matters', 'More panels mean shorter compression members and a much higher buckling load. The trade-off is more joints and members to pay for.'],
  solution: truss('pratt', 0, 24, 6, 4, mats('s150', 's100', 's80', 's80')) });
add({ id: '2-4', world: 1, name: 'Midstream Pier', vehicle: 'truck', gap: [0, 32], anchors: pins(32, [{ x: 16, y: 0, type: 'pin' }]), zone: { x0: 0, x1: 32, y0: 0, y1: 5 }, water: -3.5,
  materials: ['road', 's50', 's80', 's100', 's150'], brief: 'Too far for one span, but there’s a pier in the middle.',
  lesson: ['Shorter spans, smaller forces', 'Bending moment grows with the square of the span. Splitting 32 m into two 16 m spans cuts peak chord forces to about a quarter.'],
  solution: (() => { const a = truss('pratt', 0, 16, 4, 3, mats('s100', 's100', 's80', 's80')), b = truss('pratt', 16, 32, 4, 3, mats('s100', 's100', 's80', 's80'));
    const off = a.joints.length; const joints = a.joints.concat(b.joints); const members = a.members.concat(b.members.map((m) => ({ a: m.a + off, b: m.b + off, mat: m.mat })));
    // merge duplicate joint at x=16
    const dupB = off + 0, keepA = 4; members.forEach((m) => { if (m.a === dupB) m.a = keepA; if (m.b === dupB) m.b = keepA; });
    joints.splice(dupB, 1); members.forEach((m) => { if (m.a > dupB) m.a--; if (m.b > dupB) m.b--; });
    return { joints, members }; })() });

// ---------- World 3: Red Canyon ----------
add({ id: '3-1', world: 2, name: 'Hang Tight', vehicle: 'van', gap: [0, 20], anchors: pins(20, [{ x: 0, y: 9, type: 'pin' }, { x: 20, y: 9, type: 'pin' }]), zone: { x0: 0, x1: 20, y0: 0, y1: 9 }, water: -8,
  materials: ['road', 's50', 's80', 'cable'], brief: 'Tall canyon walls. Hang the road from the rock with cables.',
  lesson: ['Cables only pull', 'Cables are the most efficient structural element because tension can’t buckle. But they go slack if pushed, so every cable must stay in tension under every load.'],
  solution: build([[0, 0], [4, 0], [8, 0], [12, 0], [16, 0], [20, 0], [0, 9], [20, 9]], [[0, 1, 'road'], [1, 2, 'road'], [2, 3, 'road'], [3, 4, 'road'], [4, 5, 'road'], [6, 1, 'cable'], [6, 2, 'cable'], [7, 3, 'cable'], [7, 4, 'cable']]) });
add({ id: '3-2', world: 2, name: 'Canyon Bus', vehicle: 'bus', gap: [0, 28], anchors: pins(28, [{ x: 0, y: 10, type: 'pin' }, { x: 28, y: 10, type: 'pin' }]), zone: { x0: 0, x1: 28, y0: 0, y1: 10 }, water: -9,
  materials: ['road', 's50', 's80', 's100', 'cable'], brief: 'A full bus over a 28 m drop. Cables, steel, or both.',
  lesson: ['Cable-stayed bridges', 'Straight cables from a high point to the deck form a fan of triangles. Steeper cables carry load more efficiently; shallow ones mostly pull sideways.'],
  solution: build([[0, 0], [4, 0], [8, 0], [12, 0], [16, 0], [20, 0], [24, 0], [28, 0], [0, 10], [28, 10]], [[0, 1, 'road'], [1, 2, 'road'], [2, 3, 'road'], [3, 4, 'road'], [4, 5, 'road'], [5, 6, 'road'], [6, 7, 'road'], [8, 1, 'cable'], [8, 2, 'cable'], [8, 3, 'cable'], [9, 4, 'cable'], [9, 5, 'cable'], [9, 6, 'cable']]) });
add({ id: '3-3', world: 2, name: 'Stone Arch', vehicle: 'truck', gap: [0, 24], anchors: pins(24, [{ x: 0, y: -6, type: 'pin' }, { x: 24, y: -6, type: 'pin' }]), zone: { x0: 0, x1: 24, y0: -6, y1: 0 }, water: -8,
  materials: ['road', 's50', 's100', 's100', 's150'], brief: 'No building above the road. Spring an arch from the low rock ledges.',
  lesson: ['Arches work in compression', 'An arch shaped to its load carries it almost purely in compression and pushes outward on its supports. That’s why arches need solid abutments.'],
  solution: build([[0, 0], [4, 0], [8, 0], [12, 0], [16, 0], [20, 0], [24, 0], [0, -6], [24, -6], [4, -3], [8, -1.5], [12, -1], [16, -1.5], [20, -3]],
    [[0, 1, 'road'], [1, 2, 'road'], [2, 3, 'road'], [3, 4, 'road'], [4, 5, 'road'], [5, 6, 'road'],
     [7, 9, 's150'], [9, 10, 's150'], [10, 11, 's150'], [11, 12, 's150'], [12, 13, 's150'], [13, 8, 's150'],
     [1, 9, 's100'], [2, 10, 's100'], [3, 11, 's100'], [4, 12, 's100'], [5, 13, 's100'], [0, 9, 's100'], [13, 6, 's100'], [9, 2, 's100'], [12, 3, 's100']]) });
add({ id: '3-4', world: 2, name: 'Heavy Haul', vehicle: 'heavy', gap: [0, 24], anchors: pins(24), zone: { x0: 0, x1: 24, y0: 0, y1: 6 }, water: -5,
  materials: ['road', 's50', 's80', 's100', 's150'], brief: 'A three-axle heavy truck. Every kilonewton counts.',
  lesson: ['Moving loads', 'The worst force in each member happens at a different vehicle position. Engineers trace this with influence lines; TrussLab checks every 25 cm of travel.'],
  solution: truss('pratt', 0, 24, 6, 5, mats('s150', 's150', 's100', 's100')) });

// ---------- World 4: Failure Files ----------
const prattBase = truss('pratt', 0, 20, 5, 4, mats('s100', 's100', 's80', 's80'));
const missing = JSON.parse(JSON.stringify(prattBase));
const diagIdx = missing.members.findIndex((m) => m.mat === 's80' && Math.abs(missing.joints[m.a].y - missing.joints[m.b].y) > 1 && Math.abs(missing.joints[m.a].x - missing.joints[m.b].x) > 1);
const missingInit = { joints: missing.joints, members: missing.members.filter((_, i) => i !== diagIdx) };
add({ id: '4-1', world: 3, name: 'The Missing Diagonal', vehicle: 'truck', gap: [0, 20], anchors: pins(20), zone: { x0: 0, x1: 20, y0: 0, y1: 5 }, water: -3,
  materials: ['road', 's50', 's80', 's100'], initial: missingInit, file: 'Inspection report: a diagonal was removed for “maintenance” and never replaced.',
  brief: 'A panel lost its diagonal. Find it before traffic does.',
  lesson: ['Every panel needs a diagonal', 'A rectangular panel without a diagonal is a mechanism. It can shear sideways freely. One missing member can turn a truss into a collapse.'],
  solution: prattBase });
const quebec = truss('pratt', 0, 24, 6, 4, mats('s150', 's100', 's80', 's80'));
const quebecInit = JSON.parse(JSON.stringify(quebec));
quebecInit.members.forEach((m) => { if (m.mat === 's150') m.mat = 's80'; });
add({ id: '4-2', world: 3, name: 'Quebec, 1907', vehicle: 'truck', gap: [0, 24], anchors: pins(24), zone: { x0: 0, x1: 24, y0: 0, y1: 5 }, water: -4,
  materials: ['road', 's50', 's80', 's100', 's150'], initial: quebecInit, file: 'Case file: in 1907 the Quebec Bridge collapsed during construction when slender compression chords buckled.',
  brief: 'The top chord was designed too slender. Find the members that will buckle and fix them.',
  lesson: ['The Quebec Bridge', 'The chords’ real dead load was far higher than designed, and the lattice-braced compression members buckled. 75 workers died. It changed how engineers check compression members and verify loads.'],
  solution: quebec });
const upgrade = truss('pratt', 0, 20, 5, 4, mats('s100', 's100', 's80', 's80'));
const carBridge = truss('pratt', 0, 20, 5, 4, mats('s50', 's80', 's50', 's50'));
add({ id: '4-3', world: 3, name: 'New Traffic', vehicle: 'truck', gap: [0, 20], anchors: pins(20), zone: { x0: 0, x1: 20, y0: 0, y1: 5 }, water: -3,
  materials: ['road', 's50', 's80', 's100', 's150'], initial: carBridge, file: 'Change of use: a footbridge-grade car bridge must now carry trucks.',
  brief: 'Built for cars, now opened to trucks. Strengthen only what needs it.',
  lesson: ['Assess before you strengthen', 'Real retrofit work starts with analysis. Upgrading only the overloaded members is far cheaper than rebuilding, and every check in TrussLab tells you which ones they are.'],
  solution: upgrade });

// ---------- optimise reference solutions (greedy downsizing, keeps it passing) ----------
function optimise(lv) {
  const d = JSON.parse(JSON.stringify(lv.solution));
  const probe = Object.assign({}, lv, { budget: 0 });
  const beams = (lv.materials || []).filter((m) => E.MATERIALS[m].kind === 'beam').sort((a, b) => E.MATERIALS[a].cost - E.MATERIALS[b].cost);
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 0; i < d.members.length; i++) {
      const cur = d.members[i].mat;
      if (E.MATERIALS[cur].kind !== 'beam') continue;
      for (const m of beams) {
        if (E.MATERIALS[m].cost >= E.MATERIALS[cur].cost) break;
        d.members[i].mat = m;
        if (E.testBridge(d, probe).pass) { improved = true; break; }
        d.members[i].mat = cur;
      }
    }
  }
  return d;
}
L.forEach((lv) => { lv.solution = optimise(lv); });

// ---------- derive budgets / stars from verified solutions ----------
const round = (v, s) => Math.ceil(v / s) * s;
const out = L.map((lv) => {
  const probe = Object.assign({}, lv, { budget: 0, stars: [1e12, 1e12] });
  const r = E.testBridge(lv.solution, probe);
  if (!r.pass) { console.error('SOLUTION FAILS', lv.id, r.failure); process.exit(1); }
  const c = r.cost;
  const stars3 = round(c * 1.04, 10), stars2 = round(c * 1.2, 50), budget = round(c * 1.55, 100);
  const initialCost = lv.initial ? E.designCost(lv.initial, lv).cost : 0;
  const fin = Object.assign({}, lv, { budget: Math.max(budget, round(initialCost * 1.35, 100)), stars: [stars2, stars3] });
  console.log(`${lv.id.padEnd(4)} ${lv.name.padEnd(22)} solution $${c}  ★★★ ≤ $${stars3}  ★★ ≤ $${stars2}  budget $${fin.budget}  util ${r.maxUtil.toFixed(2)}`);
  const pack = (d) => d && ({ j: d.joints.map((p) => [p.x, p.y]), m: d.members.map((m) => [m.a, m.b, m.mat]) });
  return Object.assign(fin, { solution: pack(lv.solution), initial: pack(lv.initial) });
});
const file = `/* TrussLab levels. GENERATED by tools/author.cjs: edit that file, then run \`npm run levels\`.
 * Every level ships with a reference solution that the engine verifies; budgets and star targets derive from it. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TL = Object.assign(root.TL || {}, { levels: api });
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const unpack = (d) => d && ({ joints: d.j.map(([x, y]) => ({ x, y })), members: d.m.map(([a, b, mat]) => ({ a, b, mat })) });
  const WORLDS = ${JSON.stringify(W, null, 2)};
  const LEVELS = ${JSON.stringify(out)}.map((l) => Object.assign(l, { solution: unpack(l.solution), initial: unpack(l.initial) }));
  return { WORLDS, LEVELS };
});
`;
fs.writeFileSync(path.join(__dirname, '..', 'shared', 'levels.js'), file);
console.log(`wrote shared/levels.js (${L.length} levels)`);
