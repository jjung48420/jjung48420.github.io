(() => {
'use strict';
const THREE = window.THREE;
if (!THREE) { document.getElementById('loadError').hidden = false; return; }

// ============================================================
//  Config
// ============================================================
const CELL = 2;          // world units per map cell
const WALL_H = 3.2;
const SILL = 0.9;        // window opening goes from SILL to LINTEL
const LINTEL = 2.4;
const EYE = 1.6;
const PLAYER_R = 0.35;
const ZOMBIE_R = 0.3;
const ZOMBIE_HP = 100;   // never changes: difficulty is about numbers, not health
const HEADSHOT_MULT = 2.5; // bullets to the head do this much more damage
const HEADSHOT_BONUS = 10; // extra in-match money for a headshot kill
const MAX_BOARDS = 5;
const BOARD_TIME = 3.5;   // seconds to rip off one board, no matter how many zombies are pulling at the window
const REPAIR_TIME = 0.3;  // seconds to nail one board back on

const COST = { board: 10, ammo: 100, heal: 150 };
const DROP = { moneyChance: 0.40, moneyMin: 20, moneyMax: 50, ammoChance: 0.15, life: 25 };

// # wall   W window (barrier)   C crates   A ammo crate   H health station   P player start
const MAP = [
  '#####W#####W####W####',
  '#.........#.........#',
  '#.........#.........#',
  'W.........#....C....W',
  '#...C...............#',
  '#.........#.........#',
  '###..######..########',
  '#...................#',
  '#..A.....P.......H..#',
  'W.........#.........W',
  '#.........#....C....#',
  '#....C....#.........#',
  '#.........#.........#',
  '####W#########W######',
];
const ROWS = MAP.length, COLS = MAP[0].length;
MAP.forEach((r, i) => { if (r.length !== COLS) throw new Error('Bad map row ' + i); });

const WEAPONS = {
  // ---- primary ----
  smg:      { slot: 'primary', name: 'Rattler SMG', price: 0, desc: 'Fast and forgiving. Your starter gun.',
              dmg: 26, rpm: 640, mag: 30, reserve: 150, reload: 1.9, auto: true, spread: 0.028, pellets: 1, pierce: 1, kick: 0.012,
              vm: { len: 0.42, color: 0x3b3f46, stock: true } },
  shotgun:  { slot: 'primary', name: 'Breacher Shotgun', price: 250, desc: 'Eight pellets. Deletes anything in a doorway.',
              dmg: 20, rpm: 75, mag: 6, reserve: 42, reload: 2.6, auto: false, spread: 0.075, pellets: 8, pierce: 1, kick: 0.06,
              vm: { len: 0.6, color: 0x5a3d26, stock: true, noMag: true } },
  rifle:    { slot: 'primary', name: 'Warden Rifle', price: 600, desc: 'Accurate automatic rifle with solid damage.',
              dmg: 36, rpm: 540, mag: 30, reserve: 180, reload: 2.2, auto: true, spread: 0.013, pellets: 1, pierce: 1, kick: 0.015,
              vm: { len: 0.62, color: 0x2c3a2c, stock: true } },
  marksman: { slot: 'primary', name: 'Longshot', price: 800, desc: 'One shot, one kill. Goes through 3 zombies.',
              dmg: 120, rpm: 150, mag: 10, reserve: 60, reload: 2.4, auto: false, spread: 0.003, pellets: 1, pierce: 3, kick: 0.045,
              vm: { len: 0.78, color: 0x4a4335, stock: true } },
  lmg:      { slot: 'primary', name: 'Hailstorm LMG', price: 1200, desc: '100-round belt. Slow to reload.',
              dmg: 30, rpm: 720, mag: 100, reserve: 200, reload: 4.2, auto: true, spread: 0.03, pellets: 1, pierce: 2, kick: 0.012,
              vm: { len: 0.72, color: 0x30343a, stock: true, bigMag: true } },
  // ---- secondary ----
  pistol:   { slot: 'secondary', name: 'Service Pistol', price: 0, desc: 'Reliable sidearm.',
              dmg: 34, rpm: 400, mag: 9, reserve: 72, reload: 1.3, auto: false, spread: 0.012, pellets: 1, pierce: 1, kick: 0.025,
              vm: { len: 0.2, color: 0x44474d } },
  revolver: { slot: 'secondary', name: 'Judge Revolver', price: 200, desc: 'Six heavy rounds. Kills in one hit.',
              dmg: 100, rpm: 160, mag: 6, reserve: 48, reload: 2.2, auto: false, spread: 0.006, pellets: 1, pierce: 2, kick: 0.07,
              vm: { len: 0.26, color: 0x8a8d93, noMag: true } },
  mpistol:  { slot: 'secondary', name: 'Stinger', price: 350, desc: 'Fully automatic machine pistol.',
              dmg: 19, rpm: 900, mag: 20, reserve: 140, reload: 1.5, auto: true, spread: 0.035, pellets: 1, pierce: 1, kick: 0.012,
              vm: { len: 0.22, color: 0x2b2d31, bigMag: true } },
  // ---- melee ----
  knife:    { slot: 'melee', name: 'Combat Knife', price: 0, desc: 'Quick stab. Two hits to kill.',
              dmg: 60, range: 2.2, cooldown: 0.45, cleave: 1, anim: 'stab', swing: 0.32, vm: { len: 0.2, color: 0xc9ced6 } },
  machete:  { slot: 'melee', name: 'Machete', price: 150, desc: 'Longer reach, kills in one swing.',
              dmg: 100, range: 2.5, cooldown: 0.55, cleave: 1, anim: 'slash', swing: 0.38, vm: { len: 0.42, color: 0xaab0b8 } },
  axe:      { slot: 'melee', name: 'Fire Axe', price: 400, desc: 'Slow, but hits up to 3 zombies at once.',
              dmg: 150, range: 2.7, cooldown: 0.8, cleave: 3, anim: 'chop', swing: 0.5, vm: { len: 0.5, color: 0xb22a22, axe: true } },
};
const SLOTS = ['primary', 'secondary', 'melee'];

// Each owned weapon can be upgraded with gold, up to MAX_UPGRADE levels.
const MAX_UPGRADE = 5;
const UPGRADE = { dmg: 0.15, ammo: 0.10, reload: 0.06, range: 0.04, cooldown: 0.05 }; // gain per level
const upgradeCost = (id, level) => Math.round((60 + WEAPONS[id].price * 0.15) * (level + 1));
const upgradeLevel = id => clamp((save.upgrades && save.upgrades[id]) | 0, 0, MAX_UPGRADE);
// the weapon's real numbers after upgrades
function weaponStats(id) {
  const d = { ...WEAPONS[id] }, lv = upgradeLevel(id);
  d.level = lv;
  d.dmg = Math.round(d.dmg * (1 + UPGRADE.dmg * lv));
  if (d.slot === 'melee') {
    d.range = +(d.range * (1 + UPGRADE.range * lv)).toFixed(2);
    d.cooldown = d.cooldown * (1 - UPGRADE.cooldown * lv);
  } else {
    d.mag = Math.round(d.mag * (1 + UPGRADE.ammo * lv));
    d.reserve = Math.round(d.reserve * (1 + UPGRADE.ammo * lv));
    d.reload = d.reload * (1 - UPGRADE.reload * lv);
  }
  return d;
}
const SLOT_LABEL = { primary: 'Primary', secondary: 'Secondary', melee: 'Melee' };

const zombiesForRound = r => Math.round(6 + 3 * r + 0.4 * r * r);
const maxAliveForRound = r => Math.min(6 + 2 * r, 28);
const spawnDelayForRound = r => Math.max(0.35, 2.0 - r * 0.13);
const runnerShareForRound = r => Math.min(0.6, Math.max(0, (r - 2) * 0.07));
const goldForRun = kills => kills; // one gold per zombie killed
const CHECKPOINT_EVERY = 5;        // reaching round 5, 10, 15... lets you start later runs from there
const CHECKPOINT_MONEY = 40;       // starting cash per skipped round
// rounds you may start from, given the highest round ever reached
function startOptions(reached) {
  const list = [1];
  for (let r = CHECKPOINT_EVERY; r <= reached; r += CHECKPOINT_EVERY) list.push(r);
  return list;
}

// ============================================================
//  Save data
// ============================================================
const SAVE_KEY = 'zombiesurvivor_save_v1', OLD_SAVE_KEY = 'boardedup_save_v1';
function loadSave() {
  const base = { gold: 0, best: 0, owned: ['smg', 'pistol', 'knife'], loadout: { primary: 'smg', secondary: 'pistol', melee: 'knife' }, sens: 1, vol: 0.6, fov: 75, invertY: false, reached: 0, startRound: 1, upgrades: {}, zoomSens: 0.6, zoomToggle: false };
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || localStorage.getItem(OLD_SAVE_KEY));
    if (s && typeof s === 'object') {
      Object.assign(base, s);
      if (!base.upgrades || typeof base.upgrades !== 'object') base.upgrades = {};
      base.owned = base.owned.filter(id => WEAPONS[id]);
      if (!base.reached && base.best) base.reached = base.best + 1; // saves from before checkpoints existed
      for (const sl of SLOTS) if (!WEAPONS[base.loadout[sl]] || !base.owned.includes(base.loadout[sl])) base.loadout[sl] = { primary: 'smg', secondary: 'pistol', melee: 'knife' }[sl];
    }
  } catch (e) { /* fresh save */ }
  return base;
}
function storeSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ } }
const save = loadSave();
// Testing aid: open the page with ?gold=10000 at the end of the address to set your gold.
{
  const g = new URLSearchParams(location.search).get('gold');
  if (g !== null && g !== '' && isFinite(+g)) {
    save.gold = Math.max(0, Math.floor(+g)); storeSave();
    try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ }
  }
}

// ============================================================
//  Helpers
// ============================================================
const $ = id => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const cellAt = (c, r) => (r < 0 || r >= ROWS || c < 0 || c >= COLS) ? ' ' : MAP[r][c];
const isSolid = (c, r) => '#WCAH'.includes(cellAt(c, r));
const cellOf = v => Math.floor(v / CELL);
const cellCenter = i => (i + 0.5) * CELL;

