/**
 * SCHOOL ESCAPE 3D — game.js (v4 — Schul-Architektur Refactoring)
 *
 * REFACTORING:
 *  - Grid-Maze → Modular Room System (SchoolBuilder)
 *  - H-Layout Architektur mit Flur, Klassenzimmern, Lehrerzimmer
 *  - Spring-Arm Kamera mit Raycaster-Wandkollision
 *  - Prozedurale Texturen (Ziegel, Holz, Boden)
 *  - KI-Waypoint Patrouillen-System
 *  - Atmosphärische Beleuchtung (PointLights + flackernde SpotLights)
 *  - Physikbasierte Steuerung (Acceleration/Friction)
 */

'use strict';

// ═══════════════════════════════════════════════════════════════
//  CRAZYGAMES SDK  (v3 — init() mit Timeout-Absicherung)
// ═══════════════════════════════════════════════════════════════
const CG = {
  _sdk: null, _ready: false,

  init() {
    return new Promise(resolve => {
      const bail = setTimeout(() => {
        console.warn('[CG] SDK init timeout — continuing without SDK');
        resolve();
      }, 3000);

      const run = async () => {
        try {
          if (!window.CrazyGames?.SDK) { clearTimeout(bail); resolve(); return; }
          CG._sdk = window.CrazyGames.SDK;
          await CG._sdk.init();
          CG._ready = true;
        } catch (e) {
          console.warn('[CG] SDK init Fehler:', e);
        }
        clearTimeout(bail);
        resolve();
      };

      if (typeof window.CrazyGames !== 'undefined') {
        run();
      } else {
        window.addEventListener('load', run, { once: true });
      }
    });
  },

  loadingStart()  { try { (CG._sdk?.game?.loadingStart || CG._sdk?.game?.sdkGameLoadingStart)?.call(CG._sdk.game); } catch (e) { } },
  loadingStop()   { try { (CG._sdk?.game?.loadingStop || CG._sdk?.game?.sdkGameLoadingStop)?.call(CG._sdk.game); } catch (e) { } },
  gameplayStart() { try { CG._sdk?.game.gameplayStart();       } catch (e) { } },
  gameplayStop()  { try { CG._sdk?.game.gameplayStop();        } catch (e) { } },
  happytime()     { try { CG._sdk?.game.happytime();           } catch (e) { } },

  isMuted() {
    try { return CG._ready ? CG._sdk.game.settings?.muteAudio === true : false; }
    catch (e) { return false; }
  },

  addSettingsChangeListener(cb) {
    try {
      if (!CG._ready) return () => { };
      CG._sdk.game.addSettingsChangeListener(cb);
      return () => { try { CG._sdk.game.removeSettingsChangeListener(cb); } catch (e) { } };
    } catch (e) { return () => { }; }
  },

  requestAd(type) {
    return new Promise(resolve => {
      const bail = setTimeout(() => resolve('timeout'), 5000);
      const done = r => { clearTimeout(bail); resolve(r); };
      if (!CG._ready) { done('skipped'); return; }
      try {
        CG._sdk.ad.requestAd(type, {
          adStarted:  () => { },
          adFinished: () => done('finished'),
          adError:    err => { console.warn('[CG] Ad-Fehler:', err); done('error'); },
        });
      } catch (e) { done('error'); }
    });
  },
};

// ═══════════════════════════════════════════════════════════════
//  AUDIO ENGINE
// ═══════════════════════════════════════════════════════════════
class AudioEngine {
  constructor() { this.ctx = null; this.enabled = true; this.muted = false; }

  init() {
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); }
    catch (e) { this.enabled = false; }
  }
  resume() { if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => { }); }
  setMuted(v) { this.muted = !!v; }

  _tone(freq, type, dur, vol = 0.18) {
    if (!this.enabled || !this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.connect(gain); gain.connect(this.ctx.destination);
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.start(t); osc.stop(t + dur + 0.01);
  }

  jump() { this._tone(420, 'sine', 0.1, 0.12); setTimeout(() => this._tone(600, 'sine', 0.1, 0.1), 55); }
  caught() { [200, 160, 120].forEach((f, i) => setTimeout(() => this._tone(f, 'sawtooth', 0.35, 0.22), i * 90)); }
  win() { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this._tone(f, 'sine', 0.22, 0.15), i * 100)); }
  pickup() { this._tone(880, 'sine', 0.06, 0.15); setTimeout(() => this._tone(1100, 'sine', 0.1, 0.12), 40); }
  pop() { this._tone(750, 'sine', 0.06, 0.12); }
  alarm() { this._tone(660, 'square', 0.055, 0.07); }
  rankUp() { [350, 500, 700, 900, 1100].forEach((f, i) => setTimeout(() => this._tone(f, 'sine', 0.18, 0.14), i * 75)); }

  step(volume = 0.08) {
    if (!this.enabled || !this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.05, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.max(0, 1 - i / data.length * 3);
    }
    const src = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 300;
    filter.Q.value = 2;
    src.buffer = buffer;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    gain.gain.setValueAtTime(volume, t);
    src.start(t);
  }

  bell() {
    if (!this.enabled || !this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    [880, 1108, 1320].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.15, t + i * 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.04 + 1.2);
      osc.start(t + i * 0.04);
      osc.stop(t + i * 0.04 + 1.3);
    });
  }

  locker() { this._tone(180 + Math.random() * 60, 'sawtooth', 0.18, 0.12); }
}

// ═══════════════════════════════════════════════════════════════
//  PARTIKEL
// ═══════════════════════════════════════════════════════════════
class ParticleSystem {
  constructor(scene) {
    this.scene = scene;
    this.pool = [];
    this.dustGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
    this.dustMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, transparent: true, opacity: 0.8, roughness: 1 });
    this.confettiGeo = new THREE.PlaneGeometry(0.28, 0.28);
    this.pickupGeo = new THREE.OctahedronGeometry(0.22);
  }

  _emit(geo, mat, pos, opts = {}) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);
    if (opts.rotX) mesh.rotation.x = Math.random() * Math.PI;
    if (opts.rotY) mesh.rotation.y = Math.random() * Math.PI;
    this.scene.add(mesh);
    this.pool.push({
      mesh,
      life: opts.life ?? 1.0,
      decay: opts.decay ?? (1.2 + Math.random()),
      vy: opts.vy ?? (0.4 + Math.random() * 0.8),
      vx: opts.vx ?? ((Math.random() - 0.5) * 2),
      vz: opts.vz ?? ((Math.random() - 0.5) * 2),
      rx: opts.rx ?? 0,
      ry: opts.ry ?? 0,
      scaleByLife: opts.scaleByLife ?? false,
      ownMat: opts.ownMat ?? false,
    });
  }

  spawnDust(x, z) {
    const pos = new THREE.Vector3(x + (Math.random() - 0.5) * 0.4, 0.12, z + (Math.random() - 0.5) * 0.4);
    this._emit(this.dustGeo, this.dustMat, pos, { scaleByLife: true, rotX: true });
  }

  spawnConfetti(x, y, z, n = 50) {
    const cols = [0xff5e7e, 0x40a9ff, 0x3ae2ce, 0xffcf40, 0xaa00ff, 0x00e676];
    for (let i = 0; i < n; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: cols[i % cols.length], side: THREE.DoubleSide });
      this._emit(this.confettiGeo, mat, new THREE.Vector3(x, y, z), {
        life: 2.2, decay: 0.4 + Math.random() * 0.5,
        vy: 2 + Math.random() * 3,
        vx: (Math.random() - 0.5) * 5,
        vz: (Math.random() - 0.5) * 5,
        rx: 6 + Math.random() * 8, ry: 6 + Math.random() * 8, ownMat: true,
      });
    }
  }

  spawnPickupBurst(x, y, z, color) {
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.MeshBasicMaterial({ color });
      this._emit(this.pickupGeo, mat, new THREE.Vector3(x, y, z), {
        life: 0.7, decay: 1.4 + Math.random(),
        vy: 1.5 + Math.random() * 2,
        vx: (Math.random() - 0.5) * 4,
        vz: (Math.random() - 0.5) * 4,
        rx: 8, ry: 8, ownMat: true,
      });
    }
  }

  update(dt) {
    // FIX: Throttle particle updates to reduce traffic
    const maxParticles = 150;
    if (this.pool.length > maxParticles) {
      // Remove oldest particles
      const toRemove = this.pool.length - maxParticles;
      for (let i = 0; i < toRemove; i++) {
        const p = this.pool[i];
        this.scene.remove(p.mesh);
        if (p.ownMat) p.mesh.material.dispose();
      }
      this.pool.splice(0, toRemove);
    }
    
    for (let i = this.pool.length - 1; i >= 0; i--) {
      const p = this.pool[i];
      p.life -= p.decay * dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        if (p.ownMat) p.mesh.material.dispose();
        this.pool.splice(i, 1);
        continue;
      }
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.vy -= 5 * dt;
      if (p.rx) { p.mesh.rotation.x += p.rx * dt; p.mesh.rotation.y += p.ry * dt; }
      if (p.scaleByLife) p.mesh.scale.setScalar(Math.max(0, p.life));
    }
  }
}

// ═══════════════════════════════════════════════════════════════
//  KONFIGURATION & KONSTANTEN
// ═══════════════════════════════════════════════════════════════
const CONFIG = {
  TILE: 2,
  PLAYER_SPEED: 7.5,
  PLAYER_ACCEL: 18,
  PLAYER_FRICTION: 8,
  TEACHER_SPEED: 4.6,
  STUDENT_SPEED: 3.5,
  SPRINT_MULT: 1.6,
  STAMINA_MAX: 100,
  STAMINA_DRAIN: 38,
  STAMINA_REGEN: 22,
  WALL_HEIGHT: 3.2,
  VICTORY_LEVEL: 12,
  ROOM_HEIGHT: 3.5,
};

// ═══════════════════════════════════════════════════════════════
//  RAUM-TYPEN (Room-based System)
// ═══════════════════════════════════════════════════════════════
const ROOM_TYPES = {
  HALLWAY: 'hallway',
  CLASSROOM: 'classroom',
  TEACHER_ROOM: 'teacher_room',
  RESTROOM: 'restroom',
  EXIT: 'exit',
  GYM: 'gym',
  LIBRARY: 'library',
  CAFETERIA: 'cafeteria',
  OFFICE: 'office',
};

// ═══════════════════════════════════════════════════════════════
//  LEVEL LAYOUT TYPEN
// ═══════════════════════════════════════════════════════════════
const LEVEL_LAYOUTS = {
  LAYOUT_1: 'layout_1', // Einfaches H-Layout (Level 1)
  LAYOUT_2: 'layout_2', // Erweitertes H-Layout (Level 2-3)
  LAYOUT_3: 'layout_3', // Doppelter Flur (Level 4-5)
  LAYOUT_4: 'layout_4', // U-Form (Level 6-7)
  LAYOUT_5: 'layout_5', // Komplex mit Nebenräumen (Level 8+)
};

function getLevelLayout(level) {
  if (level <= 1) return LEVEL_LAYOUTS.LAYOUT_1;
  if (level <= 3) return LEVEL_LAYOUTS.LAYOUT_2;
  if (level <= 5) return LEVEL_LAYOUTS.LAYOUT_3;
  if (level <= 7) return LEVEL_LAYOUTS.LAYOUT_4;
  return LEVEL_LAYOUTS.LAYOUT_5;
}

// ═══════════════════════════════════════════════════════════════
//  RAUM-KLASSE
// ═══════════════════════════════════════════════════════════════
class Room {
  constructor(config) {
    this.type = config.type;
    this.x = config.x || 0;
    this.z = config.z || 0;
    this.width = config.width || 6;
    this.depth = config.depth || 6;
    this.rotation = config.rotation || 0;
    this.walls = [];
    this.doors = config.doors || [];
    this.waypoints = config.waypoints || [];
    this.lights = config.lights || [];
    this.hidingSpots = config.hidingSpots || [];
    this.posterTexture = config.posterTexture || null;
  }

  getWorldCorners() {
    const hw = this.width / 2;
    const hd = this.depth / 2;
    const cos = Math.cos(this.rotation);
    const sin = Math.sin(this.rotation);
    return [
      this._rotatePoint(this.x - hw, this.z - hd, cos, sin),
      this._rotatePoint(this.x + hw, this.z - hd, cos, sin),
      this._rotatePoint(this.x + hw, this.z + hd, cos, sin),
      this._rotatePoint(this.x - hw, this.z + hd, cos, sin),
    ];
  }

  _rotatePoint(px, pz, cos, sin) {
    return {
      x: px * cos - pz * sin,
      z: px * sin + pz * cos,
    };
  }
}

// ═══════════════════════════════════════════════════════════════
//  SCHOOL BUILDER (Modulare Schul-Architektur)
// ═══════════════════════════════════════════════════════════════
class SchoolBuilder {
  constructor(scene) {
    this.scene = scene;
    this.rooms = [];
    this.waypoints = [];
    this.hidingSpots = [];
  }

  buildHLayout(level = 1) {
    this.rooms = [];
    this.waypoints = [];
    this.hidingSpots = [];

    const layoutType = getLevelLayout(level);
    console.log('[SchoolBuilder] Building layout:', layoutType, 'for level', level);

    // Wähle das passende Layout basierend auf dem Level
    switch(layoutType) {
      case LEVEL_LAYOUTS.LAYOUT_1:
        return this._buildLayout1(level);
      case LEVEL_LAYOUTS.LAYOUT_2:
        return this._buildLayout2(level);
      case LEVEL_LAYOUTS.LAYOUT_3:
        return this._buildLayout3(level);
      case LEVEL_LAYOUTS.LAYOUT_4:
        return this._buildLayout4(level);
      case LEVEL_LAYOUTS.LAYOUT_5:
        return this._buildLayout5(level);
      default:
        return this._buildLayout1(level);
    }
  }

  // Layout 1: Einfaches H-Layout (Level 1)
  _buildLayout1(level) {
    const step = 12;
    const classStartZ = -16;
    const classZs = [classStartZ, classStartZ + step];
    const restroomZ = classStartZ + step * 2 + 2;
    const teacherRoomZ = restroomZ + 10;
    const exitRoomZ = classStartZ - 8;

    const hallwayZ = (exitRoomZ + teacherRoomZ) / 2;
    const hallwayDepth = teacherRoomZ - exitRoomZ + 14;

    // Hauptflur - zentriert bei 0 für einfachere Türberechnung
    const waypoints = [];
    for (let z = exitRoomZ + 4; z <= teacherRoomZ + 4; z += 6) {
      waypoints.push({ x: 0, z });
    }

    // Wichtig: offset ist RELATIV zur Flur-Mitte (hallwayZ)
    const mainHallway = new Room({
      type: ROOM_TYPES.HALLWAY,
      x: 0, z: 0, // Flur bei z=0 zentriert
      width: 5, depth: hallwayDepth,
      doors: [
        ...classZs.map(z => ({ side: 'left', offset: z, width: 2.2 })),
        ...classZs.map(z => ({ side: 'right', offset: z, width: 2.2 })),
        { side: 'right', offset: restroomZ, width: 2.0 },
      ],
      waypoints: waypoints,
    });
    this.rooms.push(mainHallway);

    // Linke Klassenzimmer - Türen zeigen zum Flur bei z=0
    classZs.forEach(z => {
      this.rooms.push(new Room({
        type: ROOM_TYPES.CLASSROOM,
        x: -8, z,
        width: 10, depth: 8,
        doors: [{ side: 'right', offset: 0, width: 2.2 }], // Tür an der Vorderseite (zum Flur)
        waypoints: [{ x: -8, z }, { x: -10, z }],
        hidingSpots: [
          { x: -11, z: z + 0.8, type: 'locker' },
          { x: -11, z: z - 0.9, type: 'locker' },
        ],
      }));
    });

    // Rechte Klassenzimmer
    classZs.forEach(z => {
      this.rooms.push(new Room({
        type: ROOM_TYPES.CLASSROOM,
        x: 8, z,
        width: 10, depth: 8,
        doors: [{ side: 'left', offset: 0, width: 2.2 }],
        waypoints: [{ x: 8, z }, { x: 10, z }],
        hidingSpots: [
          { x: 11, z: z + 0.8, type: 'locker' },
          { x: 11, z: z - 0.9, type: 'locker' },
        ],
      }));
    });

    // Lehrerzimmer
    this.rooms.push(new Room({
      type: ROOM_TYPES.TEACHER_ROOM,
      x: 0, z: teacherRoomZ,
      width: 14, depth: 8,
      doors: [{ side: 'front', offset: 0, width: 2.2 }],
      waypoints: [{ x: 0, z: teacherRoomZ - 2 }, { x: -5, z: teacherRoomZ }, { x: 5, z: teacherRoomZ }],
      hidingSpots: [
        { x: -6, z: teacherRoomZ + 1.2, type: 'locker' },
        { x: 6, z: teacherRoomZ + 1.2, type: 'locker' },
      ],
    }));

    // Toiletten
    this.rooms.push(new Room({
      type: ROOM_TYPES.RESTROOM,
      x: 4, z: restroomZ,
      width: 4, depth: 4,
      doors: [{ side: 'left', offset: 0, width: 2.0 }],
      waypoints: [{ x: 4.5, z: restroomZ }],
      hidingSpots: [
        { x: 2.8, z: restroomZ - 1.0, type: 'cubicle' },
        { x: 2.8, z: restroomZ + 1.0, type: 'cubicle' },
      ],
    }));

    // Ausgang
    this.rooms.push(new Room({
      type: ROOM_TYPES.EXIT,
      x: 0, z: exitRoomZ,
      width: 5, depth: 3,
      doors: [{ side: 'back', offset: 0, width: 2.5 }],
      waypoints: [{ x: 0, z: exitRoomZ + 1.2 }],
    }));

    // Sammle Waypoints und HidingSpots
    this.waypoints = [...mainHallway.waypoints, ...this.rooms.filter(r => r.type === ROOM_TYPES.CLASSROOM).flatMap(r => r.waypoints)];
    this.rooms.forEach(r => this.hidingSpots.push(...r.hidingSpots));

    return this.rooms;
  }

  // Layout 2: Erweitertes H-Layout (Level 2-3)
  _buildLayout2(level) {
    const step = 14;
    const classStartZ = -20;
    const classZs = [classStartZ, classStartZ + step, classStartZ + step * 2];
    const restroomZ = classStartZ + step * 3 + 2;
    const teacherRoomZ = restroomZ + 12;
    const exitRoomZ = classStartZ - 10;

    const hallwayZ = 0; // Flur immer bei z=0 zentriert
    const hallwayDepth = teacherRoomZ - exitRoomZ + 16;

    const waypoints = [];
    for (let z = exitRoomZ + 4; z <= teacherRoomZ + 4; z += 6) {
      waypoints.push({ x: 0, z });
    }

    const mainHallway = new Room({
      type: ROOM_TYPES.HALLWAY,
      x: 0, z: 0, // Flur bei z=0 zentriert
      width: 6, depth: hallwayDepth,
      doors: [
        ...classZs.map(z => ({ side: 'left', offset: z, width: 2.4 })),
        ...classZs.map(z => ({ side: 'right', offset: z, width: 2.4 })),
        { side: 'right', offset: restroomZ, width: 2.2 },
      ],
      waypoints: waypoints,
    });
    this.rooms.push(mainHallway);

    // Linke Klassenzimmer (3 statt 2)
    classZs.forEach(z => {
      this.rooms.push(new Room({
        type: ROOM_TYPES.CLASSROOM,
        x: -9, z,
        width: 12, depth: 9,
        doors: [{ side: 'right', offset: 0, width: 2.4 }],
        waypoints: [{ x: -9, z }, { x: -12, z }],
        hidingSpots: [
          { x: -13, z: z + 1.0, type: 'locker' },
          { x: -13, z: z - 1.1, type: 'locker' },
        ],
      }));
    });

    // Rechte Klassenzimmer
    classZs.forEach(z => {
      this.rooms.push(new Room({
        type: ROOM_TYPES.CLASSROOM,
        x: 9, z,
        width: 12, depth: 9,
        doors: [{ side: 'left', offset: 0, width: 2.4 }],
        waypoints: [{ x: 9, z }, { x: 12, z }],
        hidingSpots: [
          { x: 13, z: z + 1.0, type: 'locker' },
          { x: 13, z: z - 1.1, type: 'locker' },
        ],
      }));
    });

    // Lehrerzimmer
    this.rooms.push(new Room({
      type: ROOM_TYPES.TEACHER_ROOM,
      x: 0, z: teacherRoomZ,
      width: 16, depth: 10,
      doors: [{ side: 'front', offset: 0, width: 2.5 }],
      waypoints: [{ x: 0, z: teacherRoomZ - 2 }, { x: -6, z: teacherRoomZ }, { x: 6, z: teacherRoomZ }],
      hidingSpots: [
        { x: -7, z: teacherRoomZ + 1.5, type: 'locker' },
        { x: 7, z: teacherRoomZ + 1.5, type: 'locker' },
      ],
    }));

    // Toiletten
    this.rooms.push(new Room({
      type: ROOM_TYPES.RESTROOM,
      x: 4.5, z: restroomZ,
      width: 5, depth: 5,
      doors: [{ side: 'left', offset: 0, width: 2.2 }],
      waypoints: [{ x: 5, z: restroomZ }],
      hidingSpots: [
        { x: 3.2, z: restroomZ - 1.3, type: 'cubicle' },
        { x: 3.2, z: restroomZ + 1.3, type: 'cubicle' },
      ],
    }));

    // Ausgang
    this.rooms.push(new Room({
      type: ROOM_TYPES.EXIT,
      x: 0, z: exitRoomZ,
      width: 6, depth: 4,
      doors: [{ side: 'back', offset: 0, width: 2.8 }],
      waypoints: [{ x: 0, z: exitRoomZ + 1.5 }],
    }));

    // Bibliothek hinzufügen
    this.rooms.push(new Room({
      type: ROOM_TYPES.LIBRARY,
      x: -9, z: classStartZ - 8,
      width: 10, depth: 6,
      doors: [{ side: 'right', offset: 0, width: 2.0 }],
      waypoints: [{ x: -9, z: classStartZ - 8 }],
      hidingSpots: [
        { x: -12, z: classStartZ - 8, type: 'locker' },
      ],
    }));

    this.waypoints = [...mainHallway.waypoints, ...this.rooms.filter(r => r.type === ROOM_TYPES.CLASSROOM).flatMap(r => r.waypoints)];
    this.rooms.forEach(r => this.hidingSpots.push(...r.hidingSpots));

    return this.rooms;
  }

