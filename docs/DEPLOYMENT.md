# TrussLab: Deployment Guide

**Architecture:** frontend on **Vercel** · API on **Railway** · database on **Railway PostgreSQL**.
**Not used, on purpose:** Cloudflare R2 (no uploads or media files; all art and audio are generated in code) and Cloudflare CDN (Vercel already serves the static game from its edge network).

Deploy order: **Railway first** (you need the API URL), then **Vercel**, then go back and finish CORS on Railway.

---

## 1. Railway: PostgreSQL + API
1. railway.app → **New Project → Deploy from GitHub repo** → pick this repository.
2. In the project, click **+ New → Database → PostgreSQL**.
3. Open the API service → **Settings**:
   - **Root Directory:** leave empty (repo root; the API needs `shared/`).
   - Build/start come from `railway.json` (`npm start`, health check `/api/health`).
   - **Networking → Generate Domain** (e.g. `trusslab-api.up.railway.app`).
4. API service → **Variables**:

| Variable | Value | Who provides it |
|---|---|---|
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (Railway reference) | Railway (pick it from the dropdown) |
| `TOKEN_PEPPER` | random ≥ 32 chars, e.g. output of `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` | **You (secret)** |
| `ALLOWED_ORIGINS` | your Vercel URL **plus `https://localhost` for the Android app**, e.g. `https://trusslab.vercel.app,https://localhost` (comma-separate; add a custom domain too) | **You** (fill after step 2) |
| `NODE_ENV` | `production` | You |
| `DATABASE_SSL` | `auto` (default; no TLS on the private `*.railway.internal` network) | optional |
| `PORT` | **don't set**: Railway injects it | Railway |

5. Deploy. The API **runs database migrations automatically on start** (`backend/migrations/*.sql`, tracked in `schema_migrations`). You can also run `npm run migrate` manually.
6. Check: open `https://YOUR-API/api/health` → `{"ok":true,...}`.

> In production the API refuses to start if `TOKEN_PEPPER` is shorter than 32 characters or `ALLOWED_ORIGINS` is empty, so a misconfiguration can't silently ship.

## 2. Vercel: the game
1. vercel.com → **Add New → Project** → import this repository.
2. Settings (already in `vercel.json`): **Framework** Other · **Root Directory** repo root · **Build** `node frontend/build.mjs` · **Output** `frontend/dist`.
3. **Environment Variables** (Production + Preview):

| Variable | Value | Notes |
|---|---|---|
| `API_URL` | `https://YOUR-API.up.railway.app` (no trailing slash) | Public, not secret. Baked into the page and its Content-Security-Policy at build time. |
| `SITE_URL` | `https://YOUR-GAME.vercel.app` | Canonical + link-preview image + sitemap |
| `CONTACT_EMAIL` | your support email | Shown on `/privacy` (the policy the Play Store listing links to) |

4. Deploy, then **go back to Railway** and set `ALLOWED_ORIGINS` to the exact Vercel URL. Railway redeploys automatically.

**No secrets live in Vercel.** The frontend only knows the public API URL.

## 3. Verify production (5 minutes)
1. Open the game: the title screen shows **online** under the Play button.
2. Play 1-1 and win. In the results, press **Join**, pick a name, and you should see **World rank #1**.
3. **Leaderboards** → your name appears under Global and under 1-1.
4. **Settings** → copy the transfer code → open the game in another browser → **Restore** → your stars appear.
5. Visit `/anything` → TrussLab 404 page.
6. Optional: `curl -sI https://YOUR-GAME/` shows the `Content-Security-Policy` and `Strict-Transport-Security` headers.

If the title shows **server unreachable**: check `API_URL` on Vercel (then redeploy, since it's build-time), `ALLOWED_ORIGINS` on Railway (exact origin, `https://`, no trailing slash), and the Railway logs.

## 4. Security notes
- **Score integrity:** clients send only the design. The server re-runs the structural analysis and computes the cost and stars itself; failing or tampered designs get `422`.
- **Accounts:** anonymous players get a random 256-bit token (the "transfer code"). Only a peppered SHA-256 hash is stored.
- **Input validation:** names (2–16 chars, Unicode letters, filtered), design size limits, unknown levels and materials rejected, 256 KB body cap, parameterised SQL throughout.
- **Rate limits:** registration 5/hour/IP, scores 30/min/player, progress 60/min, leaderboards 120/min/IP. These are in-memory; if you scale to several instances, use a shared store.
- **Headers:** strict CSP (scripts from self only; connect only to self + API), HSTS, nosniff, frame-ancestors (self + freearcadehub.com), no-store on API responses.

## 5. Embedding on FreeArcadeHub
Framing is allowed only from `freearcadehub.com` and its subdomains (see `vercel.json`):
```html
<iframe src="https://YOUR-GAME.vercel.app/" title="TrussLab" style="width:100%;height:100vh;border:0" allow="fullscreen"></iframe>
```
Use `frontend/public/og.png` (1200 × 630) as the card thumbnail.

## 6. Local development
```bash
npm install
# API (needs any Postgres):
DATABASE_URL=postgres://user:pass@localhost:5432/trusslab ALLOWED_ORIGINS=http://localhost:4173 npm start
# Game, pointed at the local API:
API_URL=http://localhost:8080 npm run preview      # http://localhost:4173
```
