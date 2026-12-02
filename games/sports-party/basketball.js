/* Sports Party — basketball. Half court, one hoop, street rules: both teams attack the same basket and
   after the ball changes hands it has to be taken out past the 3-point line before shooting.
   Teams are as big as the bigger side's number of players; bots fill the gaps.
   The hoop is at the far end (-z); +x is to the right on screen. */
(() => {
'use strict';
const SP = window.SP, T = SP.T, gfx = SP.gfx, $ = SP.$;
const { clamp, lerp, esc, gauss, dist, r2, r3, wrapAng } = SP.util;
const STEP = 1 / 60;

const TARGET = [11, 15, 21];
const CX = 7.5, Z_BASE = -7, Z_HALF = 7, HOOP = [0, 3.05, -5.4], R3 = 6.75, PR = 0.42, SHOT_CLOCK = 18;
const ST = { FREE: 0, SHOOT: 1, JUMP: 2, STUN: 3, FALL: 4 };
const BALL = { HELD: 0, SHOT: 1, PASS: 2, LOOSE: 3, DEAD: 4 };
const SWEET = 0.78; // where on the shot bar the release is best
const HDR = 12, PS = 5; // layout of what the host sends each tick: 12 header numbers, then 5 per player
const kindOf = i => i < HDR ? ((i >= 1 && i <= 5) || i >= 10 ? 2 : 0) : ((i - HDR) % PS === 3 ? 1 : (i - HDR) % PS === 4 ? 2 : 0);
const hoopD = p => dist(p.x, p.z, HOOP[0], HOOP[2]);
const START_SPOTS = [[0, 4.6], [-4.6, 2.4], [4.6, 2.4], [-6, -1.2], [6, -1.2], [0, 6.2]];
const OFF_SPOTS = [[-5.3, -1.4], [5.3, -1.4], [0, 2.4], [-3.3, -4.6], [3.3, -4.6], [-2.6, 0.5], [2.6, 0.5]];

function buildGym() {
  const scene = new T.Scene(); gfx.lights(scene, 0x1b2233, 1.7, 1.5);
  const W = 1024, S = W / 18, px = x => (x + 9) * S, pz = z => (z + 9) * S; // 18 m square around the court
  const floor = gfx.tex(W, W, g => {
    g.fillStyle = '#2b3345'; g.fillRect(0, 0, W, W);
    g.fillStyle = '#d9a25c'; g.fillRect(px(-CX), pz(Z_BASE), px(CX) - px(-CX), pz(Z_HALF) - pz(Z_BASE));
    for (let i = 0; i < 30; i++) { g.fillStyle = i % 2 ? 'rgba(0,0,0,.05)' : 'rgba(255,255,255,.04)'; g.fillRect(px(-CX) + i * (px(CX) - px(-CX)) / 30, pz(Z_BASE), (px(CX) - px(-CX)) / 30, pz(Z_HALF) - pz(Z_BASE)); }
    g.fillStyle = '#b8473a'; g.fillRect(px(-2.45), pz(Z_BASE), px(2.45) - px(-2.45), pz(-1.2) - pz(Z_BASE));           // the paint
    g.strokeStyle = '#fdfdfb'; g.lineWidth = 4;
    g.strokeRect(px(-CX), pz(Z_BASE), px(CX) - px(-CX), pz(Z_HALF) - pz(Z_BASE));
    g.strokeRect(px(-2.45), pz(Z_BASE), px(2.45) - px(-2.45), pz(-1.2) - pz(Z_BASE));
    g.beginPath(); g.arc(px(0), pz(-1.2), 1.8 * S, 0, Math.PI * 2); g.stroke();                                       // free-throw circle
    const corner = Math.sqrt(R3 * R3 - 6.6 * 6.6), a0 = Math.atan2(corner, 6.6);                                      // 3-point line
    g.beginPath(); g.moveTo(px(6.6), pz(Z_BASE)); g.lineTo(px(6.6), pz(HOOP[2] + corner)); g.arc(px(0), pz(HOOP[2]), R3 * S, a0, Math.PI - a0); g.lineTo(px(-6.6), pz(Z_BASE)); g.stroke();
    g.beginPath(); g.arc(px(0), pz(Z_HALF), 1.8 * S, Math.PI, Math.PI * 2); g.stroke();                               // centre circle
  });
  gfx.ground(scene, 18, 18, floor);
  gfx.ground(scene, 60, 60, 0x222a3a, 0, 0, -0.02);
  // hoop
  const glass = new T.MeshLambertMaterial({ color: 0xeef4ff, transparent: true, opacity: 0.75 });
  gfx.box(scene, 1.8, 1.05, 0.05, glass, 0, 3.45, HOOP[2] - 0.38);
  gfx.box(scene, 0.6, 0.45, 0.06, 0xe0483c, 0, 3.3, HOOP[2] - 0.37).scale.set(0.6, 0.04, 0.06);
  gfx.box(scene, 0.22, 3.4, 0.22, 0x3a4458, 0, 1.7, Z_BASE - 0.9); gfx.box(scene, 0.18, 0.18, 1.3, 0x3a4458, 0, 3.3, Z_BASE - 0.35);
  const rim = new T.Mesh(new T.TorusGeometry(0.23, 0.02, 8, 24), gfx.mat(0xff6a2a)); rim.rotation.x = Math.PI / 2; rim.position.set(HOOP[0], HOOP[1], HOOP[2]); scene.add(rim);
  const net = new T.Mesh(new T.CylinderGeometry(0.23, 0.14, 0.42, 12, 3, true), new T.MeshBasicMaterial({ color: 0xffffff, wireframe: true })); net.position.set(HOOP[0], HOOP[1] - 0.21, HOOP[2]); scene.add(net);
  // walls and crowd
  const crowd = gfx.tex(256, 64, (g, w, h) => { g.fillStyle = '#272f42'; g.fillRect(0, 0, w, h); const cols = ['#e0483c', '#3c7be0', '#f2c14e', '#f4f4f0', '#5cc46a', '#c9a27a']; for (let i = 0; i < 700; i++) { g.fillStyle = cols[i % 6]; g.fillRect(Math.random() * w, Math.random() * h, 3, 4); } });
  crowd.wrapS = T.RepeatWrapping; crowd.repeat.set(2, 1);
  const cm = new T.MeshLambertMaterial({ map: crowd });
  gfx.box(scene, 34, 8, 1, cm, 0, 4, Z_BASE - 5); gfx.box(scene, 1, 8, 30, cm, -14, 4, 2); gfx.box(scene, 1, 8, 30, cm, 14, 4, 2);
  return scene;
}

const sport = SP.sports.basketball = {
  name: 'Basketball', icon: '🏀', teams: true,
  blurb: 'Half-court street ball. Shot timing bar, blocks and steals.',
  lengths: TARGET.map(n => 'first to ' + n),
  lineup: (a, b) => { const n = Math.max(1, a, b), f = c => c ? c + (c > 1 ? ' players' : ' player') + (n > c ? ' + ' + (n - c) + (n - c > 1 ? ' bots' : ' bot') : '') : n + (n > 1 ? ' bots' : ' bot'); return `${n} v ${n} — Red: ${f(a)}, Blue: ${f(b)}.`; },
  keys: '<kbd>←↑↓→</kbd> move &nbsp; <kbd>Shift</kbd> sprint<br><kbd>D</kbd> shoot / jump &nbsp; <kbd>S</kbd> pass / steal',
  help: '<li>Arrow keys move and dribble, <kbd>Shift</kbd> or <kbd>E</kbd> sprints</li><li><b>With the ball</b> — hold <kbd>D</kbd> and let go in the green to shoot. Close to the hoop it is a layup.</li><li><kbd>S</kbd> passes toward the arrow you hold</li><li><b>Without the ball</b> — <kbd>D</kbd> jumps: block a shot or grab a rebound</li><li><kbd>S</kbd> tries a steal (or asks a bot teammate for the ball)</li><li>After the ball changes hands, take it out past the 3-point line before shooting</li><li>2 points inside the line, 3 outside. 18-second shot clock.</li>',
  create(ctx) {
    const { setup, isHost, myId } = ctx, GOAL = TARGET[setup.len], diff = setup.diff;
    const tu = [0, 1].map(t => setup.players.filter(p => p.team === t));
    const n = Math.max(1, tu[0].length, tu[1].length), P = [];
    for (let t = 0; t < 2; t++) for (let i = 0; i < n; i++) {
      const u = tu[t][i];
      P.push({ idx: P.length, team: t, id: u ? u.id : 0, bot: !u, name: u ? u.name : 'Bot', x: 0, z: 0, vx: 0, vz: 0, y: 0, vy: 0, face: Math.PI, st: 0, stT: 0, shT: 0, shD: 0, shDur: 0.8, mx: 0, mz: 0, sprint: false, cd: 0,
        ai: { t: 0, side: 1, sideT: 0, spot: 0, spotT: 0, react: -1, rel: SWEET } });
    }
    const isBot = p => p.bot || SP.debug.auto;
    const meIdx = P.findIndex(p => p.id === myId), opp = p => P[p.idx < n ? p.idx + n : p.idx - n];

    // ============ host: the real game ============
    const G = { score: [0, 0], off: 0, clock: SHOT_CLOCK, needClear: false, freeze: 0, pending: null, poss: [0, 0], time: 0 };
    const ball = { st: BALL.HELD, holder: null, x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, t: 0, T: 1, from: [0, 0, 0], to: HOOP, H: 1, make: false, pts: 2, shooter: null, passTo: null, passFrom: null, noPick: 0 };
    const ev = (k, o) => ctx.emit(Object.assign({ t: 'ev', k }, o));
    function checkBall(team) { // everyone back to their spots; `team` starts with the ball at the top
      const first = G.poss[team]++ % n;
      for (let i = 0; i < n; i++) {
        const o = P[team * n + i], d = P[(1 - team) * n + i], s = START_SPOTS[(i - first + n) % n % START_SPOTS.length];
        o.x = s[0]; o.z = s[1]; const dx = HOOP[0] - o.x, dz = HOOP[2] - o.z, dd = Math.sqrt(dx * dx + dz * dz);
        d.x = o.x + dx / dd * 1.9; d.z = o.z + dz / dd * 1.9;
        for (const p of [o, d]) { p.vx = p.vz = p.vy = p.y = 0; p.st = ST.FREE; p.cd = 0.5; p.ai.t = 0.4 + Math.random() * 0.4; p.ai.react = -1; }
        o.face = Math.atan2(dx, dz); d.face = Math.atan2(-dx, -dz);
      }
      for (let i = 0; i < n; i++) P[(1 - team) * n + i].cd = 2.8; // no reaching in straight from the check
      ball.st = BALL.HELD; ball.holder = P[team * n + first]; G.off = team; G.needClear = false; G.clock = SHOT_CLOCK; G.freeze = 1.2; G.pending = null;
      ev('check', { team });
    }
    function setHolder(p, rebound) {
      ball.st = BALL.HELD; ball.holder = p;
      for (const q of P) if (q.team !== p.team) q.cd = Math.max(q.cd, 0.8); // a moment to settle before anyone can reach in
      if (p.team !== G.off) { G.off = p.team; G.clock = SHOT_CLOCK; G.needClear = hoopD(p) < R3 + 0.15; if (G.needClear) ev('clear', { team: p.team }); }
      else if (rebound) G.clock = Math.max(G.clock, 12);
    }
    function startShot(p) {
      if (ball.holder !== p || p.st !== ST.FREE || G.freeze > 0) return;
      if (G.needClear) { ev('msg', { to: p.id, m: 'Take it out past the 3-point line first' }); return; }
      p.st = ST.SHOOT; p.shT = 0; p.shD = hoopD(p); p.shDur = p.shD < 1.7 ? 0.5 : 0.8; p.face = Math.atan2(HOOP[0] - p.x, HOOP[2] - p.z);
      p.ai.rel = clamp(SWEET + gauss() * [0.13, 0.085, 0.05][diff], 0.3, 1);
    }
    function release(p, g) {
      if (p.st !== ST.SHOOT) return;
      const d = p.shD, lay = d < 1.7, zone = lay ? 0.14 : 0.07, err = Math.abs(g - SWEET);
      const base = lay ? 0.9 : d < 4 ? 0.7 : d < R3 ? 0.56 : d < 8.3 ? 0.44 : Math.max(0.05, 0.44 - (d - 8.3) * 0.12);
      const timing = err <= 0.022 ? 1.5 : err <= zone ? 1.2 : Math.max(0.12, 1 - (err - zone) * 4.5);
      let contest = 1, blocker = null;
      for (const q of P) {
        if (q.team === p.team || q.st === ST.STUN) continue;
        const dq = dist(p.x, p.z, q.x, q.z); if (dq > 1.9) continue;
        if ((HOOP[0] - p.x) * (q.x - p.x) + (HOOP[2] - p.z) * (q.z - p.z) < -0.2) continue; // behind the shooter
        contest = Math.min(contest, 0.6 + 0.4 * dq / 1.9 - (q.st === ST.JUMP ? 0.15 : 0));
        if (q.st === ST.JUMP && q.y > 0.22 && dq < 1.45 && Math.random() < 0.7) blocker = q;
      }
      p.st = ST.FALL; p.vy = 0; ball.holder = null;
      const hx = p.x + Math.sin(p.face) * 0.3, hz = p.z + Math.cos(p.face) * 0.3, hy = 2.3 + p.y;
      if (blocker) {
        ball.st = BALL.LOOSE; ball.x = hx; ball.y = hy; ball.z = hz; ball.noPick = 0.3;
        ball.vx = (p.x - HOOP[0]) * 0.4 + (Math.random() - 0.5) * 4; ball.vy = 3.5; ball.vz = 2 + Math.random() * 3;
        ev('block', { i: blocker.idx }); return;
      }
      ball.st = BALL.SHOT; ball.t = 0; ball.T = 0.55 + d * 0.065; ball.from = [hx, hy, hz]; ball.H = 0.9 + d * 0.13; ball.shooter = p; ball.pts = d > R3 ? 3 : 2;
      ball.make = Math.random() < clamp(base * timing * contest, 0.02, 0.97);
      ball.to = ball.make ? HOOP : [HOOP[0] + (Math.random() - 0.5) * 0.5, HOOP[1] + 0.05, HOOP[2] + 0.1 + Math.random() * 0.2];
      ev('shot', { i: p.idx });
    }
    function doJump(p) { if (p.st !== ST.FREE || ball.holder === p || G.freeze > 0) return; p.st = ST.JUMP; p.vy = 5.8; }
    function passTo(p, t) {
      if (ball.holder !== p || p.st !== ST.FREE || G.freeze > 0 || !t || t === p) return;
      ball.st = BALL.PASS; ball.holder = null; ball.passTo = t; ball.passFrom = p; ball.x = p.x; ball.y = 1.3; ball.z = p.z; ev('pass');
    }
    function doPass(p, dx, dz) {
      const mates = P.filter(q => q.team === p.team && q !== p); if (!mates.length) return;
      const len = Math.sqrt(dx * dx + dz * dz); let best = null, bs = -1e9;
      for (const q of mates) { const qx = q.x - p.x, qz = q.z - p.z, d = Math.sqrt(qx * qx + qz * qz) || 1; const s = len > 0 ? (qx * dx + qz * dz) / (d * len) * 10 - d * 0.15 : -d; if (s > bs) { bs = s; best = q; } }
      passTo(p, best);
    }
    function doSteal(p) {
      const h = ball.holder;
      if (!h || h.team === p.team || p.st !== ST.FREE || p.cd > 0 || G.freeze > 0 || h.st !== ST.FREE) return;
      p.cd = 1.2;
      if (dist(p.x, p.z, h.x, h.z) > 1.5) return;
      const front = Math.sin(h.face) * (p.x - h.x) + Math.cos(h.face) * (p.z - h.z) > 0;
      if (Math.random() < 0.15 * (h.sprint ? 1.5 : 1) * (front ? 1 : 0.3)) { setHolder(p); ev('steal', { i: p.idx }); } // reaching from behind rarely works
      else { p.st = ST.STUN; p.stT = 0.5; }
    }
    const moveTo = (p, x, z, sprint, stopR = 0.25) => { const dx = x - p.x, dz = z - p.z, d = Math.sqrt(dx * dx + dz * dz); if (d < stopR) { p.mx = 0; p.mz = 0; } else { const k = Math.min(1, 0.25 + d / 0.9); p.mx = dx / d * k; p.mz = dz / d * k; } p.sprint = !!sprint && d > 1; return d; }; // slows down as it arrives
    function botThink(p, dt) {
      const a = p.ai, h = ball.holder; p.mx = 0; p.mz = 0; p.sprint = false;
      if (G.freeze > 0 || p.st !== ST.FREE) return;
      if (ball.st === BALL.LOOSE) { // go and get it
        const d = moveTo(p, ball.x + ball.vx * 0.25, ball.z + ball.vz * 0.25, true, 0.1);
        if (d < 1.3 && ball.y > 2.3 && ball.vy < 0 && Math.random() < [0.03, 0.06, 0.1][diff]) doJump(p);
        return;
      }
      if (h === p) { // I have the ball
        const d = hoopD(p), def = opp(p), dd = dist(p.x, p.z, def.x, def.z); a.t -= dt;
        if (G.needClear) { moveTo(p, clamp(p.x * 1.4, -4.5, 4.5), HOOP[2] + R3 + 1.2, dd < 2.5); return; }
        if (a.t <= 0) {
          a.t = [0.5, 0.35, 0.22][diff];
          const mates = P.filter(q => q.team === p.team && q !== p), openMate = mates.find(q => dist(q.x, q.z, opp(q).x, opp(q).z) > 2.6 && hoopD(q) < 7.5);
          if (d < 1.9 || G.clock < 2.5) { startShot(p); return; }
          if (d < 7.6 && dd > [1.5, 1.7, 1.9][diff] && Math.random() < 0.45) { startShot(p); return; }
          if (d < 4.2 && dd > 1.1 && Math.random() < 0.3) { startShot(p); return; }
          if (openMate && dd < 2.2 && Math.random() < 0.35) { passTo(p, openMate); return; }
        }
        // drive at the hoop, going around the defender
        let tx = HOOP[0], tz = HOOP[2] + 0.9; const hx = tx - p.x, hz = tz - p.z, hd = Math.sqrt(hx * hx + hz * hz) || 1;
        if (dd < 2.2 && (def.x - p.x) * hx + (def.z - p.z) * hz > 0) { if ((a.sideT -= dt) <= 0) { a.sideT = 0.9 + Math.random(); a.side = Math.random() < 0.5 ? -1 : 1; } tx = p.x + hx / hd * 2 - hz / hd * 2.4 * a.side; tz = p.z + hz / hd * 2 + hx / hd * 2.4 * a.side; }
        moveTo(p, tx, tz, dd > 1.6 && d > 3);
        return;
      }
      if (G.off === p.team) { // my team has it: find space
        if ((a.spotT -= dt) <= 0) { a.spotT = 2.5 + Math.random() * 2; let best = 0, bs = -1; OFF_SPOTS.forEach((s, i) => { let m = 99; for (const q of P) if (q !== p && q.team === p.team) m = Math.min(m, dist(s[0], s[1], q.x, q.z)); m += Math.random() * 2; if (m > bs) { bs = m; best = i; } }); a.spot = best; }
        moveTo(p, OFF_SPOTS[a.spot][0], OFF_SPOTS[a.spot][1], false, 0.4);
        return;
      }
      // defending my player: stay between them and the hoop
      const m = opp(p), gap = h === m ? 1.15 : 2.1, dx = HOOP[0] - m.x, dz = HOOP[2] - m.z, dd = Math.sqrt(dx * dx + dz * dz) || 1, g = Math.min(gap, dd * 0.6);
      const d = moveTo(p, m.x + dx / dd * g, m.z + dz / dd * g, true, 0.2); p.sprint = d > 1.5;
      if (m.st === ST.SHOOT && dist(p.x, p.z, m.x, m.z) < 2.3) {
        if (a.react < 0) a.react = Math.random() < [0.4, 0.65, 0.9][diff] ? [0.34, 0.24, 0.14][diff] + Math.random() * 0.1 : 99;
        if ((a.react -= dt) <= 0) { doJump(p); a.react = 99; }
      } else a.react = -1;
      if (h === m && p.cd <= 0 && dist(p.x, p.z, m.x, m.z) < 1.4 && Math.random() < [0.15, 0.3, 0.5][diff] * dt) doSteal(p);
    }
    function step(dt) {
      G.time += dt;
      if (G.freeze > 0) G.freeze -= dt;
      if (G.pending && (G.pending.t -= dt) <= 0) {
        const p = G.pending; G.pending = null;
        if (G.score[0] >= GOAL || G.score[1] >= GOAL) {
          const w = G.score[0] > G.score[1] ? 0 : 1;
          ctx.end({ title: SP.TEAMS[w].name.toUpperCase() + ' WINS', sub: G.score[0] + ' – ' + G.score[1], winners: P.filter(q => q.team === w && q.id > 0).map(q => q.id), rows: [['Red', G.score[0], w === 0], ['Blue', G.score[1], w === 1]] });
          return;
        }
        checkBall(p.team);
      }
      for (const p of P) {
        if (p.cd > 0) p.cd -= dt;
        if (isBot(p)) { if (SP.debug.hold) { p.mx = 0; p.mz = 0; } else botThink(p, dt); }
        if (p.st === ST.STUN && (p.stT -= dt) <= 0) p.st = ST.FREE;
        if (p.st === ST.SHOOT) {
          p.shT += dt; p.y = 0.72 * Math.sin(Math.min(1, p.shT / (p.shDur * SWEET)) * Math.PI / 2);
          if (isBot(p) && p.shT >= p.ai.rel * p.shDur) release(p, p.ai.rel); else if (p.shT >= p.shDur * 1.3) release(p, 1);
        } else if (p.y > 0 || p.vy > 0) { p.vy -= 22 * dt; p.y += p.vy * dt; if (p.y <= 0) { p.y = 0; p.vy = 0; if (p.st === ST.JUMP || p.st === ST.FALL) p.st = ST.FREE; } }
        const free = p.st === ST.FREE && G.freeze <= 0, len = Math.sqrt(p.mx * p.mx + p.mz * p.mz), top = (p.sprint ? 6 : 4.6) * (ball.holder === p ? 0.9 : 1);
        const tx = free && len > 0.01 ? p.mx / Math.max(1, len) * top : 0, tz = free && len > 0.01 ? p.mz / Math.max(1, len) * top : 0, acc = (free ? 30 : 9) * dt;
        p.vx += clamp(tx - p.vx, -acc, acc); p.vz += clamp(tz - p.vz, -acc, acc);
        p.x = clamp(p.x + p.vx * dt, -CX + 0.3, CX - 0.3); p.z = clamp(p.z + p.vz * dt, Z_BASE + 0.3, Z_HALF - 0.3);
        const h = ball.holder;
        let want = p.face;
        if (p.st === ST.SHOOT) want = Math.atan2(HOOP[0] - p.x, HOOP[2] - p.z);
        else if (p.vx * p.vx + p.vz * p.vz > 0.6) want = Math.atan2(p.vx, p.vz);
        else if (h && h !== p && h.team !== p.team) want = Math.atan2(h.x - p.x, h.z - p.z);
        else if (h === p) want = Math.atan2(HOOP[0] - p.x, HOOP[2] - p.z);
        p.face += wrapAng(want - p.face) * Math.min(1, (p.st === ST.SHOOT ? 30 : 14) * dt); // turn, do not snap
      }
      for (let i = 0; i < P.length; i++) for (let k = i + 1; k < P.length; k++) { // bodies push each other
        const a = P[i], b = P[k], dx = b.x - a.x, dz = b.z - a.z, d = Math.sqrt(dx * dx + dz * dz), min = PR * 1.8;
        if (d < min && d > 0.001) { const push = (min - d) / 2; a.x -= dx / d * push; a.z -= dz / d * push; b.x += dx / d * push; b.z += dz / d * push; }
      }
      // the ball
      if (ball.noPick > 0) ball.noPick -= dt;
      if (ball.st === BALL.HELD) {
        const h = ball.holder; ball.x = h.x + Math.sin(h.face) * 0.35; ball.z = h.z + Math.cos(h.face) * 0.35; ball.y = 1 + h.y;
        if (G.freeze <= 0 && h.st !== ST.SHOOT) {
          G.clock -= dt;
          if (G.needClear && hoopD(h) > R3 + 0.15) G.needClear = false;
          if (G.clock <= 0) { ev('clock'); G.freeze = 1.2; G.pending = { t: 1.2, team: 1 - h.team }; }
        }
      } else if (ball.st === BALL.SHOT) {
        ball.t += dt; const u = Math.min(1, ball.t / ball.T);
        ball.x = lerp(ball.from[0], ball.to[0], u); ball.z = lerp(ball.from[2], ball.to[2], u); ball.y = lerp(ball.from[1], ball.to[1], u) + ball.H * 4 * u * (1 - u);
        if (u >= 1) {
          if (ball.make) {
            const team = ball.shooter.team; G.score[team] += ball.pts; ball.st = BALL.DEAD; ball.vx = 0; ball.vz = 0; ball.vy = -3;
            ev('score', { team, pts: ball.pts, i: ball.shooter.idx, s: G.score }); G.freeze = 1.5; G.pending = { t: 1.5, team: 1 - team };
          } else { ball.st = BALL.LOOSE; ball.noPick = 0.25; ball.vx = (Math.random() - 0.5) * 5; ball.vy = 3.2 + Math.random() * 2; ball.vz = 0.8 + Math.random() * 3; ev('rim'); }
        }
      } else if (ball.st === BALL.PASS) {
        const t = ball.passTo, dx = t.x - ball.x, dz = t.z - ball.z, d = Math.sqrt(dx * dx + dz * dz);
        if (d < 0.55) setHolder(t);
        else {
          ball.x += dx / d * 14 * dt; ball.z += dz / d * 14 * dt;
          for (const q of P) if (q.team !== t.team && q.st !== ST.STUN && dist(q.x, q.z, ball.x, ball.z) < 0.55 && dist(ball.x, ball.z, ball.passFrom.x, ball.passFrom.z) > 1) { setHolder(q); ev('steal', { i: q.idx, pass: 1 }); break; }
        }
      } else { // loose, or dropping through the net
        ball.vy -= 15 * dt; ball.x += ball.vx * dt; ball.y += ball.vy * dt; ball.z += ball.vz * dt;
        if (ball.y < 0.12) { ball.y = 0.12; if (ball.vy < -1) ev('bounce'); ball.vy = -ball.vy * 0.68; ball.vx *= 0.8; ball.vz *= 0.8; if (Math.abs(ball.vy) < 0.8) ball.vy = 0; }
        if (ball.x < -CX || ball.x > CX) { ball.x = clamp(ball.x, -CX, CX); ball.vx = -ball.vx * 0.6; }
        if (ball.z < Z_BASE || ball.z > Z_HALF) { ball.z = clamp(ball.z, Z_BASE, Z_HALF); ball.vz = -ball.vz * 0.6; }
        if (ball.st === BALL.LOOSE && ball.noPick <= 0 && G.freeze <= 0) {
          let best = null, bd = 0.9;
          for (const p of P) { if (p.st === ST.STUN || p.st === ST.SHOOT) continue; const d = dist(p.x, p.z, ball.x, ball.z); if (d < bd && ball.y < 2.4 + p.y) { bd = d; best = p; } }
          if (best) setHolder(best, true);
        }
      }
    }
    function encode() {
      const f = [r3(G.time), G.score[0], G.score[1], G.off, ball.holder ? ball.holder.idx : -1, ball.st, r3(ball.x), r3(ball.y), r3(ball.z), r2(Math.max(0, G.clock)), G.needClear ? 1 : 0, G.freeze > 0 ? 1 : 0];
      for (const p of P) f.push(r3(p.x), r3(p.z), r3(p.y), r3(p.face), p.st);
      return f;
    }

    // ============ everyone: drawing ============
    const scene = buildGym(), camera = new T.PerspectiveCamera(42, 1, 0.1, 200);
    const dudes = P.map((p, i) => {
      const tm = SP.TEAMS[p.team], d = gfx.dude({ shirt: tm.color, shorts: tm.dark, skin: [0xe7b78b, 0xc98d5e, 0x8d5a3b][i % 3] }); scene.add(d);
      if (!p.bot) { const tag = gfx.tag(p.name, p.id === myId ? '#ffd23f' : '#ffffff'); tag.position.y = 2.35; d.add(tag); d.userData.tag = tag; }
      d.userData.sh = gfx.blob(scene, 0.45); d.userData.ph = 0; d.userData.px = 0; d.userData.pz = 0;
      return d;
    });
    const myRing = gfx.ring(scene, 0.5, 0.62, 0xffd23f, 0.9); myRing.visible = meIdx >= 0;
    const ballM = gfx.ball(0.14, 0xe8792b, scene), ballSh = gfx.blob(scene, 0.16);
    $('hudTop').innerHTML = SP.scoreboard('');
    $('hudSport').innerHTML = '<div id="bkInfo"></div>';
    const interp = new SP.Interp(0.1);
    let frame = null, gaugeOn = false, gT = 0, gDur = 0.8, sentIn = '', sentT = 0, bounceT = 0, started = false, simAcc = 0, snapAcc = 0;
    let prevF = null, curF = null, dribPh = 0, camX = 0, lateOK = false; const hostOut = [];
    function startGauge(o) {
      const d = dist(frame[o], frame[o + 1], HOOP[0], HOOP[2]), lay = d < 1.7, zone = lay ? 0.14 : 0.07;
      gaugeOn = true; lateOK = false; gT = 0; gDur = lay ? 0.5 : 0.8;
      SP.gauge.show(lay ? 'LAYUP — let go in the green' : (d > R3 ? '3-POINTER' : 'SHOT') + ' — let go in the green', SWEET - zone, SWEET + zone, SWEET - 0.022, SWEET + 0.022);
    }
    const camPos = new T.Vector3(0, 8.5, 14.5), camAt = new T.Vector3(0, 1.4, -1.5);
    camera.position.copy(camPos); camera.lookAt(camAt);
    function stopGauge(send) {
      if (!gaugeOn) return undefined;
      gaugeOn = false; SP.gauge.hide(); const g = clamp(gT / gDur, 0, 1), err = Math.abs(g - SWEET), zone = gDur < 0.6 ? 0.14 : 0.07;
      SP.toast(err <= 0.022 ? 'Perfect!' : err <= zone ? 'Good' : g < SWEET ? 'Too early' : 'Too late', err <= zone ? '#b6ff7a' : '#ff9a8a', 0.8);
      if (send) ctx.send({ t: 'k', k: 'D', d: 0, g: r2(g) });
      return g;
    }
    function draw(F, dt) {
      const holder = F[4], bst = F[5]; let bx = F[6], by = F[7], bz = F[8];
      P.forEach((p, i) => {
        const o = HDR + i * PS, d = dudes[i], x = F[o], z = F[o + 1], y = F[o + 2], st = F[o + 4], u = d.userData;
        const raw = Math.min(9, Math.sqrt((x - u.px) * (x - u.px) + (z - u.pz) * (z - u.pz)) / Math.max(dt, 0.004)); u.px = x; u.pz = z;
        const sp = u.sp = lerp(u.sp || 0, raw, Math.min(1, dt * 10)); u.ph += sp * dt * 2.4;
        d.position.set(x, y, z); d.rotation.y = F[o + 3]; u.sh.position.set(x, 0.03, z);
        if (st === ST.SHOOT || st === ST.FALL) gfx.pose(d, 2.7, 2.7, 0, 0, -0.05);
        else if (st === ST.JUMP) gfx.pose(d, 3.0, 3.0, 0.2, -0.2, 0);
        else if (st === ST.STUN) gfx.pose(d, 0.8, 0.8, 0.3, -0.3, 0.5);
        else { gfx.run(d, u.ph, Math.min(1, sp / 4)); if (i === holder) d.userData.d.armR.rotation.x = -0.9; else if (sp < 0.5 && P[i].team !== F[3]) { d.userData.d.armL.rotation.z = -0.9; d.userData.d.armR.rotation.z = 0.9; } }
        if (i === holder && bst === BALL.HELD) { // the ball in hand: bouncing while dribbling
          const side = -0.3, fx = Math.sin(F[o + 3]), fz = Math.cos(F[o + 3]);
          bx = x + fx * 0.4 + fz * side; bz = z + fz * 0.4 - fx * side;
          dribPh += dt * (4 + sp * 0.7); by = st === ST.SHOOT ? 2.25 + y : 0.14 + Math.abs(Math.sin(dribPh)) * 0.85;
        }
      });
      ballM.position.set(bx, by, bz); ballM.rotation.x += dt * 6; ballSh.position.set(bx, 0.03, bz); ballSh.scale.setScalar(0.16 + by * 0.03);
      if (meIdx >= 0) { const o = HDR + meIdx * PS; myRing.position.set(F[o], 0.04, F[o + 1]); }
      SP.setText('sc0', F[1]); SP.setText('sc1', F[2]);
      SP.setHTML('sbMid', 'to ' + GOAL + '<small class="clock">' + Math.ceil(F[9]) + '</small>');
      if (meIdx >= 0) {
        const mine = holder === meIdx, myTeam = P[meIdx].team, att = F[3] === myTeam;
        SP.setHTML('bkInfo', F[10] && att ? '<b>Take the ball out past the 3-point line</b>' : mine ? '<b>Your ball</b> — hold D to shoot, S to pass' : att ? 'Get open — S calls for the ball, D jumps' : '<b>Defense</b> — D to block, S to steal');
      }
      camX = lerp(camX, clamp(bx, -6, 6), Math.min(1, dt * 3)); camera.position.set(camX * 0.3, 8.5, 14.5); camAt.set(camX * 0.35, 1.4, -1.5); camera.lookAt(camAt);
    }

    const game = {
      scene, camera, over: false,
      hostUpdate(dt) {
        if (!started) { started = true; checkBall(0); prevF = curF = encode(); }
        simAcc = Math.min(simAcc + dt, 0.25);
        while (simAcc >= STEP) { simAcc -= STEP; step(STEP); prevF = curF; curF = encode(); if (game.over) return; }
        if ((snapAcc += dt) >= 1 / 30 - 1e-6) { snapAcc = snapAcc > 2 / 30 ? 0 : snapAcc - 1 / 30; ctx.emit({ t: 's', f: curF }); }
      },
      onInput(id, m) {
        const p = P.find(q => q.id === id && !q.bot); if (!p || SP.debug.auto) return;
        if (m.t === 'in') { p.mx = clamp(+m.x || 0, -1, 1); p.mz = clamp(+m.z || 0, -1, 1); p.sprint = !!m.s; }
        else if (m.t === 'k' && m.k === 'D') {
          if (m.d) { if (ball.holder === p) startShot(p); else doJump(p); }
          else if (p.st === ST.SHOOT) release(p, typeof m.g === 'number' ? clamp(m.g, 0, 1) : clamp(p.shT / p.shDur, 0, 1));
        } else if (m.t === 'k' && m.k === 'S') {
          const h = ball.holder;
          if (h === p) doPass(p, +m.x || 0, +m.z || 0); else if (h && h.team === p.team) { if (isBot(h)) passTo(h, p); } else doSteal(p);
        }
      },
      onNet(m) {
        if (m.t === 's') { if (!isHost && Array.isArray(m.f)) interp.push(m.f[0], m.f); return; }
        if (m.t === 'left') { const p = P.find(q => q.id === m.id); if (p) { p.bot = true; p.id = 0; const d = dudes[p.idx]; if (d.userData.tag) d.userData.tag.visible = false; } return; }
        if (m.t !== 'ev') return;
        const who = m.i != null && P[m.i] ? (P[m.i].bot ? SP.TEAMS[P[m.i].team].name + ' bot' : P[m.i].name) : '';
        if (m.k === 'score') { SP.banner(m.pts === 3 ? 'THREE!' : m.pts + ' POINTS', who, 1.3); SP.sfx.swish(); SP.sfx.cheer(0.7); }
        else if (m.k === 'rim') SP.sfx.rim();
        else if (m.k === 'bounce') SP.sfx.bounce(0.6);
        else if (m.k === 'shot') SP.sfx.whoosh();
        else if (m.k === 'pass') SP.sfx.whoosh();
        else if (m.k === 'block') { SP.toast('BLOCKED by ' + who + '!', '#ffd23f'); SP.sfx.kick(); }
        else if (m.k === 'steal') { SP.toast((m.pass ? 'Intercepted by ' : 'Stolen by ') + who + '!', '#ffd23f'); SP.sfx.click(); }
        else if (m.k === 'clock') { SP.banner('SHOT CLOCK', 'Turnover', 1.2); SP.sfx.buzzer(); }
        else if (m.k === 'check') { SP.toast(SP.TEAMS[m.team].name + ' ball', SP.TEAMS[m.team].css, 1.1); SP.sfx.whistle(); stopGauge(false); }
        else if (m.k === 'msg' && m.to === myId) SP.toast(String(m.m), '#ff9a8a', 1.3);
      },
      onKey(code, down) {
        if (meIdx < 0 || !frame) return;
        if (code === 'KeyD') {
          if (down) {
            const o = HDR + meIdx * PS;
            if (frame[4] === meIdx && !frame[10] && !frame[11] && frame[o + 4] === ST.FREE) startGauge(o); else lateOK = true;
            ctx.send({ t: 'k', k: 'D', d: 1 });
          } else { lateOK = false; if (stopGauge(true) === undefined) ctx.send({ t: 'k', k: 'D', d: 0 }); }
        } else if (code === 'KeyS' && down) { const a = SP.axis(); ctx.send({ t: 'k', k: 'S', x: a.x, z: a.z }); }
      },
      update(dt) {
        if (meIdx >= 0) { // tell the host which way I am pushing
          const a = SP.axis(), s = SP.sprint() ? 1 : 0, key = a.x + ',' + a.z + ',' + s; sentT += dt;
          if (key !== sentIn || sentT > 0.25) { sentIn = key; sentT = 0; ctx.send({ t: 'in', x: a.x, z: a.z, s }); }
        }
        if (gaugeOn) { gT += dt; SP.gauge.set(gT / gDur); if (gT >= gDur * 1.25) stopGauge(true); }
        else if (lateOK && frame && meIdx >= 0) { const o = HDR + meIdx * PS; if (!SP.key('KeyD')) lateOK = false; else if (frame[4] === meIdx && frame[o + 4] === ST.SHOOT) startGauge(o); } // D went down just as the ball arrived: the shot has started, show its bar
        frame = isHost ? (curF ? SP.mix(prevF, curF, clamp(simAcc / STEP, 0, 1), kindOf, hostOut) : null) : interp.sample(kindOf); // the host draws between its last two steps
        if (frame) { draw(frame, dt); if (frame[5] === BALL.HELD && frame[4] >= 0 && (bounceT -= dt) <= 0) { bounceT = 0.42; if (!frame[11]) SP.sfx.bounce(0.25); } }
      },
      dispose() { /* nothing outside the scene */ },
      _dbg: { P, G, ball, ST, BALL, get frame() { return frame; }, meIdx, n, checkBall, hoopD },
    };
    return game;
  },
};
})();
