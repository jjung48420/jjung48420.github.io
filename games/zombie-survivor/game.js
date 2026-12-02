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
const ZOMBIE_HP = 100;   // an ordinary zombie; the outpost's special kinds are listed in ZTYPES
const HEADSHOT_MULT = 2.5; // bullets to the head do this much more damage
const HEADSHOT_BONUS = 10; // extra in-match money for a headshot kill
const MAX_BOARDS = 5;
const BOARD_TIME = 3.5;   // seconds to rip off one board, no matter how many zombies are pulling at the window
const REPAIR_TIME = 0.3;  // seconds to nail one board back on
const BREAK_TIME = 20;    // seconds between rounds: time to repair, restock and use the workbench

const COST = { board: 10, ammo: 100, heal: 150 };
const DROP = { moneyChance: 0.40, moneyMin: 20, moneyMax: 50, ammoChance: 0.15, life: 25 };

// # wall   W window (barrier)   C crates   A ammo crate   H health station   B workbench   P player start
const MAP = [
  '#####W#####W####W####',
  '#.........#.........#',
  '#.........#.........#',
  'W.........#....C....W',
  '#...C...............#',
  '#.........#.........#',
  '###..######..########',
  '#...................#',
  '#..A.....P...B...H..#',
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
  smg:      { slot: 'primary', name: 'Rattler SMG', desc: 'Fast and forgiving. Easy to handle.',
              dmg: 26, rpm: 640, mag: 30, reserve: 150, reload: 1.9, auto: true, spread: 0.028, pellets: 1, pierce: 1, kick: 0.012,
              vm: { len: 0.42, color: 0x3b3f46, stock: true } },
  shotgun:  { slot: 'primary', name: 'Breacher Shotgun', desc: 'Eight pellets. Deletes anything in a doorway.',
              dmg: 20, rpm: 75, mag: 6, reserve: 42, reload: 2.6, auto: false, spread: 0.075, pellets: 8, pierce: 1, kick: 0.06,
              vm: { len: 0.6, color: 0x5a3d26, stock: true, noMag: true } },
  rifle:    { slot: 'primary', name: 'Warden Rifle', desc: 'Accurate automatic rifle with solid damage.',
              dmg: 36, rpm: 540, mag: 30, reserve: 180, reload: 2.2, auto: true, spread: 0.013, pellets: 1, pierce: 1, kick: 0.015,
              vm: { len: 0.62, color: 0x2c3a2c, stock: true } },
  marksman: { slot: 'primary', name: 'Longshot', desc: 'One shot, one kill. Goes through 3 zombies.',
              dmg: 120, rpm: 150, mag: 10, reserve: 60, reload: 2.4, auto: false, spread: 0.003, pellets: 1, pierce: 3, kick: 0.045,
              vm: { len: 0.78, color: 0x4a4335, stock: true } },
  lmg:      { slot: 'primary', name: 'Hailstorm LMG', desc: '100-round belt. Slow to reload.',
              dmg: 30, rpm: 720, mag: 100, reserve: 200, reload: 4.2, auto: true, spread: 0.03, pellets: 1, pierce: 2, kick: 0.012,
              vm: { len: 0.72, color: 0x30343a, stock: true, bigMag: true } },
  // ---- secondary ----
  pistol:   { slot: 'secondary', name: 'Service Pistol', desc: 'Reliable sidearm.',
              dmg: 34, rpm: 400, mag: 9, reserve: 72, reload: 1.3, auto: false, spread: 0.012, pellets: 1, pierce: 1, kick: 0.025,
              vm: { len: 0.2, color: 0x44474d } },
  revolver: { slot: 'secondary', name: 'Judge Revolver', desc: 'Six heavy rounds. Kills in one hit.',
              dmg: 100, rpm: 160, mag: 6, reserve: 48, reload: 2.2, auto: false, spread: 0.006, pellets: 1, pierce: 2, kick: 0.07,
              vm: { len: 0.26, color: 0x8a8d93, noMag: true } },
  mpistol:  { slot: 'secondary', name: 'Stinger', desc: 'Fully automatic machine pistol.',
              dmg: 19, rpm: 900, mag: 20, reserve: 140, reload: 1.5, auto: true, spread: 0.035, pellets: 1, pierce: 1, kick: 0.012,
              vm: { len: 0.22, color: 0x2b2d31, bigMag: true } },
  // ---- melee ----
  knife:    { slot: 'melee', name: 'Combat Knife', desc: 'Quick stab. Two hits to kill.',
              dmg: 60, range: 2.2, cooldown: 0.45, cleave: 1, anim: 'stab', swing: 0.32, vm: { len: 0.2, color: 0xc9ced6 } },
  machete:  { slot: 'melee', name: 'Machete', desc: 'Longer reach, kills in one swing.',
              dmg: 100, range: 2.5, cooldown: 0.55, cleave: 1, anim: 'slash', swing: 0.38, vm: { len: 0.42, color: 0xaab0b8 } },
  axe:      { slot: 'melee', name: 'Fire Axe', desc: 'Slow, but hits up to 3 zombies at once.',
              dmg: 150, range: 2.7, cooldown: 0.8, cleave: 3, anim: 'chop', swing: 0.5, vm: { len: 0.5, color: 0xb22a22, axe: true } },
};
const SLOTS = ['primary', 'secondary', 'melee'];

// During a run, each weapon you carry can be upgraded at the workbench with the money zombies drop.
// Upgrades last for that run only.
const MAX_UPGRADE = 5;
const UPGRADE = { dmg: 0.15, ammo: 0.10, reload: 0.06, range: 0.04, cooldown: 0.05 }; // gain per level
const UPGRADE_COST = { gun: [150, 250, 400, 600, 850], melee: [100, 175, 275, 400, 550] }; // money for each next level
const upgradeCost = (id, level) => UPGRADE_COST[WEAPONS[id].slot === 'melee' ? 'melee' : 'gun'][level];
const reviveCost = round => 400 + 100 * round; // bringing a downed teammate back between rounds is expensive
// the weapon's real numbers at an upgrade level
function weaponStats(id, lv = 0) {
  const d = { ...WEAPONS[id] };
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

// ---- game modes ----
const MODES = {
  house: { name: 'The House', desc: 'Hold a boarded-up house. Zombies rip the boards off the windows and climb in.' },
  hills: { name: 'The Outpost', desc: 'Defend a camp in open hills. Zombies rise out of the ground on every side: crawler packs, exploders, and a brute every 5 rounds.' },
};
let mode = 'house'; // the map that is loaded right now

// ---- zombie kinds (the house only has walkers and runners) ----
const ZTYPE_IDS = ['walker', 'runner', 'brute', 'exploder', 'crawler'];
const ZTYPES = {
  walker:   { hp: ZOMBIE_HP, speed: [1.4, 2.0], dmg: 20, scale: 1, reach: 1 },
  runner:   { hp: ZOMBIE_HP, speed: [3.5, 4.2], dmg: 20, scale: 1, reach: 1 },
  brute:    { hp: 2000, speed: [1.5, 1.8], dmg: 40, scale: 2.2, reach: 1.8 },   // boss: health grows, see bossHp
  exploder: { hp: 60, speed: [2.8, 3.3], dmg: 0, scale: 1.05, reach: 1 },      // blows up next to you, or when killed
  crawler:  { hp: 35, speed: [4.0, 4.8], dmg: 8, scale: 0.55, reach: 0.8 },    // small, fast, comes in packs
};
const BOSS_EVERY = 5;
const bossCount = r => r % BOSS_EVERY === 0 ? Math.min(4, r / BOSS_EVERY) : 0;
const bossHp = (r, k) => Math.round(ZTYPES.brute.hp * (r / BOSS_EVERY) * (1 + 0.6 * (k - 1))); // k = players
const exploderShare = r => r < 3 ? 0 : Math.min(0.16, (r - 2) * 0.03);
const crawlerShare = r => r < 2 ? 0 : Math.min(0.3, (r - 1) * 0.06);
const EXPLOSION = { radius: 4.5, playerDmg: 50, zombieDmg: 160 };

// ============================================================
//  Save data
// ============================================================
const SAVE_KEY = 'zombiesurvivor_save_v1', OLD_SAVE_KEY = 'boardedup_save_v1';
function loadSave() {
  // best = the highest round reached in each mode. Nothing else carries over from one run to the next.
  const base = { best: { house: 0, hills: 0 }, mode: 'house', loadout: { primary: 'smg', secondary: 'pistol', melee: 'knife' }, sens: 1, vol: 0.6, fov: 75, invertY: false, zoomSens: 0.6, zoomToggle: false, name: '' };
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || localStorage.getItem(OLD_SAVE_KEY));
    if (s && typeof s === 'object') {
      for (const k of ['sens', 'vol', 'fov', 'invertY', 'zoomSens', 'zoomToggle', 'name']) if (k in s) base[k] = s[k];
      // saves from when weapons were bought with gold: only the best round is kept
      if (s.best && typeof s.best === 'object') { base.best.house = s.best.house | 0; base.best.hills = s.best.hills | 0; }
      else base.best.house = Math.max(s.reached | 0, s.best | 0);
      if (MODES[s.mode]) base.mode = s.mode;
      for (const sl of SLOTS) { const id = s.loadout && s.loadout[sl]; if (WEAPONS[id] && WEAPONS[id].slot === sl) base.loadout[sl] = id; }
    }
  } catch (e) { /* fresh save */ }
  return base;
}
function storeSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ } }
const save = loadSave();

// ============================================================
//  Helpers
// ============================================================
const $ = id => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const cellAt = (c, r) => (r < 0 || r >= ROWS || c < 0 || c >= COLS) ? ' ' : MAP[r][c];
const isSolid = (c, r) => '#WCAHB'.includes(cellAt(c, r));
const cellOf = v => Math.floor(v / CELL);
const cellCenter = i => (i + 0.5) * CELL;
const r2 = v => Math.round(v * 100) / 100;
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

// ---- the outpost: rolling hills around a flat camp. The ground is a formula, so every player gets the same hills. ----
const HILLS_R = 50;      // nobody can walk further than this from the middle
const CAMP_Y = 2.5;      // the camp sits on a rise
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function hillsHeight(x, z) {
  const r = Math.hypot(x, z);
  let h = Math.sin(x * 0.11 + 1.3) * Math.cos(z * 0.09 - 0.4) * 2.6 + Math.sin(x * 0.045 - z * 0.06 + 2.1) * 3.2 + Math.sin(x * 0.23 + z * 0.19) * 0.7;
  const camp = 1 - smooth(8, 18, r); // 1 on the camp, fading into the hills
  h = h * (1 - camp) + CAMP_Y * camp;
  if (r > HILLS_R - 3) h += Math.min(14, (r - HILLS_R + 3) ** 2 * 0.1); // the rim climbs away steeply
  return h;
}
const groundAt = (x, z) => mode === 'hills' ? hillsHeight(x, z) : 0;
const hillObstacles = []; // { x, z, r, top }: rocks, tree trunks, crates. Everyone walks around them and bullets stop at them.
function collideHills(p, rad) {
  for (const o of hillObstacles) {
    const dx = p.x - o.x, dz = p.z - o.z, min = o.r + rad, d2 = dx * dx + dz * dz;
    if (d2 >= min * min) continue;
    if (d2 > 1e-9) { const k = min / Math.sqrt(d2); p.x = o.x + dx * k; p.z = o.z + dz * k; }
    else p.x = o.x + min;
  }
  const r = Math.hypot(p.x, p.z);
  if (r > HILLS_R) { p.x *= HILLS_R / r; p.z *= HILLS_R / r; }
}
// Distance a ray travels before hitting a rock, a tree, a crate or the ground of the hills.
function rayHills(ox, oy, oz, dx, dy, dz, maxT) {
  let limit = maxT;
  const a = dx * dx + dz * dz;
  if (a > 1e-8) for (const o of hillObstacles) { // upright cylinders
    const cx = ox - o.x, cz = oz - o.z, b = cx * dx + cz * dz, c = cx * cx + cz * cz - o.r * o.r, disc = b * b - a * c;
    if (disc < 0) continue;
    const t = (-b - Math.sqrt(disc)) / a;
    if (t > 0 && t < limit && oy + dy * t < o.top) limit = t;
  }
  // the ground: step along the ray until it dips under, then narrow down the spot
  let prev = 0;
  for (let t = 0.75; ; t += 0.75) {
    const tt = Math.min(t, limit);
    if (oy + dy * tt < hillsHeight(ox + dx * tt, oz + dz * tt)) {
      let lo = prev, hi = tt;
      for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; if (oy + dy * m < hillsHeight(ox + dx * m, oz + dz * m)) hi = m; else lo = m; }
      return hi;
    }
    if (tt >= limit) return limit;
    prev = tt;
  }
}
function collideCircle(p, rad) { if (mode === 'hills') collideHills(p, rad); else collideHouse(p, rad); }
function rayWall(ox, oy, oz, dx, dy, dz, maxT) { return mode === 'hills' ? rayHills(ox, oy, oz, dx, dy, dz, maxT) : rayHouse(ox, oy, oz, dx, dy, dz, maxT); }