// Pushes a circle out of solid map cells.
function collideCircle(p, rad) {
  for (let pass = 0; pass < 2; pass++) {
    const c0 = cellOf(p.x - rad), c1 = cellOf(p.x + rad), r0 = cellOf(p.z - rad), r1 = cellOf(p.z + rad);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      if (!isSolid(c, r)) continue;
      const nx = clamp(p.x, c * CELL, (c + 1) * CELL), nz = clamp(p.z, r * CELL, (r + 1) * CELL);
      const dx = p.x - nx, dz = p.z - nz, d2 = dx * dx + dz * dz;
      if (d2 >= rad * rad) continue;
      if (d2 > 1e-9) { const d = Math.sqrt(d2), push = (rad - d) / d; p.x += dx * push; p.z += dz * push; }
      else { // centre is inside the cell: leave through the nearest side
        const l = p.x - c * CELL, rr = (c + 1) * CELL - p.x, t = p.z - r * CELL, b = (r + 1) * CELL - p.z, m = Math.min(l, rr, t, b);
        if (m === l) p.x = c * CELL - rad; else if (m === rr) p.x = (c + 1) * CELL + rad;
        else if (m === t) p.z = r * CELL - rad; else p.z = (r + 1) * CELL + rad;
      }
    }
  }
}

// Distance a ray travels before hitting the building (or the floor). Windows are see-through between SILL and LINTEL.
function rayWall(ox, oy, oz, dx, dy, dz, maxT) {
  let limit = maxT;
  if (dy < -1e-6) limit = Math.min(limit, -oy / dy);
  let cx = cellOf(ox), cz = cellOf(oz);
  const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
  const tdx = dx !== 0 ? Math.abs(CELL / dx) : Infinity, tdz = dz !== 0 ? Math.abs(CELL / dz) : Infinity;
  let tmx = dx !== 0 ? (dx > 0 ? (cx + 1) * CELL - ox : ox - cx * CELL) / Math.abs(dx) : Infinity;
  let tmz = dz !== 0 ? (dz > 0 ? (cz + 1) * CELL - oz : oz - cz * CELL) / Math.abs(dz) : Infinity;
  for (let i = 0; i < 120; i++) {
    let tIn;
    if (tmx < tmz) { tIn = tmx; tmx += tdx; cx += sx; } else { tIn = tmz; tmz += tdz; cz += sz; }
    if (tIn >= limit) return limit;
    const ch = cellAt(cx, cz);
    if (ch === '.' || ch === 'P' || ch === ' ') continue;
    const yIn = oy + dy * tIn, yOut = oy + dy * Math.min(tmx, tmz, limit);
    if (ch === '#') { if (yIn < WALL_H || yOut < WALL_H) return tIn; }
    else if (ch === 'W') { if (!(yIn > SILL && yIn < LINTEL && yOut > SILL && yOut < LINTEL)) return tIn; }
    else if (yIn < 1.3 || yOut < 1.3) return tIn; // crates and stations
  }
  return limit;
}

// ============================================================
//  Audio (all synthesized)
// ============================================================
let actx = null, master = null, noiseBuf = null;
function initAudio() {
  if (actx) { if (actx.state === 'suspended') actx.resume(); return; }
  try {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    master = actx.createGain(); master.gain.value = save.vol * 0.75; master.connect(actx.destination);
    noiseBuf = actx.createBuffer(1, actx.sampleRate, actx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) { actx = null; }
}
function noise(dur, freq, gain, type = 'lowpass', delay = 0) {
  if (!actx) return;
  const t = actx.currentTime + delay, s = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
  s.buffer = noiseBuf; f.type = type; f.frequency.value = freq;
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 0.5, dur + 0.02);
}
function tone(f0, f1, dur, gain, type = 'sine', delay = 0) {
  if (!actx) return;
  const t = actx.currentTime + delay, o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
const sfx = {
  shot(def) {
    const big = def.dmg * def.pellets;
    noise(0.12 + big / 900, 1400 + 60000 / (big + 40), 0.45 + Math.min(0.4, big / 400));
    tone(170, 45, 0.1 + big / 1200, 0.5);
  },
  empty() { tone(900, 600, 0.03, 0.12, 'square'); },
  reload(def) { tone(500, 300, 0.04, 0.12, 'square'); noise(0.05, 2500, 0.15, 'highpass'); tone(700, 500, 0.04, 0.14, 'square', def.reload * 0.8); noise(0.06, 3000, 0.18, 'highpass', def.reload * 0.8); },
  swing() { noise(0.14, 2400, 0.16, 'bandpass'); },
  stab() { noise(0.09, 600, 0.4); tone(140, 60, 0.1, 0.3); },
  hit() { noise(0.05, 800, 0.16); },
  headshot() { noise(0.09, 1800, 0.35, 'highpass'); tone(1500, 700, 0.12, 0.22, 'triangle'); tone(180, 60, 0.12, 0.3); },
  pickup() { tone(660, 990, 0.09, 0.18, 'triangle'); tone(990, 1320, 0.09, 0.14, 'triangle', 0.07); },
  buy() { tone(440, 880, 0.14, 0.2, 'triangle'); },
  deny() { tone(190, 140, 0.16, 0.18, 'square'); },
  hurt() { tone(130, 55, 0.25, 0.4, 'sawtooth'); noise(0.15, 500, 0.4); },
  boardBreak() { noise(0.14, 450, 0.4); tone(220, 90, 0.08, 0.2, 'square'); },
  boardFix() { noise(0.05, 1200, 0.3); tone(260, 180, 0.05, 0.2, 'square'); },
  groan(vol) { const f = rand(75, 120); tone(f, f * 0.65, rand(0.5, 0.9), 0.07 * vol, 'sawtooth'); },
  round() { tone(196, 98, 1.3, 0.22, 'sawtooth'); tone(147, 73, 1.5, 0.2, 'sawtooth', 0.15); },
  cleared() { tone(392, 392, 0.2, 0.15, 'triangle'); tone(523, 523, 0.35, 0.15, 'triangle', 0.18); },
};

// ============================================================
//  Renderer / scene
// ============================================================
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.autoClear = false;

const SKY = 0x0b0f17;
const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 10, 44);
const camera = new THREE.PerspectiveCamera(save.fov, 1, 0.05, 150);
camera.rotation.order = 'YXZ';

// separate scene for the gun so it never clips into walls
const vmScene = new THREE.Scene();
const vmCamera = new THREE.PerspectiveCamera(58, 1, 0.01, 10);
vmScene.add(new THREE.AmbientLight(0xffffff, 1.6));
const vmSun = new THREE.DirectionalLight(0xfff0d8, 2.2); vmSun.position.set(-1, 2, 1.5); vmScene.add(vmSun);
const vmFlashLight = new THREE.PointLight(0xffc266, 0, 3); vmFlashLight.position.set(0.2, -0.1, -1); vmScene.add(vmFlashLight);

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = vmCamera.aspect = w / h;
  camera.updateProjectionMatrix(); vmCamera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();

function makeTex(size, draw, rx = 1, ry = 1) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
  t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function speckle(g, s, n, colors, max = 3) {
  for (let i = 0; i < n; i++) { g.fillStyle = colors[(Math.random() * colors.length) | 0]; const w = 1 + Math.random() * max; g.fillRect(Math.random() * s, Math.random() * s, w, w); }
}
const texBrick = makeTex(64, (g, s) => {
  g.fillStyle = '#4b4640'; g.fillRect(0, 0, s, s);
  for (let y = 0; y < 8; y++) for (let x = -1; x < 4; x++) {
    const v = 70 + Math.random() * 30;
    g.fillStyle = `rgb(${v + 28},${v + 4},${v - 8})`;
    g.fillRect(x * 16 + (y % 2 ? 8 : 0) + 1, y * 8 + 1, 14, 6);
  }
  speckle(g, s, 90, ['rgba(0,0,0,.25)', 'rgba(255,255,255,.07)']);
});
const texFloor = makeTex(64, (g, s) => {
  g.fillStyle = '#4a3a2a'; g.fillRect(0, 0, s, s);
  for (let x = 0; x < 4; x++) { const v = Math.random() * 16; g.fillStyle = `rgb(${82 + v},${62 + v},${44 + v})`; g.fillRect(x * 16 + 1, 0, 15, s); }
  speckle(g, s, 120, ['rgba(0,0,0,.2)', 'rgba(255,220,170,.06)'], 5);
}, COLS, ROWS);
const texGround = makeTex(64, (g, s) => {
  g.fillStyle = '#1b2418'; g.fillRect(0, 0, s, s);
  speckle(g, s, 500, ['#222e1d', '#161d14', '#2a3524', '#1d1b14'], 4);
}, 60, 60);
const texWood = makeTex(32, (g, s) => {
  g.fillStyle = '#7a5a36'; g.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y += 4) { g.fillStyle = `rgba(0,0,0,${0.08 + Math.random() * 0.15})`; g.fillRect(0, y, s, 1); }
  speckle(g, s, 30, ['rgba(0,0,0,.25)', 'rgba(255,230,180,.1)']);
});
const texCrate = makeTex(32, (g, s) => {
  g.fillStyle = '#6b5233'; g.fillRect(0, 0, s, s);
  g.strokeStyle = '#3d2d1a'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, s - 3, s - 3);
  g.beginPath(); g.moveTo(2, 2); g.lineTo(s - 2, s - 2); g.moveTo(s - 2, 2); g.lineTo(2, s - 2); g.stroke();
});
const texAmmo = makeTex(32, (g, s) => {
  g.fillStyle = '#44542a'; g.fillRect(0, 0, s, s);
  g.strokeStyle = '#27311a'; g.lineWidth = 2; g.strokeRect(1, 1, s - 2, s - 2);
  g.fillStyle = '#e8c33c'; g.fillRect(4, 12, s - 8, 8);
  g.fillStyle = '#27311a'; g.font = 'bold 8px sans-serif'; g.textAlign = 'center'; g.fillText('AMMO', s / 2, 19);
});
const texHeal = makeTex(32, (g, s) => {
  g.fillStyle = '#e6e6e0'; g.fillRect(0, 0, s, s);
  g.strokeStyle = '#9a9a94'; g.lineWidth = 2; g.strokeRect(1, 1, s - 2, s - 2);
  g.fillStyle = '#c8281e'; g.fillRect(13, 6, 6, 20); g.fillRect(6, 13, 20, 6);
});

