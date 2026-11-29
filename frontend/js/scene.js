/* TrussLab renderer: world scenery, bridge, vehicles, overlays (Canvas 2D, all procedural). */
(function (root) {
  'use strict';
  const TL = root.TL;
  const M = TL.engine.MATERIALS;
  const TAU = Math.PI * 2;

  // deterministic pseudo-random for scenery
  function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

  // insets: screen space reserved by UI. insets.focus = frame the structure tightly (gameplay);
  // otherwise frame the whole valley (title/menu scenery). view = { zoom, px, py } user zoom & pan (world units).
  function camera(level, W, H, insets, view) {
    const ins = Object.assign({ top: 70, bottom: 120, left: 16, right: 16 }, insets || {});
    let xmin, xmax, ymin, ymax;
    if (ins.focus) {
      const ys = [level.zone.y0, level.zone.y1, level.deckY].concat(level.anchors.map((a) => a.y));
      const span = level.gap[1] - level.gap[0];
      const portrait = H > W * 1.1;
      const padX = portrait ? Math.max(0.5, span * 0.02) : Math.max(1.2, span * 0.06);
      xmin = level.gap[0] - padX; xmax = level.gap[1] + padX;
      ymin = Math.min(...ys) - 0.9; ymax = Math.max(...ys) + 0.9;
      // show the water line too when it is close below the structure (it's where collapses end up)
      if (level.water > ymin - 2.2) ymin = Math.min(ymin, level.water - 0.6);
    } else {
      const ys = [level.zone.y0, level.zone.y1, level.water - 1.5, level.deckY].concat(level.anchors.map((a) => a.y));
      xmin = level.gap[0] - 5; xmax = level.gap[1] + 5;
      ymin = Math.min(...ys) - 1.2; ymax = Math.max(...ys) + 2.2;
    }
    const aw = Math.max(100, W - ins.left - ins.right), ah = Math.max(80, H - ins.top - ins.bottom);
    const v = view || { zoom: 1, px: 0, py: 0 };
    const s = Math.min(aw / (xmax - xmin), ah / (ymax - ymin)) * (v.zoom || 1);
    const cx = ins.left + aw / 2, cy = ins.top + ah / 2;
    const mx = (xmin + xmax) / 2 + (v.px || 0), my = (ymin + ymax) / 2 + (v.py || 0);
    return {
      s, W, H, cx, cy, mx, my,
      x: (x) => cx + (x - mx) * s,
      y: (y) => cy - (y - my) * s,
      wx: (px) => mx + (px - cx) / s,
      wy: (py) => my - (py - cy) / s
    };
  }

  // ---------- scenery ----------
  function mountains(ctx, W, H, baseY, amp, color, seed, offset) {
    const r = rng(seed);
    const pts = [];
    let x = -40 + (offset % 200) - 200;
    while (x < W + 240) { pts.push([x, baseY - amp * (0.35 + r() * 0.65)]); x += 60 + r() * 90; }
    ctx.beginPath(); ctx.moveTo(-50, H);
    pts.forEach(([px, py], i) => {
      if (i === 0) ctx.lineTo(px, py);
      else { const [qx, qy] = pts[i - 1]; ctx.quadraticCurveTo(qx + (px - qx) * 0.5, Math.min(qy, py) - amp * 0.12, px, py); }
    });
    ctx.lineTo(W + 50, H); ctx.closePath();
    ctx.fillStyle = color; ctx.fill();
  }
  function pine(ctx, x, y, h, col) {
    ctx.fillStyle = '#4a3322'; ctx.fillRect(x - h * 0.04, y - h * 0.18, h * 0.08, h * 0.2);
    ctx.fillStyle = col;
    for (let k = 0; k < 3; k++) {
      const yy = y - h * 0.15 - k * h * 0.27, w = h * (0.42 - k * 0.1);
      ctx.beginPath(); ctx.moveTo(x - w, yy); ctx.lineTo(x, yy - h * 0.42); ctx.lineTo(x + w, yy); ctx.closePath(); ctx.fill();
    }
  }

  function drawSky(ctx, W, H, world, t, subtle) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, world.sky[0]); g.addColorStop(0.75, world.sky[1]); g.addColorStop(1, world.sky[1]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const night = world.id === 'files';
    // sun / moon
    const sx = W * 0.78, sy = H * 0.2, sr = Math.min(W, H) * 0.06;
    const glow = ctx.createRadialGradient(sx, sy, sr * 0.3, sx, sy, sr * 5);
    glow.addColorStop(0, night ? 'rgba(220,225,255,0.45)' : 'rgba(255,240,200,0.75)'); glow.addColorStop(1, 'rgba(255,240,200,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
    ctx.beginPath(); ctx.arc(sx, sy, sr, 0, TAU); ctx.fillStyle = night ? '#e9ecff' : '#fff6dc'; ctx.fill();
    if (night) {
      const r = rng(7);
      ctx.fillStyle = '#fff';
      for (let i = 0; i < 90; i++) { ctx.globalAlpha = 0.3 + 0.5 * Math.abs(Math.sin(t * 0.8 + i)); ctx.fillRect(r() * W, r() * H * 0.55, 1.6, 1.6); }
      ctx.globalAlpha = 1;
    }
    // clouds
    const r = rng(11);
    for (let i = 0; i < (subtle ? 3 : 6); i++) {
      const cw = (subtle ? 0.7 : 1) * (90 + r() * 140), cy = H * (0.08 + r() * 0.28), speed = 6 + r() * 10;
      const cx = ((r() * W + t * speed) % (W + cw * 2)) - cw;
      ctx.fillStyle = night ? 'rgba(160,170,220,0.12)' : 'rgba(255,255,255,0.55)';
      for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.ellipse(cx + k * cw * 0.22, cy - (k % 2) * cw * 0.08, cw * 0.28, cw * 0.14, 0, 0, TAU); ctx.fill(); }
    }
  }

  const WORLD_LAND = {
    creek: { far: '#8fb7c9', mid: '#6f9a7a', ground: '#5d8a46', grass: '#86c25b', rock: '#7a6650', rock2: '#5f4d3b', tree: '#2f6b3a', water: ['#4fb3d9', '#1f6f9a'] },
    river: { far: '#c99a83', mid: '#9a7466', ground: '#7a6a45', grass: '#a6b55a', rock: '#8a7258', rock2: '#6a5642', tree: '#476b3a', water: ['#5aa7c9', '#1d5878'] },
    canyon: { far: '#d9967a', mid: '#b5654a', ground: '#a4553a', grass: '#c9894f', rock: '#b4603f', rock2: '#8a4630', tree: '#6b5a2e', water: ['#4c9bb5', '#1a4b63'] },
    files: { far: '#40476f', mid: '#2f3555', ground: '#2c3349', grass: '#4d5a6a', rock: '#3f465c', rock2: '#2d3346', tree: '#1f2a33', water: ['#2d4f7a', '#101f36'] }
  };

  function drawWorld(ctx, cam, level, world, t, opts) {
    const o = opts || {};
    const W = cam.W, H = cam.H, land = WORLD_LAND[world.id] || WORLD_LAND.creek;
    const subtle = !!o.subtle;
    drawSky(ctx, W, H, world, t, subtle);
    const deckPx = cam.y(level.deckY);
    // scenery heights in screen units so mountains stay a backdrop however far the camera zooms in
    const unit = subtle ? Math.min(cam.s, H / 22) : cam.s;
    if (subtle) ctx.globalAlpha = 0.55;
    mountains(ctx, W, H, deckPx - unit * 5, unit * (subtle ? 4 : 7), land.far, 3 + world.id.length, 0);
    mountains(ctx, W, H, deckPx - unit * 1.5, unit * (subtle ? 2.2 : 4), land.mid, 9 + world.id.length, 40);
    ctx.globalAlpha = 1;
    // water
    const wy = cam.y(level.water), bed = cam.y(level.water - 3.5);
    const xL = cam.x(level.gap[0]), xR = cam.x(level.gap[1]);
    // shaded gorge between the banks gives depth below the deck
    const gTop = Math.max(0, deckPx), gBot = Math.min(H, wy);
    if (gBot > gTop) {
      const gg = ctx.createLinearGradient(0, gTop, 0, gBot);
      gg.addColorStop(0, 'rgba(10,20,30,0.0)'); gg.addColorStop(1, 'rgba(10,20,30,0.35)');
      ctx.fillStyle = gg; ctx.fillRect(xL, gTop, xR - xL, gBot - gTop);
    }
    const wg = ctx.createLinearGradient(0, wy, 0, H);
    wg.addColorStop(0, land.water[0]); wg.addColorStop(1, land.water[1]);
    ctx.fillStyle = wg; ctx.fillRect(xL - 4, wy, xR - xL + 8, H - wy);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5;
    for (let k = 0; k < 5; k++) {
      const yy = wy + 6 + k * (cam.s * 0.5);
      ctx.beginPath();
      for (let x = xL; x <= xR; x += 6) { const yv = yy + Math.sin(x * 0.04 + t * 1.6 + k) * 1.6; if (x === xL) ctx.moveTo(x, yv); else ctx.lineTo(x, yv); }
      ctx.globalAlpha = 0.5 - k * 0.08; ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // banks
    const bank = (side) => {
      const edge = side < 0 ? level.gap[0] : level.gap[1];
      const ex = cam.x(edge), far = side < 0 ? -20 : W + 20;
      const lowAnchors = level.anchors.filter((a) => Math.abs(a.x - edge) < 1e-6 && a.y < level.deckY);
      const highAnchors = level.anchors.filter((a) => Math.abs(a.x - edge) < 1e-6 && a.y > level.deckY);
      // rock body
      ctx.beginPath(); ctx.moveTo(far, deckPx); ctx.lineTo(ex, deckPx);
      ctx.lineTo(ex, cam.y(level.water - 4)); ctx.lineTo(far, cam.y(level.water - 4)); ctx.closePath();
      const rg = ctx.createLinearGradient(0, deckPx, 0, H);
      rg.addColorStop(0, land.rock); rg.addColorStop(1, land.rock2);
      ctx.fillStyle = rg; ctx.fill();
      ctx.fillRect(Math.min(far, ex), cam.y(level.water - 4), Math.abs(far - ex), H);
      // strata
      ctx.strokeStyle = 'rgba(0,0,0,0.13)'; ctx.lineWidth = 2;
      for (let k = 1; k < 9; k++) { const yy = deckPx + k * cam.s * 0.9; ctx.beginPath(); ctx.moveTo(far, yy); ctx.lineTo(ex, yy + side * 3); ctx.stroke(); }
      // grass lip
      ctx.fillStyle = land.grass; ctx.fillRect(Math.min(far, ex), deckPx - 3, Math.abs(far - ex), 6);
      // high rock tower
      highAnchors.forEach((a) => {
        const top = cam.y(a.y + 0.8), w = cam.s * 2.6;
        ctx.beginPath(); ctx.moveTo(ex, deckPx); ctx.lineTo(ex, top + cam.s * 0.4); ctx.lineTo(ex - side * cam.s * 0.4, top);
        ctx.lineTo(ex - side * w, top + cam.s * 0.6); ctx.lineTo(ex - side * w * 1.4, deckPx); ctx.closePath();
        ctx.fillStyle = land.rock; ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,0.15)'; ctx.stroke();
      });
      // ledges for low anchors
      lowAnchors.forEach((a) => {
        const ly = cam.y(a.y);
        ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(ex - side * cam.s * 0.9, ly - 2, side * cam.s * 0.9, cam.s * 0.5);
      });
      // trees: a few small ones set back from the abutment, so they never compete with the bridge
      const r = rng(side < 0 ? 21 : 37);
      const nTrees = subtle ? 4 : 7;
      if (subtle) ctx.globalAlpha = 0.6;
      for (let k = 0; k < nTrees; k++) {
        const d = (subtle ? 4.5 : 3.2) + k * (subtle ? 2.4 : 1.6) + r() * 1.2;
        const tx = subtle ? ex + side * (unit * 2.2 + k * unit * 2.6) : cam.x(edge + (side < 0 ? -d : d));
        if (tx < -30 || tx > W + 30) continue;
        pine(ctx, tx, deckPx + 1, unit * (subtle ? 0.9 + r() * 0.6 : 1.3 + r() * 1.2), land.tree);
      }
      ctx.globalAlpha = 1;
    };
    bank(-1); bank(1);
    // mid-river piers for pier anchors
    level.anchors.filter((a) => a.x > level.gap[0] + 1e-6 && a.x < level.gap[1] - 1e-6).forEach((a) => {
      const px = cam.x(a.x), w = cam.s * 1.2;
      const g = ctx.createLinearGradient(px - w / 2, 0, px + w / 2, 0);
      g.addColorStop(0, '#9aa3ad'); g.addColorStop(0.5, '#c7ced6'); g.addColorStop(1, '#808a95');
      ctx.fillStyle = g; ctx.fillRect(px - w / 2, cam.y(a.y) + 4, w, H - cam.y(a.y));
      ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(px - w / 2, wy, w, 4);
    });
    if (subtle) { ctx.fillStyle = 'rgba(8,14,22,0.22)'; ctx.fillRect(0, 0, W, H); }
    if (o.blueprint) drawBlueprint(ctx, cam, level, t);
    // abutments
    level.anchors.forEach((a) => drawAnchor(ctx, cam, a, level));
  }

  function drawBlueprint(ctx, cam, level, t) {
    const z = level.zone;
    const x0 = cam.x(z.x0), x1 = cam.x(z.x1), y0 = cam.y(z.y1), y1 = cam.y(z.y0);
    ctx.save();
    ctx.fillStyle = 'rgba(20, 60, 110, 0.18)'; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.lineWidth = 1;
    for (let x = Math.ceil(z.x0 * 2) / 2; x <= z.x1 + 1e-6; x += 0.5) {
      const major = Math.abs(x - Math.round(x)) < 1e-6;
      ctx.strokeStyle = major ? 'rgba(220,240,255,0.30)' : 'rgba(220,240,255,0.12)';
      ctx.beginPath(); ctx.moveTo(cam.x(x), y0); ctx.lineTo(cam.x(x), y1); ctx.stroke();
    }
    for (let y = Math.ceil(z.y0 * 2) / 2; y <= z.y1 + 1e-6; y += 0.5) {
      const major = Math.abs(y - Math.round(y)) < 1e-6;
      ctx.strokeStyle = major ? 'rgba(220,240,255,0.30)' : 'rgba(220,240,255,0.12)';
      ctx.beginPath(); ctx.moveTo(x0, cam.y(y)); ctx.lineTo(x1, cam.y(y)); ctx.stroke();
    }
    ctx.setLineDash([8, 6]); ctx.lineDashOffset = -t * 12;
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.5;
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    ctx.setLineDash([]);
    // deck level marker
    ctx.strokeStyle = 'rgba(255,201,60,0.55)'; ctx.setLineDash([3, 5]);
    ctx.beginPath(); ctx.moveTo(cam.x(level.gap[0]), cam.y(level.deckY)); ctx.lineTo(cam.x(level.gap[1]), cam.y(level.deckY)); ctx.stroke();
    ctx.restore();
  }

  function drawAnchor(ctx, cam, a, level) {
    const x = cam.x(a.x), y = cam.y(a.y), s = cam.s;
    const onLeft = a.x <= level.gap[0] + 1e-6, onRight = a.x >= level.gap[1] - 1e-6;
    const side = onLeft ? -1 : onRight ? 1 : 0;
    ctx.save();
    // concrete block
    const bw = s * 1.1, bh = s * 0.8;
    const bx = side === 0 ? x - bw / 2 : side < 0 ? x - bw : x;
    const g = ctx.createLinearGradient(0, y, 0, y + bh);
    g.addColorStop(0, '#d5dae0'); g.addColorStop(1, '#9aa3ad');
    ctx.fillStyle = g; ctx.fillRect(bx, y + 2, bw, bh);
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1; ctx.strokeRect(bx, y + 2, bw, bh);
    // pin / roller symbol
    ctx.fillStyle = '#ffb02e'; ctx.strokeStyle = '#2b1b05'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - s * 0.28, y + s * 0.38); ctx.lineTo(x + s * 0.28, y + s * 0.38); ctx.closePath(); ctx.fill(); ctx.stroke();
    if (a.type === 'roller') { for (const dx of [-0.16, 0.16]) { ctx.beginPath(); ctx.arc(x + dx * s, y + s * 0.47, s * 0.08, 0, TAU); ctx.fill(); ctx.stroke(); } }
    ctx.beginPath(); ctx.arc(x, y, Math.max(4, s * 0.13), 0, TAU); ctx.fillStyle = '#ffd56a'; ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  // ---------- bridge ----------
  const lerp = (a, b, t) => a + (b - a) * t;
  function forceColor(N, util) {
    const u = Math.min(1.2, util || 0);
    if (N >= 0) return `rgb(${Math.round(lerp(150, 40, u))},${Math.round(lerp(170, 120, u))},${Math.round(lerp(190, 255, u))})`;
    return `rgb(${Math.round(lerp(170, 255, u))},${Math.round(lerp(170, 60, u))},${Math.round(lerp(175, 60, u))})`;
  }
  function memberWidth(mat, s) {
    const k = { road: 0.34, timber: 0.2, s50: 0.1, s80: 0.14, s100: 0.17, s150: 0.23, cable: 0.05 }[mat] || 0.12;
    return Math.max(mat === 'cable' ? 1.8 : 3, k * s);
  }
  function jointPos(design, i, disp, ex) {
    const j = design.joints[i];
    if (!disp) return j;
    return { x: j.x + disp[i * 2] * ex, y: j.y + disp[i * 2 + 1] * ex };
  }

  function drawMember(ctx, cam, m, A, B, o) {
    const mat = M[m.mat], x1 = cam.x(A.x), y1 = cam.y(A.y), x2 = cam.x(B.x), y2 = cam.y(B.y);
    const w = memberWidth(m.mat, cam.s);
    ctx.lineCap = 'round';
    let col = mat.color;
    if (o.force !== undefined) col = o.slack ? 'rgba(200,200,200,0.5)' : forceColor(o.force, o.util);
    if (o.ghost) ctx.globalAlpha = 0.6;
    if (m.mat === 'road') {
      ctx.strokeStyle = '#1f2328'; ctx.lineWidth = w + 3; ctx.lineCap = 'butt';
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.strokeStyle = o.force !== undefined ? col : '#3b4148'; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.strokeStyle = o.force !== undefined ? 'rgba(255,255,255,0.35)' : '#ffd14a'; ctx.lineWidth = Math.max(1.5, w * 0.1);
      ctx.setLineDash([w * 0.9, w * 0.9]);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.setLineDash([]);
      ctx.lineCap = 'round';
    } else if (m.mat === 'cable') {
      if (o.slack) ctx.setLineDash([5, 5]);
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = w + 1.5;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.setLineDash([]);
    } else {
      ctx.strokeStyle = 'rgba(10,15,25,0.65)'; ctx.lineWidth = w + 3;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      // highlight / timber grain
      const nx = -(y2 - y1), ny = x2 - x1, nl = Math.hypot(nx, ny) || 1;
      ctx.strokeStyle = m.mat === 'timber' ? 'rgba(80,45,15,0.35)' : 'rgba(255,255,255,0.35)'; ctx.lineWidth = Math.max(1, w * 0.18);
      const off = w * 0.22;
      ctx.beginPath(); ctx.moveTo(x1 + nx / nl * off, y1 + ny / nl * off); ctx.lineTo(x2 + nx / nl * off, y2 + ny / nl * off); ctx.stroke();
    }
    if (o.util > 0.85 && !o.slack) {
      ctx.save(); ctx.globalAlpha = 0.25 + 0.35 * Math.abs(Math.sin(o.time * 8));
      ctx.strokeStyle = o.force >= 0 ? '#7fb8ff' : '#ff5a4e'; ctx.lineWidth = w + 8;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.restore();
    }
    if (o.selected || o.hover || o.invalid) {
      ctx.save(); ctx.strokeStyle = o.invalid ? '#ff4d4d' : o.selected ? '#ffffff' : 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 2; ctx.setLineDash(o.selected ? [] : [4, 4]);
      const nx = -(y2 - y1), ny = x2 - x1, nl = Math.hypot(nx, ny) || 1, off = w / 2 + 4;
      for (const sg of [1, -1]) { ctx.beginPath(); ctx.moveTo(x1 + sg * nx / nl * off, y1 + sg * ny / nl * off); ctx.lineTo(x2 + sg * nx / nl * off, y2 + sg * ny / nl * off); ctx.stroke(); }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function drawJoint(ctx, cam, p, o) {
    const r = Math.max(3.5, cam.s * 0.13);
    const x = cam.x(p.x), y = cam.y(p.y);
    ctx.beginPath(); ctx.arc(x, y, r + 1.5, 0, TAU); ctx.fillStyle = '#11161d'; ctx.fill();
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r);
    g.addColorStop(0, '#e9eef3'); g.addColorStop(1, '#7d8893');
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = g; ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, r * 0.35, 0, TAU); ctx.fillStyle = '#3a434d'; ctx.fill();
    if (o && (o.hover || o.selected)) { ctx.beginPath(); ctx.arc(x, y, r + 5, 0, TAU); ctx.strokeStyle = o.selected ? '#fff' : 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2; ctx.stroke(); }
  }

  function drawBridge(ctx, cam, design, o) {
    o = o || {};
    const ex = o.exaggerate || 1;
    const P = (i) => jointPos(design, i, o.disp, ex);
    // draw order: cables, beams, road on top
    const order = design.members.map((m, i) => i).sort((a, b) => rank(design.members[a].mat) - rank(design.members[b].mat));
    for (const i of order) {
      if (o.hidden && o.hidden.has(i)) continue;
      const m = design.members[i];
      if (o.only === 'road' && m.mat !== 'road') continue;
      if (o.only === 'struct' && m.mat === 'road') continue;
      drawMember(ctx, cam, m, P(m.a), P(m.b), {
        force: o.N ? o.N[i] : undefined, util: o.util ? o.util[i] : 0, slack: o.active && !o.active[i], time: o.time || 0,
        selected: o.selected === i, hover: o.hoverMember === i, invalid: o.invalid && o.invalid.has(i), ghost: o.ghost
      });
    }
    const anchorKeys = new Set((o.level ? o.level.anchors : []).map((a) => TL.engine.key(a.x, a.y)));
    if (o.only !== 'road') design.joints.forEach((j, i) => { if (!anchorKeys.has(TL.engine.key(j.x, j.y))) drawJoint(ctx, cam, P(i), { hover: o.hoverJoint === i, selected: o.selectedJoint === i }); });
    if (o.labels && o.N && o.only !== 'road') {
      ctx.font = '600 11px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      design.members.forEach((m, i) => {
        if (o.active && !o.active[i]) return;
        const A = P(m.a), B = P(m.b), x = cam.x((A.x + B.x) / 2), y = cam.y((A.y + B.y) / 2);
        const txt = `${o.N[i] >= 0 ? '+' : '−'}${Math.abs(o.N[i]).toFixed(Math.abs(o.N[i]) < 10 ? 1 : 0)}`;
        const w = ctx.measureText(txt).width + 8;
        ctx.fillStyle = 'rgba(10,14,20,0.78)'; ctx.fillRect(x - w / 2, y - 8, w, 16);
        ctx.fillStyle = o.N[i] >= 0 ? '#9cc8ff' : '#ff9a90'; ctx.fillText(txt, x, y + 0.5);
      });
    }
  }
  const rank = (mat) => (mat === 'cable' ? 0 : mat === 'road' ? 2 : 1);

  // ---------- vehicles ----------
  const VCOL = { car: '#e8453c', van: '#f2f2f2', truck: '#ff8c1a', bus: '#ffcc33', heavy: '#2f7fd6' };
  function rrect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  // Draws a vehicle with its front axle at world (fx, fy), body tilted by angle (rad), wheel rotation phase.
  function drawVehicle(ctx, cam, type, fx, fy, angle, phase) {
    const V = TL.engine.VEHICLES[type], s = cam.s;
    const wb = -Math.min(...V.axles.map((a) => a.dx));
    const Lb = V.length, front = 0.9, wr = type === 'car' ? 0.33 : 0.45;
    ctx.save();
    ctx.translate(cam.x(fx), cam.y(fy) - Math.max(1.5, 0.17 * s));
    ctx.rotate(-angle);
    ctx.scale(s, s);
    const x0 = front - Lb, bodyH = type === 'car' ? 0.75 : type === 'van' ? 1.5 : type === 'bus' ? 2.2 : 1.9, by = -wr - 0.15;
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(x0, -0.06, Lb, 0.12);
    const col = VCOL[type];
    if (type === 'truck' || type === 'heavy') {
      // trailer box + cab
      const cabL = 2.1;
      rrect(ctx, x0, by - bodyH, Lb - cabL - 0.15, bodyH, 0.12); ctx.fillStyle = type === 'heavy' ? '#d9dee5' : '#f4f1ea'; ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 0.04; ctx.stroke();
      ctx.fillStyle = col; ctx.fillRect(x0 + 0.3, by - bodyH * 0.55, Lb - cabL - 0.75, 0.22);
      rrect(ctx, front - cabL, by - bodyH * 0.92, cabL, bodyH * 0.92, 0.25); ctx.fillStyle = col; ctx.fill();
      ctx.fillStyle = '#9fd3ff'; rrect(ctx, front - cabL * 0.55, by - bodyH * 0.85, cabL * 0.45, bodyH * 0.38, 0.1); ctx.fill();
    } else {
      rrect(ctx, x0, by - bodyH, Lb, bodyH, type === 'car' ? 0.3 : 0.22); ctx.fillStyle = col; ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 0.04; ctx.stroke();
      if (type === 'car') { rrect(ctx, x0 + Lb * 0.22, by - bodyH - 0.5, Lb * 0.5, 0.55, 0.22); ctx.fillStyle = col; ctx.fill(); ctx.fillStyle = '#9fd3ff'; rrect(ctx, x0 + Lb * 0.27, by - bodyH - 0.42, Lb * 0.4, 0.38, 0.12); ctx.fill(); }
      else { ctx.fillStyle = '#9fd3ff'; const n = type === 'bus' ? 6 : 2; for (let k = 0; k < n; k++) { rrect(ctx, x0 + 0.4 + k * (Lb - 0.8) / n, by - bodyH + 0.25, (Lb - 0.8) / n - 0.15, bodyH * 0.35, 0.08); ctx.fill(); } }
    }
    ctx.fillStyle = '#fff6b0'; ctx.fillRect(front - 0.1, by - 0.55, 0.1, 0.18);
    // wheels
    V.axles.forEach((a) => {
      ctx.save(); ctx.translate(a.dx, -wr); ctx.rotate(phase);
      ctx.beginPath(); ctx.arc(0, 0, wr, 0, TAU); ctx.fillStyle = '#16181c'; ctx.fill();
      ctx.beginPath(); ctx.arc(0, 0, wr * 0.5, 0, TAU); ctx.fillStyle = '#9aa3ad'; ctx.fill();
      ctx.strokeStyle = '#4a525b'; ctx.lineWidth = 0.05; ctx.beginPath(); ctx.moveTo(-wr * 0.45, 0); ctx.lineTo(wr * 0.45, 0); ctx.moveTo(0, -wr * 0.45); ctx.lineTo(0, wr * 0.45); ctx.stroke();
      ctx.restore();
    });
    ctx.restore();
    return wb;
  }

  TL.scene = { camera, drawWorld, drawBridge, drawMember, drawJoint, drawVehicle, forceColor, memberWidth, rng, WORLD_LAND, rrect };
})(window);