// Pushes a circle out of solid map cells.
function collideHouse(p, rad) {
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
function rayHouse(ox, oy, oz, dx, dy, dz, maxT) {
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
  shot(def, vol = 1) { // vol < 1 for a teammate firing somewhere else in the house
    const big = def.dmg * def.pellets;
    noise(0.12 + big / 900, 1400 + 60000 / (big + 40), (0.45 + Math.min(0.4, big / 400)) * vol);
    tone(170, 45, 0.1 + big / 1200, 0.5 * vol);
  },
  empty() { tone(900, 600, 0.03, 0.12, 'square'); },
  reload(def) { tone(500, 300, 0.04, 0.12, 'square'); noise(0.05, 2500, 0.15, 'highpass'); tone(700, 500, 0.04, 0.14, 'square', def.reload * 0.8); noise(0.06, 3000, 0.18, 'highpass', def.reload * 0.8); },
  boom(vol = 1) { noise(0.55, 320, 0.9 * vol); tone(95, 28, 0.5, 0.7 * vol); noise(0.2, 2200, 0.3 * vol, 'highpass'); },
  brute() { tone(70, 35, 1.4, 0.35, 'sawtooth'); tone(52, 30, 1.6, 0.3, 'sawtooth', 0.2); },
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

const texBench = makeTex(32, (g, s) => {
  g.fillStyle = '#39485c'; g.fillRect(0, 0, s, s);
  g.strokeStyle = '#1e2733'; g.lineWidth = 2; g.strokeRect(1, 1, s - 2, s - 2);
  g.strokeStyle = '#7fc4ff'; g.lineWidth = 3;
  for (const y of [21, 13]) { g.beginPath(); g.moveTo(8, y + 4); g.lineTo(16, y - 3); g.lineTo(24, y + 4); g.stroke(); } // "upgrade" chevrons
});
const texHills = makeTex(64, (g, s) => {
  g.fillStyle = '#4a6238'; g.fillRect(0, 0, s, s);
  speckle(g, s, 520, ['#587442', '#3d5230', '#66824a', '#514f34'], 4);
}, 36, 36);

// Each mode has its own map. Both are built once, and only the one being played is shown.
const worldHouse = new THREE.Group(), worldHills = new THREE.Group();
scene.add(worldHouse, worldHills);
const windows = [];  // house only: { c, r, x, z, ix, iz (inward dir), inner:{x,z}, outer:{x,z}, boards, meshes[], climber, repairT }
const STATIONS = { house: [], hills: [] }; // { kind: ammo | heal | bench, x, z }
let stations = STATIONS.house;
let spawnPoint = { x: 0, z: 0 };

const crateGeo = new THREE.BoxGeometry(1.7, 1.3, 1.7);
const CRATES = {
  C: { tex: texCrate },
  A: { tex: texAmmo, kind: 'ammo', glow: 0xe8c33c },
  H: { tex: texHeal, kind: 'heal', glow: 0xff5548 },
  B: { tex: texBench, kind: 'bench', glow: 0x5aa8ff },
};
function addCrate(group, list, ch, x, y, z) {
  const c = CRATES[ch], mesh = new THREE.Mesh(crateGeo, MT(c.tex));
  mesh.position.set(x, y + 0.65, z); mesh.rotation.y = ch === 'C' ? rand(-0.2, 0.2) : 0; group.add(mesh);
  if (!c.kind) return;
  list.push({ kind: c.kind, x, z });
  const glow = new THREE.PointLight(c.glow, 6, 5, 2); glow.position.set(x, y + 1.9, z); group.add(glow);
}

// lights both maps share
scene.add(new THREE.AmbientLight(0x8f98b0, 1.15));
scene.add(new THREE.HemisphereLight(0x6f7fa8, 0x1a1d16, 0.9));
{ const moon = new THREE.DirectionalLight(0x9db0e0, 0.9); moon.position.set(-20, 30, 12); scene.add(moon); }

(function buildWorld() {
  const W = COLS * CELL, D = ROWS * CELL;

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), MT(texGround));
  ground.rotation.x = -Math.PI / 2; ground.position.set(W / 2, -0.02, D / 2); worldHouse.add(ground);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), MT(texFloor));
  floor.rotation.x = -Math.PI / 2; floor.position.set(W / 2, 0, D / 2); worldHouse.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshBasicMaterial({ color: 0x1e1b18 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(W / 2, WALL_H, D / 2); worldHouse.add(ceil);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(W + 0.6, 0.3, D + 0.6), M(0x1c1a18));
  roof.position.set(W / 2, WALL_H + 0.16, D / 2); worldHouse.add(roof);

  let nWalls = 0;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (MAP[r][c] === '#') nWalls++;
  const walls = new THREE.InstancedMesh(new THREE.BoxGeometry(CELL, WALL_H, CELL), matWall, nWalls);
  const m4 = new THREE.Matrix4(); let wi = 0;

  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const ch = MAP[r][c], x = cellCenter(c), z = cellCenter(r);
    if (ch === '#') { m4.makeTranslation(x, WALL_H / 2, z); walls.setMatrixAt(wi++, m4); }
    else if (ch === 'P') spawnPoint = { x, z };
    else if (CRATES[ch]) addCrate(worldHouse, STATIONS.house, ch, x, 0, z);
    else if (ch === 'W') {
      // which side is indoors?
      let ix = 0, iz = 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = cellAt(c + dx, r + dz); if (n !== ' ' && !isSolid(c + dx, r + dz)) { ix = dx; iz = dz; }
      }
      const alongX = iz !== 0; // wall runs along x when the inside is north/south of it
      const sx = alongX ? CELL : 0.5, sz = alongX ? 0.5 : CELL;
      const low = new THREE.Mesh(new THREE.BoxGeometry(sx, SILL, sz), matWall); low.position.set(x, SILL / 2, z); worldHouse.add(low);
      const top = new THREE.Mesh(new THREE.BoxGeometry(sx, WALL_H - LINTEL, sz), matWall); top.position.set(x, (WALL_H + LINTEL) / 2, z); worldHouse.add(top);
      const win = { c, r, x, z, ix, iz, inner: { x: x + ix * 1.6, z: z + iz * 1.6 }, outer: { x: x - ix * 1.5, z: z - iz * 1.5 }, boards: MAX_BOARDS, meshes: [], climber: null, repairT: 0, tearT: BOARD_TIME, tearFrame: 0 };
      for (let i = 0; i < MAX_BOARDS; i++) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(alongX ? CELL + 0.3 : 0.07, 0.2, alongX ? 0.07 : CELL + 0.3), matWood);
        b.position.set(x + ix * 0.3, SILL + 0.17 + i * 0.29, z + iz * 0.3);
        b.rotation[alongX ? 'z' : 'x'] = rand(-0.09, 0.09);
        worldHouse.add(b); win.meshes.push(b);
      }
      windows.push(win);
    }
  }
  walls.instanceMatrix.needsUpdate = true; worldHouse.add(walls);

  // ceiling lamps
  const bulbGeo = new THREE.SphereGeometry(0.1, 8, 6), bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe6b0 });
  for (const [lx, lz] of [[11, 7], [31, 7], [21, 16], [11, 22], [31, 22]]) {
    const l = new THREE.PointLight(0xffc98a, 30, 18, 2); l.position.set(lx, WALL_H - 0.45, lz); worldHouse.add(l);
    const b = new THREE.Mesh(bulbGeo, bulbMat); b.position.set(lx, WALL_H - 0.25, lz); worldHouse.add(b);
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
  worldHouse.add(trees);
})();

(function buildHills() {
  // Rocks and trees must stand in the same places for every player, so their positions come from a fixed sequence.
  let seed = 20261202;
  const rnd = (a, b) => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return a + ((t ^ (t >>> 14)) >>> 0) / 4294967296 * (b - a);
  };
  // the ground
  const SIZE = 150, SEG = 110;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const h = hillsHeight(pos.getX(i), pos.getZ(i));
    pos.setY(i, h);
    const v = clamp(0.7 + h * 0.06, 0.45, 1.25); // ridges are lighter than hollows, so the shape of the land reads at night
    col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  worldHills.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: texHills, vertexColors: true, flatShading: true })));
  // a brighter, low moon out here: slopes facing it are lit and the far sides are dark, which is what shows the hills
  const moon = new THREE.DirectionalLight(0xb4c6f2, 2.1); moon.position.set(30, 22, -18); worldHills.add(moon);

  // the camp: stations, a few crates for cover, two lamp posts
  const solid = (x, z, r, h) => hillObstacles.push({ x, z, r, top: hillsHeight(x, z) + h });
  for (const [ch, x, z] of [['A', -4, -3], ['H', 4, -3], ['B', 0, 4.5], ['C', -6.5, 2], ['C', 6.5, 2.5], ['C', -2.5, -6.8], ['C', 2.6, 7]]) {
    addCrate(worldHills, STATIONS.hills, ch, x, CAMP_Y, z); solid(x, z, 1.1, 1.3);
  }
  const poleGeo = new THREE.CylinderGeometry(0.07, 0.09, 3.4, 6), bulbGeo = new THREE.SphereGeometry(0.14, 8, 6), bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe6b0 });
  for (const [x, z] of [[-5.5, -5.5], [5.5, 5.5]]) {
    const pole = new THREE.Mesh(poleGeo, M(0x2a2622)); pole.position.set(x, CAMP_Y + 1.7, z); worldHills.add(pole);
    const bulb = new THREE.Mesh(bulbGeo, bulbMat); bulb.position.set(x, CAMP_Y + 3.45, z); worldHills.add(bulb);
    const l = new THREE.PointLight(0xffc98a, 42, 26, 2); l.position.set(x, CAMP_Y + 3.3, z); worldHills.add(l);
    solid(x, z, 0.2, 3.4);
  }

  // rocks
  const rockGeo = new THREE.DodecahedronGeometry(1, 0), rockMat = new THREE.MeshLambertMaterial({ color: 0x5c5f66, flatShading: true });
  for (let i = 0; i < 18; i++) {
    const a = rnd(0, Math.PI * 2), d = rnd(15, HILLS_R - 3), x = Math.cos(a) * d, z = Math.sin(a) * d, r = rnd(1.1, 2.4);
    const rock = new THREE.Mesh(rockGeo, rockMat);
    rock.position.set(x, hillsHeight(x, z) + r * 0.25, z); rock.scale.set(r, r * rnd(0.6, 0.9), r * rnd(0.8, 1.1)); rock.rotation.y = rnd(0, 6);
    worldHills.add(rock); solid(x, z, r * 0.85, r * 0.8);
  }
  // dead trees: some to walk around on the field, a ring of them beyond the rim
  const N_IN = 30, N_OUT = 70;
  const trees = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.28, 6, 5), M(0x241d16), N_IN + N_OUT);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i = 0; i < N_IN + N_OUT; i++) {
    const inside = i < N_IN, a = rnd(0, Math.PI * 2), d = inside ? rnd(13, HILLS_R - 2) : rnd(HILLS_R + 2, 72), x = Math.cos(a) * d, z = Math.sin(a) * d;
    e.set(rnd(-0.1, 0.1), rnd(0, 6), rnd(-0.1, 0.1)); q.setFromEuler(e);
    const h = rnd(0.8, 1.5); s.set(h, h, h); p.set(x, hillsHeight(x, z) + 3 * h - 0.2, z);
    m4.compose(p, q, s); trees.setMatrixAt(i, m4);
    if (inside) solid(x, z, 0.3, 5);
  }
  worldHills.add(trees);
})();

