'use strict';
// ─────────────────────────────────────────────────────────────
//  Level geometry. Everything static is merged into three meshes
//  with vertex colours: floor, solids (cut away in front of the
//  player) and a transparent overlay for shading and light pools.
// ─────────────────────────────────────────────────────────────

const WALL_H = 2.15;
const lin = hex => new THREE.Color(hex).convertSRGBToLinear();
const shade = (hex, k) => { const c = new THREE.Color(hex); c.multiplyScalar(k); return c.getHex(); };
const mixHex = (a, b, k) => new THREE.Color(a).lerp(new THREE.Color(b), k).getHex();

/** Collects transformed, coloured geometry and bakes it into one mesh. */
class Batch {
  constructor(alpha = false) { this.p = []; this.n = []; this.c = []; this.alpha = alpha; }
  tri(a, b, c, n, col, al = [1, 1, 1]) {
    [a, b, c].forEach((v, i) => { this.p.push(v[0], v[1], v[2]); this.n.push(n[0], n[1], n[2]); this.c.push(col.r, col.g, col.b); if (this.alpha) this.c.push(al[i]); });
  }
  quad(a, b, c, d, n, hex, al = [1, 1, 1, 1]) {
    const col = lin(hex);
    this.tri(a, b, c, n, col, [al[0], al[1], al[2]]);
    this.tri(a, c, d, n, col, [al[0], al[2], al[3]]);
  }
  /** Flat rectangle on the ground. al = alpha at NW, SW, SE, NE. */
  flat(x0, z0, x1, z1, y, hex, al) { this.quad([x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], [0, 1, 0], hex, al); }
  geo(g, hex, m) {
    const s = g.index ? g.toNonIndexed() : g, p = s.attributes.position, n = s.attributes.normal, vc = s.attributes.color;
    const nm = new THREE.Matrix3().getNormalMatrix(m), v = new THREE.Vector3(), c = hex === null ? null : lin(hex);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m); this.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z);
      if (c) this.c.push(c.r, c.g, c.b); else this.c.push(vc.getX(i), vc.getY(i), vc.getZ(i));
    }
    return this;
  }
  build(material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, this.alpha ? 4 : 3));
    return new THREE.Mesh(g, material);
  }
}

// ── Reusable shapes ──
const SHAPES = {
  _c: {},
  get(key, make) { return this._c[key] || (this._c[key] = make()); },
  box() { return this.get('box', () => new THREE.BoxGeometry(1, 1, 1)); },
  cyl(top = 1, seg = 12) { return this.get('cyl' + top + '_' + seg, () => new THREE.CylinderGeometry(0.5 * top, 0.5, 1, seg)); },
  ball(seg = 12) { return this.get('ball' + seg, () => new THREE.SphereGeometry(0.5, seg, Math.round(seg * 0.7))); },
  /** Box with rounded edges, r relative to the shortest side. */
  rbox(w, h, d, r) {
    return this.get(`r${w}_${h}_${d}_${r}`, () => {
      const g = new THREE.BoxGeometry(w, h, d, 6, 6, 6).toNonIndexed(), p = g.attributes.position, n = g.attributes.normal;
      const ix = w / 2 - r, iy = h / 2 - r, iz = d / 2 - r, v = new THREE.Vector3(), q = new THREE.Vector3();
      const snap = (a, inner, half) => { const s = Math.sign(a), t = Math.abs(a) / half; return t < 0.34 ? s * inner * t / 0.34 * (t < 0.01 ? 0 : 1) : s * (inner + (half - inner) * (t - 0.334) / 0.666); };
      for (let i = 0; i < p.count; i++) {
        v.set(snap(p.getX(i), ix, w / 2), snap(p.getY(i), iy, h / 2), snap(p.getZ(i), iz, d / 2));
        q.set(Math.max(-ix, Math.min(ix, v.x)), Math.max(-iy, Math.min(iy, v.y)), Math.max(-iz, Math.min(iz, v.z)));
        v.sub(q);
        if (v.lengthSq() < 1e-10) v.set(n.getX(i), n.getY(i), n.getZ(i));
        v.normalize(); n.setXYZ(i, v.x, v.y, v.z);
        v.multiplyScalar(r).add(q); p.setXYZ(i, v.x, v.y, v.z);
      }
      return g;
    });
  },
  model(name) {
    return this.get('m_' + name, () => {
      const m = MODEL_DATA[name], raw = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
      const P = new Int16Array(raw(m.p)), N = new Int8Array(raw(m.n)), C = new Uint8Array(raw(m.c)), I = new Uint16Array(raw(m.i));
      const g = new THREE.BufferGeometry(), col = new Float32Array(C.length), c = new THREE.Color();
      for (let i = 0; i < C.length; i += 3) { c.setRGB(C[i] / 255, C[i + 1] / 255, C[i + 2] / 255).convertSRGBToLinear(); col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b; }
      g.setAttribute('position', new THREE.Float32BufferAttribute(Float32Array.from(P, v => v / 8000), 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(Float32Array.from(N, v => v / 127), 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setIndex(new THREE.BufferAttribute(I, 1));
      return g.toNonIndexed();
    });
  },
};

/** Places shapes relative to a movable origin. */
class Pen {
  constructor(batch, x = 0, y = 0, z = 0, rot = 0, scale = 1) {
    this.b = batch;
    this.base = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot, 0)), new THREE.Vector3(scale, scale, scale));
  }
  _m(x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
    return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)).premultiply(this.base);
  }
  box(x, y, z, w, h, d, hex, rx, ry, rz) { this.b.geo(SHAPES.box(), hex, this._m(x, y, z, w, h, d, rx, ry, rz)); return this; }
  rbox(x, y, z, w, h, d, r, hex, rx, ry, rz) { this.b.geo(SHAPES.rbox(w, h, d, r), hex, this._m(x, y, z, 1, 1, 1, rx, ry, rz)); return this; }
  cyl(x, y, z, r, h, hex, top = 1, rx, ry, rz, seg) { this.b.geo(SHAPES.cyl(top, seg), hex, this._m(x, y, z, r * 2, h, r * 2, rx, ry, rz)); return this; }
  ball(x, y, z, rx, ry, rz, hex, seg) { this.b.geo(SHAPES.ball(seg), hex, this._m(x, y, z, rx * 2, ry * 2, rz * 2)); return this; }
  model(name, x, y, z, s, ry = 0) { this.b.geo(SHAPES.model(name), null, this._m(x, y, z, s, s, s, 0, ry, 0)); return this; }
}

