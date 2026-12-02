/* Sports Party — core: shared helpers, 3D building blocks, sound, the lobby and the network room.
   Each sport lives in its own file and registers itself on SP.sports. main.js calls SP.boot() last.

   How a match runs: one player (the host) owns the lobby and runs the real game. Everyone else sends
   the host what they press and draws what the host tells them. A sport is an object with:
     hostUpdate(dt)   host only: advance the game
     update(dt)       everyone: animate, move the camera, read local keys
     onNet(msg)       everyone: something the host announced (the host hears its own announcements too)
     onInput(id, msg) host only: something player `id` asked for
     onKey(code, down) everyone: a local key went down or up
*/
(() => {
'use strict';
const T = window.THREE;
const $ = id => document.getElementById(id);
const SP = window.SP = { sports: {}, order: ['baseball', 'basketball', 'soccer', 'bowling'], T, $, debug: { auto: false } };

// ============================================================
//  Small helpers
// ============================================================
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const r2 = v => Math.round(v * 100) / 100;
const r3 = v => Math.round(v * 1000) / 1000;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dist = (ax, az, bx, bz) => Math.sqrt((ax - bx) * (ax - bx) + (az - bz) * (az - bz));
const wrapAng = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.732; // roughly a bell curve, spread 1
const pick = arr => arr[(Math.random() * arr.length) | 0];
SP.util = { clamp, lerp, r2, r3, esc, dist, wrapAng, gauss, pick };

SP.TEAMS = [
  { name: 'Red', color: 0xe0483c, dark: 0x9c2c24, css: '#e0483c' },
  { name: 'Blue', color: 0x3c7be0, dark: 0x244c96, css: '#3c7be0' },
];
SP.PCOL = [0xf2c14e, 0x5cc46a, 0xc66ad8, 0xe2733c, 0x3cc8c8, 0xe86a92, 0x9aa7bd, 0x7d8a5a];
SP.LEN_NAMES = ['Short', 'Normal', 'Long'];
SP.DIFF_NAMES = ['Easy', 'Normal', 'Hard'];
const cssHex = c => '#' + c.toString(16).padStart(6, '0');
SP.cssHex = cssHex;

// ============================================================
//  Save (name and volume only)
// ============================================================
const SAVE_KEY = 'sportsparty_save_v1';
const save = { name: '', vol: 0.7 };
try { const s = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'); if (typeof s.name === 'string') save.name = s.name; if (typeof s.vol === 'number') save.vol = clamp(s.vol, 0, 1); } catch (e) { /* first visit */ }
const storeSave = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* private mode */ } };
const cleanName = s => String(s == null ? '' : s).replace(/[\u0000-\u001f<>&"']/g, '').trim().slice(0, 12);
const myName = () => cleanName(save.name) || 'Player';

// ============================================================
//  Sound (all synthesized)
// ============================================================
let actx = null, master = null, noiseBuf = null;
function initAudio() {
  if (actx) { if (actx.state === 'suspended') actx.resume(); return; }
  try {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    master = actx.createGain(); master.gain.value = save.vol * 0.7; master.connect(actx.destination);
    noiseBuf = actx.createBuffer(1, actx.sampleRate * 2, actx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) { actx = null; }
}
function noise(dur, freq, gain, type = 'lowpass', delay = 0, attack = 0) {
  if (!actx) return;
  const t = actx.currentTime + delay, s = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
  s.buffer = noiseBuf; f.type = type; f.frequency.value = freq;
  if (attack) { g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); } else g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 0.5, dur + 0.05);
}
function tone(f0, f1, dur, gain, type = 'sine', delay = 0) {
  if (!actx) return;
  const t = actx.currentTime + delay, o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
SP.sfx = {
  click() { tone(700, 500, 0.04, 0.15, 'square'); },
  good() { tone(660, 660, 0.09, 0.22, 'triangle'); tone(990, 990, 0.16, 0.22, 'triangle', 0.09); },
  bad() { tone(200, 120, 0.25, 0.22, 'sawtooth'); },
  whistle(long) { const d = long ? 0.7 : 0.3; tone(2350, 2300, d, 0.16, 'square'); tone(2100, 2050, d, 0.12, 'square'); },
  buzzer() { tone(230, 225, 0.7, 0.3, 'sawtooth'); tone(345, 340, 0.7, 0.18, 'sawtooth'); },
  kick(v = 1) { noise(0.07, 700, 0.5 * v); tone(150, 55, 0.09, 0.5 * v); },
  bounce(v = 1) { tone(190, 85, 0.08, 0.4 * v); noise(0.04, 500, 0.2 * v); },
  swish() { noise(0.28, 4500, 0.3, 'highpass'); },
  rim() { tone(540, 500, 0.14, 0.3, 'triangle'); noise(0.05, 2000, 0.15); },
  crack(v = 1) { noise(0.05, 2800, 0.7 * v, 'bandpass'); tone(1000, 320, 0.06, 0.45 * v, 'square'); },
  whoosh() { noise(0.18, 1500, 0.22, 'bandpass', 0, 0.06); },
  glove() { noise(0.06, 1100, 0.55); tone(240, 120, 0.05, 0.3); },
  cheer(v = 1) { noise(1.9, 1500, 0.3 * v, 'bandpass', 0, 0.35); noise(1.6, 2600, 0.14 * v, 'bandpass', 0.1, 0.4); },
  aww() { noise(1.0, 500, 0.22, 'lowpass', 0, 0.2); },
  roll(d = 2) { noise(d, 260, 0.3, 'lowpass', 0, 0.2); },
  pins(n = 5) { for (let i = 0; i < Math.min(8, n + 2); i++) { noise(0.09, 2200 + Math.random() * 1500, 0.4, 'bandpass', i * 0.035); tone(700 + Math.random() * 500, 300, 0.07, 0.2, 'triangle', i * 0.035); } },
  tick() { tone(1200, 1200, 0.03, 0.12, 'square'); },
};

// ============================================================
//  3D building blocks
// ============================================================
const canvas = $('view');
let renderer = null;
const gfx = SP.gfx = {};
if (T) {
  try {
    renderer = new T.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  } catch (e) { renderer = null; }
  const unit = new T.BoxGeometry(1, 1, 1), mats = new Map();
  gfx.mat = c => { let m = mats.get(c); if (!m) mats.set(c, m = new T.MeshLambertMaterial({ color: c })); return m; };
  gfx.box = (parent, w, h, d, c, x = 0, y = 0, z = 0) => {
    const m = new T.Mesh(unit, typeof c === 'number' ? gfx.mat(c) : c);
    m.scale.set(w, h, d); m.position.set(x, y, z); parent.add(m); return m;
  };
  // a painted texture
  gfx.tex = (w, h, draw) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t;
  };
  // flat ground: a plane lying on y = 0 with a painted top
  gfx.ground = (parent, w, d, tex, x = 0, z = 0, y = 0) => {
    const m = new T.Mesh(new T.PlaneGeometry(w, d), tex.isTexture ? new T.MeshLambertMaterial({ map: tex }) : gfx.mat(tex));
    m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); parent.add(m); return m;
  };
  gfx.lights = (scene, sky = 0x8ec5ff, amb = 1.5, sun = 2.0) => {
    scene.background = new T.Color(sky);
    scene.add(new T.AmbientLight(0xffffff, amb));
    const d = new T.DirectionalLight(0xfff4dd, sun); d.position.set(25, 60, 35); scene.add(d);
  };
  const blobGeo = new T.CircleGeometry(1, 20), blobMat = new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false });
  gfx.blob = (parent, r) => { const m = new T.Mesh(blobGeo, blobMat); m.rotation.x = -Math.PI / 2; m.scale.setScalar(r); m.position.y = 0.03; m.renderOrder = 1; parent.add(m); return m; };
  gfx.ring = (parent, r0, r1, color, opacity = 1) => {
    const m = new T.Mesh(new T.RingGeometry(r0, r1, 28), new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: T.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.04; m.renderOrder = 2; parent.add(m); return m;
  };
  gfx.tag = (text, css = '#fff') => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    g.font = 'bold 36px "Segoe UI", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 7; g.strokeStyle = 'rgba(0,0,0,.85)'; g.strokeText(text, 128, 32);
    g.fillStyle = css; g.fillText(text, 128, 32);
    const s = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(c), depthTest: false, transparent: true }));
    s.scale.set(2.4, 0.6, 1); s.renderOrder = 5; return s;
  };
  // A blocky person, 1.8 m tall, facing +z. Arms and legs hang from pivots so they can swing.
  gfx.dude = (o = {}) => {
    const shirt = o.shirt ?? 0xcccccc, shorts = o.shorts ?? 0x23262e, skin = o.skin ?? 0xe7b78b, hair = o.hair ?? 0x2a1c12;
    const g = new T.Group(), body = new T.Group(); body.position.y = 0.86; g.add(body);
    gfx.box(body, 0.54, 0.62, 0.3, shirt, 0, 0.31, 0);
    const head = new T.Group(); head.position.y = 0.64; body.add(head);
    gfx.box(head, 0.38, 0.38, 0.38, skin, 0, 0.2, 0);
    gfx.box(head, 0.4, 0.13, 0.4, o.cap ?? hair, 0, 0.42, 0);
    if (o.cap != null) gfx.box(head, 0.4, 0.04, 0.2, o.cap, 0, 0.37, 0.28);
    gfx.box(head, 0.06, 0.06, 0.02, 0x15151a, -0.09, 0.23, 0.195); gfx.box(head, 0.06, 0.06, 0.02, 0x15151a, 0.09, 0.23, 0.195);
    const limb = (parent, x, y, parts) => { const p = new T.Group(); p.position.set(x, y, 0); parent.add(p); for (const a of parts) gfx.box(p, a[0], a[1], a[2], a[3], 0, a[4], a[5] || 0); return p; };
    const arm = x => limb(body, x, 0.58, [[0.17, 0.26, 0.19, shirt, -0.1], [0.15, 0.36, 0.16, o.sleeves ? shirt : skin, -0.4], [0.16, 0.1, 0.17, o.glove ?? skin, -0.6]]);
    const leg = x => limb(g, x, 0.86, [[0.22, 0.36, 0.25, shorts, -0.16], [0.17, 0.3, 0.18, o.pants ? shorts : skin, -0.46], [0.18, 0.14, 0.19, o.socks ?? 0xf2f2f2, -0.66], [0.2, 0.12, 0.32, 0x1c1c22, -0.8, 0.05]]);
    g.userData.d = { body, head, armL: arm(0.36), armR: arm(-0.36), legL: leg(0.14), legR: leg(-0.14) };
    return g;
  };
  // positive numbers swing a limb forward; lean tips the upper body forward
  gfx.pose = (g, aL, aR, lL, lR, lean = 0) => {
    const d = g.userData.d;
    d.armL.rotation.set(-aL, 0, 0); d.armR.rotation.set(-aR, 0, 0); d.legL.rotation.set(-lL, 0, 0); d.legR.rotation.set(-lR, 0, 0); d.body.rotation.set(lean, 0, 0);
  };
  gfx.run = (g, phase, amt = 1) => { const s = Math.sin(phase) * amt; gfx.pose(g, -s * 0.8, s * 0.8, s * 0.9, -s * 0.9, 0.1 * amt); };
  gfx.ball = (r, color, parent) => { const m = new T.Mesh(new T.SphereGeometry(r, 16, 12), new T.MeshLambertMaterial({ color })); parent.add(m); return m; };
}