const SPAWN = { house: spawnPoint, hills: { x: 0, z: 0 } };
// load one of the two maps
function setMode(m) {
  mode = MODES[m] ? m : 'house';
  worldHouse.visible = mode === 'house'; worldHills.visible = mode === 'hills';
  stations = STATIONS[mode]; spawnPoint = SPAWN[mode];
  const hills = mode === 'hills', sky = hills ? 0x141d2e : SKY; // a moonlit night outdoors, pitch dark around the house
  scene.background.setHex(sky); scene.fog.color.setHex(sky);
  scene.fog.near = hills ? 18 : 10; scene.fog.far = hills ? 68 : 44;
}
setMode(save.mode);

// ============================================================
//  Flow fields: for each survivor, every indoor cell knows its distance to them
// ============================================================
function updateFlowFor(t) {
  if (!t.flow) { t.flow = new Int16Array(COLS * ROWS); t.flowCell = -1; }
  const flow = t.flow;
  const pc = clamp(cellOf(t.x), 0, COLS - 1), pr = clamp(cellOf(t.z), 0, ROWS - 1), idx = pr * COLS + pc;
  if (idx === t.flowCell) return;
  t.flowCell = idx; flow.fill(-1);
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
function updateFlow() { if (mode === 'house') for (const t of survivors()) updateFlowFor(t); } // the outpost is open ground: no maze to solve
const flowAt = (t, c, r) => (!t.flow || c < 0 || r < 0 || c >= COLS || r >= ROWS) ? -1 : t.flow[r * COLS + c];

// ============================================================
//  Game state
// ============================================================
let state = 'menu'; // menu | playing | paused | over
const player = { x: 0, z: 0, gy: 0, y: 0, vy: 0, vx: 0, vz: 0, yaw: 0, pitch: 0, recoil: 0, hp: 100, money: 0, bob: 0, shake: 0, hurtFlash: 0, dead: false };
let run = null;
const zombies = [], pickups = [];
const keys = Object.create(null);

// Multiplayer session (see the Multiplayer section). mode is null when playing alone, else 'host' or 'client'.
const net = { mode: null, peer: null, host: null, code: '', id: 1, nextId: 2, players: new Map(), inGame: false,
  snapT: 0, meT: 0, pingAt: 0, lastSeen: 0, joinTimer: 0, synced: false, hitQ: [], zmap: new Map(), deadIds: new Set(), seen: new Set(), spec: null, teamT: 0 };
// A run is live while playing. A multiplayer run cannot stop for one person, so it carries on behind the pause menu.
const inRun = () => state === 'playing' || (state === 'paused' && net.mode !== null);
// Everyone the zombies can go after: just you when alone, the whole team when you host.
const survivorList = [];
function survivors() {
  survivorList.length = 0;
  if (!player.dead) survivorList.push(player);
  if (net.mode === 'host') for (const rp of net.players.values()) if (!rp.dead) survivorList.push(rp);
  return survivorList;
}
// more players, more zombies
const teamSize = () => net.mode === 'host' ? net.players.size + 1 : 1;
const teamZombies = (r, k) => Math.round(zombiesForRound(r) * (1 + 0.75 * (k - 1)));
const teamMaxAlive = (r, k) => Math.min(Math.round(maxAliveForRound(r) * (1 + 0.35 * (k - 1))), 44);
const teamSpawnDelay = (r, k) => spawnDelayForRound(r) / (1 + 0.5 * (k - 1));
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

const zLook = { // the special kinds are recognisable at a glance
  brute: { skin: M(0x4f6a48), cloth: M(0x2a1c1c), torso: [1.35, 1.1, 1.5] },
  exploder: { cloth: new THREE.MeshBasicMaterial({ color: 0xff7a2a }), eye: new THREE.MeshBasicMaterial({ color: 0xffe14a }), torso: [1.25, 1.1, 1.7] },
  crawler: { skin: M(0xa8b39a) },
};
function makeZombieModel(seed, type) {
  const g = new THREE.Group(); g.rotation.order = 'YXZ';
  // the look comes from the zombie's number, so every player sees the same zombie
  const look = zLook[type] || {}, eye = look.eye || zEye;
  const skin = look.skin || zSkin[seed % zSkin.length], cloth = look.cloth || zCloth[(seed * 3 + 1) % zCloth.length], pants = zPants[((seed / 3) | 0) % zPants.length];
  const torso = new THREE.Mesh(zGeo.torso, cloth); torso.position.y = 1.08; torso.rotation.x = 0.15;
  if (look.torso) torso.scale.set(...look.torso);
  g.scale.setScalar(ZTYPES[type].scale);
  const head = new THREE.Mesh(zGeo.head, skin); head.position.set(0, 1.56, 0.06);
  const eyeL = new THREE.Mesh(zGeo.eye, eye); eyeL.position.set(-0.08, 1.6, 0.235);
  const eyeR = new THREE.Mesh(zGeo.eye, eye); eyeR.position.set(0.08, 1.6, 0.235);
  const armL = new THREE.Mesh(zGeo.arm, skin); armL.position.set(-0.32, 1.28, 0.05);
  const armR = new THREE.Mesh(zGeo.arm, skin); armR.position.set(0.32, 1.28, 0.05);
  const legL = new THREE.Mesh(zGeo.leg, pants); legL.position.set(-0.13, 0.78, 0);
  const legR = new THREE.Mesh(zGeo.leg, pants); legR.position.set(0.13, 0.78, 0);
  g.add(torso, head, eyeL, eyeR, armL, armR, legL, legR);
  return { g, head, eyeL, eyeR, armL, armR, legL, legR };
}

let zId = 0;
// win is the window a house zombie heads for; outpost zombies have none and start underground
function newZombie(id, win, x0, z0, type) {
  if (!ZTYPES[type]) type = 'walker';
  const T = ZTYPES[type], y0 = win ? 0 : groundAt(x0, z0) - 1.9 * T.scale;
  const z = {
    ...makeZombieModel(id, type), id, win, type, scale: T.scale, reach: T.reach, dmg: T.dmg, x: x0, z: z0, y: y0,
    hp: T.hp, maxHp: T.hp, runner: type === 'runner', speed: rand(T.speed[0], T.speed[1]),
    state: win ? 'approach' : 'rise', riseT: 0, anim: rand(0, 6), face: 0, boardT: 0, climbT: 0, atkCd: 0, windup: -1, losT: 0, hasLos: false,
    dead: false, deadT: 0, groanT: rand(2, 8), tgt: null, retargetT: 0, moving: false,
    px: x0, pz: z0, py: y0, tx: x0, tz: z0, ty: y0, lerpT: 1, // where the host says it is (only used when you joined someone's game)
  };
  z.g.position.set(x0, y0, z0); scene.add(z.g); zombies.push(z);
  return z;
}
function spawnHouseZombie() {
  const win = pick(windows), out = rand(13, 20), lat = rand(-6, 6);
  return newZombie(++zId, win, win.outer.x - win.ix * out + win.iz * lat, win.outer.z - win.iz * out + win.ix * lat, Math.random() < runnerShareForRound(run.round) ? 'runner' : 'walker');
}
// Outpost zombies come up out of the ground anywhere on the field, but never right next to a player.
// `near` puts one beside another zombie (crawler packs).
const tmpS = { x: 0, z: 0 };
function spawnHillsZombie(type, near) {
  const list = survivors();
  for (let i = 0; i < 14; i++) {
    if (near) { tmpS.x = near.x + rand(-3, 3); tmpS.z = near.z + rand(-3, 3); }
    else { const a = rand(0, Math.PI * 2), r = rand(22, HILLS_R - 4); tmpS.x = Math.cos(a) * r; tmpS.z = Math.sin(a) * r; }
    if (list.every(t => Math.hypot(t.x - tmpS.x, t.z - tmpS.z) > 15)) break;
  }
  collideHills(tmpS, 0.6);
  const z = newZombie(++zId, null, tmpS.x, tmpS.z, type);
  if (type === 'brute') z.hp = z.maxHp = bossHp(Math.max(BOSS_EVERY, run.round), teamSize());
  return z;
}
function spawnZombie(type) { return mode === 'hills' ? spawnHillsZombie(type || 'walker') : spawnHouseZombie(); }
// the zombies a round sends, one call at a time; returns how many it put on the field
function spawnForRound() {
  if (mode !== 'hills') { spawnHouseZombie(); return 1; }
  const r = run.round;
  if (run.bossLeft > 0) { run.bossLeft--; spawnHillsZombie('brute'); return 1; }
  const roll = Math.random(), pe = exploderShare(r), pc = crawlerShare(r);
  if (roll < pe) { spawnHillsZombie('exploder'); return 1; }
  if (roll < pe + pc) { // crawlers come as a pack
    const n = Math.max(1, Math.min(run.toSpawn, 3 + ((Math.random() * 3) | 0))), first = spawnHillsZombie('crawler');
    for (let i = 1; i < n; i++) spawnHillsZombie('crawler', first);
    return n;
  }
  spawnHillsZombie(Math.random() < runnerShareForRound(r) ? 'runner' : 'walker');
  return 1;
}

// what a kill looks like: the body drops, a headshot takes the head off, and an exploder goes up in flames
function killZombieFx(z, head) {
  z.dead = true; z.deadT = 0;
  if (z.type === 'exploder') { z.g.visible = false; boomFx(z.x, z.y + 1, z.z); return; }
  if (head) {
    z.head.visible = z.eyeL.visible = z.eyeR.visible = false;
    vB.set(z.x, z.y + 1.57 * z.scale, z.z); burst(vB, 'blood', 14);
  }
}
// an exploder went off: everything close by gets hurt, zombies included (the host decides this)
function explode(z) {
  const R = EXPLOSION.radius, fall = d => 1 - d / (R * 1.25);
  for (const t of survivors().slice()) { const d = Math.hypot(t.x - z.x, t.z - z.z); if (d < R) hurtSurvivor(t, Math.round(EXPLOSION.playerDmg * fall(d))); }
  for (const o of zombies.slice()) { if (o.dead) continue; const d = Math.hypot(o.x - z.x, o.z - z.z); if (d < R) hostDamage(o, EXPLOSION.zombieDmg * fall(d), false); }
}
const dropAt = (kind, x, z) => { tmpS.x = x; tmpS.z = z; if (mode === 'hills') collideHills(tmpS, 0.4); spawnPickup(kind, tmpS.x, tmpS.z); };
// Damage dealt by this player. Returns true when it kills.
function damageZombie(z, dmg, head) {
  if (z.dead) return false;
  if (net.mode === 'client') {
    // the host owns the zombies: report the hit, and show the kill right away instead of waiting for the answer
    z.hp -= dmg; net.hitQ.push(z.id, dmg, head ? 1 : 0);
    if (z.hp > 0) return false;
    killZombieFx(z, head); net.deadIds.add(z.id);
  } else if (!hostDamage(z, dmg, head)) return false;
  run.kills++;
  if (head) { run.headshots++; player.money += HEADSHOT_BONUS; }
  return true;
}
// The zombie's real health (your own game, or the game you host). Returns true when it kills.
function hostDamage(z, dmg, head) {
  if (z.dead) return false;
  z.hp -= dmg;
  if (z.hp > 0) return false;
  killZombieFx(z, head);
  if (z.win && z.win.climber === z) z.win.climber = null;
  if (net.mode) netBroadcast({ t: 'zd', id: z.id, h: head ? 1 : 0 });
  if (z.type === 'brute') { // a boss pays out for the whole team
    for (let i = 0; i < 6; i++) dropAt('money', z.x + rand(-2.2, 2.2), z.z + rand(-2.2, 2.2));
    dropAt('ammo', z.x + rand(-1, 1), z.z + rand(-1, 1));
  } else {
    // drops: outdoor kills at the house land just inside that zombie's window so they can always be collected
    const inside = !z.win || z.state === 'chase';
    const px = inside ? z.x : z.win.inner.x + rand(-0.5, 0.5), pz = inside ? z.z : z.win.inner.z + rand(-0.5, 0.5);
    const luck = z.type === 'crawler' ? 0.4 : 1, roll = Math.random(); // a pack of crawlers should not shower you in cash
    if (roll < DROP.moneyChance * luck) dropAt('money', px, pz);
    else if (roll < (DROP.moneyChance + DROP.ammoChance) * luck) dropAt('ammo', px, pz);
  }
  if (z.type === 'exploder') explode(z);
  return true;
}

// a zombie goes after whoever is the shortest walk away
function pickTarget(z, list) {
  let best = null, bd = Infinity;
  for (const t of list) {
    let d = Math.hypot(t.x - z.x, t.z - z.z);
    if (mode === 'house' && z.state === 'chase') { const f = flowAt(t, cellOf(z.x), cellOf(z.z)); if (f >= 0) d = f * CELL + d * 0.01; }
    if (d < bd) { bd = d; best = t; }
  }
  return best;
}
function hurtSurvivor(t, dmg) { if (t === player) hurtPlayer(dmg); else if (t.conn) netSend(t.conn, { t: 'hurt', d: dmg }); }

// a dead zombie falls over and sinks into the floor; true once it is gone
function updateCorpse(z, dt) {
  z.deadT += dt;
  z.g.rotation.x = -Math.min(1, z.deadT / 0.35) * Math.PI / 2;
  if (z.deadT > 1.6) z.g.position.y = z.y - (z.deadT - 1.6) * 0.5;
  if (z.deadT <= 2.6) return false;
  scene.remove(z.g); net.zmap.delete(z.id);
  return true;
}
function animateZombie(z, dt, moving) {
  let dr = z.face - z.g.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr));
  z.g.rotation.y += dr * Math.min(1, dt * 10);
  z.g.position.set(z.x, z.y, z.z);
  const sw = Math.sin(z.anim) * (moving ? 0.7 : 0.1);
  z.legL.rotation.x = sw; z.legR.rotation.x = -sw;
  const raise = z.windup >= 0 || z.state === 'rise' ? -1.1 : z.state === 'breach' && z.win && z.win.boards > 0 ? -0.5 + Math.sin(performance.now() / 120 + z.anim) * 0.4 : (z.runner || z.type === 'crawler' ? -0.25 : 0);
  z.armL.rotation.x = raise + sw * 0.15; z.armR.rotation.x = raise - sw * 0.15;
  z.g.rotation.z = Math.sin(z.anim * 0.5) * 0.06;
  // an exploder swells and flickers for a moment before it goes off: your cue to back away
  if (z.type === 'exploder') z.g.scale.setScalar(z.scale * (z.windup >= 0 ? 1.28 + Math.sin(performance.now() / 35) * 0.08 : 1));

  z.groanT -= dt;
  if (z.groanT <= 0) {
    z.groanT = rand(4, 11);
    const ear = inRun() ? camera.position : player, d = Math.hypot(ear.x - z.x, ear.z - z.z);
    if (d < 22) sfx.groan(clamp(1.3 - d / 22, 0.15, 1));
  }
}
// In someone else's game the host moves the zombies; here they only glide to where the host last said they were.
function updateZombiesClient(dt) {
  for (let i = zombies.length - 1; i >= 0; i--) {
    const z = zombies[i];
    if (z.dead) { if (updateCorpse(z, dt)) zombies.splice(i, 1); continue; }
    z.lerpT = Math.min(1, z.lerpT + dt * SNAP_HZ * 0.85);
    z.x = z.px + (z.tx - z.px) * z.lerpT; z.z = z.pz + (z.tz - z.pz) * z.lerpT; z.y = z.py + (z.ty - z.py) * z.lerpT;
    if (z.moving) z.anim += dt * z.speed * 3.2;
    animateZombie(z, dt, z.moving);
  }
}

