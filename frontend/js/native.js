/* TrussLab native layer: only included in the Android app build (APP=android).
 * Adds what a native Android game needs on top of the shared web game:
 *   - Google UMP consent (GDPR/CCPA) before any ad request, plus a "Privacy & ad choices" entry
 *   - AdMob: adaptive banner on menu screens only, interstitials at natural breaks (frequency-capped),
 *     opt-in rewarded videos that unlock the next crossing
 *   - hardware/gesture Back handling with "press back again to exit"
 *   - haptics, dark system bars, native splash hand-off, audio paused in background and during ads
 *   - share, rate, privacy policy and version info in Settings
 * Every plugin call is guarded: if a plugin is missing the game keeps working without that feature. */
(function (root) {
  'use strict';
  const Cap = root.Capacitor;
  if (!Cap || typeof Cap.isNativePlatform !== 'function' || !Cap.isNativePlatform()) return;
  const P = Cap.Plugins || {};
  const { App, Haptics, StatusBar, SplashScreen, Browser, Share, AdMob } = P;
  const TL = root.TL;
  const G = () => TL._g;
  const meta = (n) => { const m = document.querySelector(`meta[name="${n}"]`); return (m && m.content) || ''; };
  const safe = (p) => Promise.resolve().then(() => p && p()).catch((e) => { console.warn('[native]', e && (e.message || e)); return null; });
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (id) => `<svg><use href="#${id}"/></svg>`;

  // ---------------------------------------------------------------- config
  const TESTING = meta('admob-testing') === '1';
  const IDS = TESTING ? {
    // Google's official sample ad units: safe to tap while developing
    banner: 'ca-app-pub-3940256099942544/9214589741',
    interstitial: 'ca-app-pub-3940256099942544/1033173712',
    rewarded: 'ca-app-pub-3940256099942544/5224354917'
  } : {
    banner: meta('admob-banner'),
    interstitial: meta('admob-interstitial'),
    rewarded: meta('admob-rewarded')
  };
  const PKG = meta('app-id') || 'com.resiliencetechlabs.trusslab';
  const STORE_URL = `https://play.google.com/store/apps/details?id=${PKG}`;
  const PRIVACY_URL = meta('privacy-url');
  const BANNER_SCREENS = { title: 1, map: 1, calclist: 1, board: 1, ach: 1 };
  const INTERSTITIAL_EVERY = 3;        // results (win or fail) between interstitials
  const INTERSTITIAL_GAP_MS = 150000;  // and never more often than every 2.5 minutes
  const FIRST_AD_GRACE_MS = 180000;    // no interstitial in the first 3 minutes of a session

  // small native-only prefs (separate from the game save so a progress reset keeps them)
  const PREF_KEY = 'trusslab.native';
  const prefs = (() => { try { return Object.assign({ haptics: true, wins: 0, rated: false }, JSON.parse(localStorage.getItem(PREF_KEY) || '{}')); } catch (e) { return { haptics: true, wins: 0, rated: false }; } })();
  const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (e) { /* ignore */ } };

  document.documentElement.classList.add('native', 'android');

  // ---------------------------------------------------------------- voice narration bridge
  // Android WebView exposes a speechSynthesis object, but it is a silent stub (no voices, speak() does nothing),
  // so the Expert Solution narration (replay.js) would be mute. Always replace it with a bridge to the phone's
  // own text-to-speech engine. Must run before replay.js loads (native.js is bundled ahead of it).
  const TTS = P.TextToSpeech;
  if (TTS) {
    let current = 0;
    // pick an English voice the device actually has: en-GB, then en-US, then the engine default
    let langP = null;
    const pickLang = () => langP || (langP = (async () => {
      for (const l of ['en-GB', 'en-US', 'en']) {
        try { const r = await TTS.isLanguageSupported({ lang: l }); if (r && r.supported) return l; } catch (e) { /* engine busy or missing */ }
      }
      return undefined;
    })());
    function Utterance(text) { this.text = String(text || ''); this.lang = 'en-GB'; this.rate = 1; this.pitch = 1; this.volume = 1; this.voice = null; this.onend = null; this.onerror = null; }
    const synth = {
      speaking: false,
      getVoices: () => [],
      addEventListener() { /* no voiceschanged on Android */ },
      removeEventListener() {},
      cancel() { current++; this.speaking = false; safe(() => TTS.stop()); },
      speak(u) {
        const id = ++current, self = this;
        self.speaking = true;
        const say = (lang) => TTS.speak({ text: u.text, lang, rate: u.rate || 1, pitch: u.pitch || 1, volume: u.volume == null ? 1 : u.volume, category: 'playback', queueStrategy: 0 });
        pickLang()
          .then((lang) => say(lang).catch(() => say(undefined))) // retry once with the engine's default voice
          .then(() => { if (id !== current) return; self.speaking = false; if (u.onend) u.onend(); })
          .catch((e) => { if (id !== current) return; self.speaking = false; console.warn('[tts]', e && (e.message || e)); if (u.onerror) u.onerror(e); });
      }
    };
    // window.speechSynthesis is a read-only accessor, so a plain assignment would be ignored (or throw in strict mode)
    try { Object.defineProperty(root, 'speechSynthesis', { value: synth, configurable: true, writable: true }); } catch (e) { console.warn('[tts] cannot replace speechSynthesis', e); }
    try { Object.defineProperty(root, 'SpeechSynthesisUtterance', { value: Utterance, configurable: true, writable: true }); } catch (e) { root.SpeechSynthesisUtterance = Utterance; }
    pickLang();
  }

  // ---------------------------------------------------------------- system UI
  safe(() => StatusBar && StatusBar.setStyle({ style: 'DARK' }));
  safe(() => StatusBar && StatusBar.setBackgroundColor && StatusBar.setBackgroundColor({ color: '#0d1117' }));
  // hand over from the native Android 12+ splash to the in-game splash as soon as the page is painted
  const hideNativeSplash = () => safe(() => SplashScreen && SplashScreen.hide({ fadeOutDuration: 250 }));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(hideNativeSplash, 120));
  else setTimeout(hideNativeSplash, 120);

  // ---------------------------------------------------------------- haptics
  const buzz = (style) => { if (prefs.haptics && Haptics) safe(() => Haptics.impact({ style: style || 'LIGHT' })); };
  const notify = (type) => { if (prefs.haptics && Haptics) safe(() => Haptics.notification({ type })); };
  // touch ripple origin (see native.css)
  document.addEventListener('pointerdown', (e) => {
    const b = e.target.closest && e.target.closest('.btn, .lvcard');
    if (!b) return;
    const r = b.getBoundingClientRect();
    b.style.setProperty('--rx', `${e.clientX - r.left}px`); b.style.setProperty('--ry', `${e.clientY - r.top}px`);
  }, true);
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('button, .btn, [role="switch"]');
    if (b && !b.disabled) buzz(b.classList.contains('btn-go') ? 'MEDIUM' : 'LIGHT');
  }, true);

  // ---------------------------------------------------------------- snackbar (Android-style)
  const snack = document.createElement('div');
  snack.className = 'snackbar'; snack.setAttribute('role', 'status');
  document.body.appendChild(snack);
  function snackbar(msg, ms) {
    snack.textContent = msg; snack.classList.add('show');
    clearTimeout(snackbar.t); snackbar.t = setTimeout(() => snack.classList.remove('show'), ms || 2200);
  }

  // ---------------------------------------------------------------- audio vs. lifecycle
  let adOnScreen = false, appActive = true;
  const holdAudio = () => safe(() => TL.audio && TL.audio.hold());
  const releaseAudio = () => { if (!adOnScreen && appActive) safe(() => TL.audio && TL.audio.release()); };
  if (App) {
    App.addListener('appStateChange', ({ isActive }) => {
      appActive = isActive;
      if (!isActive) {
        holdAudio();
        // pause a running test so nothing happens while the player is away
        const g = G(); if (g && g.app.screen === 'play' && g.app.test && !g.app.test.paused && !g.app.test.ended && !g.modalOpen()) g.openPause();
      } else releaseAudio();
    });
  }

  // ---------------------------------------------------------------- back button
  let lastBack = 0;
  if (App) {
    App.addListener('backButton', () => {
      const g = G(); if (!g || adOnScreen) return;
      if (g.modalOpen()) {
        const escFn = g.modalEscape();
        if (escFn) { escFn(); return; }
        const card = document.getElementById('modal-card');
        const exit = card && (card.querySelector('[data-a="map"]') || card.querySelector('[data-a="cancel"]') || card.querySelector('[data-a="ok"]') || card.querySelector('[data-a="done"]'));
        if (exit) exit.click(); else g.closeModal();
        return;
      }
      const scr = g.app.screen;
      if (scr === 'play' && TL.replay && TL.replay.active()) { TL.replay.close(); return; }
      if (scr === 'play') { if (g.app.mode === 'test') g.stopTest(); else g.openPause(); return; }
      if (scr === 'calc') { g.go('calclist'); return; }
      if (scr !== 'title') { g.go('title'); return; }
      const now = Date.now();
      if (now - lastBack < 2000) { safe(() => App.exitApp()); return; }
      lastBack = now; snackbar('Press back again to exit');
    });
  }

  // ---------------------------------------------------------------- ads
  const ads = { ok: false, privacyRequired: false, bannerShown: false, bannerVisible: false, bannerH: 0, interReady: false, rewardReady: false, results: 0, lastAd: Date.now() - INTERSTITIAL_GAP_MS + FIRST_AD_GRACE_MS, pendingRate: false };
  const setAdHeight = (h) => document.documentElement.style.setProperty('--ad-h', `${Math.max(0, Math.round(h || 0))}px`);
  setAdHeight(0);

  async function initAds() {
    if (!AdMob || !IDS.banner) return;
    await AdMob.initialize({ initializeForTesting: TESTING });
    let info = await AdMob.requestConsentInfo();
    if (info && info.isConsentFormAvailable && info.status === 'REQUIRED') info = await AdMob.showConsentForm();
    ads.privacyRequired = !!(info && info.privacyOptionsRequirementStatus === 'REQUIRED');
    ads.ok = !info || info.canRequestAds !== false;
    if (!ads.ok) return;
    // the game's own volume controls stay in charge; ads play at a modest volume
    safe(() => AdMob.setApplicationVolume({ volume: 0.5 }));

    AdMob.addListener('bannerAdSizeChanged', (s) => { if (s && s.height) ads.bannerH = s.height; if (ads.bannerVisible) setAdHeight(ads.bannerH); });
    AdMob.addListener('bannerAdFailedToLoad', () => { setAdHeight(0); });

    AdMob.addListener('interstitialAdLoaded', () => { ads.interReady = true; });
    AdMob.addListener('interstitialAdFailedToLoad', () => { ads.interReady = false; setTimeout(loadInterstitial, 60000); });
    AdMob.addListener('interstitialAdShowed', () => { adOnScreen = true; holdAudio(); });
    AdMob.addListener('interstitialAdDismissed', () => { adOnScreen = false; releaseAudio(); finishBreak(); loadInterstitial(); });
    AdMob.addListener('interstitialAdFailedToShow', () => { adOnScreen = false; releaseAudio(); finishBreak(); loadInterstitial(); });

    AdMob.addListener('onRewardedVideoAdLoaded', () => { ads.rewardReady = true; });
    AdMob.addListener('onRewardedVideoAdFailedToLoad', () => { ads.rewardReady = false; setTimeout(loadRewarded, 60000); });
    AdMob.addListener('onRewardedVideoAdShowed', () => { adOnScreen = true; holdAudio(); });
    AdMob.addListener('onRewardedVideoAdReward', () => { reward.earned = true; });
    AdMob.addListener('onRewardedVideoAdDismissed', () => { adOnScreen = false; releaseAudio(); finishReward(); loadRewarded(); });
    AdMob.addListener('onRewardedVideoAdFailedToShow', () => { adOnScreen = false; releaseAudio(); finishReward(); loadRewarded(); });

    loadInterstitial(); loadRewarded();
    const g = G(); if (g) onScreen(g.app.screen);
    // the map may already be on screen without the rewarded "unlock" option
    if (g && g.app.screen === 'map') g.renderMap(g.app.mapWorld);
  }
  const loadInterstitial = () => { ads.interReady = false; return safe(() => AdMob.prepareInterstitial({ adId: IDS.interstitial })); };
  const loadRewarded = () => { ads.rewardReady = false; return safe(() => AdMob.prepareRewardVideoAd({ adId: IDS.rewarded })); };

  // banner: menu screens only, never over the building area or the result dialogs' buttons
  function onScreen(name) {
    if (!ads.ok) return;
    const want = !!BANNER_SCREENS[name];
    if (want && !ads.bannerVisible) {
      ads.bannerVisible = true;
      if (!ads.bannerShown) {
        ads.bannerShown = true;
        safe(() => AdMob.showBanner({ adId: IDS.banner, adSize: 'ADAPTIVE_BANNER', position: 'BOTTOM_CENTER', margin: 0 }));
      } else {
        if (ads.bannerH) setAdHeight(ads.bannerH);
        safe(() => AdMob.resumeBanner()).then(() => safe(() => AdMob.getBannerSize ? AdMob.getBannerSize() : null)).then((s) => { if (s && s.height) ads.bannerH = s.height; if (ads.bannerVisible && ads.bannerH) setAdHeight(ads.bannerH); });
      }
    } else if (!want && ads.bannerVisible) {
      ads.bannerVisible = false; setAdHeight(0);
      safe(() => AdMob.hideBanner());
    }
  }

  // interstitial at natural breaks (after a result dialog, before the next screen)
  let breakCont = null;
  function finishBreak() { const f = breakCont; breakCont = null; if (f) setTimeout(f, 50); }
  function adBreak(fn) {
    if (ads.pendingRate) { ads.pendingRate = false; askRating(fn); return; }
    const now = Date.now();
    if (ads.ok && ads.interReady && ads.results >= INTERSTITIAL_EVERY && now - ads.lastAd >= INTERSTITIAL_GAP_MS) {
      ads.results = 0; ads.lastAd = now; ads.interReady = false; breakCont = fn;
      safe(() => AdMob.showInterstitial()).then((r) => { if (r === null) finishBreak(); });
      return;
    }
    fn();
  }

  // rewarded video: opt-in only, always explained first, reward granted only when earned
  const reward = { earned: false, grant: null };
  function finishReward() {
    const g = reward.grant; reward.grant = null;
    if (reward.earned && g) { reward.earned = false; notify('SUCCESS'); setTimeout(g, 80); }
    else if (g) snackbar('Watch the whole video to unlock the crossing');
  }
  function playRewarded(grant) {
    reward.earned = false; reward.grant = grant;
    const go = () => safe(() => AdMob.showRewardVideoAd()).then((r) => { if (r === null && reward.grant) { reward.grant = null; snackbar('No video available right now. Try again in a minute.'); loadRewarded(); } });
    if (ads.rewardReady) { ads.rewardReady = false; go(); return; }
    snackbar('Loading video…', 4000);
    loadRewarded().then((r) => { if (r === null) { reward.grant = null; snackbar('No video available right now. Try again in a minute.'); } else { ads.rewardReady = false; go(); } });
  }
  function offerSkip(lv, grant) {
    const g = G();
    g.openModal(`<div class="fail-icon" style="color:var(--hazard)">${icon('i-lock')}</div>
      <h2>Unlock ${esc(lv.id)}?</h2>
      <p class="sub">${esc(lv.name)}</p>
      <div class="tip"><b>Stuck on a crossing?</b>Watch a short video to open this level now. You can still go back and earn stars on the one you skipped.</div>
      <div class="modal-actions"><button class="btn" data-a="no">Not now</button><button class="btn btn-go" data-a="yes">${icon('i-play')}Watch video</button></div>`,
    { no: () => g.closeModal(), yes: () => { g.closeModal(); playRewarded(grant); } }, () => g.closeModal());
  }

  // ---------------------------------------------------------------- results hooks
  const fails = {};
  function onResult(lv, pass) {
    ads.results++;
    const g = G();
    if (pass) {
      notify('SUCCESS'); fails[lv.id] = 0;
      prefs.wins++; savePrefs();
      if (!prefs.rated && (prefs.wins === 6 || prefs.wins === 14)) ads.pendingRate = true;
      return;
    }
    notify('ERROR');
    fails[lv.id] = (fails[lv.id] || 0) + 1;
    // after 3 failed tests on a level, offer to skip ahead (only if the next one is still locked)
    const L = TL.levels.LEVELS, i = L.indexOf(lv), next = L[i + 1];
    if (!ads.ok || !next || fails[lv.id] < 3 || g.unlocked(i + 1)) return;
    const actions = document.querySelector('#modal-card .modal-actions');
    if (!actions || actions.querySelector('[data-skip]')) return;
    const b = document.createElement('button');
    b.className = 'btn btn-ghost'; b.dataset.skip = '1';
    b.innerHTML = `${icon('i-fast')}Skip level`;
    b.addEventListener('click', () => {
      g.closeModal(); g.stopTest();
      offerSkip(next, () => {
        const sv = g.save(); sv.skips = sv.skips || {}; sv.skips[next.id] = Date.now(); g.persist();
        g.toast(`${next.id} unlocked. Good luck, engineer!`, 'good');
        g.startLevel(next);
      });
    });
    actions.insertBefore(b, actions.firstChild);
  }

  // ---------------------------------------------------------------- rating, sharing, links
  function openStore() { safe(() => Browser.open({ url: STORE_URL })); }
  function askRating(then) {
    const g = G();
    g.openModal(`<div class="stars-big">${[1, 2, 3].map(() => `<span class="on">${icon('i-star')}</span>`).join('')}</div>
      <h2>Enjoying TrussLab?</h2><p class="sub">A quick rating on Google Play helps other engineers find the game.</p>
      <div class="modal-actions"><button class="btn" data-a="later">Maybe later</button><button class="btn btn-go" data-a="rate">Rate it</button></div>`,
    { later: () => { g.closeModal(); then(); }, rate: () => { prefs.rated = true; savePrefs(); g.closeModal(); openStore(); then(); } }, () => { g.closeModal(); then(); });
  }
  function shareApp() {
    const text = 'I’m building bridges that obey real structural physics in TrussLab. Can you get the truck across?';
    if (Share) safe(() => Share.share({ title: 'TrussLab', text, url: STORE_URL, dialogTitle: 'Share TrussLab' }));
  }
  function openPrivacy() { if (PRIVACY_URL) safe(() => Browser.open({ url: PRIVACY_URL })); }

  let version = '';
  if (App) safe(() => App.getInfo()).then((i) => { if (i) version = `${i.version} (${i.build})`; });

  function settingsHtml() {
    const row = (id, ic, label, sub) => `<button class="btn btn-ghost set-link" id="${id}">${icon(ic)}<span class="grow"><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span>${icon('i-back')}</button>`;
    return `<div class="settings-sec"><h3>App</h3>
      <div class="row field"><span class="grow">Vibration feedback</span><button class="switch" role="switch" id="s-haptics" aria-checked="${prefs.haptics}"></button></div>
      ${ads.privacyRequired ? row('s-privacy-opts', 'i-eye', 'Privacy &amp; ad choices', 'Change your ad consent') : ''}
      ${PRIVACY_URL ? row('s-privacy', 'i-lock', 'Privacy policy', '') : ''}
      ${row('s-rate', 'i-star', 'Rate TrussLab', 'On Google Play')}
      ${row('s-share', 'i-truck', 'Share with friends', '')}
      <p class="muted small" style="margin:10px 2px 0">TrussLab ${esc(version)} · Resilience Technologies Labs</p>
    </div>`;
  }
  function bindSettings(card, reopen) {
    const on = (id, f) => { const el = card.querySelector('#' + id); if (el) el.addEventListener('click', f); };
    on('s-haptics', (e) => { prefs.haptics = !prefs.haptics; savePrefs(); e.currentTarget.setAttribute('aria-checked', prefs.haptics); buzz('MEDIUM'); });
    on('s-privacy-opts', () => safe(() => AdMob.showPrivacyOptionsForm()).then(() => safe(() => AdMob.requestConsentInfo())).then((info) => { if (info) ads.ok = info.canRequestAds !== false; reopen(); }));
    on('s-privacy', openPrivacy);
    on('s-rate', () => { prefs.rated = true; savePrefs(); openStore(); });
    on('s-share', shareApp);
  }

  TL.native = {
    platform: 'android', onScreen, adBreak, onResult, offerSkip, settingsHtml, bindSettings,
    canSkip: () => ads.ok && !!IDS.rewarded, snackbar
  };

  // consent + ads after the first frame so start-up stays fast
  setTimeout(() => { initAds().catch((e) => { console.warn('[ads]', e && (e.message || e)); ads.ok = false; }); }, 400);
})(window);