  // Layout 3: Doppelter Flur (Level 4-5)
  _buildLayout3(level) {
    const step = 15;
    const classStartZ = -22;
    const classZs = [classStartZ, classStartZ + step, classStartZ + step * 2, classStartZ + step * 3];
    const restroomZ = classStartZ + step * 4 + 2;
    const teacherRoomZ = restroomZ + 14;
    const exitRoomZ = classStartZ - 12;

    const hallwayDepth = teacherRoomZ - exitRoomZ + 18;

    const waypoints = [];
    for (let z = exitRoomZ + 4; z <= teacherRoomZ + 4; z += 5) {
      waypoints.push({ x: 0, z });
    }

    const mainHallway = new Room({
      type: ROOM_TYPES.HALLWAY,
      x: 0, z: 0, // Flur bei z=0 zentriert
      width: 7, depth: hallwayDepth,
      doors: [
        ...classZs.map(z => ({ side: 'left', offset: z, width: 2.4 })),
        ...classZs.map(z => ({ side: 'right', offset: z, width: 2.4 })),
        { side: 'right', offset: restroomZ, width: 2.2 },
      ],
      waypoints: waypoints,
    });
    this.rooms.push(mainHallway);

    // Linke Klassenzimmer (4)
    classZs.forEach(z => {
      this.rooms.push(new Room({
        type: ROOM_TYPES.CLASSROOM,
        x: -10, z,
        width: 12, depth: 10,
        doors: [{ side: 'right', offset: 0, width: 2.4 }],
        waypoints: [{ x: -10, z }, { x: -13, z }],
        hidingSpots: [
          { x: -14, z: z + 1.0, type: 'locker' },
          { x: -14, z: z - 1.1, type: 'locker' },
        ],
      }));
    });

    // Rechte Klassenzimmer
    classZs.forEach(z => {
      this.rooms.push(new Room({
        type: ROOM_TYPES.CLASSROOM,
        x: 10, z,
        width: 12, depth: 10,
        doors: [{ side: 'left', offset: 0, width: 2.4 }],
        waypoints: [{ x: 10, z }, { x: 13, z }],
        hidingSpots: [
          { x: 14, z: z + 1.0, type: 'locker' },
          { x: 14, z: z - 1.1, type: 'locker' },
        ],
      }));
    });

    // Lehrerzimmer (2)
    this.rooms.push(new Room({
      type: ROOM_TYPES.TEACHER_ROOM,
      x: -6, z: teacherRoomZ,
      width: 12, depth: 9,
      doors: [{ side: 'front', offset: 0, width: 2.2 }],
      waypoints: [{ x: -6, z: teacherRoomZ - 2 }, { x: -10, z: teacherRoomZ }],
      hidingSpots: [
        { x: -11, z: teacherRoomZ + 1.2, type: 'locker' },
      ],
    }));

    this.rooms.push(new Room({
      type: ROOM_TYPES.TEACHER_ROOM,
      x: 6, z: teacherRoomZ,
      width: 12, depth: 9,
      doors: [{ side: 'front', offset: 0, width: 2.2 }],
      waypoints: [{ x: 6, z: teacherRoomZ - 2 }, { x: 10, z: teacherRoomZ }],
      hidingSpots: [
        { x: 11, z: teacherRoomZ + 1.2, type: 'locker' },
      ],
    }));

    // Toiletten (2)
    this.rooms.push(new Room({
      type: ROOM_TYPES.RESTROOM,
      x: -5, z: restroomZ,
      width: 4, depth: 4,
      doors: [{ side: 'right', offset: 0, width: 2.0 }],
      waypoints: [{ x: -5, z: restroomZ }],
      hidingSpots: [
        { x: -6.2, z: restroomZ - 1.0, type: 'cubicle' },
        { x: -6.2, z: restroomZ + 1.0, type: 'cubicle' },
      ],
    }));

    this.rooms.push(new Room({
      type: ROOM_TYPES.RESTROOM,
      x: 5, z: restroomZ,
      width: 4, depth: 4,
      doors: [{ side: 'left', offset: 0, width: 2.0 }],
      waypoints: [{ x: 5, z: restroomZ }],
      hidingSpots: [
        { x: 3.8, z: restroomZ - 1.0, type: 'cubicle' },
        { x: 3.8, z: restroomZ + 1.0, type: 'cubicle' },
      ],
    }));

    // Ausgang
    this.rooms.push(new Room({
      type: ROOM_TYPES.EXIT,
      x: 0, z: exitRoomZ,
      width: 6, depth: 4,
      doors: [{ side: 'back', offset: 0, width: 2.8 }],
      waypoints: [{ x: 0, z: exitRoomZ + 1.5 }],
    }));

    // Turnhalle
    this.rooms.push(new Room({
      type: ROOM_TYPES.GYM,
      x: -10, z: classStartZ - 10,
      width: 14, depth: 8,
      doors: [{ side: 'right', offset: 0, width: 2.5 }],
      waypoints: [{ x: -10, z: classStartZ - 10 }, { x: -14, z: classStartZ - 10 }],
      hidingSpots: [
        { x: -15, z: classStartZ - 10, type: 'locker' },
        { x: -15, z: classStartZ - 8, type: 'locker' },
      ],
    }));

    this.waypoints = [...mainHallway.waypoints, ...this.rooms.filter(r => r.type === ROOM_TYPES.CLASSROOM).flatMap(r => r.waypoints)];
    this.rooms.forEach(r => this.hidingSpots.push(...r.hidingSpots));

    return this.rooms;
  }

  // Layout 4: U-Form (Level 6-7)
  _buildLayout4(level) {
    const step = 16;
    const classStartZ = -24;
    const classZs = [classStartZ, classStartZ + step, classStartZ + step * 2, classStartZ + step * 3];
    const restroomZ = classStartZ + step * 4 + 2;
    const teacherRoomZ = restroomZ + 14;
    const exitRoomZ = classStartZ - 14;

    const hallwayDepth = teacherRoomZ - exitRoomZ + 18;

    const waypoints = [];
    for (let z = exitRoomZ + 4; z <= teacherRoomZ + 4; z += 5) {
      waypoints.push({ x: 0, z });
      waypoints.push({ x: -16, z });
      waypoints.push({ x: 16, z });
    }

    const mainHallway = new Room({
      type: ROOM_TYPES.HALLWAY,
      x: 0, z: 0, // Flur bei z=0 zentriert
      width: 8, depth: hallwayDepth,
      doors: [
        ...classZs.map(z => ({ side: 'left', offset: z, width: 2.4 })),
        ...classZs.map(z => ({ side: 'right', offset: z, width: 2.4 })),
        { side: 'right', offset: restroomZ, width: 2.2 },
      ],
      waypoints: waypoints,
    });
    this.rooms.push(mainHallway);

    // Linke Klassenzimmer
    classZs.forEach(z => {
      this.rooms.push(new Room({
        type: ROOM_TYPES.CLASSROOM,
        x: -10, z,
        width: 12, depth: 10,
        doors: [{ side: 'right', offset: 0, width: 2.4 }],
        waypoints: [{ x: -10, z }, { x: -13, z }],
        hidingSpots: [
          { x: -14, z: z + 1.0, type: 'locker' },
          { x: -14, z: z - 1.1, type: 'locker' },
        ],
      }));
    });

    // Rechte Klassenzimmer
    classZs.forEach(z => {
      this.rooms.push(new Room({
        type: ROOM_TYPES.CLASSROOM,
        x: 10, z,
        width: 12, depth: 10,
        doors: [{ side: 'left', offset: 0, width: 2.4 }],
        waypoints: [{ x: 10, z }, { x: 13, z }],
        hidingSpots: [
          { x: 14, z: z + 1.0, type: 'locker' },
          { x: 14, z: z - 1.1, type: 'locker' },
        ],
      }));
    });

    // Querflur
    const crossHallway = new Room({
      type: ROOM_TYPES.HALLWAY,
      x: 0, z: 0,
      width: 40, depth: 5,
      doors: [],
      waypoints: [{ x: -16, z: 0 }, { x: 0, z: 0 }, { x: 16, z: 0 }],
    });
    this.rooms.push(crossHallway);

    // Lehrerzimmer
    this.rooms.push(new Room({
      type: ROOM_TYPES.TEACHER_ROOM,
      x: 0, z: teacherRoomZ,
      width: 18, depth: 12,
      doors: [{ side: 'front', offset: 0, width: 2.5 }],
      waypoints: [{ x: 0, z: teacherRoomZ - 2 }, { x: -7, z: teacherRoomZ }, { x: 7, z: teacherRoomZ }],
      hidingSpots: [
        { x: -8, z: teacherRoomZ + 2, type: 'locker' },
        { x: 8, z: teacherRoomZ + 2, type: 'locker' },
      ],
    }));

    // Toiletten
    this.rooms.push(new Room({
      type: ROOM_TYPES.RESTROOM,
      x: 5, z: restroomZ,
      width: 5, depth: 5,
      doors: [{ side: 'left', offset: 0, width: 2.2 }],
      waypoints: [{ x: 5.5, z: restroomZ }],
      hidingSpots: [
        { x: 3.5, z: restroomZ - 1.3, type: 'cubicle' },
        { x: 3.5, z: restroomZ + 1.3, type: 'cubicle' },
      ],
    }));

    // Ausgang
    this.rooms.push(new Room({
      type: ROOM_TYPES.EXIT,
      x: 0, z: exitRoomZ,
      width: 6, depth: 4,
      doors: [{ side: 'back', offset: 0, width: 2.8 }],
      waypoints: [{ x: 0, z: exitRoomZ + 1.5 }],
    }));

    // Mensa
    this.rooms.push(new Room({
      type: ROOM_TYPES.CAFETERIA,
      x: -10, z: classStartZ - 12,
      width: 12, depth: 8,
      doors: [{ side: 'right', offset: 0, width: 2.2 }],
      waypoints: [{ x: -10, z: classStartZ - 12 }, { x: -14, z: classStartZ - 12 }],
      hidingSpots: [
        { x: -14, z: classStartZ - 10, type: 'locker' },
      ],
    }));

    this.waypoints = [...mainHallway.waypoints, ...this.rooms.filter(r => r.type === ROOM_TYPES.CLASSROOM).flatMap(r => r.waypoints), ...crossHallway.waypoints];
    this.rooms.forEach(r => this.hidingSpots.push(...r.hidingSpots));

    return this.rooms;
  }

  // Layout 5: Komplex mit Nebenräumen (Level 8+)
  _buildLayout5(level) {
    const step = 18;
    const classStartZ = -28;
    const classZs = [classStartZ, classStartZ + step, classStartZ + step * 2, classStartZ + step * 3, classStartZ + step * 4];
    const restroomZ = classStartZ + step * 5 + 2;
    const teacherRoomZ = restroomZ + 16;
    const exitRoomZ = classStartZ - 16;

    const hallwayDepth = teacherRoomZ - exitRoomZ + 20;

    const waypoints = [];
    for (let z = exitRoomZ + 4; z <= teacherRoomZ + 4; z += 4) {
      waypoints.push({ x: 0, z });
      waypoints.push({ x: -18, z });
      waypoints.push({ x: 18, z });
    }

    const mainHallway = new Room({
      type: ROOM_TYPES.HALLWAY,
      x: 0, z: 0, // Flur bei z=0 zentriert
      width: 9, depth: hallwayDepth,
      doors: [
        ...classZs.map(z => ({ side: 'left', offset: z, width: 2.5 })),
        ...classZs.map(z => ({ side: 'right', offset: z, width: 2.5 })),
        { side: 'right', offset: restroomZ, width: 2.2 },
      ],
      waypoints: waypoints,
    });
    this.rooms.push(mainHallway);

    // Linke Klassenzimmer (5)
    classZs.forEach(z => {
      this.rooms.push(new Room({
        type: ROOM_TYPES.CLASSROOM,
        x: -11, z,
        width: 13, depth: 11,
        doors: [{ side: 'right', offset: 0, width: 2.5 }],
        waypoints: [{ x: -11, z }, { x: -14, z }],
        hidingSpots: [
          { x: -15, z: z + 1.0, type: 'locker' },
          { x: -15, z: z - 1.1, type: 'locker' },
        ],
      }));
    });

    // Rechte Klassenzimmer
    classZs.forEach(z => {
      this.rooms.push(new Room({
        type: ROOM_TYPES.CLASSROOM,
        x: 11, z,
        width: 13, depth: 11,
        doors: [{ side: 'left', offset: 0, width: 2.5 }],
        waypoints: [{ x: 11, z }, { x: 14, z }],
        hidingSpots: [
          { x: 15, z: z + 1.0, type: 'locker' },
          { x: 15, z: z - 1.1, type: 'locker' },
        ],
      }));
    });

    // Querflur
    const crossHallway = new Room({
      type: ROOM_TYPES.HALLWAY,
      x: 0, z: 0,
      width: 50, depth: 6,
      doors: [],
      waypoints: [{ x: -20, z: 0 }, { x: 0, z: 0 }, { x: 20, z: 0 }],
    });
    this.rooms.push(crossHallway);

    // Lehrerzimmer (2)
    this.rooms.push(new Room({
      type: ROOM_TYPES.TEACHER_ROOM,
      x: -7, z: teacherRoomZ,
      width: 14, depth: 10,
      doors: [{ side: 'front', offset: 0, width: 2.3 }],
      waypoints: [{ x: -7, z: teacherRoomZ - 2 }, { x: -12, z: teacherRoomZ }],
      hidingSpots: [
        { x: -13, z: teacherRoomZ + 1.5, type: 'locker' },
      ],
    }));

    this.rooms.push(new Room({
      type: ROOM_TYPES.TEACHER_ROOM,
      x: 7, z: teacherRoomZ,
      width: 14, depth: 10,
      doors: [{ side: 'front', offset: 0, width: 2.3 }],
      waypoints: [{ x: 7, z: teacherRoomZ - 2 }, { x: 12, z: teacherRoomZ }],
      hidingSpots: [
        { x: 13, z: teacherRoomZ + 1.5, type: 'locker' },
      ],
    }));

    // Büro
    this.rooms.push(new Room({
      type: ROOM_TYPES.OFFICE,
      x: 0, z: teacherRoomZ + 12,
      width: 10, depth: 6,
      doors: [{ side: 'front', offset: 0, width: 2.0 }],
      waypoints: [{ x: 0, z: teacherRoomZ + 12 }],
      hidingSpots: [
        { x: -3, z: teacherRoomZ + 14, type: 'locker' },
        { x: 3, z: teacherRoomZ + 14, type: 'locker' },
      ],
    }));

    // Toiletten (2)
    this.rooms.push(new Room({
      type: ROOM_TYPES.RESTROOM,
      x: -6, z: restroomZ,
      width: 5, depth: 5,
      doors: [{ side: 'right', offset: 0, width: 2.0 }],
      waypoints: [{ x: -6, z: restroomZ }],
      hidingSpots: [
        { x: -7.2, z: restroomZ - 1.3, type: 'cubicle' },
        { x: -7.2, z: restroomZ + 1.3, type: 'cubicle' },
      ],
    }));

    this.rooms.push(new Room({
      type: ROOM_TYPES.RESTROOM,
      x: 6, z: restroomZ,
      width: 5, depth: 5,
      doors: [{ side: 'left', offset: 0, width: 2.0 }],
      waypoints: [{ x: 6, z: restroomZ }],
      hidingSpots: [
        { x: 4.8, z: restroomZ - 1.3, type: 'cubicle' },
        { x: 4.8, z: restroomZ + 1.3, type: 'cubicle' },
      ],
    }));

    // Ausgang
    this.rooms.push(new Room({
      type: ROOM_TYPES.EXIT,
      x: 0, z: exitRoomZ,
      width: 7, depth: 5,
      doors: [{ side: 'back', offset: 0, width: 3.0 }],
      waypoints: [{ x: 0, z: exitRoomZ + 2 }],
    }));

    // Turnhalle
    this.rooms.push(new Room({
      type: ROOM_TYPES.GYM,
      x: -12, z: classStartZ - 14,
      width: 16, depth: 10,
      doors: [{ side: 'right', offset: 0, width: 2.5 }],
      waypoints: [{ x: -12, z: classStartZ - 14 }, { x: -16, z: classStartZ - 14 }],
      hidingSpots: [
        { x: -18, z: classStartZ - 14, type: 'locker' },
        { x: -18, z: classStartZ - 12, type: 'locker' },
      ],
    }));

    // Bibliothek
    this.rooms.push(new Room({
      type: ROOM_TYPES.LIBRARY,
      x: 12, z: classStartZ - 14,
      width: 12, depth: 10,
      doors: [{ side: 'left', offset: 0, width: 2.2 }],
      waypoints: [{ x: 12, z: classStartZ - 14 }, { x: 16, z: classStartZ - 14 }],
      hidingSpots: [
        { x: 17, z: classStartZ - 14, type: 'locker' },
      ],
    }));

    // Mensa
    this.rooms.push(new Room({
      type: ROOM_TYPES.CAFETERIA,
      x: 0, z: classStartZ - 14,
      width: 14, depth: 10,
      doors: [
        { side: 'left', offset: -3, width: 2.0 },
        { side: 'right', offset: 3, width: 2.0 },
      ],
      waypoints: [{ x: 0, z: classStartZ - 14 }],
      hidingSpots: [],
    }));

    this.waypoints = [...mainHallway.waypoints, ...this.rooms.filter(r => r.type === ROOM_TYPES.CLASSROOM).flatMap(r => r.waypoints), ...crossHallway.waypoints];
    this.rooms.forEach(r => this.hidingSpots.push(...r.hidingSpots));

    return this.rooms;
  }

  buildGeometry(textureSet) {
    this.wallMeshes = [];
    this.posterMeshes = [];

    this.rooms.forEach(room => {
      this._buildRoom(room, textureSet);
    });
  }

  _buildRoom(room, textures) {
    const hw = room.width / 2;
    const hd = room.depth / 2;
    const height = CONFIG.WALL_HEIGHT;

    // Material basierend auf Raumtyp
    let wallMat, floorMat;
    switch (room.type) {
      case ROOM_TYPES.CLASSROOM:
        wallMat = textures.wallCream;
        floorMat = textures.floorWood;
        break;
      case ROOM_TYPES.TEACHER_ROOM:
        wallMat = textures.wallWood;
        floorMat = textures.floorCarpet;
        break;
      case ROOM_TYPES.RESTROOM:
        wallMat = textures.wallTiles;
        floorMat = textures.floorTiles;
        break;
      case ROOM_TYPES.GYM:
        wallMat = textures.wallBrick;
        floorMat = textures.floorConcrete;
        break;
      case ROOM_TYPES.LIBRARY:
        wallMat = textures.wallWood;
        floorMat = textures.floorCarpet;
        break;
      case ROOM_TYPES.CAFETERIA:
        wallMat = textures.wallTiles;
        floorMat = textures.floorTiles;
        break;
      case ROOM_TYPES.OFFICE:
        wallMat = textures.wallPaint;
        floorMat = textures.floorWood;
        break;
      default:
        wallMat = textures.wallPaint;
        floorMat = textures.floorTiles;
    }

    const y = room.y || 0;

    // 4 Wände (mit Lücken für Türen)
    const wallPositions = [
      { side: 'front', x: 0, z: -hd, w: room.width, rot: 0, axis: 'x' },
      { side: 'back', x: 0, z: hd, w: room.width, rot: Math.PI, axis: 'x' },
      { side: 'left', x: -hw, z: 0, w: room.depth, rot: Math.PI / 2, axis: 'z' },
      { side: 'right', x: hw, z: 0, w: room.depth, rot: -Math.PI / 2, axis: 'z' },
    ];

    wallPositions.forEach(wall => {
      const doors = room.doors.filter(d => d.side === wall.side);
      const skipSharedClassroomWall = room.type === ROOM_TYPES.CLASSROOM && doors.length > 0 && (wall.side === 'left' || wall.side === 'right');
      if (skipSharedClassroomWall) return;

      const segments = this._wallSegmentsWithOpenings(wall.w, doors);
      segments.forEach(seg => {
        if (seg.width <= 0.15) return;
        const wx = room.x + (wall.axis === 'x' ? seg.center : wall.x);
        const wz = room.z + (wall.axis === 'z' ? seg.center : wall.z);
        this._createWallSegment(wx, wz, seg.width, height, 0.3, wall.rot, wallMat, y);

        if (room.type === ROOM_TYPES.HALLWAY && seg.width > 3.1 && Math.random() > 0.35) {
          this._createHallwayDecor(wx, wz, wall.rot);
        }
      });

      doors.forEach(door => {
        const doorWidth = door.width || 2.2;
        const offset = door.offset || 0;
        const wx = room.x + (wall.axis === 'x' ? offset : wall.x);
        const wz = room.z + (wall.axis === 'z' ? offset : wall.z);
        this._createDoorFrame(wx, wz, doorWidth, wall.rot, y, height);
        this._createDoor(wx, wz, wall.rot, y, doorWidth);
      });

      if (room.type === ROOM_TYPES.CLASSROOM && textures.poster && doors.length === 0 && Math.random() > 0.55) {
        const wx = room.x + wall.x;
        const wz = room.z + wall.z;
        this._createPoster(wx, wz, wall.rot, textures.poster);
      }
    });

    // Boden
    const floorGeo = new THREE.PlaneGeometry(room.width, room.depth);
    floorMat = floorMat.clone();
    if (floorMat.map) {
      floorMat.map = floorMat.map.clone();
      floorMat.map.repeat.set(Math.max(1, room.width / 4), Math.max(1, room.depth / 4));
    }
    if (room.type === ROOM_TYPES.CLASSROOM) {
      floorMat.color.setHex(0xffc27a);
      floorMat.emissive = new THREE.Color(0x3a2412);
      floorMat.emissiveIntensity = 0.32;
    } else if (room.type === ROOM_TYPES.HALLWAY) {
      floorMat.emissive = new THREE.Color(0xf5f0e8);
      floorMat.emissiveIntensity = 0.02;
    }
    floorMat.polygonOffset = true;
    floorMat.polygonOffsetFactor = -2;
    floorMat.polygonOffsetUnits = -2;
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(room.x, y + 0.045, room.z);
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.wallMeshes.push(floor);
  }

  _wallSegmentsWithOpenings(length, doors) {
    if (!doors.length) return [{ center: 0, width: length }];
    const half = length / 2;
    const openings = doors
      .map(door => {
        const w = door.width || 2.2;
        const c = Math.max(-half + w / 2, Math.min(half - w / 2, door.offset || 0));
        return { start: c - w / 2, end: c + w / 2 };
      })
      .sort((a, b) => a.start - b.start);

    const segments = [];
    let cursor = -half;
    openings.forEach(opening => {
      if (opening.start > cursor + 0.1) {
        const a = cursor;
        const b = opening.start;
        segments.push({ center: (a + b) / 2, width: b - a });
      }
      cursor = Math.max(cursor, opening.end);
    });
    if (cursor < half - 0.1) {
      segments.push({ center: (cursor + half) / 2, width: half - cursor });
    }
    return segments;
  }