const M = c => new THREE.MeshLambertMaterial({ color: c });
const MT = t => new THREE.MeshLambertMaterial({ map: t });
const matWall = MT(texBrick), matWood = MT(texWood);

const windows = [];  // { c, r, x, z, ix, iz (inward dir), inner:{x,z}, outer:{x,z}, boards, meshes[], climber, repairT }
const stations = []; // { kind, x, z }
let spawnPoint = { x: 0, z: 0 };

(function buildWorld() {
  const W = COLS * CELL, D = ROWS * CELL;

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), MT(texGround));
  ground.rotation.x = -Math.PI / 2; ground.position.set(W / 2, -0.02, D / 2); scene.add(ground);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), MT(texFloor));
  floor.rotation.x = -Math.PI / 2; floor.position.set(W / 2, 0, D / 2); scene.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshBasicMaterial({ color: 0x1e1b18 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(W / 2, WALL_H, D / 2); scene.add(ceil);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(W + 0.6, 0.3, D + 0.6), M(0x1c1a18));
  roof.position.set(W / 2, WALL_H + 0.16, D / 2); scene.add(roof);

  let nWalls = 0;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (MAP[r][c] === '#') nWalls++;
  const walls = new THREE.InstancedMesh(new THREE.BoxGeometry(CELL, WALL_H, CELL), matWall, nWalls);
  const m4 = new THREE.Matrix4(); let wi = 0;
  const crateGeo = new THREE.BoxGeometry(1.7, 1.3, 1.7);

  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const ch = MAP[r][c], x = cellCenter(c), z = cellCenter(r);
    if (ch === '#') { m4.makeTranslation(x, WALL_H / 2, z); walls.setMatrixAt(wi++, m4); }
    else if (ch === 'P') spawnPoint = { x, z };
    else if (ch === 'C' || ch === 'A' || ch === 'H') {
      const mesh = new THREE.Mesh(crateGeo, MT(ch === 'C' ? texCrate : ch === 'A' ? texAmmo : texHeal));
      mesh.position.set(x, 0.65, z); mesh.rotation.y = ch === 'C' ? rand(-0.2, 0.2) : 0; scene.add(mesh);
      if (ch !== 'C') {
        stations.push({ kind: ch === 'A' ? 'ammo' : 'heal', x, z });
        const glow = new THREE.PointLight(ch === 'A' ? 0xe8c33c : 0xff5548, 6, 5, 2); glow.position.set(x, 1.9, z); scene.add(glow);
      }
    } else if (ch === 'W') {
      // which side is indoors?
      let ix = 0, iz = 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = cellAt(c + dx, r + dz); if (n !== ' ' && !isSolid(c + dx, r + dz)) { ix = dx; iz = dz; }
      }
      const alongX = iz !== 0; // wall runs along x when the inside is north/south of it
      const sx = alongX ? CELL : 0.5, sz = alongX ? 0.5 : CELL;
      const low = new THREE.Mesh(new THREE.BoxGeometry(sx, SILL, sz), matWall); low.position.set(x, SILL / 2, z); scene.add(low);
      const top = new THREE.Mesh(new THREE.BoxGeometry(sx, WALL_H - LINTEL, sz), matWall); top.position.set(x, (WALL_H + LINTEL) / 2, z); scene.add(top);
      const win = { c, r, x, z, ix, iz, inner: { x: x + ix * 1.6, z: z + iz * 1.6 }, outer: { x: x - ix * 1.5, z: z - iz * 1.5 }, boards: MAX_BOARDS, meshes: [], climber: null, repairT: 0, tearT: BOARD_TIME, tearFrame: 0 };
      for (let i = 0; i < MAX_BOARDS; i++) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(alongX ? CELL + 0.3 : 0.07, 0.2, alongX ? 0.07 : CELL + 0.3), matWood);
        b.position.set(x + ix * 0.3, SILL + 0.17 + i * 0.29, z + iz * 0.3);
        b.rotation[alongX ? 'z' : 'x'] = rand(-0.09, 0.09);
        scene.add(b); win.meshes.push(b);
      }
      windows.push(win);
    }
  }
  walls.instanceMatrix.needsUpdate = true; scene.add(walls);

  // lighting
  scene.add(new THREE.AmbientLight(0x8f98b0, 1.15));
  scene.add(new THREE.HemisphereLight(0x6f7fa8, 0x1a1d16, 0.9));
  const moon = new THREE.DirectionalLight(0x9db0e0, 0.9); moon.position.set(-20, 30, 12); scene.add(moon);
  const bulbGeo = new THREE.SphereGeometry(0.1, 8, 6), bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe6b0 });
  for (const [lx, lz] of [[11, 7], [31, 7], [21, 16], [11, 22], [31, 22]]) {
    const l = new THREE.PointLight(0xffc98a, 30, 18, 2); l.position.set(lx, WALL_H - 0.45, lz); scene.add(l);
    const b = new THREE.Mesh(bulbGeo, bulbMat); b.position.set(lx, WALL_H - 0.25, lz); scene.add(b);
  }

  // dead trees outside
  const trees = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.28, 6, 5), M(0x241d16), 70);
  const q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i = 0; i < 70; i++) {
    let x, z;
    do { x = rand(-45, W + 45); z = rand(-45, D + 45); } while (x > -5 && x < W + 5 && z > -5 && z < D + 5);
    e.set(rand(-0.12, 0.12), rand(0, 6), rand(-0.12, 0.12)); q.setFromEuler(e);
    const h = rand(0.7, 1.5); s.set(h, h, h); p.set(x, 3 * h - 0.1, z);
    m4.compose(p, q, s); trees.setMatrixAt(i, m4);
  }
  scene.add(trees);
})();

// ============================================================
//  Flow field: every indoor cell knows its distance to the player
// ============================================================
const flow = new Int16Array(COLS * ROWS);
let flowCell = -1;
function updateFlow() {
  const pc = clamp(cellOf(player.x), 0, COLS - 1), pr = clamp(cellOf(player.z), 0, ROWS - 1), idx = pr * COLS + pc;
  if (idx === flowCell) return;
  flowCell = idx; flow.fill(-1);
  const queue = [idx]; flow[idx] = 0;
  for (let h = 0; h < queue.length; h++) {
    const i = queue[h], c = i % COLS, r = (i / COLS) | 0;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nc = c + dc, nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS || isSolid(nc, nr)) continue;
      const ni = nr * COLS + nc;
      if (flow[ni] === -1) { flow[ni] = flow[i] + 1; queue.push(ni); }
    }
  }
}
const flowAt = (c, r) => (c < 0 || r < 0 || c >= COLS || r >= ROWS) ? -1 : flow[r * COLS + c];

// ============================================================
//  Game state
// ============================================================
let state = 'menu'; // menu | playing | paused | over
const player = { x: 0, z: 0, y: 0, vy: 0, vx: 0, vz: 0, yaw: 0, pitch: 0, recoil: 0, hp: 100, money: 0, bob: 0, shake: 0, hurtFlash: 0 };
let run = null;
const zombies = [], pickups = [];
const keys = Object.create(null);
let mouseDown = false, triggerFresh = false;
// Aiming down sights (right mouse button). adsWant is what the player asks for, ads is the 0..1 blend.
let adsWant = false, ads = 0;
const ZOOM = { marksman: 2.6, rifle: 1.5, lmg: 1.4, revolver: 1.4 }, ZOOM_DEFAULT = 1.3; // magnification per gun
const ADS_SPREAD = 0.4, ADS_MOVE = 0.6; // spread and walking speed multipliers while fully zoomed

// ============================================================
//  Zombies
// ============================================================
const zGeo = {
  torso: new THREE.BoxGeometry(0.5, 0.62, 0.28), head: new THREE.BoxGeometry(0.34, 0.34, 0.34),
  arm: new THREE.BoxGeometry(0.14, 0.14, 0.62), leg: new THREE.BoxGeometry(0.19, 0.78, 0.2), eye: new THREE.BoxGeometry(0.06, 0.04, 0.02),
};
zGeo.arm.translate(0, 0, 0.27); zGeo.leg.translate(0, -0.39, 0);
const zSkin = [M(0x6f8a5c), M(0x7d8f70), M(0x5f7a66)];
const zCloth = [M(0x3a3340), M(0x4a3a2c), M(0x2c3c4a), M(0x4a2c2c), M(0x39402e)];
const zPants = [M(0x24262c), M(0x2e2a24), M(0x1f2a33)];
const zEye = new THREE.MeshBasicMaterial({ color: 0xff3020 });
const pick = a => a[(Math.random() * a.length) | 0];

function makeZombieModel() {
  const g = new THREE.Group(); g.rotation.order = 'YXZ';
  const skin = pick(zSkin), cloth = pick(zCloth), pants = pick(zPants);
  const torso = new THREE.Mesh(zGeo.torso, cloth); torso.position.y = 1.08; torso.rotation.x = 0.15;
  const head = new THREE.Mesh(zGeo.head, skin); head.position.set(0, 1.56, 0.06);
  const eyeL = new THREE.Mesh(zGeo.eye, zEye); eyeL.position.set(-0.08, 1.6, 0.235);
  const eyeR = new THREE.Mesh(zGeo.eye, zEye); eyeR.position.set(0.08, 1.6, 0.235);
  const armL = new THREE.Mesh(zGeo.arm, skin); armL.position.set(-0.32, 1.28, 0.05);
  const armR = new THREE.Mesh(zGeo.arm, skin); armR.position.set(0.32, 1.28, 0.05);
  const legL = new THREE.Mesh(zGeo.leg, pants); legL.position.set(-0.13, 0.78, 0);
  const legR = new THREE.Mesh(zGeo.leg, pants); legR.position.set(0.13, 0.78, 0);
  g.add(torso, head, eyeL, eyeR, armL, armR, legL, legR);
  return { g, head, eyeL, eyeR, armL, armR, legL, legR };
}

