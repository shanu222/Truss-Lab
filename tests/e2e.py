"""TrussLab end-to-end tests: real browser + real API + real PostgreSQL.

Usage:  TEST_DATABASE_URL=postgres://... npm run test:e2e
Needs:  Python Playwright, Chrome (CHROME_PATH, default /usr/bin/google-chrome), Node 20+.
Starts the API (port 4602) and a static server for frontend/dist (port 4601) with vercel.json headers,
builds the frontend with API_URL pointing at the local API, and drives the game with real input.
"""
import json, os, re, subprocess, sys, time, urllib.request, urllib.error, pathlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
DB = os.environ.get('TEST_DATABASE_URL')
CHROME = os.environ.get('CHROME_PATH', '/usr/bin/google-chrome')
SHOTS = pathlib.Path(os.environ.get('SHOTS', ROOT / 'test-results')); SHOTS.mkdir(exist_ok=True)
WEB, API = 4601, 4602
BASE = f'http://localhost:{WEB}'
results = []

def check(name, ok, detail=''):
    results.append((name, bool(ok)))
    print(('PASS ' if ok else 'FAIL ') + name + (f'  [{detail}]' if detail else ''), flush=True)

if not DB:
    print('Set TEST_DATABASE_URL to a disposable PostgreSQL database.'); sys.exit(2)

