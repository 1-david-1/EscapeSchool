'use strict';
// Run with:  node --test tests/levels.test.js
// Guards against the bugs that made levels 6–12 of the first submission unwinnable.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const JS = path.join(__dirname, '..', 'crazygames_submission_build', 'js');
const src = ['data.js', 'level.js', 'i18n.js'].map(f => fs.readFileSync(path.join(JS, f), 'utf8')).join('\n');
const ctx = vm.createContext({ console, navigator: { language: 'en' } });
vm.runInContext(src + '\nglobalThis.X = { LEVELS, WARDROBE, GUARDS, THEMES, TILE, TUNING, Level, EDGE, STRINGS };', ctx);
const { LEVELS, WARDROBE, GUARDS, Level, STRINGS, TILE, TUNING } = ctx.X;

const same = (a, b) => a[0] === b[0] && a[1] === b[1];

LEVELS.forEach((def, i) => {
  const name = `level ${i + 1}`;
  const L = new Level(def, i);
  const reach = L.flood(L.start);
  const can = t => reach.has(L.key(t[0], t[1]));

  test(`${name}: start, keys, coins, items and exit are reachable`, () => {
    assert.ok(L.walkable(...L.start), 'start is free');
    assert.ok(L.exit, 'has an exit');
    L.keys.forEach(k => assert.ok(can(k), `key ${k}`));
    L.items.forEach(k => assert.ok(can(k.at), `${k.type} ${k.at}`));
    L.coins.forEach(k => assert.ok(can(k), `coin ${k}`));
    assert.strictEqual(L.coins.length, def.coins);
    assert.ok(can(L.exit.inner), 'exit');
  });

  test(`${name}: nobody spawns inside a wall and keys are not stacked`, () => {
    [L.start, ...L.keys, ...L.items.map(x => x.at)].forEach(t => {
      const c = L.center(...t), q = L.collide({ ...c }, TUNING.playerRadius);
      assert.ok(Math.hypot(q.x - c.x, q.z - c.z) < 0.35, `tile ${t} is free to stand on`);
    });
    const all = [L.start, ...L.keys, ...L.items.map(x => x.at), ...L.coins];
    all.forEach((a, n) => all.slice(n + 1).forEach(b => assert.ok(!same(a, b), `two things on ${a}`)));
  });

  test(`${name}: hiding places are reachable and enough`, () => {
    assert.strictEqual(L.hides.length, def.hides);
    L.hides.forEach(h => {
      assert.ok(can(h.tile));
      const p = L.collide({ x: h.frontX, z: h.frontZ }, TUNING.playerRadius);
      assert.ok(Math.hypot(p.x - h.x, p.z - h.z) < TUNING.reach, `hide ${h.tile} usable`);
    });
  });

  test(`${name}: guards can walk their rounds and do not start next to the player`, () => {
    def.guards.forEach(g => {
      assert.ok(GUARDS[g.type]);
      const pts = g.path || [g.at];
      pts.forEach((p, n) => {
        assert.ok(can(p), `waypoint ${p}`);
        assert.ok(L.path(p, pts[(n + 1) % pts.length]) !== null);
      });
      const a = L.center(...pts[0]), s = L.center(...L.start);
      assert.ok(Math.hypot(a.x - s.x, a.z - s.z) > 6 || !L.sees(a.x, a.z, s.x, s.z), 'fair start');
    });
    (def.cams || []).forEach(c => assert.ok(L.inside(...c.at)));
  });

  test(`${name}: a walking body can really get from start over all keys to the exit`, () => {
    let pos = L.center(...L.start), tile = L.start;
    const go = to => {
      for (const t of L.path(tile, to)) {
        const c = L.center(...t);
        for (let n = 0; n < 400 && Math.hypot(c.x - pos.x, c.z - pos.z) > 0.45; n++) {
          const d = Math.hypot(c.x - pos.x, c.z - pos.z);
          L.collide(pos = { x: pos.x + (c.x - pos.x) / d * 0.07, z: pos.z + (c.z - pos.z) / d * 0.07 }, TUNING.playerRadius);
        }
        assert.ok(Math.hypot(c.x - pos.x, c.z - pos.z) <= 0.45, `stuck before ${t}`);
      }
      tile = to;
    };
    L.keys.forEach(go);
    go(L.exit.inner);
    // locked until the keys are in
    const out = { x: L.exit.door.x, z: L.exit.door.z };
    const q = L.collide({ ...out }, TUNING.playerRadius);
    assert.ok(Math.hypot(q.x - out.x, q.z - out.z) > 0.2, 'exit blocks while locked');
    L.exitOpen = true;
    const q2 = L.collide({ ...out }, TUNING.playerRadius);
    assert.ok(Math.hypot(q2.x - out.x, q2.z - out.z) < 1e-6, 'exit opens');
  });
});

test('translations are complete', () => {
  const en = Object.keys(STRINGS.en).sort(), de = Object.keys(STRINGS.de).sort();
  assert.deepStrictEqual([...en], [...de]);
  WARDROBE.forEach(w => assert.ok(STRINGS.en['item_' + w.id], w.id));
  LEVELS.forEach((_, i) => assert.ok(STRINGS.en['lvl_' + (i + 1)]));
});

test('no foreign brands or third-party hosts besides the SDK in the build', () => {
  const root = path.join(JS, '..');
  const files = ['index.html', 'style.css', ...fs.readdirSync(JS).filter(f => f !== 'three.min.js').map(f => 'js/' + f)];
  files.forEach(f => {
    const t = fs.readFileSync(path.join(root, f), 'utf8');
    assert.ok(!/among us/i.test(t), f);
    const hosts = [...t.matchAll(/https?:\/\/([\w.-]+)/g)].map(m => m[1]).filter(h => !['sdk.crazygames.com', 'www.w3.org'].includes(h));
    assert.deepStrictEqual(hosts, [], f);
  });
});