const tmpP = { x: 0, z: 0 };
let zFrame = 0;
function updateZombies(dt) {
  if (net.mode === 'client') { updateZombiesClient(dt); return; }
  zFrame++;
  const targets = survivors();
  for (let i = zombies.length - 1; i >= 0; i--) {
    const z = zombies[i];
    if (z.dead) { if (updateCorpse(z, dt)) zombies.splice(i, 1); continue; }
    z.retargetT -= dt;
    if (z.retargetT <= 0 || !z.tgt || z.tgt.dead || z.tgt.gone) { z.retargetT = rand(0.4, 0.8); z.tgt = pickTarget(z, targets); }
    const T = z.tgt || player; // nobody left standing: shamble to where this player fell
    let mvx = 0, mvz = 0, moving = false;
    const pdx = T.x - z.x, pdz = T.z - z.z, pd = Math.hypot(pdx, pdz);

    if (z.state === 'rise') { // outpost: claw up out of the ground
      z.riseT += dt / (0.8 + 0.5 * z.scale);
      z.y = hillsHeight(z.x, z.z) - (1 - Math.min(1, z.riseT)) * 1.9 * z.scale;
      if (pd > 0.01) z.face = Math.atan2(pdx, pdz);
      if (z.riseT >= 1) z.state = 'chase';
    } else if (z.state === 'approach') {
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
      if (mode === 'hills') z.hasLos = true; // open ground: walk straight at them
      else if ((z.losT -= dt) <= 0) {
        z.losT = rand(0.2, 0.35);
        z.hasLos = pd < 0.01 || rayWall(z.x, 1.0, z.z, pdx / pd, 0, pdz / pd, pd) >= pd - 0.01;
      }
      let tx = T.x, tz = T.z;
      if (!z.hasLos && pd > 1.5) {
        const c = cellOf(z.x), r = cellOf(z.z), here = flowAt(T, c, r);
        if (here > 0) {
          let best = here, bc = c, br = r;
          for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
            if (dc && dr && (isSolid(c + dc, r) || isSolid(c, r + dr))) continue;
            const f = flowAt(T, c + dc, r + dr);
            if (f >= 0 && f < best) { best = f; bc = c + dc; br = r + dr; }
          }
          tx = cellCenter(bc); tz = cellCenter(br);
        }
      }
      const dx = tx - z.x, dz = tz - z.z, d = Math.hypot(dx, dz);
      if (pd > 0.95 * z.reach && d > 0.01 && z.windup < 0) { mvx = dx / d; mvz = dz / d; moving = true; }
      else if (pd > 0.01) z.face = Math.atan2(pdx, pdz);
      // attack (an exploder lights its fuse instead)
      z.atkCd -= dt;
      if (z.windup < 0 && z.atkCd <= 0) {
        if (z.type === 'exploder') { if (pd < 2) z.windup = 0.55; }
        else if (pd < 1.3 * z.reach) z.windup = 0.35;
      }
    }

    if (z.windup >= 0) {
      z.windup -= dt;
      if (z.windup < 0 && z.state === 'chase') {
        if (z.type === 'exploder') { hostDamage(z, 1e6, false); continue; }
        z.atkCd = 0.9; if (pd < 1.7 * z.reach) hurtSurvivor(T, z.dmg);
      }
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
        const gap = 0.35 * (z.scale + o.scale); // bigger zombies need more room
        if (d2 < gap * gap && d2 > 1e-6) { const d = Math.sqrt(d2), p = (gap - d) / d * 0.5; z.x += dx * p; z.z += dz * p; o.x -= dx * p; o.z -= dz * p; }
      }
    }
    if (z.state === 'chase') {
      const keep = 0.7 * z.reach;
      if (pd < keep && pd > 1e-4) { z.x = T.x - pdx / pd * keep; z.z = T.z - pdz / pd * keep; }
      tmpP.x = z.x; tmpP.z = z.z; collideCircle(tmpP, ZOMBIE_R * z.scale); z.x = tmpP.x; z.z = tmpP.z;
      if (mode === 'hills') z.y = hillsHeight(z.x, z.z);
    }

    z.moving = moving;
    animateZombie(z, dt, moving);
  }
}

function setBoards(win, n) {
  win.boards = clamp(n, 0, MAX_BOARDS);
  win.meshes.forEach((m, i) => { m.visible = i < win.boards; });
}

