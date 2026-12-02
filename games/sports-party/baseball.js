/* Sports Party — baseball. One team pitches, the other bats; fielding and base running are automatic.
   Pitcher: pick a pitch, aim it with the arrows, then stop the power bar in the green (miss it and the
   pitch floats down the middle). Batter: move the bat with the arrows and time a contact or power swing.
   Home plate is at the origin, the pitcher is toward -z, first base is toward +x (right on screen). */
(() => {
'use strict';
const SP = window.SP, T = SP.T, gfx = SP.gfx, $ = SP.$;
const { clamp, lerp, esc, gauss, r2, r3 } = SP.util;

const INNINGS = [3, 5, 9], EXTRA = 3;
const BASE = 27.43, D = BASE / Math.SQRT2;
const BASES = [[0, 0], [D, -D], [0, -2 * D], [-D, -D], [0, 0]];   // home, first, second, third, home again
const ZONE = { x0: -0.25, x1: 0.25, y0: 0.5, y1: 1.12 };           // the strike zone, standing on the plate
const AIM = { x0: -0.48, x1: 0.48, y0: 0.2, y1: 1.42 };            // how far the pitcher's target and the bat can go
const WINDUP = 0.6, RELEASE = [-0.35, 1.8, -16.9];
// bx/by: how far the pitch moves off a straight line by the time it arrives (metres)
const PITCHES = [
  { name: 'Fastball', dur: 0.76, bx: 0, by: 0.07, kmh: 148 },
  { name: 'Slider', dur: 0.88, bx: 0.28, by: -0.10, kmh: 134 },
  { name: 'Curve', dur: 1.06, bx: 0.12, by: -0.40, kmh: 118 },
  { name: 'Changeup', dur: 0.97, bx: -0.08, by: -0.20, kmh: 127 },
  { name: 'Sinker', dur: 0.82, bx: -0.22, by: -0.16, kmh: 142 },
];
// the bat: how big it is for a contact [0] and a power [1] swing (half height; it is 1.5 times as wide), and how far off the timing may be
const BAT = [0.22, 0.155], SWING_WIN = 0.19, BAT_SPEED = 1.9;
const BOT_BAT = { aim: [0.17, 0.13, 0.095], time: [0.085, 0.066, 0.05] }; // how far off a bot batter is, by level
const BOT_SLOW = [1.12, 1.06, 1];                                           // easier bot pitchers throw a little slower
const inZone = (x, y) => x >= ZONE.x0 - 0.035 && x <= ZONE.x1 + 0.035 && y >= ZONE.y0 - 0.035 && y <= ZONE.y1 + 0.035;

// ============================================================
//  What happens to a batted ball (no drawing here: the host works this out once and sends it to everyone)
// ============================================================
const STEP = 0.05, GRAV = 9.81, DRAG = 0.0040, THROW = 36, THROW_OUT = 29, BASE_T = 3.5;
// fielders: where they stand, how fast they run, how long they take to react, how far they reach
const FIELDERS = [
  { n: 'P', x: 0, z: -18.2, sp: 5.6, re: 0.6, reach: 0.5, inf: true },
  { n: 'C', x: 0, z: 1.3, sp: 5.2, re: 0.5, reach: 0.6, inf: true, late: 1.2 },
  { n: '1B', x: 15, z: -24, sp: 6.5, re: 0.3, reach: 0.88, inf: true },
  { n: '2B', x: 9, z: -35, sp: 6.7, re: 0.3, reach: 0.88, inf: true },
  { n: 'SS', x: -9, z: -35, sp: 6.7, re: 0.3, reach: 0.88, inf: true },
  { n: '3B', x: -15, z: -24, sp: 6.5, re: 0.3, reach: 0.88, inf: true },
  { n: 'LF', x: -38, z: -72, sp: 7.1, re: 0.42, reach: 0.9 },
  { n: 'CF', x: 0, z: -90, sp: 7.3, re: 0.42, reach: 0.9 },
  { n: 'RF', x: 38, z: -72, sp: 7.1, re: 0.42, reach: 0.9 },
];
const fenceR = (x, z) => { const d2 = x * x + z * z; return d2 ? 98 + 22 * (z * z - x * x) / d2 : 120; }; // 98 m down the lines, 120 m to centre
const dist2 = (a, b) => Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]));

function flight(v0) {
  let x = 0, y = 0.9, z = 0, vx = v0[0], vy = v0[1], vz = v0[2], t = 0, bounceT = -1, hr = false, rolling = false;
  const pts = [[0, 0.9, 0]], h = 0.01;
  for (let i = 1; i <= 1400; i++) {
    if (!rolling) { const k = DRAG * Math.sqrt(vx * vx + vy * vy + vz * vz); vx -= k * vx * h; vy -= (GRAV + k * vy) * h; vz -= k * vz * h; }
    else { const sp = Math.sqrt(vx * vx + vz * vz); if (sp > 0.05) { const k = Math.max(0, sp - 5 * h) / sp; vx *= k; vz *= k; } else { vx = 0; vz = 0; } }
    x += vx * h; y += vy * h; z += vz * h; t += h;
    if (y <= 0.04 && !rolling) {
      y = 0.04; if (bounceT < 0) bounceT = t;
      if (hr || Math.abs(vy) < 1.5) { vy = 0; rolling = true; if (hr) { vx = 0; vz = 0; } } else { vy = -vy * 0.42; vx *= 0.72; vz *= 0.72; }
    }
    const d2 = x * x + z * z, R = fenceR(x, z);
    if (!hr && d2 > R * R) {
      if (y > 3.2 && bounceT < 0) hr = true; // over the wall on the fly
      else { const d = Math.sqrt(d2), nx = x / d, nz = z / d, vn = vx * nx + vz * nz; if (vn > 0) { vx -= 1.3 * vn * nx; vz -= 1.3 * vn * nz; } x = nx * (R - 0.05); z = nz * (R - 0.05); }
    }
    if (i % 5 === 0) pts.push([r2(x), r2(y), r2(z)]);
    if (hr && rolling) break;
  }
  return { pts, bounceT, hr };
}