  _createDoorFrame(x, z, doorWidth, rotation, y, height) {
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x4a3728, roughness: 0.78 });
    const top = new THREE.Mesh(new THREE.BoxGeometry(doorWidth + 0.24, 0.22, 0.42), frameMat);
    top.position.set(x, y + height - 0.12, z);
    top.rotation.y = rotation;
    top.castShadow = true;
    top.userData.cameraBlocker = true;
    this.scene.add(top);
    this.wallMeshes.push(top);

    [-1, 1].forEach(side => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.35, 0.38), frameMat);
      post.position.set(x + Math.cos(rotation) * side * doorWidth / 2, y + 1.18, z - Math.sin(rotation) * side * doorWidth / 2);
      post.rotation.y = rotation;
      post.castShadow = true;
      post.receiveShadow = true;
      post.userData.cameraBlocker = true;
      this.scene.add(post);
      this.wallMeshes.push(post);
    });
  }

  _createDoor(x, z, rotation, y, doorWidth = 2.2) {
    const doorGeo = new THREE.BoxGeometry(Math.min(1.05, doorWidth * 0.45), 2.08, 0.08);
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x73513a, roughness: 0.82 });
    const door = new THREE.Mesh(doorGeo, doorMat);
    const hingeX = Math.cos(rotation) * (doorWidth * 0.36);
    const hingeZ = -Math.sin(rotation) * (doorWidth * 0.36);
    const normalX = Math.sin(rotation);
    const normalZ = Math.cos(rotation);
    door.position.set(x + hingeX + normalX * 0.35, y + 1.04, z + hingeZ + normalZ * 0.35);
    door.rotation.y = rotation - Math.PI / 5;
    door.castShadow = true;
    door.receiveShadow = true;
    this.scene.add(door);
    this.posterMeshes.push(door);

    // Klinke
    const knob = new THREE.Mesh(
      new THREE.SphereGeometry(0.06),
      new THREE.MeshStandardMaterial({ color: 0xccaa44, metalness: 0.8, roughness: 0.2 })
    );
    knob.position.set(0.45, 0, 0.08);
    door.add(knob);
  }

  _createWallSegment(x, z, width, height, depth, rotation, material, y) {
    const geo = new THREE.BoxGeometry(width, height, depth);
    const mat = material.clone();
    if (mat.map) {
      mat.map = mat.map.clone();
      mat.map.repeat.set(Math.max(1, width / 2), Math.max(1, height / 3));
      mat.map.wrapS = mat.map.wrapT = THREE.RepeatWrapping;
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y + height / 2, z);
    mesh.rotation.y = rotation;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.cameraBlocker = true;
    this.scene.add(mesh);
    this.wallMeshes.push(mesh);
    return mesh;
  }

  _createPoster(x, z, rotation, posterTexture) {
    const posterGeo = new THREE.PlaneGeometry(1.2, 0.9);
    const posterMat = new THREE.MeshStandardMaterial({
      map: posterTexture,
      roughness: 0.6,
      side: THREE.DoubleSide,
    });
    const poster = new THREE.Mesh(posterGeo, posterMat);
    const normalX = Math.sin(rotation);
    const normalZ = Math.cos(rotation);
    poster.position.set(x + normalX * 0.19, 2.2, z + normalZ * 0.19);
    poster.rotation.y = rotation;
    this.scene.add(poster);
    this.posterMeshes.push(poster);
  }

  _createHallwayDecor(x, z, rotation) {
    const lockerMat = new THREE.MeshStandardMaterial({ color: 0x3b5d90, roughness: 0.92, metalness: 0.06, flatShading: true });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xd4d2c8, roughness: 0.85, flatShading: true });
    const signMat = new THREE.MeshStandardMaterial({ color: 0x28415d, roughness: 0.9 });
    const decalMat = new THREE.MeshStandardMaterial({ color: 0xfff3cf, roughness: 0.8 });

    const lockerGroup = new THREE.Group();
    for (let i = -1.2; i <= 1.2; i += 0.8) {
      const locker = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.1, 0.18), lockerMat);
      locker.position.set(i, 1.05, 0);
      locker.castShadow = true;
      locker.receiveShadow = true;
      locker.userData.cameraBlocker = true;
      lockerGroup.add(locker);

      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.04), trimMat);
      handle.position.set(i, 1.05, 0.11);
      lockerGroup.add(handle);
    }
    const normalX = Math.sin(rotation);
    const normalZ = Math.cos(rotation);
    lockerGroup.position.set(x + normalX * 0.24, 0, z + normalZ * 0.24);
    lockerGroup.rotation.y = rotation;
    this.scene.add(lockerGroup);
    this.wallMeshes.push(lockerGroup);

    // Hiding Spots generieren
    this.hidingSpots.push(
      { x: x + normalX * 0.8, z: z + normalZ * 0.8, type: 'locker' },
      { x: x - normalX * 0.8, z: z - normalZ * 0.8, type: 'locker' }
    );

    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.3, 0.05), signMat);
    sign.position.set(x + normalX * 0.24, 2.2, z + normalZ * 0.24);
    sign.rotation.y = rotation;
    sign.castShadow = true;
    this.scene.add(sign);
    this.wallMeshes.push(sign);

    const label = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.18), decalMat);
    label.position.set(x + normalX * 0.26, 2.2, z + normalZ * 0.26);
    label.rotation.y = rotation;
    this.scene.add(label);
    this.posterMeshes.push(label);
  }

  getWaypoints() { return this.waypoints; }
  getHidingSpots() { return this.hidingSpots; }

  dispose() {
    // FIX: Properly dispose of geometries and materials to prevent memory leaks
    this.wallMeshes.forEach(m => {
      this.scene.remove(m);
      if (m.geometry) m.geometry.dispose();
      if (m.material) {
        if (Array.isArray(m.material)) {
          m.material.forEach(mat => mat.dispose());
        } else {
          m.material.dispose();
        }
      }
    });
    this.posterMeshes.forEach(m => {
      this.scene.remove(m);
      if (m.geometry) m.geometry.dispose();
      if (m.material) m.material.dispose();
    });
    this.wallMeshes = [];
    this.posterMeshes = [];
  }
}

// ═══════════════════════════════════════════════════════════════
//  ASSET MANAGER
// ═══════════════════════════════════════════════════════════════
class AssetManager {
  static init() {
    this.models = {};
    this.textures = {};
    this.loadingManager = new THREE.LoadingManager();
    this.gltfLoader = new THREE.GLTFLoader(this.loadingManager);
    this.textureLoader = new THREE.TextureLoader(this.loadingManager);
  }

  static async loadAll() {
    if (!this.gltfLoader) this.init();

    // Race each loader against a hard timeout so a missing .bin / .png
    // (or any other stalled fetch) can never freeze the boot sequence.
    const withTimeout = (promise, ms, label) =>
      Promise.race([
        promise,
        new Promise(resolve => setTimeout(() => {
          console.warn(`[AssetManager] Timeout loading ${label} after ${ms}ms — continuing without it`);
          resolve();
        }, ms)),
      ]);

    const loadGLTF = (key, url) => {
      return new Promise((resolve) => {
        let done = false;
        const finish = () => { if (!done) { done = true; resolve(); } };
        this.gltfLoader.load(url,
          (gltf) => { this.models[key] = gltf; finish(); },
          undefined,
          (err) => { console.warn(`Failed to load ${key}:`, err); finish(); }
        );
      });
    };

    const loadTexture = (key, url) => {
      return new Promise((resolve) => {
        let done = false;
        const finish = () => { if (!done) { done = true; resolve(); } };
        this.textureLoader.load(url,
          (tex) => {
            tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
            this.textures[key] = tex;
            finish();
          },
          undefined,
          (err) => { console.warn(`Failed to load texture ${key}:`, err); finish(); }
        );
      });
    };

    const basePath = './assets';

    // Per-asset timeout: 6s — long enough for normal CDN, short enough to recover
    // from a slow / blocked .bin or .png. If a model fails to fully load its
    // external resources, the boot still progresses and we fall back to primitives.
    const ASSET_TIMEOUT_MS = 6000;

    const promises = [
      withTimeout(loadGLTF('locker', `${basePath}/models/cabinet_medium_decorated.gltf`), ASSET_TIMEOUT_MS, 'locker'),
      withTimeout(loadGLTF('desk', `${basePath}/models/table_medium.gltf`), ASSET_TIMEOUT_MS, 'desk'),
      withTimeout(loadGLTF('chair', `${basePath}/models/chair_B.gltf`), ASSET_TIMEOUT_MS, 'chair'),
      withTimeout(loadGLTF('books', `${basePath}/models/book_set.gltf`), ASSET_TIMEOUT_MS, 'books'),
      withTimeout(loadGLTF('shelf', `${basePath}/models/shelf_B_small.gltf`), ASSET_TIMEOUT_MS, 'shelf'),

      withTimeout(loadTexture('wood', `${basePath}/textures/Wood_13-512x512.png`), ASSET_TIMEOUT_MS, 'wood'),
      withTimeout(loadTexture('floor', `${basePath}/textures/Room_Builder_free_48x48.png`), ASSET_TIMEOUT_MS, 'floor'),
      withTimeout(loadTexture('concrete', `${basePath}/textures/Metal_03-512x512.png`), ASSET_TIMEOUT_MS, 'concrete'),
    ];

    await Promise.all(promises);
  }

  static getModel(key) {
    if (this.models[key]) {
      return THREE.SkeletonUtils ? THREE.SkeletonUtils.clone(this.models[key].scene) : this.models[key].scene.clone();
    }
    return null;
  }
}

// ═══════════════════════════════════════════════════════════════
//  PROZEDURALE TEXTUREN (Fallback) & IMAGE TEXTUREN
// ═══════════════════════════════════════════════════════════════
class TextureFactory {
  static assetUrl(path) {
    return path.split('/').map(part => encodeURIComponent(part)).join('/');
  }

  static createImageMaterial(path, fallbackColor, repeatX = 2, repeatY = 2, roughness = 0.75) {
    const mat = new THREE.MeshStandardMaterial({
      color: fallbackColor,
      roughness,
      metalness: 0.02,
    });
    try {
      const loader = TextureFactory._loader || (TextureFactory._loader = new THREE.TextureLoader());
      const tex = loader.load(
        TextureFactory.assetUrl(path),
        () => { tex.needsUpdate = true; mat.needsUpdate = true; },
        undefined,
        () => {
          mat.map = null;
          mat.color.setHex(fallbackColor);
          mat.needsUpdate = true;
        }
      );
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
      tex.anisotropy = 4;
      mat.map = tex;
      mat.color.setHex(0xffffff);
    } catch (e) {
      mat.color.setHex(fallbackColor);
    }
    return mat;
  }

  static createBrickTexture(color1, color2) {
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 512;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = color1;
    ctx.fillRect(0, 0, 512, 512);

    const brickH = 64;
    const brickW = 128;
    ctx.fillStyle = color2;

    for (let y = 0; y < 512; y += brickH) {
      const offset = (y / brickH) % 2 === 0 ? 0 : brickW / 2;
      for (let x = -brickW; x < 512; x += brickW) {
        ctx.fillRect(x + offset + 4, y + 4, brickW - 8, brickH - 8);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 });
  }

  static createWoodTexture() {
    if (AssetManager.textures['wood']) {
      const mat = new THREE.MeshStandardMaterial({ map: AssetManager.textures['wood'], roughness: 0.8 });
      AssetManager.textures['wood'].repeat.set(2, 2);
      return mat;
    }

    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 512;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#8B7355';
    ctx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 40; i++) {
      ctx.strokeStyle = `rgba(60, 40, 20, ${0.1 + Math.random() * 0.2})`;
      ctx.lineWidth = 2 + Math.random() * 4;
      ctx.beginPath();
      const y = Math.random() * 512;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(150, y + Math.random() * 40 - 20, 350, y + Math.random() * 40 - 20, 512, y);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
  }

  static createFloorTiles(color1, color2) {
    if (AssetManager.textures['floor']) {
      const mat = new THREE.MeshStandardMaterial({ map: AssetManager.textures['floor'], roughness: 0.4 });
      AssetManager.textures['floor'].repeat.set(8, 8);
      return mat;
    }

    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 512;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = color1;
    ctx.fillRect(0, 0, 512, 512);

    const tile = 64;
    ctx.fillStyle = color2;
    for (let y = 0; y < 512; y += tile) {
      for (let x = 0; x < 512; x += tile) {
        if ((x / tile + y / tile) % 2 === 0) {
          ctx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
        }
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 4);
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4 });
  }

  static createConcreteTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 512;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#a0a5a8';
    ctx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 5000; i++) {
      ctx.fillStyle = `rgba(${100 + Math.random() * 50}, ${100 + Math.random() * 50}, ${100 + Math.random() * 50}, 0.03)`;
      ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(8, 8);
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 });
  }

  static createLinoleumFloor() {
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 512;
    const ctx = canvas.getContext('2d');

    const tileSize = 128;
    const colors = ['#d7ccc8', '#efebe9'];
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        ctx.fillStyle = colors[(row + col) % 2];
        ctx.fillRect(col * tileSize, row * tileSize, tileSize, tileSize);
        for (let i = 0; i < 60; i++) {
          const lx = col * tileSize + Math.random() * tileSize;
          const ly = row * tileSize + Math.random() * tileSize;
          ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.04})`;
          ctx.fillRect(lx, ly, 2 + Math.random() * 4, 1);
        }
      }
    }

    ctx.strokeStyle = 'rgba(100,80,70,0.25)';
    ctx.lineWidth = 3;
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath();
      ctx.moveTo(i * tileSize, 0);
      ctx.lineTo(i * tileSize, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * tileSize);
      ctx.lineTo(512, i * tileSize);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.0 });
  }

  static createSchoolWall() {
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 512;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#f0ece4';
    ctx.fillRect(0, 0, 512, 400);

    ctx.fillStyle = '#8d6e63';
    ctx.fillRect(0, 400, 512, 112);
    for (let i = 0; i < 12; i++) {
      ctx.strokeStyle = `rgba(60,30,10,${0.08 + Math.random() * 0.1})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 400 + Math.random() * 112);
      ctx.lineTo(512, 400 + Math.random() * 112);
      ctx.stroke();
    }

    ctx.fillStyle = '#5d4037';
    ctx.fillRect(0, 396, 512, 8);

    for (let i = 0; i < 2000; i++) {
      ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.015})`;
      ctx.fillRect(Math.random() * 512, Math.random() * 400, 1, 1);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82 });
  }

  static createPatternMaterial(color, repeatX = 4, repeatY = 4, roughness = 0.7, metalness = 0.1) {
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 512;
    const ctx = canvas.getContext('2d');
    const c = `#${color.toString(16).padStart(6, '0')}`;

    ctx.fillStyle = c;
    ctx.fillRect(0, 0, 512, 512);

    const noise = ctx.createImageData(512, 512);
    for (let i = 0; i < noise.data.length; i += 4) {
      const v = Math.floor(Math.random() * 24) - 12;
      noise.data[i] = Math.min(255, Math.max(0, parseInt(c.slice(1, 3), 16) + v));
      noise.data[i + 1] = Math.min(255, Math.max(0, parseInt(c.slice(3, 5), 16) + v));
      noise.data[i + 2] = Math.min(255, Math.max(0, parseInt(c.slice(5, 7), 16) + v));
      noise.data[i + 3] = 16;
    }
    ctx.putImageData(noise, 0, 0);

    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 2;
    for (let x = 0; x < 512; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x + Math.random() * 6 - 3, 0);
      ctx.lineTo(x + Math.random() * 6 - 3, 512);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    return new THREE.MeshStandardMaterial({ map: tex, roughness, metalness });
  }

  static createWoodMaterial(color, repeatX = 4, repeatY = 4) {
    const mat = this.createPatternMaterial(color, repeatX, repeatY, 0.65, 0.04);
    const canvas = mat.map.image;
    const ctx = canvas.getContext('2d');
    ctx.strokeStyle = 'rgba(0,0,0,0.08)';
    ctx.lineWidth = 3;
    for (let y = 0; y < 512; y += 24) {
      ctx.beginPath();
      ctx.moveTo(0, y + Math.random() * 12 - 6);
      ctx.quadraticCurveTo(256, y + Math.random() * 16 - 8, 512, y + Math.random() * 12 - 6);
      ctx.stroke();
    }
    mat.map.needsUpdate = true;
    return mat;
  }

  static createTileMaterial(color, repeatX = 4, repeatY = 4) {
    const mat = this.createPatternMaterial(color, repeatX, repeatY, 0.8, 0.05);
    const canvas = mat.map.image;
    const ctx = canvas.getContext('2d');
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 4;
    const spacing = 128;
    for (let x = spacing; x < 512; x += spacing) {
      ctx.beginPath();
      ctx.moveTo(x + 1, 0);
      ctx.lineTo(x + 1, 512);
      ctx.stroke();
    }
    for (let y = spacing; y < 512; y += spacing) {
      ctx.beginPath();
      ctx.moveTo(0, y + 1);
      ctx.lineTo(512, y + 1);
      ctx.stroke();
    }
    mat.map.needsUpdate = true;
    return mat;
  }

  static createCarpetMaterial(color, repeatX = 4, repeatY = 4) {
    const mat = this.createPatternMaterial(color, repeatX, repeatY, 0.96, 0.02);
    const canvas = mat.map.image;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    for (let i = 0; i < 1600; i += 40) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      ctx.fillRect(x, y, 2, 6);
    }
    mat.map.needsUpdate = true;
    return mat;
  }

  static createPosterTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 192;
    const ctx = canvas.getContext('2d');

    const gradients = [
      ['#ff6b6b', '#feca57'],
      ['#48dbfb', '#ff9ff3'],
      ['#1dd1a1', '#10ac84'],
      ['#5f27cd', '#341f97'],
    ];
    const grad = gradients[Math.floor(Math.random() * gradients.length)];
    const g = ctx.createLinearGradient(0, 0, 256, 192);
    g.addColorStop(0, grad[0]);
    g.addColorStop(1, grad[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 192);

    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.font = 'bold 24px Arial';
    ctx.textAlign = 'center';
    const messages = ['A+', 'SCIENCE', 'MATH', 'WELCOME', 'HOMEWORK'];
    ctx.fillText(messages[Math.floor(Math.random() * messages.length)], 128, 100);

    const tex = new THREE.CanvasTexture(canvas);
    return tex;
  }

  static createTextureSet() {
    return {
      wallBrick: this.createPatternMaterial(0xc59663, 3, 2, 0.78, 0.08),
      wallCream: this.createSchoolWall(),
      wallWood: this.createWoodMaterial(0x8f6744, 2, 2),
      wallTiles: this.createTileMaterial(0xbfd9df, 2.5, 2.5),
      wallPaint: this.createPatternMaterial(0xdce3ea, 2, 2, 0.7),
      floorWood: this.createWoodMaterial(0xc77832, 5, 5),
      floorCarpet: this.createPatternMaterial(0x546e7a, 6, 6, 0.9),
      floorTiles: this.createLinoleumFloor(),
      floorConcrete: this.createConcreteTexture(),
      poster: this.createPosterTexture(),
    };
  }
}

const RANKS = [
  { emoji: '🥉', name: 'Beginner', minLevel: 1 },
  { emoji: '🥈', name: 'Schulschwänzer', minLevel: 3 },
  { emoji: '🥇', name: 'Fluchtkünstler', minLevel: 6 },
  { emoji: '💎', name: 'Legende', minLevel: 10 },
  { emoji: '👑', name: 'Schulmeister', minLevel: 15 },
];

function getRankIndex(level) {
  let idx = 0;
  for (let i = 0; i < RANKS.length; i++) {
    if (level >= RANKS[i].minLevel) idx = i;
  }
  return idx;
}
function getRank(level) { return RANKS[getRankIndex(level)]; }

const TOOL_DEFS = {
  speed: { emoji: '⚡', label: 'Speed Boost!', color: 0xffcf40, cgColor: '#ffcf40', duration: 8 },
  shield: { emoji: '🛡️', label: 'Schild aktiv!', color: 0x40a9ff, cgColor: '#40a9ff', duration: 0 },
  star: { emoji: '⭐', label: '+10 Sek. Bonus!', color: 0xffd700, cgColor: '#ffd700', duration: 0 },
  key: { emoji: '🔑', label: 'Schlüssel gefunden!', color: 0xffaa00, cgColor: '#ffaa00', duration: 0 },
  card: { emoji: '💳', label: 'Code-Karte!', color: 0x00aaff, cgColor: '#00aaff', duration: 0 },
};

// ═══════════════════════════════════════════════════════════════
//  GAME CLASS
// ═══════════════════════════════════════════════════════════════
class Game {
  constructor() {
    this.canvas = document.getElementById('gameCanvas');
    this.audio = new AudioEngine();

    // Toast-CSS dynamisch injizieren
    const toastStyle = document.createElement('style');
    toastStyle.innerHTML = `
      #toast {
        position: fixed;
        bottom: 100px;
        left: 50%;
        transform: translate(-50%, 40px);
        background: rgba(26, 35, 126, 0.9);
        color: #f5f0e8;
        padding: 12px 28px;
        border-radius: 50px;
        font-family: 'Fredoka', 'Nunito', sans-serif;
        font-size: 16px;
        font-weight: 700;
        letter-spacing: 0.5px;
        box-shadow: 0 8px 32px rgba(0, 0, 0, 0.35);
        border: 2px solid rgba(245, 240, 232, 0.25);
        backdrop-filter: blur(8px);
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.3s, transform 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
        z-index: 99999;
        white-space: nowrap;
        display: flex;
        align-items: center;
        gap: 8px;
      }
      #toast.visible {
        opacity: 1;
        transform: translate(-50%, 0);
      }
      #joystickZone {
        position: fixed;
        left: 0;
        top: 0;
        width: 50%;
        height: 100%;
        z-index: 20;
        pointer-events: auto;
        touch-action: none;
      }
      #joystickBase {
        position: fixed;
        width: 84px;
        height: 84px;
        background: rgba(255, 255, 255, 0.1);
        border: 3px solid rgba(255, 255, 255, 0.3);
        border-radius: 50%;
        display: none;
        align-items: center;
        justify-content: center;
        backdrop-filter: blur(4px);
        pointer-events: none;
        z-index: 21;
        transform: translate(-50%, -50%);
      }
      #cameraDragZone {
        position: fixed;
        right: 0;
        top: 0;
        width: 50%;
        height: 100%;
        z-index: 19;
        pointer-events: auto;
        touch-action: none;
        background: transparent;
        border: none;
      }
    `;
    document.head.appendChild(toastStyle);

    // ── Zustand ──
    this.state = 'loading';
    this.level = 1;
    this.currentFloor = 1; // 1 = Erdgeschoss, 2 = Obergeschoss
    this.timeSurvived = 0;
    this.toolsCollected = 0;
    this.lastTime = 0;
    this.animId = null;
    this.globalT = 0;

    // ── Spieler ──
    this.playerColor = '#1565c0';
    this.hasShield = false;
    this.speedBoostEnd = 0;
    this.activeToolKey = null;
    this.stamina = CONFIG.STAMINA_MAX;
    this.isSprinting = false;
    this.velocity = new THREE.Vector3(); // Für Physics-basierte Bewegung

    // ── Eingabe ──
    this.keys = {};
    this.joystickActive = false;
    this.joystickDX = 0;
    this.joystickDY = 0;
    this._touchSprinting = false;

    // ── Kamera (Spring-Arm) ──
    this.isHidden = false;
    this.camMode = 'TP';
    this.camDist = 8;
    this.camRotX = -0.3;
    this.camRotY = 0;
    this._mouseDragging = false;
    this._mouseLastX = 0;
    this._mouseLastY = 0;
    this._springArmCollisions = []; // Raycaster-Ergebnisse

    // ── Three.js-Objekte ──
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.particles = null;

    // ── Szenen-Objekte (ALLE getrackt für Cleanup) ──
    this.playerObj = null;
    this.playerBlob = null;
    this.schoolBuilder = null;
    this.textureSet = null;
    this.walls = [];
    this.npcs = [];
    this.exitMesh = null;
    this.toolPickups = [];
    this.hidingSpots = [];
    this._extraMeshes = [];
    this._waypoints = [];
    this._doorTriggers = [];

    // ── Alarm ──
    this._alarmT = 0;
    this._alarmSoundT = 0;
    this._toastTimer = null;

    /** @type {ResizeObserver|null} */
    this._gameScreenResizeObs = null;
    this._resizeObsLogAt = 0;

    // ── Minimap ──
    this.minimapCanvas = document.getElementById('minimap');
    this.minimapCtx = this.minimapCanvas ? this.minimapCanvas.getContext('2d') : null;
    if (this.minimapCanvas) {
      this.minimapCanvas.width = 130;
      this.minimapCanvas.height = 130;
    }

    this._initDOM();
    this._initEvents();
  }