// ray vs one zombie: returns { t, head } or null
function rayZombie(ox, oy, oz, dx, dy, dz, z) {
  let best = null;
  const s = z.scale; // a brute is a big target, a crawler a small one
  { // head (sphere)
    const cx = ox - z.x, cy = oy - (z.y + 1.57 * s), cz = oz - z.z;
    const b = cx * dx + cy * dy + cz * dz, c = cx * cx + cy * cy + cz * cz - 0.26 * 0.26 * s * s, disc = b * b - c;
    if (disc >= 0) { const t = -b - Math.sqrt(disc); if (t > 0) best = { t, head: true }; }
  }
  { // body (upright cylinder)
    const a = dx * dx + dz * dz;
    if (a > 1e-8) {
      const cx = ox - z.x, cz = oz - z.z, b = cx * dx + cz * dz, c = cx * cx + cz * cz - 0.36 * 0.36 * s * s, disc = b * b - a * c;
      if (disc >= 0) {
        const t = (-b - Math.sqrt(disc)) / a, y = oy + dy * t - z.y;
        if (t > 0 && y >= 0 && y <= 1.4 * s && (!best || t < best.t)) best = { t, head: false };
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
let pkId = 0;
function addPickup(id, kind, x, z, life, amount) {
  const mesh = new THREE.Mesh(pkGeo[kind], pkMat[kind]);
  const gy = groundAt(x, z);
  mesh.position.set(x, gy + 0.5, z); scene.add(mesh);
  pickups.push({ id, kind, x, z, gy, mesh, life, amount });
}
function removePickup(i) { scene.remove(pickups[i].mesh); pickups.splice(i, 1); }
function spawnPickup(kind, x, z) {
  if (pickups.length >= 60) removePickup(0); // a big team fight should not carpet the floor
  addPickup(++pkId, kind, x, z, DROP.life, kind === 'money' ? Math.round(rand(DROP.moneyMin, DROP.moneyMax) / 5) * 5 : 0);
}
// this player walked over a pickup
function collectPickup(kind, amount) {
  if (!run) return;
  if (kind === 'money') { player.money += amount; toast('+$' + amount); }
  else {
    for (const s of ['primary', 'secondary']) { const w = run.guns[s]; w.reserve = Math.min(w.def.reserve, w.reserve + Math.max(w.def.mag * 2, Math.round(w.def.reserve * 0.3))); }
    toast('+ AMMO', '#e8c33c');
  }
  sfx.pickup();
}
function updatePickups(dt) {
  const mine = net.mode !== 'client', list = mine ? survivors() : null;
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i]; p.life -= dt;
    p.mesh.rotation.y += dt * 2.5; p.mesh.position.y = p.gy + 0.5 + Math.sin(p.life * 3) * 0.1;
    p.mesh.visible = p.life > 5 || Math.floor(p.life * 6) % 2 === 0;
    if (!mine) continue; // in someone else's game the host says who took it and when it is gone
    let taker = null;
    for (const t of list) if (Math.hypot(p.x - t.x, p.z - t.z) < 1.3) { taker = t; break; }
    if (taker === player) collectPickup(p.kind, p.amount);
    else if (taker) netSend(taker.conn, { t: 'got', k: p.kind, a: p.amount });
    if (taker || p.life <= 0) removePickup(i);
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
const bitMat = { blood: new THREE.MeshBasicMaterial({ color: 0x8e1410 }), dust: new THREE.MeshBasicMaterial({ color: 0x9a9388 }), fire: new THREE.MeshBasicMaterial({ color: 0xff9a3a }) };
const bits = [];
for (let i = 0; i < 120; i++) { const m = new THREE.Mesh(bitGeo, bitMat.blood); m.visible = false; scene.add(m); bits.push({ m, life: 0, vx: 0, vy: 0, vz: 0 }); }
let bitI = 0;
function burst(p, kind, n, force = 1) {
  for (let i = 0; i < n; i++) {
    const b = bits[bitI = (bitI + 1) % bits.length];
    b.m.material = bitMat[kind]; b.m.position.copy(p); b.m.visible = true; b.life = rand(0.25, 0.55);
    b.vx = rand(-2, 2) * force; b.vy = rand(0.5, 3) * force; b.vz = rand(-2, 2) * force;
  }
}
// an exploder going off: a fireball, flying bits, a bang, and a shake if you are close
const BOOM_TIME = 0.32, booms = [], vC = new THREE.Vector3();
{
  const geo = new THREE.SphereGeometry(1, 12, 8);
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffb04a, transparent: true, opacity: 0.8, depthWrite: false, fog: false }));
    m.visible = false; scene.add(m); booms.push({ m, life: 0 });
  }
}
let boomI = 0;
function boomFx(x, y, z) {
  const b = booms[boomI = (boomI + 1) % booms.length];
  b.m.position.set(x, y, z); b.m.visible = true; b.life = BOOM_TIME;
  vC.set(x, y, z); burst(vC, 'fire', 22, 2.4); burst(vC, 'blood', 8, 1.5);
  const d = Math.hypot(x - camera.position.x, z - camera.position.z);
  sfx.boom(clamp(1.2 - d / 30, 0.1, 1));
  if (d < 9 && inRun()) player.shake = Math.max(player.shake, 0.3 * (1 - d / 9));
}
function updateEffects(dt) {
  for (const t of tracers) if (t.life > 0 && (t.life -= dt) <= 0) t.m.visible = false;
  for (const b of bits) if (b.life > 0) {
    b.life -= dt; b.vy -= 9.8 * dt;
    const p = b.m.position;
    p.x += b.vx * dt; p.z += b.vz * dt; p.y = Math.max(groundAt(p.x, p.z) + 0.03, p.y + b.vy * dt);
    if (b.life <= 0) b.m.visible = false;
  }
  for (const b of booms) if (b.life > 0) {
    b.life -= dt;
    const k = 1 - Math.max(0, b.life) / BOOM_TIME;
    b.m.scale.setScalar(0.4 + Math.sqrt(k) * EXPLOSION.radius * 0.8); b.m.material.opacity = 0.8 * (1 - k);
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
  const fx = net.mode ? [] : null; // where each bullet ended, so teammates see the shot too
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
    const dust = tEnd === tW && tW < 90;
    if (dust) burst(vB, 'dust', 2);
    if (ads < 0.5 || tEnd > 6) addTracer(vA, vB); // no streak across the sights for close targets
    if (fx) fx.push(r2(vB.x), r2(vB.y), r2(vB.z), dust ? 1 : tEnd !== tW ? 2 : 0);
  }
  if (fx) netShot(w.id, fx);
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
    if (d > def.range + 0.36 * (z.scale - 1)) continue; // reach is measured to the edge of the body
    const fl = Math.hypot(fwd.x, fwd.z) || 1, dot = d < 0.01 ? 1 : (dx * fwd.x + dz * fwd.z) / (d * fl);
    if (dot < 0.72) continue;
    if (d > 0.3) { // something solid in the way?
      if (mode === 'house') { if (rayWall(o.x, 1.5, o.z, dx / d, 0, dz / d, d) < d - 0.4) continue; }
      else { const dy = z.y + z.scale - o.y, d3 = Math.hypot(d, dy); if (rayWall(o.x, o.y, o.z, dx / d3, dy / d3, dz / d3, d3) < d3 - 0.6) continue; }
    }
    cands.push({ z, d });
  }
  cands.sort((a, b) => a.d - b.d);
  let killAny = false;
  for (let i = 0; i < Math.min(def.cleave, cands.length); i++) {
    const z = cands[i].z; vB.set(z.x, z.y + 1.3 * z.scale, z.z); burst(vB, 'blood', 6);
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
  if (!inRun() || player.dead) return;
  player.hp -= dmg; player.hurtFlash = 1; player.shake = 0.25; sfx.hurt();
  if (player.hp <= 0) { player.hp = 0; if (net.mode) goDown(); else endRun(); }
}
// ---- multiplayer: dying does not end the run. You watch a teammate until the round is cleared. ----
function mySpawn() {
  if (!net.mode) return spawnPoint;
  // spread the team around the start so nobody appears inside a friend
  const ids = [net.id, ...net.players.keys()].sort((a, b) => a - b), a = ids.indexOf(net.id) / ids.length * Math.PI * 2;
  return { x: spawnPoint.x + Math.cos(a) * 0.9, z: spawnPoint.z + Math.sin(a) * 0.9 };
}
function goDown() {
  player.dead = true; player.hp = 0; mouseDown = false; adsWant = false; ads = 0; benchOpen = false;
  vmRoot.visible = false; net.spec = null; net.meT = 0;
  banner('YOU ARE DOWN', 'A teammate can pay to revive you at the workbench between rounds');
}
function revivePlayer() {
  const s = mySpawn();
  Object.assign(player, { dead: false, hp: 100, x: s.x, z: s.z, gy: groundAt(s.x, s.z), y: 0, vy: 0, vx: 0, vz: 0, recoil: 0, shake: 0 });
  vmRoot.visible = true; net.spec = null; net.meT = 0;
  toast('BACK IN THE FIGHT');
}
function nextSpectate() {
  const alive = [...net.players.values()].filter(rp => !rp.dead);
  if (alive.length) net.spec = alive[(alive.indexOf(net.spec) + 1) % alive.length];
}
function updateSpectate(dt) {
  ads = 0; player.recoil = 0; player.shake = 0;
  player.hurtFlash = Math.max(0, player.hurtFlash - dt * 1.6);
  if (Math.abs(save.fov - camera.fov) > 0.01) { camera.fov = save.fov; camera.updateProjectionMatrix(); }
  if (!net.spec || net.spec.dead || net.spec.gone) { net.spec = null; nextSpectate(); }
  const t = net.spec;
  if (t) { camera.position.set(t.x, EYE + t.y, t.z); camera.rotation.set(clamp(t.pitch, -1.5, 1.5), t.yaw, 0); }
  else { camera.position.set(player.x, player.gy + 2.7, player.z); camera.rotation.set(-1.2, player.yaw, 0); } // nobody left to watch
  camera.updateMatrixWorld();
  setPrompt(t ? `You are down. Watching <b>${esc(t.name)}</b>${net.players.size > 1 ? ' (click to switch)' : ''}` : 'You are down');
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
  player.gy = groundAt(player.x, player.z); // feet follow the hills; player.y is only the height of a jump
  const sp = Math.hypot(player.vx, player.vz);
  if (player.y > 0 || player.vy > 0) {
    player.vy -= GRAVITY * dt; player.y += player.vy * dt;
    if (player.y <= 0) { player.y = 0; player.vy = 0; }
  } else player.bob += dt * sp * 2.6;
  player.recoil = Math.max(0, player.recoil - dt * 0.5 - player.recoil * dt * 6);
  player.shake = Math.max(0, player.shake - dt);
  player.hurtFlash = Math.max(0, player.hurtFlash - dt * 1.6);
  const sh = player.shake * 0.12;
  camera.position.set(player.x + rand(-sh, sh), EYE + player.gy + player.y + Math.sin(player.bob) * 0.035 * Math.min(1, sp / 4) + rand(-sh, sh), player.z);
  camera.rotation.set(clamp(player.pitch + player.recoil, -1.5, 1.5), player.yaw, 0);
  camera.updateMatrixWorld();
}

// ============================================================
//  Interaction: barriers, ammo crate, health station, workbench
// ============================================================
// ---- workbench: between rounds, money buys weapon upgrades and brings downed teammates back ----
let benchOpen = false;
const downedMates = () => [...net.players.values()].filter(rp => rp.dead);
function buyUpgrade(slot) {
  const melee = slot === 'melee', id = melee ? run.melee.id : run.guns[slot].id, lv = run.up[id] || 0;
  if (lv >= MAX_UPGRADE) { sfx.deny(); return; }
  const cost = upgradeCost(id, lv);
  if (player.money < cost) { sfx.deny(); toast('NOT ENOUGH MONEY', '#c8372d'); return; }
  player.money -= cost; run.up[id] = lv + 1;
  const def = weaponStats(id, lv + 1);
  if (melee) run.melee = { id, ...def };
  else { const w = run.guns[slot]; w.mag += def.mag - w.def.mag; w.reserve += def.reserve - w.def.reserve; w.def = def; } // the extra rounds come with it
  sfx.buy(); toast(def.name + '  LEVEL ' + (lv + 1), '#e8b93c');
}
function buyRevive(i) {
  const rp = downedMates()[i]; if (!rp) return;
  const cost = reviveCost(run.round);
  if (player.money < cost) { sfx.deny(); toast('NOT ENOUGH MONEY', '#c8372d'); return; }
  player.money -= cost; sfx.buy(); toast('REVIVING ' + rp.name.toUpperCase(), '#e8b93c');
  if (net.mode === 'host') hostRevive(rp.id, null); else netSend(net.host, { t: 'revive', id: rp.id });
}
// host: put a downed player back on their feet, or hand the money back if that is no longer possible
function hostRevive(id, payer) {
  const rp = net.players.get(id);
  let ok = run.breakT > 0;
  if (ok && id === net.id) { ok = player.dead; if (ok) revivePlayer(); }
  else if (ok) { ok = !!rp && rp.dead; if (ok) { rp.dead = false; rp.upAt = performance.now(); netSend(rp.conn, { t: 'up' }); } }
  if (ok) return;
  if (payer) netSend(payer.conn, { t: 'refund', a: reviveCost(run.round) }); else player.money += reviveCost(run.round);
}
function renderBench() {
  const el = $('bench');
  if (!benchOpen) { if (!el.hidden) el.hidden = true; return; }
  const row = (key, name, detail, cost, max) => `<div class="row"><kbd>${key}</kbd><span class="nm">${name}</span><span class="dt">${detail}</span><b class="${max ? 'max' : player.money >= cost ? 'cost' : 'no'}">${max ? 'MAX' : '$' + cost}</b></div>`;
  let html = `<div class="title">WORKBENCH <small>next round in ${Math.ceil(run.breakT)}s</small></div>`;
  SLOTS.forEach((slot, i) => {
    const melee = slot === 'melee', id = melee ? run.melee.id : run.guns[slot].id, lv = run.up[id] || 0, max = lv >= MAX_UPGRADE;
    html += row(i + 1, `${esc(WEAPONS[id].name)} <i>${'★'.repeat(lv)}${'☆'.repeat(MAX_UPGRADE - lv)}</i>`,
      max ? 'fully upgraded' : melee ? '+15% damage, more reach, faster swings' : '+15% damage, +10% ammo, faster reload', max ? 0 : upgradeCost(id, lv), max);
  });
  downedMates().slice(0, 5).forEach((rp, i) => { html += row(i + 4, 'Revive ' + esc(rp.name), 'back on their feet at the start', reviveCost(run.round), false); });
  html += '<div class="foot">Press the number to buy &nbsp;·&nbsp; <kbd>F</kbd> close</div>';
  if (hudCache.bench !== html) { hudCache.bench = html; el.innerHTML = html; }
  el.hidden = false;
}

let promptHtml = '';
function setPrompt(html) { if (html !== promptHtml) { promptHtml = html; $('prompt').innerHTML = html; } }
function updateInteract(dt) {
  let html = '';
  let station = null;
  for (const s of stations) if (Math.hypot(s.x - player.x, s.z - player.z) < 2.3) station = s;
  const atBench = !!station && station.kind === 'bench', onBreak = run.breakT > 0;
  if (!atBench || !onBreak) benchOpen = false;
  if (atBench) {
    if (!onBreak) html = 'The workbench opens when the round is cleared';
    else { if (keys._fTap) benchOpen = !benchOpen; if (!benchOpen) html = 'Press <kbd>F</kbd> to use the workbench'; }
  } else if (station) {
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
  } else if (mode === 'house') {
    let win = null, best = 2.4;
    for (const w of windows) { const d = Math.hypot(w.inner.x - player.x, w.inner.z - player.z); if (d < best && w.boards < MAX_BOARDS) { best = d; win = w; } }
    if (win) {
      const can = player.money >= COST.board;
      html = `Hold <kbd>F</kbd> to repair barrier <span class="${can ? 'cost' : 'no'}">$${COST.board} / board</span>`;
      if (keys.KeyF) {
        if (!can) { if (keys._fTap) sfx.deny(); }
        else if ((win.repairT += dt) >= REPAIR_TIME) {
          win.repairT = 0; player.money -= COST.board;
          if (net.mode === 'client') netSend(net.host, { t: 'repair', w: windows.indexOf(win) }); // the host nails it on
          else { setBoards(win, win.boards + 1); sfx.boardFix(); }
        }
      } else win.repairT = 0;
    }
  }
  keys._fTap = false;
  // a game started by the host cannot grab the mouse by itself: the browser wants a click first
  if (!html && state === 'playing' && document.pointerLockElement !== canvas) html = 'Click to aim';
  setPrompt(html);
}

