'use strict';
// ─────────────────────────────────────────────────────────────
//  Chunky little characters, built from rounded shapes
// ─────────────────────────────────────────────────────────────

class Character {
  constructor() {
    this.group = new THREE.Group();
    this.rig = new THREE.Group();
    this.group.add(this.rig);
    this.phase = Math.random() * 6; this.t = Math.random() * 9;
    this.pose = 'normal';
  }
  _part(name, x, y, z, draw) {
    const b = new Batch();
    draw(new Pen(b));
    const m = b.build(MATS.actor); m.castShadow = true; m.position.set(x, y, z);
    this.rig.add(m); this[name] = m;
    return m;
  }
  clear() { [...this.rig.children].forEach(m => { this.rig.remove(m); if (m.geometry) m.geometry.dispose(); }); }

  /** speed: units/s, run: 0..1 lean */
  animate(dt, speed, run = 0) {
    this.t += dt;
    const k = Math.min(1, speed / 3);
    this.phase += dt * (4 + speed * 1.75);
    const s = Math.sin(this.phase) * k, amp = 0.75 + run * 0.35;
    const ease = Math.min(1, dt * 14), to = (o, p, v) => { o[p] += (v - o[p]) * ease; };
    to(this.legL.rotation, 'x', s * amp); to(this.legR.rotation, 'x', -s * amp);
    if (this.pose === 'reach') { to(this.armL.rotation, 'x', -1.5); to(this.armR.rotation, 'x', -1.5); }
    else if (this.pose === 'cheer') { to(this.armL.rotation, 'x', -2.8 + Math.sin(this.t * 12) * 0.3); to(this.armR.rotation, 'x', -2.8 - Math.sin(this.t * 12) * 0.3); }
    else if (this.pose === 'shock') { to(this.armL.rotation, 'x', -2.7); to(this.armR.rotation, 'x', -2.7); }
    else { to(this.armL.rotation, 'x', -s * amp * 0.9); to(this.armR.rotation, 'x', s * amp * 0.9); }
    to(this.armL.rotation, 'z', -0.12 - run * 0.15); to(this.armR.rotation, 'z', 0.12 + run * 0.15);
    const breathe = Math.sin(this.t * 2.2) * 0.012 * (1 - k);
    this.rig.position.y = Math.abs(Math.sin(this.phase)) * 0.07 * k + (this.pose === 'cheer' ? Math.abs(Math.sin(this.t * 7)) * 0.22 : 0);
    to(this.rig.rotation, 'x', run * 0.2 * k);
    this.torso.scale.y = 1 + breathe;
    to(this.head.rotation, 'x', -run * 0.12 * k);
    this.head.rotation.z = Math.sin(this.phase) * 0.05 * k;
  }
}

const FACE = {
  eyes(p, y, z, gap = 0.13, s = 1) {
    [-gap, gap].forEach(x => p.ball(x, y, z, 0.045 * s, 0.068 * s, 0.03, 0x1b1e2b, 10).ball(x + 0.016, y + 0.024, z + 0.022, 0.014, 0.018, 0.012, 0xffffff, 6));
  },
};