  // ─────────────────────────────────────────────
  //  DOM
  // ─────────────────────────────────────────────
  _initDOM() {
    document.querySelectorAll('.color-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.color-btn').forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
        this.playerColor = btn.dataset.color;
        this.audio.pop();
      });
    });
  }

  // ─────────────────────────────────────────────
  //  EVENTS (alle Listener hier gebündelt)
  // ─────────────────────────────────────────────
  _initEvents() {
    // ── Tastatur ──
    window.addEventListener('keydown', e => {
      // Phase 1: Arrow-Key Scroll Prevention
      if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) {
        e.preventDefault();
      }
      this.keys[e.code] = true;
      if (e.code === 'Escape') {
        if (this.state === 'playing') this._pause();
        else if (this.state === 'paused') this._resume();
      }
      // Phase 4: H-Taste zum Verstecken
      if (e.code === 'KeyH' && this.state === 'playing') {
        this._handleHideKey();
      }
      if (e.code === 'KeyE' && this.state === 'playing') {
        e.preventDefault();
        this._handleInteraction();
      }
    }, { passive: false });
    window.addEventListener('keyup', e => { this.keys[e.code] = false; });
    window.addEventListener('resize', () => this._onResize());
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', () => this._onResize());
      vv.addEventListener('scroll', () => this._onResize());
    }

    // ── Maus: Kamera-Drag (Desktop) ──
    this.canvas.addEventListener('mousedown', e => {
      if (e.button === 0 && this.state === 'playing') {
        this._mouseDragging = true;
        this._mouseLastX = e.clientX;
        this._mouseLastY = e.clientY;
        this.canvas.style.cursor = 'grabbing';
      }
    });
    window.addEventListener('mousemove', e => {
      if (!this._mouseDragging || this.state !== 'playing') return;
      const dx = e.clientX - this._mouseLastX;
      const dy = e.clientY - this._mouseLastY;
      this._mouseLastX = e.clientX;
      this._mouseLastY = e.clientY;
      this.camRotY -= dx * 0.004;
      this.camRotX -= dy * 0.004;
      this.camRotX = Math.max(-Math.PI / 2.1, Math.min(Math.PI / 4, this.camRotX));
    });
    window.addEventListener('mouseup', () => {
      this._mouseDragging = false;
      if (this.state === 'playing') this.canvas.style.cursor = 'crosshair';
    });

    // Mausrad-Zoom (3rd-Person)
    this.canvas.addEventListener('wheel', e => {
      if (this.state !== 'playing' || this.camMode === 'FP') return;
      this.camDist = Math.max(3, Math.min(18, this.camDist + e.deltaY * 0.012));
    }, { passive: true });

    // ── Buttons ──
    document.getElementById('startBtn').addEventListener('click', () => {
      this.audio.init();
      this.audio.resume();
      // Start directly without intro (intro removed from default start)
      // FIX: Load saved level from localStorage instead of always starting at level 1
      this.level = this._loadSavedLevel();
      this._startGame();
    });

    // FIX: camToggleBtn hatte keinen Listener
    document.getElementById('camToggleBtn').addEventListener('click', () => this._toggleCamera());
    document.getElementById('pauseBtn').addEventListener('click', () => this._pause());
    document.getElementById('resumeBtn').addEventListener('click', () => this._resume());
    document.getElementById('restartFromPauseBtn').addEventListener('click', () => {
      this._closePause(); this.level = 1; this._startGame();
    });
    document.getElementById('menuFromPauseBtn').addEventListener('click', () => this._goMenu());
    document.getElementById('menuBtnInGame').addEventListener('click', () => this._goMenu());
    document.getElementById('retryBtn').addEventListener('click', () => { this.level = 1; this._startGame(); });
    document.getElementById('menuFromGameOverBtn').addEventListener('click', () => this._goMenu());
    document.getElementById('victoryMenuBtn')?.addEventListener('click', () => this._goMenu());
    document.getElementById('victoryRetryBtn')?.addEventListener('click', () => { this.level = 1; this._startGame(); });

    // Level Path Screen Buttons
    document.getElementById('levelPathContinueBtn')?.addEventListener('click', () => this._startGame());
    document.getElementById('levelPathMenuBtn')?.addEventListener('click', () => this._goMenu());

    // FIX: rankUpContinueBtn hatte keinen Listener
    document.getElementById('rankUpContinueBtn').addEventListener('click', () => this._dismissRankUp());

    // Customization / Shop
    document.getElementById('customizeBtn')?.addEventListener('click', () => this._openCustomization());
    document.getElementById('closeCustomizeBtn')?.addEventListener('click', () => this._closeCustomization());

    // ── Multiplayer Lobby Buttons ──
    document.getElementById('multiplayerBtn')?.addEventListener('click', () => {
      this.audio.init();
      this.audio.resume();
      // Open lobby directly; intro only shown when creating a room
      this._showOnly('lobbyScreen');
    });

    document.getElementById('createRoomBtn')?.addEventListener('click', () => {
      if (typeof NetworkManager !== 'undefined') {
        this.networkManager = new NetworkManager(this, true);
        document.getElementById('lobbyActions').style.display = 'none';
        // When creating a room, play the intro video sequence (as requested)
        this._playIntroAnd(() => {
          this._showOnly('lobbyScreen');
        });
      }
    });

    document.getElementById('joinRoomBtn')?.addEventListener('click', () => {
      const code = document.getElementById('roomCodeInput').value.trim().toUpperCase();
      if (code && typeof NetworkManager !== 'undefined') {
        this.networkManager = new NetworkManager(this, false, code);
        document.getElementById('lobbyActions').style.display = 'none';
      }
    });

    document.getElementById('startMultiplayerBtn')?.addEventListener('click', () => {
      if (this.networkManager && this.networkManager.isHost) {
        this.networkManager.startGame();
      }
    });

    document.getElementById('backToMenuFromLobbyBtn')?.addEventListener('click', () => {
      if (this.networkManager) {
        this.networkManager.disconnect();
        this.networkManager = null;
      }
      document.getElementById('lobbyActions').style.display = 'flex';
      document.getElementById('roomInfo').style.display = 'none';
      const ls = document.getElementById('lobbyStatus');
      if (ls) ls.textContent = 'Wähle eine Aktion...';
      this._goMenu();
    });

    // Interaktions-Button (Mobile/Maus)
    document.getElementById('interactBtn')?.addEventListener('click', () => this._handleInteraction());

    // FIX: sprintBtn hatte keinen Listener
    const sprintBtn = document.getElementById('sprintBtn');
    if (sprintBtn) {
      sprintBtn.addEventListener('touchstart', e => { e.preventDefault(); this._touchSprinting = true; }, { passive: false });
      sprintBtn.addEventListener('touchend', () => { this._touchSprinting = false; });
      sprintBtn.addEventListener('touchcancel', () => { this._touchSprinting = false; });
    }

    // ── Joystick (Mobile) ──
    const zone = document.getElementById('joystickZone');
    const joystickBase = document.getElementById('joystickBase');
    const joystickKnob = document.getElementById('joystickKnob');
    let jox = 0, joy = 0, joystickTouchId = null;
    
    zone.addEventListener('touchstart', e => {
      e.preventDefault();
      const t = e.changedTouches[0];
      this.joystickActive = true;
      joystickTouchId = t.identifier;
      jox = t.clientX; joy = t.clientY;
      if (joystickBase) {
        joystickBase.style.left = `${jox}px`;
        joystickBase.style.top = `${joy}px`;
        joystickBase.style.display = 'flex';
      }
      if (joystickKnob) {
        joystickKnob.style.transform = '';
      }
    }, { passive: false });
    
    zone.addEventListener('touchmove', e => {
      e.preventDefault();
      if (!this.joystickActive) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === joystickTouchId) {
          const dx = t.clientX - jox, dy = t.clientY - joy;
          const R = 42, len = Math.hypot(dx, dy);
          this.joystickDX = len > R ? dx / len : dx / R;
          this.joystickDY = len > R ? dy / len : dy / R;
          if (joystickKnob) {
            joystickKnob.style.transform = `translate(${this.joystickDX * R}px, ${this.joystickDY * R}px)`;
          }
          break;
        }
      }
    }, { passive: false });
    
    const endJoy = (e) => {
      if (e) {
        let found = false;
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === joystickTouchId) found = true;
        }
        if (!found) return;
      }
      this.joystickActive = false;
      joystickTouchId = null;
      this.joystickDX = 0; this.joystickDY = 0;
      if (joystickBase) {
        joystickBase.style.display = 'none';
      }
      if (joystickKnob) {
        joystickKnob.style.transform = '';
      }
    };
    zone.addEventListener('touchend', endJoy);
    zone.addEventListener('touchcancel', endJoy);

    // ── Kamera-Drag (Touch, rechts) ──
    const camZone = document.getElementById('cameraDragZone');
    let camOx = 0, camOy = 0, camDragging = false, camTouchId = null;
    let pinchStartDist = null;
    let pinchStartCamDist = 8;

    camZone.addEventListener('touchstart', e => {
      e.preventDefault();
      if (e.targetTouches.length >= 2) {
        // Pinch-to-zoom starts
        const dx = e.targetTouches[0].clientX - e.targetTouches[1].clientX;
        const dy = e.targetTouches[0].clientY - e.targetTouches[1].clientY;
        pinchStartDist = Math.hypot(dx, dy);
        pinchStartCamDist = this.camDist;
        camDragging = false;
        camTouchId = null;
      } else {
        // Single finger drag starts
        pinchStartDist = null;
        camDragging = true;
        const t = e.targetTouches[0];
        camTouchId = t.identifier;
        camOx = t.clientX;
        camOy = t.clientY;
      }
    }, { passive: false });

    camZone.addEventListener('touchmove', e => {
      e.preventDefault();
      if (e.targetTouches.length >= 2) {
        // Pinch-to-zoom update
        const dx = e.targetTouches[0].clientX - e.targetTouches[1].clientX;
        const dy = e.targetTouches[0].clientY - e.targetTouches[1].clientY;
        const currentDist = Math.hypot(dx, dy);
        if (pinchStartDist === null) {
          pinchStartDist = currentDist;
          pinchStartCamDist = this.camDist;
        } else if (pinchStartDist > 0) {
          const factor = pinchStartDist / currentDist;
          this.camDist = Math.max(4, Math.min(16, pinchStartCamDist * factor));
        }
        camDragging = false;
      } else if (camDragging) {
        // Single finger drag update
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === camTouchId) {
            const dx = t.clientX - camOx, dy = t.clientY - camOy;
            camOx = t.clientX; camOy = t.clientY;
            this.camRotY -= dx * 0.005;
            this.camRotX -= dy * 0.005;
            this.camRotX = Math.max(-Math.PI / 2.1, Math.min(Math.PI / 4, this.camRotX));
            break;
          }
        }
      }
    }, { passive: false });

    const endCam = (e) => {
      if (e.targetTouches.length < 2) {
        pinchStartDist = null;
      }
      if (camDragging && e) {
        let found = false;
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === camTouchId) found = true;
        }
        if (found) {
          camDragging = false;
          camTouchId = null;
        }
      } else if (e.targetTouches.length === 0) {
        camDragging = false;
        camTouchId = null;
        pinchStartDist = null;
      }
    };
    camZone.addEventListener('touchend', endCam);
    camZone.addEventListener('touchcancel', endCam);

    // Mobile erkennen
    if ('ontouchstart' in window || navigator.maxTouchPoints > 0) {
      document.body.classList.add('is-mobile');
    }
  }

  _detachGameScreenResizeObserver() {
    if (this._gameScreenResizeObs) {
      this._gameScreenResizeObs.disconnect();
      this._gameScreenResizeObs = null;
    }
  }

  _attachGameScreenResizeObserver() {
    if (typeof ResizeObserver === 'undefined') return;
    this._detachGameScreenResizeObserver();
    const gs = document.getElementById('gameScreen');
    if (!gs) return;
    this._gameScreenResizeObs = new ResizeObserver(entries => {
      if (!this.renderer || !this.camera) return;
      if (this.state !== 'playing' && this.state !== 'paused') return;
      const cr = entries[0]?.contentRect;
      this._syncGameScreenLayout();
      this._onResize();
      const now = Date.now();
      if (now - this._resizeObsLogAt > 800) {
        this._resizeObsLogAt = now;
              }
    });
    this._gameScreenResizeObs.observe(gs);
  }

  _readViewportSize() {
    const vv = window.visualViewport;
    const innerW = window.innerWidth || 0;
    const innerH = window.innerHeight || 0;
    const docW = document.documentElement?.clientWidth || 0;
    const docH = document.documentElement?.clientHeight || 0;
    let w = innerW || docW;
    let h = innerH || docH;
    if (vv && vv.width >= 48 && vv.height >= 48) {
      w = vv.width;
      h = vv.height;
    } else {
      w = Math.max(innerW, docW) || w;
      h = Math.max(innerH, docH) || h;
    }
    return {
      w,
      h,
      vvW: vv?.width,
      vvH: vv?.height,
      innerW,
      innerH,
      docCW: docW,
      docCH: docH,
    };
  }

  _syncGameScreenLayout() {
    const gs = document.getElementById('gameScreen');
    if (!gs || !gs.classList.contains('active')) return;
    const { w, h } = this._readViewportSize();
    gs.style.setProperty('display', 'flex', 'important');
    gs.style.setProperty('position', 'fixed', 'important');
    gs.style.setProperty('inset', '0', 'important');
    gs.style.setProperty('width', `${w}px`, 'important');
    gs.style.setProperty('height', `${h}px`, 'important');
    gs.style.setProperty('flex-direction', 'column', 'important');
  }

  _onResize() {
    if (!this.camera || !this.renderer) return;
    let { w, h } = this._readViewportSize();
    if (w < 32) w = document.documentElement?.clientWidth || window.innerWidth || 320;
    if (h < 32) h = document.documentElement?.clientHeight || window.innerHeight || 240;
    this._syncGameScreenLayout();
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  // ─────────────────────────────────────────────
  //  BOOT
  // ─────────────────────────────────────────────
  async boot() {
    this._showOnly('loadingScreen');
    this._setLoad(10, 'Aufwärmen...');
    CG.loadingStart();

    // Shop / Profile initialisieren
    this.shopItems = [
      { id: 'cap', label: 'Cap', price: 50, emoji: '🧢' },
      { id: 'backpack', label: 'Rucksack', price: 80, emoji: '🎒' },
      { id: 'glasses', label: 'Brille', price: 60, emoji: '👓' },
    ];
    this._loadProfile();

    // Sicherheitsnetz: nach 5s Menü erzwingen
    const safetyTimer = setTimeout(() => {
      if (this.state === 'loading') {
        console.warn('[Boot] Safety timeout — forcing menu');
        this._goMenu();
      }
    }, 5000);

    // SDK v3 init (mit eigenem Timeout von 3s)
    await CG.init();

    clearTimeout(safetyTimer); // Clear early so loading big assets doesn't trigger it

    this._setLoad(40, 'Lade 3D Modelle...');
    if (typeof AssetManager !== 'undefined') {
      await AssetManager.loadAll();
    }

    this._setLoad(100, 'Los geht\'s! 🎉');
    CG.loadingStop();
    this._goMenu();
  }

  _playIntroAnd(callback) {
    if (this.introPlayed) {
      callback();
      return;
    }
    this.introPlayed = true;
    this.state = 'intro';
    this._showOnly('introScreen');
    
    const video = document.getElementById('introVideo');
    const skipBtn = document.getElementById('skipIntroBtn');
    
    let callbackFired = false;
    const finishIntro = () => {
      if (callbackFired) return;
      callbackFired = true;
      if (this.state === 'intro') {
        if (video) { try { video.pause(); video.src = ''; } catch (e) { } 
          // remove video from DOM to avoid it reappearing in some hosts
          try { video.parentNode && video.parentNode.removeChild(video); } catch (e) { }
        }
        // Hide and remove intro screen immediately
        const introEl = document.getElementById('introScreen');
        if (introEl) {
          try { introEl.style.setProperty('display', 'none', 'important'); } catch (e) { introEl.style.display = 'none'; }
          introEl.classList.remove('active');
          try { introEl.parentNode && introEl.parentNode.removeChild(introEl); } catch (e) { }
        }
        callback();
      }
    };
    
    if (video) {
      video.currentTime = 0;
      const playPromise = video.play();
      if (playPromise !== undefined) {
        playPromise.catch(() => {
          // Autoplay blocked — skip intro
          finishIntro();
        });
      }
      video.addEventListener('ended', finishIntro, { once: true });
      // Safety: if video stalls for 30s, skip it
      const safetyTimer = setTimeout(finishIntro, 30000);
      video.addEventListener('ended', () => clearTimeout(safetyTimer), { once: true });
    } else {
      finishIntro();
    }
    if (skipBtn) {
      skipBtn.addEventListener('click', finishIntro, { once: true });
    }
  }

  _setLoad(pct, msg) {
    const bar = document.getElementById('loadingBar');
    const text = document.getElementById('loadingText');
    if (bar) bar.style.width = pct + '%';
    if (text) text.textContent = msg;
  }

  // ─────────────────────────────────────────────
  //  THREE.JS INIT
  // ─────────────────────────────────────────────
  _initThree() {
    this.scene = new THREE.Scene();
    // Dunklere, atmosphärische Schul-Umgebung
    const skyColor = new THREE.Color(0x1a1f2e);
    this.scene.background = skyColor;
    this.scene.fog = new THREE.FogExp2(skyColor, 0.025);

    const { w: vw, h: vh } = this._readViewportSize();
    const aw = Math.max(32, vw || window.innerWidth || 320);
    const ah = Math.max(32, vh || window.innerHeight || 240);
    this.camera = new THREE.PerspectiveCamera(52, aw / ah, 0.1, 120);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(aw, ah);
    // FIX: Performance-Optimierung - reduziere PixelRatio auf max 1.5
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = true;
    // FIX: Einfachere Schatten für bessere Performance
    this.renderer.shadowMap.type = THREE.BasicShadowMap;
    this.renderer.outputEncoding = THREE.sRGBEncoding;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // FIX: Niedrigere Exposure gegen Überbelichtung
    this.renderer.toneMappingExposure = 0.6;

    // FIX: Niedrigere Lichtintensitäten für bessere Performance
    this.ambientLight = new THREE.AmbientLight(0xf5efe4, 0.3);
    this.scene.add(this.ambientLight);

    // Sanftes Hemispheric Light für Boden/Himmel-Kontrast
    this.hemiLight = new THREE.HemisphereLight(0xb7c4d8, 0x2b2624, 0.25);
    this.scene.add(this.hemiLight);

    // Directional Light für Schatten und gerichtete Beleuchtung
    this.sunLight = new THREE.DirectionalLight(0xfff1d0, 0.25);
    this.sunLight.position.set(12, 22, 10);
    this.sunLight.castShadow = true;
    // FIX: Kleinere Shadow-Map für bessere Performance
    Object.assign(this.sunLight.shadow.mapSize, { width: 1024, height: 1024 });
    this.sunLight.shadow.camera.left = -40;
    this.sunLight.shadow.camera.right = 40;
    this.sunLight.shadow.camera.top = 40;
    this.sunLight.shadow.camera.bottom = -40;
    this.sunLight.shadow.camera.far = 60;
    this.sunLight.shadow.bias = -0.0008;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);

    const floorMat = TextureFactory.createLinoleumFloor();
    if (floorMat.map) {
      floorMat.map = floorMat.map.clone();
      floorMat.map.repeat.set(32, 32);
    }
    this.baseFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(200, 200),
      floorMat
    );
    this.baseFloor.rotation.x = -Math.PI / 2;
    this.baseFloor.receiveShadow = true;
    this.scene.add(this.baseFloor);

    this.particles = new ParticleSystem(this.scene);
    this.canvas.style.cursor = 'crosshair';
  }


  // ─────────────────────────────────────────────
  //  SCREEN-STEUERUNG
  // ─────────────────────────────────────────────

  // FIX: rankUpScreen fehlt in original _showOnly
  _showOnly(id) {
    const screens = {
      introScreen:   'flex',
      loadingScreen: 'flex',
      startScreen:   'flex',
      gameScreen:    'flex',
      pauseScreen:   'flex',
      gameOverScreen:'flex',
      rankUpScreen:  'flex',
      victoryScreen: 'flex',
      lobbyScreen:   'flex',
      levelPathScreen: 'flex',
      dailyBonusModal: 'flex',
    };
    Object.keys(screens).forEach(sid => {
      const el = document.getElementById(sid);
      if (!el) return;
      el.style.display = (sid === id) ? screens[sid] : 'none';
      // Auch class für CSS-Animationen
      el.classList.toggle('active', sid === id);
    });
  }

  _goMenu() {
    this._detachGameScreenResizeObserver();
    if (this.animId) { cancelAnimationFrame(this.animId); this.animId = null; }
    CG.gameplayStop();
    this.state = 'menu';

    // Stamina-Bar ausblenden
    document.getElementById('staminaContainer')?.classList.remove('visible');
    const alarmOv = document.getElementById('alarmOverlay');
    if (alarmOv) { alarmOv.classList.remove('active'); alarmOv.classList.remove('damage-flash'); }

    // Alle Screens hart ausblenden
    ['introScreen','loadingScreen','gameScreen','pauseScreen','gameOverScreen','rankUpScreen','lobbyScreen','victoryScreen','levelPathScreen'].forEach(id => {
      const el = document.getElementById(id);
      if (el) { el.style.cssText += ';display:none!important'; el.classList.remove('active'); }
    });

    // Startscreen hart einblenden
    const ss = document.getElementById('startScreen');
    if (ss) {
      ss.style.cssText = 'display:flex!important;position:fixed;inset:0;z-index:10;flex-direction:column;align-items:center;justify-content:center;';
      ss.classList.add('active');
    }

    this._updateRankDisplay();
    // Prüfe täglichen Bonus
    this._checkDailyBonus();
  }

  // ─────────────────────────────────────────────
  //  TÄGLICHER BONUS
  // ─────────────────────────────────────────────
  _checkDailyBonus() {
    const bonuses = [50, 75, 100, 150, 200, 250, 500];
    const now = Date.now();
    let data;
    try {
      data = JSON.parse(localStorage.getItem('se3d_daily') || 'null');
    } catch(e) { data = null; }

    if (!data) data = { lastClaim: 0, streak: 0 };

    const hoursSince = (now - data.lastClaim) / 3600000;
    if (hoursSince < 20) return; // Weniger als 20h → kein Bonus

    // Streak berechnen
    if (hoursSince > 48) data.streak = 0; // Streak gebrochen
    const streakDay  = Math.min(data.streak, bonuses.length - 1);
    const bonusCoins = bonuses[streakDay];

    // Streak-Row rendern
    const row = document.getElementById('dailyStreakRow');
    if (row) {
      row.innerHTML = bonuses.map((b, i) => `
        <div style="
          width:36px; height:36px; border-radius:8px;
          background:${i < streakDay ? '#00e676' : i === streakDay ? '#ffcf40' : '#334455'};
          display:flex; align-items:center; justify-content:center;
          font-size:11px; font-weight:700; color:#111;
        ">T${i+1}</div>
      `).join('');
    }

    document.getElementById('dailyBonusDay').textContent = `Tag ${streakDay + 1} — Streak: ${data.streak + 1} 🔥`;
    document.getElementById('dailyBonusAmount').textContent = `+${bonusCoins} 🪙`;

    const claimBtn = document.getElementById('dailyBonusClaimBtn');
    if (claimBtn) {
      claimBtn.onclick = () => {
        data.lastClaim = now;
        data.streak    = data.streak + 1;
        localStorage.setItem('se3d_daily', JSON.stringify(data));
        if (this.profile) {
          this.profile.coins = (this.profile.coins || 0) + bonusCoins;
          this._saveProfile();
        }
        document.getElementById('dailyBonusModal').style.display = 'none';
        this._showToast(`+${bonusCoins} 🪙 Tagesbonus!`, '#ffcf40', 3000);
      };
    }

    // Modal anzeigen (nach kurzer Verzögerung auf Start-Screen)
    setTimeout(() => {
      document.getElementById('dailyBonusModal').style.display = 'flex';
      document.getElementById('dailyBonusModal').classList.add('active');
    }, 800);
  }

  _closePause() {
    const ps = document.getElementById('pauseScreen');
    if (ps) { ps.style.display = 'none'; ps.classList.remove('active'); }
  }

  _updateRankDisplay() {
    const rank = getRank(this.level);
    const startEmoji = document.getElementById('startRankEmoji');
    const startName = document.getElementById('startRankName');
    const startLevel = document.getElementById('startRankLevel');
    if (startEmoji) startEmoji.textContent = rank.emoji;
    if (startName) startName.textContent = rank.name;
    if (startLevel) startLevel.textContent = 'Level ' + this.level;

    const hudRank = document.getElementById('hudRank');
    if (hudRank) hudRank.textContent = rank.emoji;
  }

  // ─────────────────────────────────────────────
  //  SPIELFLUSS
  // ─────────────────────────────────────────────
  _startGame() {
      if (this.animId) { cancelAnimationFrame(this.animId); this.animId = null; }

    // Three.js beim ersten Spielstart initialisieren (nicht beim Boot)
    if (!this.scene) {
      try {
        this._initThree();
                this.audio.setMuted(CG.isMuted());
        CG.addSettingsChangeListener(s => this.audio.setMuted(s?.muteAudio === true));
      } catch (e) {
                console.error('[startGame] _initThree Fehler:', e);
        return; // Ohne Three.js können wir nicht spielen
      }
    }

    // Alle Overlays wegblenden
    ['gameOverScreen', 'pauseScreen', 'rankUpScreen', 'levelPathScreen'].forEach(id => {
      const el = document.getElementById(id);
      if (el) { el.style.display = 'none'; el.classList.remove('active'); }
    });
    // Force-hide potential lingering overlays (use !important to override inline cssText with !important)
    ['loadingScreen', 'startScreen', 'introScreen'].forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        try { el.style.setProperty('display', 'none', 'important'); } catch (e) { el.style.display = 'none'; }
        el.classList.remove('active');
      }
    });
    const gs = document.getElementById('gameScreen');
    if (gs) {
      // Ensure game screen is visible even if other screens used !important inline styles
      try { gs.style.setProperty('display', 'flex', 'important'); } catch (e) { gs.style.display = 'flex'; }
      gs.removeAttribute('style');
      gs.classList.add('active');
      this._syncGameScreenLayout();
    }
    // Defensive cleanup: remove loading/intro overlays from DOM to avoid z-index issues
    try { document.getElementById('loadingScreen')?.parentNode?.removeChild(document.getElementById('loadingScreen')); } catch (e) {}
    try { document.getElementById('introScreen')?.parentNode?.removeChild(document.getElementById('introScreen')); } catch (e) {}
    // Ensure canvas is above any leftover UI
    try { this.canvas.style.zIndex = 5; } catch (e) {}
    if (this.renderer && this.camera) this._onResize();
    requestAnimationFrame(() => {
      if (this.renderer && this.camera) {
        this._syncGameScreenLayout();
        this._onResize();
      }
    });

    this._attachGameScreenResizeObserver();

    const gr = gs?.getBoundingClientRect();
    
    document.getElementById('levelDisplay').textContent = this.level;
    const fd = document.getElementById('floorDisplay');
    if (fd) fd.textContent = this.currentFloor === 2 ? 'OG' : 'EG';

    if (this.level === 1) {
      this.timeSurvived = 0;
      this.toolsCollected = 0;
    }

    // Spieler-Status zurücksetzen
    this.hasShield = false;
    this.speedBoostEnd = 0;
    this.activeToolKey = null;
    this.isHidden = false;
    this.isSprinting = false;
    this._touchSprinting = false;
    this.stamina = CONFIG.STAMINA_MAX;
    this._alarmT = 0;
    this._alarmSoundT = 0;
    this._stepTimer = 0;

    this._updateToolHUD(null);
    this._updateStaminaBar();
    document.getElementById('stealthIndicator')?.classList.remove('visible');
    const interactPrompt = document.getElementById('interactPrompt');
    if (interactPrompt) interactPrompt.style.display = 'none';
    // Stamina-Bar erst nach kurzer Verzögerung einblenden
    setTimeout(() => {
      const sc = document.getElementById('staminaContainer');
      if (sc) sc.classList.add('visible');
    }, 800);
    document.getElementById('hideBtn')?.classList.remove('active');
    document.getElementById('alarmOverlay')?.classList.remove('active');

    try {
      this._buildLevel();
          } catch (e) {
            throw e;
    }
    this._updateRankDisplay();

    this.state = 'playing';
    this.lastTime = performance.now();
    // Start SDK gameplay; also schedule a short retry in case an external SDK call immediately stops it.
    try { CG.gameplayStart(); } catch (e) { console.warn('[StartGame] CG.gameplayStart error', e); }
    setTimeout(() => { try { CG.gameplayStart(); } catch (e) { console.warn('[StartGame] CG.gameplayStart retry error', e); } }, 120);
    this.audio.resume();
    this.audio.bell();
    this.canvas.style.cursor = 'crosshair';
    this._loop();
  }

  _pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    CG.gameplayStop();
    if (this.animId) { cancelAnimationFrame(this.animId); this.animId = null; }
    this.canvas.style.cursor = 'default';
    const ps = document.getElementById('pauseScreen');
    if (ps) { ps.style.display = 'flex'; ps.classList.add('active'); }
  }

  _resume() {
    if (this.state !== 'paused') return;
    const ps = document.getElementById('pauseScreen');
    if (ps) { ps.style.display = 'none'; ps.classList.remove('active'); }
    this.state = 'playing';
    this.lastTime = performance.now();
    CG.gameplayStart();
    this.canvas.style.cursor = 'crosshair';
    this._loop();
  }

  // FIX: rankUpContinueBtn ruft jetzt diese Methode auf
  _dismissRankUp() {
    const ru = document.getElementById('rankUpScreen');
    if (ru) { ru.style.display = 'none'; ru.classList.remove('active'); }
    this._startGame();
  }

  // ─────────────────────────────────────────────
  //  AUSSENBEREICH-SZENE (Escape-Ending)
  // ─────────────────────────────────────────────
  _buildOutdoorScene() {
    // Himmel
    this.scene.background = new THREE.Color(0x87ceeb);
    this.scene.fog = new THREE.FogExp2(0x87ceeb, 0.012);

    // Boden: Gras
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x4a8c3f, roughness: 0.9 });
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), grassMat);
    grass.rotation.x = -Math.PI / 2;
    grass.receiveShadow = true;
    this.scene.add(grass);

    // Weg (grauer Pfad gerade nach vorne)
    const pathMat = new THREE.MeshStandardMaterial({ color: 0xb0a090, roughness: 0.85 });
    const path = new THREE.Mesh(new THREE.PlaneGeometry(3, 60), pathMat);
    path.rotation.x = -Math.PI / 2;
    path.position.set(0, 0.01, 20);
    this.scene.add(path);

    // Bäume (procedural, kein Asset nötig)
    const treePositions = [
      [-5, 5], [-8, 10], [-4, 18], [-9, 25], [-6, 32],
      [5, 5],  [8, 12],  [4, 20],  [9, 28],  [6, 35],
    ];
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3d1e, roughness: 0.9 });
    const leafMat  = new THREE.MeshStandardMaterial({ color: 0x2d7a2d, roughness: 0.8 });
    treePositions.forEach(([x, z]) => {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 2.2, 7), trunkMat);
      trunk.position.set(x, 1.1, z);
      trunk.castShadow = true;
      this.scene.add(trunk);
      const leaves = new THREE.Mesh(new THREE.SphereGeometry(1.4 + Math.random() * 0.4, 7, 6), leafMat);
      leaves.position.set(x, 3.2 + Math.random() * 0.4, z);
      leaves.castShadow = true;
      this.scene.add(leaves);
    });

    // Sonne heller
    const sun = new THREE.DirectionalLight(0xfff5cc, 1.4);
    sun.position.set(10, 30, 10);
    sun.castShadow = true;
    this.scene.add(sun);

    // Spieler-Zielposition: geradeaus laufen bis z=50
    this._outdoorTargetZ = 50;
  }

  _startEscapeSequence() {
    this.state = 'escaping';
    // Alle Lehrer stoppen
    this.npcs.forEach(n => { if (n.isTeacher) n.frozen = true; });

    // Szene zu Außenbereich wechseln - aufräumen
    if (this.schoolBuilder) {
      this.schoolBuilder.dispose();
      this.schoolBuilder = null;
    }
    this.walls = [];
    this.npcs.forEach(n => this.scene.remove(n.group)); this.npcs = [];
    this._extraMeshes.forEach(m => this.scene.remove(m)); this._extraMeshes = [];

    this._buildOutdoorScene();
    this._showToast('🌳 Endlich frei!', '#00e676', 4000);

    // Spieler automatisch nach vorne bewegen
    this._escapeTimer = 4.0; // Sekunden bis Victory-Screen
  }

  async _levelComplete() {
    if (this.state === 'complete') return;
    this.state = 'complete';
    CG.gameplayStop();
    if (this.animId) { cancelAnimationFrame(this.animId); this.animId = null; }
    this.audio.win();
    CG.happytime();

    this.playerBlob.rotation.y = this.playerObj.rotation.y;
    this.playerObj.position.add(this.velocity);

    if (this.networkManager && !this.isHidden) {
      this.networkManager.sendMove(this.playerObj.position.x, this.playerObj.position.y, this.playerObj.position.z, this.playerObj.rotation.y, this.isSprinting);
    }
    
    if (this.isMultiplayer && this.myRole === 'teacher' && !this.isHidden) {
      Object.keys(this.networkPlayers || {}).forEach(peerId => {
        const pObj = this.networkPlayers[peerId];
        if (pObj && pObj.visible) {
          const dist = Math.hypot(this.playerObj.position.x - pObj.position.x, this.playerObj.position.z - pObj.position.z);
          if (dist < 2.0) {
            this.networkManager.sendCatch(peerId);
            pObj.visible = false; 
          }
        }
      });
    }

    // Konfetti 1.5 s rendern
    const confettiEnd = performance.now() + 1500;
    await new Promise(resolve => {
      const tick = () => {
        const now = performance.now();
        const dt = Math.min((now - this.lastTime) / 1000, 0.1);
        this.lastTime = now;
        this.particles.update(dt);
        this.renderer.render(this.scene, this.camera);
        if (now < confettiEnd) requestAnimationFrame(tick);
        else resolve();
      };
      this.lastTime = performance.now();
      tick();
    });

    // Rang prüfen BEVOR level erhöht wird
    const oldRankIdx = getRankIndex(this.level);
    this.level++;
    // FIX: Level-Fortschritt speichern nach Abschluss
    this._saveLevel();
    // Belohnung: Coins für abgeschlossene Level
    try {
      const coinsEarned = 10 + this.level * 5;
      this.profile = this.profile || { coins: 0, unlocked: ['default'], equipped: {} };
      this.profile.coins = (this.profile.coins || 0) + coinsEarned;
      this._saveProfile();
      this._showToast('+' + coinsEarned + ' Münzen', '#ffcf40');
    } catch (e) { console.warn('Could not award coins', e); }
    const newRankIdx = getRankIndex(this.level);

    await CG.requestAd('midgame');

    if (this.level > CONFIG.VICTORY_LEVEL) {
      this._showVictory();
      return;
    }

    // FIX: Rang-Aufstieg wird jetzt korrekt ausgelöst
    if (newRankIdx > oldRankIdx) {
      this._showRankUp(RANKS[newRankIdx]);
    } else {
      // Zeige Level-Pfad nach dem Spiel
      setTimeout(() => this._showLevelPath(), 2500);
    }
  }

  _showLevelPath() {
    this._showOnly('levelPathScreen');
    const container = document.getElementById('levelPathContainer');
    if (!container) return;

    const maxLevels = CONFIG.VICTORY_LEVEL;
    const unlockedLevel = this.level;

    // Coins pro Level-Node (im localStorage gespeichert)
    const levelCoins = JSON.parse(localStorage.getItem('se3d_levelCoins') || '{}');

    let html = '<div style="display:flex; align-items:center; gap:0; min-width:max-content; padding:0 20px;">';
    for (let i = 1; i <= maxLevels; i++) {
      const isUnlocked = i <= unlockedLevel;
      const isCurrent  = i === unlockedLevel;
      const coins      = 50 + (i - 1) * 15; // Coins für dieses Level
      const collected  = levelCoins[i] || false;

      const nodeColor  = isUnlocked ? '#00e676' : '#334455';
      const pulse      = isCurrent  ? 'animation:pulse 1s infinite;' : '';
      const coinIcon   = collected  ? '✅' : `+${coins}🪙`;

      html += `
        <div style="display:flex;flex-direction:column;align-items:center;gap:6px;">
          <div style="font-size:11px;color:#ffcf40;">${coinIcon}</div>
          <div onclick="window._game?.onLevelNodeClick(${i})" style="
            width:48px; height:48px; border-radius:50%;
            background:${nodeColor};
            border:3px solid ${isCurrent ? '#ffcf40' : nodeColor};
            display:flex; align-items:center; justify-content:center;
            font-weight:700; font-size:16px; color:#fff;
            cursor:${isUnlocked ? 'pointer' : 'default'};
            ${pulse}
            box-shadow: ${isCurrent ? '0 0 16px #ffcf40' : 'none'};
          ">${i}</div>
        </div>
      `;
      if (i < maxLevels) {
        html += `<div style="width:32px;height:3px;background:${i < unlockedLevel ? '#00e676' : '#334455'};margin-top:24px;flex-shrink:0;"></div>`;
      }
    }
    html += '</div>';
    container.innerHTML = html;

    // Coins für aktuelles Level vergeben (einmalig)
    if (!levelCoins[unlockedLevel]) {
      const earned = 50 + (unlockedLevel - 1) * 15;
      levelCoins[unlockedLevel] = true;
      localStorage.setItem('se3d_levelCoins', JSON.stringify(levelCoins));
      if (this.profile) {
        this.profile.coins = (this.profile.coins || 0) + earned;
        this._saveProfile();
      }
      this._showToast(`+${earned} 🪙 Level ${unlockedLevel} freigeschaltet!`, '#ffcf40');
    }
  }

  onLevelNodeClick(lvl) {
    if (lvl > this.level) return;
    this.level = lvl;
    this._startGame();
  }

  // FIX: Diese Methode wurde nie aufgerufen — jetzt aufgerufen in _levelComplete
  _showRankUp(rank) {
    this.state = 'rankup';
    this.audio.rankUp();
    document.getElementById('rankUpEmoji').textContent = rank.emoji;
    document.getElementById('rankUpName').textContent = rank.name;
    document.getElementById('rankUpReward').textContent = '🎉 Du hast Level ' + this.level + ' erreicht!';
    const ru = document.getElementById('rankUpScreen');
    if (ru) { ru.style.display = 'flex'; ru.classList.add('active'); }
  }

  _showVictory() {
    this.state = 'victory';
    this.audio.rankUp();
    document.getElementById('victoryTitle').textContent = 'GESCHAFFT!';
    document.getElementById('victoryMessage').textContent = 'Du hast die Schule erfolgreich entkommen!';
    document.getElementById('victoryCoins').textContent = '🏆 Finale Belohnung: Level ' + this.level;
    const vs = document.getElementById('victoryScreen');
    if (vs) { vs.style.display = 'flex'; vs.classList.add('active'); }
  }

  async _gameOver() {
    if (this.state === 'gameover') return;

    // Schild absorbiert einen Treffer
    if (this.hasShield) {
      this.hasShield = false;
      this.activeToolKey = null;
      this._updateToolHUD(null);
      this.audio.pop();
      if (this.playerObj)
        this.particles.spawnPickupBurst(this.playerObj.position.x, 1, this.playerObj.position.z, 0x40a9ff);
      this.playerObj.position.z -= 2;
      this._showToast('🛡️ Schild hat getroffen!', '#40a9ff');
      return;
    }

    this.state = 'gameover';
    CG.gameplayStop();
    this.audio.caught();
    if (this.animId) { cancelAnimationFrame(this.animId); this.animId = null; }

    const rank = getRank(this.level);
    document.getElementById('finalLevel').textContent = this.level;
    document.getElementById('finalTime').textContent = Math.floor(this.timeSurvived) + 's';
    document.getElementById('finalRank').textContent = rank.emoji;
    const gos = document.getElementById('gameOverScreen');
    if (gos) { gos.style.display = 'flex'; gos.classList.add('active'); }
    this.canvas.style.cursor = 'default';
  }

  // ─────────────────────────────────────────────
  //  LEVEL BAUEN (SchoolBuilder-basiert)
  // ─────────────────────────────────────────────
  _buildLevel() {
    // ── Alles aufräumen ──
    this.walls = [];
    this.npcs.forEach(n => this.scene.remove(n.group)); this.npcs = [];
    this.toolPickups.forEach(t => this.scene.remove(t.group)); this.toolPickups = [];
    this._extraMeshes.forEach(m => this.scene.remove(m)); this._extraMeshes = [];

    if (this.playerObj) { this.scene.remove(this.playerObj); this.playerObj = null; }
    if (this.exitMesh) { this.scene.remove(this.exitMesh); this.exitMesh = null; }

    // Alten SchoolBuilder entsorgen
    if (this.schoolBuilder) {
      this.schoolBuilder.dispose();
      this.schoolBuilder = null;
    }

    this.hidingSpots = [];
    this._waypoints = [];
    this._doorTriggers = [];

    // ── Prozedurale Texturen generieren ──
    this.textureSet = TextureFactory.createTextureSet();

    // ── SchoolBuilder erstellen und Level bauen ──
    this.schoolBuilder = new SchoolBuilder(this.scene);
    const rooms = this.schoolBuilder.buildHLayout(this.level || 1);
    const debugMsg1 = `[DEBUG] Level ${this.level}: ${rooms?.length} rooms, ${this.schoolBuilder.wallMeshes?.length} walls`;
    console.log(debugMsg1);
    this._showToast(debugMsg1, '#ffcf40', 5000); // Zeige auf Bildschirm
    this.schoolBuilder.buildGeometry(this.textureSet);
    const debugMsg2 = `[DEBUG] Geometry: ${this.schoolBuilder.wallMeshes?.length} meshes`;
    console.log(debugMsg2);
    this._showToast(debugMsg2, '#40a9ff', 5000);

    // Waypoints und HidingSpots sammeln
    this._waypoints = this.schoolBuilder.getWaypoints();
    const rawHidingSpots = this.schoolBuilder.getHidingSpots();
    
    // Interactable Objects generieren
    if (this.interactables) {
      this.interactables.forEach(obj => this.scene.remove(obj.group));
    }
    this.interactables = [];
    
    rawHidingSpots.forEach(s => {
      let rot = 0;
      if (s.x < -2) rot = Math.PI / 2;
      else if (s.x > 2) rot = -Math.PI / 2;
      
      if (s.type === 'locker' || s.type === 'cubicle') {
        const locker = new Locker(this, s.x, s.z, rot);
        this.interactables.push(locker);
      }
    });

    const classRooms = rooms.filter(r => r.type === ROOM_TYPES.CLASSROOM);
    // Spawne im letzen (hintersten) Klassenzimmer, um Exploration zu garantieren
    const startRoom = classRooms[classRooms.length - 1] || rooms[0];

    rooms.forEach(r => {
      if (r.type === ROOM_TYPES.CLASSROOM) this._populateClassroom(r, r === startRoom);
      if (r.type === ROOM_TYPES.TEACHER_ROOM) this._populateTeacherRoom(r);
    });

    // Wände für Kollision registrieren (Phase 2: WallCollider)
    this.walls = this._buildWallColliders(rooms);

    // ── Ausgang erstellen (Phase 3: Glow-Shader + Phase 4: Pulsieren) ──
    const exitRoom = rooms.find(r => r.type === ROOM_TYPES.EXIT);
    if (exitRoom) {
      // Haupt-Exit-Disc
      const exitGeo = new THREE.CylinderGeometry(1.2, 1.2, 0.3, 32);
      const exitMat = new THREE.MeshStandardMaterial({
        color: 0x00e676, emissive: 0x00e676, emissiveIntensity: 1.2,
        roughness: 0.1, metalness: 0.4,
      });
      this.exitMesh = new THREE.Mesh(exitGeo, exitMat);
      this.exitMesh.position.set(exitRoom.x, 0.15, exitRoom.z);
      this.exitMesh.userData = { x: exitRoom.x, z: exitRoom.z };
      this.scene.add(this.exitMesh);

      // Phase 3.2: Glow-Halo um den Exit (rotiert/skaliert mit dem exitMesh)
      const exitGlow = this._createGlowMesh(exitGeo, 0x00e676);
      this.exitMesh.add(exitGlow);

      // Glow-Ring 1 (äußerer Halo)
      const glowRing1 = new THREE.Mesh(
        new THREE.TorusGeometry(1.6, 0.12, 8, 48),
        new THREE.MeshBasicMaterial({ color: 0x00e676, transparent: true, opacity: 0.6 })
      );
      glowRing1.rotation.x = Math.PI / 2;
      glowRing1.position.set(exitRoom.x, 0.2, exitRoom.z);
      glowRing1.userData.isExitGlow = true;
      glowRing1.userData.glowPhase = 0;
      this.scene.add(glowRing1);
      this._extraMeshes.push(glowRing1);

      // Glow-Ring 2 (innerer Halo, versetzt)
      const glowRing2 = new THREE.Mesh(
        new THREE.TorusGeometry(1.0, 0.08, 8, 48),
        new THREE.MeshBasicMaterial({ color: 0x80ffbb, transparent: true, opacity: 0.5 })
      );
      glowRing2.rotation.x = Math.PI / 2;
      glowRing2.position.set(exitRoom.x, 0.25, exitRoom.z);
      glowRing2.userData.isExitGlow = true;
      glowRing2.userData.glowPhase = Math.PI; // Versetzt
      this.scene.add(glowRing2);
      this._extraMeshes.push(glowRing2);

      // Ausgang-Pfeil
      const arrowGeo = new THREE.ConeGeometry(0.46, 0.9, 4);
      const arrowMat = new THREE.MeshBasicMaterial({ color: 0x00e676 });
      const arrow = new THREE.Mesh(arrowGeo, arrowMat);
      arrow.position.set(exitRoom.x, 4.5, exitRoom.z);
      arrow.rotation.z = Math.PI;
      arrow.userData.isArrow = true;
      this.scene.add(arrow);
      this._extraMeshes.push(arrow);

      // Starkes SpotLight am Ausgang (Glow-Effekt)
      const exitSpot = new THREE.SpotLight(0x00e676, 3.5, 10, 0.5, 0.6, 1.2);
      exitSpot.position.set(exitRoom.x, 5, exitRoom.z);
      exitSpot.target.position.set(exitRoom.x, 0, exitRoom.z);
      exitSpot.userData.isFlickering = false;
      exitSpot.userData.isExitLight = true;
      exitSpot.userData.baseIntensity = 3.5;
      this.scene.add(exitSpot);
      this.scene.add(exitSpot.target);
      this._extraMeshes.push(exitSpot);

      // Zweites PointLight für Boden-Glow
      const exitPointLight = new THREE.PointLight(0x00e676, 2.0, 6);
      exitPointLight.position.set(exitRoom.x, 0.5, exitRoom.z);
      exitPointLight.userData.isExitLight = true;
      exitPointLight.userData.baseIntensity = 2.0;
      this.scene.add(exitPointLight);
      this._extraMeshes.push(exitPointLight);
    }

    // ── Atmosphärische Beleuchtung für Räume ──
    // FIX: Begrenzte Lichtanzahl gegen WebGL Uniform-Limit
    let lightsAdded = 0;
    const MAX_LIGHTS = 16; // WebGL-Limit für PointLights
    rooms.forEach(room => {
      if (lightsAdded >= MAX_LIGHTS) return;
      if (room.type === ROOM_TYPES.CLASSROOM) {
        // FIX: Niedrigere Lichtintensität gegen Überbelichtung
        const classLight = new THREE.PointLight(0xffd99a, 0.4, 9);
        classLight.position.set(room.x, 2.8, room.z);
        this.scene.add(classLight);
        this._extraMeshes.push(classLight);
        lightsAdded++;
      } else if (room.type === ROOM_TYPES.TEACHER_ROOM && lightsAdded < MAX_LIGHTS) {
        // Helleres Licht im Lehrerzimmer
        const teacherLight = new THREE.PointLight(0xffffff, 0.5, 10);
        teacherLight.position.set(room.x, 3, room.z);
        this.scene.add(teacherLight);
        this._extraMeshes.push(teacherLight);
        lightsAdded++;
      }
    });
    // Debug-Log für Lichtanzahl
    const lightMsg = `[DEBUG] Lights: ${lightsAdded}/${MAX_LIGHTS}`;
    console.log(lightMsg);
    this._showToast(lightMsg, '#00e676', 5000);

    // Phase 3: Flackernde Deckenlampen in Fluren
    this._createCeilingLamps(rooms);

    // ── Spieler erstellen (im Klassenzimmer starten) ──
    // Stockwerk-basierter Spawn (ab Level 8 im Obergeschoss)
    const spawnFloor = this.level >= 8 ? 2 : 1;
    this.currentFloor = spawnFloor;
    const baseZ = startRoom ? startRoom.z + 0.35 : -11.65;
    const spawnZ = spawnFloor === 2 ? -5 : baseZ;
    const spawnX = startRoom ? startRoom.x + (startRoom.x < 0 ? 2.75 : -2.75) : -3.25;
    this._createPlayer(spawnX, spawnZ);
    if (spawnFloor === 2) this.playerObj.position.y = 4.0;
    this.velocity.set(0, 0, 0);

    // ── NPCs mit Waypoint-System ──
    if (!this.isMultiplayer && startRoom) {
      const frontZ = startRoom.z - startRoom.depth / 2 + 1.05;
      this._createNPC(startRoom.x - 2.0, frontZ, true, {
        patrolRoute: [
          { x: startRoom.x - 2.0, z: frontZ },
          { x: startRoom.x + 1.8, z: frontZ + 0.15 },
          { x: startRoom.x + 0.4, z: frontZ + 0.75 },
        ],
        canChase: false,
        canCatch: false,
        patrolPause: 0.25,
      });
    }

    // Lehrer-Stats nach Level skalieren (Schwierigkeit steigt mit jedem Level)
    const lvl = this.level;
    const baseTeacherSpeed = CONFIG.TEACHER_SPEED;
    const baseTeacherVision = 7;
    const baseAlertDelay = 900;

    // Schwierigkeitssteigerung basierend auf Level-Layout
    const layoutMultiplier = getLevelLayout(lvl) === LEVEL_LAYOUTS.LAYOUT_1 ? 1.0 :
                            getLevelLayout(lvl) === LEVEL_LAYOUTS.LAYOUT_2 ? 1.1 :
                            getLevelLayout(lvl) === LEVEL_LAYOUTS.LAYOUT_3 ? 1.2 :
                            getLevelLayout(lvl) === LEVEL_LAYOUTS.LAYOUT_4 ? 1.35 : 1.5;

    const teacherSpeed    = Math.min(10.0, baseTeacherSpeed * layoutMultiplier + lvl * 0.15);
    const teacherVision   = Math.min(26, baseTeacherVision + lvl * 1.2);   // Sichtweite in Three.js-Units
    const teacherCount    = 1 + Math.floor((lvl + 2) / 3);     // 1→Level 1-2, 2→Level 3-5, 3→Level 6-8, 4→Level 9+
    const alertDelay      = Math.max(150, baseAlertDelay - lvl * 60);  // ms bis Alarm ausgelöst

    const numTeachers = this.isMultiplayer ? 0 : Math.min(teacherCount, 4);
    const numStudents = this.isMultiplayer ? 0 : Math.min(1 + Math.floor(this.level / 4), 3);

    const safeWaypoints = this._waypoints.filter(wp => Math.hypot(wp.x - spawnX, wp.z - spawnZ) > 9);

    // Lehrer patrouillieren auf Flur-Waypoints
    for (let i = 0; i < numTeachers; i++) {
      const startWaypoint = safeWaypoints[i % safeWaypoints.length];
      if (startWaypoint) {
        this._createNPC(startWaypoint.x, startWaypoint.z, true, {
          speed: teacherSpeed,
          vision: teacherVision,
          alertDelay: alertDelay,
          // Ab Level 8 im Obergeschoss spawnen
          floor: (lvl >= 8 && i % 2 === 0) ? 2 : 1,
        });
      }
    }

    // Schüler patrouillieren zufällig
    for (let i = 0; i < numStudents; i++) {
      const startWaypoint = safeWaypoints[Math.floor(Math.random() * safeWaypoints.length)];
      if (startWaypoint) this._createNPC(startWaypoint.x, startWaypoint.z, false);
    }

    // ── Tool-Pickups platzieren ──
    const toolTypes = ['speed', 'shield', 'star'];
    const pickupSpots = rooms
      .filter(r => r.type !== ROOM_TYPES.EXIT)
      .flatMap(r => {
        const hw = r.width / 2 - 1;
        const hd = r.depth / 2 - 1;
        return [
          { x: r.x + hw * 0.5, z: r.z + hd * 0.5 },
          { x: r.x - hw * 0.5, z: r.z - hd * 0.5 },
        ];
      })
      .filter(s => Math.hypot(s.x, s.z + 14) > 5); // Abstand vom Spawn

    for (let i = 0; i < Math.min(4 + this.level, pickupSpots.length); i++) {
      this._createPickup(pickupSpots[i].x, pickupSpots[i].z, toolTypes[i % toolTypes.length]);
    }

    // Kamera zurücksetzen
    this.camRotY = Math.PI;
    this.camRotX = -0.3;
    this.camDist = 8;
    this._updateCamera();
  }

  _addSceneExtra(obj) {
    this.scene.add(obj);
    this._extraMeshes.push(obj);
    return obj;
  }

  _populateClassroom(room, isStartRoom = false) {
    const frontZ = room.z - room.depth / 2;
    const backZ = room.z + room.depth / 2;
    const boardMat = new THREE.MeshStandardMaterial({ color: 0x213f35, roughness: 0.9 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xd6bd84, roughness: 0.72 });
    const chalkMat = new THREE.MeshBasicMaterial({ color: 0xf2efe1 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x876143, roughness: 0.78 });
    const paperMat = new THREE.MeshStandardMaterial({ color: 0xf8f0d8, roughness: 0.86 });

    const boardGroup = new THREE.Group();
    const board = new THREE.Mesh(new THREE.BoxGeometry(4.8, 1.25, 0.08), boardMat);
    board.position.set(room.x, 2.05, frontZ + 0.12);
    board.castShadow = true;
    board.receiveShadow = true;
    boardGroup.add(board);

    const tray = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.08, 0.18), trimMat);
    tray.position.set(room.x, 1.35, frontZ + 0.22);
    tray.castShadow = true;
    boardGroup.add(tray);

    for (let i = 0; i < 3; i++) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(1.1 + i * 0.35, 0.035, 0.02), chalkMat);
      line.position.set(room.x - 1.55 + i * 1.05, 2.18 - i * 0.16, frontZ + 0.27);
      boardGroup.add(line);
    }
    this._addSceneExtra(boardGroup);

    const teacherDesk = new THREE.Group();
    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.16, 0.85), woodMat);
    deskTop.position.set(room.x, 0.88, frontZ + 1.45);
    deskTop.castShadow = true;
    deskTop.receiveShadow = true;
    teacherDesk.add(deskTop);
    [-0.9, 0.9].forEach(lx => {
      [-0.28, 0.28].forEach(lz => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.78, 0.12), woodMat);
        leg.position.set(room.x + lx, 0.4, frontZ + 1.45 + lz);
        leg.castShadow = true;
        teacherDesk.add(leg);
      });
    });
    const papers = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.035, 0.38), paperMat);
    papers.position.set(room.x - 0.45, 1.0, frontZ + 1.34);
    papers.castShadow = true;
    teacherDesk.add(papers);
    this._addSceneExtra(teacherDesk);

    const columns = room.x < 0
      ? [room.x - 1.45, room.x + 1.05]
      : [room.x + 1.45, room.x - 1.05];
    const rows = [room.z - 0.15, room.z + 1.3];
    rows.forEach((z, rowIndex) => {
      columns.forEach((x, colIndex) => {
        if (isStartRoom && colIndex === 1) return;
        const desk = new Desk(this, x, z, 0);
        desk.group.scale.set(0.88, 0.9, 0.88);
        this.interactables.push(desk);
      });
    });

    const shelfGroup = new THREE.Group();
    const outerX = room.x < 0 ? room.x - room.width / 2 + 0.28 : room.x + room.width / 2 - 0.28;
    const shelfRot = room.x < 0 ? Math.PI / 2 : -Math.PI / 2;
    const shelfMat = new THREE.MeshStandardMaterial({ color: 0x5b4535, roughness: 0.8 });
    const bookColors = [0xd84a4a, 0x3b73c7, 0xefc84a, 0x4ca66a];
    for (let s = 0; s < 2; s++) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.22), shelfMat);
      shelf.position.set(0, 1.15 + s * 0.48, 0);
      shelf.castShadow = true;
      shelfGroup.add(shelf);
      for (let b = 0; b < 5; b++) {
        const book = new THREE.Mesh(
          new THREE.BoxGeometry(0.12, 0.34 + (b % 2) * 0.08, 0.16),
          new THREE.MeshStandardMaterial({ color: bookColors[(b + s) % bookColors.length], roughness: 0.7 })
        );
        book.position.set(-0.58 + b * 0.26, 1.36 + s * 0.48, 0.03);
        book.castShadow = true;
        shelfGroup.add(book);
      }
    }
    shelfGroup.position.set(outerX, 0, backZ - 1.2);
    shelfGroup.rotation.y = shelfRot;
    this._addSceneExtra(shelfGroup);
  }

  _populateTeacherRoom(room) {
    const tableMat = new THREE.MeshStandardMaterial({ color: 0x6f513b, roughness: 0.76 });
    const chairMat = new THREE.MeshStandardMaterial({ color: 0x2e5c70, roughness: 0.8 });
    const group = new THREE.Group();
    const table = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.18, 1.15), tableMat);
    table.position.set(room.x, 0.86, room.z);
    table.castShadow = true;
    table.receiveShadow = true;
    group.add(table);
    [-1.4, 1.4].forEach(x => {
      [-0.42, 0.42].forEach(z => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.78, 0.14), tableMat);
        leg.position.set(room.x + x, 0.42, room.z + z);
        leg.castShadow = true;
        group.add(leg);
      });
    });
    [-1.8, 0, 1.8].forEach(x => {
      const chair = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.48, 0.62), chairMat);
      chair.position.set(room.x + x, 0.38, room.z + 1.15);
      chair.castShadow = true;
      group.add(chair);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.78, 0.12), chairMat);
      back.position.set(room.x + x, 0.83, room.z + 1.47);
      back.castShadow = true;
      group.add(back);
    });
    this._addSceneExtra(group);
  }

  // ─────────────────────────────────────────────
  //  CHARAKTER-BAUER (kein CapsuleGeometry!)
  // ─────────────────────────────────────────────
  _makeBlob(color, isTeacher = false) {
    const grp = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(color), roughness: 0.3, metalness: 0.1,
      flatShading: true,
    });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xffccaa, flatShading: true });

    if (isTeacher) {
      const suitMat = mat;
      const skinMat2 = new THREE.MeshStandardMaterial({ color: 0xffb899, flatShading: true });
      const darkMat  = new THREE.MeshStandardMaterial({ color: 0x212121, flatShading: true });
      const whiteMat = new THREE.MeshStandardMaterial({ color: 0xfafafa, flatShading: true });
      const tieColor = new THREE.MeshStandardMaterial({ color: 0xb71c1c, flatShading: true });

      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.05, 0.38), suitMat);
      torso.position.y = 1.05; torso.castShadow = true; grp.add(torso);

      const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.85, 0.2), whiteMat);
      shirt.position.set(0, 1.05, 0.1); grp.add(shirt);

      const tie = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.72, 0.06), tieColor);
      tie.position.set(0, 1.05, 0.19); grp.add(tie);

      const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.48), skinMat2);
      head.position.y = 1.77; head.castShadow = true; grp.add(head);

      const hairMat = new THREE.MeshStandardMaterial({ color: 0x607d8b, flatShading: true });
      const hair = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.14, 0.5), hairMat);
      hair.position.set(0, 2.04, -0.02); grp.add(hair);

      const glassMat = new THREE.MeshStandardMaterial({ color: 0x212121, flatShading: true });
      [-0.13, 0.13].forEach(ex => {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.04), glassMat);
        frame.position.set(ex, 1.8, 0.25); grp.add(frame);
      });
      const glassBridge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.03), glassMat);
      glassBridge.position.set(0, 1.8, 0.25); grp.add(glassBridge);

      const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0d0d0d });
      [-0.13, 0.13].forEach(ex => {
        const eye = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.04), eyeMat);
        eye.position.set(ex, 1.79, 0.27); grp.add(eye);
        const brow = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 0.04, 0.03),
          new THREE.MeshBasicMaterial({ color: 0x4e342e })
        );
        brow.position.set(ex, 1.85, 0.26);
        brow.rotation.z = ex > 0 ? 0.35 : -0.35;
        grp.add(brow);
      });

      const mouth = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.03, 0.03),
        new THREE.MeshBasicMaterial({ color: 0x6d4c41 })
      );
      mouth.position.set(0, 1.7, 0.27); grp.add(mouth);

      const legGeo = new THREE.BoxGeometry(0.26, 0.68, 0.26);
      const legs = [];
      [-0.19, 0.19].forEach(lx => {
        const leg = new THREE.Mesh(legGeo, darkMat);
        leg.position.set(lx, 0.34, 0); leg.castShadow = true;
        grp.add(leg); legs.push(leg);
      });

      [-0.19, 0.19].forEach(lx => {
        const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.35), darkMat);
        shoe.position.set(lx, 0.05, 0.05); grp.add(shoe);
      });

      const armGeo = new THREE.BoxGeometry(0.22, 0.78, 0.22);
      const arms = [];
      [-0.52, 0.52].forEach(ax => {
        const arm = new THREE.Mesh(armGeo, suitMat);
        arm.position.set(ax, 1.05, 0); arm.castShadow = true;
        grp.add(arm); arms.push(arm);
      });

      const badge = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.2, 0.03),
        new THREE.MeshStandardMaterial({ color: 0xfff9c4, flatShading: true })
      );
      badge.position.set(0.26, 1.1, 0.2); grp.add(badge);

      grp.userData.legs = legs;
      grp.userData.arms = arms;

    } else {
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.7, 0.3), mat);
      torso.position.y = 1.0;
      torso.castShadow = true;
      grp.add(torso);

      const head = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), skinMat);
      head.position.y = 1.55;
      head.castShadow = true;
      grp.add(head);

      const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
      [-0.1, 0.1].forEach(ex => {
        const eye = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.04), eyeMat);
        eye.position.set(ex, 1.6, 0.2);
        grp.add(eye);
      });

      const legGeo = new THREE.BoxGeometry(0.22, 0.6, 0.22);
      const legs = [];
      [-0.15, 0.15].forEach(lx => {
        const leg = new THREE.Mesh(legGeo, mat);
        leg.position.set(lx, 0.3, 0);
        leg.castShadow = true;
        grp.add(leg);
        legs.push(leg);
      });

      const armGeo = new THREE.BoxGeometry(0.18, 0.6, 0.18);
      const arms = [];
      [-0.42, 0.42].forEach(ax => {
        const arm = new THREE.Mesh(armGeo, skinMat);
        arm.position.set(ax, 1.0, 0);
        arm.castShadow = true;
        grp.add(arm);
        arms.push(arm);
      });

      grp.userData.legs = legs;
      grp.userData.arms = arms;
    }

    return grp;
  }

  _createPlayer(x, z) {
    this.playerObj = new THREE.Group();
    this.playerObj.position.set(x, 0, z);
    this.scene.add(this.playerObj);
    // FIX: playerBlob (nicht playerMesh!)
    this.playerBlob = this._makeBlob(this.playerColor, false);
    this.playerObj.add(this.playerBlob);
    this.playerLegs = this.playerBlob.userData.legs || [];
    this.playerArms = this.playerBlob.userData.arms || [];
    this._applyCosmeticsToBlob(this.playerBlob);
  }

  // ----------------------
  // Profile / Shop / Cosmetics
  // ----------------------
  _loadProfile() {
    try {
      const raw = localStorage.getItem('schoolescape_profile');
      if (raw) this.profile = JSON.parse(raw);
      else this.profile = { coins: 0, unlocked: ['default'], equipped: {} };
    } catch (e) {
      this.profile = { coins: 0, unlocked: ['default'], equipped: {} };
    }
    const cc = document.getElementById('coinCount');
    if (cc) cc.textContent = String(this.profile.coins || 0);
  }

  _saveProfile() {
    try {
      localStorage.setItem('schoolescape_profile', JSON.stringify(this.profile || {}));
    } catch (e) {
      console.warn('Could not save profile', e);
    }
    const cc = document.getElementById('coinCount');
    if (cc) cc.textContent = String((this.profile && this.profile.coins) || 0);
  }

  // FIX: Level-Fortschritt speichern und laden
  _saveLevel() {
    try {
      localStorage.setItem('se3d_currentLevel', JSON.stringify(this.level));
    } catch (e) {
      console.warn('Could not save level', e);
    }
  }

  _loadSavedLevel() {
    try {
      const savedLevel = JSON.parse(localStorage.getItem('se3d_currentLevel'));
      if (savedLevel && typeof savedLevel === 'number' && savedLevel >= 1) {
        return savedLevel;
      }
    } catch (e) {
      console.warn('Could not load saved level', e);
    }
    return 1; // Default to level 1 if nothing saved
  }

  _openCustomization() {
    const modal = document.getElementById('customizationModal');
    if (modal) { modal.style.display = 'flex'; modal.classList.add('active'); }
    this._populateShopUI();
  }

  _closeCustomization() {
    const modal = document.getElementById('customizationModal');
    if (modal) { modal.style.display = 'none'; modal.classList.remove('active'); }
    this._saveProfile();
  }

  _populateShopUI() {
    const cont = document.getElementById('shopItems');
    if (!cont) return;
    cont.innerHTML = '';
    (this.shopItems || []).forEach(item => {
      const div = document.createElement('div');
      div.className = 'shop-item';
      const thumb = document.createElement('div'); thumb.className = 'thumb'; thumb.textContent = item.emoji || '?';
      const meta = document.createElement('div'); meta.className = 'meta'; meta.textContent = item.label;
      const price = document.createElement('div'); price.className = 'price'; price.textContent = item.price + ' Münzen';
      const btn = document.createElement('button');
      btn.className = 'btn-secondary';
      const owned = (this.profile && this.profile.unlocked && this.profile.unlocked.includes(item.id));
      const equipped = this.profile && this.profile.equipped && this.profile.equipped[item.id] === item.id;
      btn.textContent = equipped ? 'Equipped' : (owned ? 'Equip' : 'Kaufen');
      btn.addEventListener('click', () => {
        const nowOwned = (this.profile && this.profile.unlocked && this.profile.unlocked.includes(item.id));
        if (!nowOwned) {
          if ((this.profile.coins || 0) >= item.price) {
            this.profile.coins = (this.profile.coins || 0) - item.price;
            this.profile.unlocked = this.profile.unlocked || [];
            this.profile.unlocked.push(item.id);
            this._saveProfile();
            this._populateShopUI();
            this._showToast('Gekauft: ' + item.label, '#ffcf40');
          } else {
            this._showToast('Nicht genügend Münzen', '#ff4d4d');
          }
        } else {
          this.profile.equipped = this.profile.equipped || {};
          this.profile.equipped[item.id] = item.id;
          this._saveProfile();
          this._applyCosmeticsToBlob(this.playerBlob);
          this._populateShopUI();
          this._showToast('Ausgerüstet: ' + item.label, '#b3ffb3');
        }
      });
      div.appendChild(thumb); div.appendChild(meta); div.appendChild(price); div.appendChild(btn);
      cont.appendChild(div);
    });
    const cc = document.getElementById('coinCount'); if (cc) cc.textContent = String(this.profile.coins || 0);
  }

  _applyCosmeticsToBlob(blob) {
    if (!blob) return;
    // Entferne vorige Anhänge
    if (blob.userData._attachments) {
      blob.userData._attachments.forEach(m => blob.remove(m));
    }
    blob.userData._attachments = [];
    const equipped = (this.profile && this.profile.equipped) || {};
    // Einfacher Rucksack
    if (equipped['backpack']) {
      const mat = new THREE.MeshStandardMaterial({ color: 0x2b7a3b, flatShading: true });
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 0.12), mat);
      pack.position.set(0, 1.05, -0.18);
      pack.castShadow = true;
      blob.add(pack);
      blob.userData._attachments.push(pack);
    }
    // Cap (auf dem Kopf)
    if (equipped['cap']) {
      const mat = new THREE.MeshStandardMaterial({ color: 0xff5e7e, flatShading: true });
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.34), mat);
      cap.position.set(0, 1.78, 0);
      cap.castShadow = true;
      blob.add(cap);
      blob.userData._attachments.push(cap);
    }
    // Glasses (simple thin plane)
    if (equipped['glasses']) {
      const mat = new THREE.MeshStandardMaterial({ color: 0x111111 });
      const g = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.06, 0.02), mat);
      g.position.set(0, 1.6, 0.22);
      blob.add(g);
      blob.userData._attachments.push(g);
    }
  }

  _createNPC(x, z, isTeacher, options = {}) {
    const group = new THREE.Group();
    // Wenn floor Option gesetzt ist, Spieler im entsprechenden Stockwerk positionieren
    const floorY = (options.floor === 2) ? 4.0 : 0;
    group.position.set(x, floorY, z);
    this.scene.add(group);
    const blob = this._makeBlob(options.color || (isTeacher ? '#cc2200' : '#6688aa'), isTeacher);
    group.add(blob);

    const patrolRoute = options.patrolRoute || (isTeacher ? this._generateTeacherPatrolRoute(x, z) : null);

    // Geschwindigkeit und Vision aus Options oder Standardwerte verwenden
    const baseSpeed = isTeacher ? CONFIG.TEACHER_SPEED : 3.5;
    const npcSpeed = options.speed || baseSpeed;
    const npcVision = options.vision || (isTeacher ? 12 : 8);

    const npc = {
      group, blob, isTeacher,
      vx: (Math.random() - 0.5) * 2,
      vz: (Math.random() - 0.5) * 2,
      dirTimer: Math.random() * 2,
      animOffset: Math.random() * Math.PI * 2,
      // State Machine (Lehrer)
      state: 'patrol',
      alertLevel: 0,
      alertTimer: 0,
      searchTimer: 0,
      lastKnownX: x,
      lastKnownZ: z,
      targetWaypoint: null,
      reachedWaypoint: true,
      patrolRoute,
      routeIndex: patrolRoute ? 0 : -1,
      canChase: options.canChase !== false,
      canCatch: options.canCatch !== false,
      patrolPause: options.patrolPause !== undefined ? options.patrolPause : (isTeacher ? 0.28 : 0),
      pauseTimer: options.patrolPause !== undefined ? options.patrolPause : (isTeacher ? 0.28 : 0),
      // Level-basierte Stats
      speed: npcSpeed,
      vision: npcVision,
      alertDelay: options.alertDelay || 500,
      floor: options.floor || 1,
    };
    this.npcs.push(npc);

    if (isTeacher) {
      const alertLight = new THREE.PointLight(0xff1a1a, 0, 5);
      alertLight.position.set(0, 2.0, 0);
      group.add(alertLight);
      npc.alertLight = alertLight;
    }
  }

  _generateTeacherPatrolRoute(x, z) {
    const allWP = this._waypoints || [];
    if (allWP.length < 2) {
      return [
        { x: x - 5, z },
        { x: x + 5, z },
        { x, z: z + 5 },
        { x, z: z - 5 },
      ];
    }
    const sorted = [...allWP].sort((a, b) =>
      Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)
    );
    return sorted.slice(0, 6).map(wp => ({ x: wp.x, z: wp.z }));
  }

  // ─────────────────────────────────────────────
  //  TOOL-PICKUPS
  // ─────────────────────────────────────────────
  _createPickup(x, z, type) {
    const def = TOOL_DEFS[type];
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const gemMat = new THREE.MeshStandardMaterial({
      color: def.color, emissive: def.color, emissiveIntensity: 0.5,
      roughness: 0.2, metalness: 0.3, transparent: true, opacity: 0.93,
    });
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 1), gemMat);
    gem.castShadow = true;
    group.add(gem);

    const ringMat = new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.28, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.05, 8, 32), ringMat);
    ring.rotation.x = Math.PI / 2;
    group.add(ring);

    const light = new THREE.PointLight(def.color, 0.85, 4.2);
    group.add(light);

    this.scene.add(group);
    this.toolPickups.push({ group, gem, ring, light, type, x, z, animOffset: Math.random() * Math.PI * 2, collected: false });
  }

  _collectTool(pickup) {
    if (pickup.collected) return;
    pickup.collected = true;
    const def = TOOL_DEFS[pickup.type];
    this.toolsCollected++;
    this.audio.pickup();
    this.particles.spawnPickupBurst(pickup.x, 1.2, pickup.z, def.color);
    this.scene.remove(pickup.group);
    this._showToast(def.emoji + ' ' + def.label, def.cgColor);
    this.activeToolKey = pickup.type;
    if (pickup.type === 'speed') this.speedBoostEnd = this.globalT + def.duration;
    if (pickup.type === 'shield') this.hasShield = true;
    if (pickup.type === 'star') this.timeSurvived += 10;
    this._updateToolHUD(pickup.type);
  }

  _updateToolHUD(type) {
    const slot = document.getElementById('hudToolSlot');
    const icon = document.getElementById('hudToolIcon');
    if (!slot || !icon) return;
    if (!type) {
      icon.textContent = '🎒';
      slot.style.background = '';
    } else {
      icon.textContent = TOOL_DEFS[type].emoji;
      slot.style.background = TOOL_DEFS[type].cgColor + '33';
    }
  }

  // ─────────────────────────────────────────────
  //  AUSDAUER-ANZEIGE
  // ─────────────────────────────────────────────
  _updateStaminaBar() {
    const bar = document.getElementById('staminaBar');
    const container = document.getElementById('staminaContainer');
    if (!bar || !container) return;
    bar.style.width = this.stamina + '%';
    // Rot wenn wenig Ausdauer
    bar.style.background = this.stamina < 25
      ? 'linear-gradient(90deg,#ff3b3b,#ff6060)'
      : 'linear-gradient(90deg,#3ae2ce,#40a9ff)';
    // Nur anzeigen wenn < 100
    container.style.opacity = this.stamina < 99 ? '1' : '0';
  }

  // ─────────────────────────────────────────────
  //  TOAST
  // ─────────────────────────────────────────────
  _showToast(msg, color = '#ffffff', duration = 3000) {
    // Altes Toast entfernen
    const old = document.getElementById('toast');
    if (old) { old.style.opacity = '0'; clearTimeout(this._toastTimer); }

    // Neues Toast-Element
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.style.cssText = `
      position: fixed;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      background: rgba(10,14,28,0.92);
      color: ${color};
      border: 2px solid ${color};
      border-radius: 14px;
      padding: 14px 28px;
      font-size: clamp(14px, 4vw, 20px);
      font-family: 'Orbitron', monospace;
      font-weight: 700;
      text-align: center;
      z-index: 9999;
      pointer-events: none;
      opacity: 1;
      transition: opacity 0.4s;
      max-width: 80vw;
      box-shadow: 0 0 20px ${color}55;
      letter-spacing: 1px;
    `;
    this._toastTimer = setTimeout(() => { t.style.opacity = '0'; }, duration);
  }

  _isDark(hex) {
    if (!hex || hex.length < 7) return true;
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return (r * 0.299 + g * 0.587 + b * 0.114) < 128;
  }

  // ─────────────────────────────────────────────
  //  HAUPT-SCHLEIFE
  // ─────────────────────────────────────────────
  _loop() {
    this.animId = requestAnimationFrame(() => this._loop());
    const now = performance.now();
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;

    if (this.state !== 'playing' && this.state !== 'escaping') return;
    if (!this.renderer || !this.scene || !this.camera) {
            console.error('[Loop] Three.js nicht initialisiert — stoppe Loop');
      this._goMenu();
      return;
    }

    // Escape-Sequenz: Spieler läuft automatisch nach vorne
    if (this.state === 'escaping') {
      if (this.playerObj && this._outdoorTargetZ) {
        this.playerObj.position.z += 4 * dt;
        this.playerObj.rotation.y = 0; // Nach vorne schauen
        this._escapeTimer -= dt;
        if (this._escapeTimer <= 0) {
          this._levelComplete();
          return;
        }
      }
    }
    // Zeit aktualisieren
    this.globalT += dt;

    this.timeSurvived += dt;
    document.getElementById('timerDisplay').textContent = Math.floor(this.timeSurvived);

    // Speed-Boost abgelaufen?
    if (this.activeToolKey === 'speed' && this.globalT >= this.speedBoostEnd) {
      this.activeToolKey = null;
      this._updateToolHUD(null);
    }

    this._updatePlayer(dt);
    this._updateInteractPrompt();
    this._stepTimer = (this._stepTimer || 0) + dt;
    const isMoving = Math.hypot(this.velocity.x, this.velocity.z) > 0.5;
    if (isMoving && this._stepTimer > (this.isSprinting ? 0.28 : 0.42)) {
      this.audio.step(this.isSprinting ? 0.12 : 0.07);
      this._stepTimer = 0;
    }
    this._updateNPCs(dt);
    


    this._updatePickups(dt);
    this._updateAlarm(dt);
    this._updateFlickeringLights(dt);
    this.particles.update(dt);
    this._updateCamera();
    this._drawMinimap();

    // Phase 4: Exit-Mesh Animation (Pulsieren)
    if (this.exitMesh) {
      const pulse = 0.5 + 0.5 * Math.sin(this.globalT * 2.8);
      this.exitMesh.material.emissiveIntensity = 0.8 + pulse * 0.8;
      this.exitMesh.rotation.y += dt * 0.85;
      // Skalierungs-Puls
      const s = 1.0 + pulse * 0.08;
      this.exitMesh.scale.set(s, 1, s);
    }
    // Pfeil über Ausgang schweben lassen
    this._extraMeshes.forEach(m => {
      if (m.userData.isArrow) m.position.y = 3.6 + Math.sin(this.globalT * 2.5) * 0.32;
      // Glow-Ringe pulsieren
      if (m.userData.isExitGlow) {
        const phase = m.userData.glowPhase || 0;
        const p = 0.5 + 0.5 * Math.sin(this.globalT * 3.0 + phase);
        m.material.opacity = 0.3 + p * 0.5;
        const rs = 1.0 + p * 0.15;
        m.scale.set(rs, rs, rs);
      }
      // Exit-Licht pulsieren
      if (m.userData.isExitLight && m.intensity !== undefined) {
        const p = 0.5 + 0.5 * Math.sin(this.globalT * 2.8);
        m.intensity = m.userData.baseIntensity * (0.7 + p * 0.6);
      }
    });

    this.renderer.render(this.scene, this.camera);
    if (!this._renderDebugOnce) {
      this._renderDebugOnce = true;
      const cr = this.canvas?.getBoundingClientRect();
          }
  }

  // ─────────────────────────────────────────────
  //  SPIELER-UPDATE (Physics-basiert)
  // ─────────────────────────────────────────────
  _updatePlayer(dt) {
    // Input-Richtung relativ zur Kamera
    let inputX = 0, inputZ = 0;

    if (this.joystickActive) {
      inputX = -this.joystickDX;
      inputZ = -this.joystickDY;
    } else {
      if (this.keys['ArrowUp'] || this.keys['KeyW']) inputZ = 1;
      if (this.keys['ArrowDown'] || this.keys['KeyS']) inputZ = -1;
      if (this.keys['ArrowLeft'] || this.keys['KeyA']) inputX = 1;
      if (this.keys['ArrowRight'] || this.keys['KeyD']) inputX = -1;
    }

    // Sprint
    const wantSprint = this._touchSprinting || this.keys['ShiftLeft'] || this.keys['ShiftRight'];
    const moving = inputX !== 0 || inputZ !== 0;

    if (wantSprint && moving && this.stamina > 0) {
      this.stamina = Math.max(0, this.stamina - CONFIG.STAMINA_DRAIN * dt);
      this.isSprinting = true;
    } else {
      this.stamina = Math.min(CONFIG.STAMINA_MAX, this.stamina + CONFIG.STAMINA_REGEN * dt);
      this.isSprinting = false;
    }
    this._updateStaminaBar();

    // Input normalisieren
    if (moving) {
      const len = Math.hypot(inputX, inputZ);
      inputX /= len;
      inputZ /= len;
    }

    // Geschwindigkeit berechnen
    let maxSpeed = CONFIG.PLAYER_SPEED;
    if (this.activeToolKey === 'speed' && this.globalT < this.speedBoostEnd) maxSpeed *= 1.55;
    if (this.isSprinting && this.stamina > 0) maxSpeed *= CONFIG.SPRINT_MULT;

    // Beschleunigung in Blickrichtung (Kamera-Rotation)
    const camDirX = Math.sin(this.camRotY);
    const camDirZ = Math.cos(this.camRotY);
    const camSideX = Math.cos(this.camRotY);
    const camSideZ = -Math.sin(this.camRotY);

    const accelX = inputX * camSideX + inputZ * camDirX;
    const accelZ = inputX * camSideZ + inputZ * camDirZ;

    // Velocity mit Acceleration aktualisieren
    this.velocity.x += accelX * CONFIG.PLAYER_ACCEL * dt;
    this.velocity.z += accelZ * CONFIG.PLAYER_ACCEL * dt;

    // Velocity mit Friction dämpfen
    const friction = CONFIG.PLAYER_FRICTION;
    const currentSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (currentSpeed > 0) {
      const newSpeed = Math.max(0, currentSpeed - friction * dt);
      if (newSpeed === 0) {
        this.velocity.set(0, 0, 0);
      } else {
        this.velocity.multiplyScalar(newSpeed / currentSpeed);
      }
    }

    // Auf Max-Speed begrenzen
    const actualSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (actualSpeed > maxSpeed) {
      this.velocity.multiplyScalar(maxSpeed / actualSpeed);
    }

    // Bewegung anwenden mit Kollision
    const moveX = this.velocity.x * dt;
    const moveZ = this.velocity.z * dt;

    this.playerObj.position.x += moveX;
    if (this._wallHit(this.playerObj.position)) {
      this.playerObj.position.x -= moveX;
      this.velocity.x *= -0.3; // Bounce
    }

    this.playerObj.position.z += moveZ;
    if (this._wallHit(this.playerObj.position)) {
      this.playerObj.position.z -= moveZ;
      this.velocity.z *= -0.3; // Bounce
    }

    // Spieler in Bewegungsrichtung drehen (wenn Velocity existiert)
    const velLen = Math.hypot(this.velocity.x, this.velocity.z);
    if (velLen > 0.1) {
      const targetAngle = Math.atan2(this.velocity.x, this.velocity.z);
      let diff = targetAngle - this.playerObj.rotation.y;
      while (diff < -Math.PI) diff += Math.PI * 2;
      while (diff > Math.PI) diff -= Math.PI * 2;
      this.playerObj.rotation.y += diff * 12 * dt;
    }

    // Animation
    const legSwing = Math.sin(this.globalT * 10) * 0.4 * Math.min(1, actualSpeed / maxSpeed);
    const armSwing = Math.sin(this.globalT * 10) * 0.28 * Math.min(1, actualSpeed / maxSpeed);

    if (moving) {
      this.playerBlob.position.y = Math.abs(Math.sin(this.globalT * maxSpeed * 0.45)) * 0.2;
      this.playerBlob.rotation.x = THREE.MathUtils.lerp(this.playerBlob.rotation.x, -0.12, 12 * dt);

      this.playerLegs.forEach((leg, index) => {
        const phase = index === 0 ? 1 : -1;
        leg.rotation.x = THREE.MathUtils.lerp(leg.rotation.x, phase * legSwing, 10 * dt);
      });
      this.playerArms.forEach((arm, index) => {
        const phase = index === 0 ? -1 : 1;
        arm.rotation.x = THREE.MathUtils.lerp(arm.rotation.x, phase * armSwing, 10 * dt);
      });

      if (Math.random() < 0.08)
        this.particles.spawnDust(this.playerObj.position.x, this.playerObj.position.z);
    } else {
      this.playerBlob.position.y = THREE.MathUtils.lerp(this.playerBlob.position.y, 0, 8 * dt);
      this.playerBlob.rotation.x = THREE.MathUtils.lerp(this.playerBlob.rotation.x, 0, 8 * dt);
      this.playerLegs.forEach(leg => {
        leg.rotation.x = THREE.MathUtils.lerp(leg.rotation.x, 0, 10 * dt);
      });
      this.playerArms.forEach(arm => {
        arm.rotation.x = THREE.MathUtils.lerp(arm.rotation.x, 0, 10 * dt);
      });
    }

    // Ausgang betreten?
    if (this.exitMesh) {
      const { x, z } = this.exitMesh.userData;
      if (Math.hypot(this.playerObj.position.x - x, this.playerObj.position.z - z) < 1.65) {
        this._startEscapeSequence();
      }
    }

    // Treppenhaus-Trigger prüfen
    if (this.schoolBuilder?.rooms) {
    this.schoolBuilder.rooms.forEach(room => {
      if (!room.isStairwell) return;
      const dx = this.playerObj.position.x - room.x;
      const dz = this.playerObj.position.z - room.z;
      if (Math.abs(dx) < 2 && Math.abs(dz) < 2) {
        if (room.targetFloor !== this.currentFloor) {
          this.currentFloor = room.targetFloor;
          this._showToast(
            this.currentFloor === 2 ? '🏫 Obergeschoss' : '🏫 Erdgeschoss',
            '#3ae2ce'
          );
          // Spieler Y leicht nach oben/unten versetzen (visuell)
          this.playerObj.position.y = this.currentFloor === 2 ? 4.0 : 0;
          // HUD aktualisieren
          const fd = document.getElementById('floorDisplay');
          if (fd) fd.textContent = this.currentFloor === 2 ? 'OG' : 'EG';
        }
      }
    });
    }

    // Multiplayer Update senden
    if (this.networkManager && !this.isHidden) {
      this.networkManager.sendMove(this.playerObj.position.x, this.playerObj.position.y, this.playerObj.position.z, this.playerObj.rotation.y, this.isSprinting);
    }
    
    // Multiplayer: Teacher fängt Student
    if (this.isMultiplayer && this.myRole === 'teacher' && !this.isHidden) {
      Object.keys(this.networkPlayers || {}).forEach(peerId => {
        const pObj = this.networkPlayers[peerId];
        if (pObj && pObj.visible) {
          const dist = Math.hypot(this.playerObj.position.x - pObj.position.x, this.playerObj.position.z - pObj.position.z);
          if (dist < 2.0) {
            this.networkManager.sendCatch(peerId);
            pObj.visible = false; 
          }
        }
      });
    }
  }

  // ─────────────────────────────────────────────
  //  NPC-UPDATE (State Machine: Patrol → Alert → Chase)
  // ─────────────────────────────────────────────
  _updateNPCs(dt) {
    // Verwende npc.speed wenn vorhanden (level-basiert), sonst Standard
    const defaultTeacherSpeed = CONFIG.TEACHER_SPEED + this.level * 0.32;
    const studentSpeed = CONFIG.STUDENT_SPEED + this.level * 0.10;

    this.npcs.forEach(npc => {
      npc.dirTimer -= dt;
      if (npc.dirTimer <= 0) {
        npc.dirTimer = 1.4 + Math.random() * 1.2;
        if (npc.isTeacher && npc.state === 'patrol' && npc.pauseTimer <= 0 && Math.random() < 0.45) {
          npc.pauseTimer = 0.25 + Math.random() * 0.35;
        }
      }

      if (!npc.isTeacher) {
        // ── Schüler: einfache Waypoint-Patrouille ──
        this._npcPatrolStep(npc, studentSpeed, dt);
        return;
      }

      const updateAlertLight = () => {
        if (npc.isTeacher && npc.alertLight) {
          const targetIntensity = npc.state === 'chase' ? 2.5 : (npc.state === 'alert' ? 0.8 : 0);
          npc.alertLight.intensity += (targetIntensity - npc.alertLight.intensity) * 0.08;
        }
      };

      const teacherBaseSpeed = npc.speed || defaultTeacherSpeed;
      if (!npc.canChase) {
        updateAlertLight();
        this._npcPatrolStep(npc, teacherBaseSpeed * 0.55, dt);
        return;
      }

      // ── Lehrer: State Machine ──
      const distToPlayer = this.playerObj
        ? Math.hypot(
            this.playerObj.position.x - npc.group.position.x,
            this.playerObj.position.z - npc.group.position.z,
          )
        : Infinity;

      const playerVisible = !this.isHidden;
      // Level-basierte Vision verwenden
      const npcVision = npc.vision || 12;

      // State-Übergänge
      switch (npc.state) {
        case 'patrol':
          if (playerVisible && distToPlayer < npcVision * 0.83) {
            npc.state = 'alert';
            npc.alertTimer = (npc.alertDelay || 500) / 1000; // ms zu Sekunden
            npc.lastKnownX = this.playerObj.position.x;
            npc.lastKnownZ = this.playerObj.position.z;
          }
          npc.alertLevel = Math.max(0, npc.alertLevel - dt * 0.8);
          break;

        case 'alert':
          npc.alertTimer -= dt;
          npc.alertLevel = Math.min(1, npc.alertLevel + dt * 3);
          // Kurz einfrieren und in Spielerrichtung schauen
          if (this.playerObj) {
            const dx = this.playerObj.position.x - npc.group.position.x;
            const dz = this.playerObj.position.z - npc.group.position.z;
            const targetAngle = Math.atan2(dx, dz);
            let diff = targetAngle - npc.group.rotation.y;
            while (diff < -Math.PI) diff += Math.PI * 2;
            while (diff > Math.PI) diff -= Math.PI * 2;
            npc.group.rotation.y += diff * 8 * dt;
          }
          if (npc.alertTimer <= 0) {
            if (playerVisible && distToPlayer < npcVision * 1.17) {
              npc.state = 'chase';
            } else {
              npc.state = 'patrol';
            }
          }
          // Bleibt in alert wenn Spieler noch sichtbar und nah
          if (playerVisible && distToPlayer < npcVision * 0.83) {
            npc.alertTimer = (npc.alertDelay || 500) / 1000;
            npc.lastKnownX = this.playerObj.position.x;
            npc.lastKnownZ = this.playerObj.position.z;
          }
          updateAlertLight();
          return; // Kein Bewegen im Alert-State

        case 'chase':
          npc.alertLevel = Math.min(2, npc.alertLevel + dt * 4);
          if (!playerVisible || distToPlayer > npcVision * 1.33) {
            // Spieler verloren — zur letzten bekannten Position
            npc.state = 'search';
            npc.searchTimer = 3.0;
            npc.targetWaypoint = { x: npc.lastKnownX, z: npc.lastKnownZ };
            npc.reachedWaypoint = false;
          } else if (playerVisible) {
            npc.lastKnownX = this.playerObj.position.x;
            npc.lastKnownZ = this.playerObj.position.z;
          }
          break;

        case 'search':
          npc.searchTimer -= dt;
          npc.alertLevel = Math.max(0, npc.alertLevel - dt * 0.5);
          if (npc.searchTimer <= 0) {
            npc.state = 'patrol';
            npc.targetWaypoint = null;
            npc.reachedWaypoint = true;
          }
          // Wenn Spieler wieder sichtbar
          if (playerVisible && distToPlayer < npcVision * 0.83) {
            npc.state = 'chase';
          }
          break;
      }

      updateAlertLight();

      // ── Bewegung je nach State ──
      const npcSpeed = teacherBaseSpeed;
      if (npc.state === 'chase') {
        // Direkt auf Spieler zubewegen
        if (this.playerObj && distToPlayer > 0.5) {
          const dx = this.playerObj.position.x - npc.group.position.x;
          const dz = this.playerObj.position.z - npc.group.position.z;
          const d = Math.hypot(dx, dz);
          npc.vx = dx / d;
          npc.vz = dz / d;
        }
        this._npcMoveStep(npc, npcSpeed * 1.25, dt);
      } else if (npc.state === 'search') {
        this._npcPatrolStep(npc, npcSpeed * 0.8, dt);
      } else {
        // patrol
        this._npcPatrolStep(npc, npcSpeed, dt);
      }

      // Kollision mit Spieler (nur wenn nicht versteckt)
      if (npc.canCatch && !this.isHidden && this.playerObj) {
        const dist = Math.hypot(
          this.playerObj.position.x - npc.group.position.x,
          this.playerObj.position.z - npc.group.position.z,
        );
        if (dist < 1.15) this._gameOver();
      }
    });
  }

  // Waypoint-Patrouille Schritt
  _npcPatrolStep(npc, speed, dt) {
    if (npc.pauseTimer > 0) {
      npc.pauseTimer -= dt;
      if (npc.isTeacher) {
        npc.group.rotation.y += Math.sin(this.globalT * 1.8 + npc.animOffset) * 0.06 * dt;
      }
      return;
    }

    if (!npc.targetWaypoint || npc.reachedWaypoint) {
      if (npc.patrolRoute && npc.patrolRoute.length > 0) {
        npc.routeIndex = (npc.routeIndex + 1) % npc.patrolRoute.length;
        npc.targetWaypoint = npc.patrolRoute[npc.routeIndex];
        npc.reachedWaypoint = false;
      } else {
        const availableWaypoints = this._waypoints.filter(wp => {
          const dist = Math.hypot(wp.x - npc.group.position.x, wp.z - npc.group.position.z);
          return dist > 2;
        });
        if (availableWaypoints.length > 0) {
          npc.targetWaypoint = availableWaypoints[Math.floor(Math.random() * availableWaypoints.length)];
          npc.reachedWaypoint = false;
        }
      }
    }

    if (npc.targetWaypoint && !npc.reachedWaypoint) {
      const dx = npc.targetWaypoint.x - npc.group.position.x;
      const dz = npc.targetWaypoint.z - npc.group.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.5) {
        npc.reachedWaypoint = true;
        npc.targetWaypoint = null;
        npc.pauseTimer = npc.patrolPause || 0;
      } else {
        npc.vx = dx / dist;
        npc.vz = dz / dist;
      }
    }
    this._npcMoveStep(npc, speed, dt);
  }

  // Bewegungs-Schritt mit Wandkollision
  _npcMoveStep(npc, speed, dt) {
    const mx = npc.vx * speed * dt;
    const mz = npc.vz * speed * dt;

    npc.group.position.x += mx;
    if (this._wallHit(npc.group.position)) {
      npc.group.position.x -= mx;
      npc.vx *= -0.5;
      npc.reachedWaypoint = true;
      npc.targetWaypoint = null;
    }

    npc.group.position.z += mz;
    if (this._wallHit(npc.group.position)) {
      npc.group.position.z -= mz;
      npc.vz *= -0.5;
      npc.reachedWaypoint = true;
      npc.targetWaypoint = null;
    }

    // In Bewegungsrichtung drehen
    const angle = Math.atan2(npc.vx, npc.vz);
    let diff = angle - npc.group.rotation.y;
    while (diff < -Math.PI) diff += Math.PI * 2;
    while (diff > Math.PI) diff -= Math.PI * 2;
    npc.group.rotation.y += diff * 9 * dt;

    // Auf und ab wippen
    npc.blob.position.y = Math.abs(Math.sin(this.globalT * speed * 0.5 + npc.animOffset)) * 0.2;
  }

  // ─────────────────────────────────────────────
  //  PICKUP-ANIMATION
  // ─────────────────────────────────────────────
  _updatePickups(dt) {
    this.toolPickups.forEach(p => {
      if (p.collected) return;
      p.gem.position.y = 1.1 + Math.sin(this.globalT * 2.2 + p.animOffset) * 0.22;
      p.gem.rotation.y += dt * 1.8;
      p.ring.rotation.z += dt * 1.2;
      p.light.intensity = 0.6 + 0.3 * Math.sin(this.globalT * 3 + p.animOffset);
      const dist = Math.hypot(this.playerObj.position.x - p.x, this.playerObj.position.z - p.z);
      if (dist < 1.2) this._collectTool(p);
    });
  }

  // ─────────────────────────────────────────────
  //  ALARM-SYSTEM (Lehrer in der Nähe)
  // ─────────────────────────────────────────────
  _updateAlarm(dt) {
    if (!this.playerObj) return;
    let minDist = Infinity;
    this.npcs.forEach(npc => {
      if (!npc.isTeacher) return;
      if (npc.canCatch === false) return;
      const d = Math.hypot(
        this.playerObj.position.x - npc.group.position.x,
        this.playerObj.position.z - npc.group.position.z,
      );
      if (d < minDist) minDist = d;
    });

    const alarmEl = document.getElementById('alarmOverlay');
    if (minDist < 6 && !this.isHidden) {
      this._alarmT += dt;
      if (alarmEl && !alarmEl.classList.contains('active')) alarmEl.classList.add('active');
      this._alarmSoundT += dt;
      if (this._alarmSoundT >= 0.75) { this.audio.alarm(); this._alarmSoundT = 0; }
    } else {
      this._alarmT = 0; this._alarmSoundT = 0;
      if (alarmEl) alarmEl.classList.remove('active');
    }
  }

  // ─────────────────────────────────────────────
  //  WALL COLLIDER (Phase 2: WallCollider System)
  // ─────────────────────────────────────────────
  _wallHit(pos) {
    const pr = 0.52;
    for (const w of this.walls) {
      // AABB-Kollision mit Wandsegmenten
      if (w.minX !== undefined) {
        // Box-Kollision (WallCollider)
        if (pos.x + pr > w.minX && pos.x - pr < w.maxX &&
            pos.z + pr > w.minZ && pos.z - pr < w.maxZ) {
          return true;
        }
      } else {
        // Legacy: Punkt-Radius-Kollision
        if (Math.abs(pos.x - w.x) < w.r + pr && Math.abs(pos.z - w.z) < w.r + pr) return true;
      }
    }
    return false;
  }

  // Baut präzise AABB-Wände aus den Raum-Definitionen
  _buildWallColliders(rooms) {
    const colliders = [];
    rooms.forEach(room => {
      const hw = room.width / 2;
      const hd = room.depth / 2;
      const t = 0.2;

      const segmentsFor = (length, doors) => {
        if (!doors.length) return [{ center: 0, width: length }];
        const half = length / 2;
        const openings = doors
          .map(door => {
            const w = Math.max(2.2, door.width || 2.2);
            const c = Math.max(-half + w / 2, Math.min(half - w / 2, door.offset || 0));
            return { start: c - w / 2, end: c + w / 2 };
          })
          .sort((a, b) => a.start - b.start);
        const segments = [];
        let cursor = -half;
        openings.forEach(opening => {
          if (opening.start > cursor + 0.1) {
            const a = cursor;
            const b = opening.start;
            segments.push({ center: (a + b) / 2, width: b - a });
          }
          cursor = Math.max(cursor, opening.end);
        });
        if (cursor < half - 0.1) segments.push({ center: (cursor + half) / 2, width: half - cursor });
        return segments;
      };

      const addHorizontal = (side, z) => {
        const doors = room.doors.filter(d => d.side === side);
        segmentsFor(room.width, doors).forEach(seg => {
          const minX = room.x + seg.center - seg.width / 2;
          const maxX = room.x + seg.center + seg.width / 2;
          colliders.push({ minX, maxX, minZ: z - t, maxZ: z + t, x: room.x + seg.center, z, r: 0.15 });
        });
      };

      const addVertical = (side, x) => {
        const doors = room.doors.filter(d => d.side === side);
        segmentsFor(room.depth, doors).forEach(seg => {
          const minZ = room.z + seg.center - seg.width / 2;
          const maxZ = room.z + seg.center + seg.width / 2;
          colliders.push({ minX: x - t, maxX: x + t, minZ, maxZ, x, z: room.z + seg.center, r: 0.15 });
        });
      };

      addHorizontal('front', room.z - hd);
      addHorizontal('back', room.z + hd);
      addVertical('left', room.x - hw);
      addVertical('right', room.x + hw);
    });
    return colliders;
  }

  // ─────────────────────────────────────────────
  //  KAMERA (Spring-Arm mit Raycaster-Kollision)
  // ─────────────────────────────────────────────
  _updateCamera() {
    if (!this.playerObj) return;

    const px = this.playerObj.position.x;
    const pz = this.playerObj.position.z;
    const py = this.playerObj.position.y + 1.5;

    if (this.camMode === 'FP') {
      // Ego-Perspektive
      this.camera.position.set(px, py + 0.15, pz);
      const lx = px + Math.sin(this.camRotY) * 5;
      const ly = py + Math.sin(this.camRotX) * 5;
      const lz = pz + Math.cos(this.camRotY) * 5;
      this.camera.lookAt(lx, ly, lz);
      this.playerObj.rotation.y = this.camRotY;
    } else {
      // Spring-Arm: Zielposition berechnen
      const idealCX = px - Math.sin(this.camRotY) * this.camDist * Math.cos(this.camRotX);
      const idealCZ = pz - Math.cos(this.camRotY) * this.camDist * Math.cos(this.camRotX);
      const idealCY = py - Math.sin(this.camRotX) * this.camDist;

      const cameraPos = new THREE.Vector3(idealCX, Math.max(1.2, idealCY), idealCZ);
      const playerPos = new THREE.Vector3(px, py, pz);

      // Raycaster für Wand-Kollision
      const direction = new THREE.Vector3().subVectors(cameraPos, playerPos).normalize();
      const distance = cameraPos.distanceTo(playerPos);

      const raycaster = new THREE.Raycaster(playerPos, direction, 0.1, distance);

      // Alle echten Wand-Meshes sammeln für Raycast
      const wallMeshes = [];
      const collectBlockers = obj => {
        if (!obj) return;
        if (obj.traverse) {
          obj.traverse(child => {
            if (child.isMesh && child.userData.cameraBlocker) wallMeshes.push(child);
          });
        } else if (obj.isMesh && obj.userData.cameraBlocker) {
          wallMeshes.push(obj);
        }
      };
      this.schoolBuilder?.wallMeshes?.forEach(collectBlockers);
      this._extraMeshes.forEach(collectBlockers);
      this.interactables?.forEach(obj => collectBlockers(obj.group));

      const intersects = raycaster.intersectObjects(wallMeshes);

      if (intersects.length > 0) {
        // Kamera bis zur Wand schieben
        const hitDist = intersects[0].distance - 0.3;
        if (hitDist < 2.4) {
          const indoorDist = 1.85;
          cameraPos.set(
            px - Math.sin(this.camRotY) * indoorDist,
            py + 2.75,
            pz - Math.cos(this.camRotY) * indoorDist,
          );
        } else {
          cameraPos.copy(playerPos).add(direction.multiplyScalar(Math.max(1.8, hitDist)));
        }
      }

      this.camera.position.lerp(cameraPos, 0.15);
      this.camera.lookAt(px, py + 0.3, pz);
      if (this.playerBlob && !this.isHidden) {
        const camPlayerDist = this.camera.position.distanceTo(playerPos);
        this.playerBlob.visible = camPlayerDist > 2.15;
      }
    }
  }

  _toggleCamera() {
    this.camMode = this.camMode === 'TP' ? 'FP' : 'TP';
    if (this.camMode === 'FP') {
      if (this.playerBlob) this.playerBlob.visible = false;
      this._showToast('📷 Ego-Perspektive', '#40a9ff');
    } else {
      this.camDist = 8; this.camRotX = -0.3;
      if (this.playerBlob && !this.isHidden) this.playerBlob.visible = true;
      this._showToast('📷 3rd-Person-Kamera', '#40a9ff');
    }
  }

  // ─────────────────────────────────────────────
  //  H-TASTE VERSTECKEN (Phase 4)
  // ─────────────────────────────────────────────
  _handleHideKey() {
    if (this.isHidden) {
      this._toggleHide();
      return;
    }
    // Nächsten Locker in Reichweite suchen
    let closestLocker = null;
    let minDist = 2.8;
    if (this.interactables) {
      this.interactables.forEach(obj => {
        if (!(obj instanceof Locker)) return;
        const dist = Math.hypot(this.playerObj.position.x - obj.x, this.playerObj.position.z - obj.z);
        if (dist < minDist) {
          minDist = dist;
          closestLocker = obj;
        }
      });
    }
    if (closestLocker && closestLocker.currentState === LockerState.Open) {
      this._toggleHideInObject(closestLocker);
    } else if (closestLocker) {
      // Locker öffnen und dann verstecken
      closestLocker.interact();
      if (closestLocker.currentState === LockerState.Open) {
        this._toggleHideInObject(closestLocker);
      }
    } else {
      this._showToast('Kein offener Spind in der Nähe! (E = öffnen)', '#8899aa');
    }
  }

  // ─────────────────────────────────────────────
  //  INTERAKTION (Lockers, Desks, Verstecken)
  // ─────────────────────────────────────────────
  _updateInteractPrompt() {
    const prompt = document.getElementById('interactPrompt');
    const text = document.getElementById('interactPromptText');
    if (!prompt || !text || !this.playerObj || !this.interactables) return;

    if (this.isHidden) {
      text.textContent = '🚪 [E] Aussteigen';
      prompt.style.display = 'block';
      return;
    }

    let closestLabel = null;
    let minDist = 2.5;
    this.interactables.forEach(obj => {
      if (!obj || !Number.isFinite(obj.x) || !Number.isFinite(obj.z)) return;
      const dist = Math.hypot(this.playerObj.position.x - obj.x, this.playerObj.position.z - obj.z);
      if (dist >= minDist) return;
      minDist = dist;

      if (obj instanceof Locker) {
        if (obj.currentState === LockerState.Open) closestLabel = '✋ [E] Verstecken';
        else if (obj.currentState === LockerState.Locked) closestLabel = '🔑 [E] Spind öffnen';
        else closestLabel = '✋ [E] Spind öffnen';
      } else if (typeof Desk !== 'undefined' && obj instanceof Desk) {
        closestLabel = '🔎 [E] Tisch durchsuchen';
      } else {
        closestLabel = '✋ [E] Interagieren';
      }
    });

    if (closestLabel) {
      text.textContent = closestLabel;
      prompt.style.display = 'block';
    } else {
      prompt.style.display = 'none';
    }
  }

  _handleInteraction() {
    if (this.isHidden) {
      this._toggleHide(); // Aussteigen
      return;
    }
    if (!this.playerObj || !this.interactables) return;
    
    // Finde das nächste interaktive Objekt
    let closestObj = null;
    let minDist = 2.5; // Interaktions-Reichweite
    
    this.interactables.forEach(obj => {
      const dist = Math.hypot(this.playerObj.position.x - obj.x, this.playerObj.position.z - obj.z);
      if (dist < minDist) {
        minDist = dist;
        closestObj = obj;
      }
    });
    
    if (closestObj) {
      closestObj.interact();
      if (closestObj instanceof Locker) this.audio.locker();
      if (this.networkManager) {
        this.networkManager.sendObjectInteract(closestObj.id, closestObj.currentState);
      }
    } else {
      this._showToast('Nichts zum Interagieren in der Nähe.', '#8899aa');
    }
  }

  _syncObjectInteraction(objId, actionState) {
    const obj = this.interactables.find(o => o.id === objId);
    if (obj && obj instanceof Locker) {
      obj.currentState = actionState;
      if (actionState === 2 /* Open */) {
        obj.mesh.material.color.setHex(0x445566);
      }
      obj._updateUI();
    }
  }

  _toggleHideInObject(obj) {
    this.isHidden = true;
    this.playerBlob.visible = false;
    this.audio.setMuted(true);
    document.getElementById('stealthIndicator')?.classList.add('visible');
    document.getElementById('interactBtn').innerHTML = '🚪<br><small>Aussteigen</small>';
    this.playerObj.position.set(obj.x, 0, obj.z);
    this._showToast('👻 Im Spind versteckt!', '#8899aa');
    
    // Im Multiplayer ausblenden
    if (this.networkManager) {
      this.networkManager.sendMove(obj.x, 0, obj.z, this.playerObj.rotation.y, false); // Wird von anderen noch als 'hidden' verarbeitet wenn nötig
    }
  }

  _toggleHide() {
    this.isHidden = false;
    this.audio.setMuted(false);
    if (this.camMode !== 'FP') this.playerBlob.visible = true;
    document.getElementById('stealthIndicator')?.classList.remove('visible');
    document.getElementById('interactBtn').innerHTML = '✋<br><small>Aktion (E)</small>';
    this._showToast('👀 Du bist nicht mehr versteckt!', '#8899aa');
  }

  // ─────────────────────────────────────────────
  //  MINIMAP (Room-basiert)
  // ─────────────────────────────────────────────
  _drawMinimap() {
    if (!this.minimapCtx || !this.playerObj || !this.schoolBuilder) return;
    const ctx = this.minimapCtx;
    const W = 130, H = 130;

    // Hintergrund
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(8,14,28,0.88)';
    ctx.fillRect(0, 0, W, H);

    // Schule-Layout Bereich (ca. -20 bis +24 auf beiden Achsen)
    const worldMin = -24, worldMax = 24;
    const worldSize = worldMax - worldMin;

    const toMM = (wx, wz) => ({
      mx: ((wx - worldMin) / worldSize) * W,
      my: ((wz - worldMin) / worldSize) * H,
    });

    // Räume zeichnen
    this.schoolBuilder.rooms.forEach(room => {
      const { mx, my } = toMM(room.x, room.z);
      const mw = (room.width / worldSize) * W;
      const md = (room.depth / worldSize) * H;

      if (room.type === ROOM_TYPES.EXIT) {
        ctx.fillStyle = '#00e676';
        ctx.beginPath();
        ctx.arc(mx, my, 5, 0, Math.PI * 2);
        ctx.fill();
      } else if (room.type === ROOM_TYPES.CLASSROOM) {
        ctx.fillStyle = 'rgba(90,120,180,0.5)';
        ctx.fillRect(mx - mw/2, my - md/2, mw - 1, md - 1);
      } else if (room.type === ROOM_TYPES.HALLWAY) {
        ctx.fillStyle = 'rgba(70,90,140,0.6)';
        ctx.fillRect(mx - mw/2, my - md/2, mw - 1, md - 1);
      } else {
        ctx.fillStyle = 'rgba(60,80,120,0.4)';
        ctx.fillRect(mx - mw/2, my - md/2, mw - 1, md - 1);
      }
    });

    // Pickups (gelb)
    this.toolPickups.forEach(p => {
      if (p.collected) return;
      const { mx, my } = toMM(p.x, p.z);
      ctx.fillStyle = '#ffcf40';
      ctx.beginPath(); ctx.arc(mx, my, 2.5, 0, Math.PI * 2); ctx.fill();
    });

    // Lehrer (rot)
    this.npcs.forEach(npc => {
      if (!npc.isTeacher) return;
      const { mx, my } = toMM(npc.group.position.x, npc.group.position.z);
      ctx.fillStyle = '#ff3300';
      ctx.beginPath(); ctx.arc(mx, my, 3.2, 0, Math.PI * 2); ctx.fill();
    });

    // Spieler (weiß + Richtungsanzeige)
    const { mx, my } = toMM(this.playerObj.position.x, this.playerObj.position.z);
    ctx.fillStyle = this.isHidden ? '#888888' : '#ffffff';
    ctx.beginPath(); ctx.arc(mx, my, 4.5, 0, Math.PI * 2); ctx.fill();

    ctx.strokeStyle = '#ffcf40';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(mx, my);
    ctx.lineTo(mx + Math.sin(this.playerObj.rotation.y) * 8, my + Math.cos(this.playerObj.rotation.y) * 8);
    ctx.stroke();
  }

  // ─────────────────────────────────────────────
  //  GLOW SHADER FÜR EXIT (Phase 3.2)
  // ─────────────────────────────────────────────
  _createGlowMesh(geometry, glowColor, intensity = 0.6) {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        glowColor: { value: new THREE.Color(glowColor) },
        b: { value: 0.3 },
        p: { value: 3.5 },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vViewPos = normalize((modelViewMatrix * vec4(position, 1.0)).xyz);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 glowColor;
        uniform float b;
        uniform float p;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          float a = pow(b + 0.7 * abs(dot(vNormal, vViewPos)), p);
          gl_FragColor = vec4(glowColor, a * 0.85);
        }
      `,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    const glow = new THREE.Mesh(geometry.clone(), mat);
    glow.scale.multiplyScalar(1.3);
    return glow;
  }

  // ─────────────────────────────────────────────
  //  FLACKERNDE DECKENLAMPEN (Phase 3)
  // ─────────────────────────────────────────────
  _updateFlickeringLights(dt) {
    this._extraMeshes.forEach(light => {
      if (!light.userData.isFlickering) return;
      // Perlin-ähnliches Flackern mit mehreren Frequenzen
      const t = this.globalT;
      const flicker = 0.6
        + 0.25 * Math.sin(t * 7.3 + light.userData.flickerSeed || 0)
        + 0.15 * Math.sin(t * 23.1 + (light.userData.flickerSeed || 0) * 1.7);
      // Gelegentliches hartes Flackern (Lampe flimmert)
      const hardFlicker = Math.random() < 0.008 ? 0.1 : 1.0;
      light.intensity = light.userData.baseIntensity * flicker * hardFlicker;
    });
  }

  // Flackernde Deckenlampen in Fluren erstellen
  _createCeilingLamps(rooms) {
    let totalSpotlights = 0;
    const MAX_SPOTLIGHTS = 12; // WebGL-Limit für SpotLights
    rooms.forEach(room => {
      if (room.type !== ROOM_TYPES.HALLWAY) return;
      // Alle 6 Einheiten eine Lampe im Flur
      const numLamps = Math.max(1, Math.floor(room.depth / 6));
      for (let i = 0; i < numLamps && totalSpotlights < MAX_SPOTLIGHTS; i++) {
        const lz = room.z - room.depth / 2 + (i + 0.5) * (room.depth / numLamps);

        // Lampen-Mesh (Röhre)
        const lampGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.8, 8);
        const lampMat = new THREE.MeshStandardMaterial({ color: 0xddddcc, emissive: 0xffffee, emissiveIntensity: 0.8 });
        const lamp = new THREE.Mesh(lampGeo, lampMat);
        lamp.rotation.z = Math.PI / 2;
        lamp.position.set(room.x, CONFIG.WALL_HEIGHT - 0.05, lz);
        this.scene.add(lamp);
        this._extraMeshes.push(lamp);

        // Flackerndes SpotLight (begrenzt) - FIX: Niedrigere Intensität
        const spotLight = new THREE.SpotLight(0xfff5cc, 0.5, 9, 0.7, 0.5, 1.5);
        spotLight.position.set(room.x, CONFIG.WALL_HEIGHT - 0.1, lz);
        spotLight.target.position.set(room.x, 0, lz);
        spotLight.userData.isFlickering = true;
        spotLight.userData.baseIntensity = 0.5;
        spotLight.userData.flickerSeed = Math.random() * 100;
        this.scene.add(spotLight);
        this.scene.add(spotLight.target);
        this._extraMeshes.push(spotLight);
        totalSpotlights++;
      }
    });
  }

  // ─────────────────────────────────────────────
  //  MULTIPLAYER HELPERS
  // ─────────────────────────────────────────────
  _updateNetworkPlayer(peerId, x, y, z, rot, isSprinting) {
    if (!this.networkPlayers) this.networkPlayers = {};
    let p = this.networkPlayers[peerId];
    
    if (!p) {
      // Neuer Mitspieler gefunden
      p = new THREE.Group();
      
      const role = (this.multiplayerRoles && this.multiplayerRoles[peerId]) || 'student';
      const color = role === 'teacher' ? 0xff3300 : 0x3ae2ce;
      
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.5, 0.5, 1.8, 16),
        new THREE.MeshStandardMaterial({ color, roughness: 0.6 })
      );
      body.position.y = 0.9;
      body.castShadow = true;
      p.add(body);
      
      const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.4, 16, 16),
        new THREE.MeshStandardMaterial({ color: 0xffe0bd })
      );
      head.position.y = 2.1;
      p.add(head);
      
      this.scene.add(p);
      this.networkPlayers[peerId] = p;
    }
    
    // Update position
    p.visible = true;
    p.position.set(x, y, z);
    p.rotation.y = rot;
    
    // Animate
    if (p.children[0]) {
      const isMoving = Math.hypot(x - (p.userData.lastX || x), z - (p.userData.lastZ || z)) > 0.01;
      if (isMoving) {
        const speed = isSprinting ? 22 : 14;
        p.children[0].rotation.z = Math.sin(this.globalT * speed) * 0.15;
      } else {
        p.children[0].rotation.z = 0;
      }
    }
    
    p.userData.lastX = x;
    p.userData.lastZ = z;
  }

  _removeNetworkPlayer(peerId) {
    if (this.networkPlayers && this.networkPlayers[peerId]) {
      this.scene.remove(this.networkPlayers[peerId]);
      delete this.networkPlayers[peerId];
    }
  }

  _updateInventoryUI() {
    if (!this.inventory) this.inventory = [];
    const iconSpan = document.getElementById('hudToolIcon');
    if (iconSpan) {
      if (this.inventory.length === 0) {
        iconSpan.textContent = '🎒';
      } else {
        const keys = this.inventory.filter(i => i === 'Schlüssel').length;
        const books = this.inventory.filter(i => i === 'Buch' || i === 'Notiz').length;
        iconSpan.textContent = `🔑 ${keys} 📖 ${books}`;
      }
    }
  }
}

// ═══════════════════════════════════════════════════════════════
//  START
// ═══════════════════════════════════════════════════════════════
window.addEventListener('load', () => {
    const game = new Game();
  game.boot();
});