// Smooths what the host sends: remote players draw the game a few hundredths of a second in the past,
// sliding between the two latest messages instead of jumping from one to the next.
// kind(i) says how value i blends: 0 slide, 1 an angle, 2 take the older one as is.
function mix(a, b, f, kind, out) { // blend two of the host's frames; kind(i): 0 slide, 1 an angle, 2 a switch (whichever frame is nearer)
  out.length = a.length;
  for (let k = 0; k < a.length; k++) { const m = kind ? kind(k) : 0; out[k] = m === 2 ? (f < 0.5 ? a[k] : b[k]) : m === 1 ? a[k] + wrapAng(b[k] - a[k]) * f : a[k] + (b[k] - a[k]) * f; }
  return out;
}
SP.mix = mix;
// For HUD lines that are rebuilt every frame: only touch the page when the text really changed.
SP.setHTML = (id, v) => { const el = $(id); if (el && el.__h !== v) { el.__h = v; el.innerHTML = v; } };
class Interp {
  constructor(delay = 0.075) { this.buf = []; this.delay = delay; this.offset = null; this.target = null; this.lastW = 0; this.out = []; }
  push(t, a) {
    const off = performance.now() / 1000 - t; // how far my clock is from the host's, judged by the quickest messages
    this.target = this.target === null ? off : Math.min(off, this.target + 0.0005);
    this.buf.push({ t, a }); if (this.buf.length > 30) this.buf.shift();
  }
  sample(kind) {
    const b = this.buf; if (!b.length) return null;
    // follow that estimate gently (at most 2% faster or slower than real time), so the playback clock never jerks
    const w = (SP.frameNow || performance.now()) / 1000, e = this.target - (this.offset === null ? this.target : this.offset), lim = 0.02 * Math.max(0, w - this.lastW); this.lastW = w;
    this.offset = this.offset === null || Math.abs(e) > 0.25 ? this.target : this.offset + clamp(e, -lim, lim);
    const now = w - this.offset - this.delay;
    let i = b.length - 1; while (i > 0 && b[i].t > now) i--;
    const p = b[i], q = b[Math.min(i + 1, b.length - 1)];
    if (p === q || now <= p.t) return p.a;
    return mix(p.a, q.a, clamp((now - p.t) / (q.t - p.t), 0, 1), kind, this.out);
  }
}
SP.Interp = Interp;