class Student extends Character {
  constructor(outfit) { super(); this.dress(outfit); }
  dress(o) {
    this.clear();
    const item = id => WARDROBE.find(w => w.id === id);
    const shirt = item(o.shirt)?.color ?? 0xe2493b, dark = shade(shirt, 0.78), skin = 0xf3b98f, hair = 0x5b3322, jeans = 0x33456e;
    this._part('torso', 0, 0.36, 0, p => {
      p.rbox(0, 0.24, 0, 0.5, 0.48, 0.36, 0.13, shirt).rbox(0, 0.44, -0.12, 0.42, 0.16, 0.2, 0.07, dark).rbox(0, 0.13, 0.17, 0.28, 0.14, 0.05, 0.02, dark).rbox(0, 0.02, 0, 0.44, 0.1, 0.32, 0.04, dark);
      [-0.06, 0.06].forEach(x => p.cyl(x, 0.36, 0.185, 0.011, 0.13, 0xffffff, 1, 0, 0, 0, 6));
      const bag = o.bag && item(o.bag);
      if (bag?.id === 'bag_rocket') {
        [-0.12, 0.12].forEach(x => p.cyl(x, 0.24, -0.27, 0.095, 0.38, 0xe9edf0).cyl(x, 0.5, -0.27, 0.095, 0.16, 0xe2493b, 0.1).cyl(x, 0.02, -0.27, 0.06, 0.1, 0x39404f, 1.4));
      } else if (bag) p.rbox(0, 0.25, -0.27, 0.38, 0.42, 0.22, 0.09, bag.color).rbox(0, 0.17, -0.38, 0.26, 0.18, 0.07, 0.03, shade(bag.color, 0.8)).rbox(0, 0.48, -0.27, 0.12, 0.06, 0.05, 0.02, shade(bag.color, 0.7));
      if (bag) [-0.17, 0.17].forEach(x => p.box(x, 0.33, 0.16, 0.055, 0.24, 0.06, bag.color ? shade(bag.color, 0.7) : 0x39404f));
    });
    this._part('head', 0, 0.86, 0, p => {
      p.rbox(0, 0.26, 0, 0.58, 0.52, 0.52, 0.2, skin).ball(-0.29, 0.23, 0, 0.05, 0.08, 0.06, skin, 8).ball(0.29, 0.23, 0, 0.05, 0.08, 0.06, skin, 8);
      FACE.eyes(p, 0.25, 0.25);
      p.ball(0, 0.18, 0.265, 0.03, 0.022, 0.02, 0xe59d72, 8);
      p.b.geo(SHAPES.get('smile', () => new THREE.TorusGeometry(0.062, 0.013, 6, 14, Math.PI).rotateZ(Math.PI)), 0x9c4a3a, p._m(0.015, 0.125, 0.258, 1, 0.75, 1));
      [-0.19, 0.19].forEach(x => p.ball(x, 0.15, 0.235, 0.05, 0.03, 0.02, 0xf09a80, 8));
      [-0.13, 0.13].forEach(x => p.box(x, 0.355, 0.255, 0.1, 0.022, 0.02, hair, 0, 0, x > 0 ? 0.1 : -0.1));
      const full = !['hat_beanie', 'hat_grad', 'hat_cap'].includes(o.hat);
      p.rbox(0, 0.34, -0.1, 0.62, 0.42, 0.44, 0.17, hair);
      if (full) { p.rbox(0, 0.47, 0.02, 0.61, 0.2, 0.52, 0.09, hair); [[-0.18, 0.47, 0.24, 0.5], [0.0, 0.48, 0.26, 0.1], [0.17, 0.47, 0.24, -0.4]].forEach(([x, y, z, r]) => p.rbox(x, y, z, 0.22, 0.15, 0.12, 0.05, hair, 0, 0, r)); p.rbox(0.05, 0.58, -0.05, 0.16, 0.14, 0.14, 0.06, hair, 0, 0, -0.5); }
      if (o.hat === 'hat_cap') p.rbox(0, 0.47, -0.01, 0.64, 0.22, 0.58, 0.1, 0x2f6fb3).rbox(0, 0.4, 0.36, 0.46, 0.05, 0.28, 0.02, 0x265a92).ball(0, 0.59, 0, 0.04, 0.03, 0.04, 0xffffff, 8).rbox(0, 0.49, 0.28, 0.16, 0.12, 0.03, 0.01, 0xffc21a);
      if (o.hat === 'hat_beanie') p.rbox(0, 0.48, -0.01, 0.65, 0.3, 0.6, 0.14, 0xe2603f).rbox(0, 0.37, -0.01, 0.67, 0.12, 0.62, 0.05, 0xfff0d8).ball(0, 0.68, 0, 0.1, 0.1, 0.1, 0xfff0d8, 9);
      if (o.hat === 'hat_phones') { p.b.geo(SHAPES.get('band', () => new THREE.TorusGeometry(0.35, 0.035, 8, 20, Math.PI)), 0x2b2f3a, p._m(0, 0.27, -0.02, 1, 1, 1)); [-0.33, 0.33].forEach(x => p.rbox(x, 0.25, -0.01, 0.1, 0.24, 0.22, 0.045, 0xffc21a)); }
      if (o.hat === 'hat_grad') p.rbox(0, 0.46, -0.01, 0.6, 0.16, 0.54, 0.05, 0x262b45).box(0, 0.56, 0, 0.82, 0.04, 0.82, 0x1d2137, 0, 0.785).cyl(0, 0.59, 0, 0.03, 0.03, 0xffc21a).box(0.24, 0.58, 0.18, 0.34, 0.015, 0.02, 0xffc21a, 0, -0.65).cyl(0.4, 0.48, 0.3, 0.03, 0.18, 0xffc21a, 1, 0, 0, 0, 8);
      if (o.hat === 'hat_crown') { p.cyl(0, 0.6, 0, 0.22, 0.12, 0xffc21a, 1.08); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; p.cyl(Math.sin(a) * 0.2, 0.71, Math.cos(a) * 0.2, 0.055, 0.14, 0xffc21a, 0.05, 0, 0, 0, 6).ball(Math.sin(a) * 0.225, 0.6, Math.cos(a) * 0.225, 0.028, 0.028, 0.028, i & 1 ? 0xe2493b : 0x3b83cf, 6); } }
      if (o.face === 'face_glasses') { const g = SHAPES.get('rim', () => new THREE.TorusGeometry(0.085, 0.016, 6, 18)); [-0.125, 0.125].forEach(x => p.b.geo(g, 0x2b2f3a, p._m(x, 0.25, 0.285, 1, 1, 1))); p.box(0, 0.26, 0.29, 0.07, 0.016, 0.02, 0x2b2f3a); }
      if (o.face === 'face_shades') p.rbox(-0.13, 0.25, 0.28, 0.22, 0.14, 0.05, 0.022, 0x15171f).rbox(0.13, 0.25, 0.28, 0.22, 0.14, 0.05, 0.022, 0x15171f).box(0, 0.29, 0.285, 0.5, 0.025, 0.04, 0x15171f);
    });
    [['armL', -0.29], ['armR', 0.29]].forEach(([n, x]) => this._part(n, x, 0.76, 0, p => p.rbox(0, -0.14, 0, 0.17, 0.34, 0.18, 0.08, shirt).ball(0, -0.33, 0, 0.075, 0.075, 0.075, skin, 9).rbox(0, -0.27, 0, 0.18, 0.06, 0.19, 0.025, dark)));
    [['legL', -0.12], ['legR', 0.12]].forEach(([n, x]) => this._part(n, x, 0.4, 0, p => p.rbox(0, -0.14, 0, 0.19, 0.34, 0.2, 0.07, jeans).rbox(0, -0.34, 0.05, 0.2, 0.13, 0.32, 0.055, 0xf7f3e8).box(0, -0.385, 0.05, 0.19, 0.035, 0.31, 0xe2493b)));
  }
}

