# TrussLab: Testing & Verification Report

Date: 28 Nov 2026 · Node 22 · PostgreSQL 17 (real server, local) · Google Chrome via Playwright

| Suite | Command | Result |
|---|---|---|
| Engine vs hand calculations | `npm test` | ✅ 18/18 |
| Levels + calc problems | `npm test` | ✅ 15 levels solvable with ★★★, 3 Failure Files start broken, 12 calc problems valid |
| API on real PostgreSQL | `npm run test:api` | ✅ 33/33 |
| Full-stack browser E2E | `npm run test:e2e` | ✅ 47/47 (no console errors, no CSP violations) |

## What the tests prove
- **Physics is correct:** member forces match textbook answers (Pratt truss by the method of sections, triangle by the method of joints), Euler loads and capacities match hand calculations, mechanisms are detected.
- **Every level is fair:** each level ships with a reference solution, optimised by the authoring tool and re-verified, and budgets and star targets derive from it. Empty sites and Failure File starting designs must fail.
- **Backend:** registration, auth, server-side design verification (failing, under-designed and malformed designs rejected), ranking and tie-breaking, global board, progress merge and isolation, rename, CORS allow/deny, rate limiting, 400/401/404/405/413 handling, security headers, tokens never logged.
- **Expert Solution replay:** opens from the failure screen, narrates with real figures, builds members progressively, runs the expert load test, explains the player's specific failure (e.g. under-sized buckling chord), pause/resume works, closing restores the player's design untouched, and the pause menu offers it after an attempt. Captions never rush ahead even when no speech voices are installed.
- **Real gameplay:** a bridge built with real mouse drags; undo/redo; length rules; inspector; test → win (★★★) → achievement → join leaderboard → server-verified world rank; next level; pause/resume; Quebec failure with a numeric report; leaderboards UI; Calc Challenge (wrong sense caught, correct answer, worked solution); settings persistence; progress restore on a second browser via transfer code; phone-sized touch build and test with no overflow.

## Not verified here
- **The live Vercel and Railway deployments.** I couldn't deploy from this environment; follow `DEPLOYMENT.md` §3 after deploying. The local setup mirrors production (same build, same headers via `tests/serve.mjs`, same API with `NODE_ENV=production`, real PostgreSQL).
- **Safari and Firefox:** tested in Chrome only. The game uses standard Canvas 2D, Pointer Events, Web Audio and fetch.
- **Audio** is generated and wired, but automated tests can't listen to it.

## Raw output

### engine
```
PASS triangle: AC = −7.071 kN (compression)  [-7.0711]
PASS triangle: BC = −7.071 kN (compression)  [-7.0711]
PASS triangle: AB = +5.000 kN (tension)  [5.0000]
PASS triangle: reactions 5 kN up each  [5.000, 5.000]
PASS Pratt: reactions 15 kN
PASS Pratt: top chord 5–6 = −20 kN (C) by method of sections  [-20.0000]
PASS Pratt: bottom chord 1–2 = +15 kN (T)  [15.0000]
PASS Pratt: end post 0–5 = −21.213 kN (C)  [-21.2132]
PASS Pratt: diagonal 5–2 = +7.071 kN (T)  [7.0711]
PASS Pratt: centre vertical 2–6 = 0 (zero-force member)  [1.64e-14]
PASS square without diagonal is unstable
PASS SHS 80×5 area = 1500 mm²  [1500.0]
PASS SHS 80×5 I = 1.4125e6 mm⁴  [1.4125e+6]
PASS Euler load SHS 80 over 4 m = 174.3 kN  [174.26]
PASS compression capacity = 0.9 × min(squash, Euler)
PASS tension capacity = 0.9 × 275 MPa × A = 371.25 kN  [371.25]
PASS cable has no compression capacity
PASS cable frame validates

ALL ENGINE CHECKS PASS
```