// ============================================================
//  Rounds
// ============================================================
function startRound(n) {
  run.bossLeft = mode === 'hills' ? bossCount(n) : 0;
  run.toSpawn = teamZombies(n, teamSize()) + run.bossLeft; run.spawnT = 2; run.breakT = 0;
  if (net.mode) netBroadcast({ t: 'round', n, c: run.toSpawn, b: run.bossLeft });
  roundIntro(n, run.toSpawn, run.bossLeft);
}
// what every player sees and hears when a round begins
function roundIntro(n, count, bosses) {
  run.round = n; run.breakT = 0; benchOpen = false;
  let sub = n === 1 ? (mode === 'hills' ? 'They are coming out of the ground' : 'They are coming through the windows') : count + ' zombies';
  if (bosses) { sub = bosses > 1 ? bosses + ' BRUTES are coming' : 'A BRUTE is coming'; sfx.brute(); }
  if (n > save.best[mode]) { save.best[mode] = n; storeSave(); }
  banner('ROUND ' + n, sub);
  sfx.round();
}
function roundCleared(n) {
  const sec = BREAK_TIME + ' seconds: ';
  banner('ROUND ' + n + ' CLEARED', sec + (mode === 'house' ? 'fix the barriers, visit the workbench' : 'restock and visit the workbench'));
  sfx.cleared();
}
function updateRounds(dt) {
  if (run.breakT > 0) { if ((run.breakT -= dt) <= 0) startRound(run.round + 1); return; }
  let alive = 0; for (const z of zombies) if (!z.dead) alive++;
  run.alive = alive;
  if (run.toSpawn > 0) {
    run.spawnT -= dt;
    const k = teamSize();
    if (run.spawnT <= 0 && alive < teamMaxAlive(run.round, k)) { run.toSpawn -= spawnForRound(); run.spawnT = teamSpawnDelay(run.round, k) * rand(0.7, 1.3); }
  } else if (alive === 0) {
    run.breakT = BREAK_TIME; roundCleared(run.round);
    if (net.mode) netBroadcast({ t: 'cleared', n: run.round });
  }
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
  const left = run.toSpawn + (run.alive || 0);
  setText('hudLeft', run.breakT > 0 ? 'Next round in ' + Math.ceil(run.breakT) + 's' : left + (left === 1 ? ' zombie left' : ' zombies left'));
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
  // health of the brutes on the field, as one bar
  let bossHpNow = 0, bossHpMax = 0;
  for (const z of zombies) if (z.type === 'brute' && !z.dead) { bossHpNow += Math.max(0, z.hp); bossHpMax += z.maxHp; }
  const bar = $('bossBar');
  if (bossHpMax > 0) { bar.hidden = false; $('bossFill').style.width = (bossHpNow / bossHpMax * 100).toFixed(1) + '%'; }
  else if (!bar.hidden) bar.hidden = true;
  renderBench();
  updateTeamHud(dt);
}
// top-right list of teammates with their health (multiplayer only)
function updateTeamHud(dt) {
  const el = $('hudTeam');
  if (!net.mode) { if (!el.hidden) el.hidden = true; return; }
  if ((net.teamT -= dt) > 0) return;
  net.teamT = 0.25;
  let html = `<div class="room">ROOM <b>${esc(net.code)}</b></div>`;
  for (const rp of net.players.values()) {
    html += `<div class="mate${rp.dead ? ' down' : ''}"><i style="background:${cssColor(rp.id)}"></i><span>${esc(rp.name)}</span><b>${rp.dead ? 'DOWN' : Math.max(0, rp.hp | 0)}</b></div>`;
  }
  if (hudCache.team !== html) { hudCache.team = html; el.innerHTML = html; }
  el.hidden = false;
}

// ============================================================
//  Run lifecycle
// ============================================================
function clearWorld() {
  for (const z of zombies) scene.remove(z.g); zombies.length = 0;
  for (const p of pickups) scene.remove(p.mesh); pickups.length = 0;
  zId = 0; pkId = 0; net.zmap.clear(); net.deadIds.clear(); net.hitQ.length = 0; net.synced = false;
  for (const w of windows) { setBoards(w, MAX_BOARDS); w.climber = null; w.repairT = 0; w.tearT = BOARD_TIME; }
  for (const t of tracers) { t.m.visible = false; t.life = 0; }
  for (const b of bits) { b.m.visible = false; b.life = 0; }
  for (const b of booms) { b.m.visible = false; b.life = 0; }
  benchOpen = false;
}
// PLAY / START / PLAY AGAIN. In a room only the host can start, and that starts it for everyone.
function startRun() {
  if (net.mode === 'client') return;
  if (net.mode === 'host') { net.inGame = true; netBroadcast({ t: 'start', r: 1, m: save.mode }); }
  beginRun(1, save.mode);
}
// first = the round to begin at (always 1, unless you join a game that is already going); m = which map
function beginRun(first, m) {
  initAudio(); setMode(m); clearWorld();
  const sp = mySpawn(), gy = groundAt(spawnPoint.x, spawnPoint.z);
  Object.assign(player, { x: sp.x, z: sp.z, gy: groundAt(sp.x, sp.z), y: 0, vy: 0, vx: 0, vz: 0, yaw: 0, pitch: 0, recoil: 0, hp: 100, money: 0, bob: 0, shake: 0, hurtFlash: 0, dead: false });
  for (const rp of net.players.values()) Object.assign(rp, { dead: false, hp: 100, x: spawnPoint.x, z: spawnPoint.z, tx: spawnPoint.x, tz: spawnPoint.z, y: gy, ty: gy });
  const gun = id => { const def = weaponStats(id); return { id, def, mag: def.mag, reserve: def.reserve }; };
  run = {
    round: 0, kills: 0, headshots: 0, toSpawn: 0, bossLeft: 0, spawnT: 0, breakT: 0, alive: 0,
    up: {}, // upgrade level of each weapon, bought at the workbench during this run
    guns: { primary: gun(save.loadout.primary), secondary: gun(save.loadout.secondary) },
    melee: { id: save.loadout.melee, ...weaponStats(save.loadout.melee) },
    cur: 'primary', fireCd: 0, reloadT: 0, switchT: 0, meleeT: 0, meleeDur: 0.3, meleeHit: true, meleeCd: 0, kickT: 0, flashT: 0,
  };
  player.flowCell = -1; mouseDown = false; adsWant = false; ads = 0;
  for (const k in keys) keys[k] = false;
  $('menu').hidden = true; $('over').hidden = true; $('pause').hidden = true; $('hud').hidden = false;
  vmRoot.visible = true;
  state = 'playing';
  if (net.mode === 'client') run.round = first; // the host announces the round right after
  else startRound(first);
  lockPointer();
}
function endRun() {
  if (!run || state === 'over' || state === 'menu') return;
  state = 'over';
  net.inGame = false;
  for (const rp of net.players.values()) rp.model.g.visible = false;
  $('overTitle').innerHTML = net.mode ? 'GAME <span>OVER</span>' : 'YOU <span>DIED</span>';
  $('overNote').textContent = '';
  const survived = Math.max(0, run.round - 1);
  setTextRaw('overRound', survived); setTextRaw('overRoundLbl', survived === 1 ? 'round' : 'rounds');
  setTextRaw('overKills', run.kills); setTextRaw('overHeads', run.headshots); setTextRaw('overMode', MODES[mode].name);
  benchOpen = false; $('bench').hidden = true; $('bossBar').hidden = true;
  $('hud').hidden = true; $('pause').hidden = true; $('over').hidden = false; vmRoot.visible = false;
  adsWant = false; ads = 0; applySettings();
  if (document.pointerLockElement) document.exitPointerLock();
}
function setTextRaw(id, v) { $(id).textContent = v; }
function toMenu() { clearWorld(); setMode(shownMode()); state = 'menu'; $('over').hidden = true; $('pause').hidden = true; $('hud').hidden = true; $('menu').hidden = false; vmRoot.visible = false; renderMenu(); }

function lockPointer(retry) {
  // Chrome refuses to re-lock for about a second after Esc, so a resume click retries once
  try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => { if (retry === true) setTimeout(() => { if (state === 'paused') lockPointer(false); }, 1300); }); } catch (e) { /* ignore */ }
}
function pauseGame() { state = 'paused'; $('pause').hidden = false; mouseDown = false; adsWant = false; for (const k in keys) keys[k] = false; setPrompt(''); }
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  if (!locked && state === 'playing') pauseGame();
  else if (locked && state === 'paused') { state = 'playing'; $('pause').hidden = true; }
});

// ============================================================
//  Multiplayer: co-op over WebRTC (PeerJS)
//  One player hosts. The host's game runs the zombies, windows, pickups and rounds and sends
//  everyone a snapshot 15 times a second. Each player runs their own movement, guns, money and
//  health, and tells the host where they are and which zombies they hit.
// ============================================================
const ROOM_PREFIX = 'zombie-survivor-room-', CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MAX_PLAYERS = 6, SNAP_HZ = 15, ME_HZ = 20, NET_TIMEOUT = 12000;
const PLAYER_COLORS = [0x4a90e2, 0xe2b03c, 0x5cc46a, 0xc66ad8, 0xe2733c, 0x3cc8c8];
const Z_STATES = ['approach', 'breach', 'climb', 'chase', 'rise'];
const cleanName = s => String(s == null ? '' : s).replace(/[\u0000-\u001f<>&"']/g, '').trim().slice(0, 12);
const myName = () => cleanName(save.name) || 'Player';
const colorOf = id => PLAYER_COLORS[(id - 1) % PLAYER_COLORS.length];
const cssColor = id => '#' + colorOf(id).toString(16).padStart(6, '0');

function netSend(conn, msg) { try { if (conn && conn.open) conn.send(msg); } catch (e) { /* that player is gone */ } }
// host only: tell every other player
function netBroadcast(msg, exceptId) { for (const rp of net.players.values()) if (rp.conn && rp.id !== exceptId) netSend(rp.conn, msg); }
function netShot(wid, ends) {
  if (net.mode === 'host') netBroadcast({ t: 'shot', f: net.id, w: wid, e: ends });
  else netSend(net.host, { t: 'shot', w: wid, e: ends });
}
function mpStatus(msg, bad) { const el = $('mpStatus'); el.textContent = msg || ''; el.classList.toggle('bad', !!bad); }

// ---- the other players, as you see them ----
const gunGeo = new THREE.BoxGeometry(0.07, 0.1, 0.55);
function nameTag(name, id) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = 'bold 34px "Segoe UI", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.85)'; g.strokeText(name, 128, 32);
  g.fillStyle = cssColor(id); g.fillText(name, 128, 32);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function makePlayerModel(id, name) {
  const g = new THREE.Group(); g.rotation.order = 'YXZ';
  const shirt = M(colorOf(id)), skin = M(0xc79a7a), pants = M(0x2a2e38);
  const torso = new THREE.Mesh(zGeo.torso, shirt); torso.position.y = 1.08;
  const head = new THREE.Mesh(zGeo.head, skin); head.position.set(0, 1.58, 0);
  const arms = new THREE.Group(); arms.position.set(0, 1.3, 0.05); // both arms and the gun tilt together when aiming up or down
  const armL = new THREE.Mesh(zGeo.arm, shirt); armL.position.x = -0.3; armL.rotation.y = 0.35;
  const armR = new THREE.Mesh(zGeo.arm, shirt); armR.position.x = 0.3; armR.rotation.y = -0.35;
  const gun = new THREE.Mesh(gunGeo, M(0x1c1d21)); gun.position.z = 0.62;
  arms.add(armL, armR, gun);
  const legL = new THREE.Mesh(zGeo.leg, pants); legL.position.set(-0.13, 0.78, 0);
  const legR = new THREE.Mesh(zGeo.leg, pants); legR.position.set(0.13, 0.78, 0);
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: nameTag(name, id), depthWrite: false, fog: false }));
  tag.position.y = 2.08; tag.scale.set(1.5, 0.375, 1);
  g.add(torso, head, arms, legL, legR, tag);
  g.visible = false; scene.add(g);
  return { g, head, arms, legL, legR, tag };
}
function addRemote(id, name) {
  name = cleanName(name) || 'Player';
  const rp = { id, name, conn: null, x: spawnPoint.x, z: spawnPoint.z, y: 0, yaw: 0, pitch: 0, tx: spawnPoint.x, tz: spawnPoint.z, ty: 0, tyaw: 0, tpitch: 0,
    hp: 100, dead: false, gone: false, anim: 0, lastSeen: performance.now(), model: makePlayerModel(id, name) };
  net.players.set(id, rp);
  return rp;
}
function removeRemote(id) {
  const rp = net.players.get(id); if (!rp) return;
  rp.gone = true; scene.remove(rp.model.g);
  rp.model.tag.material.map.dispose(); rp.model.tag.material.dispose();
  net.players.delete(id);
}
function updateRemotePlayers(dt) {
  const k = Math.min(1, dt * 14);
  for (const rp of net.players.values()) {
    const ox = rp.x, oz = rp.z;
    if (Math.hypot(rp.tx - rp.x, rp.tz - rp.z) > 6) { rp.x = rp.tx; rp.z = rp.tz; } // respawned: do not slide across the map
    rp.x += (rp.tx - rp.x) * k; rp.z += (rp.tz - rp.z) * k; rp.y += (rp.ty - rp.y) * k; rp.pitch += (rp.tpitch - rp.pitch) * k;
    let dy = rp.tyaw - rp.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); rp.yaw += dy * k;
    const sp = Math.min(7, Math.hypot(rp.x - ox, rp.z - oz) / Math.max(dt, 1e-4));
    rp.anim += dt * sp * 2.6;
    const m = rp.model;
    m.g.visible = !rp.dead && !(player.dead && net.spec === rp); // you look through the eyes of whoever you are watching
    m.g.position.set(rp.x, rp.y, rp.z); m.g.rotation.y = rp.yaw + Math.PI;
    m.head.rotation.x = m.arms.rotation.x = -rp.pitch;
    const sw = Math.sin(rp.anim) * Math.min(1, sp / 3) * 0.7;
    m.legL.rotation.x = sw; m.legR.rotation.x = -sw;
  }
}
// a teammate fired: draw their tracers and play the shot, quieter with distance
function remoteShot(m) {
  const rp = net.players.get(m.f), def = WEAPONS[m.w], e = m.e;
  if (!rp || !def || def.slot === 'melee' || !Array.isArray(e) || !inRun()) return;
  const sin = Math.sin(rp.yaw), cos = Math.cos(rp.yaw);
  vA.set(rp.x - sin * 0.6 + cos * 0.18, EYE + rp.y - 0.2, rp.z - cos * 0.6 - sin * 0.18);
  for (let i = 0; i + 3 < e.length && i < 48; i += 4) {
    vB.set(+e[i] || 0, +e[i + 1] || 0, +e[i + 2] || 0);
    if (e[i + 3] === 1) burst(vB, 'dust', 2); else if (e[i + 3] === 2) burst(vB, 'blood', 3);
    addTracer(vA, vB);
  }
  sfx.shot(def, clamp(1 - Math.hypot(rp.x - camera.position.x, rp.z - camera.position.z) / 45, 0.12, 0.7));
}