subprocess.run(['node', '-e', f"""const pg=require('pg');(async()=>{{const c=new pg.Client({{connectionString:{json.dumps(DB)}}});await c.connect();await c.query('DROP TABLE IF EXISTS scores, progress, players, schema_migrations CASCADE');await c.end();}})()"""], cwd=ROOT, check=True)
env = dict(os.environ, API_URL=f'http://localhost:{API}')
subprocess.run(['node', 'frontend/build.mjs'], cwd=ROOT, env=env, check=True, capture_output=True)
api = subprocess.Popen(['node', 'backend/src/server.js'], cwd=ROOT, env=dict(os.environ, PORT=str(API), DATABASE_URL=DB, ALLOWED_ORIGINS=BASE, TOKEN_PEPPER='e2e-pepper-e2e-pepper-e2e-pepper-0001', NODE_ENV='production', DATABASE_SSL='disable'), stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
web = subprocess.Popen(['node', 'tests/serve.mjs'], cwd=ROOT, env=dict(os.environ, PORT=str(WEB)), stdout=subprocess.DEVNULL)
for _ in range(60):
    try: urllib.request.urlopen(f'http://localhost:{API}/api/health'); break
    except Exception: time.sleep(0.2)

try:
    r = urllib.request.urlopen(BASE + '/')
    html = r.read().decode()
    check('site serves 200 with CSP that allows only self + API', r.status == 200 and f"connect-src 'self' http://localhost:{API}" in html)
    check('frame-ancestors header restricts embedding', 'frame-ancestors' in (r.headers.get('Content-Security-Policy') or ''))
    try: urllib.request.urlopen(BASE + '/nowhere'); check('unknown path → 404 page', False)
    except urllib.error.HTTPError as e: check('unknown path → 404 page', e.code == 404 and 'Back to TrussLab' in e.read().decode())

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errors = []
        def page(vp=None, touch=False):
            ctx = browser.new_context(viewport=vp or {'width': 1366, 'height': 820}, has_touch=touch, is_mobile=touch)
            pg = ctx.new_page()
            pg.on('pageerror', lambda e: errors.append('pageerror ' + str(e)))
            pg.on('console', lambda m: errors.append('console ' + m.text) if m.type == 'error' else None)
            pg.goto(BASE + '/?debug'); pg.wait_for_selector('#splash.gone', state='attached', timeout=6000); pg.wait_for_timeout(300)
            return pg

        def scr(pg, x, y):
            return pg.evaluate(f'(()=>{{const c=TL.debug.app.cam;return [c.x({x}),c.y({y})]}})()')
        def drag(pg, a, b, touch=False):
            (x1, y1), (x2, y2) = scr(pg, *a), scr(pg, *b)
            pg.mouse.move(x1, y1); pg.mouse.down(); pg.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, steps=4); pg.mouse.move(x2, y2, steps=6); pg.mouse.up(); pg.wait_for_timeout(60)
        def members(pg): return pg.evaluate('TL.debug.app.design.members.length')

        # ---------------- desktop journey ----------------
        pg = page()
        check('title shows highway sign and live demo', pg.locator('.sign h1').inner_text().replace('\n', '') == 'TRUSSLAB')
        check('API status shows online', pg.locator('#t-online').inner_text() == 'online')
        check('display font loaded under CSP', pg.evaluate("document.fonts.check('800 20px \"Barlow Condensed\"')"))
        pg.click('#t-play'); pg.wait_for_timeout(400)
        check('fresh player lands on the level map', pg.locator('#scr-map').is_visible() and pg.locator('.lvcard:not([disabled])').count() == 1)
        pg.click('.lvcard >> nth=0'); pg.wait_for_timeout(500)
        check('first level opens with help modal', pg.locator('#modal-card h2').inner_text().lower() == 'how to build')
        pg.click('#modal-card .btn-go'); pg.wait_for_timeout(200)
        # build the king-post truss with real drags
        drag(pg, (0, 0), (4, 0)); drag(pg, (4, 0), (8, 0))
        check('road members built by dragging', members(pg) == 2)
        pg.click('.mat[data-mat=timber]')
        drag(pg, (0, 0), (4, 3)); drag(pg, (4, 3), (8, 0)); drag(pg, (4, 0), (4, 3))
        check('timber triangle built', members(pg) == 5, str(members(pg)))
        drag(pg, (0, 0), (8, 3.5))
        check('over-length member is refused with a reason', members(pg) == 5 and 'max length' in pg.locator('#toast').inner_text())
        pg.click('#p-undo'); check('undo removes last member', members(pg) == 4)
        pg.click('#p-redo'); check('redo restores it', members(pg) == 5)
        cost = pg.locator('#p-cost').inner_text()
        check('budget meter shows live cost', cost == '$885', cost)
        x, y = scr(pg, 2, 1.5); pg.mouse.click(x, y); pg.wait_for_timeout(200)
        check('tapping a member opens the inspector with capacities', pg.locator('#p-insp').is_visible() and 'kN' in pg.locator('#p-insp').inner_text())
        pg.click('#insp-x')
        pg.click('#p-go'); pg.wait_for_timeout(300)
        check('test mode shows force legend', pg.locator('#p-test').is_visible())
        pg.screenshot(path=str(SHOTS / 'desktop-test.png'))
        pg.wait_for_selector('.stars-big', timeout=12000); pg.wait_for_timeout(1400)
        check('win modal with 3 stars', pg.locator('.stars-big span.on').count() == 3)
        check('achievement unlocked banner', 'FIRST CROSSING' in pg.locator('#unlock').inner_text().upper())
        pg.click('#lb-join'); pg.fill('#n-name', 'E2E Engineer'); pg.click('[data-a=join]')
        pg.wait_for_selector('#lb-mini:has-text("World rank")', timeout=8000)
        check('score posted & verified by server: world rank #1', 'World rank #1' in pg.locator('#lb-mini').inner_text(), pg.locator('#lb-mini').inner_text())
        pg.screenshot(path=str(SHOTS / 'desktop-win.png'))
        pg.click('[data-a=next]'); pg.wait_for_timeout(400)
        check('next level opens (1-2)', pg.locator('#p-name').inner_text().upper() == 'TRIANGLE RUN')
        # pause flow
        pg.click('#p-pause'); pg.wait_for_timeout(200)
        check('pause menu opens', pg.locator('#modal-card h2').inner_text().upper() == 'PAUSED')
        pg.click('[data-a=resume]'); check('resume closes pause', pg.locator('#modal').is_hidden())
        # failure file: run the flawed Quebec design via the level map
        pg.click('#p-pause'); pg.click('[data-a=quit]'); pg.wait_for_timeout(300)
        pg.evaluate("TL._g.startLevel(TL.levels.LEVELS.find(l=>l.id==='4-2'))"); pg.wait_for_timeout(300)
        pg.keyboard.press('Enter'); pg.wait_for_selector('.fail-icon', timeout=15000)
        check('flawed Quebec design buckles with real numbers', 'BUCKLED' in pg.locator('#modal-card h2').inner_text().upper() and 'kN compression' in pg.locator('.fail-detail').inner_text())
        pg.screenshot(path=str(SHOTS / 'desktop-fail.png'))
        # expert solution replay from the failure screen
        designBefore = pg.evaluate('JSON.stringify(TL.debug.app.design)')
        pg.click('.btn-expert'); pg.wait_for_timeout(1800)
        check('expert replay opens with narrated captions', pg.locator('#p-replay').is_visible() and 'engineer would solve' in pg.locator('#rp-text').inner_text())
        check('HUD shows the expert design cost during replay', 'Expert' in pg.evaluate("getComputedStyle(document.querySelector('#p-budget .budget-top small'),'::before').content"))
        built = pg.evaluate('TL.replay.state().built.size')
        pg.click('#rp-next'); pg.wait_for_timeout(2500)
        check('replay builds members progressively', pg.evaluate('TL.replay.state().built.size') > built and pg.locator('#rp-title').inner_text().upper() == 'DECK')
        n = pg.evaluate('TL.replay.state().sc.steps.length')
        pg.evaluate(f"document.querySelector('.rp-dot[data-k=\"{n-3}\"]').click()"); pg.wait_for_timeout(1500)
        check('replay load test drives the vehicle with real numbers', pg.locator('#rp-title').inner_text().upper() == 'LOAD TEST' and 'kN' not in pg.locator('#rp-text').inner_text() and 'millimetres' in pg.locator('#rp-text').inner_text())
        pg.click('#rp-next'); pg.wait_for_timeout(600)
        cmp = pg.locator('#rp-text').inner_text()
        check('comparison explains the player’s failure', 'buckled' in cmp and 'lighter than the reference' in cmp, cmp[:120])
        pg.click('#rp-play'); check('pause/resume control works', pg.evaluate('TL.replay.state().playing') is False); pg.click('#rp-play')
        pg.click('#rp-close'); pg.wait_for_timeout(300)
        check('closing replay restores the player’s own design untouched', pg.locator('#p-dock').is_visible() and pg.evaluate('JSON.stringify(TL.debug.app.design)') == designBefore)
        pg.click('#p-pause'); pg.wait_for_timeout(200)
        check('pause menu offers expert solution after an attempt', pg.locator('[data-a=expert]').count() == 1)
        pg.click('[data-a=resume]')
        pg.keyboard.press('Enter'); pg.wait_for_selector('.fail-icon', timeout=15000)
        pg.click('[data-a=edit]'); pg.wait_for_timeout(200)
        check('Fix bridge returns to build with failed member selected', pg.locator('#p-dock').is_visible() and pg.locator('#p-insp').is_visible())
        # leaderboard screen
        pg.click('#p-pause'); pg.click('[data-a=quit]'); pg.wait_for_timeout(200)
        pg.click('#scr-map [data-go=title]'); pg.click('#t-board'); pg.wait_for_timeout(800)
        check('global leaderboard lists the player', 'E2E Engineer' in pg.locator('#lb-card').inner_text())
        pg.click('.btab[data-t="1-1"]'); pg.wait_for_timeout(700)
        check('level leaderboard shows verified cost', '$885' in pg.locator('#lb-card').inner_text())
        pg.click('#scr-board [data-go=title]')
        # calc challenge: wrong then right
        pg.click('#t-calc'); pg.wait_for_timeout(300); pg.click('.ccard >> nth=1'); pg.wait_for_timeout(300)
        pg.fill('#cq-in', '7.21'); pg.click('.seg button[data-s=T]'); pg.click('#cq-check'); pg.wait_for_timeout(200)
        check('calc: right magnitude, wrong sense is caught', 'tension or compression' in pg.locator('.feedback').inner_text())
        pg.click('.seg button[data-s=C]'); pg.click('#cq-check'); pg.wait_for_timeout(300)
        check('calc: correct answer accepted with worked solution', 'Correct' in pg.locator('.feedback').inner_text() and pg.locator('.steps').count() == 1)
        pg.click('#scr-calc [data-go=calclist]'); pg.wait_for_timeout(200)
        check('calc list marks it solved', pg.locator('#c-solved').inner_text() == '1')
        pg.click('#scr-calclist [data-go=title]')
        pg.click('#t-ach'); pg.wait_for_timeout(300)
        check('achievements screen reflects unlocks', int(pg.locator('#a-count').inner_text()) >= 2)
        pg.click('#scr-ach [data-go=title]')
        # settings & transfer code
        pg.click('#t-settings'); pg.wait_for_timeout(200)
        code = pg.locator('#s-code').inner_text().strip()
        check('settings shows transfer code', re.fullmatch(r'[a-f0-9]{64}', code) is not None)
        pg.click('#s-labels')
        check('setting toggles persist', pg.evaluate("JSON.parse(localStorage.getItem('trusslab.v1')).settings.labels") is True)
        pg.click('[data-a=done]')
        pg.wait_for_timeout(1500)  # let progress sync

        # ---------------- second device: restore progress ----------------
        pg2 = page()
        pg2.click('#t-settings'); pg2.fill('#s-restore', code); pg2.click('#s-restore-go'); pg2.wait_for_timeout(1500)
        stars = pg2.evaluate("JSON.parse(localStorage.getItem('trusslab.v1')).stars")
        check('progress restored on a second device via transfer code', stars.get('1-1') == 3, json.dumps(stars))
        check('restored device knows the player name', 'E2E Engineer' in pg2.evaluate("JSON.parse(localStorage.getItem('trusslab.v1')).player.name"))

        # ---------------- mobile touch ----------------
        m = page({'width': 390, 'height': 844}, touch=True)
        m.tap('#t-play'); m.wait_for_timeout(300); m.tap('.lvcard >> nth=0'); m.wait_for_timeout(400); m.tap('#modal-card .btn-go'); m.wait_for_timeout(200)
        def tdrag(a, b):
            (x1, y1), (x2, y2) = scr(m, *a), scr(m, *b)
            for t, (x, y) in enumerate([(x1, y1), ((x1 + x2) / 2, (y1 + y2) / 2), (x2, y2)]):
                kind = 'pointerdown' if t == 0 else 'pointermove'
                m.evaluate(f"document.getElementById('stage').dispatchEvent(new PointerEvent('{kind}',{{clientX:{x},clientY:{y},pointerId:7,pointerType:'touch',bubbles:true}}))")
            m.evaluate(f"document.getElementById('stage').dispatchEvent(new PointerEvent('pointerup',{{clientX:{x2},clientY:{y2},pointerId:7,pointerType:'touch',bubbles:true}}))")
        tdrag((0, 0), (4, 0)); tdrag((4, 0), (8, 0)); m.tap('.mat[data-mat=timber]'); tdrag((0, 0), (4, 3)); tdrag((4, 3), (8, 0)); tdrag((4, 0), (4, 3))
        check('mobile: bridge built with touch pointers', members(m) == 5, str(members(m)))
        m.tap('#p-go'); m.wait_for_selector('.stars-big', timeout=12000)
        check('mobile: test passes', m.locator('.stars-big span.on').count() >= 1)
        check('mobile: no horizontal overflow', m.evaluate('document.documentElement.scrollWidth') <= 390)
        m.screenshot(path=str(SHOTS / 'mobile-win.png'))
        browser.close()
    check('no console or page errors', not errors, '; '.join(errors)[:300])
    check('no CSP violations', not any('Content Security Policy' in e for e in errors))
finally:
    api.terminate(); web.terminate()

failed = [r for r in results if not r[1]]
print(f'\n{len(results) - len(failed)}/{len(results)} end-to-end checks passed')
sys.exit(1 if failed else 0)