// bases: [first, second, third] occupied or not. Returns the whole play: who fields it, who is out, who scores.
function resolvePlay(v0, bases, outs) {
  const fl = flight(v0), pts = fl.pts, b = bases.map(Boolean);
  const res = { kind: '', text: '', nb: 0, outs: 0, runs: 0, bases: [0, 0, 0], pts, fi: -1, tF: 0, pos: null, runners: [], thr: [], dur: 0 };
  const finish = (noRuns) => {
    const nb = [0, 0, 0], moved = new Set(res.runners.map(r => r.f)); let runs = 0;
    b.forEach((on, i) => { if (on && !moved.has(i + 1)) nb[i] = 1; });
    for (const r of res.runners) { if (r.out) continue; if (r.to >= 4) runs++; else nb[r.to - 1] = 1; }
    res.bases = nb; res.runs = noRuns ? 0 : runs;
    let end = res.tF + 1; for (const r of res.runners) end = Math.max(end, r.t1); for (const q of res.thr) end = Math.max(end, q.t1);
    res.dur = r2(end + 0.7);
    for (const r of res.runners) { r.t0 = r2(r.t0); r.t1 = r2(r.t1); } for (const q of res.thr) { q.t0 = r2(q.t0); q.t1 = r2(q.t1); }
    return res;
  };
  if (fl.hr) {
    res.kind = 'hr'; res.text = 'HOME RUN!'; res.tF = (pts.length - 1) * STEP;
    res.runners.push({ f: 0, to: 4, t0: 0.5, t1: 0.5 + 4 * 1.6 }); b.forEach((on, i) => { if (on) res.runners.push({ f: i + 1, to: 4, t0: 0.5, t1: 0.5 + (3 - i) * 1.6 }); });
    return finish();
  }
  // who gets to the ball first?
  let fi = -1, tF = 0, pos = null;
  for (let k = 1; k < 300 && fi < 0; k++) {
    const t = k * STEP, p = pts[Math.min(k, pts.length - 1)]; let best = 1e9;
    if (p[1] > 2.7) continue;
    FIELDERS.forEach((f, i) => {
      if (f.late && t < f.late) return;
      const d = Math.sqrt((f.x - p[0]) * (f.x - p[0]) + (f.z - p[2]) * (f.z - p[2]));
      if (d <= Math.max(0, t - f.re) * f.sp + f.reach && d < best) { best = d; fi = i; tF = t; pos = [p[0], p[2]]; }
    });
  }
  if (fi < 0) { fi = 7; tF = 14; const p = pts[pts.length - 1]; pos = [p[0], p[2]]; }
  const F = FIELDERS[fi], caught = fl.bounceT < 0 || tF < fl.bounceT;
  res.fi = fi; res.tF = r2(tF); res.pos = pos; res.pts = pts.slice(0, Math.min(pts.length, Math.round(tF / STEP) + 1));
  const thr = (from, base, t0, speed = THROW) => { const t1 = t0 + dist2(from, BASES[base]) / speed; res.thr.push({ a: from, b: base, t0, t1 }); return t1; };

  if (caught) {
    res.kind = 'out'; res.outs = 1; res.text = tF < 1.5 && F.inf ? 'Line out' : F.inf ? 'Pop out' : 'Fly out';
    if (outs + 1 < 3 && !F.inf) { // runners may tag up on a deep fly
      let third = b[2];
      if (b[2] && 0.25 + BASE_T < 1 + dist2(pos, BASES[0]) / THROW_OUT - 0.1) { res.runners.push({ f: 3, to: 4, t0: tF + 0.25, t1: tF + 0.25 + BASE_T }); thr(pos, 0, tF + 1, THROW_OUT); res.text = 'Sacrifice fly'; third = false; }
      if (b[1] && !third && 0.25 + BASE_T < 1 + dist2(pos, BASES[3]) / THROW_OUT - 0.3) { res.runners.push({ f: 2, to: 3, t0: tF + 0.25, t1: tF + 0.25 + BASE_T }); if (!res.thr.length) thr(pos, 3, tF + 1, THROW_OUT); }
    }
    if (!res.thr.length) thr(pos, 2, tF + 0.9, F.inf ? THROW : THROW_OUT);
    return finish();
  }
  const tB1 = 0.35 + BASE_T, f2 = b[0] && b[1], f3 = f2 && b[2];
  const forced = () => { if (b[0]) res.runners.push({ f: 1, to: 2, t0: 0.15, t1: BASE_T - 0.5 }); if (f2) res.runners.push({ f: 2, to: 3, t0: 0.15, t1: BASE_T - 0.5 }); if (f3) res.runners.push({ f: 3, to: 4, t0: 0.15, t1: BASE_T - 0.5 }); };
  if (F.inf && dist2(pos, BASES[0]) < 52) { // an infielder has it: can they throw the batter out?
    const t1 = tF + 0.55 + dist2(pos, BASES[1]) / THROW;
    if (t1 < tB1) {
      const t2 = tF + 0.5 + dist2(pos, BASES[2]) / THROW;
      if (b[0] && outs < 2 && t2 < BASE_T - 1.1) { // get the runner at second, then try for the batter too
        thr(pos, 2, tF + 0.5); const relay = t2 + 0.55 + BASE / THROW; res.thr.push({ a: BASES[2], b: 1, t0: t2 + 0.55, t1: relay });
        res.runners.push({ f: 1, to: 2, t0: 0.15, t1: t2, out: true });
        if (f2) res.runners.push({ f: 2, to: 3, t0: 0.15, t1: BASE_T - 0.5 }); if (f3) res.runners.push({ f: 3, to: 4, t0: 0.15, t1: BASE_T - 0.5 });
        if (relay < tB1) { res.kind = 'out'; res.outs = 2; res.text = 'Double play!'; res.runners.push({ f: 0, to: 1, t0: 0.35, t1: relay, out: true }); return finish(outs + 2 >= 3); }
        res.kind = 'out'; res.outs = 1; res.text = "Fielder's choice"; res.runners.push({ f: 0, to: 1, t0: 0.35, t1: tB1 }); return finish();
      }
      thr(pos, 1, tF + 0.55);
      res.kind = 'out'; res.outs = 1; res.text = 'Ground out'; res.runners.push({ f: 0, to: 1, t0: 0.35, t1: t1, out: true }); forced();
      return finish(outs + 1 >= 3);
    }
    thr(pos, 1, tF + 0.55);
    res.kind = 'hit'; res.nb = 1; res.text = 'Infield single'; res.runners.push({ f: 0, to: 1, t0: 0.35, t1: tB1 }); forced();
    return finish();
  }
  // it dropped in the outfield: how many bases?
  const tThr = base => tF + 1 + dist2(pos, BASES[base]) / THROW_OUT;
  let nb = 1; while (nb < 4 && 0.35 + (nb + 1) * BASE_T < tThr(nb + 1 > 3 ? 0 : nb + 1) - 0.2) nb++;
  const wait = fl.bounceT > 2.5 ? 0.6 : 0.15; // on a high fly, runners hold up to see if it is caught
  let ahead = 5; // where the runner in front ends up (4 or more: home, or nobody in front)
  for (let i = 2; i >= 0; i--) {
    if (!b[i]) continue;
    const from = i + 1, cap = ahead >= 4 ? 4 : ahead - 1; // a runner cannot pass or share a base with the one in front
    let to = Math.min(cap, from + nb);
    while (to < cap && wait + (to + 1 - from) * BASE_T - 0.7 < tThr(to + 1 > 3 ? 0 : to + 1) - 0.3) to++; // take an extra base if the throw cannot beat them
    res.runners.push({ f: from, to, t0: wait, t1: wait + (to - from) * BASE_T - 0.7 });
    ahead = to;
  }
  res.runners.push({ f: 0, to: nb, t0: 0.35, t1: 0.35 + nb * BASE_T });
  thr(pos, nb >= 3 ? 0 : nb + 1, tF + 1, THROW_OUT);
  res.kind = 'hit'; res.nb = nb; res.text = ['', 'Single', 'Double', 'Triple', 'Inside-the-park home run!'][nb];
  return finish();
}

