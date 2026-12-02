/* Sports Party — 7 v 7 mini soccer. Each person controls one player at a time and switches between
   teammates; the computer runs everyone else and both goalkeepers. No offside, no fouls.
   The pitch runs along x (goals at x = ±32); the camera sits on the +z side, so up on screen is -z. */
(() => {
'use strict';
const SP = window.SP, T = SP.T, gfx = SP.gfx, $ = SP.$;
const { clamp, lerp, esc, gauss, dist, r2, r3, wrapAng } = SP.util;
const STEP = 1 / 60;

const HALF_SECS = [120, 180, 240];
const FX = 32, FZ = 20, GOAL_W = 3, GOAL_H = 2.3, N = 7, GRAV = 9.8;
// where each player lines up: x from -1 (own goal) to 1 (their goal), z from -1 to 1. Keeper, 2 defenders, 3 midfielders, 1 striker.
const FORM = [[-0.95, 0], [-0.58, -0.42], [-0.58, 0.42], [-0.15, -0.68], [-0.2, 0], [-0.15, 0.68], [0.32, 0]];
const USER_SLOTS = [6, 4, 3, 5, 1, 2];
const ST = { RUN: 0, TACKLE: 1, SLIDE: 2, DOWN: 3, STUN: 4, DIVE: 5, HOLD: 6 };
const TOUCH = [0.75, 0.55, 0.4];
const SHOOT_R = 14;               // the computer shoots once it is this close to goal
const MARK = [0.4, 0.65, 0.85];   // how tightly the computer's defenders stick to attackers, by level
const HDR = 12, PS = 4; // what the host sends each tick: 12 header numbers, 4 per player, then who controls whom
const kindOf = i => i < HDR ? (i >= 6 && i <= 8 ? 0 : i === 0 ? 0 : 2) : i < HDR + 2 * N * PS ? ((i - HDR) % PS === 2 ? 1 : (i - HDR) % PS === 3 ? 2 : 0) : 2;

function buildPitch() {
  const scene = new T.Scene(); gfx.lights(scene, 0x86c5ff, 1.5, 1.9);
  const MX = 7, MZ = 5, W = 2048, H = Math.round(W * (2 * FZ + 2 * MZ) / (2 * FX + 2 * MX)), S = W / (2 * FX + 2 * MX), px = x => (x + FX + MX) * S, pz = z => (z + FZ + MZ) * S;
  const tex = gfx.tex(W, H, g => {
    g.fillStyle = '#2f7d33'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#3a9140' : '#358738'; g.fillRect(px(-FX + i * 4), pz(-FZ), 4 * S + 1, 2 * FZ * S); }
    g.strokeStyle = '#f6f6f2'; g.lineWidth = 3; g.fillStyle = '#f6f6f2';
    g.strokeRect(px(-FX), pz(-FZ), 2 * FX * S, 2 * FZ * S);
    g.beginPath(); g.moveTo(px(0), pz(-FZ)); g.lineTo(px(0), pz(FZ)); g.stroke();
    g.beginPath(); g.arc(px(0), pz(0), 5.5 * S, 0, 7); g.stroke(); g.beginPath(); g.arc(px(0), pz(0), 0.25 * S, 0, 7); g.fill();
    for (const s of [-1, 1]) {
      g.strokeRect(px(s > 0 ? FX - 10 : -FX), pz(-10), 10 * S, 20 * S); g.strokeRect(px(s > 0 ? FX - 4 : -FX), pz(-5.5), 4 * S, 11 * S);
      g.beginPath(); g.arc(px(s * (FX - 7)), pz(0), 0.22 * S, 0, 7); g.fill();
      g.beginPath(); g.arc(px(s * (FX - 7)), pz(0), 5.5 * S, s > 0 ? Math.PI * 0.68 : -Math.PI * 0.32, s > 0 ? Math.PI * 1.32 : Math.PI * 0.32); g.stroke();
    }
  });
  gfx.ground(scene, 2 * FX + 2 * MX, 2 * FZ + 2 * MZ, tex);
  gfx.ground(scene, 160, 120, 0x2a6a2e, 0, 0, -0.03);
  const white = gfx.mat(0xf6f6f2), netMat = new T.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.45 });
  for (const s of [-1, 1]) { // goals
    for (const z of [-GOAL_W, GOAL_W]) gfx.box(scene, 0.14, GOAL_H, 0.14, white, s * FX, GOAL_H / 2, z);
    gfx.box(scene, 0.14, 0.14, 2 * GOAL_W + 0.14, white, s * FX, GOAL_H, 0);
    const back = new T.Mesh(new T.PlaneGeometry(2 * GOAL_W, GOAL_H, 12, 5), netMat); back.rotation.y = Math.PI / 2; back.position.set(s * (FX + 1.6), GOAL_H / 2, 0); scene.add(back);
    const top = new T.Mesh(new T.PlaneGeometry(1.6, 2 * GOAL_W, 3, 12), netMat); top.rotation.x = -Math.PI / 2; top.position.set(s * (FX + 0.8), GOAL_H, 0); scene.add(top);
    for (const z of [-GOAL_W, GOAL_W]) { const side = new T.Mesh(new T.PlaneGeometry(1.6, GOAL_H, 3, 5), netMat); side.position.set(s * (FX + 0.8), GOAL_H / 2, z); scene.add(side); }
  }
  // boards and stands on the far side and behind the goals
  const crowd = gfx.tex(256, 64, (g, w, h) => { g.fillStyle = '#39404f'; g.fillRect(0, 0, w, h); const cols = ['#e0483c', '#3c7be0', '#f2c14e', '#f4f4f0', '#5cc46a', '#c9a27a']; for (let i = 0; i < 900; i++) { g.fillStyle = cols[i % 6]; g.fillRect(Math.random() * w, Math.random() * h, 3, 3); } });
  crowd.wrapS = T.RepeatWrapping; crowd.repeat.set(4, 1);
  const cm = new T.MeshLambertMaterial({ map: crowd }), ads = [0xe0483c, 0xf2c14e, 0x3c7be0, 0xf4f4f0, 0x5cc46a];
  for (let i = 0; i < 10; i++) gfx.box(scene, 7.9, 0.9, 0.3, ads[i % 5], -36 + i * 8 + 4, 0.45, -FZ - MZ + 0.3);
  gfx.box(scene, 96, 12, 14, cm, 0, 6, -FZ - MZ - 8); gfx.box(scene, 96.4, 0.3, 14.4, 0x2b303b, 0, 12.1, -FZ - MZ - 8); for (const sx of [-1, 1]) gfx.box(scene, 12.4, 0.3, 60.4, 0x2b303b, sx * (FX + MX + 7), 9.1, -4); // roofs gfx.box(scene, 12, 9, 60, cm, -FX - MX - 7, 4.5, -4); gfx.box(scene, 12, 9, 60, cm, FX + MX + 7, 4.5, -4);
  return scene;
}

