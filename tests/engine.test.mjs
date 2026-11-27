// Validates the structural engine against hand-calculated textbook results.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../shared/engine.js');

let fails = 0;
const near = (a, b, tol = 1e-3) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
function check(name, cond, detail) { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? '  [' + detail + ']' : ''}`); if (!cond) fails++; }

// 1. Symmetric triangle: A(0,0) pin, B(4,0) roller, C(2,2), 10 kN down at C.
{
  const r = E.analyse([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 2, y: 2 }], [[0, 2], [1, 2], [0, 1]], [[0, 'pin'], [1, 'roller']], [[2, 0, -10]]);
  check('triangle: AC = −7.071 kN (compression)', near(r.N[0], -7.0711), r.N[0].toFixed(4));
  check('triangle: BC = −7.071 kN (compression)', near(r.N[1], -7.0711), r.N[1].toFixed(4));
  check('triangle: AB = +5.000 kN (tension)', near(r.N[2], 5), r.N[2].toFixed(4));
  check('triangle: reactions 5 kN up each', near(r.reactions[0].y, 5) && near(r.reactions[1].y, 5), `${r.reactions[0].y.toFixed(3)}, ${r.reactions[1].y.toFixed(3)}`);
}
// 2. Pratt truss, 4 panels × 3 m, height 3 m, 10 kN at each interior bottom joint (Hibbeler-style).
{
  const J = [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 6, y: 0 }, { x: 9, y: 0 }, { x: 12, y: 0 }, { x: 3, y: 3 }, { x: 6, y: 3 }, { x: 9, y: 3 }];
  const M = [[0, 1], [1, 2], [2, 3], [3, 4], [5, 6], [6, 7], [0, 5], [7, 4], [1, 5], [2, 6], [3, 7], [5, 2], [7, 2]];
  const r = E.analyse(J, M, [[0, 'pin'], [4, 'roller']], [[1, 0, -10], [2, 0, -10], [3, 0, -10]]);
  // Hand calc: R = 15 kN each. Method of sections through panel 2: top chord 5-6: M about joint 2 → F·3 = 15·6 − 10·3 → F = −20 (C)
  check('Pratt: reactions 15 kN', near(r.reactions[0].y, 15) && near(r.reactions[4].y, 15));
  check('Pratt: top chord 5–6 = −20 kN (C) by method of sections', near(r.N[4], -20), r.N[4].toFixed(4));
  check('Pratt: bottom chord 1–2 = +15 kN (T)', near(r.N[1], 15), r.N[1].toFixed(4));
  check('Pratt: end post 0–5 = −21.213 kN (C)', near(r.N[6], -21.2132), r.N[6].toFixed(4));
  check('Pratt: diagonal 5–2 = +7.071 kN (T)', near(r.N[11], 7.0711), r.N[11].toFixed(4));
  check('Pratt: centre vertical 2–6 = 0 (zero-force member)', near(r.N[9], 0, 1e-6), r.N[9].toExponential(2));
}
// 3. Unstable square (no diagonal) is detected as a mechanism.
{
  const r = E.analyse([{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 3 }, { x: 0, y: 3 }], [[0, 1], [1, 2], [2, 3], [3, 0]], [[0, 'pin'], [1, 'roller']], [[2, 1, 0]]);
  check('square without diagonal is unstable', r.unstable === true);
}
// 4. Section properties and capacities from real geometry.
{
  const m = E.MATERIALS.s80;
  check('SHS 80×5 area = 1500 mm²', near(m.A, 1500e-6), (m.A * 1e6).toFixed(1));
  check('SHS 80×5 I = 1.4125e6 mm⁴', near(m.I, 1.4125e-6), (m.I * 1e12).toExponential(4));
  const c = E.memberCapacity({ mat: 's80' }, 4);
  const euler = Math.PI ** 2 * 2e8 * 1.4125e-6 / 16;
  check('Euler load SHS 80 over 4 m = 174.3 kN', near(c.euler, euler) && near(c.euler, 174.26, 1e-3), c.euler.toFixed(2));
  check('compression capacity = 0.9 × min(squash, Euler)', near(c.compression, 0.9 * Math.min(275e3 * 1500e-6, euler)));
  check('tension capacity = 0.9 × 275 MPa × A = 371.25 kN', near(c.tension, 371.25), c.tension.toFixed(2));
  check('cable has no compression capacity', E.memberCapacity({ mat: 'cable' }, 5).compression === 0);
}
// 5. Cable goes slack in compression: X-braced panel with cables only one diagonal works per load direction.
{
  const joints = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }];
  const level = { anchors: [{ x: 0, y: 0, type: 'pin' }, { x: 4, y: 0, type: 'pin' }], gap: [0, 4], deckY: -99, zone: { x0: -1, x1: 5, y0: -1, y1: 5 }, vehicle: 'car', stars: [1e9, 1e9] };
  const design = { joints, members: [{ a: 0, b: 3, mat: 's80' }, { a: 1, b: 2, mat: 's80' }, { a: 3, b: 2, mat: 's80' }, { a: 0, b: 2, mat: 'cable' }, { a: 1, b: 3, mat: 'cable' }] };
  check('cable frame validates', E.validate(design, level).length === 0);
}
console.log(fails ? `\n${fails} FAILURE(S)` : '\nALL ENGINE CHECKS PASS');
process.exit(fails ? 1 : 0);