// did the bat meet the ball? sw: { pw: power swing?, cx, cy: where the bat is, bt: seconds after release }
function contact(tx, ty, dur, sw) {
  const dt = sw.bt - dur;
  if (Math.abs(dt) > SWING_WIN) return { kind: 'miss', why: dt < 0 ? 'early' : 'late' };
  const R = BAT[sw.pw ? 1 : 0], ex = (tx - sw.cx) / (R * 1.5), ey = (ty - sw.cy) / R, d = Math.sqrt(ex * ex + ey * ey);
  if (d > 1) return { kind: 'miss', why: 'off' };
  if (d > 0.94) return { kind: 'foul' };
  const spray = dt / SWING_WIN * 60 + ex * 9 + gauss() * 4; // early pulls it to left field, late pushes it to right
  if (Math.abs(spray) > 45) return { kind: 'foul', why: dt < 0 ? 'early' : 'late' };
  const la = clamp(14 + ey * 24 + gauss() * 4, -20, 62), q = 1 - d * d, tq = 1 - Math.abs(dt) / SWING_WIN;
  const ev = (sw.pw ? 54 : 48) * (0.66 + 0.34 * q) * (0.84 + 0.16 * tq);
  const a = spray * Math.PI / 180, l = la * Math.PI / 180, h = ev * Math.cos(l);
  return { kind: 'play', v0: [r3(h * Math.sin(a)), r3(ev * Math.sin(l)), r3(-h * Math.cos(a))] };
}

// ============================================================
//  The ballpark
// ============================================================
function buildPark() {
  const scene = new T.Scene(); gfx.lights(scene, 0x8fc9ff, 1.5, 2.0);
  const W = 2048, SPAN = 300, Z0 = -220, px = x => (x + SPAN / 2) / SPAN * W, pz = z => (z - Z0) / SPAN * W;
  const tex = gfx.tex(W, W, g => {
    g.fillStyle = '#5b6068'; g.fillRect(0, 0, W, W);
    // the fair-territory fan plus foul ground, out to the wall
    const fan = (shrink, color) => { g.fillStyle = color; g.beginPath(); g.moveTo(px(0), pz(14)); for (let a = -75; a <= 75; a += 1) { const r = Math.PI * a / 180, x = Math.sin(r), z = -Math.cos(r), R = (Math.abs(a) <= 45 ? fenceR(x, z) : 98 - (Math.abs(a) - 45) * 2.2) - shrink; g.lineTo(px(x * R), pz(z * R)); } g.closePath(); g.fill(); };
    fan(0, '#9a7448'); fan(4.5, '#3f9440');
    for (let i = 0; i < 15; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,.045)' : 'rgba(0,0,0,.04)'; g.beginPath(); g.arc(px(0), pz(0), (pz(0) - pz(-6)) * (i + 6), -Math.PI * 0.80, -Math.PI * 0.20); g.arc(px(0), pz(0), (pz(0) - pz(-6)) * (i + 5), -Math.PI * 0.20, -Math.PI * 0.80, true); g.fill(); }
    g.fillStyle = '#b98652'; g.beginPath(); g.arc(px(0), pz(-18.4), px(29) - px(0), 0, 7); g.fill();          // infield dirt
    g.fillStyle = '#3f9440'; g.beginPath(); g.moveTo(px(0), pz(-3)); g.lineTo(px(D - 3), pz(-D)); g.lineTo(px(0), pz(-2 * D + 3)); g.lineTo(px(-D + 3), pz(-D)); g.closePath(); g.fill(); // infield grass
    g.fillStyle = '#b98652'; g.beginPath(); g.arc(px(0), pz(-18.4), px(2.8) - px(0), 0, 7); g.fill();          // mound
    g.beginPath(); g.arc(px(0), pz(0), px(4.2) - px(0), 0, 7); g.fill();                                       // around home
    g.strokeStyle = '#f4f4f0'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(px(0), pz(0)); g.lineTo(px(98 * Math.SQRT1_2), pz(-98 * Math.SQRT1_2)); g.moveTo(px(0), pz(0)); g.lineTo(px(-98 * Math.SQRT1_2), pz(-98 * Math.SQRT1_2)); g.stroke();
  });
  gfx.ground(scene, SPAN, SPAN, tex, 0, Z0 + SPAN / 2);
  // close-up patch around home plate so the batter's view is sharp
  const home = gfx.tex(512, 512, (g, w) => {
    const s = w / 10, c = w / 2; g.fillStyle = '#b98652'; g.fillRect(0, 0, w, w);
    g.strokeStyle = '#f4f4f0'; g.lineWidth = 5; g.strokeRect(c - 1.9 * s, c - 0.9 * s, 1.2 * s, 1.8 * s); g.strokeRect(c + 0.7 * s, c - 0.9 * s, 1.2 * s, 1.8 * s);
    g.fillStyle = '#f7f7f4'; g.beginPath(); g.moveTo(c - 0.216 * s, c - 0.216 * s); g.lineTo(c + 0.216 * s, c - 0.216 * s); g.lineTo(c + 0.216 * s, c); g.lineTo(c, c + 0.216 * s); g.lineTo(c - 0.216 * s, c); g.closePath(); g.fill();
  });
  const patch = gfx.ground(scene, 5.6, 5.6, home, 0, 0, 0.012); patch.material.polygonOffset = true; patch.material.polygonOffsetFactor = -2;
  for (let i = 1; i <= 3; i++) gfx.box(scene, 0.45, 0.1, 0.45, 0xf7f7f4, BASES[i][0], 0.05, BASES[i][1]).rotation.y = Math.PI / 4;
  gfx.box(scene, 0.6, 0.06, 0.16, 0xf7f7f4, 0, 0.28, -18.44);
  // outfield wall, stands, foul poles
  const crowd = gfx.tex(256, 64, (g, w, h) => { g.fillStyle = '#39404f'; g.fillRect(0, 0, w, h); const cols = ['#e0483c', '#3c7be0', '#f2c14e', '#f4f4f0', '#5cc46a', '#c9a27a']; for (let i = 0; i < 900; i++) { g.fillStyle = cols[i % 6]; g.fillRect(Math.random() * w, Math.random() * h, 3, 3); } });
  crowd.wrapS = T.RepeatWrapping;
  const standMat = (rx = 0.3) => { const t = crowd.clone(); t.repeat.set(rx, 1); t.offset.x = Math.random(); t.needsUpdate = true; return new T.MeshLambertMaterial({ map: t }); }; // each block of seats shows its own slice, at a scale where people are dots, not streaks
  for (let a = -45; a < 45; a += 3) {
    const r0 = Math.PI * a / 180, r1 = Math.PI * (a + 3) / 180, mid = (r0 + r1) / 2, x = Math.sin(mid), z = -Math.cos(mid), R = fenceR(x, z), len = R * (r1 - r0) + 0.6;
    const wall = gfx.box(scene, len, 3.2, 0.5, 0x1f5a36, x * R, 1.6, z * R); wall.rotation.y = -mid;
    const top = gfx.box(scene, len, 0.2, 0.55, 0xf2c14e, x * R, 3.2, z * R); top.rotation.y = -mid;
    const st = gfx.box(scene, len + 1.5, 13, 12, standMat(), x * (R + 9), 6.5, z * (R + 9)); st.rotation.y = -mid; st.rotation.x = 0;
  }
  for (const s of [-1, 1]) gfx.box(scene, 0.4, 16, 0.4, 0xf2c14e, s * 98 * Math.SQRT1_2, 8, -98 * Math.SQRT1_2);
  for (const s of [-1, 1]) { const st = gfx.box(scene, 70, 10, 10, standMat(3.5), s * 56, 5, -30); st.rotation.y = s * Math.PI / 4; } // along the foul lines
  gfx.box(scene, 26, 9, 2, 0x10151f, 0, 12, -132); gfx.box(scene, 24, 7, 0.4, 0x1c2a44, 0, 12, -130.8);
  return scene;
}

