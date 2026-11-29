# TrussLab 🌉

**Real engineering. Real collapse.** Design truss bridges, send trucks across, and let real structural analysis decide whether they stand. Watch them buckle, snap and fall into the river when they don't.

A Resilience Technologies Labs game.

## What's in the game
- **15 levels in 4 worlds:** Willow Creek (timber & triangles), Iron River (steel & trucks), Red Canyon (cables, arches, heavy loads), and **Failure Files**, where you fix real-world flaws such as the slender chords of the 1907 Quebec Bridge.
- **Real structural engine:** direct stiffness method, Euler buckling, steel yield, tension-only cables, moving vehicle loads every 25 cm, LRFD-style load factors (1.2D + 1.6L), deflection limit L/300.
- **Live force heat map** (blue = tension, red = compression), deflection magnifier, force labels, and an inspector with every member's capacity and last-test utilisation.
- **Cinematic failures:** progressive collapse physics, buckling kinks, torn connections, splashes, slow motion and camera shake, then an engineer's report explaining exactly why it failed.
- **Expert Solution replay** (from the win, fail or pause screen): the verified reference design is built member by member with voice narration and captions explaining every engineering decision, using real numbers from the analysis. It's then load-tested and compared with the player's design: missing members in green, unnecessary ones in red, under-sized sections in orange. Narration uses the browser's built-in speech engine (no external service), with a voice toggle and pause/step controls.
- **12 Calc Challenges:** textbook truss problems (method of joints, method of sections, zero-force members) checked by the engine, with worked solutions.
- **Stars, budgets, 12 achievements, local saves**, plus **online leaderboards verified on the server** and **cross-device progress** via a transfer code.
- **Generated sound and music**, settings for audio, motion, labels and deflection scale, pause/resume, keyboard shortcuts, and touch controls.

## Architecture
| Part | Where | Why |
|---|---|---|
| Game (static) | **Vercel** | Plain HTML/CSS/JS, zero runtime dependencies, hashed assets on Vercel's CDN |
| API | **Railway** (Node 20, `pg` only) | Leaderboards, server-side score verification, progress sync |
| Database | **Railway PostgreSQL** | Players, verified best designs, progress backups |
| Cloudflare R2 / CDN | **Not used** | No uploads or media files: all art and audio are generated in code. Vercel already provides the CDN. |

`shared/` holds the structural engine, levels and calc problems. **The same code runs in the browser and on the server**, so every leaderboard score is re-analysed by the API before it's accepted.

```
frontend/   index.html, css/, js/ (game, renderer, audio, API client), public/ (fonts, favicon, og.png), build.mjs
backend/    src/ (server, config, db, migrate), migrations/001_init.sql
shared/     engine.js (structural solver), levels.js (generated), calc.js
tools/      author.cjs (level authoring + optimiser), gen.cjs
tests/      engine.test.mjs, levels.test.mjs, api.test.mjs, e2e.py, serve.mjs
docs/       DEPLOYMENT.md, TESTING-REPORT.md
```

## Commands
| Command | What it does |
|---|---|
| `npm install` | Installs the only dependency (`pg`) |
| `npm run build` | Builds the frontend → `frontend/dist` (uses `API_URL`, `SITE_URL` if set) |
| `npm start` | Starts the API (needs `DATABASE_URL`; runs migrations automatically) |
| `npm test` | Engine validation vs hand calculations + all levels/calc problems verified |
| `npm run test:api` | 33 API checks against a real Postgres (`TEST_DATABASE_URL`, disposable!) |
| `npm run test:e2e` | 39 browser checks of the full stack (`TEST_DATABASE_URL`, Python Playwright, Chrome) |
| `npm run preview` | Serves `frontend/dist` locally with the production headers |
| `npm run levels` | Regenerates `shared/levels.js` from `tools/author.cjs` |

## Android app
Native Android app (Capacitor 8, AdMob, Play-ready): see **[docs/ANDROID.md](docs/ANDROID.md)** and the store listing kit in **[store/](store/LISTING.md)**.

## Deploy
See **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)**: step-by-step Railway + Postgres + Vercel setup, and every environment variable explained.

## Engineering model (stated honestly)
- **Joints** are pins; **members** carry axial force only. Each 2D truss represents one of the bridge's two side trusses, so live loads are per truss.
- **Steel** S275 (Fy 275 MPa, E 200 GPa). Square hollow sections, with A and I computed from real dimensions. **Timber** glulam 15 MPa / 11 GPa. **Cable** Ø20 mm, 450 MPa, tension only.
- **Capacity:** φ = 0.9 × min(Fy·A, π²EI/L²) in compression (K = 1), φ·Fy·A in tension.
- **Deck:** stringers carry axle loads to the deck joints (simply supported). Deck bending isn't modelled.
- **Simplifications:** no connection design, no dynamic amplification, no lateral-torsional effects. The collapse animation is a visual physics simulation; the **pass/fail verdict comes from the analysis**.