function spawnZombie() {
  const win = pick(windows);
  const m = makeZombieModel();
  const out = rand(13, 20), lat = rand(-6, 6);
  const runner = Math.random() < runnerShareForRound(run.round);
  const z = {
    ...m, win, x: win.outer.x - win.ix * out + win.iz * lat, z: win.outer.z - win.iz * out + win.ix * lat, y: 0,
    hp: ZOMBIE_HP, runner, speed: runner ? rand(3.5, 4.2) : rand(1.4, 2.0),
    state: 'approach', anim: rand(0, 6), face: 0, boardT: 0, climbT: 0, atkCd: 0, windup: -1, losT: 0, hasLos: false,
    dead: false, deadT: 0, groanT: rand(2, 8),
  };
  z.g.position.set(z.x, 0, z.z); scene.add(z.g); zombies.push(z);
}

function damageZombie(z, dmg, head) {
  if (z.dead) return false;
  z.hp -= dmg;
  if (z.hp > 0) return false;
  z.dead = true; z.deadT = 0;
  if (z.win.climber === z) z.win.climber = null;
  run.kills++;
  if (head) { // the head comes off
    run.headshots++;
    z.head.visible = z.eyeL.visible = z.eyeR.visible = false;
    vB.set(z.x, z.y + 1.57, z.z); burst(vB, 'blood', 14);
    player.money += HEADSHOT_BONUS;
  }
  // drops: outdoor kills land just inside that zombie's window so they can always be collected
  const inside = z.state === 'chase';
  const px = inside ? z.x : z.win.inner.x + rand(-0.5, 0.5), pz = inside ? z.z : z.win.inner.z + rand(-0.5, 0.5);
  const roll = Math.random();
  if (roll < DROP.moneyChance) spawnPickup('money', px, pz);
  else if (roll < DROP.moneyChance + DROP.ammoChance) spawnPickup('ammo', px, pz);
  return true;
}

const tmpP = { x: 0, z: 0 };
let zFrame = 0;
function updateZombies(dt) {
  zFrame++;
  for (let i = zombies.length - 1; i >= 0; i--) {
    const z = zombies[i];
    if (z.dead) {
      z.deadT += dt;
      z.g.rotation.x = -Math.min(1, z.deadT / 0.35) * Math.PI / 2;
      if (z.deadT > 1.6) z.g.position.y = z.y - (z.deadT - 1.6) * 0.5;
      if (z.deadT > 2.6) { scene.remove(z.g); zombies.splice(i, 1); }
      continue;
    }
    let mvx = 0, mvz = 0, moving = false;
    const pdx = player.x - z.x, pdz = player.z - z.z, pd = Math.hypot(pdx, pdz);

    if (z.state === 'approach') {
      const dx = z.win.outer.x - z.x, dz = z.win.outer.z - z.z, d = Math.hypot(dx, dz);
      if (d < 1.2) { z.state = 'breach'; z.boardT = rand(0.6, 1.5); }
      else { mvx = dx / d; mvz = dz / d; moving = true; }
    } else if (z.state === 'breach') {
      z.face = Math.atan2(z.win.ix, z.win.iz);
      if (z.win.boards > 0) {
        // a window loses boards at a fixed pace: a crowd does not tear it down any faster
        if (z.win.tearFrame !== zFrame) {
          z.win.tearFrame = zFrame; z.win.tearT -= dt;
          if (z.win.tearT <= 0) { z.win.tearT = BOARD_TIME; setBoards(z.win, z.win.boards - 1); sfx.boardBreak(); z.windup = 0.3; }
        }
      } else if (!z.win.climber) { z.win.climber = z; z.state = 'climb'; z.climbT = 0; z.sx = z.x; z.sz = z.z; }
    } else if (z.state === 'climb') {
      z.climbT += dt / 1.1;
      const t = Math.min(1, z.climbT);
      z.x = z.sx + (z.win.inner.x - z.sx) * t; z.z = z.sz + (z.win.inner.z - z.sz) * t;
      z.y = Math.sin(Math.PI * t) * 0.55;
      z.face = Math.atan2(z.win.ix, z.win.iz);
      if (t >= 1) { z.state = 'chase'; z.y = 0; z.win.climber = null; }
    } else { // chase
      z.losT -= dt;
      if (z.losT <= 0) {
        z.losT = rand(0.2, 0.35);
        z.hasLos = pd < 0.01 || rayWall(z.x, 1.0, z.z, pdx / pd, 0, pdz / pd, pd) >= pd - 0.01;
      }
      let tx = player.x, tz = player.z;
      if (!z.hasLos && pd > 1.5) {
        const c = cellOf(z.x), r = cellOf(z.z), here = flowAt(c, r);
        if (here > 0) {
          let best = here, bc = c, br = r;
          for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
            if (dc && dr && (isSolid(c + dc, r) || isSolid(c, r + dr))) continue;
            const f = flowAt(c + dc, r + dr);
            if (f >= 0 && f < best) { best = f; bc = c + dc; br = r + dr; }
          }
          tx = cellCenter(bc); tz = cellCenter(br);
        }
      }
      const dx = tx - z.x, dz = tz - z.z, d = Math.hypot(dx, dz);
      if (pd > 0.95 && d > 0.01 && z.windup < 0) { mvx = dx / d; mvz = dz / d; moving = true; }
      else if (pd > 0.01) z.face = Math.atan2(pdx, pdz);
      // attack
      z.atkCd -= dt;
      if (z.windup < 0 && z.atkCd <= 0 && pd < 1.3) z.windup = 0.35;
    }

    if (z.windup >= 0) {
      z.windup -= dt;
      if (z.windup < 0 && z.state === 'chase') { z.atkCd = 0.9; if (pd < 1.7) hurtPlayer(20); }
    }

    if (moving) {
      z.x += mvx * z.speed * dt; z.z += mvz * z.speed * dt;
      z.face = Math.atan2(mvx, mvz); z.anim += dt * z.speed * 3.2;
    }
    // keep zombies from stacking
    if (z.state !== 'climb') {
      for (let j = 0; j < i; j++) {
        const o = zombies[j]; if (o.dead || o.state === 'climb') continue;
        const dx = z.x - o.x, dz = z.z - o.z, d2 = dx * dx + dz * dz;
        if (d2 < 0.49 && d2 > 1e-6) { const d = Math.sqrt(d2), p = (0.7 - d) / d * 0.5; z.x += dx * p; z.z += dz * p; o.x -= dx * p; o.z -= dz * p; }
      }
    }
    if (z.state === 'chase') {
      if (pd < 0.7 && pd > 1e-4) { z.x = player.x - pdx / pd * 0.7; z.z = player.z - pdz / pd * 0.7; }
      tmpP.x = z.x; tmpP.z = z.z; collideCircle(tmpP, ZOMBIE_R); z.x = tmpP.x; z.z = tmpP.z;
    }

    // animate
    let dr = z.face - z.g.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr));
    z.g.rotation.y += dr * Math.min(1, dt * 10);
    z.g.position.set(z.x, z.y, z.z);
    const sw = Math.sin(z.anim) * (moving ? 0.7 : 0.1);
    z.legL.rotation.x = sw; z.legR.rotation.x = -sw;
    const raise = z.windup >= 0 ? -1.1 : z.state === 'breach' && z.win.boards > 0 ? -0.5 + Math.sin(performance.now() / 120 + z.anim) * 0.4 : (z.runner ? -0.25 : 0);
    z.armL.rotation.x = raise + sw * 0.15; z.armR.rotation.x = raise - sw * 0.15;
    z.g.rotation.z = Math.sin(z.anim * 0.5) * 0.06;

    z.groanT -= dt;
    if (z.groanT <= 0) { z.groanT = rand(4, 11); if (pd < 22) sfx.groan(clamp(1.3 - pd / 22, 0.15, 1)); }
  }
}

function setBoards(win, n) {
  win.boards = clamp(n, 0, MAX_BOARDS);
  win.meshes.forEach((m, i) => { m.visible = i < win.boards; });
}

// ray vs one zombie: returns { t, head } or null
function rayZombie(ox, oy, oz, dx, dy, dz, z) {
  let best = null;
  { // head (sphere)
    const cx = ox - z.x, cy = oy - (z.y + 1.57), cz = oz - z.z;
    const b = cx * dx + cy * dy + cz * dz, c = cx * cx + cy * cy + cz * cz - 0.26 * 0.26, disc = b * b - c;
    if (disc >= 0) { const t = -b - Math.sqrt(disc); if (t > 0) best = { t, head: true }; }
  }
  { // body (upright cylinder)
    const a = dx * dx + dz * dz;
    if (a > 1e-8) {
      const cx = ox - z.x, cz = oz - z.z, b = cx * dx + cz * dz, c = cx * cx + cz * cz - 0.36 * 0.36, disc = b * b - a * c;
      if (disc >= 0) {
        const t = (-b - Math.sqrt(disc)) / a, y = oy + dy * t - z.y;
        if (t > 0 && y >= 0 && y <= 1.4 && (!best || t < best.t)) best = { t, head: false };
      }
    }
  }
  return best;
}

