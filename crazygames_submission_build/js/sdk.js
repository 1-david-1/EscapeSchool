'use strict';
// ─────────────────────────────────────────────────────────────
//  CrazyGames SDK v3 wrapper. The game must run identically when
//  the SDK is missing, blocked or disabled.
// ─────────────────────────────────────────────────────────────

// Rewarded ads are not served during Basic Launch, so the button would be dead.
// Switch to true for Full Launch.
const REWARDED_ADS = false;

// Breaks between levels ask for a midgame ad at most this often
const MIDGAME_GAP_MS = 180000;

const Portal = {
  sdk: null, ready: false, playing: false, adActive: false, lastBreak: performance.now(),

  async init(timeout = 4000) {
    const sdk = window.CrazyGames?.SDK;
    if (!sdk) return;
    let expired = false;
    const boot = (async () => {
      await sdk.init();
      if (expired) return;
      this.sdk = sdk;
      this.ready = sdk.environment !== 'disabled';
    })().catch(() => { });
    await Promise.race([boot, new Promise(r => setTimeout(() => { expired = true; r(); }, timeout))]);
  },
  _game(fn) { if (this.ready) try { this.sdk.game[fn](); } catch (e) { /* portal call is optional */ } },
  loadingStart() { this._game('loadingStart'); },
  loadingStop() { this._game('loadingStop'); },
  happytime() { this._game('happytime'); },
  /** Single source of truth, so start/stop always alternate. */
  setPlaying(on) {
    if (on === this.playing) return;
    this.playing = on;
    this._game(on ? 'gameplayStart' : 'gameplayStop');
  },

  get locale() {
    try { return (this.ready && this.sdk.user.systemInfo?.locale) || navigator.language; } catch (e) { return navigator.language; }
  },
  get muted() { try { return !!(this.ready && this.sdk.game.settings?.muteAudio); } catch (e) { return false; } },
  onSettings(cb) { if (this.ready) try { this.sdk.game.addSettingsChangeListener(cb); } catch (e) { } },

  /**
   * Shows an ad. Resolves true only when it was really watched. There is no short
   * timeout once an ad has started: the game must never resume underneath a running ad.
   */
  ad(type, onStart, onEnd) {
    if (!this.ready || this.adActive) return Promise.resolve(false);
    if (type === 'midgame' && performance.now() - this.lastBreak < MIDGAME_GAP_MS) return Promise.resolve(false);
    this.adActive = true;
    return new Promise(resolve => {
      let done = false, started = false;
      const finish = ok => {
        if (done && !started) return;
        if (started) { started = false; onEnd(); if (type === 'midgame') this.lastBreak = performance.now(); }
        done = true;
        this.adActive = false;
        resolve(ok);
      };
      const guard = setTimeout(() => { if (!started) finish(false); }, 8000);
      try {
        this.sdk.ad.requestAd(type, {
          // May even arrive after the guard gave up; onStart then pauses the running game
          adStarted: () => { started = true; this.adActive = true; clearTimeout(guard); onStart(); },
          adFinished: () => finish(true),
          adError: () => finish(false),
        });
      } catch (e) { finish(false); }
    });
  },

  // Progress goes through the data module (synced to the player's account), else localStorage
  load(key) {
    try { if (this.ready && this.sdk.data) return this.sdk.data.getItem(key); } catch (e) { }
    try { return localStorage.getItem(key); } catch (e) { return null; }
  },
  save(key, value) {
    try { if (this.ready && this.sdk.data) { this.sdk.data.setItem(key, value); return; } } catch (e) { }
    try { localStorage.setItem(key, value); } catch (e) { }
  },
};