const sport = SP.sports.soccer = {
  name: 'Soccer', icon: '⚽', teams: true,
  blurb: '7 v 7. Switch between players, pass, through ball, power shots.',
  lengths: HALF_SECS.map(s => '2 × ' + s / 60 + ' min'),
  lineup: (a, b) => { const f = c => c ? c + (c > 1 ? ' players' : ' player') + ' + ' + (N - c) + ' bots' : N + ' bots'; return `7 v 7 — Red: ${f(Math.min(a, 6))}, Blue: ${f(Math.min(b, 6))}.`; },
  keys: '<kbd>←↑↓→</kbd> move &nbsp; <kbd>Shift</kbd> sprint<br>Attack: <kbd>S</kbd> pass <kbd>W</kbd> through <kbd>A</kbd> lob <kbd>D</kbd> shoot<br>Defend: <kbd>S</kbd> switch <kbd>D</kbd> tackle <kbd>A</kbd> slide',
  help: '<li>Arrow keys run, <kbd>Shift</kbd> or <kbd>E</kbd> sprints. You control the player with the yellow ring.</li><li><b>Attacking</b> — <kbd>S</kbd> short pass toward the arrow you hold; you take over the receiver</li><li><kbd>W</kbd> through ball into space &nbsp; <kbd>A</kbd> lob / cross</li><li>Hold <kbd>D</kbd> to charge a shot, let go to shoot. <kbd>↑</kbd><kbd>↓</kbd> pick the corner. Too much power goes over the bar.</li><li><b>Defending</b> — <kbd>S</kbd> switch to the teammate nearest the ball</li><li><kbd>D</kbd> standing tackle &nbsp; <kbd>A</kbd> slide tackle (long reach, but you stay down if you miss)</li><li>Goalkeepers play by themselves. Ball out of play: kick-ins, corners and goal kicks. Teams swap ends at half-time.</li>',
  create(ctx) {
    const { setup, isHost, myId } = ctx, HALF = HALF_SECS[setup.len], diff = setup.diff;
    // ---------- who is who ----------
    const P = [];
    for (let t = 0; t < 2; t++) for (let s = 0; s < N; s++) P.push({ idx: P.length, team: t, slot: s, x: 0, z: 0, vx: 0, vz: 0, face: 0, st: 0, stT: 0, ctrl: 0, mx: 0, mz: 0, sprint: false, cd: 0, kickCd: 0, ai: { t: 0, side: 1, sideT: 0, react: -1, hold: 0 } });
    const users = setup.players.map(p => ({ id: p.id, name: p.name, team: p.team, pi: -1, mx: 0, mz: 0, sprint: false, dOwn: false, gone: false }));
    for (let t = 0; t < 2; t++) users.filter(u => u.team === t).slice(0, 6).forEach((u, i) => { u.pi = t * N + USER_SLOTS[i]; P[u.pi].ctrl = u.id; });
    const teamHasUser = t => users.some(u => u.team === t && !u.gone && u.pi >= 0) && !SP.debug.auto;
    const isAI = p => !p.ctrl || SP.debug.auto;
    const me = users.find(u => u.id === myId && u.pi >= 0);

    // ============ host: the real match ============
    const G = { score: [0, 0], half: 0, t: HALF, dir0: 1, dead: 0, restart: null, protect: 0, hold: 0, celebrate: 0, lastGoal: 0, time: 0, over: false };
    const ball = { x: 0, y: 0.11, z: 0, vx: 0, vy: 0, vz: 0, owner: -1, last: 0, passTo: -1, shot: false, kicker: -1, safe: 0 };
    const dirOf = t => t === 0 ? G.dir0 : -G.dir0;       // +1: that team attacks toward +x
    const ev = (k, o) => ctx.emit(Object.assign({ t: 'ev', k }, o));
    const pd = (a, b) => dist(a.x, a.z, b.x, b.z);
    const nearestOpp = (p, x = p.x, z = p.z) => { let m = 99; for (const q of P) if (q.team !== p.team) m = Math.min(m, dist(x, z, q.x, q.z)); return m; };
    function giveControl(u, idx) { if (u.pi >= 0) P[u.pi].ctrl = 0; u.pi = idx; P[idx].ctrl = u.id; u.dOwn = false; }
    function onGain(p) { // a player just got the ball: if nobody steers them, hand them to the nearest person on that team
      if (p.slot === 0 || p.ctrl) return;
      let best = null, bd = 1e9;
      for (const u of users) { if (u.team !== p.team || u.gone || u.pi < 0) continue; const d = ball.kicker === u.pi ? -1 : pd(P[u.pi], p); if (d < bd) { bd = d; best = u; } }
      if (best) giveControl(best, p.idx);
    }
    function setOwner(p) { ball.owner = p.idx; ball.last = p.team; ball.passTo = -1; ball.shot = false; ball.vy = 0; ball.safe = 0.45; p.ai.t = TOUCH[diff] + Math.random() * 0.35; onGain(p); } // the computer needs a touch before it plays the ball on
    function kick(p, vx, vy, vz, passTo = -1, shot = false) {
      const sp = Math.sqrt(vx * vx + vz * vz) || 1;
      ball.owner = -1; ball.x = p.x + vx / sp * 0.6; ball.z = p.z + vz / sp * 0.6; ball.y = 0.11; ball.vx = vx; ball.vy = vy; ball.vz = vz;
      ball.last = p.team; ball.passTo = passTo; ball.shot = shot; ball.kicker = p.idx; p.kickCd = 0.35; p.face = Math.atan2(vx, vz); G.protect = 0;
      if (p.st === ST.HOLD) p.st = ST.RUN;
      ev('kick', { v: shot ? 1 : 0.6 });
      if (passTo >= 0 && p.ctrl && !P[passTo].ctrl && P[passTo].slot !== 0) { const u = users.find(q => q.id === p.ctrl); if (u) giveControl(u, passTo); }
    }
    // pick the teammate a pass in direction (dx, dz) is meant for
    function pickMate(p, dx, dz, forwardBias) {
      const len = Math.sqrt(dx * dx + dz * dz), d0 = dirOf(p.team); let best = null, bs = -1e9;
      const fx = len > 0 ? dx / len : Math.sin(p.face), fz = len > 0 ? dz / len : Math.cos(p.face);
      for (const q of P) {
        if (q.team !== p.team || q === p) continue;
        const qx = q.x - p.x, qz = q.z - p.z, d = Math.sqrt(qx * qx + qz * qz) || 1, cos = (qx * fx + qz * fz) / d;
        if (cos < 0.3) continue;
        const s = cos * 12 - Math.abs(d - 12) * 0.25 + forwardBias * qx * d0 * 0.12 - (q.slot === 0 ? 4 : 0);
        if (s > bs) { bs = s; best = q; }
      }
      return best;
    }
    function passGround(p, q, lead) {
      const d0 = dirOf(p.team), d = pd(p, q), sp = clamp(8 + d * 0.8 + (lead ? 2 : 0), 10, 26), tt = d / sp;
      const tx = q.x + q.vx * tt * 0.8 + (lead ? d0 * clamp(d * 0.35, 4, 9) : 0), tz = q.z + q.vz * tt * 0.8;
      const ax = tx - p.x, az = tz - p.z, al = Math.sqrt(ax * ax + az * az) || 1, sp2 = clamp(8 + al * 0.8, 10, 26);
      kick(p, ax / al * sp2, 0, az / al * sp2, q.idx);
    }
    function passLob(p, q) {
      const d = pd(p, q), tt = 0.8 + d / 28, tx = q.x + q.vx * tt * 0.6, tz = q.z + q.vz * tt * 0.6;
      kick(p, (tx - p.x) / tt, GRAV * tt / 2, (tz - p.z) / tt, q.idx);
    }
    function shoot(p, power, aimZ, noise) {
      const d0 = dirOf(p.team), gx = d0 * FX, gk = P[(1 - p.team) * N];
      const tz = aimZ ? aimZ * 2.3 : (gk.z > 0 ? -1.9 : 1.9);
      const ang = Math.atan2(tz - p.z, gx - p.x) + gauss() * noise, sp = 17 + 13 * power;
      kick(p, Math.cos(ang) * sp, 1.2 + power * power * 7.2 + (Math.random() - 0.5), Math.sin(ang) * sp, -1, true);
      ev('shot');
    }
    function tackle(p) { if (p.st !== ST.RUN || p.cd > 0 || ball.owner === p.idx) return; p.st = ST.TACKLE; p.stT = 0.28; p.cd = 0.8; }
    function slide(p) { if (p.st !== ST.RUN || p.cd > 0 || ball.owner === p.idx) return; p.st = ST.SLIDE; p.stT = 0.5; p.cd = 1.6; }
    function switchPlayer(u) {
      let best = -1, bd = 1e9, second = -1, sd = 1e9;
      for (const q of P) { if (q.team !== u.team || q.slot === 0 || (q.ctrl && q.ctrl !== u.id)) continue; const d = dist(q.x, q.z, ball.x, ball.z); if (d < bd) { second = best; sd = bd; best = q.idx; bd = d; } else if (d < sd) { second = q.idx; sd = d; } }
      const pick = best === u.pi ? second : best; if (pick >= 0) giveControl(u, pick);
    }
    function place(team, taker, x, z) { // dead ball: put it at a spot with `taker` on it and the other team at a distance
      taker.x = x; taker.z = z; taker.vx = taker.vz = 0; taker.st = ST.RUN; taker.face = Math.atan2(-x, -z);
      ball.x = x; ball.z = z; ball.y = 0.11; ball.vx = ball.vy = ball.vz = 0; setOwner(taker);
      for (const q of P) if (q.team !== team) { const d = pd(q, taker); if (d < 5 && d > 0.01) { q.x = taker.x + (q.x - taker.x) / d * 5; q.z = taker.z + (q.z - taker.z) / d * 5; } else if (d <= 0.01) q.x -= 5 * Math.sign(x || 1); }
      G.protect = 2.2;
    }
    function kickoff(team) {
      for (const p of P) {
        const d = dirOf(p.team), f = FORM[p.slot];
        p.x = Math.min(f[0], -0.05) * FX * d; p.z = f[1] * FZ * 0.9; p.vx = p.vz = 0; p.st = ST.RUN; p.stT = 0; p.cd = 0; p.kickCd = 0; p.face = Math.atan2(d, 0); p.ai.react = -1;
      }
      const d = dirOf(team), fw = P[team * N + 6], mf = P[team * N + 4];
      mf.x = -3 * d; mf.z = 3;
      place(team, fw, 0, 0); fw.face = Math.atan2(-d, 0.6);
      for (const q of P) if (q.team !== team && dist(q.x, q.z, 0, 0) < 5.6) q.x = -5.6 * dirOf(q.team);
      G.hold = 1.2; G.protect = 2.6; G.dead = 0; G.restart = null; G.celebrate = 0;
      ev('whistle');
    }
    function outOfPlay() {
      if (ball.z > FZ + 0.15 || ball.z < -FZ - 0.15) { // over a touchline: kick-in to the other team
        G.restart = { kind: 'in', team: 1 - ball.last, x: clamp(ball.x, -FX + 1, FX - 1), z: Math.sign(ball.z) * (FZ - 0.2) }; G.dead = 1; ev('out', { kind: 'in', team: G.restart.team });
      } else if (ball.x > FX || ball.x < -FX) {
        const side = Math.sign(ball.x), att = dirOf(0) === side ? 0 : 1; // the team attacking this end
        if (Math.abs(ball.z) < GOAL_W && ball.y < GOAL_H) {
          G.score[att]++; G.lastGoal = att; G.celebrate = 2.8; ball.owner = -1; ball.vx *= 0.2; ball.vz *= 0.2; ev('goal', { team: att, s: G.score.slice(), i: ball.kicker }); return true;
        }
        if (ball.last !== att) { G.restart = { kind: 'corner', team: att, x: side * (FX - 0.4), z: Math.sign(ball.z || 1) * (FZ - 0.4) }; ev('out', { kind: 'corner', team: att }); }
        else { G.restart = { kind: 'gk', team: 1 - att, x: side * (FX - 4), z: 0 }; ev('out', { kind: 'gk', team: 1 - att }); }
        G.dead = 1;
      } else return false;
      ball.vx = ball.vy = ball.vz = 0; ball.owner = -1; return true;
    }
    function doRestart(r) {
      if (r.kind === 'gk') { const gk = P[r.team * N]; place(r.team, gk, r.x, r.z); gk.st = ST.HOLD; gk.ai.hold = 1; return; }
      let taker = null, bd = 1e9; for (const q of P) if (q.team === r.team && q.slot !== 0) { const d = dist(q.x, q.z, r.x, r.z); if (d < bd) { bd = d; taker = q; } }
      place(r.team, taker, r.x, r.z);
    }

    // ---------- the computer's players ----------
    const moveTo = (p, x, z, sprint, stopR = 0.4) => { // going to a spot they slow down as they arrive; going for the ball (small stopR) they do not
      const dx = x - p.x, dz = z - p.z, d = Math.sqrt(dx * dx + dz * dz);
      if (d < stopR) { p.mx = 0; p.mz = 0; } else { const k = stopR >= 0.3 ? Math.min(1, 0.2 + d / 2) : 1; p.mx = dx / d * k; p.mz = dz / d * k; }
      p.sprint = !!sprint && d > 2; return d;
    };
    function meet(p) { const sp = Math.sqrt(ball.vx * ball.vx + ball.vz * ball.vz), lead = clamp(pd(p, ball) / 9, 0, 0.9) * (sp > 3 ? 1 : 0); moveTo(p, ball.x + ball.vx * lead, ball.z + ball.vz * lead, true, 0.05); }
    function formPos(p, attacking) {
      const d = dirOf(p.team), f = FORM[p.slot], bxn = clamp(ball.x / FX * d, -1, 1);
      let fx = f[0] + bxn * 0.42 + (attacking ? 0.16 : -0.08);
      if (p.slot <= 2) fx = Math.min(fx, 0.15); if (p.slot === 6) fx = Math.max(fx, -0.1);
      return [clamp(fx, -0.9, 0.88) * FX * d + Math.sin(G.time * 0.6 + p.idx * 1.7) * 1.5, clamp(f[1] * 0.85 + ball.z / FZ * 0.28, -0.93, 0.93) * FZ + Math.cos(G.time * 0.5 + p.idx * 2.3) * 1.5];
    }
    function keeper(p, dt) {
      const d = dirOf(p.team), gx = -d * FX, a = p.ai, lvl = teamHasUser(p.team) ? 1 : diff;
      p.mx = 0; p.mz = 0; p.sprint = false;
      if (ball.owner === p.idx) { // holding it: wait a moment, then send it to someone free
        if ((a.hold -= dt) > 0 || G.hold > 0) return;
        let best = null, bs = -1e9;
        for (const q of P) { if (q.team !== p.team || q === p) continue; const dq = pd(p, q), s = Math.min(8, nearestOpp(q)) - Math.abs(dq - 18) * 0.2 + Math.random(); if (s > bs) { bs = s; best = q; } }
        if (pd(p, best) < 16) passGround(p, best, false); else passLob(p, best);
        return;
      }
      if (p.st === ST.DOWN || p.st === ST.STUN) return;
      if (ball.owner < 0 && ball.vx * -d > 5) { // something is coming at my goal
        const tc = (gx - ball.x) / ball.vx;
        if (tc > 0 && tc < 1.7) {
          const zc = ball.z + ball.vz * tc;
          if (Math.abs(zc) < GOAL_W + 1.2) {
            if (a.react < 0) a.react = [0.26, 0.21, 0.14][lvl];
            if ((a.react -= dt) <= 0.0001) { a.react = 0; p.st = ST.DIVE; const dz = clamp(zc, -GOAL_W, GOAL_W) - p.z; p.mz = Math.abs(dz) > 0.15 ? Math.sign(dz) : 0; p.mx = (gx + d * 0.6 - p.x) > 0.2 ? 0.4 : (gx + d * 0.6 - p.x) < -0.2 ? -0.4 : 0; }
            return;
          }
        }
      }
      a.react = -1; if (p.st === ST.DIVE) p.st = ST.RUN;
      const bd = dist(ball.x, ball.z, gx, 0);
      if (ball.owner < 0 && bd < 9 && dist(p.x, p.z, ball.x, ball.z) < nearestOpp(p, ball.x, ball.z)) { moveTo(p, ball.x, ball.z, true, 0.1); return; } // loose ball in the box: come and claim it
      if (ball.owner >= 0 && P[ball.owner].team !== p.team && bd < 7) { moveTo(p, ball.x, ball.z, true, 0.1); return; } // one on one: come out
      const out = clamp(bd * 0.18, 0.8, 4), k = bd || 1;
      moveTo(p, gx + (ball.x - gx) / k * out, clamp(ball.z / k * out * 1.6, -2.6, 2.6), false, 0.15);
    }
    function carrier(p, dt) { // a computer player with the ball
      const d = dirOf(p.team), gx = d * FX, a = p.ai, dGoal = dist(p.x, p.z, gx, 0), press = nearestOpp(p);
      if (G.hold > 0) { p.mx = 0; p.mz = 0; return; }
      if ((a.t -= dt) <= 0) {
        a.t = [0.45, 0.3, 0.2][diff];
        if ((dGoal < SHOOT_R && Math.abs(p.z) < 9) || (dGoal < 23 && Math.random() < 0.035)) { shoot(p, 0.5 + Math.random() * 0.32, 0, [0.16, 0.11, 0.07][diff]); return; }
        if (press < 2.6 || Math.random() < 0.06 || G.protect > 0) {
          let best = null, bs = 2.2;
          for (const q of P) {
            if (q.team !== p.team || q === p) continue;
            const dq = pd(p, q); if (dq < 4 || dq > 34) continue;
            let lane = 3; const ux = (q.x - p.x) / dq, uz = (q.z - p.z) / dq;
            for (const o of P) { if (o.team === p.team) continue; const t = clamp((o.x - p.x) * ux + (o.z - p.z) * uz, 0, dq); lane = Math.min(lane, dist(o.x, o.z, p.x + ux * t, p.z + uz * t)); }
            const s = (q.x - p.x) * d * 0.12 + Math.min(8, nearestOpp(q)) * 0.35 + lane * 0.6 - (q.slot === 0 ? 3 : 0) + Math.random() * 0.6;
            if (s > bs) { bs = s; best = q; }
          }
          if (best) { passGround(p, best, false); return; }
        }
      }
      // dribble at the goal, steering away from whoever is in the way
      let tx = gx - p.x, tz = clamp(-p.z, -4, 4) * 0.6 - p.z * 0.1; const tl = Math.sqrt(tx * tx + tz * tz) || 1; tx /= tl; tz /= tl;
      let near = null, nd = 4.5; for (const o of P) if (o.team !== p.team && o.slot !== 0) { const dd = pd(p, o); if (dd < nd && (o.x - p.x) * tx + (o.z - p.z) * tz > 0) { nd = dd; near = o; } }
      if (near) { if ((a.sideT -= dt) <= 0) { a.sideT = 1 + Math.random(); a.side = ((near.z - p.z) * tx - (near.x - p.x) * tz) > 0 ? -1 : 1; } const ox = tx, oz = tz; tx = ox - oz * a.side * 1.1; tz = oz + ox * a.side * 1.1; }
      p.mx = tx; p.mz = tz; p.sprint = press > 4;
    }
    function fieldAI(p, dt, chase, cover) {
      const own = ball.owner >= 0 ? P[ball.owner] : null, botTeam = !teamHasUser(p.team);
      if (own === p) return carrier(p, dt);
      p.sprint = false;
      if (G.hold > 0) { p.mx = 0; p.mz = 0; return; }
      if (!own) {
        if (ball.passTo === p.idx || chase === p) { meet(p); return; }
        const f = formPos(p, ball.last === p.team); moveTo(p, f[0], f[1], pd(p, { x: f[0], z: f[1] }) > 6); return;
      }
      if (own.team === p.team) { const f = formPos(p, true); moveTo(p, f[0], f[1], pd(p, { x: f[0], z: f[1] }) > 6); return; }
      if (chase === p && own.st !== ST.HOLD) { // close the ball carrier down and try to win it
        const d = moveTo(p, ball.x, ball.z, true, 0.05);
        if (d < 1.3 && p.cd <= 0 && G.protect <= 0 && Math.random() < (botTeam ? [0.9, 1.5, 2.2][diff] : 1.0) * dt) tackle(p);
        return;
      }
      if (cover === p) { const gx = -dirOf(p.team) * FX, dx = gx - ball.x, dz = -ball.z, dl = Math.sqrt(dx * dx + dz * dz) || 1; moveTo(p, ball.x + dx / dl * 5, ball.z + dz / dl * 5, true); return; }
      const f = formPos(p, false), gx = -dirOf(p.team) * FX;
      let mk = null, md = 9; for (const o of P) if (o.team !== p.team && o.slot !== 0 && o !== own) { const dd = dist(o.x, o.z, f[0], f[1]); if (dd < md) { md = dd; mk = o; } }
      if (mk) { const dx = gx - mk.x, dz = -mk.z, dl = Math.sqrt(dx * dx + dz * dz) || 1, k = botTeam ? MARK[diff] : MARK[1]; f[0] = lerp(f[0], mk.x + dx / dl * 1.5, k); f[1] = lerp(f[1], mk.z + dz / dl * 1.5, k); }
      moveTo(p, f[0], f[1], pd(p, { x: f[0], z: f[1] }) > 4);
    }

    function step(dt) {
      G.time += dt;
      if (G.hold > 0) G.hold -= dt; if (G.protect > 0) G.protect -= dt; if (ball.safe > 0) ball.safe -= dt;
      if (G.celebrate > 0) { if ((G.celebrate -= dt) <= 0) kickoff(1 - G.lastGoal); } // the team that conceded kicks off
      else if (G.restart) { if ((G.dead -= dt) <= 0) { const r = G.restart; G.restart = null; doRestart(r); } }
      else if (G.hold <= 0) {
        G.t -= dt;
        if (G.t <= 0) {
          if (G.half === 0) { G.half = 1; G.t = HALF; G.dir0 = -1; ev('half'); kickoff(1); G.hold = 2.6; }
          else {
            const [a, b] = G.score, w = a === b ? -1 : a > b ? 0 : 1; G.over = true;
            ctx.end({ title: w < 0 ? 'DRAW' : SP.TEAMS[w].name.toUpperCase() + ' WINS', sub: a + ' – ' + b, winners: w < 0 ? [] : users.filter(u => u.team === w && !u.gone).map(u => u.id), rows: [['Red', a, w === 0], ['Blue', b, w === 1]] });
            return;
          }
        }
      }
      const live = G.celebrate <= 0 && !G.restart;
      // who goes for the ball on each team
      const chase = [null, null], cover = [null, null];
      for (let t = 0; t < 2; t++) {
        const list = P.filter(q => q.team === t && q.slot !== 0 && q.st !== ST.DOWN).sort((a, b) => dist(a.x, a.z, ball.x + ball.vx * 0.3, ball.z + ball.vz * 0.3) - dist(b.x, b.z, ball.x + ball.vx * 0.3, ball.z + ball.vz * 0.3));
        const firstAI = list.find(isAI), first = list[0];
        if (!first) continue;
        if (isAI(first) || pd(first, ball) > 7) { chase[t] = firstAI; if (ball.x * dirOf(t) < 4) cover[t] = list.find(q => isAI(q) && q !== firstAI); } else cover[t] = firstAI;
      }
      for (const u of users) if (!u.gone && u.pi >= 0 && !SP.debug.auto) {
        const p = P[u.pi]; p.mx = u.mx; p.mz = u.mz; p.sprint = u.sprint;
        if (live && ball.owner < 0 && ball.passTo === p.idx && !u.mx && !u.mz) meet(p); // a pass meant for my player: they run onto it until I steer
      }
      for (const p of P) {
        if (p.cd > 0) p.cd -= dt; if (p.kickCd > 0) p.kickCd -= dt;
        if (p.slot === 0) keeper(p, dt); else if (isAI(p)) { if (live && !SP.debug.hold) fieldAI(p, dt, chase[p.team], cover[p.team]); else { p.mx = 0; p.mz = 0; } }
        // states that take the legs away
        if (p.st === ST.TACKLE) { p.vx = Math.sin(p.face) * 8.5; p.vz = Math.cos(p.face) * 8.5; if ((p.stT -= dt) <= 0) p.st = ST.RUN; }
        else if (p.st === ST.SLIDE) { const v = 5 + 12 * Math.max(0, p.stT); p.vx = Math.sin(p.face) * v; p.vz = Math.cos(p.face) * v; if ((p.stT -= dt) <= 0) { p.st = ST.DOWN; p.stT = 0.65; } }
        else if (p.st === ST.DOWN || p.st === ST.STUN) { p.vx *= 1 - Math.min(1, 8 * dt); p.vz *= 1 - Math.min(1, 8 * dt); if ((p.stT -= dt) <= 0) p.st = ST.RUN; }
        else if (p.st === ST.HOLD) { p.vx = 0; p.vz = 0; }
        else {
          const len = Math.sqrt(p.mx * p.mx + p.mz * p.mz), canMove = G.hold <= 0;
          const top = p.st === ST.DIVE ? 7.6 : (p.sprint ? 7.8 : 6.3) * (ball.owner === p.idx ? 0.9 : 1) * (p.slot === 0 ? 0.92 : 1);
          const tx = canMove && len > 0.01 ? p.mx / Math.max(1, len) * top : 0, tz = canMove && len > 0.01 ? p.mz / Math.max(1, len) * top : 0, acc = (p.st === ST.DIVE ? 60 : 26) * dt;
          p.vx += clamp(tx - p.vx, -acc, acc); p.vz += clamp(tz - p.vz, -acc, acc);
          if (p.st !== ST.DIVE && p.vx * p.vx + p.vz * p.vz > 0.5) p.face += wrapAng(Math.atan2(p.vx, p.vz) - p.face) * Math.min(1, 13 * dt); // turn, do not snap
        }
        p.x = clamp(p.x + p.vx * dt, -FX - 2, FX + 2); p.z = clamp(p.z + p.vz * dt, -FZ - 2, FZ + 2);
      }
      for (let i = 0; i < P.length; i++) for (let k = i + 1; k < P.length; k++) { // bodies push each other apart
        const a = P[i], b = P[k], dx = b.x - a.x, dz = b.z - a.z, d = Math.sqrt(dx * dx + dz * dz);
        if (d < 0.7 && d > 0.001) { const push = (0.7 - d) / 2; a.x -= dx / d * push; a.z -= dz / d * push; b.x += dx / d * push; b.z += dz / d * push; }
      }
      if (!live) { if (G.celebrate > 0) { ball.x += ball.vx * dt; ball.z += ball.vz * dt; ball.vy -= GRAV * dt; ball.y = Math.max(0.11, ball.y + ball.vy * dt); ball.vx *= 0.96; ball.vz *= 0.96; } return; }

      // ---------- the ball ----------
      if (ball.owner >= 0) {
        const o = P[ball.owner];
        if (o.st === ST.STUN || o.st === ST.DOWN) ball.owner = -1;
        else {
          const hold = o.st === ST.HOLD, tx = o.x + Math.sin(o.face) * (hold ? 0.3 : 0.55), tz = o.z + Math.cos(o.face) * (hold ? 0.3 : 0.55), k = Math.min(1, 30 * dt); // glued to the front foot
          ball.x += (tx - ball.x) * k; ball.z += (tz - ball.z) * k; ball.y = hold ? 1.15 : 0.11; ball.vx = o.vx; ball.vz = o.vz; ball.vy = 0;
          if (!hold && G.protect <= 0 && ball.safe <= 0) for (const q of P) { // someone taking it off them (not in the first moment after a touch)
            if (q.team === o.team) continue;
            const d = dist(q.x, q.z, ball.x, ball.z);
            if (q.slot === 0) { if (d < 1 && q.st !== ST.DOWN && Math.random() < 6 * dt) { o.st = ST.STUN; o.stT = 0.4; o.kickCd = 0.6; setOwner(q); q.st = ST.HOLD; q.ai.hold = 1.8; ev('save'); break; } continue; }
            const front = Math.sin(o.face) * (q.x - o.x) + Math.cos(o.face) * (q.z - o.z) > -0.15; // the tackler is in front of or beside the dribbler
            if (q.st === ST.TACKLE && d < (front ? 0.9 : 0.6)) { o.st = ST.STUN; o.stT = 0.45; o.kickCd = 0.6; setOwner(q); q.st = ST.RUN; ev('tackle'); break; }
            if (q.st === ST.SLIDE && d < 1.05) { o.st = ST.STUN; o.stT = 0.7; o.kickCd = 0.7; ball.owner = -1; ball.last = q.team; ball.vx = Math.sin(q.face) * 9; ball.vz = Math.cos(q.face) * 9; ball.vy = 1.5; ball.kicker = q.idx; q.kickCd = 0.3; ev('tackle'); break; }
            // standing on the ball is a slow way to win it, and hopeless from behind
            if (q.st === ST.RUN && d < 0.5) { if (Math.random() < (isAI(q) && !teamHasUser(q.team) ? [0.8, 1.3, 1.9][diff] : 1.3) * (front ? 1 : 0.1) * dt) { o.st = ST.STUN; o.stT = 0.25; o.kickCd = 0.5; setOwner(q); ev('tackle'); break; } }
          }
        }
      }
      if (ball.owner < 0) {
        ball.vy -= GRAV * dt; ball.x += ball.vx * dt; ball.y += ball.vy * dt; ball.z += ball.vz * dt;
        if (ball.y <= 0.11) {
          ball.y = 0.11; if (ball.vy < -2) { ball.vy = -ball.vy * 0.55; ev('bounce'); } else ball.vy = 0;
          const sp = Math.sqrt(ball.vx * ball.vx + ball.vz * ball.vz); if (sp > 0.05) { const k = Math.max(0, sp - 5 * dt) / sp; ball.vx *= k; ball.vz *= k; } else { ball.vx = 0; ball.vz = 0; }
        }
        // the frame of the goal
        if (Math.abs(ball.x) > FX - 0.15 && Math.abs(ball.x) < FX + 0.3 && ball.vx * ball.x > 0) {
          const post = Math.abs(Math.abs(ball.z) - GOAL_W) < 0.17 && ball.y < GOAL_H + 0.15, bar = Math.abs(ball.z) < GOAL_W && Math.abs(ball.y - GOAL_H) < 0.17;
          if (post || bar) { ball.vx = -ball.vx * 0.55; ball.x = Math.sign(ball.x) * (FX - 0.2); if (bar) ball.vy = -Math.abs(ball.vy) * 0.5; ball.shot = false; ev('post'); }
        }
        // who gets to it
        const bsp = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy + ball.vz * ball.vz);
        let best = null, bd = 9;
        for (const q of P) {
          if (q.st === ST.DOWN || q.st === ST.STUN || (q.idx === ball.kicker && q.kickCd > 0)) continue;
          const gkp = q.slot === 0, d = dist(q.x, q.z, ball.x, ball.z), reach = gkp ? (q.st === ST.DIVE ? 1.25 : 1.05) : ball.passTo === q.idx ? 1.05 : 0.8;
          if (d < reach && ball.y < (gkp ? 2.45 : 1.4) && d < bd) { bd = d; best = q; }
        }
        if (best) {
          const gkp = best.slot === 0, d0 = dirOf(best.team);
          if (gkp && ball.shot && bsp > 21 && Math.random() < 0.4) { // too hot to hold: punch it away
            ball.vx = d0 * (6 + Math.random() * 6); ball.vy = 3 + Math.random() * 3; ball.vz = (Math.random() < 0.5 ? -1 : 1) * (5 + Math.random() * 7); ball.last = best.team; ball.kicker = best.idx; best.kickCd = 0.5; ball.shot = false; ev('save');
          } else if (!gkp && ball.passTo !== best.idx && ((ball.shot && bsp > 16) || (best.team !== ball.last && bsp > 21))) { // a shot, or a rocket from the other team, hits a body and bounces off; passes are brought under control
            const nx = (ball.x - best.x) / (bd || 1), nz = (ball.z - best.z) / (bd || 1), vn = ball.vx * nx + ball.vz * nz;
            if (vn < 0) { ball.vx = (ball.vx - 2 * vn * nx) * 0.35; ball.vz = (ball.vz - 2 * vn * nz) * 0.35; } ball.last = best.team; ball.kicker = best.idx; best.kickCd = 0.3; ball.shot = false; ev('bounce');
          } else {
            const wasShot = ball.shot; setOwner(best);
            if (gkp) { best.st = ST.HOLD; best.ai.hold = 1.8 + Math.random() * 0.6; best.ai.react = -1; if (wasShot) ev('save'); }
          }
        }
      }
      outOfPlay();
    }
    function encode() {
      const f = [r3(G.time), G.score[0], G.score[1], Math.ceil(Math.max(0, G.t)), G.half, G.dir0, r3(ball.x), r3(ball.y), r3(ball.z), ball.owner, G.celebrate > 0 || G.restart ? 1 : 0, G.protect > 0 ? 1 : 0];
      for (const p of P) f.push(r3(p.x), r3(p.z), r3(p.face), p.st);
      for (const u of users) f.push(u.gone ? -1 : u.pi);
      return f;
    }

    // ============ everyone: drawing ============
    const scene = buildPitch(), camera = new T.PerspectiveCamera(36, 1, 0.1, 400);
    const dudes = P.map((p, i) => {
      const tm = SP.TEAMS[p.team], gkp = p.slot === 0;
      const d = gfx.dude({ shirt: gkp ? (p.team ? 0x4fd08a : 0xf2c14e) : tm.color, shorts: gkp ? 0x23262e : tm.dark, socks: gkp ? 0x23262e : tm.color, skin: [0xe7b78b, 0xc98d5e, 0x8d5a3b][i % 3], sleeves: gkp, glove: gkp ? 0xf4f4f0 : undefined });
      d.scale.setScalar(1.12); d.rotation.order = 'YXZ'; scene.add(d);
      d.userData.sh = gfx.blob(scene, 0.5); d.userData.ph = 0; d.userData.px = 0; d.userData.pz = 0; d.userData.dvz = 1;
      return d;
    });
    const marks = users.map(u => { // a ring and a name that follow whoever each person controls
      const mine = u.id === myId, ring = gfx.ring(scene, mine ? 0.62 : 0.55, mine ? 0.8 : 0.66, mine ? 0xffd23f : SP.TEAMS[u.team].color, mine ? 0.95 : 0.8);
      const tag = gfx.tag(u.name, mine ? '#ffd23f' : '#ffffff'); tag.scale.set(3.2, 0.8, 1); scene.add(tag);
      return { ring, tag };
    });
    const ballM = gfx.ball(0.17, 0xfafafa, scene), ballSh = gfx.blob(scene, 0.2);
    $('hudTop').innerHTML = SP.scoreboard('');
    $('hudSport').innerHTML = '<div id="scInfo"></div>';
    const interp = new SP.Interp(0.1);
    let frame = null, gaugeOn = false, gT = 0, sentIn = '', sentT = 0, started = false, simAcc = 0, snapAcc = 0;
    let prevF = null, curF = null, dWait = 0; const hostOut = [];
    const startGauge = () => { gaugeOn = true; gT = 0; dWait = 0; SP.gauge.show('SHOT POWER — too much goes over the bar', 0.5, 0.85, 0, 0); };
    const camPos = new T.Vector3(0, 24, 40), camAt = new T.Vector3(0, 0, -2);
    camera.position.copy(camPos); camera.lookAt(camAt);
    const myPi = F => { const i = users.findIndex(u => u.id === myId); return i >= 0 ? F[HDR + 2 * N * PS + i] : -1; };
    function draw(F, dt) {
      const bx = F[6], by = F[7], bz = F[8], owner = F[9];
      P.forEach((p, i) => {
        const o = HDR + i * PS, d = dudes[i], x = F[o], z = F[o + 1], st = F[o + 3], u = d.userData;
        const raw = Math.min(12, Math.sqrt((x - u.px) * (x - u.px) + (z - u.pz) * (z - u.pz)) / Math.max(dt, 0.004)); if (Math.abs(z - u.pz) > 0.001) u.dvz = z - u.pz; u.px = x; u.pz = z;
        const sp = u.sp = lerp(u.sp || 0, raw, Math.min(1, dt * 10)); u.ph += sp * dt * 2.3;
        let y = 0, tiltX = 0, tiltZ = 0;
        if (st === ST.SLIDE) { tiltX = -1.15; y = 0.25; gfx.pose(d, -0.6, -0.6, 1.3, 0.9, 0); }
        else if (st === ST.DOWN) { tiltX = -1.45; y = 0.2; gfx.pose(d, 0.3, 0.3, 0.2, 0, 0); }
        else if (st === ST.TACKLE) gfx.pose(d, -0.5, 0.5, 1.2, -0.5, 0.25);
        else if (st === ST.STUN) gfx.pose(d, 1.0, -0.6, 0.4, -0.4, 0.45);
        else if (st === ST.DIVE) { tiltZ = 1.2 * (Math.sign(u.dvz * Math.sin(F[o + 2])) || 1); y = 0.45; gfx.pose(d, 3, 3, 0, 0, 0); }
        else if (st === ST.HOLD) gfx.pose(d, 1.3, 1.3, 0, 0, 0);
        else gfx.run(d, u.ph, Math.min(1, sp / 5));
        d.position.set(x, y, z); d.rotation.set(tiltX, F[o + 2], tiltZ); u.sh.position.set(x, 0.03, z);
      });
      const base = HDR + 2 * N * PS;
      users.forEach((u, k) => { const pi = F[base + k], m = marks[k]; m.ring.visible = m.tag.visible = pi >= 0; if (pi >= 0) { const o = HDR + pi * PS; m.ring.position.set(F[o], 0.05, F[o + 1]); m.tag.position.set(F[o], 2.9, F[o + 1]); } });
      ballM.position.set(bx, by + 0.06, bz); ballM.rotation.x += dt * 8; ballSh.position.set(bx, 0.03, bz); ballSh.scale.setScalar(0.2 + by * 0.04);
      SP.setText('sc0', F[1]); SP.setText('sc1', F[2]);
      const s = F[3]; SP.setHTML('sbMid', '<span class="clock">' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + '</span><small>' + (F[4] ? '2nd half' : '1st half') + '</small>');
      if (me) {
        const pi = myPi(F), mine = owner === pi, att = owner >= 0 && P[owner].team === me.team;
        SP.setHTML('scInfo', `You attack ${(me.team === 0 ? F[5] : -F[5]) > 0 ? 'right →' : '← left'} · ` + (mine ? '<b>Your ball</b> — S pass · W through · A lob · hold D shoot' : att ? 'S switch player' : '<b>Defend</b> — S switch · D tackle · A slide'));
      }
      const cx = clamp(bx, -22, 22) * 0.85;
      camPos.set(cx, 24, 40); camera.position.lerp(camPos, Math.min(1, dt * 3.5)); camAt.set(lerp(camAt.x, cx, Math.min(1, dt * 3.5)), 0, lerp(camAt.z, bz * 0.25 - 2, Math.min(1, dt * 3.5))); camera.lookAt(camAt);
    }

    const game = {
      scene, camera, over: false,
      hostUpdate(dt) {
        if (!started) { started = true; kickoff(0); prevF = curF = encode(); }
        simAcc = Math.min(simAcc + dt, 0.25);
        while (simAcc >= STEP) { simAcc -= STEP; step(STEP); prevF = curF; curF = encode(); if (game.over || G.over) return; }
        if ((snapAcc += dt) >= 1 / 30 - 1e-6) { snapAcc = snapAcc > 2 / 30 ? 0 : snapAcc - 1 / 30; ctx.emit({ t: 's', f: curF }); }
      },
      onInput(id, m) {
        const u = users.find(q => q.id === id && !q.gone); if (!u || u.pi < 0 || SP.debug.auto) return;
        const p = P[u.pi], own = ball.owner === p.idx, live = G.celebrate <= 0 && !G.restart && G.hold <= 0;
        if (m.t === 'in') { u.mx = clamp(+m.x || 0, -1, 1); u.mz = clamp(+m.z || 0, -1, 1); u.sprint = !!m.s; return; }
        if (m.t !== 'k' || !live) return;
        const dx = +m.x || 0, dz = +m.z || 0;
        if (m.k === 'S') { if (own) { const q = pickMate(p, dx, dz, 0); if (q) passGround(p, q, false); } else switchPlayer(u); }
        else if (m.k === 'W') { if (own) { const q = pickMate(p, dx, dz, 1); if (q) passGround(p, q, true); } }
        else if (m.k === 'A') { if (own) { const q = pickMate(p, dx, dz, 1); if (q) passLob(p, q); } else slide(p); }
        else if (m.k === 'D') {
          if (m.d) { u.dOwn = own; if (!own) tackle(p); }
          else if (own && (u.dOwn || +m.p > 0)) { const pw = clamp(+m.p || 0, 0.05, 1); shoot(p, pw, Math.sign(dz), 0.03 + pw * 0.06 + (p.sprint ? 0.02 : 0)); u.dOwn = false; }
        }
      },
      onNet(m) {
        if (m.t === 's') { if (!isHost && Array.isArray(m.f)) interp.push(m.f[0], m.f); return; }
        if (m.t === 'left') { const u = users.find(q => q.id === m.id); if (u) { u.gone = true; if (u.pi >= 0) P[u.pi].ctrl = 0; } return; }
        if (m.t !== 'ev') return;
        if (m.k === 'goal') { SP.banner('GOAL!', SP.TEAMS[m.team].name + '  ' + m.s[0] + ' – ' + m.s[1], 2.4); SP.sfx.cheer(); SP.sfx.whistle(); if (gaugeOn) { gaugeOn = false; SP.gauge.hide(); } }
        else if (m.k === 'kick') SP.sfx.kick(m.v);
        else if (m.k === 'bounce') SP.sfx.bounce(0.4);
        else if (m.k === 'save') { SP.toast('Saved!', '#ffd23f', 1); SP.sfx.glove(); }
        else if (m.k === 'post') { SP.toast('Off the woodwork!', '#fff', 1); SP.sfx.rim(); }
        else if (m.k === 'tackle') SP.sfx.kick(0.4);
        else if (m.k === 'whistle') SP.sfx.whistle();
        else if (m.k === 'half') { SP.banner('HALF-TIME', 'Teams swap ends', 2.4); SP.sfx.whistle(true); }
        else if (m.k === 'out') { SP.toast({ in: 'Kick-in', corner: 'Corner', gk: 'Goal kick' }[m.kind] + ' — ' + SP.TEAMS[m.team].name, SP.TEAMS[m.team].css, 1.2); SP.sfx.whistle(); }
      },
      onKey(code, down) {
        if (!me || !frame) return;
        const a = SP.axis();
        if (code === 'KeyD') {
          if (down) { if (frame[9] === myPi(frame) && !frame[10]) startGauge(); else dWait = 0.25; ctx.send({ t: 'k', k: 'D', d: 1 }); }
          else { const p = gaugeOn ? clamp(gT / 0.9, 0.05, 1) : 0; gaugeOn = false; dWait = 0; SP.gauge.hide(); ctx.send({ t: 'k', k: 'D', d: 0, p: r2(p), x: a.x, z: a.z }); }
        } else if (down && (code === 'KeyS' || code === 'KeyW' || code === 'KeyA')) ctx.send({ t: 'k', k: code[3], x: a.x, z: a.z });
      },
      update(dt) {
        if (me) { // tell the host which way I am pushing
          const a = SP.axis(), s = SP.sprint() ? 1 : 0, key = a.x + ',' + a.z + ',' + s; sentT += dt;
          if (key !== sentIn || sentT > 0.25) { sentIn = key; sentT = 0; ctx.send({ t: 'in', x: a.x, z: a.z, s }); }
        }
        if (gaugeOn) { gT += dt; SP.gauge.set(gT / 0.9); }
        else if (dWait > 0 && frame) { dWait -= dt; if (!SP.key('KeyD')) dWait = 0; else if (frame[9] === myPi(frame) && !frame[10]) startGauge(); } // D went down just as the ball arrived
        frame = isHost ? (curF ? SP.mix(prevF, curF, clamp(simAcc / STEP, 0, 1), kindOf, hostOut) : null) : interp.sample(kindOf); // the host draws between its last two steps
        if (frame) draw(frame, dt);
      },
      dispose() { /* nothing outside the scene */ },
      _dbg: { P, G, ball, users, ST, get frame() { return frame; }, kickoff, myPi: () => frame ? myPi(frame) : -1 },
    };
    return game;
  },
};
})();