// ── Materials (shared by all levels) ──
const MATS = {
  init() {
    this.floor = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.overlay = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
    this.glow = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.solid = new THREE.MeshLambertMaterial({ vertexColors: true });
    // Fades out whatever stands between the camera and the player
    this.cut = { uCutPos: { value: new THREE.Vector3(0.5, 0.5, 9999) }, uCutRes: { value: new THREE.Vector2(1, 1) }, uCutR: { value: 0.13 } };
    this.solid.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, this.cut);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vCutD;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvCutD = -mvPosition.z;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying float vCutD; uniform vec3 uCutPos; uniform vec2 uCutRes; uniform float uCutR;`)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (vCutD < uCutPos.z) {
          vec2 d = gl_FragCoord.xy / uCutRes - uCutPos.xy; d.x *= uCutRes.x / uCutRes.y;
          float k = smoothstep(uCutR * 0.72, uCutR, length(d));
          float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (k < n) discard;
        }`);
    };
  },
};

class World {
  constructor(scene, level, theme) {
    this.level = level; this.theme = theme;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.scene = scene;
    this.floor = new Batch(); this.solid = new Batch(); this.over = new Batch(true); this.glow = new Batch(true);
    this.rnd = seededRandom(level.index + 77);
    this._ground(); this._floors(); this._walls(); this._lockers(); this._props(); this._decor(); this._outside();
    const add = (b, m, cast, recv, order) => { if (!b.p.length) return null; const o = b.build(m); o.castShadow = cast; o.receiveShadow = recv; o.renderOrder = order; o.frustumCulled = false; this.group.add(o); return o; };
    add(this.floor, MATS.floor, false, true, 0);
    this.solidMesh = add(this.solid, MATS.solid, true, true, 0);
    add(this.over, MATS.overlay, false, false, 1);
    add(this.glow, MATS.glow, false, false, 2);
    this._exitDoor();
    delete this.floor; delete this.solid; delete this.over; delete this.glow;
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse(o => { if (o.isMesh && !o.userData.shared) o.geometry.dispose(); });
  }

  _ground() {
    const { W, H } = this.level, g = this.theme.ground, m = 60, S = 6;
    for (let z = -m; z < H * TILE + m; z += S) for (let x = -m; x < W * TILE + m; x += S)
      this.floor.flat(x, z, x + S, z + S, -0.06, ((x + z) / S) & 1 ? g : shade(g, 0.965));
  }