// ============================================================
//  Pickups
// ============================================================
const pkGeo = { money: new THREE.BoxGeometry(0.42, 0.14, 0.24), ammo: new THREE.BoxGeometry(0.36, 0.26, 0.26) };
const pkMat = { money: new THREE.MeshBasicMaterial({ color: 0x58d868 }), ammo: new THREE.MeshBasicMaterial({ color: 0xe8c33c }) };
function spawnPickup(kind, x, z) {
  const mesh = new THREE.Mesh(pkGeo[kind], pkMat[kind]);
  mesh.position.set(x, 0.5, z); scene.add(mesh);
  pickups.push({ kind, x, z, mesh, life: DROP.life, amount: kind === 'money' ? Math.round(rand(DROP.moneyMin, DROP.moneyMax) / 5) * 5 : 0 });
}
function updatePickups(dt) {
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i]; p.life -= dt;
    p.mesh.rotation.y += dt * 2.5; p.mesh.position.y = 0.5 + Math.sin(p.life * 3) * 0.1;
    p.mesh.visible = p.life > 5 || Math.floor(p.life * 6) % 2 === 0;
    const near = Math.hypot(p.x - player.x, p.z - player.z) < 1.3;
    if (near) {
      if (p.kind === 'money') { player.money += p.amount; toast('+$' + p.amount); }
      else {
        for (const s of ['primary', 'secondary']) { const w = run.guns[s]; w.reserve = Math.min(w.def.reserve, w.reserve + Math.max(w.def.mag * 2, Math.round(w.def.reserve * 0.3))); }
        toast('+ AMMO', '#e8c33c');
      }
      sfx.pickup();
    }
    if (near || p.life <= 0) { scene.remove(p.mesh); pickups.splice(i, 1); }
  }
}

// ============================================================
//  Effects: tracers and blood
// ============================================================
const tracerGeo = new THREE.BoxGeometry(0.025, 0.025, 1); tracerGeo.translate(0, 0, 0.5);
const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.75, fog: false });
const tracers = [];
for (let i = 0; i < 24; i++) { const m = new THREE.Mesh(tracerGeo, tracerMat); m.visible = false; scene.add(m); tracers.push({ m, life: 0 }); }
let tracerI = 0;
const vA = new THREE.Vector3(), vB = new THREE.Vector3();
function addTracer(from, to) {
  const t = tracers[tracerI = (tracerI + 1) % tracers.length];
  t.m.position.copy(from); t.m.lookAt(to); t.m.scale.z = from.distanceTo(to); t.m.visible = true; t.life = 0.05;
}
const bitGeo = new THREE.BoxGeometry(0.07, 0.07, 0.07);
const bitMat = { blood: new THREE.MeshBasicMaterial({ color: 0x8e1410 }), dust: new THREE.MeshBasicMaterial({ color: 0x9a9388 }) };
const bits = [];
for (let i = 0; i < 90; i++) { const m = new THREE.Mesh(bitGeo, bitMat.blood); m.visible = false; scene.add(m); bits.push({ m, life: 0, vx: 0, vy: 0, vz: 0 }); }
let bitI = 0;
function burst(p, kind, n) {
  for (let i = 0; i < n; i++) {
    const b = bits[bitI = (bitI + 1) % bits.length];
    b.m.material = bitMat[kind]; b.m.position.copy(p); b.m.visible = true; b.life = rand(0.25, 0.55);
    b.vx = rand(-2, 2); b.vy = rand(0.5, 3); b.vz = rand(-2, 2);
  }
}
function updateEffects(dt) {
  for (const t of tracers) if (t.life > 0 && (t.life -= dt) <= 0) t.m.visible = false;
  for (const b of bits) if (b.life > 0) {
    b.life -= dt; b.vy -= 9.8 * dt;
    b.m.position.x += b.vx * dt; b.m.position.y = Math.max(0.03, b.m.position.y + b.vy * dt); b.m.position.z += b.vz * dt;
    if (b.life <= 0) b.m.visible = false;
  }
}

// ============================================================
//  View models (the gun in your hands)
// ============================================================
const vmRoot = new THREE.Group(); vmScene.add(vmRoot);
const vmModels = {};
const flashMat = new THREE.MeshBasicMaterial({ color: 0xffd67a, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false });
function buildViewModel(id) {
  const def = WEAPONS[id], v = def.vm, g = new THREE.Group();
  const box = (w, h, d, c, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M(c)); m.position.set(x, y, z); g.add(m); return m; };
  const skin = 0xc79a7a, sleeve = 0x3d4a35;
  if (def.slot === 'melee') {
    // The weapon and fist turn at the wrist; the forearm stays pointing back at the player,
    // so a thrust or chop does not swing the whole arm across the screen.
    const wrist = new THREE.Group(); g.add(wrist);
    const part = (...a) => { const m = box(...a); wrist.add(m); return m; };
    part(0.04, 0.15, 0.045, 0x2a2420, 0, 0, 0);                      // handle
    if (v.axe) { part(0.035, v.len, 0.035, 0x6b4a2a, 0, v.len / 2, 0); part(0.02, 0.16, 0.2, v.color, 0, v.len - 0.06, -0.09); }
    else { part(0.012, v.len, 0.05, v.color, 0, 0.07 + v.len / 2, 0); part(0.03, 0.02, 0.09, 0x1c1c1c, 0, 0.075, 0); }
    part(0.085, 0.085, 0.1, skin, 0, -0.02, 0.01);                   // fist
    box(0.095, 0.095, 0.6, sleeve, 0.056, -0.135, 0.31).rotation.set(0.35, 0.2, 0); // forearm
    g.userData.wrist = wrist;
    g.userData.base = new THREE.Vector3(0.26, -0.24, -0.5);
  } else {
    const L = v.len;
    box(0.06, 0.085, L, v.color, 0, 0, -L / 2);                      // receiver
    box(0.028, 0.028, L * 0.45, 0x16171a, 0, 0.012, -L - L * 0.22);  // barrel
    box(0.012, 0.03, 0.012, 0x101010, 0, 0.058, -L + 0.03);          // front sight
    box(0.05, 0.13, 0.06, 0x1e1f22, 0, -0.1, -0.05).rotation.x = 0.25; // grip
    if (!v.noMag) box(0.045, v.bigMag ? 0.2 : 0.14, v.bigMag ? 0.09 : 0.055, 0x17181b, 0, v.bigMag ? -0.13 : -0.1, -L * 0.45);
    if (v.stock) box(0.05, 0.075, 0.24, v.color, 0, -0.02, 0.12);
    box(0.085, 0.085, 0.1, skin, 0, -0.1, -0.04);                    // right hand
    box(0.1, 0.1, 0.5, sleeve, 0.03, -0.17, 0.24).rotation.x = -0.25;
    if (v.stock) { box(0.085, 0.08, 0.1, skin, -0.03, -0.06, -L * 0.75); const a = box(0.1, 0.1, 0.5, sleeve, -0.16, -0.14, -L * 0.75 + 0.22); a.rotation.set(-0.2, -0.55, 0); }
    const flash = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.26), flashMat);
    flash.position.set(0, 0.012, -L * 1.45 - 0.08); flash.visible = false; g.add(flash);
    const flash2 = flash.clone(); flash2.rotation.y = Math.PI / 2; flash.add(flash2); flash2.position.set(0, 0, 0); flash2.visible = true;
    g.userData.flash = flash;
    g.userData.base = new THREE.Vector3(0.2, -0.2, -0.42 - (v.stock ? 0.02 : 0.12));
  }
  g.visible = false; vmRoot.add(g);
  return g;
}
for (const id in WEAPONS) vmModels[id] = buildViewModel(id);

// ============================================================
//  Weapons
// ============================================================
const fwd = new THREE.Vector3(), rightV = new THREE.Vector3(), upV = new THREE.Vector3(), dir = new THREE.Vector3();

function switchTo(slot) {
  if (!run) return;
  run.wantSlot = null;
  if (run.cur === slot) return;
  if (run.switchT > 0 || run.meleeT > 0) { run.wantSlot = slot; return; } // finish the swing first, then switch
  run.cur = slot; run.switchT = 0.35; run.reloadT = 0; triggerFresh = false;
}
function cycleWeapon(step) {
  const order = ['primary', 'secondary', 'melee'];
  switchTo(order[(order.indexOf(run.cur) + step + 3) % 3]);
}
function startReload() {
  if (run.cur === 'melee') return;
  const w = run.guns[run.cur];
  if (run.reloadT > 0 || run.switchT > 0 || run.meleeT > 0 || w.mag >= w.def.mag || w.reserve <= 0) return;
  run.reloadT = w.def.reload; sfx.reload(w.def);
}
function fireGun() {
  const w = run.guns[run.cur], def = w.def;
  w.mag--; run.fireCd = 60 / def.rpm; run.kickT = 1; run.flashT = 0.045;
  player.recoil = Math.min(0.12, player.recoil + def.kick);
  sfx.shot(def);
  camera.getWorldDirection(fwd);
  rightV.setFromMatrixColumn(camera.matrixWorld, 0); upV.setFromMatrixColumn(camera.matrixWorld, 1);
  const o = camera.position, spreadMul = (Math.hypot(player.vx, player.vz) > 1.5 ? 1.4 : 1) * (1 - (1 - ADS_SPREAD) * ads);
  vA.copy(o).addScaledVector(rightV, 0.18 * (1 - ads)).addScaledVector(upV, -0.14 - 0.1 * ads).addScaledVector(fwd, 0.6 + 3.4 * ads); // muzzle
  let hitAny = false, killAny = false, headAny = false, headKill = false;
  for (let p = 0; p < def.pellets; p++) {
    const a = Math.random() * Math.PI * 2, rad = Math.sqrt(Math.random()) * def.spread * spreadMul;
    dir.copy(fwd).addScaledVector(rightV, Math.cos(a) * rad).addScaledVector(upV, Math.sin(a) * rad).normalize();
    const tW = rayWall(o.x, o.y, o.z, dir.x, dir.y, dir.z, 90);
    const hits = [];
    for (const z of zombies) {
      if (z.dead) continue;
      const h = rayZombie(o.x, o.y, o.z, dir.x, dir.y, dir.z, z);
      if (h && h.t < tW) { h.z = z; hits.push(h); }
    }
    hits.sort((a, b) => a.t - b.t);
    const n = Math.min(def.pierce, hits.length);
    for (let i = 0; i < n; i++) {
      const h = hits[i];
      vB.copy(o).addScaledVector(dir, h.t); burst(vB, 'blood', h.head ? 5 : 3);
      hitAny = true; if (h.head) headAny = true;
      if (damageZombie(h.z, def.dmg * (h.head ? HEADSHOT_MULT : 1), h.head)) { killAny = true; if (h.head) headKill = true; }
    }
    const tEnd = hits.length >= def.pierce ? hits[n - 1].t : tW;
    vB.copy(o).addScaledVector(dir, tEnd);
    if (tEnd === tW && tW < 90) burst(vB, 'dust', 2);
    if (ads < 0.5 || tEnd > 6) addTracer(vA, vB); // no streak across the sights for close targets
  }
  if (hitAny) {
    showHit(killAny, headAny);
    if (headAny) sfx.headshot(); else sfx.hit();
    if (headKill) toast('HEADSHOT  +$' + HEADSHOT_BONUS, '#e8b93c');
  }
}
// Melee swings are keyframed: [time 0..1, x, y, z offset from the rest position, rotX, rotY, rotZ].
// The blade points up in the model, so rotX near -1.5 points it forward. `hit` is when the blow lands.
const MELEE_REST = [0, 0, 0, -0.3, 0, 0.25];
const MELEE_ANIM = {
  stab: { hit: 0.40, keys: [   // pull back, thrust straight ahead, return
    [0.00, ...MELEE_REST],
    [0.22, 0.03, 0.02, 0.14, -1.25, 0.05, 0.10],
    [0.45, -0.17, 0.10, -0.34, -1.22, 0.28, 0.10],
    [0.60, -0.16, 0.09, -0.30, -1.18, 0.26, 0.10],
    [1.00, ...MELEE_REST]] },
  slash: { hit: 0.40, keys: [  // cock to the right, sweep across to the left, return
    [0.00, ...MELEE_REST],
    [0.24, -0.02, 0.10, 0.04, -0.45, -0.35, -0.70],
    [0.50, -0.42, -0.06, -0.20, -1.20, 0.55, 1.05],
    [0.64, -0.46, -0.10, -0.16, -1.25, 0.60, 1.20],
    [1.00, ...MELEE_REST]] },
  chop: { hit: 0.46, keys: [   // raise over the shoulder, bring it down in front, return
    [0.00, ...MELEE_REST],
    [0.30, -0.08, 0.13, 0.06, 0.20, 0, -0.12],
    [0.52, -0.14, -0.12, -0.26, -1.55, 0.10, 0.30],
    [0.68, -0.15, -0.17, -0.24, -1.70, 0.10, 0.32],
    [1.00, ...MELEE_REST]] },
};
const meleePose = [0, 0, 0, 0, 0, 0];
function sampleMelee(anim, t) {
  const k = anim.keys; let i = 0;
  while (i < k.length - 2 && t > k[i + 1][0]) i++;
  const a = k[i], b = k[i + 1];
  let u = clamp((t - a[0]) / (b[0] - a[0]), 0, 1);
  u = u * u * (3 - 2 * u);
  for (let j = 0; j < 6; j++) meleePose[j] = a[j + 1] + (b[j + 1] - a[j + 1]) * u;
  return meleePose;
}

