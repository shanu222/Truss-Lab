/* TrussLab Calc Challenges: textbook truss problems. Answers are computed by the engine at runtime,
 * never hard-coded, so the solution shown is always consistent with the physics. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TL = Object.assign(root.TL || {}, { calc: api });
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  // j: joints [x,y] (m), m: members [a,b], s: supports [joint,'pin'|'roller'], f: loads [joint, Fx, Fy] (kN, y up)
  // q: { type:'member', member } | { type:'reaction', joint, dir:'x'|'y' } | { type:'zero' }
  const P = [
    { id: 'c1', title: 'Simple Triangle', difficulty: 1, method: 'Method of joints',
      j: [[0, 0], [4, 0], [2, 3]], m: [[0, 2], [1, 2], [0, 1]], s: [[0, 'pin'], [1, 'roller']], f: [[2, 0, -12]],
      q: { type: 'reaction', joint: 1, dir: 'y' } },
    { id: 'c2', title: 'Triangle Rafter', difficulty: 1, method: 'Method of joints',
      j: [[0, 0], [4, 0], [2, 3]], m: [[0, 2], [1, 2], [0, 1]], s: [[0, 'pin'], [1, 'roller']], f: [[2, 0, -12]],
      q: { type: 'member', member: 0 } },
    { id: 'c3', title: 'Tie Rod', difficulty: 1, method: 'Method of joints',
      j: [[0, 0], [4, 0], [2, 3]], m: [[0, 2], [1, 2], [0, 1]], s: [[0, 'pin'], [1, 'roller']], f: [[2, 0, -12]],
      q: { type: 'member', member: 2 } },
    { id: 'c4', title: 'Off-Centre Load', difficulty: 2, method: 'Equilibrium of the whole truss',
      j: [[0, 0], [3, 0], [6, 0], [9, 0], [3, 3], [6, 3]], m: [[0, 1], [1, 2], [2, 3], [4, 5], [0, 4], [5, 3], [1, 4], [2, 5], [4, 2]],
      s: [[0, 'pin'], [3, 'roller']], f: [[1, 0, -18]], q: { type: 'reaction', joint: 0, dir: 'y' } },
    { id: 'c5', title: 'Pratt: Top Chord', difficulty: 2, method: 'Method of sections',
      j: [[0, 0], [3, 0], [6, 0], [9, 0], [12, 0], [3, 3], [6, 3], [9, 3]],
      m: [[0, 1], [1, 2], [2, 3], [3, 4], [5, 6], [6, 7], [0, 5], [7, 4], [1, 5], [2, 6], [3, 7], [5, 2], [7, 2]],
      s: [[0, 'pin'], [4, 'roller']], f: [[1, 0, -10], [2, 0, -10], [3, 0, -10]], q: { type: 'member', member: 4 } },
    { id: 'c6', title: 'Pratt: Diagonal', difficulty: 2, method: 'Method of sections',
      j: [[0, 0], [3, 0], [6, 0], [9, 0], [12, 0], [3, 3], [6, 3], [9, 3]],
      m: [[0, 1], [1, 2], [2, 3], [3, 4], [5, 6], [6, 7], [0, 5], [7, 4], [1, 5], [2, 6], [3, 7], [5, 2], [7, 2]],
      s: [[0, 'pin'], [4, 'roller']], f: [[1, 0, -10], [2, 0, -10], [3, 0, -10]], q: { type: 'member', member: 11 } },
    { id: 'c7', title: 'Spot the Zero-Force Members', difficulty: 2, method: 'Zero-force member rules',
      j: [[0, 0], [3, 0], [6, 0], [9, 0], [12, 0], [3, 3], [6, 3], [9, 3]],
      m: [[0, 1], [1, 2], [2, 3], [3, 4], [5, 6], [6, 7], [0, 5], [7, 4], [1, 5], [2, 6], [3, 7], [5, 2], [7, 2]],
      s: [[0, 'pin'], [4, 'roller']], f: [[2, 0, -20]], q: { type: 'zero' } },
    { id: 'c8', title: 'Howe: End Post', difficulty: 3, method: 'Method of joints',
      j: [[0, 0], [4, 0], [8, 0], [12, 0], [16, 0], [4, 4], [8, 4], [12, 4]],
      m: [[0, 1], [1, 2], [2, 3], [3, 4], [5, 6], [6, 7], [0, 5], [7, 4], [1, 5], [2, 6], [3, 7], [1, 6], [3, 6]],
      s: [[0, 'pin'], [4, 'roller']], f: [[1, 0, -15], [2, 0, -20], [3, 0, -15]], q: { type: 'member', member: 6 } },
    { id: 'c9', title: 'Wind on a Roof Truss', difficulty: 3, method: 'Equilibrium with horizontal load',
      j: [[0, 0], [8, 0], [4, 3], [2, 1.5], [6, 1.5], [4, 0]], m: [[0, 3], [3, 2], [2, 4], [4, 1], [0, 5], [5, 1], [3, 5], [5, 2], [5, 4]],
      s: [[0, 'pin'], [1, 'roller']], f: [[2, 0, -10], [3, 6, -5]], q: { type: 'reaction', joint: 0, dir: 'x' } },
    { id: 'c10', title: 'Warren Girder', difficulty: 3, method: 'Method of sections',
      j: [[0, 0], [4, 0], [8, 0], [12, 0], [2, 3], [6, 3], [10, 3]],
      m: [[0, 1], [1, 2], [2, 3], [4, 5], [5, 6], [0, 4], [4, 1], [1, 5], [5, 2], [2, 6], [6, 3]],
      s: [[0, 'pin'], [3, 'roller']], f: [[1, 0, -24], [2, 0, -24]], q: { type: 'member', member: 3 } },
    { id: 'c11', title: 'Cantilever Truss', difficulty: 3, method: 'Method of joints from the free end',
      j: [[0, 0], [0, 3], [4, 0], [4, 3], [8, 0]], m: [[1, 3], [0, 2], [2, 4], [3, 4], [2, 3], [1, 2]],
      s: [[0, 'pin'], [1, 'pin']], f: [[4, 0, -10]], q: { type: 'member', member: 0 } },
    { id: 'c12', title: 'Hidden Zeros', difficulty: 3, method: 'Zero-force member rules',
      j: [[0, 0], [4, 0], [8, 0], [12, 0], [16, 0], [4, 4], [8, 4], [12, 4]],
      m: [[0, 1], [1, 2], [2, 3], [3, 4], [5, 6], [6, 7], [0, 5], [7, 4], [1, 5], [2, 6], [3, 7], [1, 6], [3, 6]],
      s: [[0, 'pin'], [4, 'roller']], f: [[6, 0, -30]], q: { type: 'zero' } }
  ];
  const label = (i) => String.fromCharCode(65 + i);
  return { PROBLEMS: P, label };
});