// ============================================================
//  Screens and HUD pieces
// ============================================================
// One drawn icon per sport (the menu tiles and the lobby's sport picker use them).
const svg = body => '<svg viewBox="0 0 64 64" fill="none" stroke="#15171c" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
const ICONS = {
  baseball: svg('<circle cx="32" cy="32" r="26" fill="#fff"/><g stroke="#e2402f"><path d="M15 12c9 11 9 29 0 40M49 12c-9 11-9 29 0 40"/><path d="M15 12c9 11 9 29 0 40M49 12c-9 11-9 29 0 40" stroke-width="9" stroke-dasharray="2.2 5" stroke-linecap="butt"/></g>'),
  basketball: svg('<circle cx="32" cy="32" r="26" fill="#f6922b"/><path d="M32 6v52M6 32h52M13.5 14c10 9 10 27 0 36M50.5 14c-10 9-10 27 0 36"/>'),
  soccer: svg('<circle cx="32" cy="32" r="26" fill="#fff"/><path d="M32 21l10.5 7.6-4 12.3h-13l-4-12.3z" fill="#15171c"/><path d="M32 21V7M42.5 28.6L56 24M38.5 40.9L46.5 53M25.5 40.9L17.500 53M21.5 28.6L8 24"/>'),
  bowling: svg('<path d="M22 5c-4.200 0-6 3.800-6 7.500 0 4 2 6 2 10 0 5.500-6.500 10-6.500 20.500 0 7.500 2.500 12 4.500 14.500h12c2-2.500 4.500-7 4.500-14.500C32.500 32.500 26 28 26 22.500c0-4 2-6 2-10C28 8.800 26.200 5 22 5z" fill="#fff"/><path d="M17.200 19.500h9.600M18.300 24h7.400" stroke="#e2402f"/><circle cx="44" cy="42" r="15.500" fill="#15171c" stroke="#fff"/><g fill="#fff" stroke="none"><circle cx="39.500" cy="36" r="2.300"/><circle cx="47" cy="35" r="2.300"/><circle cx="44.500" cy="42.500" r="2.300"/></g>'),
};
SP.icon = k => ICONS[k] || '';