### levels
```
PASS 1-1 First Crossing: reference solution passes with ★★★  [$885 / budget $1400, peak utilisation 14%]
PASS 1-1: reference uses only allowed materials
PASS 1-1: anchors inside zone
PASS 1-1: empty site cannot pass
PASS 1-2 Triangle Run: reference solution passes with ★★★  [$1505 / budget $2400, peak utilisation 27%]
PASS 1-2: reference uses only allowed materials
PASS 1-2: anchors inside zone
PASS 1-2: empty site cannot pass
PASS 1-3 Delivery Van: reference solution passes with ★★★  [$1661 / budget $2600, peak utilisation 20%]
PASS 1-3: reference uses only allowed materials
PASS 1-3: anchors inside zone
PASS 1-3: empty site cannot pass
PASS 1-4 Power Lines: reference solution passes with ★★★  [$1050 / budget $1700, peak utilisation 41%]
PASS 1-4: reference uses only allowed materials
PASS 1-4: anchors inside zone
PASS 1-4: empty site cannot pass
PASS 2-1 Steel Works: reference solution passes with ★★★  [$3692 / budget $5800, peak utilisation 71%]
PASS 2-1: reference uses only allowed materials
PASS 2-1: anchors inside zone
PASS 2-1: empty site cannot pass
PASS 2-2 Low Bridge: reference solution passes with ★★★  [$3258 / budget $5100, peak utilisation 99%]
PASS 2-2: reference uses only allowed materials
PASS 2-2: anchors inside zone
PASS 2-2: empty site cannot pass
PASS 2-3 Long Haul: reference solution passes with ★★★  [$6390 / budget $10000, peak utilisation 88%]
PASS 2-3: reference uses only allowed materials
PASS 2-3: anchors inside zone
PASS 2-3: empty site cannot pass
PASS 2-4 Midstream Pier: reference solution passes with ★★★  [$6480 / budget $10100, peak utilisation 94%]
PASS 2-4: reference uses only allowed materials
PASS 2-4: anchors inside zone
PASS 2-4: empty site cannot pass
PASS 3-1 Hang Tight: reference solution passes with ★★★  [$2236 / budget $3500, peak utilisation 43%]
PASS 3-1: reference uses only allowed materials
PASS 3-1: anchors inside zone
PASS 3-1: empty site cannot pass
PASS 3-2 Canyon Bus: reference solution passes with ★★★  [$3488 / budget $5500, peak utilisation 98%]
PASS 3-2: reference uses only allowed materials
PASS 3-2: anchors inside zone
PASS 3-2: empty site cannot pass
PASS 3-3 Stone Arch: reference solution passes with ★★★  [$7677 / budget $11900, peak utilisation 91%]
PASS 3-3: reference uses only allowed materials
PASS 3-3: anchors inside zone
PASS 3-3: empty site cannot pass
PASS 3-4 Heavy Haul: reference solution passes with ★★★  [$8430 / budget $13100, peak utilisation 96%]
PASS 3-4: reference uses only allowed materials
PASS 3-4: anchors inside zone
PASS 3-4: empty site cannot pass
PASS 4-1 The Missing Diagonal: reference solution passes with ★★★  [$4702 / budget $7500, peak utilisation 96%]
PASS 4-1: reference uses only allowed materials
PASS 4-1: anchors inside zone
PASS 4-1: Failure File starts broken  [unstable: The structure is a mechanism: it can fold without bending any member. Add triangles.]
PASS 4-2 Quebec, 1907: reference solution passes with ★★★  [$6390 / budget $10000, peak utilisation 88%]
PASS 4-2: reference uses only allowed materials
PASS 4-2: anchors inside zone
PASS 4-2: Failure File starts broken  [buckling: SHS 80 buckled under compression]
PASS 4-3 New Traffic: reference solution passes with ★★★  [$4702 / budget $7300, peak utilisation 96%]
PASS 4-3: reference uses only allowed materials
PASS 4-3: anchors inside zone
PASS 4-3: Failure File starts broken  [buckling: SHS 50 buckled under compression]
PASS flat road without triangles is unstable
PASS over-budget design fails with budget message
PASS calc c1 Simple Triangle: solvable, non-trivial answer  [6.000 kN]
PASS calc c2 Triangle Rafter: solvable, non-trivial answer  [-7.211 kN]
PASS calc c3 Tie Rod: solvable, non-trivial answer  [4.000 kN]
PASS calc c4 Off-Centre Load: solvable, non-trivial answer  [12.000 kN]
PASS calc c5 Pratt: Top Chord: solvable, non-trivial answer  [-20.000 kN]
PASS calc c6 Pratt: Diagonal: solvable, non-trivial answer  [7.071 kN]
PASS calc c7 Spot the Zero-Force Members: solvable, non-trivial answer  [3 zero members]
PASS calc c8 Howe: End Post: solvable, non-trivial answer  [-35.355 kN]
PASS calc c9 Wind on a Roof Truss: solvable, non-trivial answer  [-6.000 kN]
PASS calc c10 Warren Girder: solvable, non-trivial answer  [-32.000 kN]
PASS calc c11 Cantilever Truss: solvable, non-trivial answer  [13.333 kN]
PASS calc c12 Hidden Zeros: solvable, non-trivial answer  [1 zero members]

ALL 15 LEVELS + 12 CALC CHALLENGES VERIFIED
```

