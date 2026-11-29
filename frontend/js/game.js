/* TrussLab game controller. */
(function (root) {
  'use strict';
  const TL = root.TL;
  const E = TL.engine, S = TL.scene, sfx = TL.sfx, audio = TL.audio, api = TL.api;
  const { WORLDS, LEVELS } = TL.levels;
  const { PROBLEMS, label: jl } = TL.calc;
  const M = E.MATERIALS;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const TAU = Math.PI * 2;
  const STORE = 'trusslab.v1';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (id) => `<svg><use href="#${id}"/></svg>`;
  const money = (v) => '$' + Math.round(v).toLocaleString('en-US');
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const PREFERS_REDUCED = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ======================================================================
  // Save data
  // ======================================================================
  const DEFAULT_SAVE = () => ({ v: 1, stars: {}, best: {}, designs: {}, ach: {}, calc: {}, skips: {}, stats: { tests: 0, collapses: 0 },
    settings: { music: 0.45, sfx: 0.8, labels: false, exaggerate: 30, reduced: PREFERS_REDUCED, voice: true }, player: null, seenHelp: false });
  function loadSave() {
    try {
      const d = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (!d || d.v !== 1) return DEFAULT_SAVE();
      const base = DEFAULT_SAVE();
      return Object.assign(base, d, { settings: Object.assign(base.settings, d.settings || {}), stats: Object.assign(base.stats, d.stats || {}) });
    } catch (e) { return DEFAULT_SAVE(); }
  }
  let save = loadSave();
  function persist() { try { localStorage.setItem(STORE, JSON.stringify(save)); } catch (e) { /* storage unavailable or full */ } }
  if (save.player && save.player.token) api.setToken(save.player.token);

  // progress merge (also mirrored on the server): max stars, cheapest bests, union of achievements/calc
  function mergeProgress(local, remote) {
    if (!remote) return local;
    Object.entries(remote.stars || {}).forEach(([k, v]) => { local.stars[k] = Math.max(local.stars[k] || 0, Math.min(3, v | 0)); });
    Object.entries(remote.best || {}).forEach(([k, v]) => { if (v && (!local.best[k] || v.cost < local.best[k].cost)) local.best[k] = v; });
    Object.keys(remote.ach || {}).forEach((k) => { local.ach[k] = local.ach[k] || remote.ach[k]; });
    Object.keys(remote.calc || {}).forEach((k) => { local.calc[k] = true; });
    return local;
  }
  function progressPayload() { return { stars: save.stars, best: save.best, ach: save.ach, calc: save.calc }; }
  let syncTimer = null;
  function queueSync() {
    if (!api.enabled || !save.player) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => { api.putProgress(progressPayload()).catch(() => { /* retried on next change */ }); }, 1200);
  }

  // ======================================================================
  // Canvas & app state
  // ======================================================================
  const cv = $('#stage');
  const ctx = cv.getContext('2d');
  let W = 0, H = 0, DPR = 1;
  function resize() {
    DPR = Math.min(root.devicePixelRatio || 1, 2);
    W = root.innerWidth; H = root.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (app.level) app.cam = playCamera();
    if (app.screen === 'calc') app.calcCam = calcCamera();
  }

  const app = {
    screen: 'title', level: null, world: null, design: null, hist: [], fut: [],
    tool: 'build', mat: 'road', sel: -1, hoverM: -1, hoverJ: -1, drag: null, cam: null,
    mode: 'build', test: null, collapse: null, fx: [], shake: 0, time: 0, mapWorld: 0, lastPeak: null,
    calc: null, calcCam: null, demo: null, briefHidden: false
  };
  const reduced = () => save.settings.reduced;

  function applyAudioSettings() { audio.setVolumes(save.settings.sfx, save.settings.music); }
  applyAudioSettings();

  // ======================================================================
  // Screens
  // ======================================================================
  const SCREENS = { title: '#scr-title', map: '#scr-map', play: '#scr-play', calclist: '#scr-calclist', calc: '#scr-calc', board: '#scr-board', ach: '#scr-ach' };
  function show(name) {
    Object.entries(SCREENS).forEach(([k, sel]) => {
      const el = $(sel), on = k === name;
      if (on && el.hidden) { el.hidden = false; el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; }
      else if (!on) el.hidden = true;
    });
    app.screen = name;
    if (root.TL.native && root.TL.native.onScreen) root.TL.native.onScreen(name);
    if (name !== 'play') { audio.stopRumble(); audio.setIntensity(0); }
  }
  function go(name) {
    sfx.click();
    if (name === 'title') renderTitle();
    if (name === 'map') renderMap(app.mapWorld);
    if (name === 'calclist') renderCalcList();
    if (name === 'board') renderBoard('global');
    if (name === 'ach') renderAch();
    show(name);
  }
  $$('[data-go]').forEach((b) => b.addEventListener('click', () => go(b.dataset.go)));

  // ======================================================================
  // Achievements
  // ======================================================================
  const ACH = [
    { id: 'first', name: 'First Crossing', desc: 'Get a vehicle safely across any gap.', icon: 'i-truck' },
    { id: 'w0', name: 'Creek Builder', desc: 'Complete every Willow Creek level.', icon: 'i-build' },
    { id: 'w1', name: 'Iron Worker', desc: 'Complete every Iron River level.', icon: 'i-build' },
    { id: 'w2', name: 'Canyon Spanner', desc: 'Complete every Red Canyon level.', icon: 'i-build' },
    { id: 'w3', name: 'Forensic Engineer', desc: 'Fix every Failure File.', icon: 'i-eye' },
    { id: 'perfect', name: 'Chief Engineer', desc: 'Earn all 45 stars.', icon: 'i-star' },
    { id: 'lean', name: 'Lean Machine', desc: 'Pass with a member working at 95%+ of capacity.', icon: 'i-bolt' },
    { id: 'buckle', name: 'Euler Was Right', desc: 'Watch a member buckle.', icon: 'i-medal' },
    { id: 'mechanism', name: 'It Folds!', desc: 'Discover a mechanism collapse.', icon: 'i-medal' },
    { id: 'cables', name: 'Cable Crafter', desc: 'Pass a level using 6 or more cables.', icon: 'i-bolt' },
    { id: 'calc5', name: 'Free-Body Pro', desc: 'Solve 5 Calc Challenges.', icon: 'i-calc' },
    { id: 'calcAll', name: 'Method of Sections', desc: 'Solve all 12 Calc Challenges.', icon: 'i-calc' }
  ];
  function unlock(id) {
    if (save.ach[id]) return;
    const a = ACH.find((x) => x.id === id); if (!a) return;
    save.ach[id] = Date.now(); persist(); queueSync();
    const u = $('#unlock');
    u.innerHTML = `<span class="badge">${icon(a.icon)}</span><div><small>Achievement unlocked</small><b>${esc(a.name)}</b></div>`;
    u.hidden = false; u.style.animation = 'none'; void u.offsetWidth; u.style.animation = '';
    clearTimeout(unlock.t); unlock.t = setTimeout(() => { u.hidden = true; }, 4100);
    setTimeout(() => sfx.unlock(), 150);
  }
  function checkProgressAch() {
    const done = (l) => (save.stars[l.id] || 0) > 0;
    if (LEVELS.some(done)) unlock('first');
    WORLDS.forEach((w, i) => { if (LEVELS.filter((l) => l.world === i).every(done)) unlock('w' + i); });
    if (LEVELS.every((l) => save.stars[l.id] === 3)) unlock('perfect');
    const solved = Object.keys(save.calc).length;
    if (solved >= 5) unlock('calc5');
    if (solved >= PROBLEMS.length) unlock('calcAll');
  }
  const totalStars = () => LEVELS.reduce((n, l) => n + (save.stars[l.id] || 0), 0);
  const skipped = (l) => !!(l && save.skips && save.skips[l.id]);
  const unlocked = (i) => i === 0 || (save.stars[LEVELS[i - 1].id] || 0) > 0 || skipped(LEVELS[i]);
  // a level the player skipped past (rewarded unlock) isn't "next" any more
  const nextLevel = () => LEVELS.find((l, i) => unlocked(i) && !save.stars[l.id] && !skipped(LEVELS[i + 1]));

  // ======================================================================
  // Title
  // ======================================================================
  function renderTitle() {
    $('#t-stars').textContent = totalStars();
    $('#t-ach-count').textContent = Object.keys(save.ach).length;
    const nx = nextLevel();
    $('#t-play-label').textContent = totalStars() ? (nx ? 'Continue' : 'Play') : 'Play';
    $('#t-play-sub').textContent = nx ? `${nx.id} · ${nx.name}` : 'All crossings complete. Chase 3 stars!';
    pingOnline();
  }
  let onlineState = 'off';
  function setOnline(state) {
    onlineState = state;
    const label = state === 'on' ? 'online' : state === 'down' ? 'server unreachable' : 'offline mode';
    ['#t-online', '#lb-status'].forEach((s) => { const el = $(s); el.textContent = label; el.classList.toggle('off', state !== 'on'); });
  }
  function pingOnline() {
    if (!api.enabled) { setOnline('off'); return; }
    api.health().then(() => setOnline('on')).catch(() => setOnline('down'));
  }
  $('#t-play').addEventListener('click', () => { audio.unlock(); const nx = nextLevel(); if (nx && totalStars() > 0) { sfx.click(); startLevel(nx); } else { app.mapWorld = nx ? nx.world : 0; go('map'); } });
  $('#t-calc').addEventListener('click', () => { audio.unlock(); go('calclist'); });
  $('#t-board').addEventListener('click', () => { audio.unlock(); go('board'); });
  $('#t-ach').addEventListener('click', () => { audio.unlock(); go('ach'); });
  $('#t-settings').addEventListener('click', () => { audio.unlock(); sfx.click(); openSettings(); });

  // ======================================================================
  // Level map
  // ======================================================================
  function renderMap(wi) {
    app.mapWorld = wi;
    $('#m-stars').textContent = totalStars();
    const tabs = $('#world-tabs');
    tabs.innerHTML = WORLDS.map((w, i) => {
      const lv = LEVELS.filter((l) => l.world === i), got = lv.reduce((n, l) => n + (save.stars[l.id] || 0), 0);
      const open = unlocked(LEVELS.indexOf(lv[0]));
      return `<button class="wtab${i === wi ? ' on' : ''}${open ? '' : ' locked'}" role="tab" aria-selected="${i === wi}" data-w="${i}" style="--wc:${w.color}"><i></i>${esc(w.name)} <small>${got}/${lv.length * 3}★</small></button>`;
    }).join('');
    tabs.querySelectorAll('.wtab').forEach((b) => b.addEventListener('click', () => { sfx.click(); renderMap(+b.dataset.w); }));
    const w = WORLDS[wi];
    const banner = $('#world-banner');
    banner.style.setProperty('--wc', w.color);
    banner.innerHTML = `<h3>${esc(w.name)}</h3><p>${esc(w.tag)}</p>`;
    banner.style.animation = 'none'; void banner.offsetWidth; banner.style.animation = '';
    const grid = $('#level-grid');
    grid.innerHTML = '';
    LEVELS.forEach((l, i) => {
      if (l.world !== wi) return;
      const open = unlocked(i), st = save.stars[l.id] || 0, best = save.best[l.id];
      // the first locked level can be unlocked by watching a rewarded ad (native app only)
      const skippable = !open && i > 0 && unlocked(i - 1) && !!(root.TL.native && root.TL.native.canSkip && root.TL.native.canSkip());
      const b = document.createElement('button');
      b.className = 'lvcard' + (skippable ? ' skippable' : ''); b.disabled = !open && !skippable; b.style.setProperty('--wc', w.color);
      b.style.animationDelay = `${(grid.children.length) * 0.05}s`;
      b.setAttribute('aria-label', open ? `Level ${l.id} ${l.name}, ${st} stars` : `Level ${l.id} locked`);
      b.innerHTML = `<canvas width="480" height="236"></canvas>${open ? '' : `<span class="lv-lock">${icon('i-lock')}</span>`}${skippable ? `<span class="lv-skip">${icon('i-play')}Watch ad to unlock</span>` : ''}${best ? `<span class="lv-best">${money(best.cost)}</span>` : ''}
        <div class="lv-info"><div class="lv-top"><span class="lv-num">${l.id}</span><span class="lv-stars">${[1, 2, 3].map((n) => `<span class="st${n <= st ? ' on' : ''}">${icon('i-star')}</span>`).join('')}</span></div>
        <span class="lv-name">${esc(l.name)}</span>
        <span class="lv-meta">${icon('i-truck')}${esc(E.VEHICLES[l.vehicle].name)} · ${l.gap[1] - l.gap[0]} m span · ${money(l.budget)}</span></div>`;
      b.addEventListener('click', () => {
        audio.unlock(); sfx.click();
        if (open) { startLevel(l); return; }
        root.TL.native.offerSkip(l, () => { save.skips = save.skips || {}; save.skips[l.id] = Date.now(); persist(); renderMap(wi); toast(`${l.id} unlocked. Good luck, engineer!`, 'good'); });
      });
      grid.appendChild(b);
      drawPreview(b.querySelector('canvas'), l, best ? best.design : (l.initial || null));
    });
  }
  function drawPreview(canvas, lv, design) {
    const c = canvas.getContext('2d');
    const cam = S.camera(lv, canvas.width, canvas.height, { top: 14, bottom: 14, left: 8, right: 8 });
    S.drawWorld(c, cam, lv, WORLDS[lv.world], 3, { blueprint: false });
    if (design) S.drawBridge(c, cam, design, { level: lv });
  }

  // ======================================================================
  // Play: setup
  // ======================================================================
  function emptyDesign(lv) { return { joints: lv.anchors.map((a) => ({ x: a.x, y: a.y })), members: [] }; }
  function ensureAnchors(d, lv) {
    lv.anchors.forEach((a) => { if (!d.joints.some((j) => Math.abs(j.x - a.x) < 1e-6 && Math.abs(j.y - a.y) < 1e-6)) d.joints.push({ x: a.x, y: a.y }); });
    return d;
  }
  function startLevel(lv) {
    app.level = lv; app.world = WORLDS[lv.world];
    const saved = save.designs[lv.id];
    app.design = ensureAnchors(clone(saved || lv.initial || emptyDesign(lv)), lv);
    app.hist = []; app.fut = []; app.sel = -1; app.hoverM = -1; app.hoverJ = -1; app.drag = null;
    app.mode = 'build'; app.test = null; app.collapse = null; app.fx = []; app.lastPeak = null;
    app.tool = 'build'; app.view = { zoom: 1, px: 0, py: 0 }; const fitB = document.getElementById('p-fit'); if (fitB) fitB.hidden = true;
    app.mat = lv.materials.includes('road') ? (app.design.members.length ? lv.materials.find((m) => m !== 'road') || 'road' : 'road') : lv.materials[0];
    $('#p-world').textContent = `${app.world.name} · ${lv.id}`;
    $('#p-name').textContent = lv.name;
    $('#p-veh-name').textContent = E.VEHICLES[lv.vehicle].name;
    $('#p-brief-text').textContent = lv.brief;
    $('#p-brief').hidden = false; app.briefHidden = false;
    const file = $('#p-file');
    if (lv.file) { file.hidden = false; file.innerHTML = `<b>Case file</b>${esc(lv.file)}`; } else file.hidden = true;
    renderMats(); renderTools();
    setMode('build');
    show('play');
    app.cam = playCamera();
    updateBudget(); updateUndo(); renderInspector();
    if (!save.seenHelp) { save.seenHelp = true; persist(); setTimeout(showHelp, 450); }
    else if (!save.seenZoomTip && root.matchMedia && root.matchMedia('(pointer: coarse)').matches) { save.seenZoomTip = true; persist(); setTimeout(() => toast('Tip: pinch to zoom, two fingers to pan. The ⤢ button fits the bridge again.'), 900); }
  }
  // Camera insets come from the real on-screen UI, so the bridge fits any screen size or orientation.
  function rectOf(id) { const el = document.getElementById(id); if (!el || el.hidden) return null; const r = el.getBoundingClientRect(); return r.width || r.height ? r : null; }
  function playCamera() {
    const hud = document.querySelector('#scr-play .hud');
    let top = hud ? hud.getBoundingClientRect().bottom + 6 : 84;
    const brief = !app.briefHidden && !app.replay ? rectOf('p-brief') : null;
    if (brief) top = Math.max(top, brief.bottom + 8);
    let bottom = 0;
    const dock = app.mode === 'build' ? rectOf('p-dock') : app.mode === 'test' ? rectOf('p-test') : null;
    if (dock) bottom = H - dock.top + 6;
    const insp = rectOf('p-insp');
    let right = 14;
    if (insp && app.sel >= 0) { if (insp.left > W * 0.5) right = W - insp.left + 10; else bottom = Math.max(bottom, H - insp.top + 8); }
    const rp = app.replay ? rectOf('rp-card') : null;
    if (rp) bottom = Math.max(bottom, H - rp.top + 10);
    return S.camera(app.level, W, H, { top, bottom: Math.max(bottom, 10), left: 14, right, focus: true }, app.view);
  }
  // ---- zoom & pan (wheel, pinch, two-finger drag) ----
  app.view = { zoom: 1, px: 0, py: 0 };
  function setView(zoom, px, py) {
    app.view.zoom = Math.max(1, Math.min(4, zoom));
    // keep the structure reachable: limit panning to the zoomed-in slack
    const lv = app.level, span = Math.max(lv.gap[1] - lv.gap[0], lv.zone.y1 - lv.zone.y0);
    const lim = span * (1 - 1 / app.view.zoom) * 0.6;
    app.view.px = Math.max(-lim, Math.min(lim, px)); app.view.py = Math.max(-lim, Math.min(lim, py));
    if (app.view.zoom === 1) { app.view.px = 0; app.view.py = 0; }
    app.cam = playCamera();
    const fit = document.getElementById('p-fit'); if (fit) fit.hidden = app.view.zoom === 1;
  }
  function zoomAt(px, py, factor) {
    const c = app.cam, wx = c.wx(px), wy = c.wy(py);
    const z = Math.max(1, Math.min(4, app.view.zoom * factor));
    app.view.zoom = z; app.cam = playCamera();
    const c2 = app.cam; // shift so the world point under the cursor stays put
    setView(z, app.view.px + (wx - c2.wx(px)), app.view.py + (wy - c2.wy(py)));
  }
  function resetView() { setView(1, 0, 0); }
  function setMode(mode) {
    app.mode = mode;
    const building = mode === 'build';
    $('#p-dock').hidden = !building;
    $('#p-test').hidden = building;
    $('#p-undo').disabled = !building || !app.hist.length;
    $('#p-redo').disabled = !building || !app.fut.length;
    if (!building) { $('#p-insp').hidden = true; }
    else renderInspector();
    if (app.level) requestAnimationFrame(() => { app.cam = playCamera(); });
  }

  function renderMats() {
    const el = $('#p-mats');
    el.innerHTML = app.level.materials.map((k, i) => {
      const m = M[k], h = Math.max(4, Math.min(16, S.memberWidth(k, 40) * 0.8));
      return `<button class="mat${k === app.mat ? ' on' : ''}" data-mat="${k}" role="option" aria-selected="${k === app.mat}" style="--mc:${m.color}" title="${esc(m.name)}: ${esc(m.desc)}">
        <span class="sw"><i style="height:${h}px"></i></span><b>${esc(m.short)}</b><small>${money(m.cost)}/m · ≤${m.maxLen} m</small><kbd>${i + 1}</kbd></button>`;
    }).join('');
    el.querySelectorAll('.mat').forEach((b) => b.addEventListener('click', () => selectMat(b.dataset.mat)));
  }
  function selectMat(k) {
    if (!app.level.materials.includes(k)) return;
    app.mat = k; sfx.select();
    $$('.mat').forEach((b) => { b.classList.toggle('on', b.dataset.mat === k); b.setAttribute('aria-selected', b.dataset.mat === k); });
    if (app.tool !== 'build') setTool('build');
  }
  function renderTools() { $$('.tool').forEach((b) => b.classList.toggle('on', b.dataset.tool === app.tool)); }
  function setTool(t) { app.tool = t; renderTools(); sfx.click(); }
  $$('.tool').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));

  function updateBudget(design) {
    const lv = app.level, c = E.designCost(design || app.design, lv).cost;
    const over = c > lv.budget;
    $('#p-cost').textContent = money(c);
    $('#p-budget-val').textContent = money(lv.budget);
    $('#p-budget').classList.toggle('over', over);
    $('#p-budget-fill').style.width = Math.min(100, (c / lv.budget) * 100) + '%';
    $('#p-t3').style.left = (lv.stars[1] / lv.budget * 100) + '%';
    $('#p-t2').style.left = (lv.stars[0] / lv.budget * 100) + '%';
    $('#p-budget').title = `3 stars ≤ ${money(lv.stars[1])} · 2 stars ≤ ${money(lv.stars[0])} · budget ${money(lv.budget)}`;
  }
  function updateUndo() { $('#p-undo').disabled = !app.hist.length || app.mode !== 'build'; $('#p-redo').disabled = !app.fut.length || app.mode !== 'build'; }

  let toastT = null;
  function toast(msg, cls) {
    const t = $('#toast');
    t.textContent = msg; t.className = 'toast show ' + (cls || '');
    clearTimeout(toastT); toastT = setTimeout(() => { t.className = 'toast'; }, 3200);
  }

  // ======================================================================
  // Editor: geometry operations
  // ======================================================================
  const isAnchorPt = (p) => app.level.anchors.some((a) => Math.abs(a.x - p.x) < 1e-6 && Math.abs(a.y - p.y) < 1e-6);
  const isAnchorJ = (j) => isAnchorPt(app.design.joints[j]);
  const inZone = (p) => { const z = app.level.zone; return p.x >= z.x0 - 1e-6 && p.x <= z.x1 + 1e-6 && p.y >= z.y0 - 1e-6 && p.y <= z.y1 + 1e-6; };
  const placeable = (p) => isAnchorPt(p) || inZone(p);
  const snap = (wx, wy) => ({ x: Math.round(wx * 2) / 2, y: Math.round(wy * 2) / 2 });
  function jointIndexAt(p) { return app.design.joints.findIndex((j) => Math.abs(j.x - p.x) < 1e-6 && Math.abs(j.y - p.y) < 1e-6); }
  function jointNear(px, py, tol) {
    let best = -1, bd = tol;
    app.design.joints.forEach((j, i) => { const d = Math.hypot(app.cam.x(j.x) - px, app.cam.y(j.y) - py); if (d < bd) { bd = d; best = i; } });
    return best;
  }
  function memberNear(px, py, tol) {
    let best = -1, bd = tol;
    app.design.members.forEach((m, i) => {
      const A = app.design.joints[m.a], B = app.design.joints[m.b];
      const ax = app.cam.x(A.x), ay = app.cam.y(A.y), bx = app.cam.x(B.x), by = app.cam.y(B.y);
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2));
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }
  function memberProblem(pa, pb, mat, ignoreMember) {
    const L = Math.hypot(pb.x - pa.x, pb.y - pa.y);
    if (L < 0.49) return 'Too short';
    if (L > M[mat].maxLen + 1e-6) return `${M[mat].short} max length is ${M[mat].maxLen} m`;
    if (mat === 'road' && (Math.abs(pa.y - app.level.deckY) > 1e-6 || Math.abs(pb.y - app.level.deckY) > 1e-6)) return 'Road must run along the deck line';
    if (!placeable(pa) || !placeable(pb)) return 'Outside the build zone';
    // can't pass straight through another joint
    for (const j of app.design.joints) {
      if ((Math.abs(j.x - pa.x) < 1e-6 && Math.abs(j.y - pa.y) < 1e-6) || (Math.abs(j.x - pb.x) < 1e-6 && Math.abs(j.y - pb.y) < 1e-6)) continue;
      const cross = (pb.x - pa.x) * (j.y - pa.y) - (pb.y - pa.y) * (j.x - pa.x);
      const dot = (j.x - pa.x) * (pb.x - pa.x) + (j.y - pa.y) * (pb.y - pa.y);
      if (Math.abs(cross) < 1e-6 && dot > 1e-6 && dot < L * L - 1e-6) return 'Connect to the joint in between instead';
    }
    return null;
  }
  function snapshotDesign() { return clone(app.design); }
  function commit(before) {
    app.hist.push(before); if (app.hist.length > 120) app.hist.shift();
    app.fut = [];
    save.designs[app.level.id] = app.design; persist();
    app.lastPeak = null;
    updateBudget(); updateUndo();
  }
  function addJoint(p) { let i = jointIndexAt(p); if (i < 0) { app.design.joints.push({ x: p.x, y: p.y }); i = app.design.joints.length - 1; } return i; }
  function addMember(pa, pb) {
    const prob = memberProblem(pa, pb, app.mat);
    if (prob) { sfx.error(); toast(prob, 'bad'); return false; }
    const before = snapshotDesign();
    const a = addJoint(pa), b = addJoint(pb);
    const dup = app.design.members.findIndex((m) => (m.a === a && m.b === b) || (m.a === b && m.b === a));
    if (dup >= 0) {
      if (app.design.members[dup].mat === app.mat) { app.design = before; return false; }
      app.design.members[dup].mat = app.mat; app.sel = dup;
    } else { app.design.members.push({ a, b, mat: app.mat }); app.sel = -1; }
    commit(before);
    sfx.place(M[app.mat].kind === 'cable' ? 'cable' : app.mat === 'timber' ? 'timber' : 'steel');
    burst(app.cam.x((pa.x + pb.x) / 2), app.cam.y((pa.y + pb.y) / 2), M[app.mat].color, 8);
    hideBrief();
    renderInspector();
    return true;
  }
  function removeOrphans(d) {
    const used = new Set(); d.members.forEach((m) => { used.add(m.a); used.add(m.b); });
    const keep = d.joints.map((j, i) => used.has(i) || isAnchorPt(j));
    const map = []; let n = 0;
    d.joints.forEach((_, i) => { map[i] = keep[i] ? n++ : -1; });
    d.joints = d.joints.filter((_, i) => keep[i]);
    d.members.forEach((m) => { m.a = map[m.a]; m.b = map[m.b]; });
  }
  function eraseMember(i) {
    const before = snapshotDesign();
    const m = app.design.members[i], A = app.design.joints[m.a], B = app.design.joints[m.b];
    puff(app.cam.x((A.x + B.x) / 2), app.cam.y((A.y + B.y) / 2));
    app.design.members.splice(i, 1);
    removeOrphans(app.design);
    app.sel = -1; commit(before); sfx.erase(); renderInspector();
  }
  function eraseJoint(j) {
    if (isAnchorJ(j)) { sfx.error(); toast('Anchors are part of the site', 'bad'); return; }
    const before = snapshotDesign();
    const p = app.design.joints[j];
    puff(app.cam.x(p.x), app.cam.y(p.y));
    app.design.members = app.design.members.filter((m) => m.a !== j && m.b !== j);
    app.design.members.forEach((m) => { if (m.a > j) m.a--; if (m.b > j) m.b--; });
    app.design.joints.splice(j, 1);
    removeOrphans(app.design);
    app.sel = -1; commit(before); sfx.erase(); renderInspector();
  }
  function tryMoveJoint(j, p, before) {
    const old = app.design.joints[j];
    if (old.x === p.x && old.y === p.y) return;
    if (!inZone(p) || isAnchorPt(p) || jointIndexAt(p) >= 0) return;
    app.design.joints[j] = { x: p.x, y: p.y };
    const bad = app.design.members.some((m) => (m.a === j || m.b === j) && memberProblem(app.design.joints[m.a], app.design.joints[m.b], m.mat));
    if (bad) app.design.joints[j] = old;
  }
  function undo() { if (!app.hist.length || app.mode !== 'build') return; app.fut.push(snapshotDesign()); app.design = app.hist.pop(); afterHistory(); }
  function redo() { if (!app.fut.length || app.mode !== 'build') return; app.hist.push(snapshotDesign()); app.design = app.fut.pop(); afterHistory(); }
  function afterHistory() { app.sel = -1; save.designs[app.level.id] = app.design; persist(); app.lastPeak = null; updateBudget(); updateUndo(); renderInspector(); sfx.click(); }
  $('#p-undo').addEventListener('click', undo);
  $('#p-redo').addEventListener('click', redo);
  function hideBrief() { if (!app.briefHidden) { app.briefHidden = true; $('#p-brief').hidden = true; app.cam = playCamera(); } }
  $('#p-brief-x').addEventListener('click', hideBrief);

  // ======================================================================
  // Inspector
  // ======================================================================
  function renderInspector() {
    const el = $('#p-insp');
    const i = app.sel;
    if (app.mode !== 'build' || i < 0 || !app.design.members[i]) { el.hidden = true; if (app.level) { const c = playCamera(); app.cam = c; } return; }
    const m = app.design.members[i], mat = M[m.mat];
    const L = E.len(app.design.joints[m.a], app.design.joints[m.b]);
    const cap = E.memberCapacity(m, L);
    const peak = app.lastPeak && app.lastPeak[i];
    let utilHtml = '';
    if (peak) {
      const u = peak.util, pct = Math.min(100, u * 100);
      const col = u > 1 ? 'var(--bad)' : u > 0.85 ? 'var(--orange)' : 'var(--good)';
      utilHtml = `<div class="stat wide"><span>Last test · peak ${peak.N >= 0 ? 'tension' : 'compression'}</span><b class="${peak.N >= 0 ? 't' : 'c'}">${peak.N >= 0 ? '+' : '−'}${Math.abs(peak.N).toFixed(1)} kN · ${(u * 100).toFixed(0)}%</b><div class="util"><i style="width:${pct}%;background:${col}"></i></div></div>`;
    }
    const chips = app.level.materials.map((k) => {
      const ok = L <= M[k].maxLen + 1e-6 && (k !== 'road' || (Math.abs(app.design.joints[m.a].y - app.level.deckY) < 1e-6 && Math.abs(app.design.joints[m.b].y - app.level.deckY) < 1e-6));
      return `<button class="chip${k === m.mat ? ' on' : ''}" data-k="${k}" ${ok ? '' : 'disabled title="Too long or not on the deck line"'} style="--mc:${M[k].color};${ok ? '' : 'opacity:.35'}"><i></i>${esc(M[k].short)}</button>`;
    }).join('');
    el.innerHTML = `<div class="insp-head"><span class="sw" style="--mc:${mat.color}"><i style="height:${Math.max(4, Math.min(14, S.memberWidth(m.mat, 40) * 0.7))}px"></i></span>
      <div><b>${esc(mat.name)}</b><small>${L.toFixed(2)} m · ${money(mat.cost * L)}</small></div><button class="x" id="insp-x" aria-label="Close">${icon('i-close')}</button></div>
      <div class="stat-grid">
        <div class="stat"><span>Tension cap.</span><b class="t">${cap.tension.toFixed(0)} kN</b></div>
        <div class="stat"><span>Compr. cap.</span><b class="c">${mat.kind === 'cable' ? 'slack' : cap.compression.toFixed(0) + ' kN'}</b></div>
        ${mat.kind !== 'cable' ? `<div class="stat"><span>Euler load</span><b>${cap.euler.toFixed(0)} kN</b></div><div class="stat"><span>Governs</span><b>${cap.euler < cap.squash ? 'Buckling' : 'Yield'}</b></div>` : ''}
        ${utilHtml}
      </div>
      <p class="insp-desc">${esc(mat.desc)}</p>
      <div class="chips">${chips}</div>
      <button class="btn btn-ghost danger" id="insp-del" style="width:100%">${icon('i-erase')}Remove member</button>`;
    el.hidden = false;
    el.querySelector('#insp-x').addEventListener('click', () => { app.sel = -1; renderInspector(); sfx.click(); });
    el.querySelector('#insp-del').addEventListener('click', () => eraseMember(i));
    el.querySelectorAll('.chip:not([disabled])').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.k === m.mat) return;
      const before = snapshotDesign();
      app.design.members[i].mat = b.dataset.k;
      commit(before); sfx.place(M[b.dataset.k].kind === 'cable' ? 'cable' : 'steel'); renderInspector();
    }));
    app.cam = playCamera();
  }

  // ======================================================================
  // Pointer input (play / build)
  // ======================================================================
  function stagePoint(e) { return { px: e.clientX, py: e.clientY, w: snap(app.cam.wx(e.clientX), app.cam.wy(e.clientY)) }; }
  const touches = new Map();
  let pinch = null, panDrag = null;
  function pinchState() { const p = [...touches.values()]; return { d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 }; }
  cv.addEventListener('pointerdown', (e) => {
    if (app.screen === 'play' && app.cam && (e.pointerType === 'touch')) {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) { app.drag = null; pinch = Object.assign(pinchState(), { zoom: app.view.zoom }); return; }
    }
    if (app.screen === 'play' && app.cam && (e.button === 1 || e.button === 2)) { e.preventDefault(); panDrag = { x: e.clientX, y: e.clientY }; return; }
  }, true);
  cv.addEventListener('pointermove', (e) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && touches.size === 2) {
      e.stopImmediatePropagation();
      const n = pinchState(), c = app.cam;
      const wx = c.wx(pinch.x), wy = c.wy(pinch.y);
      app.view.zoom = Math.max(1, Math.min(4, pinch.zoom * n.d / Math.max(20, pinch.d))); app.cam = playCamera();
      const c2 = app.cam;
      setView(app.view.zoom, app.view.px + (wx - c2.wx(n.x)), app.view.py + (wy - c2.wy(n.y)));
      pinch.x = n.x; pinch.y = n.y; pinch.zoom = app.view.zoom; pinch.d = n.d;
      return;
    }
    if (panDrag) {
      e.stopImmediatePropagation();
      const c = app.cam;
      setView(app.view.zoom, app.view.px - (e.clientX - panDrag.x) / c.s, app.view.py + (e.clientY - panDrag.y) / c.s);
      panDrag = { x: e.clientX, y: e.clientY };
    }
  }, true);
  const endTouch = (e) => { touches.delete(e.pointerId); if (touches.size < 2) pinch = null; if (panDrag && e.type !== 'pointermove') panDrag = null; };
  cv.addEventListener('pointerup', endTouch, true);
  cv.addEventListener('pointercancel', endTouch, true);
  cv.addEventListener('contextmenu', (e) => { if (app.screen === 'play') e.preventDefault(); });
  cv.addEventListener('wheel', (e) => {
    if (app.screen !== 'play' || !app.cam) return;
    e.preventDefault();
    zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015));
  }, { passive: false });

  cv.addEventListener('pointerdown', (e) => {
    audio.unlock();
    if (app.screen === 'calc') { calcPointer(e); return; }
    if (app.screen !== 'play' || app.mode !== 'build' || pinch || panDrag) return;
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* pointer already released */ }
    const p = stagePoint(e);
    const tol = e.pointerType === 'touch' ? 26 : 14;
    const j = jointNear(p.px, p.py, tol);
    app.drag = { x0: p.px, y0: p.py, moved: false, j, start: j >= 0 ? clone(app.design.joints[j]) : p.w, cur: p.w, before: null };
    if (app.tool === 'move' && j >= 0 && !isAnchorJ(j)) app.drag.before = snapshotDesign();
  });
  cv.addEventListener('pointermove', (e) => {
    if (app.screen !== 'play' || app.mode !== 'build' || !app.cam) return;
    const p = stagePoint(e);
    const tol = e.pointerType === 'touch' ? 26 : 14;
    app.hoverJ = jointNear(p.px, p.py, tol);
    app.hoverM = app.hoverJ >= 0 ? -1 : memberNear(p.px, p.py, 10);
    const d = app.drag;
    if (!d) return;
    if (Math.hypot(p.px - d.x0, p.py - d.y0) > 6) d.moved = true;
    const jn = jointNear(p.px, p.py, tol);
    d.cur = jn >= 0 ? clone(app.design.joints[jn]) : p.w;
    if (app.tool === 'move' && d.before && d.moved) tryMoveJoint(d.j, d.cur);
  });
  cv.addEventListener('pointerup', (e) => {
    if (app.screen !== 'play' || app.mode !== 'build') return;
    if (pinch) return;
    const d = app.drag; app.drag = null;
    if (!d) return;
    const p = stagePoint(e);
    if (!d.moved) { tapAt(p, e.pointerType === 'touch' ? 26 : 14); return; }
    if (app.tool === 'build') {
      if (d.start.x === d.cur.x && d.start.y === d.cur.y) return;
      if (!placeable(d.start)) { sfx.error(); toast('Start inside the blueprint zone or on an anchor', 'bad'); return; }
      addMember(d.start, d.cur);
    } else if (app.tool === 'move' && d.before) {
      if (JSON.stringify(d.before) !== JSON.stringify(app.design)) { commit(d.before); sfx.joint(); renderInspector(); }
    }
  });
  cv.addEventListener('pointercancel', () => { app.drag = null; });
  cv.addEventListener('pointerleave', () => { app.hoverJ = -1; app.hoverM = -1; });

  function tapAt(p, tol) {
    const j = jointNear(p.px, p.py, tol), m = j >= 0 ? -1 : memberNear(p.px, p.py, tol * 0.8);
    if (app.tool === 'erase') {
      if (j >= 0) eraseJoint(j); else if (m >= 0) eraseMember(m);
      return;
    }
    if (m >= 0) { app.sel = app.sel === m ? -1 : m; sfx.select(); renderInspector(); return; }
    if (app.sel >= 0) { app.sel = -1; renderInspector(); }
  }

  // keyboard
  root.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT')) return;
    if (!$('#modal').hidden) { if (e.key === 'Escape' && modalEscape) { e.preventDefault(); modalEscape(); } return; }
    if (app.screen === 'play' && !app.replay) {
      if (e.key === 'Escape') { e.preventDefault(); if (app.mode === 'test') stopTest(); else openPause(); return; }
      if (app.mode === 'build') {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
        const n = parseInt(e.key, 10);
        if (n >= 1 && n <= app.level.materials.length) { selectMat(app.level.materials[n - 1]); return; }
        if (e.key === '0') resetView();
        if (e.key === '=' || e.key === '+') zoomAt(W / 2, H / 2, 1.25);
        if (e.key === '-') zoomAt(W / 2, H / 2, 0.8);
        if (e.key === 'b' || e.key === 'B') setTool('build');
        if (e.key === 'm' || e.key === 'M') setTool('move');
        if (e.key === 'e' || e.key === 'E') setTool('erase');
        if ((e.key === 'Delete' || e.key === 'Backspace') && app.sel >= 0) { e.preventDefault(); eraseMember(app.sel); }
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); runTest(); }
      } else if (e.key === ' ') { e.preventDefault(); if (app.test) togglePauseTest(); }
    }
  });

  // export internals for part 2
  TL._g = { resetView: () => resetView(), app, save: () => save, setSave: (s) => { save = s; }, persist, queueSync, mergeProgress, progressPayload, show, go, unlock, checkProgressAch, totalStars, unlocked, nextLevel,
    renderTitle, renderMap, startLevel, setMode, updateBudget, updateUndo, renderInspector, toast, playCamera, resize, ACH, esc, icon, money, clone, $, $$, cv, ctx,
    dims: () => ({ W, H, DPR }), reduced, applyAudioSettings, setOnline, pingOnline, onlineState: () => onlineState, isAnchorPt, inZone, placeable, memberProblem, stopTest: () => stopTest(), runTest: () => runTest(), openPause: () => openPause() };
  // forward declarations resolved in game2.js
  function runTest() { TL._g.runTest2(); }
  function stopTest() { TL._g.stopTest2(); }
  function togglePauseTest() { TL._g.togglePauseTest2(); }
  function openPause() { TL._g.openPause2(); }
  function openSettings() { TL._g.openSettings2(); }
  function showHelp() { TL._g.showHelp2(); }
  function burst(x, y, col, n) { TL._g.burst2(x, y, col, n); }
  function puff(x, y) { TL._g.puff2(x, y); }
  function calcPointer(e) { TL._g.calcPointer2(e); }
  function renderCalcList() { TL._g.renderCalcList2(); }
  function renderBoard(id) { TL._g.renderBoard2(id); }
  function renderAch() { TL._g.renderAch2(); }
  function calcCamera() { return TL._g.calcCamera2(); }
  let modalEscape = null;
  TL._g.setModalEscape = (f) => { modalEscape = f; };
  root.addEventListener('resize', resize);
})(window);