let game = null, paused = false;
function show(name) {
  $('menu').hidden = name !== 'menu'; $('lobby').hidden = name !== 'lobby'; $('hud').hidden = name !== 'game';
  canvas.style.display = name === 'game' ? 'block' : 'none';
  $('pause').hidden = true; $('result').hidden = true; paused = false;
}
function status(msg, bad) { const el = $('status'); el.textContent = msg || ''; el.classList.toggle('bad', !!bad); }
let bannerT = 0, toastT = 0;
SP.banner = (big, small, secs = 2.2) => { $('banner').innerHTML = `${esc(big)}<small>${esc(small || '')}</small>`; $('banner').classList.add('show'); bannerT = secs; };
SP.toast = (msg, color = '#fff', secs = 1.4) => { const el = $('toast'); el.textContent = msg; el.style.color = color; el.classList.add('show'); toastT = secs; };
SP.gauge = {
  show(label, z0, z1, p0, p1) {
    $('gauge').hidden = false; $('gaugeLabel').textContent = label;
    const z = $('gaugeZone'), p = $('gaugePerfect');
    z.style.display = z1 > z0 ? '' : 'none'; z.style.left = z0 * 100 + '%'; z.style.width = (z1 - z0) * 100 + '%';
    p.style.display = p1 > p0 ? '' : 'none'; p.style.left = p0 * 100 + '%'; p.style.width = (p1 - p0) * 100 + '%';
  },
  set(v) { $('gaugePtr').style.left = clamp(v, 0, 1) * 100 + '%'; },
  hide() { $('gauge').hidden = true; },
};
SP.scoreboard = (mid) => `<div class="sb"><div class="tm"><i></i>RED</div><div class="sc" id="sc0">0</div><div class="mid" id="sbMid">${mid || ''}</div><div class="sc" id="sc1">0</div><div class="tm t1">BLUE<i></i></div></div>`;
SP.setText = (id, v) => { const el = $(id); if (el && el.textContent !== String(v)) el.textContent = v; };

// ============================================================
//  Keys
// ============================================================
const held = new Set();
const GAME_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyA', 'KeyS', 'KeyD', 'KeyW', 'KeyE', 'ShiftLeft', 'ShiftRight', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Enter']);
SP.key = code => held.has(code);
SP.axis = () => ({ x: (held.has('ArrowRight') ? 1 : 0) - (held.has('ArrowLeft') ? 1 : 0), z: (held.has('ArrowDown') ? 1 : 0) - (held.has('ArrowUp') ? 1 : 0) });
SP.sprint = () => held.has('ShiftLeft') || held.has('ShiftRight') || held.has('KeyE');
function releaseKeys() { for (const c of [...held]) { held.delete(c); if (game && game.onKey) game.onKey(c, false); } }
window.addEventListener('keydown', e => {
  if (!game) return;
  if (e.code === 'Escape') { if ($('result').hidden) setPaused(!paused); return; }
  if (paused || !$('result').hidden || !GAME_KEYS.has(e.code)) return;
  e.preventDefault();
  if (e.repeat || held.has(e.code)) return;
  initAudio(); held.add(e.code);
  if (game.onKey) game.onKey(e.code, true);
});
window.addEventListener('keyup', e => { if (held.delete(e.code) && game && game.onKey) game.onKey(e.code, false); });
window.addEventListener('blur', releaseKeys);
function setPaused(v) {
  paused = v; $('pause').hidden = !v; if (v) releaseKeys();
  $('btnAbort').textContent = room.mode === 'host' ? 'End match for everyone' : 'Leave lobby';
}

