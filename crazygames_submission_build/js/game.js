'use strict';
// ─────────────────────────────────────────────────────────────
//  Game: rules, guards, camera, input, flow
// ─────────────────────────────────────────────────────────────

const SAVE_KEY = 'school_escape_save';
const STAR = { ESCAPE: 1, COINS: 2, GHOST: 4 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
const compass = deg => Math.PI - deg * Math.PI / 180; // 0 north, 90 east → yaw used by atan2(dx, dz)

class Game {
  constructor() {
    this.state = 'boot';
    this.time = 0;
    this.input = { keys: new Set(), stick: null, sprint: false };
    this.touch = false;
    this.sound = new Sound();
    this.busy = false;
  }

  // ── Boot ──
  async boot() {
    this.ui = new UI(this);
    this.ui.progress(0.15);
    const fonts = Promise.race([Promise.all(['40px "Alfa Slab One"', '600 20px Rubik', '20px "Patrick Hand"'].map(f => document.fonts.load(f))).catch(() => { }), new Promise(r => setTimeout(r, 2500))]);
    await Portal.init();
    Portal.loadingStart();
    setLanguage(new URLSearchParams(location.search).get('lang') || Portal.locale);
    this._loadSave();
    this.sound.portalMute = Portal.muted;
    Portal.onSettings(s => { this.sound.portalMute = !!s?.muteAudio; this.sound.apply(); });
    this.ui.progress(0.5);
    await fonts;
    if (!this._initRenderer()) { this.ui.fatal(t('no_webgl')); Portal.loadingStop(); return; }
    this._initInput();
    this.ui.progress(0.8);
    await new Promise(r => setTimeout(r, 0));
    this._openLevel(Math.min(this.save.unlocked, LEVELS.length - 1));
    this.toMenu();
    this._frame(performance.now());
    this.ui.progress(1);
    Portal.loadingStop();
  }

  _loadSave() {
    const fresh = { v: 1, unlocked: 0, stars: {}, best: {}, coins: 0, owned: ['shirt_red', 'shirt_blue', 'bag_blue'], worn: { shirt: 'shirt_red', bag: 'bag_blue', hat: null, face: null }, sfx: true, music: true, daily: 0, hints: {} };
    let s = null;
    try { s = JSON.parse(Portal.load(SAVE_KEY) || 'null'); } catch (e) { }
    this.save = s && s.v === 1 ? { ...fresh, ...s, worn: { ...fresh.worn, ...s.worn } } : fresh;
    this.sound.sfxOn = this.save.sfx; this.sound.musicOn = this.save.music;
  }
  store() { Portal.save(SAVE_KEY, JSON.stringify(this.save)); }
  get totalStars() { return Object.values(this.save.stars).reduce((n, m) => n + (m & 1) + (m >> 1 & 1) + (m >> 2 & 1), 0); }

  _initRenderer() {
    const canvas = document.getElementById('view');
    try { this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch (e) { return false; }
    const r = this.renderer;
    r.outputEncoding = THREE.sRGBEncoding;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.maxRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.ratio = this.maxRatio;
    MATS.init(); MATS.actor = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 1, 160);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 0.6);
    this.sun = new THREE.DirectionalLight(0xffffff, 1);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.03; this.sun.shadow.radius = 2.5;
    Object.assign(this.sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 60 });
    this.lamp = new THREE.PointLight(0xffe2b0, 0, 9, 1.4);
    this.scene.add(this.hemi, this.sun, this.sun.target, this.lamp);
    this.camPos = new THREE.Vector3(); this.camAt = new THREE.Vector3();
    this._initEffects();
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (this.state === 'play') this.pause(); });
    window.addEventListener('resize', () => this._resize());
    this._resize();
    return true;
  }
  _resize() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    this.vw = w; this.vh = h;
    this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.renderer.getDrawingBufferSize(MATS.cut.uCutRes.value);
    this.dirty = false; // redraw even while paused
    if (this.ui) this.ui._mapRect = null;
  }

  // ── Effects: confetti, dust, rings, bubbles ──
  _initEffects() {
    const N = 220;
    this.bits = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), N);
    this.bits.frustumCulled = false; this.bits.castShadow = false;
    this.bitData = Array.from({ length: N }, () => ({ life: 0 }));
    const zero = new THREE.Matrix4().makeScale(0, 0, 0), c = new THREE.Color(1, 1, 1);
    for (let i = 0; i < N; i++) { this.bits.setMatrixAt(i, zero); this.bits.setColorAt(i, c); }
    this.scene.add(this.bits);
    this.bitNext = 0;
    this.rings = Array.from({ length: 6 }, () => {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.visible = false; this.scene.add(m); return { m, t: 1, r: 1 };
    });
    const bubble = (txt, bg, fg) => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d');
      g.fillStyle = '#1d2b4f'; g.beginPath(); g.arc(64, 56, 52, 0, 7); g.fill(); g.beginPath(); g.moveTo(44, 96); g.lineTo(64, 126); g.lineTo(84, 96); g.fill();
      g.fillStyle = bg; g.beginPath(); g.arc(64, 56, 43, 0, 7); g.fill();
      g.fillStyle = fg; g.font = '64px "Alfa Slab One", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 64, 60);
      const x = new THREE.CanvasTexture(cv); x.encoding = THREE.sRGBEncoding; return x;
    };
    this.bubbleTex = { ask: bubble('?', '#ffc21a', '#1d2b4f'), alert: bubble('!', '#d9483b', '#ffffff') };
  }
  emit(x, y, z, n, colors, o = {}) {
    for (let k = 0; k < n; k++) {
      const i = this.bitNext = (this.bitNext + 1) % this.bitData.length, s = o.speed ?? 3;
      this.bitData[i] = { life: (o.life ?? 1) * (0.7 + Math.random() * 0.6), max: o.life ?? 1, x, y, z, vx: (Math.random() - 0.5) * s, vy: (o.up ?? 3) * (0.5 + Math.random()), vz: (Math.random() - 0.5) * s, g: o.grav ?? 9, s: (o.size ?? 0.1) * (0.7 + Math.random() * 0.6), r: Math.random() * 6, flat: o.flat };
      this.bits.setColorAt(i, lin(colors[Math.floor(Math.random() * colors.length)]));
    }
    this.bits.instanceColor.needsUpdate = true;
  }
  ring(x, z, r, color, dur = 0.6) {
    const q = this.rings.reduce((a, b) => (b.t > a.t ? b : a));
    q.t = 0; q.r = r; q.dur = dur; q.m.visible = true; q.m.material.color.setHex(color); q.m.position.set(x, 0.05, z);
  }
  _updateEffects(dt) {
    const m = this._m || (this._m = new THREE.Matrix4()), e = this._e || (this._e = new THREE.Euler()), q = this._q || (this._q = new THREE.Quaternion()), p = new THREE.Vector3(), s = new THREE.Vector3();
    this.bitData.forEach((b, i) => {
      if (b.life <= 0) return;
      b.life -= dt;
      b.vy -= b.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.y < 0.03) { b.y = 0.03; b.vy = 0; b.vx *= 0.8; b.vz *= 0.8; }
      const k = b.life <= 0 ? 0 : b.s * Math.min(1, b.life / b.max * 2);
      e.set(b.r + b.life * 7, b.r * 2 + b.life * 5, 0); q.setFromEuler(e);
      m.compose(p.set(b.x, b.y, b.z), q, s.set(k, b.flat ? k * 0.15 : k, k)); this.bits.setMatrixAt(i, m);
    });
    this.bits.instanceMatrix.needsUpdate = true;
    this.rings.forEach(r => {
      if (r.t >= 1) { r.m.visible = false; return; }
      r.t += dt / r.dur; const k = 1 - Math.pow(1 - Math.min(1, r.t), 2);
      r.m.scale.setScalar(Math.max(0.01, r.r * k)); r.m.material.opacity = 0.55 * (1 - k);
    });
  }

  // ── Level setup ──
  _openLevel(i) {
    this._closeLevel();
    this.levelIndex = i;
    const def = LEVELS[i], L = this.level = new Level(def, i), theme = this.theme = THEMES[Math.floor(i / 4)];
    this.scene.background = lin(theme.sky); this.scene.fog = new THREE.Fog(lin(theme.sky), 34, 75);
    this.hemi.color.copy(lin(theme.hemiSky)); this.hemi.groundColor.copy(lin(theme.hemiGround)); this.hemi.intensity = theme.hemiI;
    this.sun.color.copy(lin(theme.sun)); this.sun.intensity = theme.sunI;
    this.lamp.intensity = theme.night ? 0.8 : 0;
    this.world = new World(this.scene, L, theme);
    const s = L.center(...L.start);
    this.player = { x: s.x, z: s.z, vx: 0, vz: 0, yaw: 0, stamina: 1, winded: false, hidden: null, pass: 0, paper: 0, boost: 0, stepT: 0, noiseT: 0, actor: new Student(this.save.worn) };
    this.scene.add(this.player.actor.group);
    this.pickups = [];
    L.keys.forEach(k => this._addPickup('key', k));
    L.items.forEach(k => this._addPickup(k.type, k.at));
    L.coins.forEach(k => this._addPickup('coin', k));
    this.guards = def.guards.map(g => this._makeGuard(g));
    this.cams = (def.cams || []).map(c => this._makeCam(c));
    this.balls = [];
    this.run = { time: 0, keys: 0, coins: 0, chased: false, endT: 0 };
    this.world.hideOpen = -1;
    this.ui.level(this);
  }
  _closeLevel() {
    if (!this.world) return;
    this.world.dispose();
    [this.player.actor.group, ...this.pickups.map(p => p.mesh), ...this.guards.flatMap(g => [g.actor.group, g.cone, g.bubble]), ...this.cams.flatMap(c => [c.mesh, c.cone]), ...this.balls.map(b => b.mesh)].forEach(o => {
      this.scene.remove(o); o.traverse(m => { if (m.isMesh && m.geometry && !m.userData.shared) m.geometry.dispose(); });
    });
    this.bitData.forEach((b, i) => { if (b.life > 0) { b.life = 0; this.bits.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0)); } });
  }

  _pickupGeo(type) {
    this._pg = this._pg || {};
    if (this._pg[type]) return this._pg[type];
    const b = new Batch(), p = new Pen(b), T = (r, w) => SHAPES.get('t' + r, () => new THREE.TorusGeometry(r, w, 8, 20));
    if (type === 'coin') p.cyl(0, 0, 0, 0.2, 0.06, 0xffc21a, 1, Math.PI / 2, 0, 0, 20).cyl(0, 0, 0, 0.145, 0.075, 0xffdc6a, 1, Math.PI / 2, 0, 0, 20);
    if (type === 'key') { b.geo(T(0.17, 0.055), 0xffc21a, p._m(0, 0.24, 0, 1, 1, 1)); p.box(0, -0.12, 0, 0.09, 0.46, 0.08, 0xffc21a).box(0.1, -0.29, 0, 0.14, 0.08, 0.08, 0xffc21a).box(0.09, -0.16, 0, 0.11, 0.08, 0.08, 0xffc21a).rbox(0, 0.5, 0, 0.2, 0.3, 0.05, 0.02, 0xd9483b, 0, 0, 0.2); }
    if (type === 'paper') p.ball(-0.1, -0.05, 0, 0.13, 0.13, 0.13, 0xffffff, 5).ball(0.12, -0.05, 0.04, 0.13, 0.12, 0.13, 0xf1eee2, 5).ball(0.01, 0.13, 0, 0.13, 0.13, 0.13, 0xfbf8ee, 5);
    if (type === 'drink') p.cyl(0, 0, 0, 0.13, 0.42, 0x3b83cf, 1, 0, 0, 0, 16).cyl(0, 0.23, 0, 0.11, 0.05, 0xe4e6ea).cyl(0, -0.23, 0, 0.11, 0.05, 0xe4e6ea).box(0.01, 0.03, 0.125, 0.08, 0.2, 0.03, 0xffdc3a, 0, 0, -0.4);
    if (type === 'pass') p.rbox(0, 0, 0, 0.42, 0.56, 0.05, 0.02, 0xffd84f).box(0, 0.12, 0.03, 0.28, 0.05, 0.01, 0x1d2b4f).box(0, 0.02, 0.03, 0.28, 0.03, 0.01, 0x8a7430).box(-0.04, -0.06, 0.03, 0.2, 0.03, 0.01, 0x8a7430).cyl(0.1, -0.16, 0.03, 0.06, 0.01, 0xd9483b, 1, Math.PI / 2);
    const m = b.build(MATS.actor); return (this._pg[type] = m.geometry);
  }
  _addPickup(type, tile) {
    const c = this.level.center(...tile), g = new THREE.Group();
    const m = new THREE.Mesh(this._pickupGeo(type), MATS.actor); m.castShadow = true; m.userData.shared = true; g.add(m);
    if (type !== 'coin') {
      const col = { key: 0xffc21a, paper: 0xffffff, drink: 0x4fb7f0, pass: 0xffd84f }[type];
      const h = new THREE.Mesh(this._halo || (this._halo = new THREE.CircleGeometry(0.62, 28)), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.4, depthWrite: false }));
      h.rotation.x = -Math.PI / 2; h.position.y = 0.03; h.userData.shared = true; g.add(h);
      m.scale.setScalar(type === 'key' ? 1.15 : 1.05);
    }
    g.position.set(c.x, 0, c.z); this.scene.add(g);
    this.pickups.push({ type, mesh: g, body: m, x: c.x, z: c.z, ph: tile[0] + tile[1] * 0.7 });
  }

  _cone(max) {
    const N = 36, g = new THREE.BufferGeometry(), idx = [];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N * 2 + 2) * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array((N * 2 + 2) * 4), 4));
    for (let i = 0; i < N; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
    g.setIndex(idx);
    const m = new THREE.Mesh(g, this._coneMat || (this._coneMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide })));
    m.frustumCulled = false; m.renderOrder = 3; m.position.y = 0.05; this.scene.add(m);
    m.userData = { N, max };
    return m;
  }
  _drawCone(m, x, z, yaw, fov, range, hex, alpha, y0 = 0) {
    const { N } = m.userData, P = m.geometry.attributes.position, C = m.geometry.attributes.color, c = lin(hex), half = fov * Math.PI / 360;
    for (let i = 0; i <= N; i++) {
      const a = yaw - half + i / N * half * 2, dx = Math.sin(a), dz = Math.cos(a), d = this.level.ray(x, z, dx, dz, range), n = Math.min(0.3, d);
      P.setXYZ(i * 2, x + dx * n, 0, z + dz * n); P.setXYZ(i * 2 + 1, x + dx * d, 0, z + dz * d);
      C.setXYZW(i * 2, c.r, c.g, c.b, alpha); C.setXYZW(i * 2 + 1, c.r, c.g, c.b, alpha * (1 - 0.72 * d / range));
    }
    P.needsUpdate = C.needsUpdate = true;
  }

  _makeGuard(g) {
    const stats = GUARDS[g.type], home = g.path ? g.path[0] : g.at, c = this.level.center(...home);
    const actor = new Adult(g.type, this.theme.night);
    this.scene.add(actor.group);
    const bubble = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.bubbleTex.ask, depthTest: false, transparent: true }));
    bubble.renderOrder = 7; bubble.visible = false; this.scene.add(bubble);
    // Path back and forth instead of round
    const route = g.path ? (g.pingpong ? [...g.path, ...g.path.slice(1, -1).reverse()] : g.path) : [g.at];
    let yaw = g.look ? compass(g.look[0]) : 0;
    if (route.length > 1) { const n = this.level.center(...(this.level.path(route[0], route[1])[0] || route[1])); yaw = Math.atan2(n.x - c.x, n.z - c.z); }
    return { type: g.type, stats, actor, bubble, bubbleT: 0, cone: this._cone(), x: c.x, z: c.z, yaw, speed: 0, state: 'patrol', route, ri: 0, wait: g.wait || 0.5, waitT: g.look ? g.wait : 0.4, look: g.look?.map(compass), li: 0, aware: 0, lostT: 0, lastX: 0, lastZ: 0, path: [], pathT: 0, stepT: 0, stuck: 0 };
  }
  _makeCam(c) {
    const p = this.level.center(...c.at), b = new Batch(), q = new Pen(b);
    q.rbox(0, 0, 0.1, 0.26, 0.24, 0.46, 0.07, 0xe9edf0).cyl(0, 0, 0.36, 0.085, 0.08, 0x1b1e2b, 1, Math.PI / 2).ball(0.08, 0.13, -0.05, 0.03, 0.03, 0.03, 0xe2493b, 6);
    const m = b.build(MATS.actor); m.castShadow = true;
    // Mount on the nearest wall of the tile
    const L = this.level; let ox = 0, oz = 0;
    if (L.edge(c.at[0], c.at[1], 0)) oz = -0.8; else if (L.edge(c.at[0], c.at[1], 3)) ox = -0.8; else if (L.edge(c.at[0], c.at[1], 1)) ox = 0.8; else if (L.edge(c.at[0], c.at[1], 2)) oz = 0.8;
    const base = compass(c.look + 90); // look 90 = facing south, away from a north wall
    m.position.set(p.x + ox, 2.0, p.z + oz); this.scene.add(m);
    return { mesh: m, cone: this._cone(), x: p.x + ox * 0.8, z: p.z + oz * 0.8, base, sweep: c.sweep * Math.PI / 180, yaw: base, fov: 34, range: 8, aware: 0, cool: 0, ph: c.at[0] };
  }

  // ── Flow ──
  toMenu() {
    this.state = 'menu'; Portal.setPlaying(false);
    if (this.run.time > 0 || this.player.hidden) this._openLevel(Math.min(this.save.unlocked, LEVELS.length - 1));
    this._menuPose();
    this.sound.scene = 'menu'; this.sound.tension = 0;
    this.camSnap = true;
    this.ui.show('menu');
  }
  _menuPose() {
    const L = this.level, h = L.hides.find(q => q.room === 'hall' && L.lockerBanks.some(b => b.length >= 3 && b.some(t => t.x === q.tile[0] && t.y === q.tile[1]))) || L.hides[0];
    const p = this.player; p.x = h.x + 1.35; p.z = h.z + 1.5; p.yaw = 0.12;
    this.menuSpot = { x: p.x, z: p.z };
    this.guards.forEach(g => { g.actor.group.visible = g.cone.visible = g.bubble.visible = false; });
    this.cams.forEach(c => { c.mesh.visible = c.cone.visible = false; });
    this.pickups.forEach(k => { k.mesh.visible = Math.hypot(k.x - p.x, k.z - p.z) > 1.6; });
  }
  async start(i, ad = false) {
    if (this.busy) return;
    this.busy = true;
    this.sound.unlock();
    if (ad) await this._ad('midgame');
    this._openLevel(i);
    this.state = 'play'; this.camSnap = true;
    this.input.keys.clear(); this.input.stick = null; this.input.sprint = false;
    this.sound.scene = 'level'; this.sound.tension = 0; this.sound.play('bell');
    this.ui.show('hud'); this.ui.banner(t('level', { n: i + 1 }), t('lvl_' + (i + 1)));
    this._hints(i);
    Portal.setPlaying(true);
    this.busy = false;
  }
  _ad(type) {
    return Portal.ad(type, () => { this.sound.adMute = true; this.sound.apply(); this.pause(); }, () => { this.sound.adMute = false; this.sound.apply(); });
  }
  _hints(i) {
    const key = { 0: ['hint_move', 'hint_key', 'hint_cone'], 1: ['hint_hide', 'hint_sprint'], 2: ['hint_throw'], 3: ['hint_pass'], 4: ['hint_cam'], 7: ['hint_principal'], 8: ['hint_dark'] }[i] || [];
    this.hintQueue = key.filter(k => !this.save.hints[k]); this.hintT = 1.9; this.hintNow = null;
  }
  hintText(k) {
    if (k === 'hint_move') return this.touch ? t('hint_move_touch') : t('hint_move_keys', { keys: 'WASD / ←↑↓→' });
    if (k === 'hint_sprint') return this.touch ? t('hint_sprint_touch') : t('hint_sprint_keys', { keys: t('key_shift') });
    if (k === 'hint_throw') return this.touch ? t('hint_throw_touch') : t('hint_throw_keys', { keys: 'Q' });
    return t(k);
  }
  pause() { if (this.state !== 'play') return; this.state = 'paused'; Portal.setPlaying(false); this.sound.tension = 0; this.ui.show('pause'); }
  resume() { if (this.state !== 'paused') return; this.state = 'play'; this.input.keys.clear(); Portal.setPlaying(true); this.ui.show('hud'); }

  _win() {
    this.state = 'won'; this.run.endT = 0; Portal.setPlaying(false);
    this.sound.tension = 0; this.sound.play('win'); this.player.actor.pose = 'cheer';
    this.emit(this.player.x, 1.2, this.player.z, 90, [0xffc21a, 0xe2493b, 0x3b83cf, 0x57b071, 0xffffff], { speed: 7, up: 6, life: 1.8, size: 0.15, flat: true, grav: 7 });
    const i = this.levelIndex, s = this.save, had = s.stars[i] || 0;
    const mask = STAR.ESCAPE | (this.run.coins >= this.level.coins.length ? STAR.COINS : 0) | (this.run.chased ? 0 : STAR.GHOST);
    const fresh = mask & ~had, bits = n => (n & 1) + (n >> 1 & 1) + (n >> 2 & 1);
    const earned = this.run.coins * 2 + 5 + bits(fresh) * 10;
    const best = !s.best[i] || this.run.time < s.best[i];
    this.result = { mask, fresh, earned, best: best && !!s.best[i], first: !(had & 1) };
    if (best) s.best[i] = Math.round(this.run.time * 10) / 10;
    s.stars[i] = had | mask; s.coins += earned; s.unlocked = Math.max(s.unlocked, Math.min(i + 1, LEVELS.length - 1));
    this.store();
  }
  _caught(g, reason) {
    this.state = 'caught'; this.run.endT = 0; this.run.by = g.type; this.run.reason = reason; Portal.setPlaying(false);
    this.sound.tension = 0; this.sound.play('caught');
    this.player.actor.pose = 'shock'; this.player.actor.group.visible = true; this.player.hidden = null; this.world.hideOpen = -1;
    g.actor.pose = 'reach'; g.speed = 0; g.yaw = Math.atan2(this.player.x - g.x, this.player.z - g.z); this.player.yaw = g.yaw + Math.PI;
    this.shake = 0.35;
  }

  // ── Input ──
  _initInput() {
    const block = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];
    window.addEventListener('keydown', e => {
      if (block.includes(e.code) && !/BUTTON|INPUT/.test(document.activeElement?.tagName || '')) e.preventDefault();
      if (this.state === 'play' && block.includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.input.keys.add(e.code);
      if (this.state === 'play') {
        if (e.code === 'KeyE' || e.code === 'Space') this.act();
        if (e.code === 'KeyQ' || e.code === 'KeyF') this.throwPaper();
        if (e.code === 'KeyP' || e.code === 'Escape') this.pause();
        if (e.code === 'KeyR') this.start(this.levelIndex);
      } else if (this.state === 'paused' && (e.code === 'KeyP' || e.code === 'Escape')) this.resume();
      else if (e.code === 'Escape') this.ui.back();
    });
    window.addEventListener('keyup', e => this.input.keys.delete(e.code));
    window.addEventListener('blur', () => { this.input.keys.clear(); this.input.sprint = false; });
    document.addEventListener('visibilitychange', () => { this.sound.setHidden(document.hidden); if (document.hidden) this.pause(); });
    window.addEventListener('contextmenu', e => e.preventDefault());
    window.addEventListener('wheel', e => { if (!e.target.closest?.('.scroll')) e.preventDefault(); }, { passive: false });
    window.addEventListener('pointerdown', e => { this.sound.unlock(); this._setTouch(e.pointerType === 'touch'); }, true);
    if (window.matchMedia?.('(pointer: coarse)').matches) this._setTouch(true);

    const view = document.getElementById('view');
    let id = null, ox = 0, oy = 0;
    view.addEventListener('pointerdown', e => {
      if (this.state !== 'play') return;
      if (e.pointerType !== 'touch') { if (e.button === 0) this.throwPaper(this._ground(e.clientX, e.clientY)); return; }
      if (id !== null || e.clientX > this.vw * 0.6) return;
      id = e.pointerId; ox = e.clientX; oy = e.clientY; try { view.setPointerCapture(id); } catch (x) { }
      this.input.stick = { x: 0, y: 0 }; this.ui.stick(ox, oy, 0, 0);
    });
    view.addEventListener('pointermove', e => {
      if (e.pointerId !== id) return;
      const R = 52; let dx = e.clientX - ox, dy = e.clientY - oy; const l = Math.hypot(dx, dy);
      if (l > R) { ox += dx * (1 - R / l) * 0.35; oy += dy * (1 - R / l) * 0.35; dx *= R / l; dy *= R / l; }
      this.input.stick = l < 7 ? { x: 0, y: 0 } : { x: dx / R, y: dy / R }; this.ui.stick(ox, oy, dx, dy);
    });
    const end = e => { if (e.pointerId === id) { id = null; this.input.stick = null; this.ui.stick(); } };
    view.addEventListener('pointerup', end); view.addEventListener('pointercancel', end);
  }
  _setTouch(v) { if (v !== this.touch) { this.touch = v; document.body.classList.toggle('touch', v); } }
  _ground(cx, cy) {
    const r = new THREE.Raycaster(); r.setFromCamera({ x: cx / this.vw * 2 - 1, y: 1 - cy / this.vh * 2 }, this.camera);
    const k = (0.2 - r.ray.origin.y) / r.ray.direction.y; return { x: r.ray.origin.x + r.ray.direction.x * k, z: r.ray.origin.z + r.ray.direction.z * k };
  }

  nearHide() {
    let best = null, bd = TUNING.reach;
    this.level.hides.forEach((h, i) => { const d = Math.hypot(h.x - this.player.x, h.z + 0.3 - this.player.z); if (d < bd) { bd = d; best = i; } });
    return best;
  }
  act() {
    const p = this.player;
    if (this.state !== 'play') return;
    if (p.hidden !== null) {
      const h = this.level.hides[p.hidden]; p.x = h.frontX; p.z = h.frontZ; p.hidden = null; p.actor.group.visible = true; this.sound.play('locker');
      this.world.hideOpen = this.level.hides.indexOf(h); this.hideClose = 0.35; return;
    }
    const i = this.nearHide();
    if (i === null) return;
    const h = this.level.hides[i];
    const witness = this.guards.filter(g => g.state === 'chase' && this.level.sees(g.x, g.z, p.x, p.z) && Math.hypot(g.x - p.x, g.z - p.z) < 7);
    p.hidden = i; p.x = h.x; p.z = h.z; p.vx = p.vz = 0; p.actor.group.visible = false;
    this.world.hideOpen = i; this.hideClose = 0.22; this.sound.play('locker'); this.done('hint_hide');
    witness.forEach(g => { g.state = 'grab'; g.path = []; });
    if (witness.length) this.ui.toast(t('seen_hiding'), 'bad');
  }
  throwPaper(at) {
    const p = this.player;
    if (this.state !== 'play' || p.hidden !== null) return;
    if (!p.paper) return;
    let dx = Math.sin(p.yaw), dz = Math.cos(p.yaw), d = 7;
    if (at) { dx = at.x - p.x; dz = at.z - p.z; d = Math.hypot(dx, dz); if (d < 0.6) return; dx /= d; dz /= d; p.yaw = Math.atan2(dx, dz); }
    d = Math.max(0.4, Math.min(d, TUNING.throwRange, this.level.ray(p.x, p.z, dx, dz, 99) - 0.35));
    p.paper--; this.done('hint_throw'); this.sound.play('throw');
    const m = new THREE.Mesh(this._ballGeo || (this._ballGeo = new THREE.IcosahedronGeometry(0.13, 0)), this._ballMat || (this._ballMat = new THREE.MeshLambertMaterial({ color: 0xffffff }))); m.castShadow = true; m.userData.shared = true; this.scene.add(m);
    this.balls.push({ mesh: m, x: p.x, z: p.z, tx: p.x + dx * d, tz: p.z + dz * d, t: 0, dur: 0.28 + d * 0.055, life: 6 });
  }
  /** Guards within r (and not separated by a long detour) come and look. */
  noise(x, z, r) {
    const L = this.level, to = L.nearestWalkable(...L.tileOf(x, z));
    let heard = 0;
    this.guards.forEach(g => {
      if (!['patrol', 'investigate', 'search'].includes(g.state)) return;
      const rr = r * g.stats.hear;
      if (Math.hypot(g.x - x, g.z - z) > rr) return;
      const way = L.path(L.nearestWalkable(...L.tileOf(g.x, g.z)), to);
      if (!way || way.length * TILE > rr * 2) return;
      this._investigate(g, x, z); heard++;
    });
    return heard;
  }
  _investigate(g, x, z) {
    if (g.state !== 'investigate') { this.sound.play('huh'); g.bubbleT = 1.4; g.waitT = 0.45; }
    g.state = 'investigate'; g.tx = x; g.tz = z; g.path = []; g.pathT = 0; g.arrived = 0;
  }
  done(h) { if (!this.save.hints[h]) { this.save.hints[h] = 1; this.hintQueue = (this.hintQueue || []).filter(k => k !== h); if (this.hintNow === h) { this.hintNow = null; this.hintT = 1; this.ui.hint(null); } } }

  // ── Simulation ──
  step(dt) {
    this.time += dt;
    if (this.state === 'play') {
      this.run.time += dt;
      this._stepPlayer(dt);
      this.guards.forEach(g => { if (this.state === 'play') this._stepGuard(g, dt); });
      this.cams.forEach(c => this._stepCam(c, dt));
      this._stepBalls(dt); this._stepPickups();
      this._stepHints(dt);
      const chase = this.guards.some(g => g.state === 'chase' || g.state === 'grab'), wary = this.guards.some(g => g.state !== 'patrol' || g.aware > 0.25);
      const want = chase ? 1 : wary ? 0.45 : 0; this.sound.tension += (want - this.sound.tension) * Math.min(1, dt * (want > this.sound.tension ? 6 : 1.2));
      this.danger = chase;
    } else if (this.state === 'won') {
      this.run.endT += dt; const p = this.player, [dx, dz] = DIRS4[this.level.exit.dir];
      if (this.run.endT < 0.9) { p.x += dx * 4.5 * dt; p.z += dz * 4.5 * dt; p.yaw = Math.atan2(dx, dz); p.actor.animate(dt, 4.5, 0.4); } else { p.yaw += angDiff(0, p.yaw) * Math.min(1, dt * 8); p.actor.animate(dt, 0); }
      if (this.run.endT > 0.5 && !this.run.horn) { this.run.horn = true; this.sound.play('horn'); }
      if (this.run.endT > 1.9) { this.state = 'report'; this.ui.report(this); }
      this.danger = false;
    } else if (this.state === 'caught') {
      this.run.endT += dt; this.player.actor.animate(dt, 0); this.guards.forEach(g => g.actor.animate(dt, 0));
      if (this.run.endT > 1.25) { this.state = 'slip'; this.ui.slip(this); }
      this.danger = false;
    } else if (this.state === 'menu') this.player.actor.animate(dt, 0);
    if (this.hideClose > 0) { this.hideClose -= dt; if (this.hideClose <= 0) this.world.hideOpen = -1; }
    this.world.update(dt, this.time, this.level.exitOpen);
    this._updateEffects(dt);
  }

  _stepPlayer(dt) {
    const p = this.player, k = this.input.keys, L = this.level;
    let ix = 0, iz = 0, analog = 1;
    if (this.input.stick) { ix = this.input.stick.x; iz = this.input.stick.y; analog = clamp(Math.hypot(ix, iz) * 1.25, 0, 1); }
    else {
      if (k.has('KeyA') || k.has('ArrowLeft')) ix--; if (k.has('KeyD') || k.has('ArrowRight')) ix++;
      if (k.has('KeyW') || k.has('ArrowUp')) iz--; if (k.has('KeyS') || k.has('ArrowDown')) iz++;
    }
    const len = Math.hypot(ix, iz), moving = len > 0.05;
    if (p.hidden !== null) {
      p.stamina = Math.min(1, p.stamina + dt * TUNING.staminaRegen / 60);
      if (moving && (this.input.moveHeld = (this.input.moveHeld || 0) + dt) > 0.35) { this.input.moveHeld = 0; this.act(); }
      if (!moving) this.input.moveHeld = 0;
      return;
    }
    p.boost = Math.max(0, p.boost - dt);
    const want = this.input.sprint || k.has('ShiftLeft') || k.has('ShiftRight');
    if (p.stamina <= 0) p.winded = true; if (p.stamina > 0.3) p.winded = false;
    const sprint = want && moving && !p.winded;
    p.stamina = clamp(p.stamina + dt * (sprint ? (p.boost ? 0 : -TUNING.staminaDrain) : TUNING.staminaRegen) / 100, 0, 1);
    const speed = (sprint ? TUNING.sprint : TUNING.walk * analog) * (p.boost ? TUNING.boostMult : 1);
    const tx = moving ? ix / len * speed : 0, tz = moving ? iz / len * speed : 0, a = 1 - Math.exp(-TUNING.accel * dt);
    p.vx += (tx - p.vx) * a; p.vz += (tz - p.vz) * a;
    const bx = p.x, bz = p.z; p.x += p.vx * dt; p.z += p.vz * dt; L.collide(p, TUNING.playerRadius);
    const real = Math.hypot(p.x - bx, p.z - bz) / dt;
    if (moving) { p.yaw += angDiff(Math.atan2(ix, iz), p.yaw) * (1 - Math.exp(-16 * dt)); this.moved = (this.moved || 0) + dt; if (this.moved > 1.2) this.done('hint_move'); }
    p.speed = real; p.sprinting = sprint && real > 3;
    p.actor.animate(dt, real, p.sprinting ? 1 : 0);
    if (real > 0.8) { p.stepT -= dt * real; if (p.stepT <= 0) { p.stepT = p.sprinting ? 1.7 : 1.45; this.sound.play(p.sprinting ? 'run' : 'step'); if (p.sprinting) this.emit(p.x, 0.08, p.z, 2, [0xe8dcc4, 0xf6efe0], { speed: 1, up: 0.8, life: 0.4, size: 0.12, grav: 2 }); } }
    if (p.sprinting) { this.done('hint_sprint'); p.noiseT -= dt; if (p.noiseT <= 0) { p.noiseT = 0.55; this.ring(p.x, p.z, TUNING.sprintNoise, 0xffffff, 0.6); this.noise(p.x, p.z, TUNING.sprintNoise); } } else p.noiseT = 0.15;
    // Exit
    const e = L.exit, d = Math.hypot(p.x - e.door.x, p.z - e.door.z);
    if (L.exitOpen) { if (L.cell(...L.tileOf(p.x, p.z)) === '*') this._win(); }
    else if (d < 1.1) { if (!this.exitNag) { const n = L.keys.length - this.run.keys; this.exitNag = true; this.sound.play('deny'); this.ui.toast(n === 1 ? t('exit_locked_1') : t('exit_locked', { n }), 'bad'); } } else if (d > 2) this.exitNag = false;
  }

  _stepPickups() {
    const p = this.player;
    if (p.hidden !== null) return;
    this.pickups = this.pickups.filter(k => {
      if (Math.hypot(k.x - p.x, k.z - p.z) > (k.type === 'coin' ? 0.8 : 0.95)) return true;
      this.scene.remove(k.mesh);
      const col = { coin: [0xffc21a, 0xffe58a], key: [0xffc21a, 0xffffff], paper: [0xffffff], drink: [0x4fb7f0, 0xffffff], pass: [0xffd84f, 0xffffff] }[k.type];
      this.emit(k.x, 0.7, k.z, k.type === 'coin' ? 6 : 16, col, { speed: 3.4, up: 3, life: 0.55, size: 0.09 });
      if (k.type === 'coin') { this.run.coins++; this.sound.play('coin'); this.ui.bump('coins'); }
      if (k.type === 'key') {
        this.run.keys++; this.done('hint_key'); this.sound.play('key'); this.ui.bump('keys');
        const b = this.level.keys.length;
        if (this.run.keys === b) { this.level.exitOpen = true; this.world.setExitSign(true); this.sound.play('unlock'); this.ui.toast(t('hint_exit'), 'good'); }
        else this.ui.toast(t('got_key', { a: this.run.keys, b }));
      }
      if (k.type === 'paper') { p.paper += 3; this.sound.play('item'); this.ui.toast(t('got_paper') + ' +3'); }
      if (k.type === 'drink') { p.boost = TUNING.boostTime; p.stamina = 1; this.sound.play('item'); this.ui.toast(t('got_drink')); }
      if (k.type === 'pass') { p.pass++; this.sound.play('item'); this.ui.toast(t('got_pass')); }
      return false;
    });
  }
  _stepBalls(dt) {
    this.balls = this.balls.filter(b => {
      if (b.t < 1) {
        b.t = Math.min(1, b.t + dt / b.dur);
        const x = b.x + (b.tx - b.x) * b.t, z = b.z + (b.tz - b.z) * b.t;
        b.mesh.position.set(x, 0.12 + 0.8 * (1 - b.t) + Math.sin(b.t * Math.PI) * 1.3, z); b.mesh.rotation.x += dt * 14; b.mesh.rotation.z += dt * 9;
        if (b.t === 1) { this.sound.play('land'); this.ring(b.tx, b.tz, TUNING.throwNoise * 0.6, 0xffc21a, 0.7); this.noise(b.tx, b.tz, TUNING.throwNoise); }
      } else { b.life -= dt; if (b.life <= 0) { this.scene.remove(b.mesh); return false; } }
      return true;
    });
  }

  /** How strongly a watcher notices the player this instant (0 = not at all). */
  _visibility(w, fov, range) {
    const p = this.player;
    if (p.hidden !== null) return 0;
    const dx = p.x - w.x, dz = p.z - w.z, d = Math.hypot(dx, dz);
    if (d > range) return 0;
    const near = d < 1.3;
    if (!near && Math.abs(angDiff(Math.atan2(dx, dz), w.yaw)) > fov * Math.PI / 360 + 0.04) return 0;
    if (!this.level.sees(w.x, w.z, p.x, p.z)) return 0;
    return near ? 3.5 : 1.15 + 2.3 * (1 - d / range);
  }

  _stepGuard(g, dt) {
    const L = this.level, p = this.player, S = g.stats, react = (this.level.def.react || 1) * S.react;
    g.bubbleT = Math.max(0, g.bubbleT - dt);
    const vis = g.state === 'stunned' ? 0 : this._visibility(g, S.fov, g.state === 'chase' ? S.range * 1.35 : S.range);
    if (vis > 0) { g.aware = Math.min(1, g.aware + vis * react * dt * (g.state === 'search' || g.state === 'investigate' ? 1.5 : 1)); g.lastX = p.x; g.lastZ = p.z; g.lostT = 0; }
    else { g.aware = Math.max(0, g.aware - dt * 0.55); g.lostT += dt; }
    if (g.aware >= 1 && !['chase', 'grab', 'stunned'].includes(g.state)) this._chase(g);
    const dist = Math.hypot(p.x - g.x, p.z - g.z);
    let target = null, speed = 0, face = null;
    switch (g.state) {
      case 'patrol': {
        if (g.aware > 0.3 && vis > 0) { face = Math.atan2(p.x - g.x, p.z - g.z); if (!g.noticed) { g.noticed = true; g.bubbleT = 1; this.sound.play('huh'); } break; }
        if (g.aware < 0.1) g.noticed = false;
        const c = L.center(...g.route[g.ri]);
        if (Math.hypot(c.x - g.x, c.z - g.z) > 0.3) { target = c; speed = S.walk; break; }
        g.waitT -= dt;
        if (g.look) { face = g.look[g.li]; if (g.waitT <= 0) { g.li = (g.li + 1) % g.look.length; g.waitT = g.wait; } }
        else if (g.waitT <= 0) { g.ri = (g.ri + 1) % g.route.length; g.waitT = g.wait; g.path = []; }
        else face = g.yaw + Math.sin(this.time * 3) * 0.02;
        break;
      }
      case 'investigate':
        if (g.waitT > 0) { g.waitT -= dt; face = Math.atan2(g.tx - g.x, g.tz - g.z); break; }
        if (Math.hypot(g.tx - g.x, g.tz - g.z) > 1.0 && g.arrived === 0 && !g.noWay) { target = { x: g.tx, z: g.tz }; speed = S.walk * 1.35; break; }
        if (!g.arrived) g.baseYaw = g.yaw;
        g.arrived += dt; face = g.baseYaw + Math.sin(g.arrived * 2.2) * 1.3;
        if (g.arrived > 2.8) this._calm(g);
        break;
      case 'chase':
        g.bubbleT = 0.2; this.run.chased = true;
        if (g.lostT < 0.7 && p.hidden === null) { g.lastX = p.x; g.lastZ = p.z; }
        target = { x: g.lastX, z: g.lastZ }; speed = S.chase;
        if (g.lostT > S.lose || (g.lostT > 0.7 && Math.hypot(g.lastX - g.x, g.lastZ - g.z) < 0.6)) { g.state = 'search'; g.searchT = 0; g.path = []; g.baseYaw = g.yaw; g.aware = 0.5; }
        break;
      case 'search':
        g.searchT += dt; g.bubbleT = 0.2;
        if (Math.hypot(g.lastX - g.x, g.lastZ - g.z) > 0.8 && g.searchT < 4 && !g.noWay) { target = { x: g.lastX, z: g.lastZ }; speed = S.walk * 1.7; g.baseYaw = g.yaw; }
        else { g.lookT = (g.lookT || 0) + dt; face = g.baseYaw + Math.sin(g.lookT * 2.4) * 1.5; if (g.lookT > 2.6) { g.lookT = 0; this._calm(g); } }
        break;
      case 'grab': {
        g.bubbleT = 0.2; this.run.chased = true;
        if (p.hidden === null) { this._chase(g); break; }
        const h = L.hides[p.hidden]; target = { x: h.frontX, z: h.frontZ }; speed = S.chase;
        if (Math.hypot(h.frontX - g.x, h.frontZ - g.z) < 0.7) { this.act(); this._touch(g, 'reason_hide'); return; }
        break;
      }
      case 'stunned': g.stunT -= dt; face = g.yaw; if (g.stunT <= 0) this._calm(g); break;
    }
    g.speed += ((target ? speed : 0) - g.speed) * Math.min(1, dt * 9);
    if (target) this._walk(g, target, g.speed, dt);
    else if (face !== null) g.yaw += angDiff(face, g.yaw) * (1 - Math.exp(-5 * dt));
    g.actor.pose = g.state === 'chase' ? 'reach' : 'normal';
    g.actor.animate(dt, target ? g.speed : 0, g.state === 'chase' ? 0.8 : 0);
    if (dist < TUNING.catchDist && p.hidden === null && g.state !== 'stunned' && L.sees(g.x, g.z, p.x, p.z)) this._touch(g, g.camCall ? 'reason_cam' : p.sprinting ? 'reason_run' : 'reason_seen');
  }
  _chase(g) {
    g.state = 'chase'; g.aware = 1; g.lostT = 0; g.path = []; g.noWay = false; g.noticed = true;
    g.lastX = this.player.x; g.lastZ = this.player.z;
    this.sound.play('alert'); this.run.chased = true; this.ui.flash();
    this.done('hint_cone');
  }
  _calm(g) { g.state = 'patrol'; g.aware = 0; g.path = []; g.waitT = 0.3; g.noWay = false; g.camCall = false; }
  _touch(g, reason) {
    const p = this.player;
    if (p.pass > 0) {
      p.pass--; this.sound.play('pass'); this.ui.toast(t('used_pass'), 'good'); this.done('hint_pass');
      this.guards.forEach(q => { if (Math.hypot(q.x - p.x, q.z - p.z) < 6) { q.state = 'stunned'; q.stunT = 3.5; q.aware = 0; q.bubbleT = 0; } });
      this.emit(p.x, 1.2, p.z, 24, [0xffd84f, 0xffffff], { speed: 4, up: 3.5, life: 0.8, size: 0.12, flat: true });
      return;
    }
    this._caught(g, reason);
  }
  /** Follow the tile path but cut straight across open floor. */
  _walk(g, to, speed, dt) {
    const L = this.level;
    let aim = to;
    g.pathT -= dt;
    if (!g.path.length || g.pathT <= 0) {
      g.pathT = g.state === 'chase' ? 0.25 : 0.6;
      if (L.clearWalk(g.x, g.z, to.x, to.z)) g.path = [to];
      else {
        const a = L.nearestWalkable(...L.tileOf(g.x, g.z)), b = L.nearestWalkable(...L.tileOf(to.x, to.z)), way = L.path(a, b);
        g.noWay = !way; g.path = way ? [a, ...way].map(q => L.center(...q)) : [];
        while (g.path.length > 1 && L.clearWalk(g.x, g.z, g.path[1].x, g.path[1].z)) g.path.shift();
      }
    }
    if (!g.path.length) return;
    aim = g.path[0];
    let dx = aim.x - g.x, dz = aim.z - g.z, d = Math.hypot(dx, dz);
    if (d < 0.22 && g.path.length > 1) { g.path.shift(); aim = g.path[0]; dx = aim.x - g.x; dz = aim.z - g.z; d = Math.hypot(dx, dz); }
    if (d < 0.02) return;
    const m = Math.min(d, speed * dt);
    g.x += dx / d * m; g.z += dz / d * m; L.collide(g, 0.33);
    g.yaw += angDiff(Math.atan2(dx, dz), g.yaw) * (1 - Math.exp(-(g.state === 'chase' ? 12 : 6) * dt));
  }

  _stepCam(c, dt) {
    c.yaw = c.base + Math.sin(this.time * 0.8 + c.ph) * c.sweep; c.cool = Math.max(0, c.cool - dt);
    const v = this._visibility(c, c.fov, c.range);
    c.aware = clamp(c.aware + (v ? 1.5 * (this.level.def.react || 1) : -0.7) * dt, 0, 1);
    if (c.aware >= 1 && !c.cool) {
      c.cool = 4; this.sound.play('alert'); this.ring(this.player.x, this.player.z, 5, 0xe2493b, 0.8);
      const near = this.guards.filter(g => ['patrol', 'investigate', 'search'].includes(g.state)).sort((a, b) => Math.hypot(a.x - this.player.x, a.z - this.player.z) - Math.hypot(b.x - this.player.x, b.z - this.player.z))[0];
      if (near) { this._investigate(near, this.player.x, this.player.z); near.camCall = true; near.waitT = 0.2; }
    }
  }
  _stepHints(dt) {
    this.hintT -= dt;
    if (this.hintT > 0 || !this.hintQueue) return;
    if (this.hintNow) { this.done(this.hintNow); this.store(); return; }
    this.hintNow = this.hintQueue[0] || null;
    this.ui.hint(this.hintNow ? this.hintText(this.hintNow) : null);
    this.hintT = 7;
    if (!this.hintNow) this.hintQueue = null;
  }

  // ── Presentation ──
  _draw(dt) {
    const p = this.player, live = this.state !== 'menu';
    p.actor.group.position.set(p.x, 0, p.z); p.actor.group.rotation.y = p.yaw + (this.state === 'menu' ? this.menuYaw || 0 : 0);
    if (live) {
      this.guards.forEach(g => {
        g.actor.group.position.set(g.x, 0, g.z); g.actor.group.rotation.y = g.yaw;
        const hot = g.state === 'chase' || g.state === 'grab', warm = g.aware > 0.05 || g.state === 'investigate' || g.state === 'search';
        g.cone.visible = g.state !== 'stunned' && ['play', 'paused'].includes(this.state);
        if (g.cone.visible) this._drawCone(g.cone, g.x, g.z, g.yaw, g.stats.fov, g.stats.range, hot ? 0xff3524 : warm ? mixHex(0xffa21f, 0xff5a24, g.aware) : (this.theme.night ? 0xffe9a0 : 0xffd23a), hot ? 0.62 : warm ? 0.6 : 0.5);
        g.bubble.visible = g.bubbleT > 0;
        if (g.bubble.visible) { g.bubble.material.map = hot ? this.bubbleTex.alert : this.bubbleTex.ask; const s = 0.95 + 0.08 * Math.sin(this.time * 14); g.bubble.scale.set(s, s, 1); g.bubble.position.set(g.x, g.actor.height + 0.95, g.z); }
      });
      this.cams.forEach(c => { c.mesh.rotation.set(0.35, c.yaw, 0, 'YXZ'); this._drawCone(c.cone, c.x, c.z, c.yaw, c.fov, c.range, c.aware > 0.05 || c.cool ? 0xff3524 : 0x3fb6ff, 0.5); });
    }
    this.pickups.forEach(k => { k.body.position.y = (k.type === 'coin' ? 0.45 : 0.75) + Math.sin(this.time * 2.6 + k.ph) * 0.07; k.body.rotation.y = this.time * (k.type === 'coin' ? 2.6 : 1.5) + k.ph; });
    this._camera(dt);
    const sx = Math.round(this.camAt.x / 0.5) * 0.5, sz = Math.round(this.camAt.z / 0.5) * 0.5, d = this.theme.sunDir;
    this.sun.target.position.set(sx, 0, sz); this.sun.position.set(sx + d[0] * 1.6, d[1] * 1.6, sz + d[2] * 1.6);
    this.lamp.position.set(p.x, 2.2, p.z + 0.6);
    this.renderer.render(this.scene, this.camera);
    if (live) this.ui.frame(this);
  }
  _camera(dt) {
    const p = this.player, C = this.camera, want = this._cw || (this._cw = new THREE.Vector3()), at = this._ca || (this._ca = new THREE.Vector3()), narrow = this.vw / this.vh;
    let fov = 32, cut = 0.13;
    if (this.state === 'menu') {
      const s = this.menuSpot, w = this.ui.screen === 'wardrobe', land = narrow > 1;
      // Shift the character next to the menu panel
      const off = land ? (w ? 1.15 : -1.2) * Math.min(1.3, narrow / 1.7) : 0;
      fov = 26; cut = 9;
      at.set(s.x + off, land ? 1.02 : (w ? 0.25 : 0.55), s.z); want.set(s.x + off * 0.8, 1.7, s.z + (land ? 6.4 : 9));
    } else {
      const dist = clamp(17.5 * Math.pow(1.6 / narrow, 0.42), 15.5, 27), pitch = 0.98, end = this.state === 'caught' || this.state === 'slip' || this.state === 'won' || this.state === 'report';
      const zoom = end ? 0.66 : 1, L = this.level, lx = clamp((p.vx || 0) * 0.28, -1.7, 1.7), lz = clamp((p.vz || 0) * 0.28, -1.5, 1.5);
      at.set(p.x + (end ? 0 : lx), 0.6, p.z + (end ? 0 : lz));
      want.set(at.x, 0.6 + Math.sin(pitch) * dist * zoom, at.z + Math.cos(pitch) * dist * zoom);
    }
    const k = this.camSnap ? 1 : 1 - Math.exp(-(this.state === 'play' ? 5 : 3.2) * dt); this.camSnap = false;
    this.camPos.lerp(want, k); this.camAt.lerp(at, k);
    C.position.copy(this.camPos);
    if (this.shake > 0) { this.shake -= dt; C.position.x += (Math.random() - 0.5) * this.shake * 0.8; C.position.y += (Math.random() - 0.5) * this.shake * 0.8; }
    C.lookAt(this.camAt);
    if (C.fov !== fov) { C.fov = fov; C.updateProjectionMatrix(); }
    C.updateMatrixWorld();
    const v = this._v || (this._v = new THREE.Vector3()); v.set(p.x, 0.75, p.z);
    const depth = -v.clone().applyMatrix4(C.matrixWorldInverse).z; v.project(C);
    MATS.cut.uCutPos.value.set(v.x / 2 + 0.5, v.y / 2 + 0.5, this.state === 'menu' ? depth - 1.6 : p.hidden !== null ? 0 : depth - 0.55); MATS.cut.uCutR.value = cut;
  }
  /** Drops resolution, then shadows, on slow machines. */
  _adapt(ms) {
    if (this.state !== 'play' || document.hidden || ms > 400) return;
    this.perf = this.perf || { n: 0, sum: 0 }; this.perf.n++; this.perf.sum += ms;
    if (this.perf.n < 90) return;
    const avg = this.perf.sum / this.perf.n; this.perf = null;
    if (avg < 23) return;
    if (this.ratio > 1) { this.ratio = Math.max(1, this.ratio - 0.5); this._resize(); }
    else if (this.sun.shadow.mapSize.x > 1024) { this.sun.shadow.mapSize.set(1024, 1024); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    else if (this.ratio > 0.75 && avg > 28) { this.ratio = 0.75; this._resize(); }
    else if (this.sun.castShadow && avg > 32) this.sun.castShadow = false;
  }
  _frame(now) {
    requestAnimationFrame(n => this._frame(n));
    const ms = now - (this.last || now); this.last = now;
    this._adapt(ms);
    if (this.state === 'paused' || Portal.adActive) { if (this.dirty) return; this.dirty = true; this._draw(0); return; }
    this.dirty = false;
    let dt = Math.min(ms / 1000, 0.1);
    while (dt > 1e-5) { const h = Math.min(dt, 1 / 60); this.step(h); dt -= h; }
    this._draw(Math.min(ms / 1000, 0.1));
  }
}