function doMelee() {
  if (run.meleeCd > 0 || run.meleeT > 0 || run.switchT > 0) return;
  const def = run.melee;
  run.meleeDur = def.swing; run.meleeT = def.swing; run.meleeHit = false;
  run.meleeCd = Math.max(def.cooldown, def.swing); run.reloadT = 0; sfx.swing();
}
// the moment the blade actually connects
function meleeStrike() {
  const def = run.melee;
  camera.getWorldDirection(fwd);
  const o = camera.position, cands = [];
  for (const z of zombies) {
    if (z.dead) continue;
    const dx = z.x - o.x, dz = z.z - o.z, d = Math.hypot(dx, dz);
    if (d > def.range) continue;
    const fl = Math.hypot(fwd.x, fwd.z) || 1, dot = d < 0.01 ? 1 : (dx * fwd.x + dz * fwd.z) / (d * fl);
    if (dot < 0.72) continue;
    if (d > 0.3 && rayWall(o.x, 1.5, o.z, dx / d, 0, dz / d, d) < d - 0.4) continue; // wall in the way
    cands.push({ z, d });
  }
  cands.sort((a, b) => a.d - b.d);
  let killAny = false;
  for (let i = 0; i < Math.min(def.cleave, cands.length); i++) {
    const z = cands[i].z; vB.set(z.x, z.y + 1.3, z.z); burst(vB, 'blood', 6);
    if (damageZombie(z, def.dmg, false)) killAny = true;
  }
  if (cands.length) { showHit(killAny); sfx.stab(); player.shake = Math.max(player.shake, 0.07); }
}

function updateWeapons(dt) {
  if (run.wantSlot && run.switchT <= 0 && run.meleeT <= 0) switchTo(run.wantSlot);
  const holdMelee = run.cur === 'melee';
  const w = holdMelee ? null : run.guns[run.cur];
  run.fireCd -= dt; run.meleeCd -= dt;
  if (run.meleeT > 0) {
    run.meleeT -= dt;
    if (!run.meleeHit && 1 - run.meleeT / run.meleeDur >= MELEE_ANIM[run.melee.anim].hit) { run.meleeHit = true; meleeStrike(); }
  }
  if (run.switchT > 0) run.switchT -= dt;
  if (run.reloadT > 0) {
    run.reloadT -= dt;
    if (run.reloadT <= 0 && w) { const n = Math.min(w.def.mag - w.mag, w.reserve); w.mag += n; w.reserve -= n; }
  }
  const busy = run.reloadT > 0 || run.switchT > 0 || run.meleeT > 0;
  if (holdMelee) {
    if (mouseDown && !busy) doMelee(); // hold the button to keep swinging
  } else {
    if (mouseDown && !busy && run.fireCd <= 0 && (w.def.auto || triggerFresh)) {
      if (w.mag > 0) fireGun();
      else if (w.reserve > 0) startReload();
      else if (triggerFresh) { sfx.empty(); toast('OUT OF AMMO', '#c8372d'); }
      triggerFresh = false;
    }
    if (w.mag === 0 && w.reserve > 0 && !busy && !mouseDown && run.fireCd <= 0) startReload();
  }

  // ---- view model animation ----
  run.kickT = Math.max(0, run.kickT - dt * 9);
  run.flashT -= dt;
  const swinging = run.meleeT > 0;
  const shown = swinging || holdMelee ? run.melee.id : w.id;
  for (const id in vmModels) vmModels[id].visible = id === shown;
  const g = vmModels[shown], base = g.userData.base;
  const bobK = player.y > 0 ? 0 : Math.min(1, Math.hypot(player.vx, player.vz) / 4);
  const bobX = Math.cos(player.bob * 0.5) * 0.008 * bobK, bobY = Math.abs(Math.sin(player.bob * 0.5)) * 0.012 * bobK;
  const drop = run.switchT > 0 ? run.switchT / 0.35 : 0;
  if (swinging) {
    const t = clamp(1 - run.meleeT / run.meleeDur, 0, 1), m = sampleMelee(MELEE_ANIM[run.melee.anim], t);
    // a quick melee from a gun rises into view and drops away again instead of popping in
    const lift = holdMelee ? 0 : Math.max(0, 1 - t / 0.15, (t - 0.8) / 0.2) * 0.3;
    g.position.set(base.x + m[0], base.y + m[1] - lift, base.z + m[2]);
    g.userData.wrist.rotation.set(m[3], m[4], m[5]);
  } else if (holdMelee) {
    g.position.set(base.x + bobX, base.y - bobY - drop * 0.28, base.z);
    g.userData.wrist.rotation.set(MELEE_REST[3], MELEE_REST[4], MELEE_REST[5]);
  } else {
    let d = drop, tilt = 0;
    if (run.reloadT > 0) { const p = Math.sin((1 - run.reloadT / w.def.reload) * Math.PI); d = Math.max(d, p * 0.7); tilt = p; }
    const kick = run.kickT * (0.02 + w.def.kick * 0.9);
    const hip = 1 - ads; // 1 at the hip, 0 fully aimed: the sights line up with the middle of the screen
    g.position.set(base.x * hip + bobX * hip, base.y * hip - 0.112 * ads - bobY * hip - d * 0.28, base.z + 0.05 * ads + kick * (0.25 + 0.75 * hip));
    g.rotation.set(run.kickT * w.def.kick * 2.2 * (1 - 0.75 * ads) - tilt * 0.5, 0, tilt * 0.45);
    const fl = g.userData.flash; fl.visible = run.flashT > 0;
    if (fl.visible) { fl.rotation.z = Math.random() * 6.28; const sc = rand(0.7, 1.3) * (1 - 0.8 * ads); fl.scale.set(sc, sc, sc); }
  }
  vmFlashLight.intensity = run.flashT > 0 && !holdMelee ? 4 * (1 - 0.7 * ads) : 0;
}