// ============================================================
//  The room: who is here, which team, what the host picked
// ============================================================
const ROOM_PREFIX = 'sports-party-room-', CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ', MAX_PLAYERS = 6, NET_TIMEOUT = 12000;
const room = SP.room = { mode: null, peer: null, hostConn: null, code: '', id: 1, nextId: 2, players: new Map(), offline: false, inGame: false,
  settings: { sport: 'soccer', len: 0, diff: 1 }, pingAt: 0, lastSeen: 0, joinTimer: 0 };
const isHost = () => room.mode === 'host';
function netSend(conn, msg) { try { if (conn && conn.open) conn.send(msg); } catch (e) { /* that player is gone */ } }
function broadcast(msg, exceptId) { for (const p of room.players.values()) if (p.conn && p.id !== exceptId) netSend(p.conn, msg); }
const smallerTeam = () => { let a = 0, b = 0; for (const p of room.players.values()) p.team ? b++ : a++; return b < a ? 1 : 0; };

function createLobby() {
  leaveRoom();
  const open = (peer, code) => {
    room.mode = 'host'; room.peer = peer; room.code = code; room.id = 1; room.nextId = 2; room.offline = !peer; room.inGame = false;
    room.players.clear(); room.players.set(1, { id: 1, name: myName(), team: 0, wins: 0 });
    status(''); startTicker(); show('lobby'); renderLobby();
  };
  if (!window.Peer) { open(null, ''); return; }
  let code = ''; for (let i = 0; i < 4; i++) code += CODE_CHARS[(Math.random() * CODE_CHARS.length) | 0];
  status('Creating a lobby…');
  const peer = new window.Peer(ROOM_PREFIX + code);
  room.peer = peer; let opened = false;
  const offline = () => { if (room.peer !== peer || opened) return; room.peer = null; try { peer.destroy(); } catch (e) { /* ignore */ } open(null, ''); };
  const giveUp = setTimeout(offline, 8000);
  peer.on('open', () => { if (room.peer !== peer) return; opened = true; clearTimeout(giveUp); open(peer, code); });
  peer.on('connection', conn => { if (room.peer === peer) hostAccept(conn); });
  peer.on('disconnected', () => { if (room.peer === peer && !peer.destroyed) try { peer.reconnect(); } catch (e) { /* friends already in can keep playing */ } });
  peer.on('error', err => {
    if (room.peer !== peer || opened) return; // once the lobby is open, one friend failing to connect is not fatal
    clearTimeout(giveUp);
    if (err && err.type === 'unavailable-id') { createLobby(); return; } // that code is taken: roll another
    offline();
  });
}
function hostAccept(conn) {
  conn.on('data', m => {
    if (!isHost() || !m || typeof m !== 'object') return;
    const p = conn._p;
    if (p) { if (room.players.get(p.id) === p) hostOnMessage(p, m); }
    else if (m.t === 'hello') hostWelcome(conn, m);
  });
  conn.on('close', () => { if (conn._p) dropPlayer(conn._p); });
}
function hostWelcome(conn, m) {
  if (room.players.size >= MAX_PLAYERS) { netSend(conn, { t: 'bye', m: 'That lobby is full.' }); setTimeout(() => { try { conn.close(); } catch (e) { /* ignore */ } }, 500); return; }
  const p = { id: room.nextId++, name: cleanName(m.name) || 'Player', team: smallerTeam(), wins: 0, conn, lastSeen: performance.now() };
  conn._p = p; room.players.set(p.id, p);
  netSend(conn, { t: 'welcome', id: p.id, code: room.code });
  pushLobby();
}
function dropPlayer(p) {
  if (room.players.get(p.id) !== p) return;
  room.players.delete(p.id);
  try { if (p.conn) p.conn.close(); } catch (e) { /* ignore */ }
  if (!isHost()) return;
  if (game && !game.over) emit({ t: 'left', id: p.id });
  pushLobby();
}
function hostOnMessage(p, m) {
  p.lastSeen = performance.now();
  if (m.t === 'g') { if (game && !game.over && m.m && typeof m.m === 'object' && game.inSetup(p.id)) game.onInput(p.id, m.m); }
  else if (m.t === 'team') { if (!room.inGame) { p.team = m.v ? 1 : 0; pushLobby(); } }
}
// host: tell everyone what the lobby looks like now
function pushLobby() {
  if (!isHost()) return;
  const list = [...room.players.values()].map(p => [p.id, p.name, p.team, p.wins]);
  broadcast({ t: 'lobby', p: list, s: room.settings, g: room.inGame ? 1 : 0 });
  renderLobby();
}

