/* TrussLab Expert Solution replay.
 * Animates the level's verified reference design member by member, narrates every engineering decision
 * (voice via the browser's built-in speech engine + always-on captions), load-tests it, then compares it
 * with the player's own design. Every number in the narration comes from the real analysis. */
(function (root) {
  'use strict';
  const TL = root.TL, G = TL._g;
  const E = TL.engine, S = TL.scene, sfx = TL.sfx, audio = TL.audio;
  const M = E.MATERIALS;
  const { app, $, esc, icon, money, clone } = G;
  const TAU = Math.PI * 2;
  const kN = (v) => `${Math.abs(v) < 10 ? Math.abs(v).toFixed(1) : Math.round(Math.abs(v))} kilonewtons`;
  const kNs = (v) => `${Math.abs(v) < 10 ? Math.abs(v).toFixed(1) : Math.round(Math.abs(v))} kN`;
  const pct = (u) => `${Math.round(u * 100)}%`;
  const list = (a) => (a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);

  // ---------------------------------------------------------------- voice
  const synth = root.speechSynthesis || null;
  let voice = null;
  function pickVoice() {
    if (!synth) return;
    const vs = synth.getVoices().filter((v) => /^en(-|_|$)/i.test(v.lang));
    const prefer = [/natural/i, /google uk english male/i, /google us english/i, /daniel/i, /samantha/i, /aria|guy|jenny/i, /en-gb/i];
    for (const re of prefer) { const v = vs.find((x) => re.test(x.name) || re.test(x.lang)); if (v) { voice = v; return; } }
    voice = vs[0] || null;
  }
  if (synth) { pickVoice(); if (synth.addEventListener) synth.addEventListener('voiceschanged', pickVoice); }
  const voiceAvailable = () => !!synth && typeof root.SpeechSynthesisUtterance === 'function';

  // ---------------------------------------------------------------- analysis helpers
  function classify(d, lv, i) {
    const m = d.members[i], A = d.joints[m.a], B = d.joints[m.b];
    if (m.mat === 'road') return 'road';
    if (m.mat === 'cable') return 'cable';
    const dx = Math.abs(B.x - A.x), dy = Math.abs(B.y - A.y), deck = lv.deckY;
    const isAnchor = (p) => lv.anchors.some((a) => Math.abs(a.x - p.x) < 1e-6 && Math.abs(a.y - p.y) < 1e-6);
    if (A.y <= deck + 1e-6 && B.y <= deck + 1e-6 && (A.y < deck - 1e-6 || B.y < deck - 1e-6)) return dx < 1e-6 ? 'hanger' : 'below';
    if (dy < 1e-6) return 'top';
    if (dx < 1e-6) return 'vertical';
    if ((isAnchor(A) && Math.abs(A.y - deck) < 1e-6) || (isAnchor(B) && Math.abs(B.y - deck) < 1e-6)) return 'endpost';
    return 'diagonal';
  }
  const ORDER = ['road', 'below', 'hanger', 'top', 'endpost', 'vertical', 'diagonal', 'cable'];
  const NAMES = { road: 'Deck', below: 'Below-deck supports', hanger: 'Posts under the deck', top: 'Top chord', endpost: 'End posts', vertical: 'Verticals', diagonal: 'Diagonals', cable: 'Cables' };

  function peaks(result, n) {
    const pk = Array.from({ length: n }, () => ({ N: 0, util: 0 }));
    (result.steps || []).forEach((s) => { if (!s.util) return; s.util.forEach((u, i) => { if (u >= pk[i].util) pk[i] = { N: s.N[i], util: u }; }); });
    return pk;
  }

  function groupText(key, idx, d, lv, pk) {
    const mats = [...new Set(idx.map((i) => d.members[i].mat))].map((k) => M[k].short);
    const crit = idx.reduce((b, i) => (pk[i].util > pk[b].util ? i : b), idx[0]);
    const m = d.members[crit], L = E.len(d.joints[m.a], d.joints[m.b]), cap = E.memberCapacity(m, L), P = pk[crit];
    const comp = idx.filter((i) => pk[i].N < -0.05).length, ten = idx.filter((i) => pk[i].N > 0.05).length, zero = idx.length - comp - ten;
    const why = P.N < 0
      ? (cap.euler < cap.squash
        ? `The critical one is ${L.toFixed(1)} metres of ${M[m.mat].short}. Its buckling capacity is ${kN(cap.compression)}, against a demand of ${kN(P.N)}, so it works at ${pct(P.util)} of its limit.`
        : `The critical one is ${M[m.mat].short}, short and stocky enough that steel yield, not buckling, governs. It runs at ${pct(P.util)} of its capacity.`)
      : `The critical one carries ${kN(P.N)} of tension in ${M[m.mat].short}, ${pct(P.util)} of its capacity. Tension can't buckle, so a lighter section is enough.`;
    switch (key) {
      case 'road':
        return `First, the deck. ${idx.length} road segments span the ${lv.gap[1] - lv.gap[0]} metre gap, each no longer than 4 metres. On its own, a chain of pinned segments would simply fold. But the deck doubles as the bottom chord of the truss, carrying ${P.N >= 0 ? 'tension' : 'compression'} of up to ${kN(P.N)}.`;
      case 'top':
        return `Next, the top chord. Together with the deck it behaves like the flanges of one giant beam: the top is squeezed while the bottom is stretched. ${why} The material used is ${list(mats)}.`;
      case 'endpost':
        return `The end posts carry the load from the top chord down into the supports. They're in ${P.N < 0 ? 'compression' : 'tension'}, the most heavily loaded members in many trusses. ${why}`;
      case 'vertical':
        return `Now the verticals. ${comp ? `${comp} ${comp > 1 ? 'are' : 'is'} in compression` : ''}${comp && (ten || zero) ? ', ' : ''}${ten ? `${ten} in tension` : ''}${zero ? `${ten || comp ? ' and ' : ''}${zero} carr${zero > 1 ? 'y' : 'ies'} almost no force` : ''}. They tie each top-chord joint to the deck, so every panel stays a set of triangles. ${why}`;
      case 'diagonal':
        return `The diagonals carry the shear between the chords and lock every panel into rigid triangles. ${ten >= comp ? `Notice they mostly slope so that they work in tension: that's the Pratt layout, and it's efficient because tension members never buckle.` : `Most of them are in compression here, so they need stiffer sections.`} ${why}`;
      case 'below':
        return `With no headroom above the road, the structure goes underneath. ${idx.length} members spring from the low rock anchors and work mainly in compression, pushing outward on the rock like an arch. ${why}`;
      case 'hanger':
        return `Posts transfer the deck load down into the supports below. ${why}`;
      case 'cable':
        return `Finally, the cables. Each one runs from a high anchor to a deck joint and holds it up. Cables are the most efficient members of all, but only in tension: if one were ever pushed, it would go slack. Under every truck position here, all ${idx.length} stay taut, peaking at ${kN(P.N)}.`;
      default:
        return why;
    }
  }

  const mkey = (d, m) => { const A = d.joints[m.a], B = d.joints[m.b]; const p = [E.key(A.x, A.y), E.key(B.x, B.y)].sort(); return p.join('|'); };
  function compareDesigns(expert, mine) {
    const ek = new Map(expert.members.map((m, i) => [mkey(expert, m), i]));
    const mk = new Map(mine.members.map((m, i) => [mkey(mine, m), i]));
    const onlyExpert = [], onlyMine = [], heavier = [], lighter = [];
    ek.forEach((i, k) => { if (!mk.has(k)) onlyExpert.push(i); else { const j = mk.get(k); const dc = M[mine.members[j].mat].cost - M[expert.members[i].mat].cost; if (dc > 0) heavier.push(j); if (dc < 0) lighter.push(j); } });
    mk.forEach((j, k) => { if (!ek.has(k)) onlyMine.push(j); });
    return { onlyExpert, onlyMine, heavier, lighter };
  }

  function compareText(lv, expertR, mineR, diff, mine) {
    const parts = [];
    if (!mine.members.length) return 'You haven’t built anything yet. Try the ideas from this walkthrough, then test your own design.';
    if (mineR.pass) {
      const d = mineR.cost - expertR.cost;
      if (d <= 0) parts.push(`Your design passed for ${money(mineR.cost)}, ${d < 0 ? `${money(-d)} cheaper than` : 'exactly matching'} the reference. That's excellent engineering.`);
      else parts.push(`Your design passed for ${money(mineR.cost)}. The reference does the same job for ${money(expertR.cost)}, ${Math.round(d / mineR.cost * 100)}% less.`);
    } else {
      const f = mineR.failure || {};
      const mm = f.member !== undefined ? mine.members[f.member] : null;
      const L = mm ? E.len(mine.joints[mm.a], mine.joints[mm.b]) : 0;
      if (f.mode === 'unstable') parts.push('Your design folded because at least one panel had no diagonal. The reference triangulates every single panel, so nothing can move without stretching a member.');
      else if (f.mode === 'buckling' && mm) {
        const ec = expertR.steps ? null : null;
        parts.push(`Your design buckled in a ${L.toFixed(1)} metre ${M[mm.mat].short} member. Buckling strength falls with the square of length, so the reference keeps compression members short and uses stiffer sections exactly where compression is highest.`);
      } else if (f.mode === 'tension' && mm) parts.push(`A ${M[mm.mat].short} member snapped under tension. The reference sizes its tension members to the actual force, with no more steel than needed.`);
      else if (f.mode === 'crushing' && mm) parts.push(`A ${M[mm.mat].short} member crushed. The reference uses sections with more area where compression peaks.`);
      else if (f.mode === 'deflection') parts.push('Nothing broke, but your deck sagged too much. The reference is deeper and stiffer, and depth is the most powerful way to reduce deflection.');
      else if (f.mode === 'budget') parts.push(`Your bridge stood up but cost ${money(mineR.cost)}, over the ${money(lv.budget)} budget. The reference costs ${money(expertR.cost)}.`);
      else if (f.mode === 'road') parts.push('Your road wasn’t continuous from bank to bank. The reference lays an unbroken deck first, then builds the truss around it.');
      else parts.push(`Your design didn't pass: ${f.msg || 'it failed the test'}.`);
    }
    const hints = [];
    if (diff.onlyExpert.length) hints.push(`${diff.onlyExpert.length} member${diff.onlyExpert.length > 1 ? 's' : ''} the reference uses that you don't, highlighted in green`);
    if (diff.onlyMine.length) hints.push(`${diff.onlyMine.length} of yours it doesn't need, dashed in red`);
    if (diff.lighter.length) hints.push(`${diff.lighter.length} member${diff.lighter.length > 1 ? 's' : ''} where your section was lighter than the reference's, glowing orange${mineR.pass ? '' : ': that’s where your bridge was weakest'}`);
    if (diff.heavier.length) hints.push(`${diff.heavier.length} where you used a heavier section than necessary, dashed in yellow`);
    if (hints.length) parts.push(`On screen: ${list(hints)}.`);
    return parts.join(' ');
  }

  // ---------------------------------------------------------------- build the timeline
  function buildScript(lv) {
    const d = lv.solution;
    const r = E.testBridge(d, lv, { keepSteps: true });
    const pk = peaks(r, d.members.length);
    const groups = {};
    d.members.forEach((_, i) => { const k = classify(d, lv, i); (groups[k] || (groups[k] = [])).push(i); });
    // within a group, build left → right like a real erection sequence
    Object.values(groups).forEach((g) => g.sort((a, b) => { const ma = d.members[a], mb = d.members[b]; return Math.min(d.joints[ma.a].x, d.joints[ma.b].x) - Math.min(d.joints[mb.a].x, d.joints[mb.b].x); }));
    const V = E.VEHICLES[lv.vehicle], W = V.axles.reduce((s, a) => s + a.P, 0);
    const steps = [];
    steps.push({ kind: 'intro', title: lv.name, text: `Here's how an engineer would solve ${lv.name}. A ${V.name.toLowerCase()} puts ${W} kilonewtons on each of the bridge's two side trusses, across a ${lv.gap[1] - lv.gap[0]} metre gap, with a budget of ${money(lv.budget)}. Every member you'll see has been sized by structural analysis. Let's build it.` });
    ORDER.forEach((k) => { if (groups[k]) steps.push({ kind: 'build', title: NAMES[k], members: groups[k], text: groupText(k, groups[k], d, lv, pk) }); });
    steps.push({ kind: 'test', title: 'Load test', text: `Now the load test. Blue members are in tension and red members are in compression; the brighter the colour, the closer to the limit. The busiest member reaches ${pct(r.maxUtil)} of its capacity, and the deck sags just ${Math.max(1, Math.round(r.maxDefl * 1000))} millimetres, well inside the ${Math.round(r.deflLimit * 1000)} millimetre limit. Total cost: ${money(r.cost)}.` });
    const mine = clone(app.design), mineR = E.testBridge(mine, lv);
    const diff = compareDesigns(d, mine);
    steps.push({ kind: 'compare', title: 'Your design vs the reference', text: compareText(lv, r, mineR, diff, mine), mine, mineR, diff });
    steps.push({ kind: 'lesson', title: lv.lesson[0], text: `${lv.lesson[1]} Now it's your turn. Try to match the reference, or beat it.` });
    return { d, r, pk, steps, mine, mineR };
  }

  // ---------------------------------------------------------------- player
  let R = null; // replay state
  const panel = () => $('#p-replay');

  function open() {
    if (!app.level) return;
    G.closeModal2();
    G.stopTest2();
    const sc = buildScript(app.level);
    R = { sc, i: 0, playing: true, voiceOn: G.save().settings.voice !== false && voiceAvailable(), appear: {}, built: new Set(), stepT: 0, stepDur: 4, truck: null, done: false, speakId: 0 };
    app.replay = R;
    app.mode = 'replay'; app.sel = -1; app.drag = null;
    $('#p-dock').hidden = true; $('#p-test').hidden = true; $('#p-insp').hidden = true; $('#p-brief').hidden = true; $('#p-file').hidden = true;
    panel().hidden = false;
    audio.duck(true);
    renderDots();
    goStep(0);
    requestAnimationFrame(() => { app.cam = G.playCamera(); });
    G.updateBudget(sc.d); $('#p-budget').classList.add('expert');
  }
  function close() {
    if (!R) return;
    R.speakId++;
    if (synth) synth.cancel();
    audio.duck(false); audio.stopRumble(); audio.setIntensity(0);
    R = null; app.replay = null;
    panel().hidden = true;
    $('#p-budget').classList.remove('expert'); G.updateBudget();
    $('#p-file').hidden = !app.level.file;
    G.setMode('build');
    app.cam = G.playCamera();
    sfx.click();
  }
  function renderDots() {
    $('#rp-dots').innerHTML = R.sc.steps.map((s, k) => `<button class="rp-dot" data-k="${k}" aria-label="Step ${k + 1}: ${esc(s.title)}"></button>`).join('');
    $('#rp-dots').querySelectorAll('.rp-dot').forEach((b) => b.addEventListener('click', () => { sfx.click(); goStep(+b.dataset.k); }));
  }
  function goStep(k) {
    if (!R) return;
    const steps = R.sc.steps;
    k = Math.max(0, Math.min(steps.length - 1, k));
    R.i = k; R.stepT = 0; R.truck = null; R.done = false;
    // everything from earlier build steps is already standing
    R.built = new Set(); R.appear = {};
    steps.slice(0, k).forEach((s) => { if (s.members) s.members.forEach((m) => R.built.add(m)); });
    if (k > steps.findIndex((s) => s.kind === 'test')) R.sc.d.members.forEach((_, m) => R.built.add(m));
    const s = steps[k];
    const words = s.text.split(/\s+/).length;
    R.stepDur = Math.max(4, words * 0.36);
    if (s.kind === 'build') {
      const per = Math.min(0.55, Math.max(0.18, (R.stepDur * 0.7) / s.members.length));
      s.members.forEach((m, n) => { R.appear[m] = 0.4 + n * per; });
    }
    if (s.kind === 'test' || s.kind === 'compare' || s.kind === 'lesson') R.sc.d.members.forEach((_, m) => R.built.add(m));
    if (s.kind === 'test') { R.truck = { front: app.level.gap[0] - 7, wheel: 0 }; audio.startRumble(); audio.setIntensity(0.8); }
    else { audio.stopRumble(); audio.setIntensity(0); }
    $('#rp-step').textContent = `Step ${k + 1} of ${steps.length}`;
    $('#rp-title').textContent = s.title;
    $('#rp-text').textContent = s.text;
    const card = $('#rp-card'); card.style.animation = 'none'; void card.offsetWidth; card.style.animation = '';
    requestAnimationFrame(() => { if (R) app.cam = G.playCamera(); });
    $('#rp-dots').querySelectorAll('.rp-dot').forEach((b, n) => { b.classList.toggle('on', n === k); b.classList.toggle('past', n < k); });
    $('#rp-prev').disabled = k === 0;
    $('#rp-next').innerHTML = k === steps.length - 1 ? `${icon('i-build')}<span>My bridge</span>` : `<span>Next</span>${icon('i-play')}`;
    syncPlayBtn();
    if (s.kind === 'compare') sfx.select(); else if (s.kind === 'lesson') sfx.star(1);
    speak(s.text);
  }
  function next() { if (!R) return; if (R.i >= R.sc.steps.length - 1) close(); else { sfx.click(); goStep(R.i + 1); } }
  function prev() { if (!R) return; sfx.click(); goStep(R.i - 1); }
  function syncPlayBtn() {
    $('#rp-play').innerHTML = icon(R.playing ? 'i-pause' : 'i-play');
    $('#rp-play').setAttribute('aria-label', R.playing ? 'Pause' : 'Play');
    $('#rp-voice').classList.toggle('on', R.voiceOn);
    $('#rp-voice').setAttribute('aria-pressed', String(R.voiceOn));
    $('#rp-voice').title = voiceAvailable() ? (R.voiceOn ? 'Narration on' : 'Narration off') : 'Voice not supported in this browser';
    panel().classList.toggle('speaking', R.voiceOn && R.playing);
  }

  // speech: split into sentences (some engines stop long utterances), then auto-advance
  function speak(text) {
    const id = ++R.speakId;
    R.spoken = false;
    if (synth) synth.cancel();
    if (!R.voiceOn || !R.playing || !voiceAvailable()) return;
    const sentences = text.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) || [text];
    let n = 0;
    const sayNext = () => {
      if (!R || R.speakId !== id) return;
      if (n >= sentences.length) { R.spoken = true; return; }
      const u = new SpeechSynthesisUtterance(sentences[n++].trim().replace(/\$/g, ' dollars ').replace(/(\d),(\d)/g, '$1$2'));
      if (voice) u.voice = voice;
      u.lang = (voice && voice.lang) || 'en-GB'; u.rate = 1.0; u.pitch = 1.0; u.volume = 1;
      u.onend = sayNext; u.onerror = () => { if (R && R.speakId === id) R.spoken = true; };
      synth.speak(u);
    };
    sayNext();
  }

  // ---------------------------------------------------------------- update & draw
  function update(dt) {
    if (!R || !R.playing) return;
    R.stepT += dt;
    const s = R.sc.steps[R.i];
    Object.entries(R.appear).forEach(([m, t]) => {
      if (!R.built.has(+m) && R.stepT >= t) {
        R.built.add(+m);
        const mm = R.sc.d.members[m];
        sfx.place(M[mm.mat].kind === 'cable' ? 'cable' : mm.mat === 'timber' ? 'timber' : 'steel');
        const A = R.sc.d.joints[mm.a], B = R.sc.d.joints[mm.b];
        G.burst2(app.cam.x((A.x + B.x) / 2), app.cam.y((A.y + B.y) / 2), M[mm.mat].color, 8);
      }
    });
    if (s.kind === 'test' && R.truck) {
      const lv = app.level, wb = -Math.min(...E.VEHICLES[lv.vehicle].axles.map((a) => a.dx));
      R.truck.front += 5 * dt; R.truck.wheel += 5 * dt / 0.4;
      if (R.truck.front > lv.gap[1] + wb + 6) { R.truck.front = lv.gap[1] + wb + 6; audio.stopRumble(); }
    }
    // advance when the narration and the animation have both finished
    const animDone = s.kind === 'test' ? (R.truck && R.truck.front >= app.level.gap[1] + 6) : Object.keys(R.appear).every((m) => R.built.has(+m));
    // never rush the captions: even if speech ends instantly (no voices installed), keep a reading time
    const reading = R.stepT >= R.stepDur * (R.voiceOn && voiceAvailable() && R.spoken ? 0.6 : 1);
    const talkDone = R.voiceOn && voiceAvailable() ? ((R.spoken && reading) || R.stepT > R.stepDur * 2.2) : reading;
    if (animDone && talkDone && R.i < R.sc.steps.length - 1 && !R.done) { R.done = true; setTimeout(() => { if (R && R.done && R.playing) goStep(R.i + 1); }, 900); }
  }

  function chainY(d, s, x, ex) {
    if (!s || !s.disp) return app.level.deckY;
    const road = E.roadChain(d, app.level).chain;
    const c = road.find((q) => x >= q.xa - 1e-9 && x <= q.xb + 1e-9);
    if (!c) return app.level.deckY;
    const t = (x - c.xa) / (c.xb - c.xa);
    return app.level.deckY + (s.disp[c.ja * 2 + 1] * (1 - t) + s.disp[c.jb * 2 + 1] * t) * ex;
  }

  function draw(ctx, t) {
    if (!R) return;
    const lv = app.level, cam = app.cam, d = R.sc.d, s = R.sc.steps[R.i];
    S.drawWorld(ctx, cam, lv, app.world, t, { blueprint: s.kind !== 'test', subtle: true });
    if (s.kind === 'test') {
      const r = R.sc.r, wb = -Math.min(...E.VEHICLES[lv.vehicle].axles.map((a) => a.dx));
      const f = R.truck ? R.truck.front : lv.gap[0] - 7;
      const idx = f < lv.gap[0] || f > lv.gap[1] + wb ? 0 : Math.min(r.steps.length - 1, 1 + Math.round((f - lv.gap[0]) / 0.25));
      const st = r.steps[idx], ex = G.save().settings.exaggerate || 1;
      const o = { level: lv, N: st.N, util: st.util, active: st.active, disp: st.disp, exaggerate: ex, time: t, labels: G.save().settings.labels };
      S.drawBridge(ctx, cam, d, Object.assign({}, o, { only: 'road' }));
      const yf = chainY(d, st, f, ex), yr = chainY(d, st, f - wb, ex);
      S.drawVehicle(ctx, cam, lv.vehicle, f, yf, Math.atan2(yf - yr, wb), -(R.truck ? R.truck.wheel : 0));
      S.drawBridge(ctx, cam, d, Object.assign({}, o, { only: 'struct' }));
      return;
    }
    if (s.kind === 'compare') {
      // player's design faint underneath, differences highlighted
      const mine = s.mine, diff = s.diff;
      ctx.save(); ctx.globalAlpha = 0.35; S.drawBridge(ctx, cam, mine, { level: lv }); ctx.restore();
      S.drawBridge(ctx, cam, d, { level: lv });
      const pulse = 0.7 + 0.3 * Math.sin(t * 4);
      const stroke = (dd, i, col, dash) => {
        const m = dd.members[i], A = dd.joints[m.a], B = dd.joints[m.b];
        ctx.save(); ctx.strokeStyle = col; ctx.globalAlpha = pulse; ctx.lineWidth = S.memberWidth(m.mat, cam.s) + 14; ctx.lineCap = 'round';
        if (dash) ctx.setLineDash([10, 8]);
        ctx.beginPath(); ctx.moveTo(cam.x(A.x), cam.y(A.y)); ctx.lineTo(cam.x(B.x), cam.y(B.y)); ctx.stroke(); ctx.restore();
      };
      diff.onlyExpert.forEach((i) => stroke(d, i, 'rgba(61,220,132,0.75)'));
      diff.onlyMine.forEach((i) => stroke(mine, i, 'rgba(255,90,78,0.85)', true));
      diff.lighter.forEach((i) => stroke(mine, i, 'rgba(255,122,26,0.85)'));
      diff.heavier.forEach((i) => stroke(mine, i, 'rgba(255,201,60,0.75)', true));
      S.drawBridge(ctx, cam, d, { level: lv });
      return;
    }
    // build / intro / lesson: members draw on progressively
    const visible = { joints: d.joints, members: [] }, growing = [];
    d.members.forEach((m, i) => {
      if (R.built.has(i)) visible.members.push(m);
      else if (R.appear[i] !== undefined && R.stepT >= R.appear[i] - 0.35) growing.push([i, Math.min(1, (R.stepT - (R.appear[i] - 0.35)) / 0.35)]);
    });
    const shown = new Set(); visible.members.forEach((m) => { shown.add(m.a); shown.add(m.b); });
    const vis2 = { joints: [], members: [] }, map = {};
    d.joints.forEach((j, i) => { if (shown.has(i) || lv.anchors.some((a) => Math.abs(a.x - j.x) < 1e-6 && Math.abs(a.y - j.y) < 1e-6)) { map[i] = vis2.joints.length; vis2.joints.push(j); } });
    visible.members.forEach((m) => vis2.members.push({ a: map[m.a], b: map[m.b], mat: m.mat }));
    // current group glows
    if (s.kind === 'build') s.members.forEach((i) => {
      if (!R.built.has(i)) return;
      const m = d.members[i], A = d.joints[m.a], B = d.joints[m.b];
      ctx.save(); ctx.globalAlpha = 0.25 + 0.2 * Math.sin(t * 5); ctx.strokeStyle = '#ffc93c'; ctx.lineWidth = S.memberWidth(m.mat, cam.s) + 12; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cam.x(A.x), cam.y(A.y)); ctx.lineTo(cam.x(B.x), cam.y(B.y)); ctx.stroke(); ctx.restore();
    });
    S.drawBridge(ctx, cam, vis2, { level: lv });
    growing.forEach(([i, k]) => {
      const m = d.members[i], A = d.joints[m.a], B = d.joints[m.b];
      const P = { x: A.x + (B.x - A.x) * k, y: A.y + (B.y - A.y) * k };
      S.drawMember(ctx, cam, m, A, P, { time: t });
      S.drawJoint(ctx, cam, A, {});
    });
    // force label for the critical member of the current group once built
    if (s.kind === 'build') {
      const done = s.members.filter((i) => R.built.has(i));
      if (done.length === s.members.length) {
        const crit = s.members.reduce((b, i) => (R.sc.pk[i].util > R.sc.pk[b].util ? i : b), s.members[0]);
        const m = d.members[crit], A = d.joints[m.a], B = d.joints[m.b], P = R.sc.pk[crit];
        const x = cam.x((A.x + B.x) / 2), y = cam.y((A.y + B.y) / 2) - 22;
        const txt = `${P.N >= 0 ? 'Tension' : 'Compression'} ${kNs(P.N)} · ${pct(P.util)}`;
        ctx.font = '700 12.5px Inter, system-ui, sans-serif';
        const w = ctx.measureText(txt).width + 18;
        ctx.fillStyle = P.N >= 0 ? 'rgba(20,60,120,0.94)' : 'rgba(120,25,20,0.94)'; S.rrect(ctx, x - w / 2, y - 13, w, 26, 13); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x, y + 0.5);
      }
    }
  }

  // ---------------------------------------------------------------- wiring
  $('#rp-next').addEventListener('click', next);
  $('#rp-prev').addEventListener('click', prev);
  $('#rp-close').addEventListener('click', close);
  $('#rp-play').addEventListener('click', () => {
    if (!R) return;
    R.playing = !R.playing; sfx.click();
    if (!R.playing) { R.speakId++; if (synth) synth.cancel(); audio.stopRumble(); }
    else { const s = R.sc.steps[R.i]; if (s.kind === 'test' && R.truck && R.truck.front < app.level.gap[1] + 6) audio.startRumble(); speak(s.text); }
    syncPlayBtn();
  });
  $('#rp-voice').addEventListener('click', () => {
    if (!R) return;
    if (!voiceAvailable()) { G.toast('Voice narration isn’t supported in this browser. Captions stay on.'); return; }
    R.voiceOn = !R.voiceOn; G.save().settings.voice = R.voiceOn; G.persist(); sfx.click();
    if (!R.voiceOn) { R.speakId++; synth.cancel(); } else speak(R.sc.steps[R.i].text);
    syncPlayBtn();
  });
  root.addEventListener('keydown', (e) => {
    if (!R || (e.target && e.target.tagName === 'INPUT')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); }
    if (e.key === ' ') { e.preventDefault(); e.stopImmediatePropagation(); $('#rp-play').click(); }
  }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden && R && synth) { R.speakId++; synth.cancel(); } });

  TL.replay = { open, close, update, draw, active: () => !!R, state: () => R, buildScript, voiceAvailable };
})(window);
