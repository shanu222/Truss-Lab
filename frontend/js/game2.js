/* TrussLab game controller, part 2: testing, collapse physics, rendering loop, modals, calc, boards. */
(function (root) {
  'use strict';
  const TL = root.TL, G = TL._g;
  const E = TL.engine, S = TL.scene, sfx = TL.sfx, audio = TL.audio, api = TL.api;
  const { WORLDS, LEVELS } = TL.levels;
  const { PROBLEMS, label: jl } = TL.calc;
  const M = E.MATERIALS;
  const { app, $, $$, esc, icon, money, clone, ctx, cv } = G;
  const TAU = Math.PI * 2;
  const save = () => G.save();

  // ======================================================================
  // Effects
  // ======================================================================
  function burst(x, y, col, n) {
    if (G.reduced()) return;
    for (let k = 0; k < n; k++) { const a = Math.random() * TAU, s = 60 + Math.random() * 160; app.fx.push({ k: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.45, max: 0.45, col, size: 2 + Math.random() * 2 }); }
  }
  function puff(x, y) {
    if (G.reduced()) return;
    for (let k = 0; k < 10; k++) { const a = Math.random() * TAU, s = Math.random() * 70; app.fx.push({ k: 'puff', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 30, life: 0.6, max: 0.6, size: 6 + Math.random() * 8 }); }
  }
  function splash(x, y) {
    if (G.reduced()) return;
    for (let k = 0; k < 26; k++) { const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.6, s = 120 + Math.random() * 260; app.fx.push({ k: 'drop', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1.1, max: 1.1, size: 2 + Math.random() * 3 }); }
  }
  function confetti(n) {
    if (G.reduced()) return;
    const { W } = G.dims();
    const cols = ['#ffc93c', '#ff7a1a', '#4f9dff', '#3ddc84', '#ffffff', '#ff5a4e'];
    for (let k = 0; k < n; k++) app.fx.push({ k: 'conf', x: W * Math.random(), y: -20 - Math.random() * 120, vx: (Math.random() - 0.5) * 120, vy: 80 + Math.random() * 160, life: 3.5, max: 3.5, col: cols[k % cols.length], size: 6 + Math.random() * 6, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 10 });
  }
  function stepFx(dt) {
    for (const p of app.fx) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
      if (p.k === 'spark') { p.vy += 500 * dt; p.vx *= 0.97; }
      else if (p.k === 'drop') { p.vy += 700 * dt; }
      else if (p.k === 'conf') { p.vy += 40 * dt; p.vx *= 0.99; p.rot += p.vr * dt; }
      else { p.vx *= 0.92; p.vy *= 0.92; }
    }
    app.fx = app.fx.filter((p) => p.life > 0);
  }
  function drawFx() {
    for (const p of app.fx) {
      const a = Math.max(0, p.life / p.max);
      if (p.k === 'spark') { ctx.strokeStyle = p.col; ctx.globalAlpha = a; ctx.lineWidth = p.size; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); ctx.stroke(); }
      else if (p.k === 'drop') { ctx.fillStyle = 'rgba(210,240,255,' + a + ')'; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill(); }
      else if (p.k === 'conf') { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.globalAlpha = Math.min(1, a * 2); ctx.fillStyle = p.col; ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2); ctx.restore(); }
      else { ctx.fillStyle = `rgba(200,205,212,${a * 0.45})`; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.6 - a * 0.6), 0, TAU); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
  }

  // ======================================================================
  // Bridge test
  // ======================================================================
  const STEP = 0.25, APPROACH = 7;
  function runTest() {
    if (app.mode !== 'build') return;
    const lv = app.level, d = app.design;
    if (!d.members.some((m) => m.mat === 'road')) { G.toast('Lay a road across the gap first. Pick Road and drag from anchor to anchor.', 'bad'); TL.sfx.error(); return; }
    const issues = E.validate(d, lv);
    if (issues.length) { G.toast(issues[0].msg, 'bad'); sfx.error(); if (issues[0].member !== undefined) { app.sel = issues[0].member; G.renderInspector(); } return; }
    const road = E.roadChain(d, lv);
    if (!road.ok) { G.toast(`The road has a gap at ${road.gapAt.toFixed(1)} m. It must run unbroken from bank to bank.`, 'bad'); sfx.error(); return; }
    const result = E.testBridge(d, lv, { keepSteps: true, step: STEP });
    save().stats.tests++; (save().tried || (save().tried = {}))[lv.id] = true; G.persist();
    // peak force per member across the run (for the inspector)
    const peak = d.members.map(() => ({ N: 0, util: 0 }));
    (result.steps || []).forEach((s) => { if (!s.util) return; s.util.forEach((u, i) => { if (u >= peak[i].util) peak[i] = { N: s.N[i], util: u }; }); });
    app.lastPeak = peak;
    const V = E.VEHICLES[lv.vehicle];
    app.test = { result, road: road.chain, V, wb: -Math.min(...V.axles.map((a) => a.dx)), front: lv.gap[0] - APPROACH, speed: 1, paused: false, wheel: 0, ended: false, t: 0,
      failFront: result.failure && result.failure.front !== undefined ? result.failure.front : undefined };
    app.sel = -1;
    G.setMode('test');
    $('#p-speed-v').textContent = '1×';
    sfx.start(); audio.startRumble(); audio.setIntensity(1);
  }
  function stopTest() {
    if (!app.test && !app.collapse) return;
    app.test = null; app.collapse = null; app.shake = 0;
    audio.stopRumble(); audio.setIntensity(0);
    G.setMode('build'); G.renderInspector();
  }
  function togglePauseTest() {
    if (!app.test) return;
    app.test.paused = !app.test.paused;
    if (app.test.paused) audio.stopRumble(); else audio.startRumble();
  }
  $('#p-go').addEventListener('click', () => { TL.audio.unlock(); runTest(); });
  $('#p-stop').addEventListener('click', () => { sfx.click(); stopTest(); });
  $('#p-speed').addEventListener('click', () => { if (!app.test) return; app.test.speed = app.test.speed === 1 ? 2 : app.test.speed === 2 ? 0.5 : 1; $('#p-speed-v').textContent = (app.test.speed === 0.5 ? '½' : app.test.speed) + '×'; sfx.click(); });
  $('#p-labels').addEventListener('click', () => { save().settings.labels = !save().settings.labels; G.persist(); sfx.click(); $('#p-labels').classList.toggle('on', save().settings.labels); });

  function stepIndexFor(front) {
    const lv = app.level, T = app.test;
    if (front === null || front < lv.gap[0] - 1e-9 || front > lv.gap[1] + T.wb + 1e-9) return 0;
    const i = 1 + Math.round((front - lv.gap[0]) / STEP);
    return Math.max(0, Math.min(T.result.steps.length - 1, i));
  }
  function deckDispAt(x, disp) {
    const c = app.test.road.find((s) => x >= s.xa - 1e-9 && x <= s.xb + 1e-9);
    if (!c || !disp) return 0;
    const t = (x - c.xa) / (c.xb - c.xa);
    return disp[c.ja * 2 + 1] * (1 - t) + disp[c.jb * 2 + 1] * t;
  }
  function updateTest(dt) {
    const T = app.test, lv = app.level;
    if (!T || T.paused || T.ended) return;
    T.t += dt;
    const deadFail = T.result.failure && (T.result.failure.front === null || T.result.failure.front === undefined) && ['unstable', 'tension', 'buckling', 'crushing'].includes(T.result.failure.mode);
    if (deadFail && T.t > 0.9) { startCollapse(); return; }
    if (deadFail) return; // the truck waits while the bridge fails under its own weight
    const v = 5.5 * T.speed;
    T.front += v * dt; T.wheel += v * dt / 0.4;
    if (T.failFront !== undefined && T.failFront !== null && T.front >= T.failFront) { T.front = T.failFront; startCollapse(); return; }
    const s = T.result.steps[stepIndexFor(T.front)];
    if (s && s.util) {
      const mx = Math.max(...s.util);
      if (mx > 0.75 && Math.random() < dt * 3 * mx) sfx.creak(Math.min(1, mx));
    }
    if (T.front > lv.gap[1] + T.wb + 6) {
      T.ended = true; audio.stopRumble(); audio.setIntensity(0.2);
      setTimeout(() => finishTest(), 500);
    }
  }

  // ======================================================================
  // Collapse (Verlet physics)
  // ======================================================================
  function startCollapse() {
    const T = app.test, lv = app.level, d = app.design;
    const f = T.result.failure;
    const s = T.result.steps[stepIndexFor(T.failFront === undefined ? null : T.failFront)] || T.result.steps[0] || {};
    const ex = displayExaggeration();
    const disp = s.disp || null;
    const P = d.joints.map((j, i) => {
      const x = j.x + (disp ? disp[i * 2] * ex : 0), y = j.y + (disp ? disp[i * 2 + 1] * ex : 0);
      return { x, y, px: x, py: y, y0: y, pin: G.isAnchorPt(j), wet: false };
    });
    const C = [];
    d.members.forEach((m, i) => {
      const A = P[m.a], B = P[m.b];
      const L = Math.hypot(B.x - A.x, B.y - A.y);
      if (i === f.member && f.mode === 'tension') {
        // snap in two
        const ux = (B.x - A.x) / L, uy = (B.y - A.y) / L;
        const p1 = { x: A.x + ux * L * 0.48, y: A.y + uy * L * 0.48, wet: false }, p2 = { x: A.x + ux * L * 0.52, y: A.y + uy * L * 0.52, wet: false };
        p1.px = p1.x; p1.py = p1.y; p2.px = p2.x; p2.py = p2.y;
        P.push(p1, p2);
        C.push({ a: m.a, b: P.length - 2, L: L * 0.48, L0: L * 0.48, mat: m.mat, failed: true, snapped: true }, { a: m.b, b: P.length - 1, L: L * 0.48, L0: L * 0.48, mat: m.mat, failed: true, snapped: true });
        return;
      }
      if (i === f.member && (f.mode === 'buckling' || f.mode === 'crushing')) {
        // kink sideways at mid-length: classic Euler buckled shape
        const nx = -(B.y - A.y) / L, ny = (B.x - A.x) / L, k = L * 0.12;
        const mid = { x: (A.x + B.x) / 2 + nx * k, y: (A.y + B.y) / 2 + ny * k, wet: false };
        mid.px = mid.x; mid.py = mid.y;
        P.push(mid);
        const h = Math.hypot(L / 2, k) * 0.94;
        C.push({ a: m.a, b: P.length - 1, L: h, L0: h, mat: m.mat, failed: true }, { a: P.length - 1, b: m.b, L: h, L0: h, mat: m.mat, failed: true });
        return;
      }
      C.push({ a: m.a, b: m.b, L, mat: m.mat });
    });
    // vehicle as two axle bodies riding on road constraints
    const onBridge = T.failFront !== undefined && T.failFront !== null;
    const fy = (x) => lv.deckY + (disp ? deckDispAt(x, disp) * ex : 0);
    const veh = onBridge ? { f: { x: T.front, y: fy(T.front), vx: 5.5 * 0.6, vy: 0, wet: false }, r: { x: T.front - T.wb, y: fy(T.front - T.wb), vx: 5.5 * 0.6, vy: 0, wet: false } } : null;
    app.collapse = { P, C, veh, t: 0, shown: false, broke: 0 };
    app.test.ended = true;
    audio.stopRumble();
    sfx.snap(); setTimeout(() => sfx.crash(), 220);
    app.shake = G.reduced() ? 0 : 14;
    const st = save().stats; st.collapses++; G.persist();
    if (f.mode === 'buckling') G.unlock('buckle');
    if (f.mode === 'unstable') G.unlock('mechanism');
    const mem = d.members[f.member];
    if (mem) { const A = P[mem.a], B = P[mem.b]; burst(app.cam.x((A.x + B.x) / 2), app.cam.y((A.y + B.y) / 2), '#ffd56a', 26); }
  }
  // A torn member keeps its length but lets go of one joint: it dangles or falls as debris.
  function detach(c, k, end) {
    const src = c.P[k[end]];
    const q = { x: src.x, y: src.y, px: src.px, py: src.py, wet: src.wet, pin: false, debris: true };
    c.P.push(q); k[end] = c.P.length - 1;
  }
  function updateCollapse(dtReal) {
    const c = app.collapse; if (!c) return;
    c.t += dtReal;
    const slow = c.t < 0.7 ? 0.35 : Math.min(1, 0.35 + (c.t - 0.7) * 1.2);
    const dt = Math.min(0.025, dtReal * slow);
    const g = -9.81 * 2.2, lv = app.level, floor = lv.water - 3.4;
    // a buckled or snapped member keeps losing length/stiffness as the failure progresses
    for (const k of c.C) if (k.failed && !k.snapped && k.L > k.L0 * 0.45) k.L -= k.L0 * 0.55 * dt;
    for (const p of c.P) {
      if (p.pin) continue;
      let vx = (p.x - p.px), vy = (p.y - p.py);
      const inWater = p.y < lv.water;
      if (inWater && !p.wet) { p.wet = true; splash(app.cam.x(p.x), app.cam.y(lv.water)); if (c.P.indexOf(p) % 3 === 0) sfx.splash(); }
      const damp = inWater ? 0.9 : 0.999;
      p.px = p.x; p.py = p.y;
      p.x += vx * damp; p.y += vy * damp + (inWater ? g * 0.25 : g) * dt * dt;
      if (p.y < floor) { p.y = floor; p.py = p.y + vy * 0.2; p.px = p.x - vx * 0.5; }
    }
    for (let it = 0; it < 10; it++) {
      for (const k of c.C) {
        if (k.broken) continue;
        const A = c.P[k.a], B = c.P[k.b];
        const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 1e-6;
        const diff = (d - k.L) / d;
        if (Math.abs(d - k.L) / k.L > 0.18 && it === 0 && !k.failed) {
          detach(c, k, A.pin ? 'b' : B.pin ? 'a' : (Math.random() < 0.5 ? 'a' : 'b')); c.broke++;
          if (c.broke < 6) { sfx.snap(); burst(app.cam.x((A.x + B.x) / 2), app.cam.y((A.y + B.y) / 2), '#ffd56a', 10); }
          continue;
        }
        const wa = A.pin ? 0 : 0.5, wb = B.pin ? 0 : 0.5, s = wa + wb || 1;
        A.x += dx * diff * (wa / s); A.y += dy * diff * (wa / s);
        B.x -= dx * diff * (wb / s); B.y -= dy * diff * (wb / s);
      }
    }
    // gusset connections tear once a joint has dropped far: progressive collapse
    c.tearT = (c.tearT || 0) + dtReal;
    if (c.t > 0.9 && c.tearT > 0.28) {
      c.tearT = 0;
      let worst = -1, drop = 1.2;
      c.P.forEach((p, i) => { if (!p.pin && p.y0 !== undefined && p.y0 - p.y > drop) { drop = p.y0 - p.y; worst = i; } });
      if (worst >= 0) {
        const cands = c.C.filter((k) => !k.broken && (k.a === worst || k.b === worst));
        if (cands.length > 1) {
          const k = cands[Math.floor(Math.random() * cands.length)];
          detach(c, k, k.a === worst ? 'a' : 'b'); c.broke++;
          const A = c.P[k.a], B = c.P[k.b];
          sfx.snap(); burst(app.cam.x((A.x + B.x) / 2), app.cam.y((A.y + B.y) / 2), '#ffd56a', 14);
          app.shake = G.reduced() ? 0 : 8;
        }
      }
    }
    // vehicle axles ride road constraints if one is below them, else fall
    if (c.veh) {
      for (const ax of [c.veh.f, c.veh.r]) {
        ax.vx *= 0.995; ax.x += ax.vx * dt;
        let support = null;
        for (const k of c.C) {
          if (k.broken || k.mat !== 'road') continue;
          const A = c.P[k.a], B = c.P[k.b];
          const lo = Math.min(A.x, B.x), hi = Math.max(A.x, B.x);
          if (ax.x < lo || ax.x > hi || hi - lo < 1e-6) continue;
          const t = (ax.x - A.x) / (B.x - A.x), y = A.y + (B.y - A.y) * t;
          if (ax.y >= y - 0.35 && (!support || y > support)) support = y;
        }
        if (support !== null && ax.y <= support + 0.05) {
          ax.y = support; ax.vy = Math.min(0, ax.vy);
          // transfer the axle's weight to the road member's end joints (lever rule)
          for (const k of c.C) {
            if (k.broken || k.mat !== 'road') continue;
            const A = c.P[k.a], B = c.P[k.b], lo = Math.min(A.x, B.x), hi = Math.max(A.x, B.x);
            if (ax.x < lo || ax.x > hi || hi - lo < 1e-6) continue;
            const tt = (ax.x - A.x) / (B.x - A.x), push = 9.81 * 3 * dt * dt;
            if (!A.pin) A.y -= push * (1 - tt);
            if (!B.pin) B.y -= push * tt;
            break;
          }
        }
        else { ax.vy += -9.81 * 1.5 * dt; ax.y += ax.vy * dt; }
        if (ax.x < lv.gap[0] || ax.x > lv.gap[1]) { if (ax.y < lv.deckY && ax.y > lv.deckY - 0.5 && (ax.x < lv.gap[0] - 0.2 || ax.x > lv.gap[1] + 0.2)) { ax.y = lv.deckY; ax.vy = 0; } }
        if (ax.y < lv.water) { if (!ax.wet) { ax.wet = true; splash(app.cam.x(ax.x), app.cam.y(lv.water)); sfx.splash(); } ax.vy *= 0.85; ax.vx *= 0.9; }
        if (ax.y < floor) { ax.y = floor; ax.vy = 0; }
      }
      // keep wheelbase
      const f = c.veh.f, r = c.veh.r, dx = f.x - r.x, dy = f.y - r.y, dd = Math.hypot(dx, dy) || 1, wb = app.test.wb, k = (dd - wb) / dd / 2;
      f.x -= dx * k; f.y -= dy * k; r.x += dx * k; r.y += dy * k;
    }
    if (!c.shown && c.t > 2.8) { c.shown = true; finishTest(); }
  }

  // ======================================================================
  // Results
  // ======================================================================
  function finishTest() {
    const r = app.test && app.test.result;
    if (!r) return;
    if (r.pass) showWin(r); else showFail(r);
  }
  function showWin(r) {
    const lv = app.level, sv = save();
    const stars = E.starsFor(lv, r);
    const prevStars = sv.stars[lv.id] || 0, prevBest = sv.best[lv.id];
    sv.stars[lv.id] = Math.max(prevStars, stars);
    const newBest = !prevBest || r.cost < prevBest.cost;
    if (newBest) sv.best[lv.id] = { cost: r.cost, design: clone(app.design), at: Date.now() };
    G.persist(); G.queueSync();
    if (r.maxUtil >= 0.95) G.unlock('lean');
    if (app.design.members.filter((m) => m.mat === 'cable').length >= 6) G.unlock('cables');
    G.checkProgressAch();
    sfx.win(); confetti(140);
    audio.setIntensity(0);
    const idx = LEVELS.indexOf(lv), next = LEVELS[idx + 1];
    const titles = ['Bridge holds!', 'Solid crossing!', 'Engineered to perfection!'];
    openModal(`<div class="hazard-top"></div>
      <div class="stars-big">${[1, 2, 3].map((k) => `<span class="${k <= stars ? 'on' : ''}" style="animation-delay:${0.15 + k * 0.22}s">${icon('i-star')}</span>`).join('')}</div>
      <h2>${titles[stars - 1]}</h2>
      <p class="sub">${esc(E.VEHICLES[lv.vehicle].name)} crossed safely${newBest && prevBest ? ' · new personal best!' : ''}</p>
      <div class="res-grid">
        <div class="res"><span>Cost</span><b>${money(r.cost)}</b></div>
        <div class="res"><span>Peak load</span><b>${Math.round(r.maxUtil * 100)}%</b></div>
        <div class="res"><span>Max sag</span><b>${(r.maxDefl * 1000).toFixed(0)} mm</b></div>
      </div>
      <p class="sub small" style="margin:-4px 0 12px">${stars < 3 ? `3 stars at ${money(lv.stars[1])} or less` : 'Within the 3-star cost target'}</p>
      <div class="lesson"><span>Engineering lesson</span><h4>${esc(lv.lesson[0])}</h4><p>${esc(lv.lesson[1])}</p></div>
      <div id="lb-mini"></div>
      <button class="btn btn-expert" data-a="expert">${icon('i-eye')}<span><b>Watch the expert solution</b><small>Narrated build · load test · your design compared</small></span></button>
      <div class="modal-actions"><button class="btn" data-a="map">${icon('i-map')}Levels</button><button class="btn" data-a="improve">${icon('i-build')}Improve</button>${next ? `<button class="btn btn-go" data-a="next">Next ${icon('i-play')}</button>` : `<button class="btn btn-go" data-a="map">Done ${icon('i-check')}</button>`}</div>`,
    { map: () => { closeModal(); adBreak(() => G.go('map')); }, improve: () => { closeModal(); stopTest(); }, next: () => { closeModal(); adBreak(() => G.startLevel(next)); }, expert: () => TL.replay.open() }, null);
    if (root.TL.native && root.TL.native.onResult) root.TL.native.onResult(lv, true, stars);
    [1, 2, 3].forEach((k) => { if (k <= stars) setTimeout(() => sfx.star(k), 250 + k * 220); });
    leaderboardMini(lv);
  }
  function leaderboardMini(lv) {
    const box = $('#lb-mini');
    if (!box) return;
    if (!api.enabled) return;
    const sv = save();
    if (!sv.player) {
      box.innerHTML = `<div class="lb-mini">${icon('i-trophy')}<span>Post your design to the world leaderboard</span><button class="btn btn-go" id="lb-join">Join</button></div>`;
      box.querySelector('#lb-join').addEventListener('click', () => askName(() => leaderboardMini(lv)));
      return;
    }
    box.innerHTML = `<div class="lb-mini">${icon('i-trophy')}<span>Submitting to the leaderboard…</span><span class="spinner" style="width:18px;height:18px;border-width:2px"></span></div>`;
    api.submitScore(lv.id, app.design).then((res) => {
      const el = $('#lb-mini'); if (!el) return;
      el.innerHTML = `<div class="lb-mini">${icon('i-trophy')}<span>${res.improved ? 'New online best! ' : ''}World rank <b>#${res.rank}</b> of ${res.total} on ${esc(lv.id)}${res.improved ? '' : ` (your best: ${money(res.best)})`}</span></div>`;
      G.setOnline('on');
    }).catch((e) => {
      const el = $('#lb-mini'); if (!el) return;
      el.innerHTML = `<div class="lb-mini">${icon('i-trophy')}<span>Couldn’t submit: ${esc(e.message)}</span><button class="btn" id="lb-retry">Retry</button></div>`;
      el.querySelector('#lb-retry').addEventListener('click', () => leaderboardMini(lv));
    });
  }
  const FAIL = {
    tension: { title: 'Snapped!', icon: 'i-bolt', tip: 'Use a bigger section for that member, or add depth so the force drops. Tension members never buckle, so steel works hard here.' },
    buckling: { title: 'Buckled!', icon: 'i-bolt', tip: 'Buckling strength falls with length². Brace the member at mid-length with an extra joint, or use a stiffer section (bigger I).' },
    crushing: { title: 'Crushed!', icon: 'i-bolt', tip: 'The member yielded in compression. Use a section with more area, or reduce the force with a deeper truss.' },
    unstable: { title: 'It folded!', icon: 'i-close', tip: 'Every panel needs a diagonal. Count it: members + reactions must be at least 2 × joints, and every shape must be built from triangles.' },
    deflection: { title: 'Too bouncy!', icon: 'i-truck', tip: 'Nothing broke, but the deck sagged past the comfort limit. Stiffen the bridge: deeper trusses and bigger chords reduce deflection.' },
    budget: { title: 'Over budget', icon: 'i-trophy', tip: 'The bridge stands, but costs too much. Downsize lightly loaded members: tap a member after a test to see how hard it worked.' }
  };
  function showFail(r) {
    const f = r.failure, info = FAIL[f.mode] || FAIL.unstable, lv = app.level, d = app.design;
    sfx.error();
    let detail = esc(f.msg);
    if (f.member !== undefined && d.members[f.member] && f.N !== undefined) {
      const m = d.members[f.member], L = E.len(d.joints[m.a], d.joints[m.b]);
      detail = `<b>${esc(M[m.mat].short)}</b> (${L.toFixed(2)} m) carried <b>${Math.abs(f.N).toFixed(1)} kN ${f.N >= 0 ? 'tension' : 'compression'}</b>, but its ${f.mode === 'buckling' ? 'buckling' : 'design'} capacity is only <b>${f.capacity.toFixed(1)} kN</b> (${Math.round(f.util * 100)}%).`;
      if (f.front !== null && f.front !== undefined) detail += ` It failed with the front axle at ${(f.front - lv.gap[0]).toFixed(1)} m.`;
      else detail += ' It failed under the bridge’s own weight.';
      app.sel = f.member;
    }
    openModal(`<div class="fail-icon">${icon(info.icon)}</div><h2>${info.title}</h2><p class="sub">${esc(E.VEHICLES[lv.vehicle].name)} test failed</p>
      <div class="fail-detail">${detail}</div>
      <div class="tip"><b>Engineer’s tip</b>${esc(info.tip)}</div>
      <button class="btn btn-expert" data-a="expert">${icon('i-eye')}<span><b>See how an engineer solves it</b><small>Narrated step-by-step build &amp; comparison</small></span></button>
      <div class="modal-actions"><button class="btn" data-a="retry">${icon('i-retry')}Run again</button><button class="btn btn-go" data-a="edit">${icon('i-build')}Fix bridge</button></div>`,
    { edit: () => { closeModal(); adBreak(stopTest); }, retry: () => { closeModal(); stopTest(); runTest(); }, expert: () => TL.replay.open() }, () => { closeModal(); stopTest(); });
    if (root.TL.native && root.TL.native.onResult) root.TL.native.onResult(lv, false, 0);
  }

  // ======================================================================
  // Modals
  // ======================================================================
  // natural break between levels: the native app may show an interstitial here, then continues
  function adBreak(fn) { if (root.TL.native && root.TL.native.adBreak) root.TL.native.adBreak(fn); else fn(); }
  let onEsc = null;
  function openModal(html, actions, esc_) {
    const card = $('#modal-card');
    card.innerHTML = html;
    $('#modal').hidden = false;
    card.style.animation = 'none'; void card.offsetWidth; card.style.animation = '';
    card.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => { sfx.click(); const f = actions && actions[b.dataset.a]; if (f) f(); }));
    onEsc = esc_ || null; G.setModalEscape(onEsc);
    const first = card.querySelector('.btn-go') || card.querySelector('button'); if (first) first.focus({ preventScroll: true });
  }
  function closeModal() { $('#modal').hidden = true; onEsc = null; G.setModalEscape(null); }
  $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal' && onEsc) onEsc(); });

  function confirmBox(title, text, okLabel, onOk, back) {
    openModal(`<h2>${esc(title)}</h2><p class="sub">${esc(text)}</p><div class="modal-actions"><button class="btn" data-a="no">Cancel</button><button class="btn btn-go" data-a="yes">${esc(okLabel)}</button></div>`,
      { no: () => (back ? back() : closeModal()), yes: () => { onOk(); } }, () => (back ? back() : closeModal()));
  }

  function openPause() {
    if (app.test && !app.test.paused && !app.test.ended) togglePauseTest();
    const lv = app.level;
    openModal(`<h2>Paused</h2><p class="sub">${esc(lv.id)} · ${esc(lv.name)}</p>
      <div class="menu-list">
        <button class="btn btn-go" data-a="resume">${icon('i-play')}Resume</button>
        ${(save().tried && save().tried[lv.id]) || save().stars[lv.id] ? `<button class="btn" data-a="expert">${icon('i-eye')}Expert solution</button>` : ''}
        <button class="btn" data-a="restart">${icon('i-retry')}Restart level</button>
        <button class="btn" data-a="help">${icon('i-eye')}How to play</button>
        <button class="btn" data-a="settings">${icon('i-gear')}Settings</button>
        <button class="btn" data-a="quit">${icon('i-map')}Exit to levels</button>
      </div>`, {
      resume: resume,
      expert: () => TL.replay.open(),
      restart: () => confirmBox('Restart level?', 'Your current design will be cleared (undo can bring it back).', 'Restart', () => {
        closeModal(); stopTest();
        const before = clone(app.design);
        app.design = app.level.initial ? clone(app.level.initial) : { joints: app.level.anchors.map((a) => ({ x: a.x, y: a.y })), members: [] };
        app.hist.push(before); app.fut = []; save().designs[app.level.id] = app.design; G.persist(); G.updateBudget(); G.updateUndo(); app.sel = -1; G.renderInspector();
      }, openPause),
      help: () => showHelp(openPause),
      settings: () => openSettings(openPause),
      quit: () => { closeModal(); stopTest(); G.go('map'); }
    }, resume);
    function resume() { closeModal(); if (app.test && app.test.paused) togglePauseTest(); }
  }
  $('#p-pause').addEventListener('click', () => { sfx.click(); openPause(); });
  $('#p-fit').addEventListener('click', () => { sfx.click(); G.resetView(); });

  function showHelp(back) {
    const step = (ic, t, d) => `<div class="tip" style="display:flex;gap:12px;align-items:center;margin-top:8px"><span class="badge" style="width:42px;height:42px;font-size:20px;border-radius:12px">${icon(ic)}</span><div><b style="margin:0">${t}</b>${d}</div></div>`;
    openModal(`<h2>How to build</h2><p class="sub">Real structural analysis decides if it stands.</p>
      ${step('i-build', 'Drag to build', 'Drag between grid points or joints. Pick a material first. Road runs along the dashed deck line.')}
      ${step('i-bolt', 'Triangles hold', 'Squares fold. Every panel needs a diagonal.')}
      ${step('i-truck', 'Test it', 'Blue members are in tension, red in compression. Brighter means closer to failure.')}
      ${step('i-star', 'Spend less', 'Pass under the cost targets for 3 stars. Tap a member after a test to see how hard it worked.')}
      <p class="sub small" style="margin-top:12px"><kbd>1</kbd>–<kbd>7</kbd> materials · <kbd>B</kbd>/<kbd>M</kbd>/<kbd>E</kbd> tools · <kbd>Enter</kbd> test · <kbd>Ctrl</kbd>+<kbd>Z</kbd> undo</p>
      <div class="modal-actions"><button class="btn btn-go" data-a="ok">Let’s build</button></div>`, { ok: () => (back ? back() : closeModal()) }, () => (back ? back() : closeModal()));
  }

  // ---------- settings ----------
  function openSettings(back) {
    const sv = save(), st = sv.settings;
    const p = sv.player;
    const online = api.enabled
      ? `<div class="settings-sec"><h3>Online profile</h3>
          <div class="field"><label for="s-name">Engineer name (leaderboards)</label><div class="row"><input type="text" id="s-name" class="grow" maxlength="16" placeholder="e.g. Shanu" value="${p ? esc(p.name) : ''}"><button class="btn" id="s-name-save">${p ? 'Rename' : 'Join'}</button></div><small class="muted small" id="s-name-msg">${p ? 'Your designs are posted under this name.' : 'Join to post scores and back up progress.'}</small></div>
          ${p ? `<div class="field"><span>Transfer code (keep it secret)</span><div class="code" id="s-code">${esc(p.token)}</div><div class="row"><button class="btn" id="s-copy">Copy code</button><small class="muted small grow">Use it to restore progress on another device.</small></div></div>` : ''}
          <div class="field"><label for="s-restore">Restore from a transfer code</label><div class="row"><input type="text" id="s-restore" class="grow" placeholder="Paste code"><button class="btn" id="s-restore-go">Restore</button></div></div>
        </div>`
      : `<div class="settings-sec"><h3>Online profile</h3><p class="muted small">Online leaderboards aren’t configured for this build, so the game is running fully offline. Your progress is saved on this device.</p></div>`;
    openModal(`<h2>Settings</h2>
      <div class="settings-sec"><h3>Audio</h3>
        <div class="field"><label for="s-music">Music</label><input type="range" id="s-music" min="0" max="1" step="0.05" value="${st.music}"></div>
        <div class="field"><label for="s-sfx">Sound effects</label><input type="range" id="s-sfx" min="0" max="1" step="0.05" value="${st.sfx}"></div>
      </div>
      <div class="settings-sec"><h3>Display</h3>
        <div class="row field"><span class="grow">Force values on members during tests</span><button class="switch" role="switch" id="s-labels" aria-checked="${st.labels}"></button></div>
        <div class="field"><label for="s-ex">Deflection magnification</label><select id="s-ex" class="btn" style="text-transform:none;letter-spacing:0;font:600 14px var(--body)">${[1, 10, 30, 100].map((v) => `<option value="${v}"${v === st.exaggerate ? ' selected' : ''}>${v}× ${v === 1 ? '(true scale)' : ''}</option>`).join('')}</select></div>
        <div class="row field"><span class="grow">Reduce motion &amp; effects</span><button class="switch" role="switch" id="s-reduced" aria-checked="${st.reduced}"></button></div>
      </div>
      ${online}
      ${root.TL.native && root.TL.native.settingsHtml ? root.TL.native.settingsHtml() : ''}
      <div class="settings-sec"><h3>Data</h3><button class="btn btn-ghost danger" id="s-reset" style="width:100%">Reset all progress</button></div>
      <div class="modal-actions"><button class="btn btn-go" data-a="done">Done</button></div>`, { done: () => (back ? back() : closeModal()) }, () => (back ? back() : closeModal()));
    const card = $('#modal-card');
    if (root.TL.native && root.TL.native.bindSettings) root.TL.native.bindSettings(card, () => openSettings(back));
    card.querySelector('#s-music').addEventListener('input', (e) => { st.music = +e.target.value; G.persist(); G.applyAudioSettings(); });
    card.querySelector('#s-sfx').addEventListener('input', (e) => { st.sfx = +e.target.value; G.persist(); G.applyAudioSettings(); });
    card.querySelector('#s-sfx').addEventListener('change', () => sfx.select());
    const sw = (id, key) => card.querySelector(id).addEventListener('click', (e) => { st[key] = !st[key]; e.currentTarget.setAttribute('aria-checked', st[key]); G.persist(); sfx.click(); });
    sw('#s-labels', 'labels'); sw('#s-reduced', 'reduced');
    card.querySelector('#s-ex').addEventListener('change', (e) => { st.exaggerate = +e.target.value; G.persist(); });
    card.querySelector('#s-reset').addEventListener('click', () => confirmBox('Reset everything?', 'Stars, designs, achievements and settings on this device will be erased. This cannot be undone.', 'Erase', () => {
      try { localStorage.removeItem('trusslab.v1'); } catch (e) { /* ignore */ }
      location.reload();
    }, () => openSettings(back)));
    if (api.enabled) {
      const msg = card.querySelector('#s-name-msg');
      card.querySelector('#s-name-save').addEventListener('click', () => {
        const name = card.querySelector('#s-name').value.trim();
        msg.textContent = 'Saving…';
        const done = () => { msg.textContent = 'Saved.'; setTimeout(() => openSettings(back), 400); };
        if (sv.player) api.rename(name).then((r) => { sv.player.name = r.name; G.persist(); done(); }).catch((e) => { msg.textContent = e.message; });
        else register(name).then(done).catch((e) => { msg.textContent = e.message; });
      });
      const copy = card.querySelector('#s-copy');
      if (copy) copy.addEventListener('click', () => { navigator.clipboard.writeText(sv.player.token).then(() => { copy.textContent = 'Copied!'; }).catch(() => { copy.textContent = 'Select & copy manually'; }); });
      card.querySelector('#s-restore-go').addEventListener('click', () => {
        const code = card.querySelector('#s-restore').value.trim();
        if (!/^[a-f0-9]{64}$/.test(code)) { msg.textContent = 'That doesn’t look like a transfer code.'; return; }
        api.setToken(code);
        api.me().then((me) => api.getProgress().then((pr) => {
          sv.player = { id: me.id, name: me.name, token: code };
          G.mergeProgress(sv, pr.data); G.persist(); G.queueSync();
          G.toast(`Welcome back, ${me.name}! Progress restored.`, 'good');
          closeModal(); G.renderTitle();
        })).catch((e) => { api.setToken(sv.player ? sv.player.token : null); msg.textContent = e.status === 401 ? 'Code not recognised.' : e.message; });
      });
    }
  }
  function register(name) {
    const sv = save();
    return api.register(name).then((r) => {
      sv.player = { id: r.id, name: r.name, token: r.token };
      api.setToken(r.token); G.persist();
      return api.putProgress(G.progressPayload()).catch(() => null).then(() => r);
    });
  }
  function askName(after) {
    openModal(`<h2>Join the leaderboard</h2><p class="sub">Pick an engineer name. Your bridges are re-checked on the server, so every score is real.</p>
      <div class="field"><label for="n-name">Engineer name</label><input type="text" id="n-name" maxlength="16" placeholder="2–16 letters, numbers, spaces" autocomplete="nickname"></div>
      <small class="muted small" id="n-msg"></small>
      <div class="modal-actions"><button class="btn" data-a="cancel">Cancel</button><button class="btn btn-go" data-a="join">Join</button></div>`, {
      cancel: () => { closeModal(); if (app.test) finishTest(); },
      join: () => {
        const name = $('#n-name').value.trim(), msg = $('#n-msg');
        msg.textContent = 'Creating profile…';
        register(name).then(() => { closeModal(); if (app.test && app.test.result.pass) showWin(app.test.result); else if (after) after(); }).catch((e) => { msg.textContent = e.message; });
      }
    }, () => closeModal());
    setTimeout(() => { const i = $('#n-name'); if (i) i.focus(); }, 50);
  }

  // ======================================================================
  // Render loop
  // ======================================================================
  function displayExaggeration() { return save().settings.exaggerate || 1; }
  // title/menu demo: the Steel Works reference truss with a live truck
  const DEMO_LEVEL = LEVELS.find((l) => l.id === '2-1');
  const demo = (() => {
    const r = E.testBridge(DEMO_LEVEL.solution, DEMO_LEVEL, { keepSteps: true, step: 0.25 });
    return { r, front: -10, wheel: 0 };
  })();
  function drawDemo(t, dt, dim) {
    const { W, H } = G.dims();
    const cam = S.camera(DEMO_LEVEL, W, H, { top: H * (W < 680 ? 0.62 : 0.6), bottom: 4, left: -W * 0.08, right: -W * 0.08 });
    S.drawWorld(ctx, cam, DEMO_LEVEL, WORLDS[1], t, {});
    demo.front += dt * 4.5; demo.wheel += dt * 4.5 / 0.4;
    if (demo.front > 30) demo.front = -10;
    const lv = DEMO_LEVEL, V = E.VEHICLES.truck, wb = 4;
    const idx = demo.front < 0 || demo.front > 16 + wb ? 0 : 1 + Math.round(demo.front / 0.25);
    const s = demo.r.steps[Math.min(idx, demo.r.steps.length - 1)];
    const o = { level: lv, N: s.N, util: s.util, active: s.active, disp: s.disp, exaggerate: 30, time: t };
    S.drawBridge(ctx, cam, lv.solution, Object.assign({}, o, { only: 'road' }));
    const chain = E.roadChain(lv.solution, lv).chain;
    const yAt = (x) => { const c = chain.find((q) => x >= q.xa && x <= q.xb); if (!c) return lv.deckY; const tt = (x - c.xa) / (c.xb - c.xa); return lv.deckY + (s.disp[c.ja * 2 + 1] * (1 - tt) + s.disp[c.jb * 2 + 1] * tt) * 30; };
    const yf = yAt(demo.front), yr = yAt(demo.front - wb);
    S.drawVehicle(ctx, cam, 'truck', demo.front, yf, Math.atan2(yf - yr, wb), -demo.wheel);
    S.drawBridge(ctx, cam, lv.solution, Object.assign({}, o, { only: 'struct' }));
    if (dim) { ctx.fillStyle = `rgba(8,12,18,${dim})`; ctx.fillRect(0, 0, W, H); }
  }

  function drawPlay(t) {
    const lv = app.level, cam = app.cam, d = app.design;
    S.drawWorld(ctx, cam, lv, app.world, t, { blueprint: app.mode === 'build', subtle: true });
    if (app.collapse) { drawCollapse(t); return; }
    if (app.mode === 'test' && app.test) {
      const T = app.test, s = T.result.steps[stepIndexFor(T.t > 0 ? T.front : null)] || T.result.steps[0];
      const ex = displayExaggeration();
      const opts = s && s.N ? { level: lv, N: s.N, util: s.util, active: s.active, disp: s.disp, exaggerate: ex, time: t, labels: save().settings.labels } : { level: lv };
      // through-truss look: deck, then the vehicle, then the side truss in front of it
      S.drawBridge(ctx, cam, d, Object.assign({}, opts, { only: 'road' }));
      const yAt = (x) => (x < lv.gap[0] || x > lv.gap[1] || !s || !s.disp) ? lv.deckY : lv.deckY + deckDispAt(x, s.disp) * ex;
      const yf = yAt(T.front), yr = yAt(T.front - T.wb);
      S.drawVehicle(ctx, cam, lv.vehicle, T.front, yf, Math.atan2(yf - yr, T.wb), -T.wheel);
      S.drawBridge(ctx, cam, d, Object.assign({}, opts, { only: 'struct' }));
      return;
    }
    const invalid = new Set();
    E.validate(d, lv).forEach((i) => { if (i.member !== undefined) invalid.add(i.member); });
    S.drawBridge(ctx, cam, d, { level: lv, selected: app.sel, hoverMember: app.tool !== 'move' ? app.hoverM : -1, hoverJoint: app.hoverJ, invalid });
    // drag preview
    const dr = app.drag;
    if (dr && dr.moved && app.tool === 'build') {
      const prob = memberProblemSafe(dr.start, dr.cur);
      S.drawMember(ctx, cam, { mat: app.mat }, dr.start, dr.cur, { ghost: true, invalid: !!prob, time: t });
      S.drawJoint(ctx, cam, dr.cur, { hover: true });
      const L = Math.hypot(dr.cur.x - dr.start.x, dr.cur.y - dr.start.y);
      const lx = cam.x((dr.start.x + dr.cur.x) / 2), ly = cam.y((dr.start.y + dr.cur.y) / 2) - 18;
      const txt = prob ? prob : `${L.toFixed(1)} m · ${money(M[app.mat].cost * L)}`;
      ctx.font = '700 13px Inter, system-ui, sans-serif';
      const w = ctx.measureText(txt).width + 16;
      ctx.fillStyle = prob ? 'rgba(120,20,20,0.92)' : 'rgba(13,17,23,0.9)'; S.rrect(ctx, lx - w / 2, ly - 13, w, 26, 8); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, lx, ly + 0.5);
    }
    // snap cursor
    if (!dr && app.hoverJ < 0 && app.hoverM < 0 && app.pointer && app.tool === 'build') {
      const p = app.pointer;
      if (G.placeable(p)) { ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cam.x(p.x), cam.y(p.y), 6, 0, TAU); ctx.stroke(); }
    }
  }
  function memberProblemSafe(a, b) { return G.memberProblem(a, b, app.mat); }
  cv.addEventListener('pointermove', (e) => {
    if (app.screen !== 'play' || !app.cam) return;
    app.pointer = { x: Math.round(app.cam.wx(e.clientX) * 2) / 2, y: Math.round(app.cam.wy(e.clientY) * 2) / 2 };
  });

  function drawCollapse(t) {
    const c = app.collapse, cam = app.cam;
    const drawSet = (road) => { for (const k of c.C) { if ((k.mat === 'road') !== road) continue; const A = c.P[k.a], B = c.P[k.b]; S.drawMember(ctx, cam, { mat: k.mat }, A, B, { time: t, invalid: k.failed }); } };
    drawSet(true);
    if (c.veh) { const f = c.veh.f, r = c.veh.r; S.drawVehicle(ctx, cam, app.level.vehicle, f.x, f.y, Math.atan2(f.y - r.y, f.x - r.x), -app.test.wheel); }
    drawSet(false);
    c.P.forEach((p, i) => { if (!p.pin && i < app.design.joints.length) S.drawJoint(ctx, cam, p, {}); });
  }

  // ---------- calc rendering ----------
  function calcCamera() {
    const p = app.calc.p, { W, H } = G.dims();
    const xs = p.j.map((q) => q[0]), ys = p.j.map((q) => q[1]);
    const lvLike = { gap: [Math.min(...xs) - 1, Math.max(...xs) + 1], zone: { y0: Math.min(...ys) - 3.2, y1: Math.max(...ys) + 1.6 }, water: Math.min(...ys) - 1.5, deckY: Math.min(...ys), anchors: [] };
    const mobile = W < 680;
    const pr = document.getElementById('cq-panel').getBoundingClientRect();
    const hud = document.querySelector('#scr-calc .topbar').getBoundingClientRect();
    const stacked = pr.left < W * 0.45; // panel spans the bottom on narrow screens
    return S.camera(lvLike, W, H, { top: hud.bottom + 6, bottom: stacked ? H - pr.top + 10 : 30, left: 24, right: stacked ? 24 : W - pr.left + 16 });
  }
  function drawCalc(t) {
    const { W, H } = G.dims(), c = app.calc, p = c.p, cam = app.calcCam;
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0c2a4a'); g.addColorStop(1, '#081a2e');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(160,210,255,0.07)'; ctx.lineWidth = 1;
    for (let x = Math.floor(cam.wx(0)); x <= cam.wx(W); x += 0.5) { ctx.beginPath(); ctx.moveTo(cam.x(x), 0); ctx.lineTo(cam.x(x), H); ctx.stroke(); }
    for (let y = Math.floor(cam.wy(H)); y <= cam.wy(0); y += 0.5) { ctx.beginPath(); ctx.moveTo(0, cam.y(y)); ctx.lineTo(W, cam.y(y)); ctx.stroke(); }
    const J = p.j.map(([x, y]) => ({ x, y }));
    const sol = c.revealed ? c.sol : null;
    // dimensions along the bottom
    const ymin = Math.min(...p.j.map((q) => q[1]));
    const xsU = [...new Set(p.j.map((q) => q[0]))].sort((a, b) => a - b);
    ctx.strokeStyle = 'rgba(200,225,255,0.5)'; ctx.fillStyle = 'rgba(220,235,255,0.85)'; ctx.font = '600 12px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const dy = cam.y(ymin) + 118;
    for (let k = 0; k < xsU.length - 1; k++) {
      const a = cam.x(xsU[k]), b = cam.x(xsU[k + 1]);
      ctx.beginPath(); ctx.moveTo(a, dy); ctx.lineTo(b, dy); ctx.moveTo(a, dy - 5); ctx.lineTo(a, dy + 5); ctx.moveTo(b, dy - 5); ctx.lineTo(b, dy + 5); ctx.stroke();
      ctx.fillText(`${+(xsU[k + 1] - xsU[k]).toFixed(2)} m`, (a + b) / 2, dy + 13);
    }
    const ysU = [...new Set(p.j.map((q) => q[1]))].sort((a, b) => a - b);
    const dx = cam.x(Math.min(...p.j.map((q) => q[0])) - 0.9);
    for (let k = 0; k < ysU.length - 1; k++) {
      const a = cam.y(ysU[k]), b = cam.y(ysU[k + 1]);
      ctx.beginPath(); ctx.moveTo(dx, a); ctx.lineTo(dx, b); ctx.moveTo(dx - 5, a); ctx.lineTo(dx + 5, a); ctx.moveTo(dx - 5, b); ctx.lineTo(dx + 5, b); ctx.stroke();
      ctx.save(); ctx.translate(dx - 12, (a + b) / 2); ctx.rotate(-Math.PI / 2); ctx.fillText(`${+(ysU[k + 1] - ysU[k]).toFixed(2)} m`, 0, 0); ctx.restore();
    }
    // members
    p.m.forEach(([a, b], i) => {
      const A = J[a], B = J[b];
      const q = p.q, isQ = q.type === 'member' && q.member === i, picked = c.picked && c.picked.has(i);
      let col = '#cfe3ff', w = 4;
      if (sol) { col = Math.abs(sol.N[i]) < 1e-6 ? '#7d8a99' : S.forceColor(sol.N[i], Math.min(1, Math.abs(sol.N[i]) / c.maxN)); w = 5; }
      if (picked) { col = '#ffc93c'; w = 6; }
      if (isQ && !sol) { ctx.save(); ctx.globalAlpha = 0.35 + 0.35 * Math.abs(Math.sin(t * 3)); ctx.strokeStyle = '#ff7a1a'; ctx.lineWidth = 16; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(cam.x(A.x), cam.y(A.y)); ctx.lineTo(cam.x(B.x), cam.y(B.y)); ctx.stroke(); ctx.restore(); }
      ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = w + 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cam.x(A.x), cam.y(A.y)); ctx.lineTo(cam.x(B.x), cam.y(B.y)); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(cam.x(A.x), cam.y(A.y)); ctx.lineTo(cam.x(B.x), cam.y(B.y)); ctx.stroke();
      if (sol) {
        const mx = cam.x((A.x + B.x) / 2), my = cam.y((A.y + B.y) / 2);
        const v = sol.N[i], txt = Math.abs(v) < 1e-6 ? '0' : `${Math.abs(v).toFixed(2)} ${v > 0 ? 'T' : 'C'}`;
        ctx.font = '700 12px ui-monospace, Menlo, monospace'; const tw = ctx.measureText(txt).width + 10;
        ctx.fillStyle = 'rgba(8,14,24,0.88)'; ctx.fillRect(mx - tw / 2, my - 9, tw, 18);
        ctx.fillStyle = Math.abs(v) < 1e-6 ? '#aab6c4' : v > 0 ? '#9cc8ff' : '#ff9a90'; ctx.fillText(txt, mx, my + 0.5);
      }
    });
    // supports
    p.s.forEach(([j, type]) => {
      const A = J[j], x = cam.x(A.x), y = cam.y(A.y), s = Math.max(14, cam.s * 0.35);
      ctx.fillStyle = '#ffb02e'; ctx.strokeStyle = '#2b1b05'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - s * 0.7, y + s); ctx.lineTo(x + s * 0.7, y + s); ctx.closePath(); ctx.fill(); ctx.stroke();
      if (type === 'roller') for (const ox of [-0.35, 0.35]) { ctx.beginPath(); ctx.arc(x + ox * s, y + s + 5, 4, 0, TAU); ctx.fill(); ctx.stroke(); }
      ctx.strokeStyle = '#8fa3b8'; ctx.beginPath(); ctx.moveTo(x - s, y + s + (type === 'roller' ? 10 : 2)); ctx.lineTo(x + s, y + s + (type === 'roller' ? 10 : 2)); ctx.stroke();
      if (p.q.type === 'reaction' && p.q.joint === j && !sol) { ctx.save(); ctx.globalAlpha = 0.4 + 0.4 * Math.abs(Math.sin(t * 3)); ctx.strokeStyle = '#ff7a1a'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y + s * 0.5, s * 1.3, 0, TAU); ctx.stroke(); ctx.restore(); }
      if (sol) {
        const R = sol.reactions[j];
        ctx.font = '700 12px ui-monospace, Menlo, monospace'; ctx.fillStyle = '#ffd56a';
        const parts = []; if (Math.abs(R.x) > 1e-6) parts.push(`Rx ${nz(R.x)}`); if (Math.abs(R.y) > 1e-6) parts.push(`Ry ${nz(R.y)}`);
        ctx.fillText(parts.join('  ') + ' kN', x, y + s + 28 + (p.f.some((f) => f[0] === j) ? 60 : 0));
      }
    });
    // loads
    const yBottom = Math.min(...p.j.map((q) => q[1]));
    p.f.forEach(([j, fx, fy]) => {
      const A = J[j], x = cam.x(A.x), y = cam.y(A.y), mag = Math.hypot(fx, fy), L = 46;
      const ux = fx / mag, uy = -fy / mag; // screen direction of the force
      const hang = A.y <= yBottom + 1e-6 && uy > 0.5; // bottom-chord loads hang below the truss, clear of member labels
      ctx.strokeStyle = '#ff5a4e'; ctx.fillStyle = '#ff5a4e'; ctx.lineWidth = 3.5;
      let tail, head, lab;
      if (hang) { tail = [x + ux * 10, y + uy * 10]; head = [x + ux * (L + 10), y + uy * (L + 10)]; lab = [head[0] + ux * 14, head[1] + uy * 14]; }
      else { tail = [x - ux * (L + 8), y - uy * (L + 8)]; head = [x - ux * 8, y - uy * 8]; lab = [tail[0] - ux * 14, tail[1] - uy * 14]; }
      ctx.beginPath(); ctx.moveTo(tail[0], tail[1]); ctx.lineTo(head[0], head[1]); ctx.stroke();
      const nx = -uy, ny = ux;
      ctx.beginPath(); ctx.moveTo(head[0], head[1]); ctx.lineTo(head[0] - ux * 12 + nx * 6, head[1] - uy * 12 + ny * 6); ctx.lineTo(head[0] - ux * 12 - nx * 6, head[1] - uy * 12 - ny * 6); ctx.closePath(); ctx.fill();
      ctx.font = '800 15px "Barlow Condensed", sans-serif'; ctx.fillStyle = '#ffb3ad';
      ctx.fillText(`${+mag.toFixed(2)} kN`, lab[0], lab[1]);
    });
    // joints with labels
    J.forEach((A, i) => {
      const x = cam.x(A.x), y = cam.y(A.y);
      ctx.beginPath(); ctx.arc(x, y, 7, 0, TAU); ctx.fillStyle = '#e9eef3'; ctx.fill(); ctx.strokeStyle = '#11161d'; ctx.lineWidth = 2; ctx.stroke();
      ctx.font = '800 17px "Barlow Condensed", sans-serif'; ctx.fillStyle = '#ffffff';
      const above = A.y >= Math.max(...p.j.map((q) => q[1])) - 1e-6 || !p.s.some((s) => s[0] === i);
      ctx.fillText(jl(i), x + 13, y + (above ? -14 : 16));
    });
  }

  // ======================================================================
  // Calc Challenges
  // ======================================================================
  function renderCalcList() {
    const sv = save();
    $('#c-solved').textContent = Object.keys(sv.calc).length;
    $('#calc-grid').innerHTML = PROBLEMS.map((p, i) => `<button class="ccard" data-i="${i}" style="animation-delay:${i * 0.03}s"><span class="cnum">CHALLENGE ${String(i + 1).padStart(2, '0')}</span><b>${esc(p.title)}</b><small>${esc(p.method)}</small>
      <span class="row"><span class="diff">${[1, 2, 3].map((d) => `<i class="${d <= p.difficulty ? 'on' : ''}"></i>`).join('')}</span>${sv.calc[p.id] ? `<span class="solved">${icon('i-check')}Solved</span>` : ''}</span></button>`).join('');
    $$('#calc-grid .ccard').forEach((b) => b.addEventListener('click', () => { sfx.click(); openCalc(+b.dataset.i); }));
  }
  const nz = (v) => (Math.abs(v) < 0.005 ? '0.00' : v.toFixed(2));
  function memberName(p, i) { const [a, b] = p.m[i]; return `${jl(a)}${jl(b)}`; }
  function openCalc(i) {
    const p = PROBLEMS[i];
    const sol = E.analyse(p.j.map(([x, y]) => ({ x, y })), p.m, p.s, p.f);
    app.calc = { i, p, sol, revealed: false, picked: p.q.type === 'zero' ? new Set() : null, tries: 0, maxN: Math.max(...sol.N.map(Math.abs), 1), sign: 'T' };
    $('#cq-title').textContent = p.title; $('#cq-method').textContent = p.method;
    $('#cq-diff').innerHTML = `<span class="diff">${[1, 2, 3].map((d) => `<i class="${d <= p.difficulty ? 'on' : ''}"></i>`).join('')}</span>`;
    G.show('calc');
    app.calcCam = calcCamera();
    renderCalcPanel();
  }
  function questionText(p) {
    if (p.q.type === 'member') return `Find the axial force in member <b>${memberName(p, p.q.member)}</b>. Enter its magnitude and choose tension or compression.`;
    if (p.q.type === 'reaction') return `Find the <b>${p.q.dir === 'y' ? 'vertical' : 'horizontal'}</b> reaction at support <b>${jl(p.q.joint)}</b> (kN, ${p.q.dir === 'y' ? 'positive up' : 'positive right'}).`;
    return 'Tap every <b>zero-force member</b> on the drawing, then check your answer.';
  }
  function renderCalcPanel(feedback) {
    const c = app.calc, p = c.p, panel = $('#cq-panel');
    const input = p.q.type === 'zero'
      ? `<p class="muted small">Selected: ${c.picked.size ? [...c.picked].map((i) => memberName(p, i)).join(', ') : 'none'}</p>`
      : `<div class="answer"><input type="text" inputmode="decimal" id="cq-in" placeholder="0.00" autocomplete="off" aria-label="Answer in kN"><span class="unit">kN</span>${p.q.type === 'member' ? `<div class="seg" role="group" aria-label="Tension or compression"><button class="${c.sign === 'T' ? 'on t' : ''}" data-s="T">T</button><button class="${c.sign === 'C' ? 'on c' : ''}" data-s="C">C</button></div>` : ''}</div>`;
    panel.innerHTML = `<h4>Question</h4><p>${questionText(p)}</p>${input}
      <div class="calc-actions"><button class="btn" id="cq-show">${icon('i-eye')}${c.revealed ? 'Solution shown' : 'Solution'}</button><button class="btn btn-go" id="cq-check">${icon('i-check')}Check</button></div>
      ${feedback || ''}`;
    const inp = panel.querySelector('#cq-in');
    if (inp) { inp.value = c.lastVal || ''; inp.addEventListener('input', () => { c.lastVal = inp.value; }); inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') checkCalc(); }); }
    panel.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => { c.sign = b.dataset.s; sfx.click(); renderCalcPanel(feedback); }));
    panel.querySelector('#cq-check').addEventListener('click', checkCalc);
    panel.querySelector('#cq-show').addEventListener('click', () => { c.revealed = true; sfx.select(); renderCalcPanel(solutionHtml()); });
    requestAnimationFrame(() => { if (app.calc) app.calcCam = calcCamera(); });
  }
  function correctValue() {
    const c = app.calc, p = c.p;
    if (p.q.type === 'member') return c.sol.N[p.q.member];
    if (p.q.type === 'reaction') return c.sol.reactions[p.q.joint][p.q.dir];
    return null;
  }
  function zeroSet() { return new Set(app.calc.sol.N.map((n, i) => (Math.abs(n) < 1e-6 ? i : -1)).filter((i) => i >= 0)); }
  function checkCalc() {
    const c = app.calc, p = c.p;
    let ok = false;
    if (p.q.type === 'zero') {
      const z = zeroSet();
      ok = z.size === c.picked.size && [...z].every((i) => c.picked.has(i));
    } else {
      const raw = (c.lastVal || '').replace(',', '.').trim();
      const v = parseFloat(raw);
      if (!isFinite(v)) { sfx.error(); renderCalcPanel('<div class="feedback no">Enter a number first.</div>'); return; }
      const target = correctValue(), tol = Math.max(0.05, Math.abs(target) * 0.01);
      if (p.q.type === 'member') ok = Math.abs(Math.abs(v) - Math.abs(target)) <= tol && (Math.abs(target) < 0.05 || (c.sign === 'T') === (target > 0));
      else ok = Math.abs(v - target) <= tol;
    }
    c.tries++;
    if (ok) {
      const sv = save(); const first = !sv.calc[p.id];
      sv.calc[p.id] = true; G.persist(); G.queueSync(); G.checkProgressAch();
      sfx.correct(); confetti(60); c.revealed = true;
      const next = PROBLEMS[c.i + 1];
      renderCalcPanel(`<div class="feedback ok"><b>Correct!</b>${first ? ' Challenge solved.' : ''}</div>${solutionHtml()}<div class="calc-actions" style="margin-top:10px">${next ? `<button class="btn btn-go" id="cq-next">Next challenge ${icon('i-play')}</button>` : `<button class="btn btn-go" id="cq-done">All done ${icon('i-check')}</button>`}</div>`);
      const nb = $('#cq-next'); if (nb) nb.addEventListener('click', () => { sfx.click(); openCalc(c.i + 1); });
      const db = $('#cq-done'); if (db) db.addEventListener('click', () => G.go('calclist'));
    } else {
      sfx.wrong();
      let hint = 'Not quite. Check your free-body diagram and signs.';
      if (p.q.type === 'member') { const target = correctValue(), v = parseFloat((c.lastVal || '').replace(',', '.')); if (Math.abs(Math.abs(v) - Math.abs(target)) <= Math.max(0.05, Math.abs(target) * 0.01)) hint = 'Right magnitude, but is it tension or compression?'; }
      if (p.q.type === 'zero') hint = 'Not quite. Look for joints with only two non-collinear members and no load, or three members where two are collinear.';
      renderCalcPanel(`<div class="feedback no">${hint}</div>`);
    }
  }
  function solutionHtml() {
    const c = app.calc, p = c.p, sol = c.sol;
    const reac = p.s.map(([j]) => { const R = sol.reactions[j]; const parts = []; if (p.s.find((s) => s[0] === j)[1] === 'pin') parts.push(`R<sub>${jl(j)}x</sub> = <b>${nz(R.x)}</b>`); parts.push(`R<sub>${jl(j)}y</sub> = <b>${nz(R.y)}</b>`); return parts.join(', '); }).join('; ');
    let ans = '';
    if (p.q.type === 'member') { const v = sol.N[p.q.member]; ans = `F<sub>${memberName(p, p.q.member)}</sub> = <b>${Math.abs(v).toFixed(2)} kN ${v > 0 ? '(tension)' : '(compression)'}</b>`; }
    else if (p.q.type === 'reaction') ans = `R<sub>${jl(p.q.joint)}${p.q.dir}</sub> = <b>${nz(correctValue())} kN</b>`;
    else { const z = [...zeroSet()]; ans = `Zero-force members: <b>${z.map((i) => memberName(p, i)).join(', ')}</b>`; }
    const how = p.q.type === 'zero' ? 'Apply the zero-force rules joint by joint: an unloaded joint with two non-collinear members means both are zero; with three members where two are collinear, the third is zero.'
      : /sections/i.test(p.method) ? `Cut through the member and take moments about the point where the other two cut members meet, so only the wanted force appears in ΣM = 0.`
        : /joints/i.test(p.method) ? 'Start at a joint with at most two unknowns, resolve ΣFx = 0 and ΣFy = 0, and work along the truss.'
          : 'Treat the whole truss as one free body: ΣM about one support gives the other reaction; ΣFx = 0 and ΣFy = 0 give the rest.';
    return `<ol class="steps"><li>Reactions from equilibrium: ${reac} kN</li><li>${how}</li><li>${ans}</li></ol>`;
  }
  function calcPointer(e) {
    const c = app.calc; if (!c || c.p.q.type !== 'zero' || c.revealed) return;
    const cam = app.calcCam, p = c.p;
    let best = -1, bd = e.pointerType === 'touch' ? 26 : 16;
    p.m.forEach(([a, b], i) => {
      const ax = cam.x(p.j[a][0]), ay = cam.y(p.j[a][1]), bx = cam.x(p.j[b][0]), by = cam.y(p.j[b][1]);
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((e.clientX - ax) * dx + (e.clientY - ay) * dy) / L2));
      const d = Math.hypot(e.clientX - (ax + t * dx), e.clientY - (ay + t * dy));
      if (d < bd) { bd = d; best = i; }
    });
    if (best < 0) return;
    if (c.picked.has(best)) c.picked.delete(best); else c.picked.add(best);
    sfx.select(); renderCalcPanel();
  }

  // ======================================================================
  // Leaderboards
  // ======================================================================
  let boardTab = 'global';
  function renderBoard(tab) {
    boardTab = tab || boardTab;
    const tabs = [{ id: 'global', name: 'Global' }].concat(LEVELS.map((l) => ({ id: l.id, name: l.id })));
    $('#lb-tabs').innerHTML = tabs.map((t) => `<button class="btab${t.id === boardTab ? ' on' : ''}" data-t="${t.id}">${esc(t.name)}</button>`).join('');
    $$('#lb-tabs .btab').forEach((b) => b.addEventListener('click', () => { sfx.click(); renderBoard(b.dataset.t); }));
    const card = $('#lb-card');
    if (!api.enabled) { card.innerHTML = `<div class="empty">${icon('i-trophy')}<b>Offline mode</b><span>Online leaderboards aren’t configured for this build. Your scores are saved on this device.</span></div>`; G.setOnline('off'); return; }
    card.innerHTML = `<div class="empty"><span class="spinner"></span><span>Loading…</span></div>`;
    const lv = LEVELS.find((l) => l.id === boardTab);
    const req = boardTab === 'global' ? api.global() : api.leaderboard(boardTab);
    req.then((res) => {
      G.setOnline('on');
      const rows = res.rows || [];
      const meId = save().player && save().player.id;
      const head = lv ? `<div class="lb-row" style="background:none"><span></span><span class="muted small">${esc(lv.name)} · lowest verified cost wins</span><span></span><span></span></div>` : `<div class="lb-row" style="background:none"><span></span><span class="muted small">Total stars across all levels, then total cost</span><span></span><span></span></div>`;
      if (!rows.length) { card.innerHTML = `<div class="empty">${icon('i-trophy')}<b>No entries yet</b><span>${lv ? 'Be the first engineer to post a design here.' : 'Complete a level while online to appear here.'}</span></div>`; return; }
      card.innerHTML = head + rows.map((r, i) => `<div class="lb-row${r.playerId === meId ? ' me' : ''}" style="animation-delay:${i * 0.03}s"><span class="lb-rank">${r.rank}</span><span class="lb-name">${esc(r.name)}</span>
        <span class="lb-sub">${lv ? `${'★'.repeat(r.stars)} · ${r.members} members` : `${r.levels} levels`}</span><span class="lb-val">${lv ? money(r.cost) : `${r.stars}★`}</span></div>`).join('') +
        (res.me && !rows.some((r) => r.playerId === meId) ? `<div class="lb-row me"><span class="lb-rank">${res.me.rank}</span><span class="lb-name">${esc(res.me.name)} (you)</span><span class="lb-sub"></span><span class="lb-val">${lv ? money(res.me.cost) : res.me.stars + '★'}</span></div>` : '');
    }).catch((e) => {
      G.setOnline('down');
      card.innerHTML = `<div class="empty">${icon('i-trophy')}<b>Can’t load the leaderboard</b><span>${esc(e.message)}</span><button class="btn" id="lb-retry">${icon('i-retry')}Retry</button></div>`;
      $('#lb-retry').addEventListener('click', () => renderBoard(boardTab));
    });
  }

  // ======================================================================
  // Achievements screen
  // ======================================================================
  function renderAch() {
    const sv = save();
    $('#a-count').textContent = Object.keys(sv.ach).length;
    $('#ach-grid').innerHTML = G.ACH.map((a, i) => `<div class="ach${sv.ach[a.id] ? '' : ' locked'}" style="animation-delay:${i * 0.03}s"><span class="badge">${icon(sv.ach[a.id] ? a.icon : 'i-lock')}</span><div><b>${esc(a.name)}</b><small>${esc(a.desc)}</small></div></div>`).join('');
  }

  // ======================================================================
  // Main loop
  // ======================================================================
  let last = performance.now(), t = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
    const { W, H } = G.dims();
    const dpr = G.dims().DPR;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (app.shake > 0) { ctx.translate((Math.random() - 0.5) * app.shake, (Math.random() - 0.5) * app.shake); app.shake = Math.max(0, app.shake - dt * 30); }
    if (app.screen === 'play' && app.level && app.cam && app.replay && TL.replay) {
      TL.replay.update(dt); TL.replay.draw(ctx, t);
    } else if (app.screen === 'play' && app.level && app.cam) {
      updateTest(dt); updateCollapse(dt);
      drawPlay(t);
    } else if (app.screen === 'calc' && app.calc) {
      drawCalc(t);
    } else {
      drawDemo(t, G.reduced() ? 0 : dt, app.screen === 'title' ? 0.12 : 0.5);
    }
    stepFx(dt); drawFx();
    requestAnimationFrame(frame);
  }

  // expose to part 1
  G.openModal = openModal; G.closeModal = closeModal; G.modalOpen = () => !$('#modal').hidden; G.modalEscape = () => onEsc;
  Object.assign(G, { closeModal2: closeModal, runTest2: runTest, stopTest2: stopTest, togglePauseTest2: togglePauseTest, openPause2: openPause, openSettings2: openSettings, showHelp2: showHelp,
    burst2: burst, puff2: puff, calcPointer2: calcPointer, renderCalcList2: renderCalcList, renderBoard2: renderBoard, renderAch2: renderAch, calcCamera2: calcCamera });
  if (/[?&]debug\b/.test(location.search)) root.TL.debug = { app, save, E, LEVELS, openCalc, G };

  // ======================================================================
  // Boot
  // ======================================================================
  G.resize();
  G.renderTitle();
  G.show('title');
  $('#p-labels').classList.toggle('on', save().settings.labels);
  requestAnimationFrame(frame);
  // background progress sync on startup
  if (api.enabled && save().player) {
    api.getProgress().then((r) => { G.mergeProgress(save(), r.data); G.persist(); G.renderTitle(); G.queueSync(); G.setOnline('on'); }).catch(() => { /* offline: keep local */ });
  }
  const splashEl = $('#splash'), t0 = performance.now();
  const hide = () => setTimeout(() => splashEl.classList.add('gone'), Math.max(0, 600 - (performance.now() - t0)));
  if (document.fonts && document.fonts.ready) Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]).then(hide); else hide();
  document.addEventListener('pointerdown', () => audio.unlock(), { once: true });
})(window);