function joinLobby(raw) {
  if (!window.Peer) { status('Could not load the multiplayer library. Check your internet connection and reload the page.', true); return; }
  const code = String(raw).toUpperCase().replace(/[^A-Z]/g, '');
  if (code.length !== 4) { status('Type the 4-letter lobby code your friend sees.', true); return; }
  leaveRoom();
  status('Connecting to lobby ' + code + '…');
  const peer = new window.Peer();
  room.peer = peer;
  const fail = msg => { if (room.peer !== peer) return; leaveRoom(); status(msg, true); };
  room.joinTimer = setTimeout(() => { if (!room.mode) fail('Could not reach lobby ' + code + '. Check the code, and that the host still has the game open.'); }, 15000);
  peer.on('open', () => {
    if (room.peer !== peer) return;
    const conn = peer.connect(ROOM_PREFIX + code, { reliable: true, serialization: 'json' });
    conn.on('open', () => { if (room.peer !== peer) return; room.hostConn = conn; room.code = code; room.lastSeen = performance.now(); netSend(conn, { t: 'hello', name: myName() }); });
    conn.on('data', m => { if (room.peer === peer && m && typeof m === 'object') clientOnMessage(m); });
    conn.on('close', () => { if (room.peer === peer) hostLost(room.mode ? 'The host closed the lobby.' : 'Could not join lobby ' + code + '.'); });
  });
  peer.on('error', err => {
    if (room.mode) return; // already in: the connection itself tells us when it drops
    fail(err && err.type === 'peer-unavailable' ? 'There is no lobby with the code ' + code + '.' : 'Could not connect (' + ((err && err.type) || 'error') + '). Check your internet connection.');
  });
}
function clientOnMessage(m) {
  room.lastSeen = performance.now();
  switch (m.t) {
    case 'welcome':
      clearTimeout(room.joinTimer);
      room.mode = 'client'; room.id = m.id; if (m.code) room.code = String(m.code);
      status(''); startTicker(); show('lobby'); renderLobby();
      break;
    case 'bye': { const peer = room.peer; leaveRoom(); if (peer) status(String(m.m || 'The host turned you away.'), true); break; }
    case 'lobby': {
      if (!Array.isArray(m.p)) break;
      room.players.clear();
      for (const [id, name, team, wins] of m.p) room.players.set(id, { id, name: cleanName(name) || 'Player', team: team ? 1 : 0, wins: wins | 0 });
      if (m.s && SP.sports[m.s.sport]) room.settings = { sport: m.s.sport, len: clamp(m.s.len | 0, 0, 2), diff: clamp(m.s.diff | 0, 0, 2) };
      room.inGame = !!m.g;
      renderLobby();
      break;
    }
    case 'start': if (m.setup && SP.sports[m.setup.sport]) beginMatch(m.setup); break;
    case 'g': if (game && m.m && typeof m.m === 'object') game.onNet(m.m); break;
    case 'end': if (game) showResult(m.r || {}); break;
    case 'tolobby': closeMatch(); break;
  }
}
function hostLost(msg) { leaveRoom(); status(msg, true); }
function leaveRoom() {
  clearTimeout(room.joinTimer);
  const peer = room.peer;
  room.peer = null; room.hostConn = null; room.mode = null; room.code = ''; room.id = 1; room.inGame = false; room.offline = false;
  room.players.clear();
  if (peer) try { peer.destroy(); } catch (e) { /* ignore */ }
  killGame(); status(''); show('menu');
}
function netHeartbeat() {
  if (!room.mode) return;
  const now = performance.now();
  if (now - room.pingAt > 2000) { room.pingAt = now; if (isHost()) broadcast({ t: 'p' }); else netSend(room.hostConn, { t: 'p' }); }
  if (isHost()) { for (const p of [...room.players.values()]) if (p.conn && now - p.lastSeen > NET_TIMEOUT) dropPlayer(p); }
  else if (now - room.lastSeen > NET_TIMEOUT) hostLost('Lost the connection to the host.');
}
// Browsers freeze a page's animation while its tab is in the background. A host who switched tabs would
// freeze the match for everyone, so a worker (which is not slowed down) keeps the host's game ticking.
let ticker = null, lastTick = performance.now();
function startTicker() {
  if (ticker) return;
  const tick = () => {
    netHeartbeat();
    if (document.hidden && game && isHost() && !game.over) { const now = performance.now(); game.hostUpdate(Math.min(0.1, (now - lastTick) / 1000)); lastTick = now; }
  };
  try {
    ticker = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 33)'], { type: 'text/javascript' })));
    ticker.onmessage = tick;
  } catch (e) { ticker = setInterval(tick, 33); }
}

