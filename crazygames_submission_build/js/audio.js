'use strict';
// ─────────────────────────────────────────────────────────────
//  Synthesised sound: effects plus a sneaky little score that
//  adds layers as the danger rises.
// ─────────────────────────────────────────────────────────────
class Sound {
  constructor() {
    this.ctx = null; this.sfxOn = true; this.musicOn = true; this.portalMute = false; this.adMute = false; this.hidden = false;
    this.tension = 0; this.step = 0; this.nextT = 0; this.scene = 'menu';
  }
  unlock() {
    if (!this.ctx) {
      try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
      const c = this.ctx;
      this.master = c.createGain();
      const comp = c.createDynamicsCompressor();
      this.master.connect(comp); comp.connect(c.destination);
      this.sfx = c.createGain(); this.sfx.connect(this.master);
      this.music = c.createGain(); this.music.gain.value = 0.42; this.music.connect(this.master);
      const len = c.sampleRate * 0.5, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
      this.nextT = c.currentTime + 0.1;
      this.timer = setInterval(() => this._schedule(), 40);
      this.apply();
    }
    if (this.ctx.state === 'suspended' && !this.hidden) this.ctx.resume().catch(() => { });
  }
  apply() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, silent = this.portalMute || this.adMute || this.hidden;
    this.master.gain.setTargetAtTime(silent ? 0 : 0.9, t, 0.02);
    this.sfx.gain.setTargetAtTime(this.sfxOn ? 1 : 0, t, 0.02);
    this.music.gain.setTargetAtTime(this.musicOn ? 0.42 : 0, t, 0.05);
  }
  setHidden(v) {
    this.hidden = v; this.apply();
    if (this.ctx) (v ? this.ctx.suspend() : this.ctx.resume()).catch(() => { });
  }

  _tone(out, f, t, dur, vol, type = 'sine', f2 = 0, attack = 0.004) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02);
  }
  _noise(out, t, dur, vol, freq, q = 1, type = 'bandpass') {
    const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = this.noiseBuf; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random() * 0.2, dur + 0.02);
  }
  play(name, v = 1) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime, o = this.sfx, T = (...a) => this._tone(o, ...a), N = (...a) => this._noise(o, ...a);
    switch (name) {
      case 'step': N(t, 0.05, 0.10 * v, 420 + Math.random() * 160, 1.4); break;
      case 'run': N(t, 0.07, 0.2 * v, 300 + Math.random() * 120, 1.2); T(95, t, 0.06, 0.08 * v); break;
      case 'coin': T(988, t, 0.07, 0.11, 'square'); T(1319, t + 0.06, 0.2, 0.1, 'square'); break;
      case 'key': [659, 831, 988, 1319].forEach((f, i) => T(f, t + i * 0.06, 0.28, 0.16, 'triangle')); break;
      case 'item': [523, 784, 1047].forEach((f, i) => T(f, t + i * 0.05, 0.2, 0.15, 'triangle')); break;
      case 'unlock': N(t, 0.05, 0.4, 1800, 3); N(t + 0.12, 0.09, 0.5, 700, 2); [523, 659, 784, 1047].forEach((f, i) => T(f, t + 0.2 + i * 0.07, 0.5, 0.13, 'triangle')); break;
      case 'locker': N(t, 0.12, 0.35, 900, 4); T(170, t, 0.16, 0.18, 'square', 90); N(t + 0.16, 0.08, 0.3, 500, 2); break;
      case 'throw': N(t, 0.14, 0.18, 1500, 0.8); T(300, t, 0.12, 0.06, 'sine', 620); break;
      case 'land': N(t, 0.09, 0.3, 700, 1); N(t + 0.1, 0.06, 0.15, 900, 1); break;
      case 'huh': T(330, t, 0.12, 0.13, 'triangle', 420); T(470, t + 0.13, 0.2, 0.13, 'triangle', 620); break;
      case 'alert': T(880, t, 0.1, 0.2, 'sawtooth', 1200); T(1175, t + 0.1, 0.32, 0.2, 'sawtooth', 1100); N(t, 0.2, 0.12, 3000, 0.6); break;
      case 'pass': T(784, t, 0.1, 0.16, 'triangle'); T(1175, t + 0.1, 0.3, 0.16, 'triangle'); N(t, 0.06, 0.4, 260, 2); break;
      case 'caught': N(t, 0.1, 0.6, 220, 1.5); [392, 370, 349, 294].forEach((f, i) => T(f, t + 0.12 + i * 0.17, i === 3 ? 0.7 : 0.2, 0.17, 'sawtooth')); break;
      case 'win': [523, 659, 784, 1047, 784, 1047].forEach((f, i) => T(f, t + i * 0.1, i === 5 ? 0.7 : 0.18, 0.15, 'triangle')); break;
      case 'star': T(784 + v * 160, t, 0.32, 0.17, 'triangle'); T((784 + v * 160) * 1.5, t + 0.05, 0.4, 0.1, 'sine'); break;
      case 'stamp': N(t, 0.09, 0.8, 160, 1.2); T(90, t, 0.14, 0.4); break;
      case 'click': T(520, t, 0.05, 0.12, 'triangle', 700); break;
      case 'deny': T(220, t, 0.1, 0.13, 'square', 180); T(180, t + 0.1, 0.14, 0.13, 'square', 150); break;
      case 'buy': [784, 988, 1175].forEach((f, i) => T(f, t + i * 0.06, 0.22, 0.13, 'triangle')); break;
      case 'bell': for (let i = 0; i < 14; i++) { T(1480, t + i * 0.055, 0.09, 0.06, 'square'); T(1870, t + i * 0.055, 0.09, 0.04, 'square'); } break;
      case 'horn': T(311, t, 0.4, 0.13, 'sawtooth'); T(392, t, 0.4, 0.13, 'sawtooth'); break;
    }
  }

  // ── Music ── D minor, pizzicato bass and marimba, brushes join in when things get tense
  _schedule() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (this.nextT < this.ctx.currentTime - 0.3) this.nextT = this.ctx.currentTime + 0.05;
    while (this.nextT < this.ctx.currentTime + 0.14) {
      this._beat(this.step++, this.nextT);
      const bpm = 98 + this.tension * 34;
      const swing = this.step % 2 ? 1.12 : 0.88;
      this.nextT += 60 / bpm / 4 * swing;
    }
  }
  _beat(n, t) {
    if (!this.musicOn || this.scene === 'silent') return;
    const m = this.music, s = n % 16, bar = Math.floor(n / 16) % 8, hz = k => 440 * Math.pow(2, (k - 69) / 12);
    const root = [38, 38, 34, 36, 38, 38, 31, 33][bar];
    const chord = { 38: [62, 65, 69], 34: [62, 65, 70], 36: [60, 64, 67], 31: [58, 62, 67], 33: [61, 64, 69] }[root];
    const bass = { 0: 0, 3: 12, 6: 7, 8: 0, 11: 12, 14: 10 };
    if (s in bass) this._tone(m, hz(root + bass[s]), t, 0.26, 0.34, 'triangle');
    const mel = [[0, 4, 7, 10], [2, 4, 10], [0, 6, 8, 14], [4, 6, 12]][bar % 4];
    const i = mel.indexOf(s);
    if (i >= 0) this._tone(m, hz(chord[(i + bar) % 3] + (i === 3 ? 12 : 0)), t, 0.22, 0.17, 'sine', 0, 0.002);
    if (s % 8 === 4) this._noise(m, t, 0.05, 0.12, 2400, 1.5);
    if (s % 4 === 2) this._noise(m, t, 0.03, 0.05, 7000, 1, 'highpass');
    if (this.tension > 0.3) { this._noise(m, t, 0.03, 0.05 + 0.05 * this.tension, 8000, 1, 'highpass'); if (s % 4 === 0) this._tone(m, 110, t, 0.12, 0.5, 'sine', 45); }
    if (this.tension > 0.8) {
      this._tone(m, hz(root + 24 + [0, 1, 0, 3][s % 4]), t, 0.1, 0.07, 'sawtooth');
      if (s % 8 === 4) this._noise(m, t, 0.12, 0.3, 1700, 0.8);
    }
  }
}
