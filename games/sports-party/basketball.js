/* Sports Party — basketball. Half court, one hoop, street rules: both teams attack the same basket and
   after the ball changes hands it has to be taken out past the 3-point line before shooting.
   Teams are as big as the bigger side's number of players; bots fill the gaps.
   With the ball: jump shots, running layups and dunks, dribble moves (crossover, spin, step-back) and a pump fake.
   Without it: a defensive stance that holds its ground, blocks, and steals that depend on which hand the ball is in.
   The hoop is at the far end (-z); +x is to the right on screen. */
(() => {
'use strict';
const SP = window.SP, T = SP.T, gfx = SP.gfx, $ = SP.$;
const { clamp, lerp, esc, gauss, dist, r2, r3, wrapAng } = SP.util;
const STEP = 1 / 60;

const TARGET = [11, 15, 21];
const CX = 7.5, Z_BASE = -7, Z_HALF = 7, HOOP = [0, 3.05, -5.4], R3 = 6.75, PR = 0.42, SHOT_CLOCK = 18;
const ST = { FREE: 0, SHOOT: 1, JUMP: 2, STUN: 3, FALL: 4, MOVE: 5, FAKE: 6 };
const BALL = { HELD: 0, SHOT: 1, PASS: 2, LOOSE: 3, DEAD: 4 };
const SK = { JUMPER: 0, LAYUP: 1, DUNK: 2 };                 // kinds of shot
const MV = { CROSS: 1, SPIN: 2, BACK: 3 };                   // dribble moves
const SHOT = [{ dur: 0.8, zone: 0.07 }, { dur: 0.55, zone: 0.14 }, { dur: 0.55, zone: 0.22 }]; // per kind: length of the shot bar, half-width of its green part
const SWEET = 0.78; // where on the shot bar the release is best
const SPEED = { walk: 4.6, sprint: 6, ball: 0.9, guard: 5 }; // metres per second; with the ball you are a little slower; a stance slides at its own speed
const HDR = 12, PS = 6; // layout of what the host sends each tick: 12 header numbers, then 6 per player (x, z, height, facing, state, flags)
const kindOf = i => i < HDR ? ((i >= 1 && i <= 5) || i >= 10 ? 2 : 0) : ((i - HDR) % PS === 3 ? 1 : (i - HDR) % PS >= 4 ? 2 : 0);
const hoopD = p => dist(p.x, p.z, HOOP[0], HOOP[2]);
// which shot comes out: d = metres from the hoop, vt = speed toward it
const shotKind = (d, vt) => d < 2.7 && d > 0.9 && vt > 4.3 ? SK.DUNK : d < 2.2 ? SK.LAYUP : SK.JUMPER;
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
  blurb: 'Half-court street ball. Crossovers, dunks, blocks and steals.',
  lengths: TARGET.map(n => 'first to ' + n),
  lineup: (a, b) => { const n = Math.max(1, a, b), f = c => c ? c + (c > 1 ? ' players' : ' player') + (n > c ? ' + ' + (n - c) + (n - c > 1 ? ' bots' : ' bot') : '') : n + (n > 1 ? ' bots' : ' bot'); return `${n} v ${n} — Red: ${f(a)}, Blue: ${f(b)}.`; },
  keys: '<kbd>←↑↓→</kbd> move &nbsp; <kbd>Shift</kbd> sprint<br><kbd>D</kbd> shoot / jump &nbsp; <kbd>S</kbd> pass / steal<br><kbd>A</kbd> dribble move / guard &nbsp; <kbd>W</kbd> fake',
  help: '<li>Arrow keys move and dribble, <kbd>Shift</kbd> or <kbd>E</kbd> sprints</li>'
    + '<li><b>Shooting</b> — hold <kbd>D</kbd> and let go in the green. From range it is a jump shot, close in a layup, and sprinting at the hoop a dunk. Shooting on the run or with a defender in your face is harder.</li>'
    + '<li><b>Dribble moves</b> — <kbd>A</kbd> with an arrow: sideways is a crossover, into a defender a spin, away from the hoop a step-back. <kbd>A</kbd> alone switches the ball to your other hand.</li>'
    + '<li><kbd>W</kbd> pump fake, to get a defender in the air &nbsp; <kbd>S</kbd> pass toward the arrow you hold</li>'
    + '<li><b>Defending</b> — hold <kbd>A</kbd> for a stance: you slide with the ball handler by yourself, they cannot run through you, and your hands bother their shot</li>'
    + '<li><kbd>D</kbd> jumps to block or rebound. <kbd>S</kbd> reaches for a steal: it works from the side the ball is on, or while it crosses in front, and rarely otherwise</li>'
    + '<li>After the ball changes hands, take it out past the 3-point line before shooting. A loose ball that leaves the court goes to the other team.</li>'
    + '<li>2 points inside the line, 3 outside. 18-second shot clock.</li>',
  create(ctx) {
    const { setup, isHost, myId } = ctx, GOAL = TARGET[setup.len], diff = setup.diff;
    const tu = [0, 1].map(t => setup.players.filter(p => p.team === t));
    const n = Math.max(1, tu[0].length, tu[1].length), P = [];
    for (let t = 0; t < 2; t++) for (let i = 0; i < n; i++) {
      const u = tu[t][i];
      P.push({ idx: P.length, team: t, id: u ? u.id : 0, bot: !u, name: u ? u.name : 'Bot', x: 0, z: 0, vx: 0, vz: 0, y: 0, vy: 0, face: Math.PI, st: 0, stT: 0, mx: 0, mz: 0, sprint: false, guard: false, chase: false, pts: 0,
        shT: 0, shD: 0, shDur: 0.8, shK: 0, relG: -1, shMove: false, shFade: false, gvx: 0, gvz: 0,   // the shot in progress
        hand: 1, xT: 0, mvT: 0, mvDur: 0, mvK: 0, mvx: 0, mvz: 0, spin: 1,                              // dribbling: which hand (1 right, -1 left), crossing over, the move in progress
        cd: 0, mcd: 0, fcd: 0, jcd: 0, sbT: 0, reachT: 0, rec: 0,                                              // timers: steal, dribble move, fake, jump, "just stepped back", "just reached in", finding my feet after a shot
        ai: { t: 0, side: 1, sideT: 0, spot: 0, spotT: 0, react: -1, rel: SWEET, gx: 0, gz: 0, gm: null, jumpIn: 0, shootNow: false, faked: false } });
    }
    const isBot = p => p.bot || SP.debug.auto;
    const meIdx = P.findIndex(p => p.id === myId), opp = p => P[p.idx < n ? p.idx + n : p.idx - n];
    const label = p => p.bot ? SP.TEAMS[p.team].name + ' bot' : p.name;

    // ============ host: the real game ============
    const G = { score: [0, 0], off: 0, clock: SHOT_CLOCK, needClear: false, freeze: 0, pending: null, poss: [0, 0], time: 0 };
    const ball = { st: BALL.HELD, holder: null, x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, t: 0, T: 1, from: [0, 0, 0], to: HOOP, H: 1, make: false, pts: 2, kind: 0, shooter: null, passTo: null, passFrom: null, noPick: 0, last: 0 };
    const ev = (k, o) => ctx.emit(Object.assign({ t: 'ev', k }, o));
    const toHoop = p => { const dx = HOOP[0] - p.x, dz = HOOP[2] - p.z, d = Math.sqrt(dx * dx + dz * dz) || 1; return [dx / d, dz / d, d]; };
    const guarding = p => p.guard && !p.chase && p.st === ST.FREE && G.off !== p.team && ball.holder !== p; // chase: beaten, and running to get back in front
    // how far in front of the player they guard a defender wants to be: `gap` out on the floor, but near the hoop they stop backing up and wall off the rim
    const guardGap = (md, gap) => Math.min(md * 0.6, md - Math.max(md - gap, Math.min(md - 0.8, 1.9)));
    const nearOpp = p => { let b = null, bd = 1e9; for (const q of P) if (q.team !== p.team) { const d = dist(p.x, p.z, q.x, q.z); if (d < bd) { bd = d; b = q; } } return b; };
    // where q stands relative to the ball handler h. side: 1 = on the side the ball is dribbled on, -1 = the far side, with the body in the way. front: 1 = straight ahead of h.
    function exposure(h, q) { const dx = q.x - h.x, dz = q.z - h.z, d = Math.sqrt(dx * dx + dz * dz) || 1, fx = Math.sin(h.face), fz = Math.cos(h.face); return { side: -(dx * fz - dz * fx) / d * h.hand, front: (dx * fx + dz * fz) / d, d }; }
    function checkBall(team) { // everyone back to their spots; `team` starts with the ball at the top
      const first = G.poss[team]++ % n;
      for (let i = 0; i < n; i++) {
        const o = P[team * n + i], d = P[(1 - team) * n + i], s = START_SPOTS[(i - first + n) % n % START_SPOTS.length];
        o.x = s[0]; o.z = s[1]; const dx = HOOP[0] - o.x, dz = HOOP[2] - o.z, dd = Math.sqrt(dx * dx + dz * dz);
        d.x = o.x + dx / dd * 1.9; d.z = o.z + dz / dd * 1.9;
        for (const p of [o, d]) { p.vx = p.vz = p.vy = p.y = 0; p.st = ST.FREE; p.cd = 0.5; p.mcd = p.fcd = p.jcd = p.sbT = p.xT = p.reachT = p.rec = 0; p.hand = 1; p.ai.t = 0.4 + Math.random() * 0.4; p.ai.react = -1; p.ai.gm = null; p.ai.jumpIn = 0; p.ai.shootNow = p.ai.faked = false; }
        o.face = Math.atan2(dx, dz); d.face = Math.atan2(-dx, -dz);
      }
      for (let i = 0; i < n; i++) P[(1 - team) * n + i].cd = 2.8; // no reaching in straight from the check
      ball.st = BALL.HELD; ball.holder = P[team * n + first]; ball.last = team; G.off = team; G.needClear = false; G.clock = SHOT_CLOCK; G.freeze = 1.2; G.pending = null;
      ev('check', { team });
    }
    function setHolder(p, rebound) {
      ball.st = BALL.HELD; ball.holder = p; ball.last = p.team; p.mcd = Math.max(p.mcd, 0.2);
      for (const q of P) if (q.team !== p.team) q.cd = Math.max(q.cd, 0.8); // a moment to settle before anyone can reach in
      if (p.team !== G.off) { G.off = p.team; G.clock = SHOT_CLOCK; G.needClear = hoopD(p) < R3 + 0.15; if (G.needClear) ev('clear', { team: p.team }); }
      else if (rebound) G.clock = Math.max(G.clock, 12);
    }
    function deadBall(team, secs) { G.freeze = secs; G.pending = { t: secs, team }; } // play stops; `team` gets the ball at the top

    // ---------- shooting ----------
    function startShot(p, want) { // want: the kind of shot the player's own screen expected (it sees the game a moment late)
      if (ball.holder !== p || p.st !== ST.FREE || G.freeze > 0) return;
      if (G.needClear) { ev('msg', { to: p.id, m: 'Take it out past the 3-point line first' }); return; }
      const [hx, hz, d] = toHoop(p), vt = p.vx * hx + p.vz * hz;
      let k = shotKind(d, vt);
      if (want != null && want !== k && (want === SK.DUNK ? d < 3.1 && d > 0.9 && vt > 3.4 : want === SK.LAYUP ? d < 2.6 : d > 1.8)) k = want;
      p.st = ST.SHOOT; p.shT = 0; p.shD = d; p.shK = k; p.shDur = SHOT[k].dur; p.relG = -1; p.face = Math.atan2(hx, hz);
      p.shFade = p.sbT > 0;                                                        // off a step-back: falling away, hard to block
      p.shMove = !k && !p.shFade && p.vx * p.vx + p.vz * p.vz > 2.6 * 2.6;         // a jump shot on the run is harder
      if (k) { const tt = p.shDur * SWEET, stop = k === SK.DUNK ? 0.5 : 0.95; p.gvx = (HOOP[0] - hx * stop - p.x) / tt; p.gvz = (HOOP[2] - hz * stop - p.z) / tt; } // layups and dunks carry on to the rim
      p.ai.rel = clamp(SWEET + gauss() * [0.15, 0.1, 0.06][diff], 0.3, 1);
    }
    function knockAway(q, x, y, z, shooter) { // q got a hand on the shot
      ball.st = BALL.LOOSE; ball.holder = null; ball.x = x; ball.y = y; ball.z = z; ball.noPick = 0.3; ball.last = q.team;
      ball.vx = (shooter.x - HOOP[0]) * 0.4 + (Math.random() - 0.5) * 4; ball.vy = 3.5; ball.vz = 2 + Math.random() * 3;
      ev('block', { i: q.idx });
    }
    function release(p, g) {
      if (p.st !== ST.SHOOT) return;
      if (ball.holder !== p) { p.st = ST.FALL; return; }
      const [hxn, hzn, dNow] = toHoop(p);
      let k = p.shK; if (k === SK.DUNK && dNow > 1.45) k = SK.LAYUP;              // knocked off the line to the rim: it becomes a layup
      const d = k ? dNow : p.shD, zone = SHOT[p.shK].zone, err = Math.abs(g - SWEET);
      let base = k === SK.DUNK ? 0.97 : k === SK.LAYUP ? 0.86 : d < 4 ? 0.7 : d < R3 ? 0.56 : d < 8.3 ? 0.44 : Math.max(0.05, 0.44 - (d - 8.3) * 0.12);
      if (p.shMove) base *= 0.85;
      const timing = k === SK.DUNK ? (err <= zone ? 1 : Math.max(0.55, 1 - (err - zone) * 2.5)) : err <= 0.022 ? 1.5 : err <= zone ? 1.2 : Math.max(0.12, 1 - (err - zone) * 4.5);
      let contest = 1, blocker = null;
      for (const q of P) {
        if (q.team === p.team || q.st === ST.STUN) continue;
        const dq = dist(p.x, p.z, q.x, q.z); if (dq > 2.1) continue;
        if (hxn * (q.x - p.x) + hzn * (q.z - p.z) < -0.2) continue;               // behind the shooter
        contest = Math.min(contest, 0.45 + 0.55 * dq / 2.1 - (q.st === ST.JUMP ? 0.2 : guarding(q) ? 0.15 : 0)); // a hand up, or a jump, bothers it more
        // a block needs to be close and near the top of the jump as the ball leaves
        const pb = k === SK.DUNK ? (dq < 1.1 ? 0.2 : 0) : k === SK.LAYUP ? clamp(1.3 - dq, 0, 1) * 0.5 : clamp(1.25 - dq, 0, 1) * (p.shFade ? 0.3 : 0.75);
        if (q.st === ST.JUMP && q.y > 0.42 && Math.random() < pb) blocker = q;
      }
      if (k === SK.DUNK) contest = 1 - (1 - contest) * 0.5;
      p.st = ST.FALL; p.vy = 0; ball.holder = null; ball.last = p.team;
      const hx = p.x + Math.sin(p.face) * 0.3, hz = p.z + Math.cos(p.face) * 0.3, hy = 2.3 + p.y;
      if (blocker) { if (SP.debug.shots) SP.debug.shots.push([k, r2(d), r2(contest), -1, p.team]); knockAway(blocker, hx, hy, hz, p); return; }
      ball.st = BALL.SHOT; ball.t = 0; ball.shooter = p; ball.kind = k; ball.pts = !k && d > R3 ? 3 : 2;
      if (k === SK.DUNK) { ball.T = 0.14; ball.H = 0; ball.from = [hx, Math.max(hy, HOOP[1] + 0.3), hz]; }
      else if (k === SK.LAYUP) { ball.T = 0.45; ball.H = 0.5; ball.from = [hx, hy, hz]; }
      else { ball.T = 0.55 + d * 0.065; ball.H = 0.9 + d * 0.13; ball.from = [hx, hy, hz]; }
      ball.make = Math.random() < clamp(base * timing * contest, 0.02, 0.97);
      if (SP.debug.shots) SP.debug.shots.push([k, r2(d), r2(contest), ball.make ? 1 : 0, p.team]);
      ball.to = ball.make ? HOOP : [HOOP[0] + (Math.random() - 0.5) * 0.5, HOOP[1] + 0.05, HOOP[2] + 0.1 + Math.random() * 0.2];
      ev('shot', { i: p.idx });
    }
    function doJump(p) { if (p.st !== ST.FREE || ball.holder === p || G.freeze > 0 || p.jcd > 0) return; p.st = ST.JUMP; p.vy = 5.8; }

    // ---------- with the ball ----------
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
    // A dribble move toward (dx, dz). Sideways: crossover. Into a defender: spin. Away from the hoop: step-back. No direction: just switch hands.
    function doMove(p, dx, dz) {
      if (ball.holder !== p || p.st !== ST.FREE || p.mcd > 0 || G.freeze > 0) return;
      const len = Math.sqrt(dx * dx + dz * dz);
      if (len < 0.1) { p.hand = -p.hand; p.xT = 0.2; p.mcd = 0.45; return; }
      let ux = dx / len, uz = dz / len; const [hx, hz] = toHoop(p), f = ux * hx + uz * hz;
      let near = null, nd = 2;
      for (const q of P) { if (q.team === p.team) continue; const d = dist(p.x, p.z, q.x, q.z); if (d < nd && (q.x - p.x) * ux + (q.z - p.z) * uz > 0) { nd = d; near = q; } }
      let k, len2, dur;
      if (f < -0.6) { k = MV.BACK; len2 = 1.9; dur = 0.3; }
      else if (f > 0.6 && near) { // spin around them, away from the side they are on
        k = MV.SPIN; len2 = 2.3; dur = 0.36; p.spin = (near.x - p.x) * uz - (near.z - p.z) * ux > 0 ? -1 : 1;
        const a = 0.55 * p.spin, c = Math.cos(a), s = Math.sin(a), rx = ux * c + uz * s, rz = uz * c - ux * s; ux = rx; uz = rz; p.hand = -p.hand;
      } else { k = MV.CROSS; len2 = 1.8; dur = 0.26; p.hand = -p.hand; p.xT = 0.16; }
      p.st = ST.MOVE; p.mvK = k; p.mvT = 0; p.mvDur = dur; p.mvx = ux * len2 / dur; p.mvz = uz * len2 / dur;
      if (k === MV.BACK) return;
      for (const q of P) { // does a defender get left behind?
        if (q.team === p.team || q.st !== ST.FREE || dist(p.x, p.z, q.x, q.z) > 1.9) continue;
        const wrong = !q.guard && q.vx * ux + q.vz * uz < -4.3;                    // sprinting the other way
        if (wrong || q.reachT > 0 || (isBot(q) && Math.random() < [0.34, 0.2, 0.09][diff])) { q.st = ST.STUN; q.stT = 0.5; q.vx *= 0.3; q.vz *= 0.3; ev('ankle', { i: q.idx, by: p.idx }); }
      }
    }
    function doFake(p) { // start a shot and bring it back down
      if (ball.holder !== p || p.st !== ST.FREE || p.fcd > 0 || G.freeze > 0 || G.needClear) return;
      const [hx, hz] = toHoop(p); p.st = ST.FAKE; p.stT = 0.36; p.fcd = 1.3; p.face = Math.atan2(hx, hz);
      for (const q of P) if (q.team !== p.team && isBot(q) && q.st === ST.FREE && dist(p.x, p.z, q.x, q.z) < 2.4 && Math.random() < [0.55, 0.36, 0.18][diff]) q.ai.jumpIn = 0.08 + Math.random() * 0.12;
    }

    // ---------- without the ball ----------
    function doSteal(p) {
      const h = ball.holder;
      if (!h || h.team === p.team || p.st !== ST.FREE || p.cd > 0 || G.freeze > 0) return;
      p.cd = 1.2; p.reachT = 0.4;
      const e = exposure(h, p); if (e.d > 1.55) return;
      let c;
      if (h.st === ST.MOVE) c = h.mvK === MV.SPIN ? 0.02 : h.mvK === MV.CROSS ? 0.2 : 0.07;
      else if (h.st === ST.SHOOT) c = !h.shK && h.shT < 0.3 * h.shDur ? 0.16 : 0.03;             // strip it on the way up
      else if (h.st === ST.FAKE) c = 0.14;
      else if (h.st !== ST.FREE) return;
      else if (h.xT > 0) c = e.front > 0 ? 0.22 : 0.06;                                            // the ball is crossing in front of them
      else c = e.front > -0.3 ? 0.1 + (e.side > 0 ? 0.1 : 0.07) * e.side : 0.05;                 // ball side: fair odds. Far side, or from behind: poor.
      c *= (h.sprint && h.vx * h.vx + h.vz * h.vz > 20 ? 1.25 : 1) * (p.guard ? 1.15 : 1);
      if (Math.random() < c) { if (h.st !== ST.FREE) { h.st = ST.STUN; h.stT = 0.3; } setHolder(p); ev('steal', { i: p.idx }); }
      else { p.st = ST.STUN; p.stT = 0.35; }
    }

    // ---------- bots ----------
    // walk toward a point, slowing over the last `ease` metres
    const moveTo = (p, x, z, sprint, stopR = 0.25, ease = 0.9) => { const dx = x - p.x, dz = z - p.z, d = Math.sqrt(dx * dx + dz * dz); if (d < stopR) { p.mx = 0; p.mz = 0; } else { const k = Math.min(1, 0.25 + d / ease); p.mx = dx / d * k; p.mz = dz / d * k; } p.sprint = !!sprint && d > 1; return d; };
    function botThink(p, dt) {
      const a = p.ai, h = ball.holder; p.mx = 0; p.mz = 0; p.sprint = false; p.guard = false;
      if (G.freeze > 0 || p.st !== ST.FREE) return;
      if (a.jumpIn > 0 && (a.jumpIn -= dt) <= 0) { doJump(p); return; } // fell for a pump fake
      if (ball.st === BALL.LOOSE) { // go and get it
        const d = moveTo(p, ball.x + ball.vx * 0.25, ball.z + ball.vz * 0.25, true, 0.1);
        if (d < 1.3 && ball.y > 2.3 && ball.vy < 0 && Math.random() < [0.03, 0.06, 0.1][diff]) doJump(p);
        return;
      }
      if (h === p) { // I have the ball
        const [hx, hz, d] = toHoop(p), def = nearOpp(p), dd = dist(p.x, p.z, def.x, def.z), ahead = (def.x - p.x) * hx + (def.z - p.z) * hz > 0; a.t -= dt;
        if (G.needClear) { moveTo(p, clamp(p.x * 1.4, -4.5, 4.5), HOOP[2] + R3 + 1.2, dd < 2.5); return; }
        if (a.t <= 0) {
          a.t = [0.5, 0.35, 0.22][diff];
          const shootNow = a.shootNow, faked = a.faked; a.shootNow = a.faked = false;
          if (shootNow && d < 8) { startShot(p); return; }                                         // off the step-back
          if (faked && def.st === ST.JUMP && d < 7.8) { startShot(p); return; }                    // they jumped at the fake
          const tight = ahead && dd < 1.5; // a defender right in the way
          if (G.clock < 2.5 || (d < 2.2 && (!tight || Math.random() < 0.3)) || (d < 2.6 && p.vx * hx + p.vz * hz > 4.3)) { startShot(p); return; }
          if (dd < 1.7 && p.mcd <= 0 && exposure(p, def).side > 0.3 && Math.random() < [0.3, 0.6, 0.9][diff]) doMove(p, 0, 0); // keep the ball away from the reach
          const openMate = P.find(q => q.team === p.team && q !== p && dist(q.x, q.z, opp(q).x, opp(q).z) > 2.6 && hoopD(q) < 7.5);
          if (d < 7.6 && dd > [1.5, 1.7, 1.9][diff] && Math.random() < (d > R3 ? 0.32 : 0.45)) { startShot(p); return; }
          if (d < 4.2 && dd > 1.1 && Math.random() < 0.25) { startShot(p); return; }
          if (openMate && dd < 2.2 && Math.random() < 0.35) { passTo(p, openMate); return; }
          if (ahead && dd < 1.9 && p.mcd <= 0) { // the way is shut: try something
            const jam = tight && d < 3.2 ? 1.7 : 1, r = Math.random(), c = [0.14, 0.26, 0.4][diff], s = c + [0.03, 0.08, 0.13][diff], b = s + [0.04, 0.09, 0.14][diff] * jam, f = b + [0.04, 0.08, 0.12][diff] * jam;
            if (r < c) { a.side = -a.side; a.sideT = 1.2; doMove(p, -hz * a.side, hx * a.side); return; }
            if (r < s && d < 5.5) { doMove(p, hx, hz); return; }
            if (r < b && d > (jam > 1 ? 1.5 : 3.4) && d < 7.6) { doMove(p, -hx, -hz); a.shootNow = true; a.t = 0.34; return; }
            if (r < f && d < 7.6 && p.fcd <= 0) { doFake(p); a.faked = true; a.t = 0.42; return; }
          }
        }
        // drive at the hoop, going around the defender
        let tx = HOOP[0], tz = HOOP[2] + 0.9; const gx = tx - p.x, gz = tz - p.z, gd = Math.sqrt(gx * gx + gz * gz) || 1;
        if (dd < 2.2 && (def.x - p.x) * gx + (def.z - p.z) * gz > 0) { if ((a.sideT -= dt) <= 0) { a.sideT = 0.9 + Math.random(); a.side = Math.random() < 0.5 ? -1 : 1; } tx = p.x + gx / gd * 2 - gz / gd * 2.4 * a.side; tz = p.z + gz / gd * 2 + gx / gd * 2.4 * a.side; }
        moveTo(p, tx, tz, dd > 1.6 || !ahead); // an open lane: go hard at the rim
        return;
      }
      if (G.off === p.team) { // my team has it: find space
        if ((a.spotT -= dt) <= 0) { a.spotT = 2.5 + Math.random() * 2; let best = 0, bs = -1; OFF_SPOTS.forEach((s, i) => { let m = 99; for (const q of P) if (q !== p && q.team === p.team) m = Math.min(m, dist(s[0], s[1], q.x, q.z)); m += Math.random() * 2; if (m > bs) { bs = m; best = i; } }); a.spot = best; }
        moveTo(p, OFF_SPOTS[a.spot][0], OFF_SPOTS[a.spot][1], false, 0.4);
        return;
      }
      // defending: stay between my player and the hoop
      let m = opp(p);
      if (diff > 0 && h && h !== m && h.team !== p.team && hoopD(h) < 3.6) { // help: the ball handler has got past their own defender near the hoop
        const own = opp(h);
        if (own.st === ST.STUN || hoopD(own) > hoopD(h) - 0.2) { let best = null, bd = 1e9; for (const q of P) if (q.team === p.team && q !== own) { const dq = dist(q.x, q.z, h.x, h.z); if (dq < bd) { bd = dq; best = q; } } if (best === p) m = h; }
      }
      const [ux, uz, md] = toHoop(m), g = guardGap(md, h === m ? [1.4, 1.2, 1.05][diff] : 2.1), tx = m.x + ux * g, tz = m.z + uz * g;
      if (a.gm !== m || dist(a.gx, a.gz, tx, tz) > 3.5) { a.gm = m; a.gx = tx; a.gz = tz; }
      const kk = Math.min(1, dt / [0.16, 0.11, 0.07][diff]); a.gx += (tx - a.gx) * kk; a.gz += (tz - a.gz) * kk; // a bot reads where its player is going a moment late
      const dm = dist(p.x, p.z, m.x, m.z), d = moveTo(p, a.gx, a.gz, true, 0.15, 0.35);
      p.guard = h === m && dm < 2.8 && d < 1; p.sprint = !p.guard && d > 1; // beaten: drop the stance and run to get back in front
      if (h && h.team !== p.team && h.st === ST.SHOOT && dist(p.x, p.z, h.x, h.z) < 2.3) {
        if (a.react < 0) a.react = Math.random() < [0.4, 0.65, 0.9][diff] ? [0.34, 0.24, 0.14][diff] + Math.random() * 0.1 : 99;
        if ((a.react -= dt) <= 0) { doJump(p); a.react = 99; }
      } else a.react = -1;
      if (h === m && h.st === ST.FREE && p.cd <= 0 && dm < 1.4) { // reach when the ball is there to be had
        const e = exposure(h, p);
        if (Math.random() < [0.1, 0.18, 0.28][diff] * (1 + 0.8 * Math.max(0, e.side)) * (h.xT > 0 ? 2 : 1) * dt) doSteal(p);
      }
    }

    // ---------- one tick ----------
    function step(dt) {
      G.time += dt;
      if (G.freeze > 0) G.freeze -= dt;
      if (G.pending && (G.pending.t -= dt) <= 0) {
        const p = G.pending; G.pending = null;
        if (G.score[0] >= GOAL || G.score[1] >= GOAL) {
          const w = G.score[0] > G.score[1] ? 0 : 1, top = P.slice().sort((a, b) => b.pts - a.pts)[0];
          ctx.end({ title: SP.TEAMS[w].name.toUpperCase() + ' WINS', sub: G.score[0] + ' – ' + G.score[1], winners: P.filter(q => q.team === w && q.id > 0).map(q => q.id), rows: [['Red', G.score[0], w === 0], ['Blue', G.score[1], w === 1], ['Top scorer', label(top) + ' · ' + top.pts]] });
          return;
        }
        checkBall(p.team);
      }
      const h0 = ball.holder;
      for (const p of P) {
        for (const k of ['cd', 'mcd', 'fcd', 'jcd', 'sbT', 'xT', 'reachT', 'rec']) if (p[k] > 0) p[k] -= dt;
        if (isBot(p)) { if (SP.debug.hold) { p.mx = 0; p.mz = 0; p.guard = false; } else botThink(p, dt); }
        if ((p.st === ST.STUN || p.st === ST.FAKE) && (p.stT -= dt) <= 0) p.st = ST.FREE;
        if (p.st === ST.SHOOT) {
          p.shT += dt; p.y = [0.72, 0.85, 1.05][p.shK] * Math.sin(Math.min(1, p.shT / (p.shDur * SWEET)) * Math.PI / 2);
          if (p.relG < 0 && isBot(p) && p.shT >= p.ai.rel * p.shDur) p.relG = p.ai.rel;
          if (p.relG >= 0 && (!p.shK || p.shT >= p.shDur * SWEET)) release(p, p.relG);   // a jump shot leaves when you let go; a layup or dunk at the rim
          else if (p.shT >= p.shDur * 1.3 || ball.holder !== p) release(p, 1);
        } else if (p.y > 0 || p.vy > 0) { p.vy -= 22 * dt; p.y += p.vy * dt; if (p.y <= 0) { p.y = 0; p.vy = 0; if (p.st === ST.JUMP) p.jcd = 0.3; else if (p.st === ST.FALL) p.rec = 0.25; if (p.st === ST.JUMP || p.st === ST.FALL) p.st = ST.FREE; } }
        const free = p.st === ST.FREE && G.freeze <= 0 && p.rec <= 0; let ix = p.mx, iz = p.mz; p.chase = false;
        if (guarding(p) && free && !isBot(p) && ix * ix + iz * iz < 0.01) { // in a stance with no arrow held: slide with the ball handler (or my own player)
          const hh = ball.holder, m = hh && hh.team !== p.team && dist(p.x, p.z, hh.x, hh.z) < 5 ? hh : opp(p), [ux, uz, md] = toHoop(m), g = guardGap(md, m === hh ? 1.15 : 2), a = p.ai;
          const tx = m.x + ux * g, tz = m.z + uz * g;
          if (a.gm !== m || dist(a.gx, a.gz, tx, tz) > 3.5) { a.gm = m; a.gx = tx; a.gz = tz; }
          const kk = Math.min(1, dt / 0.12); a.gx += (tx - a.gx) * kk; a.gz += (tz - a.gz) * kk;
          const dx = a.gx - p.x, dz = a.gz - p.z, d = Math.sqrt(dx * dx + dz * dz); if (d > 0.08) { const k = Math.min(1, d / 0.3); ix = dx / d * k; iz = dz / d * k; }
          p.chase = d > 1.3; // left behind: run flat out until back in front
        } else if (!isBot(p)) p.ai.gm = null;
        const grd = guarding(p), len = Math.sqrt(ix * ix + iz * iz), top = ball.holder === p ? (p.sprint ? SPEED.sprint : SPEED.walk) * SPEED.ball : grd ? SPEED.guard : p.sprint || p.chase ? SPEED.sprint : SPEED.walk;
        if (p.st === ST.MOVE) { // a dribble move: a quick burst that ignores the arrows
          p.mvT += dt; const s = p.mvT / p.mvDur, e = p.mvK === MV.BACK ? 1.5 * (1 - s * s) : 1; p.vx = p.mvx * e; p.vz = p.mvz * e;
          if (p.mvK === MV.SPIN) p.face += p.spin * Math.PI * 2 * dt / p.mvDur;
          if (s >= 1 || ball.holder !== p) { p.st = ST.FREE; p.mcd = 0.9; if (p.mvK === MV.BACK) p.sbT = 0.9; }
        } else if (p.st === ST.SHOOT && p.shK && p.shT < p.shDur * SWEET) { p.vx = p.gvx; p.vz = p.gvz; }
        else {
          const tx = free && len > 0.01 ? ix / Math.max(1, len) * top : 0, tz = free && len > 0.01 ? iz / Math.max(1, len) * top : 0, acc = (free ? (grd ? 42 : 30) : 9) * dt;
          p.vx += clamp(tx - p.vx, -acc, acc); p.vz += clamp(tz - p.vz, -acc, acc);
        }
        p.x = clamp(p.x + p.vx * dt, -CX + 0.3, CX - 0.3); p.z = clamp(p.z + p.vz * dt, Z_BASE + 0.3, Z_HALF - 0.3);
        const h = ball.holder;
        let want = p.face;
        if (p.st === ST.SHOOT || p.st === ST.FAKE || (p.st === ST.MOVE && p.mvK === MV.BACK)) want = Math.atan2(HOOP[0] - p.x, HOOP[2] - p.z);
        else if (grd && h) want = Math.atan2(h.x - p.x, h.z - p.z);
        else if (p.vx * p.vx + p.vz * p.vz > 0.6) want = Math.atan2(p.vx, p.vz);
        else if (h && h !== p && h.team !== p.team) want = Math.atan2(h.x - p.x, h.z - p.z);
        else if (h === p) want = Math.atan2(HOOP[0] - p.x, HOOP[2] - p.z);
        if (p.st === ST.MOVE && p.mvK === MV.SPIN) p.face = wrapAng(p.face);
        else p.face += wrapAng(want - p.face) * Math.min(1, (p.st === ST.SHOOT ? 30 : 14) * dt); // turn, do not snap
      }
      for (let i = 0; i < P.length; i++) for (let k = i + 1; k < P.length; k++) { // bodies push each other
        const a = P[i], b = P[k], dx = b.x - a.x, dz = b.z - a.z, d = Math.sqrt(dx * dx + dz * dz), h = ball.holder; let min = PR * 1.8, wa = 0.5;
        if (h && a.team !== b.team && (a === h || b === h)) { // a defender holds their ground against the dribbler, completely so in a stance
          const q = a === h ? b : a, set = guarding(q), hs = set ? 1 : 0.62; wa = a === h ? hs : 1 - hs;
          if (h.st === ST.MOVE && h.mvK === MV.SPIN) min *= 0.4;
          if (d < min && d > 0.001) { const s = a === h ? 1 : -1, nx = dx / d * s, nz = dz / d * s, vn = h.vx * nx + h.vz * nz, lose = set ? 1 : 0.3; if (vn > 0) { h.vx -= vn * nx * lose; h.vz -= vn * nz * lose; } }
        }
        if (d < min && d > 0.001) { const push = min - d; a.x -= dx / d * push * wa; a.z -= dz / d * push * wa; b.x += dx / d * push * (1 - wa); b.z += dz / d * push * (1 - wa); }
      }
      // the ball
      if (ball.noPick > 0) ball.noPick -= dt;
      if (ball.st === BALL.HELD) {
        const h = ball.holder, fx = Math.sin(h.face), fz = Math.cos(h.face);
        ball.x = h.x + fx * 0.35 - fz * 0.3 * h.hand; ball.z = h.z + fz * 0.35 + fx * 0.3 * h.hand; ball.y = 1 + h.y;
        if (G.freeze <= 0 && h.st !== ST.SHOOT) {
          G.clock -= dt;
          if (G.needClear && hoopD(h) > R3 + 0.15) G.needClear = false;
          if (G.clock <= 0) { ev('clock'); deadBall(1 - h.team, 1.2); }
        }
      } else if (ball.st === BALL.SHOT) {
        ball.t += dt; const u = Math.min(1, ball.t / ball.T);
        ball.x = lerp(ball.from[0], ball.to[0], u); ball.z = lerp(ball.from[2], ball.to[2], u); ball.y = lerp(ball.from[1], ball.to[1], u) + ball.H * 4 * u * (1 - u);
        if (u >= 1) {
          if (ball.make) {
            const s = ball.shooter, team = s.team; G.score[team] += ball.pts; s.pts += ball.pts; ball.st = BALL.DEAD; ball.vx = 0; ball.vz = 0; ball.vy = ball.kind === SK.DUNK ? -7 : -3;
            ev('score', { team, pts: ball.pts, i: s.idx, s: G.score, dunk: ball.kind === SK.DUNK ? 1 : 0 }); deadBall(1 - team, 1.5);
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
        if (ball.st === BALL.LOOSE && G.freeze <= 0) {
          if (Math.abs(ball.x) > CX + 0.25 || ball.z < Z_BASE - 0.25 || ball.z > Z_HALF + 0.25) { ball.st = BALL.DEAD; ev('oob', { team: 1 - ball.last }); deadBall(1 - ball.last, 1.3); } // out of bounds: the other team's ball
          else if (ball.noPick <= 0) {
            let best = null, bd = 0.9;
            for (const p of P) { if (p.st === ST.STUN || p.st === ST.SHOOT) continue; const d = dist(p.x, p.z, ball.x, ball.z); if (d < bd && ball.y < 2.4 + p.y) { bd = d; best = p; } }
            if (best) setHolder(best, true);
          }
        }
      }
      const h1 = ball.holder; if (h0 && h0 !== h1 && h0.st === ST.MOVE) { h0.st = ST.FREE; h0.mcd = 0.9; } // lost it in the middle of a move
    }
    function encode() {
      const f = [r3(G.time), G.score[0], G.score[1], G.off, ball.holder ? ball.holder.idx : -1, ball.st, r3(ball.x), r3(ball.y), r3(ball.z), r2(Math.max(0, G.clock)), G.needClear ? 1 : 0, G.freeze > 0 ? 1 : 0];
      for (const p of P) f.push(r3(p.x), r3(p.z), r3(p.y), r3(p.face), p.st, (p.hand < 0 ? 1 : 0) | (guarding(p) ? 2 : 0) | (p.shK << 2) | ((p.st === ST.MOVE ? p.mvK : 0) << 4));
      return f;
    }

    // ============ everyone: drawing ============
    const scene = buildGym(), camera = new T.PerspectiveCamera(42, 1, 0.1, 200);
    const dudes = P.map((p, i) => {
      const tm = SP.TEAMS[p.team], d = gfx.dude({ shirt: tm.color, shorts: tm.dark, skin: [0xe7b78b, 0xc98d5e, 0x8d5a3b][i % 3] }); scene.add(d);
      if (!p.bot) { const tag = gfx.tag(p.name, p.id === myId ? '#ffd23f' : '#ffffff'); tag.position.y = 2.35; d.add(tag); d.userData.tag = tag; }
      Object.assign(d.userData, { sh: gfx.blob(scene, 0.45), ph: 0, px: 0, pz: 0, vx: 0, vz: 0, sp: 0, side: -0.3 });
      return d;
    });
    const myRing = gfx.ring(scene, 0.5, 0.62, 0xffd23f, 0.9); myRing.visible = meIdx >= 0;
    const ballM = gfx.ball(0.14, 0xe8792b, scene), ballSh = gfx.blob(scene, 0.16);
    $('hudTop').innerHTML = SP.scoreboard('');
    $('hudSport').innerHTML = '<div id="bkInfo"></div>';
    const interp = new SP.Interp(0.1);
    let frame = null, gaugeOn = false, gT = 0, gDur = 0.8, gK = 0, sentIn = '', sentT = 0, bounceT = 0, started = false, simAcc = 0, snapAcc = 0;
    let prevF = null, curF = null, dribPh = 0, camX = 0, lateOK = false; const hostOut = [];
    function guessKind() { // which shot will this be? From what my screen shows; the host has the last word.
      const o = HDR + meIdx * PS, u = dudes[meIdx].userData, dx = HOOP[0] - frame[o], dz = HOOP[2] - frame[o + 1], d = Math.sqrt(dx * dx + dz * dz) || 1;
      return shotKind(d, (u.vx * dx + u.vz * dz) / d);
    }
    function startGauge(k) {
      const o = HDR + meIdx * PS, d = dist(frame[o], frame[o + 1], HOOP[0], HOOP[2]), zone = SHOT[k].zone;
      gaugeOn = true; lateOK = false; gT = 0; gK = k; gDur = SHOT[k].dur;
      SP.gauge.show((k === SK.DUNK ? 'DUNK' : k === SK.LAYUP ? 'LAYUP' : d > R3 ? '3-POINTER' : 'JUMP SHOT') + ' — let go in the green', SWEET - zone, Math.min(1, SWEET + zone), k === SK.DUNK ? SWEET : SWEET - 0.022, k === SK.DUNK ? SWEET : SWEET + 0.022); // a dunk has no "perfect": anywhere in the green goes down
    }
    const camPos = new T.Vector3(0, 8.5, 14.5), camAt = new T.Vector3(0, 1.4, -1.5);
    camera.position.copy(camPos); camera.lookAt(camAt);
    function stopGauge(send) {
      if (!gaugeOn) return undefined;
      gaugeOn = false; SP.gauge.hide(); const g = clamp(gT / gDur, 0, 1), err = Math.abs(g - SWEET), zone = SHOT[gK].zone;
      SP.toast(err <= 0.022 && gK !== SK.DUNK ? 'Perfect!' : err <= zone ? 'Good' : g < SWEET ? 'Too early' : 'Too late', err <= zone ? '#b6ff7a' : '#ff9a8a', 0.8);
      if (send) ctx.send({ t: 'k', k: 'D', d: 0, g: r2(g) });
      return g;
    }
    function draw(F, dt) {
      const holder = F[4], bst = F[5]; let bx = F[6], by = F[7], bz = F[8];
      P.forEach((p, i) => {
        const o = HDR + i * PS, d = dudes[i], x = F[o], z = F[o + 1], y = F[o + 2], st = F[o + 4], fl = F[o + 5], u = d.userData, k = u.d;
        const idt = 1 / Math.max(dt, 0.004), ivx = clamp((x - u.px) * idt, -9, 9), ivz = clamp((z - u.pz) * idt, -9, 9); u.px = x; u.pz = z;
        u.vx = lerp(u.vx, ivx, Math.min(1, dt * 12)); u.vz = lerp(u.vz, ivz, Math.min(1, dt * 12));
        const sp = u.sp = lerp(u.sp, Math.min(9, Math.sqrt(ivx * ivx + ivz * ivz)), Math.min(1, dt * 10)); u.ph += sp * dt * 2.4;
        const left = fl & 1, guard = (fl & 2) && st === ST.FREE, shK = (fl >> 2) & 3, mvK = (fl >> 4) & 3;
        d.position.set(x, y, z); d.rotation.y = F[o + 3]; u.sh.position.set(x, 0.03, z);
        if (st === ST.SHOOT || st === ST.FALL) {
          if (shK === SK.DUNK) gfx.pose(d, left ? 3.1 : 1.4, left ? 1.4 : 3.1, -0.5, -0.8, 0.2);                                   // one hand above the rim
          else if (shK === SK.LAYUP) gfx.pose(d, left ? 3 : 0.6, left ? 0.6 : 3, left ? -0.2 : 1, left ? 1 : -0.2, 0.05);         // one hand up, the opposite knee up
          else gfx.pose(d, 2.7, 2.7, 0, 0, -0.05);
        } else if (st === ST.JUMP) gfx.pose(d, 3.0, 3.0, 0.2, -0.2, 0);
        else if (st === ST.STUN) gfx.pose(d, 0.8, 0.8, 0.3, -0.3, 0.5);
        else if (st === ST.FAKE) gfx.pose(d, 2.5, 2.5, 0.3, 0.3, 0.1);
        else {
          gfx.run(d, u.ph, Math.min(1, sp / 4) * (guard ? 0.55 : 1));
          if (st === ST.MOVE) k.body.rotation.x = mvK === MV.BACK ? -0.3 : 0.4;
          if (i === holder) (left ? k.armL : k.armR).rotation.x = -0.9;
          else if (guard) { k.armL.rotation.set(-0.35, 0, 1.15); k.armR.rotation.set(-0.35, 0, -1.15); k.legL.rotation.z = 0.3; k.legR.rotation.z = -0.3; k.body.rotation.x = 0.28; } // low and wide
          else if (sp < 0.5 && P[i].team !== F[3]) { k.armL.rotation.z = 0.9; k.armR.rotation.z = -0.9; }
        }
        if (i === holder && bst === BALL.HELD) { // the ball in hand
          const fx = Math.sin(F[o + 3]), fz = Math.cos(F[o + 3]);
          u.side = lerp(u.side, left ? 0.3 : -0.3, Math.min(1, dt * 16)); // slides across on a crossover
          if (st === ST.SHOOT) { const s = shK ? u.side * 0.9 : 0; bx = x + fx * 0.28 + fz * s; bz = z + fz * 0.28 - fx * s; by = (shK === SK.DUNK ? 2.45 : 2.25) + y; }
          else if (st === ST.FAKE) { bx = x + fx * 0.3; bz = z + fz * 0.3; by = 2.1; }
          else { bx = x + fx * 0.4 + fz * u.side; bz = z + fz * 0.4 - fx * u.side; dribPh += dt * (4 + sp * 0.7); by = 0.14 + Math.abs(Math.sin(dribPh)) * 0.85; }
        }
      });
      ballM.position.set(bx, by, bz); ballM.rotation.x += dt * 6; ballSh.position.set(bx, 0.03, bz); ballSh.scale.setScalar(0.16 + by * 0.03);
      if (meIdx >= 0) { const o = HDR + meIdx * PS; myRing.position.set(F[o], 0.04, F[o + 1]); }
      SP.setText('sc0', F[1]); SP.setText('sc1', F[2]);
      SP.setHTML('sbMid', 'to ' + GOAL + '<small class="clock">' + Math.ceil(F[9]) + '</small>');
      if (meIdx >= 0) {
        const mine = holder === meIdx, myTeam = P[meIdx].team, att = F[3] === myTeam;
        SP.setHTML('bkInfo', F[10] && att ? '<b>Take the ball out past the 3-point line</b>' : mine ? '<b>Your ball</b> — D shoot · S pass · A dribble move · W fake' : att ? 'Get open — S calls for the ball, D jumps' : '<b>Defense</b> — hold A to guard · D block · S steal');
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
        if (m.t === 'in') { p.mx = clamp(+m.x || 0, -1, 1); p.mz = clamp(+m.z || 0, -1, 1); p.sprint = !!m.s; p.guard = !!m.g; }
        else if (m.t !== 'k') return;
        else if (m.k === 'D') {
          if (m.d) { if (ball.holder === p) startShot(p, m.sk === 0 || m.sk === 1 || m.sk === 2 ? m.sk : null); else doJump(p); }
          else if (p.st === ST.SHOOT && p.relG < 0) p.relG = typeof m.g === 'number' ? clamp(m.g, 0, 1) : clamp(p.shT / p.shDur, 0, 1);
        } else if (m.k === 'S') {
          const h = ball.holder;
          if (h === p) doPass(p, +m.x || 0, +m.z || 0); else if (h && h.team === p.team) { if (isBot(h)) passTo(h, p); } else doSteal(p);
        } else if (m.k === 'A') doMove(p, clamp(+m.x || 0, -1, 1), clamp(+m.z || 0, -1, 1));
        else if (m.k === 'W') doFake(p);
      },
      onNet(m) {
        if (m.t === 's') { if (!isHost && Array.isArray(m.f)) interp.push(m.f[0], m.f); return; }
        if (m.t === 'left') { const p = P.find(q => q.id === m.id); if (p) { p.bot = true; p.id = 0; const d = dudes[p.idx]; if (d.userData.tag) d.userData.tag.visible = false; } return; }
        if (m.t !== 'ev') return;
        const who = m.i != null && P[m.i] ? label(P[m.i]) : '';
        if (m.k === 'score') { SP.banner(m.dunk ? 'SLAM DUNK!' : m.pts === 3 ? 'THREE!' : m.pts + ' POINTS', who, 1.3); if (m.dunk) SP.sfx.kick(); else SP.sfx.swish(); SP.sfx.cheer(m.dunk ? 1 : 0.7); }
        else if (m.k === 'rim') SP.sfx.rim();
        else if (m.k === 'bounce') SP.sfx.bounce(0.6);
        else if (m.k === 'shot') SP.sfx.whoosh();
        else if (m.k === 'pass') SP.sfx.whoosh();
        else if (m.k === 'block') { SP.toast('BLOCKED by ' + who + '!', '#ffd23f'); SP.sfx.kick(); }
        else if (m.k === 'steal') { SP.toast((m.pass ? 'Intercepted by ' : 'Stolen by ') + who + '!', '#ffd23f'); SP.sfx.click(); }
        else if (m.k === 'ankle') { SP.toast('Ankle breaker! ' + who + ' is left behind', '#ffd23f', 1.1); }
        else if (m.k === 'oob') { SP.toast('Out of bounds — ' + SP.TEAMS[m.team].name + ' ball', SP.TEAMS[m.team].css, 1.2); SP.sfx.whistle(); }
        else if (m.k === 'clock') { SP.banner('SHOT CLOCK', 'Turnover', 1.2); SP.sfx.buzzer(); }
        else if (m.k === 'check') { SP.toast(SP.TEAMS[m.team].name + ' ball', SP.TEAMS[m.team].css, 1.1); SP.sfx.whistle(); stopGauge(false); }
        else if (m.k === 'msg' && m.to === myId) SP.toast(String(m.m), '#ff9a8a', 1.3);
      },
      onKey(code, down) {
        if (meIdx < 0 || !frame) return;
        if (code === 'KeyD') {
          if (down) {
            const o = HDR + meIdx * PS; let sk;
            if (frame[4] === meIdx && !frame[10] && !frame[11] && frame[o + 4] === ST.FREE) { sk = guessKind(); startGauge(sk); } else lateOK = true;
            ctx.send({ t: 'k', k: 'D', d: 1, sk });
          } else { lateOK = false; if (stopGauge(true) === undefined) ctx.send({ t: 'k', k: 'D', d: 0 }); }
        } else if (!down) return;
        else if (code === 'KeyS' || code === 'KeyA') { const a = SP.axis(); ctx.send({ t: 'k', k: code === 'KeyS' ? 'S' : 'A', x: a.x, z: a.z }); }
        else if (code === 'KeyW') ctx.send({ t: 'k', k: 'W' });
      },
      update(dt) {
        if (meIdx >= 0) { // tell the host which way I am pushing, and whether I am in a stance
          const a = SP.axis(), s = SP.sprint() ? 1 : 0, g = SP.key('KeyA') ? 1 : 0, key = a.x + ',' + a.z + ',' + s + ',' + g; sentT += dt;
          if (key !== sentIn || sentT > 0.25) { sentIn = key; sentT = 0; ctx.send({ t: 'in', x: a.x, z: a.z, s, g }); }
        }
        if (gaugeOn) { gT += dt; SP.gauge.set(gT / gDur); if (gT >= gDur * 1.25) stopGauge(true); }
        else if (lateOK && frame && meIdx >= 0) { const o = HDR + meIdx * PS; if (!SP.key('KeyD')) lateOK = false; else if (frame[4] === meIdx && frame[o + 4] === ST.SHOOT) startGauge((frame[o + 5] >> 2) & 3); } // D went down just as the ball arrived: the shot has started, show its bar
        frame = isHost ? (curF ? SP.mix(prevF, curF, clamp(simAcc / STEP, 0, 1), kindOf, hostOut) : null) : interp.sample(kindOf); // the host draws between its last two steps
        if (frame) { draw(frame, dt); if (frame[5] === BALL.HELD && frame[4] >= 0 && (bounceT -= dt) <= 0) { bounceT = 0.42; if (!frame[11]) SP.sfx.bounce(0.25); } }
      },
      dispose() { /* nothing outside the scene */ },
      _dbg: { P, G, ball, ST, BALL, SK, MV, get frame() { return frame; }, meIdx, n, checkBall, hoopD, startShot, release, doJump, doMove, doFake, doSteal, exposure, setHolder },
    };
    return game;
  },
};
})();