// ============================================================
//  Lobby screen
// ============================================================
function renderLobby() {
  if (!room.mode) return;
  const host = isHost(), s = room.settings, sport = SP.sports[s.sport], me = room.players.get(room.id);
  $('lbCode').innerHTML = (room.offline ? '----' : room.code).split('').map(c => `<i>${esc(c)}</i>`).join(''); // one flap per letter
  $('lbHint').textContent = room.offline ? 'Could not reach the lobby server, so friends cannot join right now. You can still play against bots.'
    : host ? 'Tell your friends this code. They type it on the front page and press Join. Up to ' + MAX_PLAYERS + ' players.'
    : room.inGame ? 'A match is being played. You will be in the next one.' : 'Waiting for the host to start a match.';
  const col = t => {
    const list = [...room.players.values()].filter(p => p.team === t).sort((a, b) => a.id - b.id);
    const rows = list.map((p, i) => `<li><span class="num">${i + 1}</span><span class="nm">${esc(p.name)}</span>${p.id === room.id ? '<em>you</em>' : ''}${p.id === 1 ? '<em class="h">host</em>' : ''}${p.wins ? `<span class="wins" title="Matches won">${p.wins} W</span>` : ''}${host && p.id !== room.id && !room.inGame ? `<button data-move="${p.id}" title="Move to the other team">⇄</button>` : ''}</li>`).join('');
    const join = me && me.team !== t && !room.inGame ? `<button data-team="${t}">Join</button>` : '';
    return `<div class="team t${t}"><h3><span>${SP.TEAMS[t].name}</span>${join}</h3><ul>${rows}</ul>${list.length ? '' : '<div class="empty">Nobody yet. Bots will play this side.</div>'}</div>`;
  };
  $('lbTeams').innerHTML = col(0) + col(1);
  $('lbTeamNote').textContent = sport && !sport.teams ? 'not used in ' + sport.name.toLowerCase() + ', everyone plays for themselves' : 'empty spots are filled by bots';
  $('btnShuffle').hidden = !host; $('btnShuffle').disabled = room.inGame;
  $('lbSports').innerHTML = SP.order.filter(k => SP.sports[k]).map(k => { const sp = SP.sports[k]; return `<button class="sport${k === s.sport ? ' on' : ''}" data-sport="${k}"${host && !room.inGame ? '' : ' disabled'}><i>${SP.icon(k)}</i><b>${sp.name}</b><span>${sp.blurb}</span></button>`; }).join('');
  $('lbLen').innerHTML = SP.LEN_NAMES.map((n, i) => `<button class="${i === s.len ? 'on' : ''}" data-len="${i}"${host && !room.inGame ? '' : ' disabled'}>${n}<small>${sport ? sport.lengths[i] : ''}</small></button>`).join('');
  $('lbDiff').innerHTML = SP.DIFF_NAMES.map((n, i) => `<button class="${i === s.diff ? 'on' : ''}" data-diff="${i}"${host && !room.inGame ? '' : ' disabled'}>${n}</button>`).join('');
  const counts = [0, 0]; for (const p of room.players.values()) counts[p.team]++;
  $('lbLineup').textContent = sport ? sport.lineup(counts[0], counts[1]) : '';
  $('lbHelpName').textContent = sport ? sport.name : '';
  $('lbHelp').innerHTML = sport ? sport.help : '';
  const start = $('btnStart');
  start.textContent = host ? 'Start match' : room.inGame ? 'Match in progress…' : 'Waiting for host…';
  start.disabled = !host || room.inGame;
}
$('lbTeams').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || room.inGame) return;
  if (b.dataset.team != null) {
    const t = +b.dataset.team ? 1 : 0;
    if (isHost()) { room.players.get(room.id).team = t; pushLobby(); } else netSend(room.hostConn, { t: 'team', v: t });
  } else if (b.dataset.move && isHost()) { const p = room.players.get(+b.dataset.move); if (p) { p.team = 1 - p.team; pushLobby(); } }
});
$('btnShuffle').addEventListener('click', () => {
  if (!isHost() || room.inGame) return;
  const list = [...room.players.values()].sort(() => Math.random() - 0.5), first = Math.random() < 0.5 ? 0 : 1;
  list.forEach((p, i) => { p.team = (i + first) % 2; });
  pushLobby();
});
const setting = (key, attr, parse) => e => {
  const b = e.target.closest('button'); if (!b || !isHost() || room.inGame || b.dataset[attr] == null) return;
  room.settings[key] = parse(b.dataset[attr]); SP.sfx.click(); pushLobby();
};
$('lbSports').addEventListener('click', setting('sport', 'sport', v => SP.sports[v] ? v : room.settings.sport));
$('lbLen').addEventListener('click', setting('len', 'len', v => clamp(+v | 0, 0, 2)));
$('lbDiff').addEventListener('click', setting('diff', 'diff', v => clamp(+v | 0, 0, 2)));
$('btnStart').addEventListener('click', () => { initAudio(); startMatch(); });
$('btnLeave').addEventListener('click', leaveRoom);
$('inName').value = cleanName(save.name);
$('inName').addEventListener('input', e => { save.name = cleanName(e.target.value); storeSave(); });
$('inVol').value = save.vol;
$('inVol').addEventListener('input', e => { save.vol = clamp(+e.target.value, 0, 1); storeSave(); initAudio(); if (master) master.gain.value = save.vol * 0.7; SP.sfx.click(); });
$('btnCreate').addEventListener('click', () => { initAudio(); createLobby(); });
$('btnJoin').addEventListener('click', () => { initAudio(); joinLobby($('inCode').value); });
$('inCode').addEventListener('keydown', e => { if (e.key === 'Enter') { initAudio(); joinLobby($('inCode').value); } });
window.addEventListener('pagehide', () => { if (room.peer) try { room.peer.destroy(); } catch (e) { /* ignore */ } });