// ============================================================
//  Player
// ============================================================
function hurtPlayer(dmg) {
  if (state !== 'playing') return;
  player.hp -= dmg; player.hurtFlash = 1; player.shake = 0.25; sfx.hurt();
  if (player.hp <= 0) { player.hp = 0; endRun(); }
}
const GRAVITY = 16, JUMP_SPEED = 5.4; // about 0.9 m high
function jump() { if (player.y === 0 && player.vy === 0) player.vy = JUMP_SPEED; }
function updatePlayer(dt) {
  const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0), s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  const aiming = adsWant && run.cur !== 'melee' && run.reloadT <= 0 && run.switchT <= 0 && run.meleeT <= 0;
  ads += ((aiming ? 1 : 0) - ads) * Math.min(1, dt * 14);
  if (ads < 0.001) ads = 0;
  const sprint = (keys.ShiftLeft || keys.ShiftRight) && f > 0 && !aiming;
  const speed = sprint ? 6.8 : 4.6 * (1 - (1 - ADS_MOVE) * ads);
  const mag = 1 + ((ZOOM[run.guns[run.cur === 'melee' ? 'primary' : run.cur].id] || ZOOM_DEFAULT) - 1) * ads;
  const fov = 2 * Math.atan(Math.tan(save.fov * Math.PI / 360) / mag) * 180 / Math.PI;
  if (Math.abs(fov - camera.fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
  let wx = -sin * f + cos * s, wz = -cos * f - sin * s;
  const len = Math.hypot(wx, wz); if (len > 0) { wx = wx / len * speed; wz = wz / len * speed; }
  const k = Math.min(1, dt * 12);
  player.vx += (wx - player.vx) * k; player.vz += (wz - player.vz) * k;
  player.x += player.vx * dt; player.z += player.vz * dt;
  collideCircle(player, PLAYER_R);
  const sp = Math.hypot(player.vx, player.vz);
  if (player.y > 0 || player.vy > 0) {
    player.vy -= GRAVITY * dt; player.y += player.vy * dt;
    if (player.y <= 0) { player.y = 0; player.vy = 0; }
  } else player.bob += dt * sp * 2.6;
  player.recoil = Math.max(0, player.recoil - dt * 0.5 - player.recoil * dt * 6);
  player.shake = Math.max(0, player.shake - dt);
  player.hurtFlash = Math.max(0, player.hurtFlash - dt * 1.6);
  const sh = player.shake * 0.12;
  camera.position.set(player.x + rand(-sh, sh), EYE + player.y + Math.sin(player.bob) * 0.035 * Math.min(1, sp / 4) + rand(-sh, sh), player.z);
  camera.rotation.set(clamp(player.pitch + player.recoil, -1.5, 1.5), player.yaw, 0);
  camera.updateMatrixWorld();
}

// ============================================================
//  Interaction: barriers, ammo crate, health station
// ============================================================
let promptHtml = '';
function updateInteract(dt) {
  let html = '';
  let station = null;
  for (const s of stations) if (Math.hypot(s.x - player.x, s.z - player.z) < 2.3) station = s;
  if (station) {
    const cost = COST[station.kind], can = player.money >= cost;
    const full = station.kind === 'heal' ? player.hp >= 100 : SLOTS.slice(0, 2).every(sl => run.guns[sl].reserve >= run.guns[sl].def.reserve);
    const label = station.kind === 'heal' ? 'heal to full health' : 'refill all ammo';
    html = full ? (station.kind === 'heal' ? 'Health is full' : 'Ammo is full')
      : `Press <kbd>F</kbd> to ${label} <span class="${can ? 'cost' : 'no'}">$${cost}</span>`;
    if (keys._fTap && !full) {
      if (can) {
        player.money -= cost; sfx.buy();
        if (station.kind === 'heal') player.hp = 100;
        else for (const sl of ['primary', 'secondary']) run.guns[sl].reserve = run.guns[sl].def.reserve;
      } else sfx.deny();
    }
  } else {
    let win = null, best = 2.4;
    for (const w of windows) { const d = Math.hypot(w.inner.x - player.x, w.inner.z - player.z); if (d < best && w.boards < MAX_BOARDS) { best = d; win = w; } }
    if (win) {
      const can = player.money >= COST.board;
      html = `Hold <kbd>F</kbd> to repair barrier <span class="${can ? 'cost' : 'no'}">$${COST.board} / board</span>`;
      if (keys.KeyF) {
        if (!can) { if (keys._fTap) sfx.deny(); }
        else if ((win.repairT += dt) >= REPAIR_TIME) { win.repairT = 0; player.money -= COST.board; setBoards(win, win.boards + 1); sfx.boardFix(); }
      } else win.repairT = 0;
    }
  }
  keys._fTap = false;
  if (html !== promptHtml) { promptHtml = html; $('prompt').innerHTML = html; }
}

// ============================================================
//  Rounds
// ============================================================
function startRound(n) {
  run.round = n; run.toSpawn = zombiesForRound(n); run.spawnT = 2; run.breakT = 0;
  let sub = n === 1 ? 'They are coming through the windows' : zombiesForRound(n) + ' zombies';
  if (n > save.reached) {
    save.reached = n; storeSave();
    if (n % CHECKPOINT_EVERY === 0) sub = 'Checkpoint unlocked: you can start from round ' + n;
  }
  banner('ROUND ' + n, sub);
  sfx.round();
}
function updateRounds(dt) {
  if (run.breakT > 0) { if ((run.breakT -= dt) <= 0) startRound(run.round + 1); return; }
  let alive = 0; for (const z of zombies) if (!z.dead) alive++;
  run.alive = alive;
  if (run.toSpawn > 0) {
    run.spawnT -= dt;
    if (run.spawnT <= 0 && alive < maxAliveForRound(run.round)) { spawnZombie(); run.toSpawn--; run.spawnT = spawnDelayForRound(run.round) * rand(0.7, 1.3); }
  } else if (alive === 0) { run.breakT = 7; banner('ROUND ' + run.round + ' CLEARED', 'Repair the barriers'); sfx.cleared(); }
}

// ============================================================
//  HUD
// ============================================================
const hudCache = {};
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
let toastT = 0, hitT = 0, bannerT = 0;
function toast(msg, color = '#6fc36a') { const el = $('toast'); el.textContent = msg; el.style.color = color; toastT = 1.2; }
function showHit(kill, head) { hitT = head ? 0.28 : 0.18; const el = $('hitmarker'); el.classList.toggle('kill', kill && !head); el.classList.toggle('head', !!head); }
function banner(big, small) { $('banner').innerHTML = `${big}<small>${small || ''}</small>`; $('banner').classList.add('show'); bannerT = 3.2; }
function updateHud(dt) {
  const holdMelee = run.cur === 'melee', w = holdMelee ? null : run.guns[run.cur];
  setText('hudRound', run.round);
  setText('hudLeft', run.toSpawn + (run.alive || 0));
  setText('hudMoney', player.money);
  setText('hudHp', Math.ceil(player.hp));
  $('hudHpFill').style.width = player.hp + '%';
  const ammoEl = $('hudMag').parentElement;
  ammoEl.style.visibility = holdMelee ? 'hidden' : 'visible';
  if (w) { setText('hudMag', w.mag); setText('hudRes', w.reserve); ammoEl.classList.toggle('low', w.mag <= w.def.mag * 0.25); }
  setText('hudWeapon', holdMelee ? run.melee.name : run.reloadT > 0 ? 'Reloading…' : w.def.name);
  const slots = `<b>${run.cur === 'primary' ? '▶ ' : ''}1</b> ${run.guns.primary.def.name} &nbsp; <b>${run.cur === 'secondary' ? '▶ ' : ''}2</b> ${run.guns.secondary.def.name} &nbsp; <b>${run.cur === 'melee' ? '▶ ' : ''}3</b> ${run.melee.name}`;
  if (hudCache.slots !== slots) { hudCache.slots = slots; $('hudSlots').innerHTML = slots; }
  $('vignette').style.opacity = Math.max(player.hurtFlash * 0.9, player.hp < 40 ? (40 - player.hp) / 40 * 0.55 : 0);
  $('crosshair').style.opacity = 1 - 0.75 * ads;
  toastT = Math.max(0, toastT - dt); $('toast').style.opacity = Math.min(1, toastT * 2);
  hitT = Math.max(0, hitT - dt); $('hitmarker').style.opacity = hitT > 0 ? 1 : 0;
  if (bannerT > 0 && (bannerT -= dt) <= 0) $('banner').classList.remove('show');
}

// ============================================================
//  Run lifecycle
// ============================================================
function clearWorld() {
  for (const z of zombies) scene.remove(z.g); zombies.length = 0;
  for (const p of pickups) scene.remove(p.mesh); pickups.length = 0;
  for (const w of windows) { setBoards(w, MAX_BOARDS); w.climber = null; w.repairT = 0; w.tearT = BOARD_TIME; }
  for (const t of tracers) { t.m.visible = false; t.life = 0; }
  for (const b of bits) { b.m.visible = false; b.life = 0; }
}
function startRun() {
  initAudio(); clearWorld();
  const opts = startOptions(save.reached), first = opts.includes(save.startRound) ? save.startRound : 1;
  Object.assign(player, { x: spawnPoint.x, z: spawnPoint.z, y: 0, vy: 0, vx: 0, vz: 0, yaw: 0, pitch: 0, recoil: 0, hp: 100, money: 0, bob: 0, shake: 0, hurtFlash: 0 });
  const gun = id => { const def = weaponStats(id); return { id, def, mag: def.mag, reserve: def.reserve }; };
  run = {
    round: 0, startRound: first, kills: 0, headshots: 0, toSpawn: 0, spawnT: 0, breakT: 0, alive: 0,
    guns: { primary: gun(save.loadout.primary), secondary: gun(save.loadout.secondary) },
    melee: { id: save.loadout.melee, ...weaponStats(save.loadout.melee) },
    cur: 'primary', fireCd: 0, reloadT: 0, switchT: 0, meleeT: 0, meleeDur: 0.3, meleeHit: true, meleeCd: 0, kickT: 0, flashT: 0,
  };
  flowCell = -1; mouseDown = false; adsWant = false; ads = 0;
  for (const k in keys) keys[k] = false;
  $('menu').hidden = true; $('over').hidden = true; $('pause').hidden = true; $('hud').hidden = false;
  vmRoot.visible = true;
  state = 'playing';
  player.money = (first - 1) * CHECKPOINT_MONEY;
  startRound(first);
  lockPointer();
}
function endRun() {
  if (!run || state === 'over' || state === 'menu') return;
  state = 'over';
  const survived = Math.max(0, run.round - 1), gold = goldForRun(run.kills);
  save.gold += gold; save.best = Math.max(save.best, survived); storeSave();
  setTextRaw('overRound', survived); setTextRaw('overRoundLbl', survived === 1 ? 'round' : 'rounds');
  setTextRaw('overKills', run.kills); setTextRaw('overHeads', run.headshots); setTextRaw('overGold', '+' + gold);
  $('hud').hidden = true; $('pause').hidden = true; $('over').hidden = false; vmRoot.visible = false;
  adsWant = false; ads = 0; applySettings();
  if (document.pointerLockElement) document.exitPointerLock();
}
function setTextRaw(id, v) { $(id).textContent = v; }
function toMenu() { clearWorld(); state = 'menu'; $('over').hidden = true; $('pause').hidden = true; $('hud').hidden = true; $('menu').hidden = false; vmRoot.visible = false; renderMenu(); }

function lockPointer(retry) {
  // Chrome refuses to re-lock for about a second after Esc, so a resume click retries once
  try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => { if (retry === true) setTimeout(() => { if (state === 'paused') lockPointer(false); }, 1300); }); } catch (e) { /* ignore */ }
}
function pauseGame() { state = 'paused'; $('pause').hidden = false; mouseDown = false; adsWant = false; for (const k in keys) keys[k] = false; }
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  if (!locked && state === 'playing') pauseGame();
  else if (locked && state === 'paused') { state = 'playing'; $('pause').hidden = true; }
});

