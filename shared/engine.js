/* TrussLab structural engine (shared by the browser game and the Railway API).
 *
 * 2D pin-jointed truss analysed with the direct stiffness method:
 *   K u = F, member axial force N = (EA/L) · [c s] · (u_b − u_a)   (+ tension, − compression)
 * Member design checks (per member, per load position):
 *   tension      φ·Fy·A
 *   compression  φ·min(Fy·A, π²EI/(KL)²)   (squash or Euler buckling, K = 1 for pinned ends)
 *   cables       tension only, go slack in compression (iterative removal)
 * Loads: factored 1.2·Dead + 1.6·Live (vehicle axles moving across the deck, transferred to
 * deck joints by simply supported stringers). Serviceability: deflection under D + L ≤ span / limit.
 * Units: metres, kN, kN/m² (1 MPa = 1000 kN/m²).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TL = Object.assign(root.TL || {}, { engine: api });
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PHI = 0.9, DEAD_F = 1.2, LIVE_F = 1.6, JOINT_COST = 40;
  const E_STEEL = 2.0e8, FY_STEEL = 275e3; // kN/m²

  // Square hollow section properties from real geometry (b × t in mm).
  function shs(b, t) {
    const bi = b - 2 * t;
    const A = (b * b - bi * bi) * 1e-6;                 // m²
    const I = (Math.pow(b, 4) - Math.pow(bi, 4)) / 12 * 1e-12; // m⁴
    return { A, I, w: A * 77.0 };                       // steel 7850 kg/m³ → 77 kN/m³
  }

  const MATERIALS = {
    road:   { name: 'Road Deck', short: 'Road', kind: 'road', E: E_STEEL, fy: FY_STEEL, A: 2.0e-3, I: 2.0e-6, w: 3.0, cost: 60, maxLen: 4,
              color: '#c9cdd3', desc: 'Steel stringer + deck slab. Carries traffic; acts as the bottom chord. Max 4 m between joints.' },
    timber: { name: 'Timber 150', short: 'Timber', kind: 'beam', E: 11.0e6, fy: 15e3, A: 0.0225, I: 0.15 ** 4 / 12, w: 0.11, cost: 25, maxLen: 6,
              color: '#c08a4f', desc: '150 × 150 mm glulam. Cheap and stiff in buckling, but weak in strength (15 MPa).' },
    s50:    Object.assign({ name: 'Steel SHS 50', short: 'SHS 50', kind: 'beam', E: E_STEEL, fy: FY_STEEL, cost: 30, maxLen: 8, color: '#7fb3e6',
              desc: '50 × 3 mm square tube. Light and cheap. Buckles easily in long compression members.' }, shs(50, 3)),
    s80:    Object.assign({ name: 'Steel SHS 80', short: 'SHS 80', kind: 'beam', E: E_STEEL, fy: FY_STEEL, cost: 65, maxLen: 8, color: '#5f9ee0',
              desc: '80 × 5 mm square tube. The all-rounder.' }, shs(80, 5)),
    s100:   Object.assign({ name: 'Steel SHS 100', short: 'SHS 100', kind: 'beam', E: E_STEEL, fy: FY_STEEL, cost: 95, maxLen: 10, color: '#3f86d6',
              desc: '100 × 6 mm square tube. Strong chords and long struts.' }, shs(100, 6)),
    s150:   Object.assign({ name: 'Steel SHS 150', short: 'SHS 150', kind: 'beam', E: E_STEEL, fy: FY_STEEL, cost: 180, maxLen: 12, color: '#2a6cc0',
              desc: '150 × 8 mm square tube. Heavy-duty. Expensive.' }, shs(150, 8)),
    cable:  { name: 'Steel Cable Ø20', short: 'Cable', kind: 'cable', E: 1.6e8, fy: 450e3, A: Math.PI * 0.01 * 0.01, I: 0, w: 0.025, cost: 20, maxLen: 30,
              color: '#e8c25a', desc: '20 mm high-strength rod. Tension only: goes slack in compression. Very long reach.' }
  };
  const MATERIAL_ORDER = ['road', 'timber', 's50', 's80', 's100', 's150', 'cable'];

  // Live loads are per truss (each bridge has two identical trusses, one per side).
  const VEHICLES = {
    car:   { name: 'Car', axles: [{ dx: 0, P: 6 }, { dx: -2.6, P: 6 }], length: 4.2 },
    van:   { name: 'Van', axles: [{ dx: 0, P: 12 }, { dx: -3.2, P: 14 }], length: 5.2 },
    truck: { name: 'Truck', axles: [{ dx: 0, P: 20 }, { dx: -4.0, P: 40 }], length: 7.0 },
    bus:   { name: 'Bus', axles: [{ dx: 0, P: 28 }, { dx: -5.6, P: 42 }], length: 9.0 },
    heavy: { name: 'Heavy Truck', axles: [{ dx: 0, P: 30 }, { dx: -4.2, P: 45 }, { dx: -5.6, P: 45 }], length: 9.5 }
  };

  // ---------- geometry helpers ----------
  const len = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
  const memberCapacity = (m, L) => {
    const mat = MATERIALS[m.mat];
    const tension = PHI * mat.fy * mat.A;
    if (mat.kind === 'cable') return { tension, compression: 0, euler: 0, squash: 0 };
    const squash = mat.fy * mat.A;
    const euler = Math.PI * Math.PI * mat.E * mat.I / (L * L);
    return { tension, compression: PHI * Math.min(squash, euler), euler, squash };
  };

  function designCost(design, level) {
    const anchorKeys = new Set((level.anchors || []).map((a) => key(a.x, a.y)));
    let cost = 0, weight = 0;
    for (const m of design.members) {
      const a = design.joints[m.a], b = design.joints[m.b], L = len(a, b), mat = MATERIALS[m.mat];
      cost += mat.cost * L; weight += mat.w * L;
    }
    const joints = design.joints.filter((j) => !anchorKeys.has(key(j.x, j.y))).length;
    cost += joints * JOINT_COST;
    return { cost: Math.round(cost), weight: Math.round(weight * 10) / 10, joints };
  }
  const key = (x, y) => `${Math.round(x * 100)},${Math.round(y * 100)}`;

  // ---------- linear algebra ----------
  // LU decomposition with partial pivoting. Returns null-pivot index if singular.
  function luFactor(A, n) {
    const piv = new Int32Array(n);
    let scale = 0;
    for (let i = 0; i < n * n; i++) scale = Math.max(scale, Math.abs(A[i]));
    const tol = Math.max(scale, 1) * 1e-10;
    for (let k = 0; k < n; k++) {
      let p = k, best = Math.abs(A[k * n + k]);
      for (let r = k + 1; r < n; r++) { const v = Math.abs(A[r * n + k]); if (v > best) { best = v; p = r; } }
      if (best < tol) return { singular: k };
      piv[k] = p;
      if (p !== k) for (let c = 0; c < n; c++) { const t = A[k * n + c]; A[k * n + c] = A[p * n + c]; A[p * n + c] = t; }
      const d = A[k * n + k];
      for (let r = k + 1; r < n; r++) {
        const f = (A[r * n + k] /= d);
        if (f !== 0) for (let c = k + 1; c < n; c++) A[r * n + c] -= f * A[k * n + c];
      }
    }
    return { A, piv, n };
  }
  function luSolve(lu, b) {
    const { A, piv, n } = lu, x = Float64Array.from(b);
    for (let k = 0; k < n; k++) { const p = piv[k]; if (p !== k) { const t = x[k]; x[k] = x[p]; x[p] = t; } }
    for (let r = 1; r < n; r++) { let s = x[r]; for (let c = 0; c < r; c++) s -= A[r * n + c] * x[c]; x[r] = s; }
    for (let r = n - 1; r >= 0; r--) { let s = x[r]; for (let c = r + 1; c < n; c++) s -= A[r * n + c] * x[c]; x[r] = s / A[r * n + r]; }
    return x;
  }

  // ---------- model ----------
  // supports: map jointIndex -> 'pin' | 'roller'
  function buildModel(design, supports) {
    const nJ = design.joints.length;
    const dofIndex = new Int32Array(nJ * 2).fill(-1);
    let n = 0;
    for (let j = 0; j < nJ; j++) {
      const s = supports[j];
      if (s !== 'pin') dofIndex[j * 2] = n++;           // x free unless pinned
      if (s !== 'pin' && s !== 'roller') dofIndex[j * 2 + 1] = n++; // y free unless supported
      if (s === 'roller') { /* x free, y fixed */ }
    }
    const geo = design.members.map((m) => {
      const a = design.joints[m.a], b = design.joints[m.b];
      const L = len(a, b), c = (b.x - a.x) / L, s = (b.y - a.y) / L, mat = MATERIALS[m.mat];
      return { L, c, s, k: mat.E * mat.A / L, cable: mat.kind === 'cable' };
    });
    return { nJ, n, dofIndex, geo };
  }

  function assemble(model, design, active) {
    const { n, dofIndex, geo } = model;
    const K = new Float64Array(n * n);
    design.members.forEach((m, i) => {
      if (!active[i]) return;
      const { c, s, k } = geo[i];
      const d = [dofIndex[m.a * 2], dofIndex[m.a * 2 + 1], dofIndex[m.b * 2], dofIndex[m.b * 2 + 1]];
      const v = [-c, -s, c, s];
      for (let p = 0; p < 4; p++) { if (d[p] < 0) continue; for (let q = 0; q < 4; q++) { if (d[q] < 0) continue; K[d[p] * n + d[q]] += k * v[p] * v[q]; } }
    });
    return K;
  }

  // Solve one load case with cable slackening. loads: Float64Array(nJ*2) of joint forces (kN, y up).
  function solveCase(model, design, loads, cache) {
    const nm = design.members.length;
    let active = design.members.map(() => true);
    for (let iter = 0; iter < 12; iter++) {
      const sig = active.map((a) => (a ? 1 : 0)).join('');
      let lu = cache.get(sig);
      if (!lu) {
        const K = assemble(model, design, active);
        lu = model.n ? luFactor(K, model.n) : { A: K, piv: new Int32Array(0), n: 0 };
        cache.set(sig, lu);
      }
      if (lu.singular !== undefined) return { unstable: true, dof: lu.singular, active };
      const f = new Float64Array(model.n);
      for (let j = 0; j < model.nJ * 2; j++) { const d = model.dofIndex[j]; if (d >= 0) f[d] = loads[j]; }
      const u = model.n ? luSolve(lu, f) : new Float64Array(0);
      const disp = new Float64Array(model.nJ * 2);
      for (let j = 0; j < model.nJ * 2; j++) { const d = model.dofIndex[j]; disp[j] = d >= 0 ? u[d] : 0; }
      const N = new Float64Array(nm);
      let changed = false;
      design.members.forEach((m, i) => {
        if (!active[i]) return;
        const { c, s, k } = model.geo[i];
        N[i] = k * (c * (disp[m.b * 2] - disp[m.a * 2]) + s * (disp[m.b * 2 + 1] - disp[m.a * 2 + 1]));
        if (model.geo[i].cable && N[i] < -1e-9) { active = active.slice(); active[i] = false; changed = true; }
      });
      if (!changed) return { N, disp, active };
    }
    return { unstable: true, dof: -1, active };
  }

  // ---------- level-aware analysis ----------
  function supportsFor(design, level) {
    const sup = {};
    (level.anchors || []).forEach((a) => {
      const j = design.joints.findIndex((p) => Math.abs(p.x - a.x) < 1e-6 && Math.abs(p.y - a.y) < 1e-6);
      if (j >= 0) sup[j] = a.type || 'pin';
    });
    return sup;
  }

  // Deck: road members must tile [x0, x1] at deck level y = level.deckY with no gaps or overlaps.
  function roadChain(design, level) {
    const y = level.deckY, x0 = level.gap[0], x1 = level.gap[1];
    const segs = [];
    design.members.forEach((m, i) => {
      if (m.mat !== 'road') return;
      const a = design.joints[m.a], b = design.joints[m.b];
      if (Math.abs(a.y - y) > 1e-6 || Math.abs(b.y - y) > 1e-6) return;
      segs.push(a.x < b.x ? { i, xa: a.x, xb: b.x, ja: m.a, jb: m.b } : { i, xa: b.x, xb: a.x, ja: m.b, jb: m.a });
    });
    segs.sort((p, q) => p.xa - q.xa);
    let x = x0;
    const chain = [];
    for (const s of segs) {
      if (Math.abs(s.xa - x) < 1e-6) { chain.push(s); x = s.xb; }
      else if (s.xa > x + 1e-6) return { ok: false, gapAt: x, chain };
      if (x >= x1 - 1e-6) break;
    }
    return x >= x1 - 1e-6 ? { ok: true, chain } : { ok: false, gapAt: x, chain };
  }

  function deadLoads(design, nJ) {
    const F = new Float64Array(nJ * 2);
    design.members.forEach((m) => {
      const W = MATERIALS[m.mat].w * len(design.joints[m.a], design.joints[m.b]);
      F[m.a * 2 + 1] -= W / 2; F[m.b * 2 + 1] -= W / 2;
    });
    return F;
  }
  function liveLoads(chain, vehicle, front, nJ) {
    const F = new Float64Array(nJ * 2);
    for (const ax of vehicle.axles) {
      const x = front + ax.dx;
      const s = chain.find((c) => x >= c.xa - 1e-9 && x <= c.xb + 1e-9);
      if (!s) continue;
      const t = (x - s.xa) / (s.xb - s.xa);
      F[s.ja * 2 + 1] -= ax.P * (1 - t);
      F[s.jb * 2 + 1] -= ax.P * t;
    }
    return F;
  }

  // Validate geometry against level rules. Returns list of problems (empty = buildable).
  function validate(design, level) {
    const issues = [];
    if (!design || !Array.isArray(design.joints) || !Array.isArray(design.members)) return [{ code: 'format', msg: 'Invalid design' }];
    if (design.joints.length > 120 || design.members.length > 300) issues.push({ code: 'size', msg: 'Design too large' });
    const z = level.zone;
    const anchorKeys = new Set(level.anchors.map((a) => key(a.x, a.y)));
    const seen = new Set();
    design.joints.forEach((j, i) => {
      if (typeof j.x !== 'number' || typeof j.y !== 'number' || !isFinite(j.x) || !isFinite(j.y)) { issues.push({ code: 'format', msg: 'Bad joint', joint: i }); return; }
      const k = key(j.x, j.y);
      if (seen.has(k)) issues.push({ code: 'dup', msg: 'Duplicate joint', joint: i });
      seen.add(k);
      if (anchorKeys.has(k)) return;
      if (j.x < z.x0 - 1e-6 || j.x > z.x1 + 1e-6 || j.y < z.y0 - 1e-6 || j.y > z.y1 + 1e-6) issues.push({ code: 'zone', msg: 'Joint outside build zone', joint: i });
    });
    const pairs = new Set();
    const allowed = new Set(level.materials || MATERIAL_ORDER);
    design.members.forEach((m, i) => {
      if (!MATERIALS[m.mat] || !allowed.has(m.mat)) { issues.push({ code: 'mat', msg: 'Material not allowed', member: i }); return; }
      if (!design.joints[m.a] || !design.joints[m.b] || m.a === m.b) { issues.push({ code: 'format', msg: 'Bad member', member: i }); return; }
      const L = len(design.joints[m.a], design.joints[m.b]);
      if (L > MATERIALS[m.mat].maxLen + 1e-6) issues.push({ code: 'long', msg: `${MATERIALS[m.mat].short} longer than ${MATERIALS[m.mat].maxLen} m`, member: i });
      if (m.mat === 'road' && (Math.abs(design.joints[m.a].y - level.deckY) > 1e-6 || Math.abs(design.joints[m.b].y - level.deckY) > 1e-6)) issues.push({ code: 'roadlevel', msg: 'Road must be at deck level', member: i });
      const pk = m.a < m.b ? `${m.a}-${m.b}` : `${m.b}-${m.a}`;
      if (pairs.has(pk)) issues.push({ code: 'dupm', msg: 'Duplicate member', member: i });
      pairs.add(pk);
    });
    return issues;
  }

  /**
   * Full bridge test: moves the vehicle across, checks strength at every step and deflection.
   * Returns { pass, cost, weight, failure?, maxUtil, maxDefl, deflLimit, steps:[...] (if keepSteps) }
   */
  function testBridge(design, level, opts) {
    opts = opts || {};
    const issues = validate(design, level);
    const costInfo = designCost(design, level);
    const base = Object.assign({ pass: false, maxUtil: 0, maxDefl: 0, deflLimit: (level.gap[1] - level.gap[0]) / (level.deflLimit || 300) }, costInfo);
    if (issues.length) return Object.assign(base, { failure: { mode: 'invalid', msg: issues[0].msg, member: issues[0].member, joint: issues[0].joint }, issues });
    const road = roadChain(design, level);
    if (!road.ok) return Object.assign(base, { failure: { mode: 'road', msg: 'The road has a gap', x: road.gapAt } });
    const supports = supportsFor(design, level);
    const model = buildModel(design, supports);
    const cache = new Map();
    const vehicle = VEHICLES[level.vehicle];
    const nJ = design.joints.length;
    const D = deadLoads(design, nJ);
    const caps = design.members.map((m) => memberCapacity(m, len(design.joints[m.a], design.joints[m.b])));
    const x0 = level.gap[0], x1 = level.gap[1];
    const wb = -Math.min(...vehicle.axles.map((a) => a.dx));
    const step = opts.step || 0.25;
    const steps = [];
    let maxUtil = 0, maxDefl = 0, failure = null;
    const roadJoints = new Set(); road.chain.forEach((c) => { roadJoints.add(c.ja); roadJoints.add(c.jb); });

    // dead load alone first (a bridge that can't hold itself up fails before traffic arrives)
    const positions = [null];
    for (let f = x0; f <= x1 + wb + 1e-9; f += step) positions.push(Math.round(f * 1000) / 1000);
    for (const front of positions) {
      const Lv = front === null ? new Float64Array(nJ * 2) : liveLoads(road.chain, vehicle, front, nJ);
      const F = new Float64Array(nJ * 2), Fs = new Float64Array(nJ * 2);
      for (let k = 0; k < nJ * 2; k++) { F[k] = DEAD_F * D[k] + LIVE_F * Lv[k]; Fs[k] = D[k] + Lv[k]; }
      const r = solveCase(model, design, F, cache);
      if (r.unstable) {
        const j = r.dof >= 0 ? jointOfDof(model, r.dof) : -1;
        failure = { mode: 'unstable', msg: 'The structure is a mechanism: it can fold without bending any member. Add triangles.', joint: j, front };
        if (opts.keepSteps) steps.push({ front, unstable: true });
        break;
      }
      const rs = solveCase(model, design, Fs, cache);
      let defl = 0;
      if (!rs.unstable) roadJoints.forEach((j) => { defl = Math.max(defl, -rs.disp[j * 2 + 1]); });
      maxDefl = Math.max(maxDefl, defl);
      const util = new Float64Array(design.members.length);
      let worst = -1, worstU = 0;
      design.members.forEach((m, i) => {
        const N = r.N[i];
        let u;
        if (!r.active[i]) u = 0; // slack cable
        else if (N >= 0) u = N / caps[i].tension;
        else u = caps[i].compression > 0 ? -N / caps[i].compression : Infinity;
        util[i] = u;
        if (u > worstU) { worstU = u; worst = i; }
      });
      maxUtil = Math.max(maxUtil, worstU);
      if (opts.keepSteps) steps.push({ front, N: Array.from(r.N), util: Array.from(util), disp: Array.from(rs.unstable ? r.disp : rs.disp), active: r.active.slice() });
      if (worstU > 1 + 1e-9) {
        const m = design.members[worst], N = r.N[worst], c = caps[worst];
        const mode = N >= 0 ? 'tension' : c.euler < c.squash ? 'buckling' : 'crushing';
        failure = { mode, member: worst, N, capacity: N >= 0 ? c.tension : c.compression, util: worstU, front,
          msg: mode === 'tension' ? `${MATERIALS[m.mat].short} pulled apart (yield)` : mode === 'buckling' ? `${MATERIALS[m.mat].short} buckled under compression` : `${MATERIALS[m.mat].short} crushed under compression` };
        break;
      }
    }
    if (!failure && maxDefl > base.deflLimit + 1e-9) failure = { mode: 'deflection', msg: `Deck sagged ${(maxDefl * 1000).toFixed(0)} mm (limit ${(base.deflLimit * 1000).toFixed(0)} mm)` };
    if (!failure && level.budget && costInfo.cost > level.budget) failure = { mode: 'budget', msg: `Over budget by $${(costInfo.cost - level.budget).toLocaleString('en-US')}` };
    const out = Object.assign(base, { pass: !failure, failure, maxUtil, maxDefl });
    if (opts.keepSteps) out.steps = steps;
    return out;
  }
  function jointOfDof(model, dof) {
    for (let j = 0; j < model.dofIndex.length; j++) if (model.dofIndex[j] === dof) return Math.floor(j / 2);
    return -1;
  }

  // Static analysis of an arbitrary truss with explicit joint loads (used by Calc Challenges and tests).
  function analyse(joints, members, supports, loads) {
    const design = { joints, members: members.map((m) => ({ a: m[0], b: m[1], mat: 's150' })) };
    const sup = {}; supports.forEach(([j, t]) => { sup[j] = t; });
    const model = buildModel(design, sup);
    const F = new Float64Array(joints.length * 2);
    loads.forEach(([j, fx, fy]) => { F[j * 2] += fx; F[j * 2 + 1] += fy; });
    const r = solveCase(model, design, F, new Map());
    if (r.unstable) return { unstable: true };
    // reactions = K_full u − F at supported dofs, computed from member forces
    const R = new Float64Array(joints.length * 2);
    design.members.forEach((m, i) => {
      const { c, s } = model.geo[i], N = r.N[i];
      R[m.a * 2] += N * c; R[m.a * 2 + 1] += N * s; R[m.b * 2] -= N * c; R[m.b * 2 + 1] -= N * s;
    });
    const reactions = {};
    Object.keys(sup).forEach((j) => { reactions[j] = { x: -(R[j * 2] + F[j * 2]), y: -(R[j * 2 + 1] + F[j * 2 + 1]) }; });
    // R holds the sum of member forces acting on the joint, so reaction = −(R + F) gives equilibrium
    return { N: Array.from(r.N), reactions };
  }

  function starsFor(level, result) {
    if (!result.pass) return 0;
    if (result.cost <= level.stars[1]) return 3;
    if (result.cost <= level.stars[0]) return 2;
    return 1;
  }

  return { MATERIALS, MATERIAL_ORDER, VEHICLES, PHI, DEAD_F, LIVE_F, JOINT_COST, memberCapacity, designCost, validate, roadChain, testBridge, analyse, starsFor, key, len };
});
