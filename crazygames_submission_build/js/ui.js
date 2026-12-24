'use strict';
// ─────────────────────────────────────────────────────────────
//  Interface: menus, HUD, minimap
// ─────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id);
const icon = n => `<svg><use href="#i-${n}"/></svg>`;
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

class UI {
  constructor(game) {
    this.g = game;
    this.screen = 'loading';
    this.last = {};
    const on = (id, fn) => $(id).addEventListener('click', () => { this.g.sound.unlock(); this.g.sound.play('click'); fn(); $(id).blur(); });
    const G = game;
    on('btnPlay', () => G.start(Math.min(G.save.unlocked, LEVELS.length - 1)));
    on('btnLevels', () => this.show('levels'));
    on('btnWardrobe', () => this.show('wardrobe'));
    on('btnDaily', () => this._claimDaily());
    on('btnPause', () => G.pause());
    on('btnResume', () => G.resume());
    on('btnRestart', () => { G.start(G.levelIndex); });
    on('btnQuit', () => G.toMenu());
    on('btnRetry', () => G.start(G.levelIndex, true));
    on('btnSlipMenu', () => G.toMenu());
    on('btnNext', () => { if (G.levelIndex === LEVELS.length - 1) this._final(); else G.start(G.levelIndex + 1, true); });
    on('btnReplay', () => G.start(G.levelIndex, true));
    on('btnRepMenu', () => G.toMenu());
    on('btnDouble', () => this._double());
    on('btnFinalLevels', () => { G.toMenu(); this.show('levels'); });
    on('btnFinalMenu', () => G.toMenu());
    document.querySelectorAll('.back').forEach(b => b.addEventListener('click', () => { G.sound.play('click'); this.back(); }));
    document.querySelectorAll('.toggle').forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.toggle; G.save[k] = !G.save[k]; G.sound.sfxOn = G.save.sfx; G.sound.musicOn = G.save.music; G.sound.unlock(); G.sound.apply(); G.store(); G.sound.play('click'); this._toggles(); b.blur();
    }));
    const hold = (id, down, up) => {
      const b = $(id);
      b.addEventListener('pointerdown', e => { e.preventDefault(); b.classList.add('down'); down(); try { b.setPointerCapture(e.pointerId); } catch (x) { } });
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(n => b.addEventListener(n, () => { b.classList.remove('down'); up?.(); }));
    };
    hold('tSprint', () => { G.input.sprint = true; }, () => { G.input.sprint = false; });
    hold('tHide', () => G.act()); hold('tThrow', () => G.throwPaper());
    // Spin the character in the wardrobe
    let drag = null;
    $('wardrobe').addEventListener('pointerdown', e => { if (e.target === $('wardrobe')) drag = e.clientX; });
    window.addEventListener('pointermove', e => { if (drag !== null) { G.menuYaw = (G.menuYaw || 0) + (e.clientX - drag) * 0.012; drag = e.clientX; } });
    window.addEventListener('pointerup', () => { drag = null; });
  }

  progress(p) { $('loadBar').style.width = p * 100 + '%'; if (p >= 1) $('loading').classList.remove('on'); }
  fatal(msg) { $('loadMsg').textContent = msg; }

  show(name) {
    this.screen = name;
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('on', s.id === name || (s.id === 'hud' && name === 'pause')));
    if (name === 'menu') this._menu();
    if (name === 'levels') this._levels();
    if (name === 'wardrobe') { this.g.menuYaw = 0.35; this._wardrobe(); } else this.g.menuYaw = 0;
    if (name !== 'hud') $('flash').classList.remove('on');
    this._toggles();
  }
  back() { if (['levels', 'wardrobe'].includes(this.screen)) this.show('menu'); }
  _toggles() { document.querySelectorAll('.toggle').forEach(b => { const v = this.g.save[b.dataset.toggle]; b.classList.toggle('off', !v); b.setAttribute('aria-pressed', v); }); }

  // ── Menu ──
  _menu() {
    const s = this.g.save;
    $('btnPlay').querySelector('span').textContent = s.unlocked || s.stars[0] ? t('continue') : t('play');
    $('btnPlay').classList.toggle('long', !!(s.unlocked || s.stars[0]));
    $('menuCoins').querySelector('b').textContent = s.coins;
    const stars = this.g.totalStars, rank = RANKS.filter(r => stars >= r).length - 1;
    $('menuRank').querySelector('b').textContent = stars; $('menuRank').querySelector('span').textContent = t('rank_' + rank);
    // A daily gift is offered quietly in the menu once the game is known, never as a pop-up
    const ready = !!s.stars[0] && s.daily !== new Date().toDateString();
    $('btnDaily').hidden = !ready; $('btnDaily').querySelector('span').textContent = t('daily') + '  +25';
  }
  _claimDaily() {
    const s = this.g.save; if (s.daily === new Date().toDateString()) return;
    s.daily = new Date().toDateString(); s.coins += 25; this.g.store(); this.g.sound.play('buy'); this._menu();
    $('menuCoins').classList.remove('bump'); void $('menuCoins').offsetWidth; $('menuCoins').classList.add('bump');
  }

  _levels() {
    const s = this.g.save;
    $('levelStars').querySelector('b').textContent = `${this.g.totalStars}/${LEVELS.length * 3}`;
    $('days').replaceChildren(...[0, 1, 2].map(c => {
      const day = document.createElement('div'); day.className = 'day';
      const h = document.createElement('h3'); h.textContent = t('ch_' + (c + 1)); day.append(h);
      for (let i = c * 4; i < c * 4 + 4; i++) {
        const b = document.createElement('button'), open = i <= s.unlocked, m = s.stars[i] || 0;
        b.className = 'cell' + (i === s.unlocked && !m ? ' now' : ''); b.disabled = !open;
        b.innerHTML = `<span class="n">${i + 1}</span><span class="t"></span><span class="s">${open ? [1, 2, 4].map(k => `<svg class="${m & k ? 'got' : ''}"><use href="#i-star"/></svg>`).join('') : icon('lock')}</span>`;
        b.querySelector('.t').textContent = open ? t('lvl_' + (i + 1)) : t('locked');
        b.addEventListener('click', () => { this.g.sound.unlock(); this.g.sound.play('click'); this.g.start(i); });
        day.append(b);
      }
      return day;
    }));
  }

  // ── Wardrobe ──
  _thumbs() {
    if (this.thumbs) return;
    this.thumbs = {};
    const G = this.g, r = G.renderer, scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1.5, 0.1, 20);
    scene.background = lin(0xdfeaf0);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xc9bfa8, 0.7)); const d = new THREE.DirectionalLight(0xffffff, 0.8); d.position.set(2, 4, 5); scene.add(d);
    r.setPixelRatio(1); r.setSize(270, 180, false);
    WARDROBE.forEach(w => {
      const a = new Student({ shirt: 'shirt_red', bag: null, hat: null, face: null, [w.slot]: w.id });
      if (w.slot === 'shirt') { a.group.rotation.y = 0.3; cam.position.set(0, 1, 4.1); cam.lookAt(0, 0.76, 0); }
      else if (w.slot === 'bag') { a.group.rotation.y = 2.6; cam.position.set(0, 0.9, 2.8); cam.lookAt(0, 0.62, 0); }
      else { a.group.rotation.y = 0.35; cam.position.set(0, 1.55, 2.9); cam.lookAt(0, 1.25, 0); }
      scene.add(a.group); r.render(scene, cam);
      this.thumbs[w.id] = r.domElement.toDataURL('image/png');
      scene.remove(a.group); a.clear();
    });
    G._resize();
  }
  _wardrobe() {
    this._thumbs();
    const G = this.g, s = G.save, top = $('shelf').scrollTop;
    $('shopCoins').querySelector('b').textContent = s.coins;
    const out = [];
    ['shirt', 'hat', 'bag', 'face'].forEach(slot => {
      const h = document.createElement('h3'); h.textContent = t('slot_' + slot);
      const rack = document.createElement('div'); rack.className = 'rack';
      WARDROBE.filter(w => w.slot === slot).forEach(w => {
        const own = s.owned.includes(w.id), worn = s.worn[slot] === w.id, b = document.createElement('button');
        b.className = 'item' + (worn ? ' worn' : '') + (!own && s.coins < w.price ? ' poor' : '');
        b.innerHTML = `<img alt="" src="${this.thumbs[w.id]}"><span class="name"></span><span class="price">${own ? '' : icon('coin')}<span></span></span>`;
        b.querySelector('.name').textContent = t('item_' + w.id);
        b.querySelector('.price span').textContent = worn ? t('worn') : own ? t('wear') : w.price;
        b.addEventListener('click', () => this._pick(w, b));
        rack.append(b);
      });
      out.push(h, rack);
    });
    $('shelf').replaceChildren(...out); $('shelf').scrollTop = top;
  }
  _pick(w, el) {
    const G = this.g, s = G.save; G.sound.unlock();
    if (!s.owned.includes(w.id)) {
      if (s.coins < w.price) { G.sound.play('deny'); el.querySelector('.name').textContent = t('short', { n: w.price - s.coins }); return; }
      s.coins -= w.price; s.owned.push(w.id); s.worn[w.slot] = w.id; G.sound.play('buy');
    } else { s.worn[w.slot] = s.worn[w.slot] === w.id && w.slot !== 'shirt' ? null : w.id; G.sound.play('click'); }
    G.store(); G.player.actor.dress(s.worn); G.menuYaw = w.slot === 'bag' && s.worn.bag ? 2.5 : 0.35; this._wardrobe();
  }

  // ── End of level ──
  slip(G) {
    this.show('slip'); setTimeout(() => G.sound.play('stamp'), 420);
    $('slipLevel').textContent = `${G.levelIndex + 1}. ${t('lvl_' + (G.levelIndex + 1))}`;
    $('slipBy').textContent = t('by_' + G.run.by); $('slipReason').textContent = t(G.run.reason); $('slipTime').textContent = clock(G.run.time);
  }
  report(G) {
    const r = G.result, i = G.levelIndex, n = (r.mask & 1) + (r.mask >> 1 & 1) + (r.mask >> 2 & 1);
    this.show('report');
    $('repLevel').textContent = `${i + 1}. ${t('lvl_' + (i + 1))}`; $('repGrade').textContent = ['', 'C', 'B', 'A+'][n];
    $('repStars').innerHTML = [['star_escape', 1], ['star_coins', 2], ['star_ghost', 4]].map(([k, m], j) => `<li class="${r.mask & m ? 'got' : ''}" style="--i:${j}">${icon('star')}<span>${t(k)}</span></li>`).join('');
    [1, 2, 4].forEach((m, j) => { if (r.mask & m) setTimeout(() => { if (this.screen === 'report') G.sound.play('star', j); }, 300 + j * 300); });
    setTimeout(() => { if (this.screen === 'report') G.sound.play('stamp'); }, 1320);
    $('repTime').textContent = clock(G.run.time); $('repBest').style.display = r.best ? '' : 'none'; $('repCoins').textContent = '+' + r.earned;
    $('btnNext').querySelector('span').textContent = i === LEVELS.length - 1 ? t('continue') : t('next');
    $('btnDouble').hidden = !(REWARDED_ADS && Portal.ready);
    if ((r.fresh && r.mask === 7) || i === LEVELS.length - 1) Portal.happytime();
  }
  async _double() {
    const G = this.g; $('btnDouble').disabled = true;
    const ok = await G._ad('rewarded'); $('btnDouble').disabled = false;
    if (ok) { G.save.coins += G.result.earned; G.store(); $('repCoins').textContent = '+' + G.result.earned * 2; G.sound.play('buy'); $('btnDouble').hidden = true; }
    else $('btnDouble').querySelector('span').textContent = t('ad_none');
  }
  _final() {
    const n = this.g.totalStars; this.show('final');
    $('finalText').textContent = n >= 36 ? t('final_all') : t('final_text', { n }); $('finalStars').textContent = `${n}/36`; this.g.sound.play('win');
  }

  // ── HUD ──
  level(G) {
    document.body.classList.toggle('night', !!G.theme.night);
    $('hudLevel').textContent = t('level', { n: G.levelIndex + 1 });
    $('hudKeys').innerHTML = G.level.keys.map(() => icon('key')).join(''); $('hudKeys').className = 'chip keys';
    this.last = {}; this.hint(null); $('toast').className = ''; $('flash').classList.remove('on');
    $('markers').replaceChildren(); this.marks = []; this._mapRect = null;
    this._mapBase(G);
  }
  _set(k, v, fn) { if (this.last[k] !== v) { this.last[k] = v; fn(v); } }
  bump(k) { const e = $(k === 'coins' ? 'hudCoins' : 'hudKeys'); e.classList.remove('bump'); void e.offsetWidth; e.classList.add('bump'); }
  toast(msg, kind = '') { const e = $('toast'); e.textContent = msg; e.className = 'on ' + kind; clearTimeout(this.toastT); this.toastT = setTimeout(() => e.classList.remove('on'), 1900); }
  hint(msg) { const e = $('hint'); if (msg) e.textContent = msg; e.classList.toggle('on', !!msg); }
  banner(a, b) { const e = $('banner'); e.children[0].textContent = a; e.children[1].textContent = b; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); }
  flash() { $('flash').classList.add('on'); }
  stick(x, y, dx, dy) { const e = $('stick'); if (x === undefined) { e.className = ''; return; } e.className = 'on'; e.style.left = x + 'px'; e.style.top = y + 'px'; e.firstElementChild.style.transform = `translate(${dx}px,${dy}px)`; }

  frame(G) {
    const p = G.player, r = G.run;
    this._set('coins', r.coins, v => { $('hudCoins').querySelector('b').textContent = `${v}/${G.level.coins.length}`; });
    this._set('keys', r.keys, v => { [...$('hudKeys').children].forEach((c, i) => c.classList.toggle('got', i < v)); if (v === G.level.keys.length) { $('hudKeys').classList.add('done'); $('hudKeys').innerHTML = icon('bus') + `<b></b>`; $('hudKeys').lastChild.textContent = t('hud_exit'); } });
    this._set('paper', p.paper, v => { $('hudPaper').classList.toggle('on', v > 0); $('hudPaper').querySelector('b').textContent = v; $('tThrow').classList.toggle('on', v > 0); $('tThrow').querySelector('b').textContent = v; });
    this._set('pass', p.pass, v => { $('hudPass').classList.toggle('on', v > 0); $('hudPass').querySelector('b').textContent = v; });
    const st = $('stamina'); this._set('st', Math.round(p.stamina * 100), v => { st.firstElementChild.style.transform = `scaleX(${v / 100})`; });
    this._set('stc', (p.stamina < 0.99 || p.boost > 0 ? 'on ' : '') + (p.boost > 0 ? 'boost' : p.winded ? 'low' : ''), v => { st.className = v; });
    this._set('danger', !!G.danger, v => $('flash').classList.toggle('on', v));
    // Prompt above lockers
    const near = G.state !== 'play' ? null : p.hidden !== null ? p.hidden : G.nearHide(), pr = $('prompt');
    this._set('near', near === null ? '' : (p.hidden !== null ? 'act_leave' : 'act_hide'), v => { pr.classList.toggle('on', !!v); if (v) pr.lastElementChild.textContent = t(v); $('tHide').classList.toggle('on', !!v); });
    if (near !== null) { const h = G.level.hides[near], q = this._project(G, h.x, 2.6, h.z); pr.style.transform = `translate(${q.x}px,${q.y}px) translate(-50%,-50%)`; }
    this._markers(G); this._map(G);
  }
  _project(G, x, y, z) { const v = (this._pv || (this._pv = new THREE.Vector3())).set(x, y, z).project(G.camera); return { x: (v.x / 2 + 0.5) * G.vw, y: (0.5 - v.y / 2) * G.vh, behind: v.z > 1 }; }
  /** Edge-of-screen pointers to the nearest key, or to the exit once it is open. */
  _markers(G) {
    let list = [];
    if (G.state === 'play') {
      if (G.level.exitOpen) list = [{ x: G.level.exit.x, z: G.level.exit.z, exit: true }];
      else list = G.pickups.filter(k => k.type === 'key').sort((a, b) => Math.hypot(a.x - G.player.x, a.z - G.player.z) - Math.hypot(b.x - G.player.x, b.z - G.player.z)).slice(0, 1);
    }
    if (!this.mark) { this.mark = document.createElement('div'); }
    const m = this.mark, k = list[0], pad = 2.6 * parseFloat(getComputedStyle(document.documentElement).fontSize);
    if (!m.isConnected) $('markers').append(m);
    if (!k) { m.style.display = 'none'; return; }
    const q = this._project(G, k.x, 0.8, k.z), w = G.vw, h = G.vh;
    if (q.x > 10 && q.x < w - 10 && q.y > 10 && q.y < h - 10) { m.style.display = 'none'; return; }
    const cx = w / 2, cy = h / 2, dx = q.x - cx, dy = q.y - cy, s = Math.min((cx - pad) / Math.abs(dx || 1), (cy - pad) / Math.abs(dy || 1));
    this._set('mk', !!k.exit, v => { m.className = 'marker' + (v ? ' exit' : ''); m.innerHTML = icon(v ? 'bus' : 'key'); });
    m.style.display = ''; m.style.setProperty('--a', Math.atan2(dy, dx) + 'rad');
    let X = cx + dx * s; const Y = cy + dy * s, r = this._mapRect?.width ? this._mapRect : (this._mapRect = $('map').getBoundingClientRect()), o = pad * 0.65;
    if (X < r.right + o && Y > r.top - o && Y < r.bottom + o) X = r.right + o; // never cover the minimap
    m.style.transform = `translate(${X}px,${Y}px)`;
  }

  // ── Minimap ──
  _mapBase(G) {
    const L = G.level, c = $('map'), pad = 8, S = Math.min((300 - pad * 2) / L.W, (260 - pad * 2) / L.H);
    c.width = L.W * S + pad * 2; c.height = L.H * S + pad * 2;
    const b = this.mapBase = document.createElement('canvas'); b.width = c.width; b.height = c.height;
    const x = b.getContext('2d'); this.mapS = S / TILE; this.mapP = pad;
    x.fillStyle = 'rgba(29,43,79,.88)'; x.fillRect(0, 0, b.width, b.height);
    const col = { hall: '#f3e6c8', class: '#f0c36a', library: '#a98463', gym: '#e79a5e', lab: '#8cc6d0', art: '#eba0b0', cafe: '#a9cf88', office: '#a487a8' };
    for (let j = 0; j < L.H; j++) for (let i = 0; i < L.W; i++) if (L.inside(i, j)) { x.fillStyle = col[L.roomType(L.cell(i, j))]; x.fillRect(pad + i * S, pad + j * S, S + 0.6, S + 0.6); }
    x.strokeStyle = '#1d2b4f'; x.lineWidth = 2.4; x.lineCap = 'square'; x.beginPath();
    for (let j = 0; j <= L.H; j++) for (let i = 0; i <= L.W; i++) {
      if (L.h[j]?.[i] === EDGE.WALL) { x.moveTo(pad + i * S, pad + j * S); x.lineTo(pad + (i + 1) * S, pad + j * S); }
      if (L.v[j]?.[i] === EDGE.WALL) { x.moveTo(pad + i * S, pad + j * S); x.lineTo(pad + i * S, pad + (j + 1) * S); }
    }
    x.stroke();
    x.fillStyle = '#ffc21a'; L.hides.forEach(h => x.fillRect(pad + h.x * this.mapS - 4, pad + h.z * this.mapS - 2, 8, 5));
  }
  _map(G) {
    const c = $('map'), x = c.getContext('2d'), P = v => this.mapP + v * this.mapS;
    x.clearRect(0, 0, c.width, c.height); x.drawImage(this.mapBase, 0, 0);
    const dot = (wx, wz, r, f, s) => { x.beginPath(); x.arc(P(wx), P(wz), r, 0, 7); x.fillStyle = f; x.fill(); if (s) { x.strokeStyle = s; x.lineWidth = 2; x.stroke(); } };
    const e = G.level.exit; x.fillStyle = G.level.exitOpen ? '#35d07a' : '#d9483b'; x.fillRect(P(e.door.x) - 6, P(e.door.z) - 6, 12, 12);
    G.pickups.forEach(k => { if (k.type === 'key') dot(k.x, k.z, 5 + Math.sin(G.time * 4), '#ffc21a', '#1d2b4f'); });
    G.guards.forEach(g => dot(g.x, g.z, 5, g.state === 'chase' ? '#ff2d1a' : '#d9483b', '#fff'));
    const p = G.player; x.save(); x.translate(P(p.x), P(p.z)); x.rotate(-p.yaw); x.beginPath(); x.moveTo(0, 9); x.lineTo(6.500, -6); x.lineTo(0, -3); x.lineTo(-6.500, -6); x.closePath(); x.fillStyle = '#fff'; x.strokeStyle = '#1d2b4f'; x.lineWidth = 2.5; x.stroke(); x.fill(); x.restore();
  }
}