const sport = SP.sports.baseball = {
  name: 'Baseball', icon: '⚾', teams: true,
  blurb: 'Pitch with a timing bar, hit with a bat cursor. Fielding is automatic.',
  lengths: INNINGS.map(n => n + ' innings'),
  lineup: (a, b) => `Red ${a ? '(' + a + (a > 1 ? ' players taking turns)' : ' player)') : '(bot)'} bats first against Blue ${b ? '(' + b + (b > 1 ? ' players taking turns)' : ' player)') : '(bot)'}.`,
  keys: 'Pitch: <kbd>←</kbd><kbd>→</kbd> pick, arrows aim, <kbd>Space</kbd> confirm<br>Bat: arrows move, <kbd>S</kbd> contact, <kbd>D</kbd> power',
  help: '<li><b>Pitching</b> — <kbd>←</kbd><kbd>→</kbd> or <kbd>1</kbd>–<kbd>5</kbd> pick the pitch, <kbd>Space</kbd> to confirm</li><li>Arrows move the target, <kbd>Space</kbd> to confirm</li><li><kbd>Space</kbd> stop the bar in the green. Miss it and the pitch floats down the middle.</li><li><b>Batting</b> — the red ring shows where the pitch is heading as soon as the pitcher winds up. Put your bat over it with the arrows.</li><li>Swing when the ring has shrunk onto its red dot: <kbd>S</kbd> contact swing (the whole bat) &nbsp; <kbd>D</kbd> power swing (only the inner circle, but home runs)</li><li>Early pulls the ball left, late pushes it right. Breaking balls drift a little on the way in.</li><li>Fielders and runners move by themselves. Teammates take turns batting; the pitcher changes every inning.</li>',
  _test: { flight, resolvePlay, contact, PITCHES, inZone, FIELDERS, BOT_BAT },
  create(ctx) {
    const { setup, isHost, myId } = ctx, INN = INNINGS[setup.len], diff = setup.diff;
    const users = [0, 1].map(t => setup.players.filter(p => p.team === t).map(p => p.id));
    const names = new Map(setup.players.map(p => [p.id, p.name]));
    const nameOf = (id, team) => id > 0 ? names.get(id) || 'Player' : SP.TEAMS[team].name + ' bot';
    const human = id => id > 0 && (users[0].includes(id) || users[1].includes(id)) && !SP.debug.auto;

    // ---------- scene ----------
    const scene = buildPark(), camera = new T.PerspectiveCamera(20, 1, 0.1, 500);
    const flat = c => new T.MeshBasicMaterial({ color: c, transparent: true, depthTest: false, side: T.DoubleSide });
    const zoneG = new T.Group(); scene.add(zoneG);
    { const pts = []; const L = (a, b, c, d) => pts.push(new T.Vector3(a, b, 0), new T.Vector3(c, d, 0));
      L(ZONE.x0, ZONE.y0, ZONE.x1, ZONE.y0); L(ZONE.x1, ZONE.y0, ZONE.x1, ZONE.y1); L(ZONE.x1, ZONE.y1, ZONE.x0, ZONE.y1); L(ZONE.x0, ZONE.y1, ZONE.x0, ZONE.y0);
      const frame = new T.LineSegments(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.9 })); frame.renderOrder = 6; zoneG.add(frame);
      const inner = []; const M = (a, b, c, d) => inner.push(new T.Vector3(a, b, 0), new T.Vector3(c, d, 0)); const w = (ZONE.x1 - ZONE.x0) / 3, h = (ZONE.y1 - ZONE.y0) / 3;
      for (let i = 1; i < 3; i++) { M(ZONE.x0 + w * i, ZONE.y0, ZONE.x0 + w * i, ZONE.y1); M(ZONE.x0, ZONE.y0 + h * i, ZONE.x1, ZONE.y0 + h * i); }
      const grid = new T.LineSegments(new T.BufferGeometry().setFromPoints(inner), new T.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.28 })); grid.renderOrder = 6; zoneG.add(grid); }
    const mk = (geo, color, order = 7) => { const m = new T.Mesh(geo, flat(color)); m.renderOrder = order; m.visible = false; zoneG.add(m); return m; };
    const target = mk(new T.RingGeometry(0.045, 0.062, 24), 0xffd23f);                // the pitcher's aim
    const bat = mk(new T.RingGeometry(0.91, 1, 40), 0x7fe3ff);                        // the batter's bat
    const batIn = mk(new T.RingGeometry(0.93, 1, 32), 0x7fe3ff); batIn.material.opacity = 0.55;   // the smaller power-swing bat
    const batDot = mk(new T.CircleGeometry(0.012, 12), 0x7fe3ff);
    const track = mk(new T.RingGeometry(0.88, 1, 28), 0xff5a4a);                       // where the pitch is heading
    const trackDot = mk(new T.CircleGeometry(0.03, 16), 0xff5a4a, 8);
    const landed = mk(new T.CircleGeometry(0.037, 16), 0xffffff);                      // where it crossed the plate
    const swung = mk(new T.RingGeometry(0.86, 1, 32), 0xffffff, 6);
    const ball = gfx.ball(1, 0xfafafa, scene), ballShadow = gfx.blob(scene, 0.3);
    let fielders = [], runners = [], batter = null, batSwing = null, batTilt = null;
    function dress(batTeam) { // put the right uniforms on the field
      for (const d of [...fielders, ...runners, batter]) if (d) scene.remove(d);
      const ft = SP.TEAMS[1 - batTeam], bt = SP.TEAMS[batTeam];
      fielders = FIELDERS.map(f => { const d = gfx.dude({ shirt: ft.color, shorts: 0xe9e9e4, pants: true, cap: ft.dark, sleeves: true, glove: 0x7a4a22 }); d.position.set(f.x, 0, f.z); d.rotation.y = Math.atan2(-f.x, -f.z); scene.add(d); gfx.blob(d, 0.4); return d; });
      runners = [0, 1, 2].map(() => { const d = gfx.dude({ shirt: bt.color, shorts: 0xe9e9e4, pants: true, cap: bt.dark, sleeves: true }); d.visible = false; scene.add(d); gfx.blob(d, 0.4); return d; });
      batter = gfx.dude({ shirt: bt.color, shorts: 0xe9e9e4, pants: true, cap: bt.dark, sleeves: true }); scene.add(batter); gfx.blob(batter, 0.4);
      batSwing = new T.Group(); batSwing.position.set(-0.3, 1.3, 0.25); batter.add(batSwing);
      batTilt = new T.Group(); batSwing.add(batTilt); gfx.box(batTilt, 0.07, 0.95, 0.07, 0xc9a27a, 0, 0.5, 0);
    }

    // ---------- HUD ----------
    $('hudTop').innerHTML = SP.scoreboard('') + '<div class="sb"><div class="bb-bases"><i></i><i></i><i></i></div><div class="bb-count"><div class="b">B<i></i><i></i><i></i></div><div class="s">S<i></i><i></i></div><div class="o">O<i></i><i></i></div></div></div>';
    $('hudSport').innerHTML = '<div id="bbCall"></div><div id="bbWho"></div><div id="bbPitches" hidden></div><div class="hint" id="bbHint"></div>';
    const hud = { top: $('hudTop') };
    function drawHud() {
      SP.setText('sc0', V.score[0]); SP.setText('sc1', V.score[1]);
      $('sbMid').innerHTML = (V.half ? '▼ ' : '▲ ') + V.inn + '<small>' + (V.inn > INN ? 'extra' : 'of ' + INN) + '</small>';
      hud.top.querySelectorAll('.bb-bases i').forEach((el, i) => el.classList.toggle('on', !!V.bases[i]));
      const dots = (sel, n) => hud.top.querySelectorAll(sel + ' i').forEach((el, i) => el.classList.toggle('on', i < n));
      dots('.bb-count .b', V.balls); dots('.bb-count .s', V.strikes); dots('.bb-count .o', V.outs);
      $('bbWho').innerHTML = `Pitching: <b style="color:${SP.TEAMS[1 - V.half].css}">${esc(nameOf(V.pid, 1 - V.half))}</b><br>Batting: <b style="color:${SP.TEAMS[V.half].css}">${esc(nameOf(V.bid, V.half))}</b>`;
    }
    const call = (txt, color = '#fff') => { const el = $('bbCall'); el.textContent = txt; el.style.color = color; };

    // ---------- what this screen is showing ----------
    let V = { inn: 1, half: 0, outs: 0, balls: 0, strikes: 0, bases: [0, 0, 0], score: [0, 0], bid: 0, pid: 0 };
    let mode = 'wait';                 // wait | pitch (pitcher choosing) | fly | res | play | side
    let dressed = -1, view = 'pitch', modeT = 0;
    let pstep = '', psel = { k: 0, x: 0, y: 0.8 }, gT = 0;   // my pitching choices
    let cur = { x: 0, y: 0.8 }, swingSent = false, swingAnim = -1; // my bat
    let P = null, pT = 0;              // the pitch in the air: { k, tx, ty, ax, ay, dur }, and seconds since the wind-up began
    let play = null, pending = null;   // the play being replayed; the state to show when it ends
    const iPitch = () => V.pid === myId && human(myId), iBat = () => V.bid === myId && human(myId);

    function setHint() {
      let h = '';
      if (mode === 'pitch') {
        if (iPitch()) h = { type: '← → or 1–5: pick a pitch · Space: confirm', loc: 'Arrows: aim · Space: confirm', gauge: 'Space: stop the bar in the green!', sent: '' }[pstep] || '';
        else if (iBat()) h = 'Arrows: move the bat · S: contact swing · D: power swing';
        else h = esc(nameOf(V.pid, 1 - V.half)) + ' is choosing a pitch…';
      } else if (mode === 'fly' && iBat() && !swingSent) h = 'S: contact swing · D: power swing';
      $('bbHint').innerHTML = h;
      $('bbPitches').hidden = !(mode === 'pitch' && iPitch() && pstep === 'type');
    }
    function drawPitches() { $('bbPitches').innerHTML = PITCHES.map((p, i) => `<div class="${i === psel.k ? 'on' : ''}">${i + 1} ${p.name}<small>${p.kmh} km/h</small></div>`).join(''); }
    function placeBases() {
      runners.forEach((d, i) => { d.visible = !!V.bases[i]; d.position.set(BASES[i + 1][0], 0, BASES[i + 1][1]); d.rotation.y = Math.atan2(BASES[i + 2][0] - BASES[i + 1][0], BASES[i + 2][1] - BASES[i + 1][1]); gfx.pose(d, 0, 0, 0, 0); });
      fielders.forEach((d, i) => { const f = FIELDERS[i]; d.position.set(f.x, 0, f.z); d.rotation.y = Math.atan2(-f.x, -f.z); gfx.pose(d, 0.2, 0.2, 0, 0, 0.15); });
      fielders[0].rotation.y = 0;
      batter.visible = true; batter.position.set(-0.85, 0, 0.05); batter.rotation.y = Math.PI / 2; gfx.pose(batter, 0.9, 0.9, 0, 0, 0.1);
      batSwing.visible = true; batSwing.rotation.y = -2.3; batTilt.rotation.x = 0.45;
    }
    function newPitch(s) { // a fresh pitch is about to be chosen
      V = s; if (dressed !== V.half) { dress(V.half); dressed = V.half; }
      mode = 'pitch'; modeT = 0; view = 'pitch'; P = null; play = null; pending = null; swingSent = false; swingAnim = -1;
      pstep = iPitch() ? 'type' : ''; psel = { k: psel.k, x: 0, y: 0.8 }; cur = { x: 0, y: 0.8 };
      placeBases(); drawHud(); drawPitches(); setHint(); call(''); SP.gauge.hide();
      ball.visible = false; ballShadow.visible = false; track.visible = trackDot.visible = false; landed.visible = false; swung.visible = false;
      if (iPitch() && V.balls + V.strikes === 0) SP.toast('You are pitching', '#ffd23f'); else if (iBat() && V.balls + V.strikes === 0) SP.toast('You are batting', '#7fe3ff');
    }
    function pitchKey(code) {
      if (pstep === 'type') {
        if (code === 'ArrowLeft') psel.k = (psel.k + PITCHES.length - 1) % PITCHES.length;
        else if (code === 'ArrowRight') psel.k = (psel.k + 1) % PITCHES.length;
        else if (/^Digit[1-5]$/.test(code)) { psel.k = +code[5] - 1; pstep = 'loc'; }
        else if (code === 'Space' || code === 'Enter') pstep = 'loc';
        else return;
        SP.sfx.click(); drawPitches();
      } else if (pstep === 'loc' && (code === 'Space' || code === 'Enter')) { pstep = 'gauge'; gT = 0; SP.gauge.show(PITCHES[psel.k].name.toUpperCase() + ' — stop it in the green', 0.72, 0.9, 0.79, 0.83); SP.sfx.click(); }
      else if (pstep === 'gauge' && (code === 'Space' || code === 'Enter')) throwIt();
      setHint();
    }
    function gaugeV() { return gT < 1 ? gT : Math.max(0, 2 - gT); }
    function throwIt() {
      const v = gaugeV(), ok = v >= 0.79 && v <= 0.83 ? 2 : v >= 0.72 && v <= 0.9 ? 1 : 0;
      pstep = 'sent'; SP.gauge.hide(); setHint();
      if (ok === 2) SP.toast('Perfect!', '#b6ff7a', 0.8); else if (!ok) SP.toast('Missed the green — down the middle', '#ff7a6e', 1.2);
      ctx.send({ t: 'pitch', k: psel.k, x: r3(psel.x), y: r3(psel.y), ok });
    }
    function swing(pw) {
      if (swingSent || mode !== 'fly' || !P) return;
      swingSent = true; swingAnim = 0; SP.sfx.whoosh(); setHint();
      ctx.send({ t: 'swing', pw, cx: r3(cur.x), cy: r3(cur.y), bt: r3(pT - WINDUP) });
    }

    // ---------- host: the umpire ----------
    const S = { inn: 1, half: 0, outs: 0, balls: 0, strikes: 0, bases: [0, 0, 0], score: [0, 0] };
    const order = [0, 0], rot = [0, 0];
    const H = { ph: 'idle', t: 0, wait: 0, P: null, bot: undefined, botAt: 0, over: null, side: false };
    const who = () => { const bt = S.half, ft = 1 - S.half; return { bid: users[bt].length ? users[bt][order[bt] % users[bt].length] : 0, pid: users[ft].length ? users[ft][rot[ft] % users[ft].length] : 0 }; };
    const snap = () => ({ inn: S.inn, half: S.half, outs: S.outs, balls: S.balls, strikes: S.strikes, bases: S.bases.slice(), score: S.score.slice(), ...who() });
    function hostNext() { H.ph = 'pitch'; H.t = 0; H.botAt = 1.3 + Math.random() * 1.2; ctx.emit({ t: 'st', s: snap() }); }
    function botPitch() {
      const k = (Math.random() * PITCHES.length) | 0, wantStrike = S.balls === 3 || Math.random() > 0.34;
      let x, y;
      if (wantStrike) { const edge = [0.45, 0.75, 0.95][diff]; x = (Math.random() < 0.5 ? -1 : 1) * edge * 0.22 * (0.4 + 0.6 * Math.random()); y = 0.81 + (Math.random() < 0.5 ? -1 : 1) * edge * 0.27 * (0.4 + 0.6 * Math.random()); }
      else { const side = Math.random(); x = side < 0.5 ? (Math.random() < 0.5 ? -1 : 1) * (0.31 + Math.random() * 0.1) : (Math.random() - 0.5) * 0.4; y = side < 0.5 ? 0.5 + Math.random() * 0.6 : (Math.random() < 0.6 ? 0.36 - Math.random() * 0.1 : 1.24 + Math.random() * 0.1); }
      return { k, x, y, ok: Math.random() < [0.72, 0.87, 0.96][diff] ? 1 : 0, slow: BOT_SLOW[diff] };
    }
    function hostPitch(m, slow = 1) { // slow: only the host's own bot pitcher passes this
      if (H.ph !== 'pitch') return;
      const k = clamp(m.k | 0, 0, PITCHES.length - 1), pt = PITCHES[k], ok = m.ok | 0;
      let tx = clamp(+m.x || 0, AIM.x0, AIM.x1), ty = clamp(+m.y || 0.8, AIM.y0, AIM.y1), brk = 1, dur = pt.dur * slow;
      if (!ok) { tx = gauss() * 0.04; ty = 0.82 + gauss() * 0.04; brk = 0.45; dur *= 1.1; } // missed the green: a slow one down the middle
      else if (ok === 2) dur *= 0.95;
      H.P = { k, tx: r3(tx), ty: r3(ty), ax: r3(tx - pt.bx * brk), ay: r3(ty - pt.by * brk), dur: r3(dur), ok };
      H.ph = 'fly'; H.t = 0; H.bot = undefined;
      const { bid } = who();
      if (!human(bid)) { // a bot batter decides now, swings later
        const strike = inZone(tx, ty), off = Math.max(ZONE.x0 - tx, tx - ZONE.x1, ZONE.y0 - ty, ty - ZONE.y1, 0);
        const pSwing = strike ? [0.6, 0.74, 0.86][diff] : off < 0.12 ? [0.4, 0.27, 0.14][diff] : [0.14, 0.06, 0.02][diff];
        H.bot = Math.random() < pSwing ? { pw: Math.random() < 0.4 ? 1 : 0, cx: tx + gauss() * BOT_BAT.aim[diff], cy: ty + gauss() * BOT_BAT.aim[diff], bt: dur + gauss() * BOT_BAT.time[diff] } : null;
      }
      ctx.emit({ t: 'throw', p: H.P });
    }
    function hostResolve(sw) { // sw: the swing, or null if the batter let it go
      if (H.ph !== 'fly') return;
      const p = H.P, bt = S.half; let callName, text = '', pl = null, done = false;
      const c = sw ? contact(p.tx, p.ty, p.dur, sw) : null;
      if (!sw) callName = inZone(p.tx, p.ty) ? 'strike' : 'ball'; else callName = c.kind;
      if (callName === 'ball') { S.balls++; text = 'Ball ' + S.balls; if (S.balls >= 4) { text = 'Ball four — walk'; done = true; if (S.bases[0] && S.bases[1] && S.bases[2]) S.score[bt]++; if (S.bases[0] && S.bases[1]) S.bases[2] = 1; if (S.bases[0]) S.bases[1] = 1; S.bases[0] = 1; } }
      else if (callName === 'strike' || callName === 'miss') { S.strikes++; text = callName === 'miss' ? 'Swing and a miss' : 'Strike ' + S.strikes; if (S.strikes >= 3) { text = 'Strikeout!'; S.outs++; done = true; } }
      else if (callName === 'foul') { if (S.strikes < 2) S.strikes++; text = 'Foul ball'; }
      else { pl = resolvePlay(c.v0, S.bases, S.outs); S.outs += pl.outs; S.score[bt] += pl.runs; S.bases = pl.bases.slice(); text = pl.text; done = true; }
      if (done) { S.balls = 0; S.strikes = 0; order[bt]++; }
      H.side = S.outs >= 3;
      H.over = S.half === 1 && S.inn >= INN && S.score[1] > S.score[0] ? 'walkoff' : null;
      H.ph = 'res'; H.t = 0; H.wait = pl ? pl.dur + 1.2 : 1.7;
      ctx.emit({ t: 'res', call: callName, text, sw: sw ? { pw: sw.pw ? 1 : 0, cx: r3(sw.cx), cy: r3(sw.cy) } : null, why: c && c.why || '', play: pl, after: snap(), runs: pl ? pl.runs : 0 });
    }
    function hostAdvance() {
      const finish = () => {
        const [a, b] = S.score, w = a === b ? -1 : a > b ? 0 : 1; H.ph = 'over';
        ctx.end({ title: w < 0 ? 'DRAW' : SP.TEAMS[w].name.toUpperCase() + ' WINS', sub: a + ' – ' + b, winners: w < 0 ? [] : users[w].slice(),
          rows: [['Red', a, w === 0], ['Blue', b, w === 1], ['Innings', S.inn + (S.inn > INN ? ' (extra)' : '')]] });
      };
      if (H.over) return finish();
      if (!H.side) return hostNext();
      if (S.half === 0) { if (S.inn >= INN && S.score[1] > S.score[0]) return finish(); S.half = 1; }
      else { if (S.inn >= INN && (S.score[0] !== S.score[1] || S.inn >= INN + EXTRA)) return finish(); S.inn++; S.half = 0; }
      S.outs = 0; S.balls = 0; S.strikes = 0; S.bases = [0, 0, 0]; rot[1 - S.half]++;
      H.ph = 'side'; H.t = 0; ctx.emit({ t: 'side', s: snap() });
    }

    // ---------- replaying a batted ball ----------
    const basePath = (f, to, u) => {
      const n = to - f, s = clamp(u, 0, 1) * n, i = Math.min(Math.floor(s), n - 1), a = i === 0 && f === 0 ? [-0.85, 0.05] : BASES[f + i], b = BASES[f + i + 1], k = s - i;
      return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), Math.atan2(b[0] - a[0], b[1] - a[1])];
    };
    function animatePlay(dt) {
      const pl = play, t = modeT;
      // ball
      let bp;
      if (t <= pl.tF || pl.kind === 'hr') { const s = Math.min(t / STEP, pl.pts.length - 1), i = Math.min(Math.floor(s), pl.pts.length - 2), a = pl.pts[i], b = pl.pts[i + 1] || a, k = clamp(s - i, 0, 1); bp = [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]; }
      else {
        let q = null, prev = null; for (const th of pl.thr) { if (t >= th.t0) q = th; if (t >= th.t1) prev = th; }
        if (q && t < q.t1) { const k = (t - q.t0) / (q.t1 - q.t0), b = BASES[q.b]; bp = [lerp(q.a[0], b[0], k), 1.5 + Math.sin(k * Math.PI) * 2.5, lerp(q.a[1], b[1], k)]; }
        else if (prev) { const b = BASES[prev.b]; bp = [b[0], 1.3, b[1]]; }
        else bp = [pl.pos[0], 1.3, pl.pos[1]];
      }
      ball.position.set(bp[0], bp[1], bp[2]); ball.scale.setScalar(0.22); ball.visible = true;
      ballShadow.visible = true; ballShadow.position.set(bp[0], 0.03, bp[2]);
      if (!pl.caughtSnd && pl.fi >= 0 && t >= pl.tF) { pl.caughtSnd = true; SP.sfx.glove(); }
      // fielders: the one who gets it runs to it, others cover the bases
      fielders.forEach((d, i) => {
        const f = FIELDERS[i]; let tx = f.x, tz = f.z, k = 0;
        if (i === pl.fi) { tx = pl.pos[0]; tz = pl.pos[1]; k = clamp((t - f.re) / Math.max(0.1, pl.tF - f.re), 0, 1); }
        else { // catcher: home, first baseman: first, shortstop: second, third baseman: third; a neighbour steps in for whoever went for the ball
          const base = i === 1 ? 0 : i === 2 ? 1 : i === 4 ? 2 : i === 5 ? 3 : i === 3 ? (pl.fi === 4 ? 2 : -1) : i === 0 ? (pl.fi === 2 ? 1 : -1) : -1;
          if (base >= 0 && pl.kind !== 'hr') { tx = BASES[base][0]; tz = BASES[base][1]; k = clamp((t - 0.3) / 1.6, 0, 1); } }
        const x = lerp(f.x, tx, k), z = lerp(f.z, tz, k);
        if (k > 0 && k < 1) { d.rotation.y = Math.atan2(tx - f.x, tz - f.z); gfx.run(d, t * 14); } else gfx.pose(d, 0.3, 0.3, 0, 0, 0.1);
        d.position.set(x, 0, z);
      });
      // runners
      const moving = new Map(pl.runners.map(r => [r.f, r]));
      const place = (d, f) => {
        const r = moving.get(f); if (!r) return;
        const u = (t - r.t0) / Math.max(0.1, r.t1 - r.t0), p = basePath(r.f, r.to, u);
        d.position.set(p[0], 0, p[1]); d.rotation.y = p[2];
        if (u > 0 && u < 1) gfx.run(d, t * 15); else gfx.pose(d, 0, 0, 0, 0);
        if (u >= 1 && (r.out || r.to >= 4)) d.visible = false;
      };
      place(batter, 0); if (pl.kind === 'out' && !moving.has(0) && t > pl.tF) batter.visible = false;
      runners.forEach((d, i) => place(d, i + 1));
      batSwing.visible = t < 0.3;
      // camera follows the ball
      const gx = clamp(bp[0], -80, 80), gz = clamp(bp[2], -125, 5);
      camera.position.lerp(new T.Vector3(gx * 0.35, 26 - gz * 0.1, 26 + gz * 0.45), Math.min(1, dt * 3)); camLook.lerp(new T.Vector3(gx * 0.8, 0, gz * 0.8 - 6), Math.min(1, dt * 4)); camera.lookAt(camLook);
    }
    const camLook = new T.Vector3(0, 1, -18);

    dress(0); dressed = 0; placeBases(); drawHud(); camera.position.set(0, 1.3, 6.5); camera.lookAt(0, 0.95, -18.44);
    $('toast').style.top = '30%'; // keep messages off the strike zone
    let started = false;
    const game = {
      scene, camera, over: false,
      hostUpdate(dt) {
        if (!started) { started = true; hostNext(); return; }
        H.t += dt;
        if (H.ph === 'pitch') { const { pid } = who(); if (human(pid) ? H.t > 25 : H.t > H.botAt) { const b = botPitch(); hostPitch(b, b.slow); } }
        else if (H.ph === 'fly') { const cross = WINDUP + H.P.dur, { bid } = who(); if (H.bot !== undefined || !human(bid)) { if (H.t >= cross + 0.05) hostResolve(H.bot || null); } else if (H.t > cross + 1.5) hostResolve(null); }
        else if (H.ph === 'res') { if (H.t >= H.wait) hostAdvance(); }
        else if (H.ph === 'side') { if (H.t >= 2.8) hostNext(); }
      },
      onInput(id, m) {
        const w = who();
        if (m.t === 'pitch' && H.ph === 'pitch' && id === w.pid && human(id)) hostPitch(m);
        else if (H.ph === 'fly' && id === w.bid && human(id) && H.bot === undefined) {
          if (m.t === 'swing') hostResolve({ pw: m.pw ? 1 : 0, cx: clamp(+m.cx || 0, AIM.x0, AIM.x1), cy: clamp(+m.cy || 0, AIM.y0, AIM.y1), bt: clamp(+m.bt || 0, -1, 3) });
          else if (m.t === 'take') hostResolve(null);
        }
      },
      onNet(m) {
        if (m.t === 'st') newPitch(m.s);
        else if (m.t === 'throw') {
          P = m.p; mode = 'fly'; modeT = 0; pT = 0; swingSent = false; swingAnim = -1; pstep = ''; SP.gauge.hide(); setHint();
          const pt = PITCHES[P.k]; SP.toast(pt.name + ' · ' + Math.round(pt.kmh * pt.dur / P.dur) + ' km/h', '#fff', 1.3);
        } else if (m.t === 'res') {
          const wasMe = iBat(); pending = m.after; track.visible = trackDot.visible = false;
          if (P) { landed.visible = true; landed.position.set(P.tx, P.ty, 0); }
          if (m.sw) { const R = BAT[m.sw.pw ? 1 : 0]; swung.visible = true; swung.position.set(m.sw.cx, m.sw.cy, 0); swung.scale.set(R * 1.5, R, 1); if (swingAnim < 0) { swingAnim = 0; SP.sfx.whoosh(); } }
          if (m.call === 'play') { play = m.play; mode = 'play'; modeT = P ? Math.min(0, pT - WINDUP - P.dur) : 0; call(''); } // wait for the ball to reach the bat
          else {
            mode = 'res'; modeT = 0;
            if (m.call === 'foul') SP.sfx.crack(0.5); else if (!m.sw) SP.sfx.glove();
            call(m.text.toUpperCase(), m.call === 'ball' ? '#5bd66b' : m.call === 'foul' ? '#fff' : '#ffd23f');
            const a = m.after; V = { ...V, balls: a.balls, strikes: a.strikes, outs: a.outs, score: a.score, bases: a.bases }; drawHud(); placeBases();
            if (/Strikeout|walk/.test(m.text)) SP.banner(m.text.toUpperCase(), '', 1.4);
            if (m.why && wasMe) SP.toast({ early: 'Too early', late: 'Too late', off: 'Bat was not on the ball' }[m.why] || '', '#ff9a8a', 1.3); // tell the batter what went wrong
          }
          setHint();
        } else if (m.t === 'side') {
          V = m.s; mode = 'side'; modeT = 0; view = 'pitch'; call(''); dress(V.half); dressed = V.half; placeBases(); drawHud(); setHint(); ball.visible = false; ballShadow.visible = false; landed.visible = false; swung.visible = false; track.visible = trackDot.visible = false;
          SP.banner((V.half ? 'BOTTOM' : 'TOP') + ' OF ' + V.inn, SP.TEAMS[V.half].name + ' bats', 2.2); SP.sfx.whistle();
        } else if (m.t === 'left') { for (const u of users) { const i = u.indexOf(m.id); if (i >= 0) u.splice(i, 1); } drawHud(); }
      },
      onKey(code, down) {
        if (!down) return;
        if (mode === 'pitch' && iPitch()) pitchKey(code);
        else if (mode === 'fly' && iBat()) { if (code === 'KeyS') swing(0); else if (code === 'KeyD') swing(1); }
      },
      update(dt) {
        modeT += dt;
        const ax = SP.axis();
        // my controls
        if (mode === 'pitch' && iPitch()) {
          if (pstep === 'loc') { psel.x = clamp(psel.x + ax.x * 0.75 * dt, AIM.x0, AIM.x1); psel.y = clamp(psel.y - ax.z * 0.75 * dt, AIM.y0, AIM.y1); }
          else if (pstep === 'gauge') { gT += dt * 1.15; SP.gauge.set(gaugeV()); if (gT >= 2) throwIt(); }
        }
        if ((mode === 'pitch' || mode === 'fly') && iBat() && !swingSent) { cur.x = clamp(cur.x + ax.x * BAT_SPEED * dt, AIM.x0, AIM.x1); cur.y = clamp(cur.y - ax.z * BAT_SPEED * dt, AIM.y0, AIM.y1); }
        target.visible = mode === 'pitch' && iPitch() && (pstep === 'loc' || pstep === 'gauge'); target.position.set(psel.x, psel.y, 0);
        const showBat = (mode === 'pitch' || mode === 'fly') && iBat() && !swingSent;
        bat.visible = batIn.visible = batDot.visible = showBat; bat.position.set(cur.x, cur.y, 0); batIn.position.set(cur.x, cur.y, 0); batDot.position.set(cur.x, cur.y, 0); bat.scale.set(BAT[0] * 1.5, BAT[0], 1); batIn.scale.set(BAT[1] * 1.5, BAT[1], 1);
        zoneG.visible = view === 'pitch';
        fielders[1].visible = view !== 'pitch';
        // the pitcher's motion and the pitch
        const pd = fielders[0], pitching = P && (mode === 'fly' || mode === 'res' || (mode === 'play' && modeT < 0));
        if (pitching) { // keeps going after the call, so an early swing does not freeze the ball in mid-air
          pT += dt;
          const tau = pT - WINDUP, s = tau / P.dur;
          const sx = P.tx - P.ax, sy = P.ty - P.ay; // the pitch starts toward (ax, ay) and bends to (tx, ty)
          if (tau < 0) {
            const k = 1 + tau / WINDUP; gfx.pose(pd, 0.2, lerp(0.2, 3.4, k), k < 0.5 ? k * 2.2 : (1 - k) * 2.2, 0, lerp(0, 0.3, k)); ball.visible = false;
            track.visible = trackDot.visible = mode === 'fly'; track.position.set(P.ax, P.ay, 0); trackDot.position.set(P.ax, P.ay, 0); track.scale.setScalar(0.34);
          }
          else {
            gfx.pose(pd, 0.3, 1.2, 0, 0.5, 0.5);
            const u = Math.min(s, 1.12);
            const x = lerp(RELEASE[0], P.ax, u) + sx * u * u, y = lerp(RELEASE[1], P.ay, u) + sy * u * u + 0.6 * P.dur * P.dur * 4 * u * (1 - u), z = lerp(RELEASE[2], 0, u);
            ball.position.set(x, y, z); ball.scale.setScalar(0.05); ball.visible = s < 1.12; ballShadow.visible = false;
            track.visible = trackDot.visible = s <= 1 && mode === 'fly';
            if (s <= 1) { const e = 1 - (1 - s) * (1 - s) * (1 - s); track.position.set(P.ax + sx * e, P.ay + sy * e, 0); trackDot.position.copy(track.position); track.scale.setScalar(lerp(0.34, 0.034, s)); } // shows most of the break early, so it can be followed
            if (mode === 'fly' && iBat() && !swingSent && tau > P.dur + 0.3) { swingSent = true; ctx.send({ t: 'take' }); setHint(); }
          }
        } else if (mode !== 'play') gfx.pose(pd, 0.2, 0.2, 0, 0, 0);
        // the batter's swing
        if (swingAnim >= 0) { swingAnim += dt; const k = clamp(swingAnim / 0.16, 0, 1); batSwing.rotation.y = lerp(-2.3, 1.5, k); batTilt.rotation.x = lerp(0.45, 1.5, Math.min(1, k * 2)); }
        const wantFov = view === 'pitch' ? 20 : 46; if (camera.fov !== wantFov) { camera.fov = wantFov; camera.updateProjectionMatrix(); }
        if (mode === 'play' && play && modeT >= 0) {
          if (!play.cracked) { play.cracked = true; view = 'field'; SP.sfx.crack(); }
          animatePlay(dt);
          if (!play.told && modeT >= Math.min(play.dur - 1.2, Math.max(play.tF, 1))) {
            play.told = true; const good = play.kind === 'hit' || play.kind === 'hr';
            SP.banner(play.text.toUpperCase(), play.runs ? play.runs + (play.runs === 1 ? ' run scores' : ' runs score') : '', 1.8);
            if (play.kind === 'hr' || play.runs) SP.sfx.cheer(); else if (good) SP.sfx.cheer(0.6); else SP.sfx.aww();
          }
          if (modeT >= play.dur && pending) { const a = pending; pending = null; V = { ...V, balls: a.balls, strikes: a.strikes, outs: a.outs, score: a.score, bases: a.bases }; drawHud(); }
        } else if (view === 'pitch') { camera.position.lerp(new T.Vector3(0, 1.3, 6.5), Math.min(1, dt * 6)); camLook.lerp(new T.Vector3(0, 0.95, -18.44), Math.min(1, dt * 6)); camera.lookAt(camLook); }
      },
      dispose() { $('toast').style.top = ''; },
      _dbg: { S, H, who, get V() { return V; }, get mode() { return mode; }, get pstep() { return pstep; }, get psel() { return psel; }, get cur() { return cur; }, get P() { return P; }, get play() { return play; }, get pT() { return pT; }, users },
    };
    return game;
  },
};
})();