// ============================================================
//  Running a match
// ============================================================
function emit(m) { broadcast({ t: 'g', m }); if (game) game.onNet(m); }       // host: announce to everyone, itself included
function send(m) { if (isHost()) { if (game && !game.over) game.onInput(room.id, m); } else netSend(room.hostConn, { t: 'g', m }); } // anyone: ask the host

function startMatch() {
  if (!isHost() || room.inGame || !SP.sports[room.settings.sport]) return;
  const s = room.settings;
  const setup = { sport: s.sport, len: s.len, diff: s.diff, seed: (Math.random() * 1e9) | 0,
    players: [...room.players.values()].sort((a, b) => a.id - b.id).map(p => ({ id: p.id, name: p.name, team: p.team })) };
  room.inGame = true;
  broadcast({ t: 'start', setup }); pushLobby();
  beginMatch(setup);
}
function beginMatch(setup) {
  killGame();
  if (!renderer) return;
  const sport = SP.sports[setup.sport];
  room.inGame = true;
  $('hudTop').innerHTML = ''; $('hudSport').innerHTML = ''; $('hudHelp').innerHTML = sport.keys || ''; $('pauseHelp').innerHTML = sport.help;
  SP.gauge.hide(); $('banner').classList.remove('show'); $('toast').classList.remove('show');
  show('game');
  const ids = new Set(setup.players.map(p => p.id));
  game = sport.create({ isHost: isHost(), myId: room.id, setup, emit, send, end: finishMatch, playing: ids.has(room.id) });
  game.inSetup = id => ids.has(id);
  resize(); lastTick = last = performance.now();
}
// host: the sport says the match is over
function finishMatch(result) {
  if (!isHost() || !game || game.over) return;
  for (const id of result.winners || []) { const p = room.players.get(id); if (p) p.wins++; }
  broadcast({ t: 'end', r: result }); pushLobby();
  showResult(result);
}
function showResult(r) {
  if (game) game.over = true;
  releaseKeys(); paused = false; $('pause').hidden = true; SP.gauge.hide();
  $('resTitle').innerHTML = esc(r.title || 'FINISHED'); $('resSub').textContent = r.sub || '';
  $('resRows').innerHTML = (r.rows || []).map(row => `<li class="${row[2] ? 'win' : ''}"><span>${esc(row[0])}</span><b>${esc(row[1])}</b></li>`).join('');
  const b = $('btnToLobby'); b.disabled = !isHost(); b.textContent = isHost() ? 'Back to lobby' : 'Waiting for host…';
  $('result').hidden = false;
  if (r.winners && r.winners.includes(room.id)) SP.sfx.cheer(); else SP.sfx.whistle(true);
}
function killGame() {
  if (!game) return;
  const g = game; game = null; releaseKeys();
  try { if (g.dispose) g.dispose(); } catch (e) { /* ignore */ }
  $('hudTop').innerHTML = ''; $('hudSport').innerHTML = ''; SP.gauge.hide();
  if (renderer) renderer.renderLists.dispose();
}
function closeMatch() { // back to the lobby, everyone
  killGame(); room.inGame = false;
  if (!room.mode) return;
  show('lobby'); if (isHost()) pushLobby(); else renderLobby();
}
$('btnToLobby').addEventListener('click', () => { if (isHost()) { broadcast({ t: 'tolobby' }); closeMatch(); } });
$('btnResume').addEventListener('click', () => setPaused(false));
$('btnAbort').addEventListener('click', () => { if (isHost()) { broadcast({ t: 'tolobby' }); closeMatch(); } else leaveRoom(); });

function resize() {
  if (!renderer) return;
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  if (game && game.camera) { game.camera.aspect = w / h; game.camera.updateProjectionMatrix(); }
}
SP.resize = resize;
window.addEventListener('resize', resize);

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now; SP.frameNow = now; // the time this frame is for
  if (bannerT > 0 && (bannerT -= dt) <= 0) $('banner').classList.remove('show');
  if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.remove('show');
  if (!game) return;
  if (isHost() && !game.over) { game.hostUpdate(dt); lastTick = now; }
  if (!game) return; // the match can end inside hostUpdate
  game.update(dt);
  renderer.render(game.scene, game.camera);
}

SP.boot = () => {
  $('menuSports').innerHTML = SP.order.filter(k => SP.sports[k]).map(k => `<div data-sport="${k}"><i>${SP.icon(k)}</i><b>${SP.sports[k].name}</b><span>${SP.sports[k].blurb}</span></div>`).join('');
  if (!T || !renderer) { $('loadError').hidden = false; $('btnCreate').disabled = true; $('btnJoin').disabled = true; return; }
  show('menu'); resize(); requestAnimationFrame(frame);
};

// for the automated checks
window.__sp = {
  SP, room, save, createLobby, joinLobby, leaveRoom, startMatch, pushLobby,
  get game() { return game; },
  ff(seconds, step = 1 / 60) { for (let t = 0; t < seconds && game && !game.over; t += step) game.hostUpdate(step); return !!game && !!game.over; },
};
})();