  _floors() {
    const L = this.level, T = this.theme, f = this.floor, R = this.rnd;
    const wood = [0xd9a566, 0xd39c5b, 0xdfae72], carpet = [0x6b86a8, 0x6682a4], tile = [0xdfeaf0, 0xcbdce6], gym = [0xe6ae62, 0xe0a554, 0xebb76e], red = [0xb9584c, 0xb3524a];
    for (let y = 0; y < L.H; y++) for (let x = 0; x < L.W; x++) {
      if (!L.inside(x, y)) continue;
      const X = x * TILE, Z = y * TILE, type = L.roomType(L.cell(x, y));
      if (type === 'hall') {
        for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) f.flat(X + i, Z + j, X + i + 1, Z + j + 1, 0, (i + j) & 1 ? T.hallA : T.hallB);
      } else if (type === 'lab' || type === 'cafe') {
        const pal = type === 'lab' ? tile : [0xf3e3c3, 0xe7cfa6];
        for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) f.flat(X + i, Z + j, X + i + 1, Z + j + 1, 0, pal[(i + j) & 1]);
      } else if (type === 'office' || type === 'library') {
        const pal = type === 'office' ? red : carpet;
        for (let j = 0; j < 2; j++) f.flat(X, Z + j, X + TILE, Z + j + 1, 0, pal[(j + x) & 1]);
      } else {
        const pal = type === 'gym' ? gym : wood, n = type === 'gym' ? 4 : 5;
        for (let i = 0; i < n; i++) {
          const z0 = Z + i * TILE / n, z1 = Z + (i + 1) * TILE / n, split = 0.4 + ((x * 7 + i * 3 + y * 5) % 5) * 0.28;
          const a = pal[(x * 3 + i * 2 + y) % 3], b = pal[(x * 3 + i * 2 + y + 1 + Math.floor(R() * 2)) % 3];
          f.flat(X, z0, X + split, z1, 0, a); f.flat(X + split, z0, X + TILE, z1, 0, b);
        }
      }
    }
    // Gym court markings and rugs
    L.roomList.forEach(r => {
      const x0 = r.x0 * TILE, x1 = (r.x1 + 1) * TILE, z0 = r.y0 * TILE, z1 = (r.y1 + 1) * TILE, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      if (r.type === 'gym') {
        const line = (a, b, c, d) => this.over.flat(a, b, c, d, 0.012, 0xffffff, [0.85, 0.85, 0.85, 0.85]);
        const i = 0.7, w = 0.09;
        line(x0 + i, z0 + i, x1 - i, z0 + i + w); line(x0 + i, z1 - i - w, x1 - i, z1 - i); line(x0 + i, z0 + i, x0 + i + w, z1 - i); line(x1 - i - w, z0 + i, x1 - i, z1 - i); line(cx - w / 2, z0 + i, cx + w / 2, z1 - i);
        this._ring(this.over, cx, cz, 1.35, 1.45, 0.012, 0xffffff, 0.85);
        this._ring(this.over, cx, cz, 0, 1.35, 0.011, this.theme.wainscot, 0.5);
      }
      if (r.type === 'library' || r.type === 'class') return;
      if (r.type === 'office') this.over.flat(cx - 2, cz - 1, cx + 2, cz + 1.4, 0.012, 0xf4d58a, [0.75, 0.75, 0.75, 0.75]);
    });
  }
  _ring(b, x, z, r0, r1, y, hex, a, a2 = a, n = 40) {
    const c = lin(hex);
    for (let i = 0; i < n; i++) {
      const p = i / n * Math.PI * 2, q = (i + 1) / n * Math.PI * 2, P = (r, t) => [x + Math.cos(t) * r, y, z - Math.sin(t) * r];
      b.tri(P(r0, p), P(r1, p), P(r1, q), [0, 1, 0], c, [a, a2, a2]);
      if (r0 > 0) b.tri(P(r0, p), P(r1, q), P(r0, q), [0, 1, 0], c, [a, a2, a]);
    }
  }

  _wallPalette(c) {
    const T = this.theme;
    if (c === ' ' || c === '*') return { up: mixHex(0xd98a5f, T.trim, T.night * 0.45), low: mixHex(0xb96b47, T.trim, T.night * 0.45) };
    return ({
      hall: { up: T.wall, low: T.wainscot }, class: { up: 0xfff4d9, low: 0xe9b44c }, library: { up: 0xe9ddc6, low: 0x7a4f35 }, gym: { up: 0xf7ead2, low: 0xd97a3a },
      lab: { up: 0xf1f7f8, low: 0x6fb7c4 }, art: { up: 0xfdf0ea, low: 0xe5889b }, cafe: { up: 0xfff3dc, low: 0x8fbf6a }, office: { up: 0xf0e2cf, low: 0x6b4a6e },
    })[this.level.roomType(c)] || { up: T.wall, low: T.wainscot };
  }

  _walls() {
    const L = this.level, T = this.theme, s = this.solid, h = WALL_H, t = WALL_T / 2, low = 0.82, jamb = (TILE - DOOR_GAP) / 2;
    const cap = mixHex(T.trim, 0xffffff, 0.06), frame = 0x6d4630;
    // One wall panel. axis x: runs along x at height z. a/b: areas on the negative/positive side
    // e0/e1: whether that end is exposed (hidden ends would shimmer through the joints)
    const panel = (x0, z0, x1, z1, axisX, a, b, e0 = true, e1 = true) => {
      const A = this._wallPalette(a), B = this._wallPalette(b);
      const face = (p, q, n, P) => {
        [[0, low, P.low], [low, low + 0.07, shade(P.low, 0.78)], [low + 0.07, h, P.up]].forEach(([y0, y1, c]) => s.quad([p[0], y1, p[1]], [p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], n, c));
      };
      if (axisX) { face([x1, z0], [x0, z0], [0, 0, -1], A); face([x0, z1], [x1, z1], [0, 0, 1], B); }
      else { face([x0, z0], [x0, z1], [-1, 0, 0], A); face([x1, z1], [x1, z0], [1, 0, 0], B); }
      s.quad([x0, h, z0], [x0, h, z1], [x1, h, z1], [x1, h, z0], [0, 1, 0], cap);
      const end = mixHex(A.up, B.up, 0.5);
      if (axisX) { if (e0) s.quad([x0, h, z0], [x0, 0, z0], [x0, 0, z1], [x0, h, z1], [-1, 0, 0], end); if (e1) s.quad([x1, h, z1], [x1, 0, z1], [x1, 0, z0], [x1, h, z0], [1, 0, 0], end); }
      else { if (e1) s.quad([x0, h, z1], [x0, 0, z1], [x1, 0, z1], [x1, h, z1], [0, 0, 1], end); if (e0) s.quad([x1, h, z0], [x1, 0, z0], [x0, 0, z0], [x0, h, z0], [0, 0, -1], end); }
    };
    const pen = new Pen(s);
    const door = (x, z, axisX) => {
      const lintel = 0.3, w = DOOR_GAP;
      if (axisX) {
        pen.box(x, h - lintel / 2 + 0.02, z, w + 0.1, lintel, WALL_T + 0.1, frame);
        [-1, 1].forEach(k => pen.box(x + k * (w / 2 - 0.02), h / 2, z, 0.1, h, WALL_T + 0.1, frame));
      } else {
        pen.box(x, h - lintel / 2 + 0.02, z, WALL_T + 0.1, lintel, w + 0.1, frame);
        [-1, 1].forEach(k => pen.box(x, h / 2, z + k * (w / 2 - 0.02), WALL_T + 0.1, h, 0.1, frame));
      }
      this.over.flat(x - (axisX ? w / 2 : 0.3), z - (axisX ? 0.3 : w / 2), x + (axisX ? w / 2 : 0.3), z + (axisX ? 0.3 : w / 2), 0.014, 0x3b2a20, [0.35, 0.35, 0.35, 0.35]);
    };
    const S = TILE;
    for (let y = 0; y <= L.H; y++) for (let x = 0; x < L.W; x++) {
      const e = L.h[y][x]; if (!e) continue;
      const a = L.cell(x, y - 1), b = L.cell(x, y), z = y * S;
      const l = L.h[y][x - 1] || 0, r = L.h[y][x + 1] || 0;
      const x0 = x * S - (l ? 0 : t), x1 = (x + 1) * S + (r ? 0 : t);
      if (e === EDGE.WALL) panel(x0, z - t, x1, z + t, true, a, b, !l, !r);
      else { panel(x0, z - t, x * S + jamb, z + t, true, a, b, !l, true); panel((x + 1) * S - jamb, z - t, x1, z + t, true, a, b, true, !r); if (e === EDGE.DOOR) door((x + 0.5) * S, z, true); }
    }
    for (let y = 0; y < L.H; y++) for (let x = 0; x <= L.W; x++) {
      const e = L.v[y][x]; if (!e) continue;
      const a = L.cell(x - 1, y), b = L.cell(x, y), X = x * S;
      const z0 = y * S + (this._crossH(x, y) ? t : 0), z1 = (y + 1) * S - (this._crossH(x, y + 1) ? t : 0);
      const u = L.v[y - 1]?.[x] || 0, d = L.v[y + 1]?.[x] || 0;
      const f0 = !u && !this._crossH(x, y), f1 = !d && !this._crossH(x, y + 1);
      const Z0 = u || this._crossH(x, y) ? z0 : z0 - t, Z1 = d || this._crossH(x, y + 1) ? z1 : z1 + t;
      if (e === EDGE.WALL) panel(X - t, Z0, X + t, Z1, false, a, b, f0, f1);
      else { panel(X - t, Z0, X + t, y * S + jamb, false, a, b, f0, true); panel(X - t, (y + 1) * S - jamb, X + t, Z1, false, a, b, true, f1); if (e === EDGE.DOOR) door(X, (y + 0.5) * S, false); }
    }
    // Soft contact shading where floor meets wall
    const k = 0.42, w = 0.7;
    for (let y = 0; y < L.H; y++) for (let x = 0; x < L.W; x++) {
      if (!L.inside(x, y)) continue;
      const X = x * S, Z = y * S, Y = 0.016, c = 0x2a1c2e;
      if (L.edge(x, y, 0) === 1) this.over.flat(X, Z, X + S, Z + w, Y, c, [k, 0, 0, k]);
      if (L.edge(x, y, 2) === 1) this.over.flat(X, Z + S - w, X + S, Z + S, Y, c, [0, k, k, 0]);
      if (L.edge(x, y, 3) === 1) this.over.flat(X, Z, X + w, Z + S, Y, c, [k, k, 0, 0]);
      if (L.edge(x, y, 1) === 1) this.over.flat(X + S - w, Z, X + S, Z + S, Y, c, [0, 0, k, k]);
    }
  }
  _crossH(x, y) { const h = this.level.h[y]; return !!h && (!!h[x - 1] || !!h[x]); }

  _lockers() {
    const L = this.level, T = this.theme, pen = new Pen(this.solid);
    const isHide = (x, y) => L.hides.some(h => h.tile[0] === x && h.tile[1] === y);
    const locker = (x, z, w, hgt, d, c) => {
      pen.box(x, hgt / 2 + 0.05, z, w - 0.03, hgt, d, c);
      pen.box(x, 0.03, z, w, 0.06, d - 0.05, shade(c, 0.5));
      [0.86, 0.8, 0.74].forEach(k => pen.box(x, hgt * k, z + d / 2 + 0.005, w * 0.46, 0.028, 0.012, shade(c, 0.6)));
      pen.box(x + w * 0.27, hgt * 0.5, z + d / 2 + 0.02, 0.04, 0.16, 0.035, 0xe9edf0);
    };
    L.lockerBanks.forEach(b => b.forEach(t => {
      if (isHide(t.x, t.y)) {
        [-0.8, 0.8].forEach((o, i) => locker((t.x + 0.5) * TILE + o, t.y * TILE + WALL_T / 2 + 0.2, 0.4, 1.62, 0.4, T.lockers[i & 1]));
        return;
      }
      for (let i = 0; i < 4; i++) locker(t.x * TILE + 0.25 + i * 0.5, t.y * TILE + WALL_T / 2 + 0.2, 0.5, 1.62, 0.4, T.lockers[(i + t.x) & 1]);
    }));
    // Hiding lockers: always school-bus yellow, with a door that can swing
    this.hideDoors = L.hides.map(h => {
      const c = 0xffc21a, p = new Pen(this.solid, h.x, 0, h.z);
      p.box(0, 0.93, -0.24, 1.14, 1.86, 0.06, shade(c, 0.45)).box(-0.55, 0.93, 0, 0.06, 1.86, 0.54, c).box(0.55, 0.93, 0, 0.06, 1.86, 0.54, c).box(0, 1.86, 0, 1.16, 0.07, 0.56, c).box(0, 0.04, 0, 1.1, 0.08, 0.5, shade(c, 0.6));
      const b = new Batch(), d = new Pen(b);
      d.box(0.52, 0.95, 0, 1.04, 1.72, 0.05, c);
      [1.62, 1.54, 1.46, 1.38].forEach(y => d.box(0.52, y, 0.027, 0.56, 0.035, 0.012, 0x3a2b10));
      d.box(0.9, 0.95, 0.05, 0.05, 0.24, 0.05, 0x2b2f3a).box(0.52, 0.45, 0.03, 0.34, 0.2, 0.01, 0xfff6dd);
      const mesh = b.build(MATS.solid); mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.position.set(h.x - 0.52, 0, h.z + 0.27);
      this.group.add(mesh);
      this._ring(this.over, h.x, h.z + 0.85, 0.42, 0.52, 0.02, 0xffc21a, 0.95);
      return mesh;
    });
  }

  _props() {
    const R = this.rnd, books = [0xd9483b, 0x2f6fb3, 0xf2b134, 0x3f9a63, 0x8a56b5, 0xe88a3a, 0xf3ead6];
    this.level.props.forEach(p => {
      const pen = new Pen(this.solid, p.x, 0, p.z);
      const paper = (x, y, z, r = R() * 0.6 - 0.3) => pen.box(x, y, z, 0.26, 0.012, 0.34, 0xfdfbf2, 0, r, 0);
      const row = (x0, x1, y, z, max = 0.3) => { let x = x0; while (x < x1 - 0.06) { const w = 0.05 + R() * 0.055, hh = max * (0.7 + R() * 0.3); if (R() > 0.07) pen.box(x + w / 2, y + hh / 2, z, w * 0.92, hh, 0.22, books[Math.floor(R() * books.length)]); x += w; } };
      switch (p.kind) {
        case 'desk': pen.model('table', 0, 0, -0.3, 0.62).model('chair', 0.03, 0, 0.52, 0.72, Math.PI + (R() - 0.5) * 0.5); if (p.v < 0.6) paper(-0.2, 0.63, -0.25); if (p.v > 0.45) pen.model('books', 0.28, 0.73, -0.4, 0.42, R() * 3); if (p.v < 0.3) pen.cyl(0.35, 0.64, -0.1, 0.02, 0.3, 0xf2b134, 1, Math.PI / 2, 0.5, 0, 6); break;
        case 'teacherDesk': pen.rbox(0, 0.4, 0, 1.75, 0.78, 0.8, 0.05, 0x8a5a3a).box(0, 0.82, 0, 1.9, 0.07, 0.95, 0xb57a4c); paper(-0.3, 0.862, 0.05); paper(-0.1, 0.868, 0.1); pen.ball(0.6, 0.95, 0.05, 0.1, 0.1, 0.1, 0xd9483b).cyl(0.6, 1.06, 0.05, 0.012, 0.07, 0x5b3a22).model('books', 0.2, 0.97, -0.15, 0.45, 0.4); break;
        case 'cabinet': pen.model('cabinet', 0, 0, 0, 0.7); break;
        case 'plant': pen.cyl(0, 0.22, 0, 0.2, 0.44, 0xc9653f, 1.3); for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.13 + 0.02 * i; pen.b.geo(SHAPES.ball(8), i & 1 ? 0x3f9a5a : 0x55b06b, pen._m(Math.cos(a) * r, 0.62 + (i % 3) * 0.17, Math.sin(a) * r, 0.16, 0.5, 0.3, Math.sin(a) * 0.6, -a, -Math.cos(a) * 0.6)); } break;
        case 'shelf': {
          const w = p.len * TILE - 0.35, c = 0x8a5a38;
          pen.box(0, 0.9, 0, w, 1.8, 0.06, shade(c, 0.7)); [-1, 1].forEach(s => pen.box(s * w / 2, 0.92, 0, 0.08, 1.84, 0.66, c)); [0.06, 0.62, 1.18, 1.82].forEach(y => pen.box(0, y, 0, w, 0.06, 0.66, c));
          [0.09, 0.65, 1.21].forEach(y => { row(-w / 2 + 0.08, w / 2 - 0.08, y, 0.17, 0.44); row(-w / 2 + 0.08, w / 2 - 0.08, y, -0.17, 0.44); });
          for (let i = 0; i < p.len; i++) if (R() < 0.6) pen.model('books', -w / 2 + 0.7 + i * TILE, 1.96, 0, 0.5, R() * 3);
          break;
        }
        case 'cafeTable': {
          const top = [0xf7f3e8, 0xffd45e, 0x8fd0c4][Math.floor(p.v * 3)];
          pen.rbox(0, 0.7, 0, 3.3, 0.1, 0.85, 0.04, top); [-1.2, 1.2].forEach(x => pen.box(x, 0.35, 0, 0.1, 0.7, 0.6, 0x5a6472)); [-0.68, 0.68].forEach(z => { pen.rbox(0, 0.4, z, 3.1, 0.08, 0.32, 0.03, 0xe2603f); [-1.2, 1.2].forEach(x => pen.box(x, 0.2, z, 0.08, 0.4, 0.2, 0x5a6472)); });
          [-1, 0.1, 1.1].forEach(x => { if (R() < 0.75) { const z = R() < 0.5 ? 0.18 : -0.18; pen.box(x, 0.765, z, 0.5, 0.03, 0.34, 0x3b7fb5).cyl(x - 0.08, 0.79, z, 0.1, 0.03, 0xffffff).ball(x - 0.08, 0.82, z, 0.06, 0.04, 0.06, [0xd9483b, 0x6fae4e, 0xf0b63a][Math.floor(R() * 3)], 8).cyl(x + 0.15, 0.84, z, 0.04, 0.13, 0xf08a3a, 1, 0, 0, 0, 8); } });
          break;
        }
        case 'vault': pen.box(0, 0.3, 0, 1.5, 0.6, 0.7, 0xc98a4b).box(0, 0.2, 0, 1.52, 0.05, 0.72, 0x8a5a3a).box(0, 0.42, 0, 1.52, 0.05, 0.72, 0x8a5a3a).rbox(0, 0.7, 0, 1.55, 0.24, 0.75, 0.1, 0x9a4f36); break;
        case 'mats': for (let i = 0; i < 6; i++) pen.rbox((R() - 0.5) * 0.1, 0.14 + i * 0.27, (R() - 0.5) * 0.1, 1.6, 0.25, 1.5, 0.08, i & 1 ? 0x2f6fb3 : 0x3b83cf); break;
        case 'balls': pen.box(0, 0.12, 0, 1.4, 0.06, 0.5, 0x39404f).box(0, 0.62, 0, 1.4, 0.06, 0.5, 0x39404f); [-0.7, 0.7].forEach(x => pen.box(x, 0.45, 0, 0.06, 0.9, 0.5, 0x39404f)); [0.32, 0.82].forEach((y, j) => [-0.45, 0, 0.45].forEach((x, i) => pen.ball(x, y, 0, 0.18, 0.18, 0.18, [0xe8792e, 0xf6f0e2, 0xe8792e, 0xd9483b, 0xe8792e, 0xffc21a][i + j * 3]))); break;
        case 'bossDesk': pen.rbox(0, 0.4, 0, 1.9, 0.78, 0.95, 0.06, 0x5b3426).box(0, 0.82, 0, 2.05, 0.08, 1.1, 0x7a4732).box(-0.35, 1.08, 0.05, 0.62, 0.4, 0.05, 0x2b2f3a, 0, 0.3, 0).box(-0.35, 0.88, 0.05, 0.12, 0.08, 0.12, 0x2b2f3a).cyl(0.65, 0.98, 0, 0.03, 0.26, 0xd2a63c).ball(0.65, 1.14, 0, 0.17, 0.1, 0.17, 0x3f9a63).rbox(0, 0.75, -0.8, 0.7, 0.9, 0.16, 0.07, 0x2b2f3a); paper(0.25, 0.87, 0.2); break;
        case 'copier': pen.rbox(0, 0.45, 0, 1.05, 0.9, 0.8, 0.05, 0xe4e6ea).rbox(0, 0.98, -0.03, 1.0, 0.14, 0.72, 0.05, 0xb7bdc9).box(0.3, 0.93, 0.36, 0.3, 0.06, 0.1, 0x3b83cf).box(-0.62, 0.6, 0, 0.25, 0.03, 0.4, 0xb7bdc9); paper(-0.62, 0.63, 0, 0); break;
        case 'sofa': pen.rbox(0, 0.28, 0.05, 1.7, 0.34, 0.85, 0.1, 0x3b8f8b).rbox(0, 0.62, -0.32, 1.7, 0.6, 0.24, 0.1, 0x337c79); [-0.8, 0.8].forEach(x => pen.rbox(x, 0.45, 0.05, 0.22, 0.4, 0.85, 0.09, 0x337c79)); pen.rbox(0.45, 0.6, -0.1, 0.4, 0.4, 0.14, 0.06, 0xffc21a, -0.3, 0, 0.2); break;
        case 'labBench': {
          const w = p.len * TILE - 0.6;
          pen.box(0, 0.4, 0, w, 0.8, 0.75, 0xf2f5f6).box(0, 0.83, 0, w + 0.1, 0.07, 0.9, 0x33424f); for (let x = -w / 2 + 0.4; x < w / 2; x += 0.8) pen.box(x, 0.45, 0.385, 0.7, 0.6, 0.02, 0xcfdade).box(x + 0.25, 0.6, 0.41, 0.04, 0.12, 0.03, 0x33424f);
          const cols = [0x57d06f, 0xf05a8b, 0x4fb7f0, 0xffb52e];
          for (let x = -w / 2 + 0.35; x < w / 2 - 0.2; x += 0.62) { const c = cols[Math.floor(R() * 4)], k = R(); if (k < 0.4) pen.cyl(x, 0.98, -0.1, 0.13, 0.22, c, 0.35).cyl(x, 1.13, -0.1, 0.045, 0.12, 0xe8f4f7); else if (k < 0.7) pen.box(x, 0.95, 0.05, 0.34, 0.05, 0.1, 0xa9713f).cyl(x - 0.1, 1.0, 0.05, 0.03, 0.2, c, 1, 0, 0, 0, 8).cyl(x, 1.0, 0.05, 0.03, 0.2, cols[Math.floor(R() * 4)], 1, 0, 0, 0, 8).cyl(x + 0.1, 1.0, 0.05, 0.03, 0.2, c, 1, 0, 0, 0, 8); else if (k < 0.85) pen.box(x, 0.9, 0, 0.2, 0.05, 0.28, 0x2b2f3a).box(x, 1.06, -0.1, 0.06, 0.32, 0.06, 0x2b2f3a).cyl(x, 1.16, 0.02, 0.045, 0.26, 0xe9edf0, 1, 0.5); }
          break;
        }
        case 'skeleton': pen.cyl(0, 0.03, 0, 0.25, 0.06, 0x2b2f3a).cyl(0, 0.75, 0, 0.02, 1.4, 0x2b2f3a); { const b = 0xf6f1e0; pen.ball(0, 1.55, 0, 0.14, 0.16, 0.15, b).box(0, 1.42, 0.06, 0.12, 0.05, 0.1, b); [1.28, 1.2, 1.12, 1.04].forEach((y, i) => pen.box(0, y, 0, 0.34 - i * 0.03, 0.035, 0.18, b)); pen.box(0, 1.1, 0, 0.05, 0.5, 0.05, b).box(0, 0.84, 0, 0.26, 0.09, 0.12, b); [-1, 1].forEach(s => pen.box(s * 0.08, 0.45, 0, 0.05, 0.75, 0.05, b).box(s * 0.22, 1.0, 0, 0.045, 0.6, 0.045, b, 0, 0, s * 0.1).box(s * 0.05, 1.57, 0.13, 0.05, 0.05, 0.04, 0x2b2f3a)); } break;
        case 'easel': { const c = 0xb07a4a, a = [0xe2603f, 0x3b83cf, 0xffc21a, 0x57b071, 0x8a56b5]; pen.box(-0.32, 0.6, 0.1, 0.06, 1.3, 0.06, c, 0, 0, -0.12).box(0.32, 0.6, 0.1, 0.06, 1.3, 0.06, c, 0, 0, 0.12).box(0, 0.6, -0.25, 0.06, 1.3, 0.06, c, 0.35).box(0, 0.6, 0.16, 0.8, 0.05, 0.1, c).box(0, 1.02, 0.12, 0.9, 0.78, 0.04, 0xfffdf6, -0.08); const v = Math.floor(p.v * 5); pen.box(-0.12, 0.95, 0.15, 0.4, 0.34, 0.02, a[v], -0.08, 0, 0.3).b.geo(SHAPES.cyl(1, 16), a[(v + 2) % 5], pen._m(0.18, 1.18, 0.135, 0.28, 0.02, 0.28, Math.PI / 2 - 0.08)); break; }
        case 'artTable': pen.box(0, 0.7, 0, 1.6, 0.07, 1.1, 0xf3ead6); [[-0.7, -0.45], [0.7, -0.45], [-0.7, 0.45], [0.7, 0.45]].forEach(([x, z]) => pen.box(x, 0.34, z, 0.08, 0.68, 0.08, 0xb07a4a)); [0xe2603f, 0x3b83cf, 0xffc21a, 0x57b071].forEach((c, i) => pen.cyl(-0.5 + i * 0.3, 0.82, -0.2, 0.08, 0.16, 0xffffff, 1, 0, 0, 0, 10).cyl(-0.5 + i * 0.3, 0.905, -0.2, 0.07, 0.01, c, 1, 0, 0, 0, 10)); paper(0.1, 0.745, 0.25); break;
        case 'bench': pen.rbox(0, 0.42, 0, 1.5, 0.1, 0.42, 0.04, 0xb57a4c); [-0.55, 0.55].forEach(x => pen.box(x, 0.2, 0, 0.08, 0.4, 0.34, 0x39404f)); if (R() < 0.5) pen.rbox(0.4, 0.66, 0, 0.36, 0.42, 0.24, 0.1, 0x8a56b5); break;
        case 'bin': pen.cyl(0, 0.35, 0, 0.24, 0.7, 0x4b5a6b, 1.15).cyl(0, 0.72, 0, 0.29, 0.05, 0x39404f).ball(0.35, 0.07, 0.15, 0.07, 0.07, 0.07, 0xfdfbf2, 6); break;
      }
    });
  }

  /** Boards, posters, windows and clocks on north walls — the ones the camera sees. */
  _decor() {
    const L = this.level, R = this.rnd, T = this.theme, pen = new Pen(this.solid), t = WALL_T / 2;
    L.roomList.forEach(r => {
      const z = r.y0 * TILE + t, w = (r.x1 - r.x0 + 1) * TILE, cx = (r.x0 * TILE) + w / 2;
      const free = (x, half) => { for (let i = Math.floor((x - half) / TILE); i <= Math.floor((x + half - 0.01) / TILE); i++) if (L.h[r.y0][i] !== EDGE.WALL || L.hides.some(h => h.tile[0] === i && h.tile[1] === r.y0)) return false; return true; };
      const board = (x, bw, c) => { pen.box(x, 1.42, z + 0.03, bw + 0.14, 0.98, 0.05, 0xa9713f).box(x, 1.42, z + 0.05, bw, 0.84, 0.04, c).box(x, 0.93, z + 0.1, bw + 0.1, 0.05, 0.14, 0xc98a4b); };
      const poster = x => { const c = [0xe2603f, 0x3b83cf, 0xffc21a, 0x57b071, 0x8a56b5]; const a = c[Math.floor(R() * 5)], b = c[Math.floor(R() * 5)]; pen.box(x, 1.45, z + 0.02, 0.62, 0.82, 0.02, 0xfffdf6).box(x, 1.6, z + 0.035, 0.5, 0.4, 0.01, a).b.geo(SHAPES.cyl(1, 14), b === a ? 0xffffff : b, pen._m(x, 1.6, z + 0.045, 0.26, 0.01, 0.26, Math.PI / 2)); pen.box(x, 1.28, z + 0.035, 0.44, 0.04, 0.01, 0x39404f).box(x - 0.06, 1.2, z + 0.035, 0.32, 0.04, 0.01, 0x9aa3b2); };
      const window_ = x => { pen.box(x, 1.42, z + 0.02, 1.3, 1.0, 0.04, 0xffffff).box(x, 1.42, z + 0.035, 1.14, 0.84, 0.03, T.night ? 0x27366b : (T.id === 'afternoon' ? 0xffd08a : 0xa9e0f2)).box(x, 1.42, z + 0.055, 0.05, 0.84, 0.03, 0xffffff).box(x, 1.42, z + 0.055, 1.14, 0.05, 0.03, 0xffffff); if (T.id !== 'morning' || R() < 0.7) this._shaft(x, z); };
      let used = 0;
      const outside = !L.inside(r.x0, r.y0 - 1);
      if (r.type === 'class' || r.type === 'lab') {
        for (const x of [cx, cx - TILE, cx + TILE, cx - 1, cx + 1]) if (free(x, 1.6)) {
          board(x, 3, r.type === 'lab' ? 0xf5f8f8 : 0x2e6350); used = x;
          const ink = r.type === 'lab' ? 0x3b83cf : 0xf3f3e6;
          for (let i = 0; i < 3; i++) pen.box(x - 1.0 + i * 0.75, 1.62 - i * 0.12, z + 0.075, 0.55, 0.035, 0.01, ink).box(x - 1.05 + i * 0.75, 1.5 - i * 0.12, z + 0.075, 0.4, 0.035, 0.01, ink);
          break;
        }
      }
      for (let i = r.x0; i <= r.x1; i++) {
        const x = (i + 0.5) * TILE;
        if ((used && Math.abs(x - used) < 2.45) || !free(x, 0.8)) continue;
        if (outside && R() < 0.75) window_(x); else if (R() < 0.8 && r.type !== 'library') poster(x);
      }
      if (r.type === 'gym') { const x = [cx, cx + 2, cx - 2].find(q => free(q, 0.9)); if (x) pen.box(x, 1.75, z + 0.12, 1.3, 0.8, 0.06, 0xffffff).box(x, 1.68, z + 0.16, 0.5, 0.36, 0.02, 0xe2603f).box(x, 1.68, z + 0.165, 0.42, 0.28, 0.02, 0xffffff).b.geo(SHAPES.get('hoop', () => new THREE.TorusGeometry(0.24, 0.025, 6, 18)), 0xe8792e, pen._m(x, 1.5, z + 0.42, 1, 1, 1, Math.PI / 2)); }
    });
    // Light pools under hallway lamps, brighter at night
    for (let y = 0; y < L.H; y++) for (let x = 0; x < L.W; x++) if (L.cell(x, y) === '.' && x % 5 === 2 && y % 6 === (L.index % 2 ? 1 : 0)) {
      const c = L.center(x, y);
      this._ring(this.glow, c.x, c.z + 0.6, 0, 3, 0.02, T.night ? 0xffd890 : 0xfff0c0, T.night ? 0.4 : 0.12, 0);
    }
    if (T.night) L.roomList.forEach(r => this._ring(this.glow, (r.x0 + r.x1 + 1), (r.y0 + r.y1 + 1), 0, 3.4, 0.02, 0x7f9cff, 0.13, 0));
  }
  /** Sun through a window, falling across the floor. */
  _shaft(x, z) {
    const T = this.theme, c = T.night ? 0x8fa8ff : (T.id === 'afternoon' ? 0xffb45a : 0xfff0b8), a = T.night ? 0.2 : 0.34, k = T.id === 'afternoon' ? 1.1 : (T.night ? -0.7 : 0.6);
    [[-0.56, -0.03], [0.03, 0.56]].forEach(([l, r]) => this.glow.quad([x + l + 0.2 * k, 0.022, z + 0.35], [x + l + 1.7 * k, 0.022, z + 2.9], [x + r + 1.7 * k, 0.022, z + 2.9], [x + r + 0.2 * k, 0.022, z + 0.35], [0, 1, 0], c, [a, a * 0.15, a * 0.15, a]));
  }

  _outside() {
    const L = this.level, R = this.rnd, T = this.theme, pen = new Pen(this.solid), S = TILE, e = L.exit;
    const dim = c => T.night ? mixHex(c, T.trim, 0.45) : c;
    const [dx, dy] = DIRS4[e.dir];
    // Path and road in front of the exit
    const far = 200, rx = e.x + dx * 6.2, rz = e.z + dy * 6.2;
    this.floor.flat(Math.min(e.door.x, rx) - (dy ? 1.2 : 0), Math.min(e.door.z, rz) - (dx ? 1.2 : 0), Math.max(e.door.x, rx) + (dy ? 1.2 : 0), Math.max(e.door.z, rz) + (dx ? 1.2 : 0), -0.03, dim(0xe2d3b4));
    const road = dim(0x5a6270);
    if (dx) { this.floor.flat(rx - 2.6, -far, rx + 2.6, far, -0.02, road); for (let z = -40; z < 80; z += 3) this.floor.flat(rx - 0.07, z, rx + 0.07, z + 1.5, -0.01, dim(0xf6f0dc)); }
    else { this.floor.flat(-far, rz - 2.6, far, rz + 2.6, -0.02, road); for (let x = -40; x < 90; x += 3) this.floor.flat(x, rz - 0.07, x + 1.5, rz + 0.07, -0.01, dim(0xf6f0dc)); }
    // Trees and bushes
    const W = L.W * S, H = L.H * S;
    for (let i = 0; i < 90; i++) {
      const x = -16 + R() * (W + 32), z = -14 + R() * (H + 28), r = R();
      let ok = true;
      for (let j = -1; j <= 1 && ok; j++) for (let k = -1; k <= 1 && ok; k++) if (L.cell(Math.floor((x + j * 2) / S), Math.floor((z + k * 2) / S)) !== ' ') ok = false;
      if (z > H - 1 && !dy) ok = ok && r > 0.55; // keep the camera side low
      if (dx ? Math.abs(x - rx) < 4.4 : Math.abs(z - rz) < 4.4) ok = false;
      if (Math.abs(x - e.x) < 3 && Math.abs(z - e.z) < 3) ok = false;
      if (!ok) continue;
      const s = 0.8 + R() * 0.7, leaf = dim([0x4fa35a, 0x62b365, 0x3f9150, T.id === 'afternoon' ? 0xe08a3a : 0x74bd62][Math.floor(R() * 4)]);
      if (r < 0.55) pen.cyl(x, 0.6 * s, z, 0.14 * s, 1.2 * s, dim(0x7a5336)).ball(x, 1.75 * s, z, 0.95 * s, 0.9 * s, 0.95 * s, leaf, 9).ball(x + 0.45 * s, 1.4 * s, z + 0.3 * s, 0.6 * s, 0.55 * s, 0.6 * s, shade(leaf, 0.9), 8);
      else pen.ball(x, 0.25 * s, z, 0.55 * s, 0.42 * s, 0.5 * s, leaf, 8).ball(x + 0.45 * s, 0.18 * s, z + 0.1, 0.36 * s, 0.3 * s, 0.36 * s, shade(leaf, 0.92), 8);
    }
    this._bus(rx - dx * 0.9, rz - dy * 0.9, dx);
  }

  _bus(x, z, vertical) {
    const b = new Batch(), p = new Pen(b), y = 0xffc21a, k = 0x2b2f3a, g = this.theme.night ? 0xffe9a8 : 0xbfe6f2;
    p.rbox(0, 1.35, 0, 6.4, 1.9, 2.2, 0.2, y).rbox(-3.45, 0.95, 0, 1.0, 1.05, 2.0, 0.2, y).box(0, 1.02, 0, 6.42, 0.1, 2.22, k).box(0, 0.72, 0, 6.42, 0.07, 2.22, k);
    [1, -1].forEach(s => { for (let i = 0; i < 6; i++) p.box(-2.1 + i * 0.92, 1.68, s * 1.1, 0.74, 0.6, 0.05, g); [-2.6, 2.1].forEach(w => p.cyl(w, 0.45, s * 1.02, 0.45, 0.3, k, 1, Math.PI / 2).cyl(w, 0.45, s * 1.13, 0.2, 0.12, 0xd8dde5, 1, Math.PI / 2)); p.cyl(-3.95, 0.95, s * 0.65, 0.16, 0.08, 0xfff6cf, 1, 0, 0, Math.PI / 2); });
    p.box(-3.18, 1.75, 0, 0.1, 0.7, 1.8, g).box(0, 2.33, 0, 5.2, 0.08, 1.7, 0xf7f3e8).box(-3.0, 2.38, 0.6, 0.2, 0.14, 0.3, 0xe2493b).box(-3.0, 2.38, -0.6, 0.2, 0.14, 0.3, 0xe2493b);
    this.bus = b.build(MATS.solid); this.bus.castShadow = true; this.bus.receiveShadow = true;
    this.bus.position.set(x, 0, z); this.bus.rotation.y = vertical ? -Math.PI / 2 : 0;
    this.group.add(this.bus);
  }

  _exitDoor() {
    const e = this.level.exit, dx = DIRS4[e.dir][0], w = DOOR_GAP / 2;
    this.exitGroup = new THREE.Group();
    this.exitGroup.position.set(e.door.x, 0, e.door.z);
    this.exitGroup.rotation.y = dx ? Math.PI / 2 : 0;
    this.exitLeaves = [-1, 1].map(s => {
      const b = new Batch(), p = new Pen(b);
      p.box(-s * w / 2, 0.95, 0, w - 0.02, 1.9, 0.1, 0xd9483b).box(-s * w / 2, 1.35, 0, w * 0.6, 0.7, 0.12, 0xbfe6f2).box(-s * w * 0.8, 0.85, 0, 0.08, 0.1, 0.24, 0xe9edf0);
      const m = b.build(MATS.solid); m.castShadow = true; m.position.x = s * w; this.exitGroup.add(m); return m;
    });
    const b = new Batch(), p = new Pen(b);
    [-1, 1].forEach(s => p.box(s * (w + 0.04), 1.05, 0, 0.12, 2.1, WALL_T + 0.12, 0xf7f3e8));
    p.box(0, 2.05, 0, DOOR_GAP + 0.2, 0.3, WALL_T + 0.12, 0xf7f3e8);
    this.exitGroup.add(b.build(MATS.solid));
    // Illuminated sign: red while locked, green when open
    const c = document.createElement('canvas'); c.width = 256; c.height = 96;
    this.signTex = new THREE.CanvasTexture(c); this.signTex.encoding = THREE.sRGBEncoding;
    this.sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.signTex, depthTest: false }));
    this.sign.scale.set(1.7, 0.64, 1); this.sign.position.set(e.door.x, 2.75, e.door.z); this.sign.renderOrder = 6;
    this.group.add(this.exitGroup, this.sign);
    this.exitGlow = new THREE.Mesh(new THREE.RingGeometry(0.01, 1.6, 32), new THREE.MeshBasicMaterial({ color: 0x35d07a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.exitGlow.rotation.x = -Math.PI / 2;
    this.exitGlow.position.set(e.door.x - DIRS4[e.dir][0], 0.03, e.door.z - DIRS4[e.dir][1]);
    this.group.add(this.exitGlow);
    this.exitAnim = 0;
    this.setExitSign(false);
  }
  setExitSign(open) {
    const c = this.signTex.image, g = c.getContext('2d');
    g.clearRect(0, 0, 256, 96);
    g.fillStyle = '#1d2b4f'; g.beginPath(); const r = 18; g.moveTo(r, 0); g.arcTo(256, 0, 256, 96, r); g.arcTo(256, 96, 0, 96, r); g.arcTo(0, 96, 0, 0, r); g.arcTo(0, 0, 256, 0, r); g.fill();
    g.fillStyle = open ? '#25b566' : '#d9483b'; g.fillRect(9, 9, 238, 78);
    g.fillStyle = '#fff'; g.font = '56px "Alfa Slab One", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('EXIT', 128, 51);
    this.signTex.needsUpdate = true;
  }

  update(dt, time, open) {
    this.exitAnim += ((open ? 1 : 0) - this.exitAnim) * Math.min(1, dt * 5);
    this.exitLeaves[0].rotation.y = this.exitAnim * 1.9; this.exitLeaves[1].rotation.y = -this.exitAnim * 1.9;
    this.exitGlow.material.opacity = this.exitAnim * (0.4 + 0.2 * Math.sin(time * 4));
    this.sign.position.y = 2.75 + (open ? Math.sin(time * 4) * 0.08 : 0);
    this.hideDoors.forEach((d, i) => { const target = this.hideOpen === i ? -1.9 : 0; d.rotation.y += (target - d.rotation.y) * Math.min(1, dt * 14); });
  }
}