// ============================================================
//  Menu / armory
// ============================================================
function renderMenu() {
  $('menuGold').textContent = save.gold; $('menuBest').textContent = save.reached;
  const opts = startOptions(save.reached), sf = $('startFrom');
  if (!opts.includes(save.startRound)) save.startRound = 1;
  sf.innerHTML = '<span>Start from round</span>';
  for (const r of opts) {
    const b = document.createElement('button');
    b.textContent = r; b.className = r === save.startRound ? 'on' : '';
    b.addEventListener('click', () => { save.startRound = r; storeSave(); renderMenu(); });
    sf.appendChild(b);
  }
  const next = opts[opts.length - 1] === 1 ? CHECKPOINT_EVERY : opts[opts.length - 1] + CHECKPOINT_EVERY;
  sf.insertAdjacentHTML('beforeend', `<span class="hint">Reach round ${next} to unlock the next checkpoint</span>`);
  const root = $('armory'); root.innerHTML = '';
  for (const slot of SLOTS) {
    const title = document.createElement('div'); title.className = 'slot-title'; title.textContent = SLOT_LABEL[slot]; root.appendChild(title);
    const wrap = document.createElement('div'); wrap.className = 'cards'; root.appendChild(wrap);
    for (const id in WEAPONS) {
      const d = WEAPONS[id]; if (d.slot !== slot) continue;
      const owned = save.owned.includes(id), equipped = save.loadout[slot] === id;
      const u = weaponStats(id), lv = u.level;
      const b = document.createElement('div');
      b.className = 'card ' + (equipped ? 'equipped' : owned ? 'owned' : 'locked' + (save.gold < d.price ? ' poor' : ''));
      const stats = slot === 'melee' ? `DMG ${u.dmg} · reach ${u.range}m` : `DMG ${u.dmg}${u.pellets > 1 ? '×' + u.pellets : ''} · ${u.rpm} rpm · ${u.mag}/${u.reserve}`;
      b.innerHTML = `<span class="nm">${d.name}</span><span class="ds">${d.desc}</span><span class="st">${stats}</span>` +
        (owned ? `<span class="lv" title="Upgrade level ${lv} of ${MAX_UPGRADE}">${'★'.repeat(lv)}${'☆'.repeat(MAX_UPGRADE - lv)}</span>` : '') +
        `<span class="tag">${equipped ? '✔ Equipped' : owned ? 'Click to equip' : 'Buy · ' + d.price + ' gold'}</span>`;
      b.addEventListener('click', () => {
        initAudio();
        if (!owned) {
          if (save.gold < d.price) { sfx.deny(); return; }
          save.gold -= d.price; save.owned.push(id);
        }
        save.loadout[slot] = id; storeSave(); sfx.buy(); renderMenu();
      });
      if (owned) {
        const up = document.createElement('button');
        if (lv >= MAX_UPGRADE) { up.className = 'up max'; up.textContent = 'Fully upgraded'; }
        else {
          const cost = upgradeCost(id, lv);
          up.className = 'up' + (save.gold < cost ? ' poor' : '');
          up.textContent = `Upgrade · ${cost} gold`;
          up.title = slot === 'melee' ? '+15% damage, +4% reach, faster swings' : '+15% damage, +10% ammo, faster reload';
        }
        up.addEventListener('click', e => {
          e.stopPropagation(); initAudio();
          if (lv >= MAX_UPGRADE) return;
          const cost = upgradeCost(id, lv);
          if (save.gold < cost) { sfx.deny(); return; }
          save.gold -= cost; save.upgrades[id] = lv + 1; storeSave(); sfx.buy(); renderMenu();
        });
        b.appendChild(up);
      }
      wrap.appendChild(b);
    }
  }
}
$('btnPlay').addEventListener('click', startRun);
$('btnAgain').addEventListener('click', startRun);
$('btnToMenu').addEventListener('click', toMenu);
$('btnResume').addEventListener('click', () => lockPointer(true));
$('btnQuit').addEventListener('click', endRun);

// Settings appear in both the main menu and the pause screen; both copies stay in sync.
const SETTINGS = [
  { key: 'vol', label: 'Sound volume', min: 0, max: 1, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
  { key: 'sens', label: 'Mouse sensitivity', min: 0.2, max: 3, step: 0.05, fmt: v => v.toFixed(2) },
  { key: 'fov', label: 'Field of view', min: 60, max: 100, step: 1, fmt: v => v + '°' },
  { key: 'zoomSens', label: 'Zoom sensitivity', min: 0.1, max: 1.5, step: 0.05, fmt: v => v.toFixed(2) + '×' },
  { key: 'zoomToggle', label: 'Zoom (right click)', options: [[false, 'Hold to zoom'], [true, 'Click to toggle']] },
  { key: 'invertY', label: 'Invert mouse Y', check: true },
];
function applySettings() {
  if (master) master.gain.value = save.vol * 0.75;
  if (state !== 'playing' && state !== 'paused') { camera.fov = save.fov; camera.updateProjectionMatrix(); } // in a run the zoom code owns the fov
}
function syncSettings() {
  for (const el of document.querySelectorAll('.settings [data-key]')) {
    const def = SETTINGS.find(s => s.key === el.dataset.key);
    if (def.check) el.checked = !!save[def.key];
    else if (def.options) el.value = String(!!save[def.key]);
    else { el.value = save[def.key]; el.nextElementSibling.textContent = def.fmt(+save[def.key]); }
  }
}
for (const box of document.querySelectorAll('.settings')) {
  for (const def of SETTINGS) {
    const label = document.createElement('label');
    label.innerHTML = `<span>${def.label}</span>` + (def.check
      ? `<input type="checkbox" data-key="${def.key}"><span></span>`
      : def.options
      ? `<select data-key="${def.key}">${def.options.map(o => `<option value="${o[0]}">${o[1]}</option>`).join('')}</select><span></span>`
      : `<input type="range" data-key="${def.key}" min="${def.min}" max="${def.max}" step="${def.step}"><output></output>`);
    const input = label.querySelector('input, select');
    input.addEventListener('input', () => {
      save[def.key] = def.check ? input.checked : def.options ? input.value === 'true' : +input.value;
      if (def.key === 'zoomToggle') adsWant = false;
      storeSave(); applySettings(); syncSettings();
    });
    if (def.key === 'vol') input.addEventListener('change', () => { initAudio(); applySettings(); sfx.pickup(); });
    box.appendChild(label);
  }
}
syncSettings();

// ============================================================
//  Input
// ============================================================
document.addEventListener('keydown', e => {
  if (state !== 'playing') return;
  if (e.code === 'Escape') { pauseGame(); return; }
  if (['Tab', 'Space', 'KeyF'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys[e.code] = true;
  if (e.code === 'KeyF') keys._fTap = true;
  else if (e.code === 'KeyR') startReload();
  else if (e.code === 'Digit1') switchTo('primary');
  else if (e.code === 'Digit2') switchTo('secondary');
  else if (e.code === 'Digit3') switchTo('melee');
  else if (e.code === 'KeyQ') cycleWeapon(1);
  else if (e.code === 'KeyV') doMelee();
  else if (e.code === 'Space') jump();
});
document.addEventListener('keyup', e => { keys[e.code] = false; });
window.addEventListener('blur', () => { mouseDown = false; for (const k in keys) keys[k] = false; });
document.addEventListener('mousemove', e => {
  if (state !== 'playing' || document.pointerLockElement !== canvas) return;
  const s = 0.0022 * save.sens * (1 + (save.zoomSens - 1) * ads);
  player.yaw -= e.movementX * s;
  player.pitch = clamp(player.pitch - e.movementY * s * (save.invertY ? -1 : 1), -1.45, 1.45);
});
canvas.addEventListener('mousedown', e => {
  if (state !== 'playing') return;
  if (document.pointerLockElement !== canvas) lockPointer();
  if (e.button === 0) { mouseDown = true; triggerFresh = true; }
  else if (e.button === 2) adsWant = save.zoomToggle ? !adsWant : true;
});
document.addEventListener('mouseup', e => { if (e.button === 0) mouseDown = false; else if (e.button === 2 && !save.zoomToggle) adsWant = false; });
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('wheel', e => { if (state === 'playing') cycleWeapon(e.deltaY > 0 ? 1 : -1); }, { passive: true });

// ============================================================
//  Main loop
// ============================================================
let last = performance.now(), menuAngle = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (state === 'playing') {
    updatePlayer(dt);
    updateFlow();
    updateWeapons(dt);
    updateInteract(dt);
    updateRounds(dt);
    if (state === 'playing') updateZombies(dt);
    updatePickups(dt);
    updateEffects(dt);
    if (run) updateHud(dt);
  } else if (state === 'menu' || state === 'over') {
    // slow fly-around behind the menu
    menuAngle += dt * 0.07;
    const cx = COLS * CELL / 2, cz = ROWS * CELL / 2;
    camera.position.set(cx + Math.cos(menuAngle) * 34, 7, cz + Math.sin(menuAngle) * 28);
    camera.lookAt(cx, 1.5, cz);
    if (state === 'over') { updateZombies(dt); updateEffects(dt); }
  }
  renderer.clear();
  renderer.render(scene, camera);
  if (state === 'playing' || state === 'paused') { renderer.clearDepth(); renderer.render(vmScene, vmCamera); }
  requestAnimationFrame(frame);
}
renderMenu();
requestAnimationFrame(frame);

// small hook for debugging from the console
window.__zombieSurvivor = { get ads() { return ads; }, camera, player, zombies, windows, save, get run() { return run; }, get state() { return state; }, hurtPlayer, spawnZombie };
})();
