'use strict';
// ─────────────────────────────────────────────────────────────
//  Level model — pure logic, no rendering (also used by the tests)
// ─────────────────────────────────────────────────────────────

function seededRandom(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const EDGE = { NONE: 0, WALL: 1, DOOR: 2, EXIT: 3 };
const DOOR_GAP = 1.5;      // clear width of a doorway
const WALL_T = 0.24;       // wall thickness
const DIRS4 = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // N E S W

class Level {
  constructor(def, index = 0) {
    this.def = def;
    this.index = index;
    this.rng = seededRandom(index + 11);
    this.W = Math.max(...def.map.map(r => r.length));
    this.H = def.map.length;
    this.rows = def.map.map(r => r.padEnd(this.W, ' '));
    this.exitOpen = false;
    this.blocked = new Map();   // tile key -> { tall }
    this.boxes = [];            // collision boxes
    this.props = [];            // furniture for the renderer
    this.hides = [];
    this.lockerBanks = [];
    this._buildEdges();
    this._reserveTiles();
    this._placeHides();
    this._furnish();
    this._placeCoins();
    this._buildBoxes();
  }

  // ── Coordinates ──
  key(x, y) { return y * 1000 + x; }
  center(x, y) { return { x: (x + 0.5) * TILE, z: (y + 0.5) * TILE }; }
  tileOf(x, z) { return [Math.floor(x / TILE), Math.floor(z / TILE)]; }
  cell(x, y) { return (y < 0 || y >= this.H || x < 0 || x >= this.W) ? ' ' : this.rows[y][x]; }
  inside(x, y) { const c = this.cell(x, y); return c !== ' ' && c !== '*'; }
  roomType(c) { return c === '.' ? 'hall' : this.def.rooms[c]; }

  // ── Walls & doors ── v[y][x]: edge west of tile x,  h[y][x]: edge north of tile y
  _buildEdges() {
    const { W, H } = this;
    this.v = Array.from({ length: H }, () => new Uint8Array(W + 1));
    this.h = Array.from({ length: H + 1 }, () => new Uint8Array(W));
    const kind = (a, b) => {
      if (a === b) return EDGE.NONE;
      const outA = a === ' ' || a === '*', outB = b === ' ' || b === '*';
      if (outA && outB) return EDGE.NONE;
      if ((a === '*' && b === '.') || (b === '*' && a === '.')) return EDGE.EXIT;
      return EDGE.WALL;
    };
    for (let y = 0; y < H; y++) for (let x = 0; x <= W; x++) this.v[y][x] = kind(this.cell(x - 1, y), this.cell(x, y));
    for (let y = 0; y <= H; y++) for (let x = 0; x < W; x++) this.h[y][x] = kind(this.cell(x, y - 1), this.cell(x, y));

    // Collect straight wall runs shared by the same two areas and cut doors into them.
    const links = new Set((this.def.links || []).flatMap(l => [l, l[1] + l[0]]));
    const wantsDoor = (a, b) => (a === '.' && this.def.rooms[b]) || (b === '.' && this.def.rooms[a]) || links.has(a + b);
    const cut = (run, set) => {
      const n = run.length;
      const at = n >= 9 ? [1, n - 2] : [n <= 2 ? 0 : 1 + Math.floor(this.rng() * (n - 2))];
      at.forEach(i => set(run[i]));
    };
    for (let y = 0; y <= H; y++) {
      let run = [], tag = '';
      for (let x = 0; x <= W; x++) {
        const a = this.cell(x, y - 1), b = this.cell(x, y);
        const t = x < W && this.h[y][x] === EDGE.WALL && wantsDoor(a, b) ? a + b : '';
        if (t !== tag) { if (tag) cut(run, i => { this.h[y][i] = EDGE.DOOR; }); run = []; tag = t; }
        if (t) run.push(x);
      }
    }
    for (let x = 0; x <= W; x++) {
      let run = [], tag = '';
      for (let y = 0; y <= H; y++) {
        const a = this.cell(x - 1, y), b = this.cell(x, y);
        const t = y < H && this.v[y][x] === EDGE.WALL && wantsDoor(a, b) ? a + b : '';
        if (t !== tag) { if (tag) cut(run, i => { this.v[i][x] = EDGE.DOOR; }); run = []; tag = t; }
        if (t) run.push(y);
      }
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (this.cell(x, y) !== '*') continue;
      this.exit = { x, y, ...this.center(x, y) };
      if (this.cell(x - 1, y) === '.') this.exit.dir = 1;       // leaves to the east
      else if (this.cell(x + 1, y) === '.') this.exit.dir = 3;  // west
      else this.exit.dir = 2;                                   // south
      const [dx, dy] = DIRS4[this.exit.dir];
      this.exit.door = { x: this.exit.x - dx * TILE / 2, z: this.exit.z - dy * TILE / 2 };
      this.exit.inner = [x - dx, y - dy];
    }
  }

  /** Edge between a tile and its neighbour in direction d (N E S W). */
  edge(x, y, d) {
    if (d === 0) return this.h[y]?.[x] ?? EDGE.WALL;
    if (d === 2) return this.h[y + 1]?.[x] ?? EDGE.WALL;
    if (d === 3) return this.v[y]?.[x] ?? EDGE.WALL;
    return this.v[y]?.[x + 1] ?? EDGE.WALL;
  }
  _open(e) { return e === EDGE.NONE || e === EDGE.DOOR || (e === EDGE.EXIT && this.exitOpen); }
  walkable(x, y) { return this.inside(x, y) && !this.blocked.has(this.key(x, y)); }

  neighbours(x, y) {
    const out = [];
    const ok = [];
    for (let d = 0; d < 4; d++) {
      const nx = x + DIRS4[d][0], ny = y + DIRS4[d][1];
      ok[d] = this._open(this.edge(x, y, d)) && this.walkable(nx, ny);
      if (ok[d]) out.push([nx, ny, 1]);
    }
    // Diagonals only where both orthogonal ways round are free (no corner cutting, no doors)
    for (let d = 0; d < 4; d++) {
      const e = (d + 1) % 4;
      if (!ok[d] || !ok[e]) continue;
      const ax = x + DIRS4[d][0], ay = y + DIRS4[d][1], bx = x + DIRS4[e][0], by = y + DIRS4[e][1];
      const nx = ax + DIRS4[e][0], ny = ay + DIRS4[e][1];
      if (this.edge(x, y, d) || this.edge(x, y, e) || this.edge(ax, ay, e) || this.edge(bx, by, d)) continue;
      if (this.walkable(nx, ny)) out.push([nx, ny, 1.42]);
    }
    return out;
  }

  /** Shortest tile path, start excluded. Empty when already there, null when unreachable. */
  path(from, to) {
    const goal = this.key(to[0], to[1]), start = this.key(from[0], from[1]);
    if (goal === start) return [];
    const dist = new Map([[start, 0]]), prev = new Map(), open = [[0, from[0], from[1]]];
    while (open.length) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i;
      const [, x, y] = open.splice(bi, 1)[0];
      const k = this.key(x, y);
      if (k === goal) {
        const out = [];
        let c = goal;
        while (c !== start) { out.unshift([c % 1000, Math.floor(c / 1000)]); c = prev.get(c); }
        return out;
      }
      const g = dist.get(k);
      for (const [nx, ny, w] of this.neighbours(x, y)) {
        const nk = this.key(nx, ny), ng = g + w;
        if (ng < (dist.get(nk) ?? Infinity)) {
          dist.set(nk, ng); prev.set(nk, k);
          open.push([ng + Math.hypot(nx - to[0], ny - to[1]), nx, ny]);
        }
      }
    }
    return null;
  }

  flood(from) {
    const seen = new Set([this.key(from[0], from[1])]), q = [from];
    while (q.length) {
      const [x, y] = q.pop();
      for (const [nx, ny] of this.neighbours(x, y)) {
        const k = this.key(nx, ny);
        if (!seen.has(k)) { seen.add(k); q.push([nx, ny]); }
      }
    }
    return seen;
  }

  nearestWalkable(x, y) {
    if (this.walkable(x, y)) return [x, y];
    let best = null, bd = 1e9;
    for (let j = 0; j < this.H; j++) for (let i = 0; i < this.W; i++) {
      const d = Math.hypot(i - x, j - y);
      if (d < bd && this.walkable(i, j)) { bd = d; best = [i, j]; }
    }
    return best;
  }

  // ── Placement ──
  _reserveTiles() {
    const d = this.def;
    this.reserved = new Set();
    const keep = p => this.reserved.add(this.key(p[0], p[1]));
    this.start = d.start;
    this.keys = d.keys;
    this.items = [];
    Object.entries(d.items || {}).forEach(([type, list]) => list.forEach(at => this.items.push({ type, at })));
    [d.start, ...d.keys, ...this.items.map(i => i.at), this.exit.inner].forEach(keep);
    d.guards.forEach(g => {
      if (g.at) keep(g.at);
      (g.path || []).forEach((p, i, a) => (this.path(p, a[(i + 1) % a.length]) || []).concat([p]).forEach(keep));
    });
    for (let y = 0; y < this.H; y++) for (let x = 0; x < this.W; x++)
      for (let k = 0; k < 4; k++) if (this.edge(x, y, k) >= EDGE.DOOR) keep([x, y]);
  }

  /** Lockers stand on north walls so the camera always sees their fronts. */
  _placeHides() {
    const spots = [];
    for (let y = 0; y < this.H; y++) {
      let run = [];
      const flush = () => {
        if (run.length) {
          const bank = run.map(x => ({ x, y }));
          if (this.cell(run[0], y) === '.') this.lockerBanks.push(bank);
          bank.forEach((t, i) => { if (i % 3 === 1 || bank.length < 3) spots.push(t); });
        }
        run = [];
      };
      for (let x = 0; x <= this.W; x++) {
        const c = this.cell(x, y);
        const good = this.inside(x, y) && this.h[y][x] === EDGE.WALL && (c === '.' || (run.length === 0 && this.roomType(c) !== 'gym' && this.cell(x - 1, y) !== c));
        const taken = [...this.keys, ...this.items.map(i => i.at), this.start].some(p => p[0] === x && p[1] === y);
        if (good && !taken) { if (run.length && this.cell(run[0], y) !== c) flush(); run.push(x); if (c !== '.') flush(); } else flush();
      }
      flush();
    }
    // Spread the hiding places as far apart as possible
    const want = Math.min(this.def.hides, spots.length);
    const chosen = [];
    if (want) chosen.push(spots.splice(Math.floor(this.rng() * spots.length), 1)[0]);
    while (chosen.length < want && spots.length) {
      let bi = 0, bd = -1;
      spots.forEach((s, i) => {
        const hall = this.cell(s.x, s.y) === '.' ? 1.35 : 1;
        const d = hall * Math.min(...chosen.map(c => Math.hypot(c.x - s.x, c.y - s.y)));
        if (d > bd) { bd = d; bi = i; }
      });
      chosen.push(spots.splice(bi, 1)[0]);
    }
    this.hides = chosen.map(t => {
      this.reserved.add(this.key(t.x, t.y));
      const c = this.center(t.x, t.y);
      return { tile: [t.x, t.y], x: c.x, z: t.y * TILE + WALL_T / 2 + 0.3, frontX: c.x, frontZ: t.y * TILE + 1.15, room: this.roomType(this.cell(t.x, t.y)) };
    });
  }

  _tryBlock(tiles, prop) {
    if (tiles.some(([x, y]) => !this.walkable(x, y) || this.reserved.has(this.key(x, y)))) return false;
    const before = this.flood(this.start).size;
    tiles.forEach(([x, y]) => this.blocked.set(this.key(x, y), { tall: !!prop.tall }));
    if (this.flood(this.start).size !== before - tiles.length) {
      tiles.forEach(([x, y]) => this.blocked.delete(this.key(x, y)));
      return false;
    }
    const xs = tiles.map(t => t[0]), ys = tiles.map(t => t[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    prop.x = (x0 + x1 + 1) / 2 * TILE + (prop.dx || 0);
    prop.z = (y0 + y1 + 1) / 2 * TILE + (prop.dz || 0);
    prop.tiles = tiles;
    prop.len = Math.max(x1 - x0, y1 - y0) + 1;
    this.props.push(prop);
    if (prop.box) this.boxes.push(this._box(prop.x + (prop.ox || 0), prop.z + (prop.oz || 0), prop.box[0], prop.box[1]));
    return true;
  }
  _box(x, z, w, d, tag) { return { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, tag }; }

  _furnish() {
    this.roomList = Object.keys(this.def.rooms).map(id => {
      let x0 = 99, x1 = -1, y0 = 99, y1 = -1;
      for (let y = 0; y < this.H; y++) for (let x = 0; x < this.W; x++) if (this.cell(x, y) === id) {
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      return { id, type: this.def.rooms[id], x0, x1, y0, y1 };
    });
    const R = this.rng;
    this.roomList.forEach(r => {
      const { x0, x1, y0, y1 } = r;
      const mid = Math.floor((x0 + x1) / 2);
      const each = (sx, sy, fn) => { for (let y = y0 + sy[0]; y <= y1 - sy[1]; y += sy[2]) for (let x = x0 + sx[0]; x <= x1 - sx[1]; x += sx[2]) fn(x, y); };
      switch (r.type) {
        case 'class':
          this._tryBlock([[mid, y0]], { kind: 'teacherDesk', box: [1.7, 0.9], dz: 0.35 });
          each([x1 - x0 >= 5 ? 1 : 0, 0, 2], [1, 1, 1], (x, y) => this._tryBlock([[x, y]], { kind: 'desk', box: [1.25, 1.45], v: R() }));
          this._tryBlock([[x1, y0]], { kind: 'cabinet', box: [1.3, 0.7], dz: -0.5 });
          this._tryBlock([[x0, y1]], { kind: 'plant', box: [0.7, 0.7], dx: -0.45, dz: 0.4 });
          break;
        case 'library':
          for (let y = y0 + 1; y <= y1; y += 2) {
            const half = Math.floor((x1 - x0 - 1) / 2);
            const row = (a, n) => { for (let k = n; k > 0; k--) if (this._tryBlock(Array.from({ length: k }, (_, i) => [a + i, y]), { kind: 'shelf', tall: true, box: [k * TILE - 0.3, 0.75], v: R() })) break; };
            row(x0, Math.max(1, half)); row(x1 - Math.max(1, half) + 1, Math.max(1, half));
          }
          break;
        case 'cafe':
          each([1, 2, 4], [1, 1, 2], (x, y) => { if (x + 1 <= x1) this._tryBlock([[x, y], [x + 1, y]], { kind: 'cafeTable', box: [3.3, 1.7], v: R() }); });
          this._tryBlock([[x1, y1]], { kind: 'plant', box: [0.7, 0.7], dx: 0.45, dz: 0.4 });
          break;
        case 'gym':
          this._tryBlock([[x0 + 1, y0 + 1]], { kind: 'vault', box: [1.5, 0.8] });
          this._tryBlock([[x1 - 1, y1 - 1]], { kind: 'mats', tall: true, box: [1.6, 1.5] });
          this._tryBlock([[x0 + 2, y1 - 1]], { kind: 'mats', tall: true, box: [1.6, 1.5] });
          this._tryBlock([[x1, y0]], { kind: 'balls', box: [1.5, 0.7], dz: -0.4 });
          this._tryBlock([[mid + 1, y0 + 2]], { kind: 'vault', box: [1.5, 0.8] });
          break;
        case 'office':
          this._tryBlock([[mid, y0 + 1]], { kind: 'bossDesk', box: [1.8, 1.0], dz: -0.2 });
          this._tryBlock([[x1, y0]], { kind: 'cabinet', box: [1.3, 0.7], dz: -0.5 });
          this._tryBlock([[x0, y0 + 1]], { kind: 'plant', box: [0.7, 0.7], dx: -0.45 });
          this._tryBlock([[x1, y1]], { kind: 'copier', box: [1.1, 0.9], dx: 0.3, dz: 0.3 });
          this._tryBlock([[x0, y1]], { kind: 'sofa', box: [1.7, 0.9], dz: 0.35 });
          break;
        case 'lab':
          each([1, 1, 3], [1, 1, 2], (x, y) => { if (x + 1 <= x1) this._tryBlock([[x, y], [x + 1, y]], { kind: 'labBench', box: [3.3, 0.95], v: R() }) || this._tryBlock([[x, y]], { kind: 'labBench', box: [1.5, 0.95], v: R() }); });
          this._tryBlock([[x1, y1]], { kind: 'skeleton', box: [0.6, 0.6], dx: 0.4, dz: 0.4 });
          break;
        case 'art':
          each([1, 1, 2], [1, 1, 2], (x, y) => this._tryBlock([[x, y]], { kind: 'easel', box: [1.0, 0.8], v: R() }));
          this._tryBlock([[x1, y1]], { kind: 'artTable', box: [1.6, 1.1] });
          this._tryBlock([[x0, y1]], { kind: 'plant', box: [0.7, 0.7], dx: -0.45, dz: 0.4 });
          break;
      }
    });
    // A little life in the hallways: benches, bins and plants in corners
    for (let y = 0; y < this.H; y++) for (let x = 0; x < this.W; x++) {
      if (this.cell(x, y) !== '.' || this.reserved.has(this.key(x, y))) continue;
      if (this.edge(x, y, 2) === EDGE.WALL && R() < 0.1) this._tryBlock([[x, y]], { kind: 'bench', box: [1.5, 0.5], dz: 0.55 });
      else if (this.edge(x, y, 3) === EDGE.WALL && this.edge(x, y, 0) === EDGE.WALL && R() < 0.8) this._tryBlock([[x, y]], { kind: 'plant', box: [0.7, 0.7], dx: -0.45, dz: -0.4 });
      else if (this.edge(x, y, 1) === EDGE.WALL && this.edge(x, y, 2) === EDGE.WALL && R() < 0.8) this._tryBlock([[x, y]], { kind: 'bin', box: [0.6, 0.6], dx: 0.5, dz: 0.5 });
    }
  }

  _placeCoins() {
    const reach = [...this.flood(this.start)].map(k => [k % 1000, Math.floor(k / 1000)]);
    const avoid = [this.start, ...this.keys, ...this.items.map(i => i.at)];
    const free = reach.filter(t => !avoid.some(a => a[0] === t[0] && a[1] === t[1]));
    this.coins = [];
    // Farthest-point sampling keeps coins evenly spread and worth exploring for
    const picked = [this.start];
    while (this.coins.length < this.def.coins && free.length) {
      let bi = 0, bd = -1;
      free.forEach((t, i) => {
        const d = Math.min(...picked.map(p => Math.hypot(p[0] - t[0], p[1] - t[1]))) + this.rng() * 1.5;
        if (d > bd) { bd = d; bi = i; }
      });
      const t = free.splice(bi, 1)[0];
      picked.push(t);
      this.coins.push(t);
    }
  }

  // ── Collision ──
  _buildBoxes() {
    const jamb = (TILE - DOOR_GAP) / 2;
    const add = (x, z, horizontal, e) => {
      const w = TILE + WALL_T;
      if (e === EDGE.WALL) this.boxes.push(horizontal ? this._box(x, z, w, WALL_T) : this._box(x, z, WALL_T, w));
      else if (e >= EDGE.DOOR) {
        [-1, 1].forEach(s => {
          const o = s * (TILE - jamb) / 2;
          this.boxes.push(horizontal ? this._box(x + o, z, jamb, WALL_T) : this._box(x, z + o, WALL_T, jamb));
        });
        if (e === EDGE.EXIT) this.boxes.push(horizontal ? this._box(x, z, TILE, WALL_T, 'exit') : this._box(x, z, WALL_T, TILE, 'exit'));
      }
    };
    for (let y = 0; y <= this.H; y++) for (let x = 0; x < this.W; x++) if (this.h[y][x]) add((x + 0.5) * TILE, y * TILE, true, this.h[y][x]);
    for (let y = 0; y < this.H; y++) for (let x = 0; x <= this.W; x++) if (this.v[y][x]) add(x * TILE, (y + 0.5) * TILE, false, this.v[y][x]);
    this.lockerBanks.forEach(b => b.forEach(t => this.boxes.push(this._box((t.x + 0.5) * TILE, t.y * TILE + WALL_T / 2 + 0.2, TILE, 0.4))));
    this.hides.forEach(h => { if (h.room !== 'hall') this.boxes.push(this._box(h.x, h.z, 1.1, 0.6)); });
    // Bucket by tile for cheap lookups
    this.buckets = new Map();
    this.boxes.forEach(b => {
      for (let y = Math.floor((b.z0 - 0.6) / TILE); y <= Math.floor((b.z1 + 0.6) / TILE); y++)
        for (let x = Math.floor((b.x0 - 0.6) / TILE); x <= Math.floor((b.x1 + 0.6) / TILE); x++) {
          const k = this.key(x + 5, y + 5);
          if (!this.buckets.has(k)) this.buckets.set(k, []);
          this.buckets.get(k).push(b);
        }
    });
  }

  /** Push a circle out of every box it overlaps. Mutates and returns pos. */
  collide(pos, r) {
    for (let pass = 0; pass < 2; pass++) {
      const near = this.buckets.get(this.key(Math.floor(pos.x / TILE) + 5, Math.floor(pos.z / TILE) + 5));
      if (!near) return pos;
      for (const b of near) {
        if (b.tag === 'exit' && this.exitOpen) continue;
        const cx = Math.max(b.x0, Math.min(pos.x, b.x1)), cz = Math.max(b.z0, Math.min(pos.z, b.z1));
        const dx = pos.x - cx, dz = pos.z - cz, d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 > 1e-9) {
          const d = Math.sqrt(d2);
          pos.x = cx + dx / d * r; pos.z = cz + dz / d * r;
        } else {
          const l = pos.x - b.x0, rr = b.x1 - pos.x, t = pos.z - b.z0, bt = b.z1 - pos.z, m = Math.min(l, rr, t, bt);
          if (m === l) pos.x = b.x0 - r; else if (m === rr) pos.x = b.x1 + r; else if (m === t) pos.z = b.z0 - r; else pos.z = b.z1 + r;
        }
      }
    }
    return pos;
  }

  /** Can a body of radius r walk in a straight line from a to b? */
  clearWalk(ax, az, bx, bz, r = 0.34) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.3);
    for (let i = 1; i <= n; i++) {
      const p = { x: ax + (bx - ax) * i / n, z: az + (bz - az) * i / n };
      const q = this.collide({ x: p.x, z: p.z }, r);
      if (Math.abs(q.x - p.x) + Math.abs(q.z - p.z) > 1e-4) return false;
    }
    return true;
  }

  /** Distance a sight ray travels before hitting a wall or tall furniture. */
  ray(x, z, dx, dz, max) {
    let tx = Math.floor(x / TILE), ty = Math.floor(z / TILE), t = 0;
    const sx = dx > 0 ? 1 : -1, sy = dz > 0 ? 1 : -1;
    const ix = dx ? 1 / Math.abs(dx) : Infinity, iz = dz ? 1 / Math.abs(dz) : Infinity;
    let nx = dx ? ((dx > 0 ? (tx + 1) * TILE - x : x - tx * TILE) * ix) : Infinity;
    let nz = dz ? ((dz > 0 ? (ty + 1) * TILE - z : z - ty * TILE) * iz) : Infinity;
    const jamb = (TILE - DOOR_GAP) / 2;
    while (true) {
      const horizontal = nz < nx;
      t = horizontal ? nz : nx;
      if (t >= max) return max;
      const e = horizontal ? this.edge(tx, ty, sy > 0 ? 2 : 0) : this.edge(tx, ty, sx > 0 ? 1 : 3);
      if (e === EDGE.WALL || (e === EDGE.EXIT && !this.exitOpen)) return t;
      if (e >= EDGE.DOOR) {
        const f = horizontal ? x + dx * t - tx * TILE : z + dz * t - ty * TILE;
        if (f < jamb || f > TILE - jamb) return t;
      }
      if (horizontal) { ty += sy; nz += TILE * iz; } else { tx += sx; nx += TILE * ix; }
      if (!this.inside(tx, ty)) return t;
      if (this.blocked.get(this.key(tx, ty))?.tall) return Math.min(max, t + 0.45);
    }
  }
  sees(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az);
    return d < 0.01 || this.ray(ax, az, (bx - ax) / d, (bz - az) / d, d) >= d - 1e-6;
  }
}

if (typeof module !== 'undefined') module.exports = { Level, EDGE, seededRandom };