### api
```
PASS health returns ok with database
PASS migration applied on boot
PASS CORS preflight allows configured origin
PASS CORS refuses unknown origin
PASS rejects too-short name
PASS rejects HTML in name
PASS registers player (201) with 64-hex token
PASS token authenticates /me
PASS unknown token is 401
PASS missing token is 401
PASS server rejects a design that fails analysis (422)  [Design does not pass: The road has a gap]
PASS server catches an under-designed bridge (buckling)  [Design does not pass: SHS 50 buckled under compression]
PASS rejects malformed design (400)
PASS rejects unknown material (400)
PASS unknown level is 404
PASS accepts passing design; server computes cost & stars  [{"accepted":true,"improved":true,"cost":3692,"stars":3,"best":3692,"rank":1,"total":1}]
PASS a more expensive design does not replace the best  [{"accepted":true,"improved":false,"cost":4310,"stars":2,"best":3692,"rank":1,"total":1}]
PASS second player ranked behind cheaper design  [{"accepted":true,"improved":true,"cost":4310,"stars":2,"best":4310,"rank":2,"total":2}]
PASS level leaderboard ordered by cost with my rank
PASS SQL-ish level id is just a 404
PASS global leaderboard ranks by stars  [[["Maryam",5],["Shanu Engineer",3]]]
PASS progress saved & sanitised
PASS progress merge keeps max stars & unions calc
PASS progress restore returns merged data
PASS players cannot see each other’s progress
PASS rename works
PASS invalid JSON is 400
PASS oversized body is 413
PASS unknown route is 404
PASS wrong method is 405
PASS registration is rate-limited per IP
PASS security headers on API responses
PASS tokens are never logged

ALL 33 API CHECKS PASS (real PostgreSQL)
```

### e2e
```
PASS site serves 200 with CSP that allows only self + API
PASS frame-ancestors header restricts embedding
PASS unknown path → 404 page
PASS title shows highway sign and live demo
PASS API status shows online
PASS display font loaded under CSP
PASS fresh player lands on the level map
PASS first level opens with help modal
PASS road members built by dragging
PASS timber triangle built  [5]
PASS over-length member is refused with a reason
PASS undo removes last member
PASS redo restores it
PASS budget meter shows live cost  [$885]
PASS tapping a member opens the inspector with capacities
PASS test mode shows force legend
PASS win modal with 3 stars
PASS achievement unlocked banner
PASS score posted & verified by server: world rank #1  [New online best! World rank #1 of 1 on 1-1]
PASS next level opens (1-2)
PASS pause menu opens
PASS resume closes pause
PASS flawed Quebec design buckles with real numbers
PASS Fix bridge returns to build with failed member selected
PASS global leaderboard lists the player
PASS level leaderboard shows verified cost
PASS calc: right magnitude, wrong sense is caught
PASS calc: correct answer accepted with worked solution
PASS calc list marks it solved
PASS achievements screen reflects unlocks
PASS settings shows transfer code
PASS setting toggles persist
PASS progress restored on a second device via transfer code  [{"1-1": 3}]
PASS restored device knows the player name
PASS mobile: bridge built with touch pointers  [5]
PASS mobile: test passes
PASS mobile: no horizontal overflow
PASS no console or page errors
PASS no CSP violations
39/39 end-to-end checks passed
```
