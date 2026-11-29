/* TrussLab audio: synthesized SFX + generative background music (Web Audio, no files). */
(function (root) {
  'use strict';
  let ac = null, master = null, sfxBus = null, musicBus = null, rumble = null;
  let sfxVol = 0.8, musicVol = 0.45, musicOn = false, musicTimer = null, intensity = 0;
  let held = false; // true while the app is in the background or a full-screen ad is showing

  function ctx() {
    if (!ac) {
      const A = root.AudioContext || root.webkitAudioContext;
      if (!A) return null;
      ac = new A();
      master = ac.createGain(); master.gain.value = 0.9;
      const comp = ac.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
      master.connect(comp); comp.connect(ac.destination);
      sfxBus = ac.createGain(); sfxBus.gain.value = sfxVol; sfxBus.connect(master);
      musicBus = ac.createGain(); musicBus.gain.value = musicVol * 0.5; musicBus.connect(master);
    }
    if (ac.state === 'suspended' && !held) ac.resume();
    return ac;
  }
  function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  function tone(freq, dur, type, vol, opts) {
    const a = ctx(); if (!a || sfxVol <= 0) return;
    const o = opts || {}, t = a.currentTime + (o.delay || 0);
    const osc = a.createOscillator(), g = a.createGain();
    osc.type = type || 'sine'; osc.frequency.setValueAtTime(freq, t);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(o.slide, t + dur);
    env(g, t, o.attack || 0.005, vol, dur);
    let node = osc;
    if (o.lp) { const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; osc.connect(f); node = f; }
    node.connect(g); g.connect(o.bus || sfxBus); osc.start(t); osc.stop(t + dur + 0.05);
  }
  function noise(dur, vol, type, freq, opts) {
    const a = ctx(); if (!a || sfxVol <= 0) return;
    const o = opts || {}, t = a.currentTime + (o.delay || 0);
    const len = Math.max(1, Math.floor(a.sampleRate * dur)), buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const s = a.createBufferSource(); s.buffer = buf;
    const f = a.createBiquadFilter(); f.type = type || 'bandpass'; f.frequency.value = freq || 1200; f.Q.value = o.q || 0.8;
    if (o.sweep) f.frequency.exponentialRampToValueAtTime(o.sweep, t + dur);
    const g = a.createGain(); env(g, t, o.attack || 0.004, vol, dur);
    s.connect(f); f.connect(g); g.connect(sfxBus); s.start(t); s.stop(t + dur + 0.05);
  }

  const SFX = {
    click() { tone(1100, 0.05, 'triangle', 0.12); },
    hover() { tone(1600, 0.03, 'sine', 0.04); },
    place(kind) {
      if (kind === 'cable') { tone(520, 0.18, 'triangle', 0.14, { slide: 620 }); noise(0.05, 0.1, 'highpass', 3000); return; }
      if (kind === 'timber') { noise(0.09, 0.35, 'bandpass', 520, { q: 2 }); tone(180, 0.1, 'sine', 0.2); return; }
      noise(0.06, 0.3, 'bandpass', 2400, { q: 3 }); tone(320, 0.14, 'square', 0.06, { lp: 1800 }); tone(1280, 0.12, 'sine', 0.05, { delay: 0.01 });
    },
    joint() { tone(880, 0.06, 'sine', 0.1); },
    erase() { noise(0.12, 0.2, 'bandpass', 900, { sweep: 300 }); tone(300, 0.12, 'triangle', 0.08, { slide: 160 }); },
    error() { tone(220, 0.12, 'square', 0.07, { lp: 900 }); tone(180, 0.16, 'square', 0.07, { lp: 900, delay: 0.08 }); },
    select() { tone(740, 0.05, 'triangle', 0.09); tone(1110, 0.06, 'triangle', 0.06, { delay: 0.03 }); },
    start() { [392, 523, 659].forEach((f, i) => tone(f, 0.16, 'triangle', 0.13, { delay: i * 0.07 })); },
    creak(strength) { tone(90 + Math.random() * 80, 0.35, 'sawtooth', 0.025 * strength, { lp: 500, slide: 70 + Math.random() * 40 }); },
    snap() { noise(0.25, 0.7, 'highpass', 1800); noise(0.5, 0.5, 'lowpass', 300, { delay: 0.02 }); tone(70, 0.5, 'sine', 0.4, { slide: 40 }); },
    crash() { noise(1.2, 0.6, 'lowpass', 600, { sweep: 120 }); [0.1, 0.25, 0.42].forEach((d) => noise(0.2, 0.35, 'bandpass', 1500 + Math.random() * 1500, { delay: d, q: 4 })); },
    splash() { noise(0.9, 0.5, 'bandpass', 1800, { sweep: 400, q: 0.6 }); noise(0.4, 0.3, 'lowpass', 500, { delay: 0.05 }); },
    win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.35, 'triangle', 0.14, { delay: i * 0.09 })); tone(262, 0.9, 'sine', 0.12, { delay: 0.1 }); },
    star(n) { tone(880 * Math.pow(1.26, n), 0.25, 'triangle', 0.14); tone(1760 * Math.pow(1.26, n), 0.18, 'sine', 0.05, { delay: 0.03 }); },
    unlock() { [659, 880, 1175].forEach((f, i) => tone(f, 0.22, 'sine', 0.12, { delay: i * 0.08 })); },
    correct() { tone(660, 0.12, 'triangle', 0.14); tone(990, 0.2, 'triangle', 0.14, { delay: 0.1 }); },
    wrong() { tone(260, 0.2, 'sawtooth', 0.06, { lp: 800, slide: 200 }); }
  };

  // ---------- vehicle rumble loop ----------
  function startRumble() {
    const a = ctx(); if (!a || rumble) return;
    const len = a.sampleRate * 2, buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
    let last = 0; for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
    const s = a.createBufferSource(); s.buffer = buf; s.loop = true;
    const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260;
    const g = a.createGain(); g.gain.value = 0.0001; g.gain.exponentialRampToValueAtTime(0.35 * sfxVol + 0.0001, a.currentTime + 0.4);
    const osc = a.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 48;
    const og = a.createGain(); og.gain.value = 0.05 * sfxVol;
    const ol = a.createBiquadFilter(); ol.type = 'lowpass'; ol.frequency.value = 200;
    s.connect(f); f.connect(g); g.connect(master); osc.connect(ol); ol.connect(og); og.connect(master);
    s.start(); osc.start();
    rumble = { s, g, osc, og };
  }
  function stopRumble() {
    if (!rumble || !ac) return;
    const r = rumble; rumble = null;
    r.g.gain.cancelScheduledValues(ac.currentTime);
    r.g.gain.setValueAtTime(Math.max(r.g.gain.value, 0.0002), ac.currentTime);
    r.g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.3);
    r.og.gain.setValueAtTime(0, ac.currentTime + 0.3);
    r.s.stop(ac.currentTime + 0.35); r.osc.stop(ac.currentTime + 0.35);
  }

  // ---------- generative music: warm chord pads + plucked arpeggio, 84 bpm ----------
  const CHORDS = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 59], [55, 59, 62, 65]]; // Am7 Fmaj7 Cmaj7 G7
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  let bar = 0, step16 = 0, nextTime = 0;
  function musicVoice(freq, t, dur, vol, type, lp) {
    const osc = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter();
    osc.type = type; osc.frequency.value = freq; f.type = 'lowpass'; f.frequency.value = lp;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.4, dur * 0.3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(f); f.connect(g); g.connect(musicBus); osc.start(t); osc.stop(t + dur + 0.05);
  }
  function scheduleMusic() {
    if (!ac || !musicOn) return;
    const spb = 60 / 84, s16 = spb / 4;
    while (nextTime < ac.currentTime + 0.25) {
      const chord = CHORDS[bar % CHORDS.length];
      if (step16 === 0) {
        chord.forEach((n) => musicVoice(mtof(n), nextTime, spb * 4.2, 0.05, 'triangle', 900));
        musicVoice(mtof(chord[0] - 12), nextTime, spb * 3.8, 0.09, 'sine', 400);
      }
      const pattern = [0, 2, 1, 3, 2, 1, 3, 2];
      if (step16 % 2 === 0) {
        const n = chord[pattern[(step16 / 2) % 8]] + 12;
        musicVoice(mtof(n), nextTime, 0.35, 0.035 + 0.03 * intensity, 'triangle', 2200);
      }
      if (intensity > 0.3 && step16 % 4 === 0) { // soft kick on beats when testing
        const o = ac.createOscillator(), g = ac.createGain();
        o.frequency.setValueAtTime(110, nextTime); o.frequency.exponentialRampToValueAtTime(45, nextTime + 0.15);
        g.gain.setValueAtTime(0.18 * intensity, nextTime); g.gain.exponentialRampToValueAtTime(0.0001, nextTime + 0.2);
        o.connect(g); g.connect(musicBus); o.start(nextTime); o.stop(nextTime + 0.25);
      }
      nextTime += s16;
      step16 = (step16 + 1) % 16;
      if (step16 === 0) bar++;
    }
  }
  function startMusic() {
    if (musicOn || musicVol <= 0) return;
    if (!ctx()) return;
    musicOn = true; nextTime = ac.currentTime + 0.1; step16 = 0;
    musicTimer = setInterval(scheduleMusic, 80);
  }
  function stopMusic() { musicOn = false; clearInterval(musicTimer); }

  root.TL = Object.assign(root.TL || {}, {
    sfx: SFX,
    audio: {
      unlock() { ctx(); if (musicVol > 0) startMusic(); },
      setVolumes(s, m) {
        sfxVol = s; musicVol = m;
        if (ac) { sfxBus.gain.value = sfxVol; musicBus.gain.value = musicVol * 0.5; }
        if (m <= 0) stopMusic(); else if (ac) startMusic();
      },
      setIntensity(v) { intensity = v; },
      // lower the music while the narrator speaks
      duck(on) { if (!ac) return; musicBus.gain.cancelScheduledValues(ac.currentTime); musicBus.gain.linearRampToValueAtTime(musicVol * 0.5 * (on ? 0.35 : 1), ac.currentTime + 0.4); },
      startRumble, stopRumble,
      // silence everything (app backgrounded / ad on screen) and bring it back afterwards
      hold() { held = true; if (ac && ac.state === 'running') ac.suspend(); },
      release() { held = false; if (ac && ac.state === 'suspended') ac.resume(); },
      isRunning() { return !!ac && ac.state === 'running'; }
    }
  });
})(window);