const GUARD_LOOK = {
  teacher:   { h: 1.22, top: 0x4c7d5b, legs: 0x5b4636, skin: 0xf0b892, hair: 0x8b8f99, extra: 'teacher' },
  monitor:   { h: 1.1, top: 0xf7f3e8, legs: 0x2f4a7a, skin: 0xc98658, hair: 0x1f1a1c, extra: 'monitor' },
  janitor:   { h: 1.26, top: 0x3d6fa8, legs: 0x345f91, skin: 0xe6a77c, hair: 0x4b2f22, extra: 'janitor' },
  principal: { h: 1.36, top: 0x2b2f4a, legs: 0x23263c, skin: 0xe9b08c, hair: 0xd9d9de, extra: 'principal' },
};

class Adult extends Character {
  constructor(type, night) {
    super();
    const g = GUARD_LOOK[type], dark = shade(g.top, 0.76);
    this.type = type; this.height = g.h * 1.5;
    this._part('torso', 0, 0.42, 0, p => {
      p.rbox(0, 0.28, 0, 0.6, 0.6, 0.4, 0.15, g.top);
      if (g.extra === 'teacher') p.rbox(0, 0.36, 0.17, 0.2, 0.42, 0.08, 0.03, 0xfdfaf0).box(0, 0.33, 0.215, 0.07, 0.36, 0.02, 0xd9483b).rbox(0, 0.03, 0, 0.56, 0.08, 0.4, 0.03, dark).rbox(-0.18, 0.4, 0.2, 0.1, 0.1, 0.03, 0.01, dark);
      if (g.extra === 'monitor') p.box(0, 0.3, 0.2, 0.13, 0.78, 0.03, 0xffa51f, 0, 0, 0.75).box(0, 0.3, -0.2, 0.13, 0.78, 0.03, 0xffa51f, 0, 0, -0.75).rbox(0.14, 0.42, 0.21, 0.1, 0.1, 0.03, 0.01, 0xffc21a);
      if (g.extra === 'janitor') p.rbox(0, 0.2, 0.18, 0.4, 0.34, 0.06, 0.02, dark).box(-0.17, 0.46, 0.19, 0.06, 0.22, 0.04, dark).box(0.17, 0.46, 0.19, 0.06, 0.22, 0.04, dark).cyl(0.31, 0.08, 0.05, 0.05, 0.05, 0xffc21a, 1, Math.PI / 2).rbox(0, 0.52, 0, 0.5, 0.12, 0.38, 0.05, 0xf3ead6);
      if (g.extra === 'principal') p.rbox(0, 0.36, 0.17, 0.18, 0.44, 0.08, 0.03, 0xffffff).box(0, 0.33, 0.215, 0.075, 0.4, 0.02, 0x9b2335).box(-0.13, 0.4, 0.21, 0.09, 0.36, 0.02, dark, 0, 0, -0.25).box(0.13, 0.4, 0.21, 0.09, 0.36, 0.02, dark, 0, 0, 0.25).ball(0.2, 0.43, 0.2, 0.035, 0.035, 0.02, 0xffc21a, 8);
    });
    this._part('head', 0, 1.06, 0, p => {
      p.rbox(0, 0.23, 0, 0.5, 0.48, 0.46, 0.18, g.skin).ball(-0.25, 0.21, 0, 0.045, 0.07, 0.05, g.skin, 8).ball(0.25, 0.21, 0, 0.045, 0.07, 0.05, g.skin, 8).ball(0, 0.18, 0.25, 0.045, 0.05, 0.05, shade(g.skin, 0.9), 8);
      FACE.eyes(p, 0.26, 0.215, 0.115, 0.85);
      [-0.115, 0.115].forEach(x => p.box(x, 0.36, 0.225, 0.13, 0.035, 0.03, shade(g.hair, 0.7), 0, 0, x > 0 ? 0.28 : -0.28));
      p.box(0, 0.08, 0.225, 0.12, 0.022, 0.02, 0x8a3f33);
      if (g.extra === 'teacher') { p.rbox(0, 0.42, -0.04, 0.53, 0.16, 0.48, 0.07, g.hair).rbox(0, 0.28, -0.13, 0.54, 0.34, 0.3, 0.1, g.hair); const r = SHAPES.get('rimA', () => new THREE.TorusGeometry(0.075, 0.014, 6, 16)); [-0.115, 0.115].forEach(x => p.b.geo(r, 0x2b2f3a, p._m(x, 0.26, 0.25, 1, 1, 1))); p.box(0, 0.27, 0.255, 0.07, 0.014, 0.02, 0x2b2f3a); }
      if (g.extra === 'monitor') p.rbox(0, 0.42, -0.03, 0.55, 0.2, 0.5, 0.09, g.hair).rbox(0, 0.24, -0.16, 0.56, 0.44, 0.26, 0.11, g.hair).rbox(0, 0.3, -0.34, 0.16, 0.36, 0.16, 0.07, g.hair).ball(0, 0.44, -0.3, 0.06, 0.06, 0.06, 0xffa51f, 8);
      if (g.extra === 'janitor') p.rbox(0, 0.43, -0.01, 0.55, 0.18, 0.5, 0.08, 0x345f91).rbox(0, 0.38, 0.29, 0.4, 0.04, 0.22, 0.018, 0x2a4d77).rbox(0, 0.24, -0.15, 0.52, 0.28, 0.22, 0.08, g.hair).rbox(0, 0.115, 0.24, 0.26, 0.075, 0.07, 0.03, g.hair);
      if (g.extra === 'principal') { [-0.22, 0.22].forEach(x => p.rbox(x, 0.26, -0.06, 0.12, 0.26, 0.36, 0.05, g.hair)); p.rbox(0, 0.24, -0.2, 0.44, 0.28, 0.12, 0.05, g.hair).ball(0.08, 0.455, 0.09, 0.07, 0.02, 0.05, 0xfff3e2, 8).rbox(-0.075, 0.115, 0.24, 0.15, 0.06, 0.07, 0.025, g.hair, 0, 0, 0.25).rbox(0.075, 0.115, 0.24, 0.15, 0.06, 0.07, 0.025, g.hair, 0, 0, -0.25); }
    });
    const sleeve = g.extra === 'janitor' ? 0xf3ead6 : g.top;
    [['armL', -0.35], ['armR', 0.35]].forEach(([n, x]) => this._part(n, x, 0.92, 0, p => {
      p.rbox(0, -0.2, 0, 0.18, 0.46, 0.2, 0.08, sleeve).ball(0, -0.45, 0, 0.08, 0.08, 0.08, g.skin, 9);
      if (n === 'armR' && night) p.cyl(0, -0.47, 0.13, 0.05, 0.24, 0x2b2f3a, 1.3, Math.PI / 2).cyl(0, -0.47, 0.26, 0.07, 0.03, 0xfff2b0, 1, Math.PI / 2);
      else if (n === 'armR' && g.extra === 'teacher') p.box(0, -0.5, 0.2, 0.05, 0.03, 0.6, 0xe0b15e);
      else if (n === 'armR' && g.extra === 'principal') p.rbox(0, -0.62, 0, 0.12, 0.26, 0.42, 0.04, 0x7a4732);
      else if (n === 'armR' && g.extra === 'monitor') p.box(0.02, -0.42, 0.1, 0.05, 0.34, 0.26, 0xb57a4c, 0.5).box(0.05, -0.41, 0.1, 0.02, 0.28, 0.21, 0xfdfbf2, 0.5);
    }));
    [['legL', -0.14], ['legR', 0.14]].forEach(([n, x]) => this._part(n, x, 0.46, 0, p => p.rbox(0, -0.18, 0, 0.22, 0.42, 0.24, 0.08, g.legs).rbox(0, -0.4, 0.06, 0.21, 0.13, 0.36, 0.055, 0x2b221f)));
    this.rig.scale.setScalar(g.h);
  }
}