// ---- rooms ----
function hostRoom() {
  if (!window.Peer) { mpStatus('Could not load the multiplayer library. Check your internet connection and reload the page.', true); return; }
  leaveRoom();
  let code = ''; for (let i = 0; i < 4; i++) code += CODE_CHARS[(Math.random() * CODE_CHARS.length) | 0];
  mpStatus('Creating a room…');
  const peer = new window.Peer(ROOM_PREFIX + code);
  net.peer = peer;
  peer.on('open', () => {
    if (net.peer !== peer) return;
    net.mode = 'host'; net.code = code; net.id = 1; net.nextId = 2;
    mpStatus(''); startTicker(); refreshRoomUi();
  });
  peer.on('connection', conn => { if (net.peer === peer) hostAccept(conn); });
  peer.on('disconnected', () => { if (net.peer === peer && !peer.destroyed) try { peer.reconnect(); } catch (e) { /* friends already in can keep playing */ } });
  peer.on('error', err => {
    if (net.peer !== peer || net.mode) return; // once the room is open, one friend failing to connect is not fatal
    if (err && err.type === 'unavailable-id') { hostRoom(); return; } // that code is taken: roll another
    leaveRoom(); mpStatus('Could not create a room (' + ((err && err.type) || 'error') + '). Check your internet connection.', true);
  });
}
function hostAccept(conn) {
  conn.on('data', m => {
    if (net.mode !== 'host' || !m || typeof m !== 'object') return;
    const rp = conn._rp;
    if (rp) { if (!rp.gone) hostOnMessage(rp, m); }
    else if (m.t === 'hello') hostWelcome(conn, m);
  });
  conn.on('close', () => { if (conn._rp) dropPlayer(conn._rp); });
}
function hostWelcome(conn, m) {
  if (net.players.size + 1 >= MAX_PLAYERS) { netSend(conn, { t: 'bye', m: 'That room is full.' }); setTimeout(() => { try { conn.close(); } catch (e) { /* ignore */ } }, 500); return; }
  const rp = addRemote(net.nextId++, m.name);
  rp.conn = conn; conn._rp = rp;
  netSend(conn, { t: 'welcome', id: rp.id, code: net.code });
  sendRoster();
  if (net.inGame && run && inRun()) { // the game is already going: drop them straight in
    netSend(conn, { t: 'start', r: run.round, m: mode });
    netSend(conn, { t: 'round', n: run.round, c: run.toSpawn + (run.alive || 0), b: 0 });
    toast(rp.name + ' joined');
  }
  refreshRoomUi();
}
function sendRoster() {
  const list = [[net.id, myName()]];
  for (const rp of net.players.values()) list.push([rp.id, rp.name]);
  netBroadcast({ t: 'roster', p: list, m: save.mode }); // m: the map the host has picked
}
function dropPlayer(rp) {
  if (rp.gone) return;
  const conn = rp.conn;
  removeRemote(rp.id);
  try { if (conn) conn.close(); } catch (e) { /* ignore */ }
  if (net.mode !== 'host') return;
  sendRoster(); refreshRoomUi();
  if (inRun()) toast(rp.name + ' left', '#e8c33c');
}
function hostOnMessage(rp, m) {
  rp.lastSeen = performance.now();
  switch (m.t) {
    case 'me': {
      const d = m.d; if (!Array.isArray(d)) break;
      rp.tx = +d[0] || 0; rp.tz = +d[1] || 0; rp.ty = +d[2] || 0; rp.tyaw = +d[3] || 0; rp.tpitch = +d[4] || 0;
      rp.hp = +d[5] || 0;
      rp.dead = !!d[6] && performance.now() - (rp.upAt || 0) > 1500; // just revived: ignore reports sent before they heard about it
      break;
    }
    case 'hit': {
      const h = m.h; if (!run || !Array.isArray(h)) break;
      for (let i = 0; i + 2 < h.length; i += 3) {
        const id = h[i], dmg = +h[i + 1], z = zombies.find(o => o.id === id);
        if (z && dmg > 0 && dmg < 5000) hostDamage(z, dmg, !!h[i + 2]);
      }
      break;
    }
    case 'shot': m.f = rp.id; netBroadcast(m, rp.id); remoteShot(m); break;
    case 'revive': if (run) hostRevive(m.id, rp); break;
    case 'repair': {
      const w = windows[m.w]; if (!w || !run) break;
      if (w.boards < MAX_BOARDS) { setBoards(w, w.boards + 1); sfx.boardFix(); }
      else netSend(rp.conn, { t: 'refund', a: COST.board }); // someone else fixed it first
      break;
    }
  }
}

function joinRoom(raw) {
  if (!window.Peer) { mpStatus('Could not load the multiplayer library. Check your internet connection and reload the page.', true); return; }
  const code = String(raw).toUpperCase().replace(/[^A-Z]/g, '');
  if (code.length !== 4) { mpStatus('Type the 4-letter room code your friend sees.', true); return; }
  leaveRoom();
  mpStatus('Connecting to room ' + code + '…');
  const peer = new window.Peer();
  net.peer = peer;
  const fail = msg => { if (net.peer !== peer) return; leaveRoom(); mpStatus(msg, true); };
  net.joinTimer = setTimeout(() => { if (!net.mode) fail('Could not reach room ' + code + '. Check the code, and that the host still has the game open.'); }, 15000);
  peer.on('open', () => {
    if (net.peer !== peer) return;
    const conn = peer.connect(ROOM_PREFIX + code, { reliable: true, serialization: 'json' });
    conn.on('open', () => { if (net.peer !== peer) return; net.host = conn; net.code = code; net.lastSeen = performance.now(); netSend(conn, { t: 'hello', name: myName() }); });
    conn.on('data', m => { if (net.peer === peer && m && typeof m === 'object') clientOnMessage(m); });
    conn.on('close', () => { if (net.peer === peer) hostLost(net.mode ? 'The host closed the room.' : 'Could not join room ' + code + '.'); });
  });
  peer.on('error', err => {
    if (net.mode) return; // already playing: the game connection itself tells us when it drops
    fail(err && err.type === 'peer-unavailable' ? 'There is no room with the code ' + code + '.' : 'Could not connect (' + ((err && err.type) || 'error') + '). Check your internet connection.');
  });
}
function clientOnMessage(m) {
  net.lastSeen = performance.now();
  switch (m.t) {
    case 'welcome':
      clearTimeout(net.joinTimer);
      net.mode = 'client'; net.id = m.id; if (m.code) net.code = String(m.code);
      mpStatus(''); startTicker(); refreshRoomUi();
      break;
    case 'bye': { const peer = net.peer; leaveRoom(); if (peer) mpStatus(String(m.m || 'The host turned you away.'), true); break; }
    case 'roster': {
      if (!Array.isArray(m.p)) break;
      net.hostMode = MODES[m.m] ? m.m : 'house';
      const ids = new Set();
      for (const [id, name] of m.p) {
        if (id === net.id) continue;
        ids.add(id);
        if (!net.players.has(id)) { const rp = addRemote(id, name); if (inRun()) toast(rp.name + ' joined'); }
      }
      for (const rp of [...net.players.values()]) if (!ids.has(rp.id)) { if (inRun()) toast(rp.name + ' left', '#e8c33c'); removeRemote(rp.id); }
      refreshRoomUi();
      break;
    }
    case 'start': net.inGame = true; beginRun(Math.max(1, m.r | 0), MODES[m.m] ? m.m : 'house'); break;
    case 'round': if (run && inRun()) roundIntro(m.n | 0, m.c | 0, m.b | 0); break;
    case 'up': if (run && inRun() && player.dead) revivePlayer(); break; // a teammate paid to bring you back
    case 'cleared': if (run && inRun()) roundCleared(m.n | 0); break;
    case 's': if (run && inRun()) applySnapshot(m); break;
    case 'zd': { const z = net.zmap.get(m.id); if (z && !z.dead) killZombieFx(z, !!m.h); net.deadIds.add(m.id); break; }
    case 'hurt': hurtPlayer(+m.d || 0); break;
    case 'got': if (inRun()) collectPickup(m.k === 'ammo' ? 'ammo' : 'money', m.a | 0); break;
    case 'refund': player.money += m.a | 0; break;
    case 'shot': remoteShot(m); break;
    case 'over': endRun(); break;
  }
}
// the connection to the host is gone: bank what you earned and go back to playing alone
function hostLost(msg) {
  const wasRun = inRun();
  if (wasRun) endRun();
  leaveRoom(); mpStatus(msg, true);
  if (state === 'over') $('overNote').textContent = msg;
}
function leaveRoom() {
  clearTimeout(net.joinTimer);
  const peer = net.peer;
  net.peer = null; net.host = null; net.mode = null; net.hostMode = null; net.code = ''; net.id = 1; net.inGame = false; net.spec = null; net.hitQ.length = 0;
  for (const id of [...net.players.keys()]) removeRemote(id);
  if (peer) try { peer.destroy(); } catch (e) { /* ignore */ }
  mpStatus(''); refreshRoomUi();
}

// ---- what travels during a run ----
function buildSnapshot() {
  const zs = [];
  for (const z of zombies) {
    if (!z.dead) zs.push(z.id, r2(z.x), r2(z.z), r2(z.y), r2(z.face), Z_STATES.indexOf(z.state), (z.windup >= 0 ? 2 : 0) | (z.moving ? 4 : 0), windows.indexOf(z.win), Math.ceil(z.hp), ZTYPE_IDS.indexOf(z.type));
  }
  const ps = [[net.id, r2(player.x), r2(player.z), r2(player.gy + player.y), r2(player.yaw), r2(player.pitch + player.recoil), Math.ceil(player.hp), player.dead ? 1 : 0]];
  for (const rp of net.players.values()) ps.push([rp.id, r2(rp.tx), r2(rp.tz), r2(rp.ty), r2(rp.tyaw), r2(rp.tpitch), rp.hp, rp.dead ? 1 : 0]);
  const ks = [];
  for (const p of pickups) ks.push(p.id, p.kind === 'ammo' ? 1 : 0, r2(p.x), r2(p.z), r2(p.life));
  return { t: 's', l: run.toSpawn + (run.alive || 0), b: Math.ceil(Math.max(0, run.breakT)), w: mode === 'house' ? windows.map(w => w.boards) : [], z: zs, p: ps, k: ks };
}
function applySnapshot(s) {
  if (!Array.isArray(s.z) || !Array.isArray(s.w) || !Array.isArray(s.p) || !Array.isArray(s.k)) return;
  run.toSpawn = s.l | 0; run.alive = 0; run.breakT = s.b | 0;
  for (let i = 0; i < windows.length && i < s.w.length; i++) {
    const w = windows[i], n = s.w[i] | 0;
    if (n === w.boards) continue;
    if (net.synced) { if (n < w.boards) sfx.boardBreak(); else sfx.boardFix(); }
    setBoards(w, n);
  }
  net.synced = true;
  // zombies
  const seen = net.seen, a = s.z; seen.clear();
  for (let i = 0; i + 9 < a.length; i += 10) {
    const id = a[i], flags = a[i + 6]; seen.add(id);
    let z = net.zmap.get(id);
    if (!z) {
      if (net.deadIds.has(id)) continue; // already shot on this screen; the host just has not heard yet
      z = newZombie(id, windows[a[i + 7]] || null, a[i + 1], a[i + 2], ZTYPE_IDS[a[i + 9]]);
      z.face = z.g.rotation.y = a[i + 4]; z.y = z.py = a[i + 3]; z.hp = z.maxHp = a[i + 8]; net.zmap.set(id, z);
    }
    if (z.dead) continue;
    z.px = z.x; z.pz = z.z; z.py = z.y; z.tx = a[i + 1]; z.tz = a[i + 2]; z.ty = a[i + 3]; z.lerpT = 0;
    z.face = a[i + 4]; z.state = Z_STATES[a[i + 5]] || 'chase';
    z.windup = flags & 2 ? 0.1 : -1; z.moving = !!(flags & 4);
    z.hp = Math.min(z.hp, a[i + 8]); // health only ever goes down, so keep whichever side knows about more damage
  }
  for (const z of zombies) if (!z.dead && !seen.has(z.id)) { killZombieFx(z, false); net.deadIds.add(z.id); }
  // teammates
  for (const e of s.p) {
    const rp = net.players.get(e[0]); if (!rp) continue;
    rp.tx = e[1]; rp.tz = e[2]; rp.ty = e[3]; rp.tyaw = e[4]; rp.tpitch = e[5]; rp.hp = e[6]; rp.dead = !!e[7];
  }
  // pickups
  const k = s.k; seen.clear();
  for (let i = 0; i + 4 < k.length; i += 5) {
    const id = k[i]; seen.add(id);
    const p = pickups.find(o => o.id === id);
    if (p) p.life = k[i + 4]; else addPickup(id, k[i + 1] ? 'ammo' : 'money', k[i + 2], k[i + 3], k[i + 4], 0);
  }
  for (let i = pickups.length - 1; i >= 0; i--) if (!seen.has(pickups[i].id)) removePickup(i);
}
// once per frame during a run
function netTick(dt) {
  if (!net.mode || !run || !inRun()) return;
  if (net.mode === 'host') {
    if ((net.snapT -= dt) <= 0) { net.snapT = 1 / SNAP_HZ; netBroadcast(buildSnapshot()); }
    if (!survivors().length) { netBroadcast({ t: 'over' }); endRun(); } // the whole team is down
  } else {
    if (net.hitQ.length) { netSend(net.host, { t: 'hit', h: net.hitQ }); net.hitQ = []; }
    if ((net.meT -= dt) <= 0) {
      net.meT = 1 / ME_HZ;
      netSend(net.host, { t: 'me', d: [r2(player.x), r2(player.z), r2(player.gy + player.y), r2(player.yaw), r2(player.pitch + player.recoil), Math.ceil(player.hp), player.dead ? 1 : 0] });
    }
  }
}
// Keep-alive, and noticing a friend whose connection silently died.
function netHeartbeat() {
  if (!net.mode) return;
  const now = performance.now();
  if (now - net.pingAt > 2000) { net.pingAt = now; if (net.mode === 'host') netBroadcast({ t: 'p' }); else netSend(net.host, { t: 'p' }); }
  if (net.mode === 'host') { for (const rp of [...net.players.values()]) if (now - rp.lastSeen > NET_TIMEOUT) dropPlayer(rp); }
  else if (now - net.lastSeen > NET_TIMEOUT) hostLost('Lost the connection to the host.');
}
// Browsers freeze a page's animation and slow its timers while its tab is in the background. A host who
// switched tabs would freeze the zombies for everyone, so a worker (which is not slowed) keeps the game ticking.
let ticker = null;
function startTicker() {
  if (ticker) return;
  const tick = () => {
    netHeartbeat();
    if (document.hidden && net.mode && run) { const now = performance.now(); step(Math.min(0.1, (now - last) / 1000)); last = now; }
  };
  try {
    ticker = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 50)'], { type: 'text/javascript' })));
    ticker.onmessage = tick;
  } catch (e) { ticker = setInterval(tick, 50); }
}

// ---- lobby (lives in the main menu) ----
function refreshRoomUi() {
  const inRoom = net.mode !== null, client = net.mode === 'client';
  $('mpJoin').hidden = inRoom; $('mpRoom').hidden = !inRoom;
  if (inRoom) {
    $('mpRoomCode').textContent = net.code;
    const rows = [[net.id, myName() + ' (you)']];
    for (const rp of net.players.values()) rows.push([rp.id, rp.name]);
    rows.sort((a, b) => a[0] - b[0]);
    $('mpPlayers').innerHTML = rows.map(([id, name]) => `<li><i style="background:${cssColor(id)}"></i>${esc(name)}${id === 1 ? ' <small>host</small>' : ''}</li>`).join('');
    $('mpHint').textContent = client ? 'Waiting for the host to start the game…'
      : net.players.size ? 'Pick your loadout below, then press START.'
      : 'Tell your friends this code. They type it under Multiplayer on their own screen and press Join.';
  }
  const play = $('btnPlay'), again = $('btnAgain');
  play.textContent = client ? 'WAITING…' : inRoom ? 'START' : 'PLAY'; play.disabled = client;
  again.textContent = client ? 'WAITING FOR HOST…' : 'PLAY AGAIN'; again.disabled = client;
  $('btnQuit').textContent = net.mode === 'host' ? 'End game for everyone' : client ? 'Leave game' : 'End run';
  $('pauseTitle').textContent = inRoom ? 'MENU' : 'PAUSED';
  $('pauseNote').hidden = !inRoom;
  renderModes();
}
$('mpName').value = cleanName(save.name);
$('mpName').addEventListener('input', e => { save.name = cleanName(e.target.value); storeSave(); });
$('btnHost').addEventListener('click', () => { initAudio(); hostRoom(); });
$('btnJoin').addEventListener('click', () => { initAudio(); joinRoom($('mpCode').value); });
$('mpCode').addEventListener('keydown', e => { if (e.key === 'Enter') { initAudio(); joinRoom($('mpCode').value); } });
$('btnLeave').addEventListener('click', leaveRoom);
window.addEventListener('pagehide', () => { if (net.peer) try { net.peer.destroy(); } catch (e) { /* ignore */ } });

// ============================================================
//  Menu / armory
// ============================================================
// The map the menu shows: your own pick, or the host's when you joined a room.
const shownMode = () => net.mode === 'client' && net.hostMode ? net.hostMode : save.mode;
function renderModes() {
  const root = $('modes'), cur = shownMode(), client = net.mode === 'client';
  root.innerHTML = '';
  for (const id in MODES) {
    const b = document.createElement('button');
    b.className = 'mode' + (id === cur ? ' on' : ''); b.disabled = client && id !== cur;
    b.innerHTML = `<b>${MODES[id].name}</b><span>${MODES[id].desc}</span><small>Best: round ${save.best[id] | 0}</small>`;
    b.addEventListener('click', () => {
      if (net.mode === 'client' || save.mode === id) return; // in a room the host picks the map
      save.mode = id; storeSave(); initAudio(); sfx.buy();
      if (net.mode === 'host') sendRoster();
      renderModes();
    });
    root.appendChild(b);
  }
  $('modeHint').textContent = client ? 'The host picks the map.' : '';
  if (state === 'menu' && mode !== cur) setMode(cur); // the menu background shows the picked map
}
function renderMenu() {
  const root = $('armory'); root.innerHTML = '';
  for (const slot of SLOTS) {
    const title = document.createElement('div'); title.className = 'slot-title'; title.textContent = SLOT_LABEL[slot]; root.appendChild(title);
    const wrap = document.createElement('div'); wrap.className = 'cards'; root.appendChild(wrap);
    for (const id in WEAPONS) {
      const d = WEAPONS[id]; if (d.slot !== slot) continue;
      const equipped = save.loadout[slot] === id, u = weaponStats(id); // every weapon is free to pick
      const b = document.createElement('div');
      b.className = 'card ' + (equipped ? 'equipped' : 'owned');
      const stats = slot === 'melee' ? `DMG ${u.dmg} · reach ${u.range}m` : `DMG ${u.dmg}${u.pellets > 1 ? '×' + u.pellets : ''} · ${u.rpm} rpm · ${u.mag}/${u.reserve}`;
      b.innerHTML = `<span class="nm">${d.name}</span><span class="ds">${d.desc}</span><span class="st">${stats}</span>` +
        `<span class="tag">${equipped ? '✔ Equipped' : 'Click to equip'}</span>`;
      b.addEventListener('click', () => { initAudio(); save.loadout[slot] = id; storeSave(); sfx.buy(); renderMenu(); });
      wrap.appendChild(b);
    }
  }
  refreshRoomUi();
}
$('btnPlay').addEventListener('click', startRun);
$('btnAgain').addEventListener('click', startRun);
$('btnToMenu').addEventListener('click', toMenu);
$('btnResume').addEventListener('click', () => lockPointer(true));
$('btnQuit').addEventListener('click', () => {
  if (net.mode === 'host') netBroadcast({ t: 'over' }); // the host ending the run ends it for the whole room
  endRun();
  if (net.mode === 'client') leaveRoom();
});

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
  if (player.dead) return; // down and watching a teammate
  if (e.code === 'KeyF') keys._fTap = true;
  else if (e.code === 'KeyR') startReload();
  else if (benchOpen && /^Digit[1-8]$/.test(e.code)) { // at the workbench the number keys buy
    const n = +e.code.slice(5);
    if (n <= 3) buyUpgrade(SLOTS[n - 1]); else buyRevive(n - 4);
  }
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
  if (player.dead) { if (e.button === 0) nextSpectate(); return; }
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
function step(dt) {
  if (inRun()) {
    const mine = net.mode !== 'client'; // false when the host's game runs the zombies and rounds
    if (player.dead) updateSpectate(dt); else updatePlayer(dt);
    if (mine) updateFlow();
    if (!player.dead) { updateWeapons(dt); updateInteract(dt); }
    if (mine) updateRounds(dt);
    if (inRun()) updateZombies(dt);
    updatePickups(dt);
    updateRemotePlayers(dt);
    updateEffects(dt);
    netTick(dt);
    if (run) updateHud(dt);
  } else if (state === 'menu' || state === 'over') {
    // slow fly-around behind the menu
    menuAngle += dt * 0.07;
    const hills = mode === 'hills', cx = hills ? 0 : COLS * CELL / 2, cz = hills ? 0 : ROWS * CELL / 2;
    camera.position.set(cx + Math.cos(menuAngle) * 34, hills ? 16 : 7, cz + Math.sin(menuAngle) * 28);
    camera.lookAt(cx, hills ? CAMP_Y : 1.5, cz);
    if (state === 'over') { updateZombies(dt); updateEffects(dt); }
  }
}
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  step(dt);
  renderer.clear();
  renderer.render(scene, camera);
  if (state === 'playing' || state === 'paused') { renderer.clearDepth(); renderer.render(vmScene, vmCamera); }
  requestAnimationFrame(frame);
}
renderMenu();
requestAnimationFrame(frame);

// small hook for debugging from the console
window.__zombieSurvivor = { get ads() { return ads; }, camera, player, zombies, windows, save, get run() { return run; }, get state() { return state; }, hurtPlayer, spawnZombie, net, pickups, hostRoom, joinRoom, leaveRoom,
  get mode() { return mode; }, get benchOpen() { return benchOpen; }, stationsOf: m => STATIONS[m], hillsHeight, hillObstacles, hostDamage };
})();
