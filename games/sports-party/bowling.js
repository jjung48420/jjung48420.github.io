/* Sports Party — bowling. Everyone bowls for themselves, one frame at a time.
   The bowler sets position, aim, power and spin with four presses; the host works out which pins fall
   and every screen replays the same roll. Down-lane is -z, so +x is to the right on screen. */
(() => {
'use strict';
const SP = window.SP, T = SP.T, gfx = SP.gfx, $ = SP.$;
const { clamp, lerp, esc, gauss } = SP.util;

const LANE_W = 1.05, LANE_L = 18.29, RB = 0.109, RP = 0.06, R_LIE = 0.08, FULL = 1023;
const FRAMES = [5, 7, 10];
const PIN_POS = [];
for (let r = 0; r < 4; r++) for (let i = 0; i <= r; i++) PIN_POS.push([(i - r / 2) * 0.3048, -(LANE_L + r * 0.264)]);
const bits = m => { let n = 0; for (let i = 0; i < 10; i++) n += m >> i & 1; return n; };

// ---------- the roll itself: discs sliding and bumping on the lane ----------
// Only + - * / and square roots are used, so every computer gets exactly the same roll.
const SIM_DT = 1 / 240, M_BALL = 7, M_PIN = 1.6, HOOK = 0.9;
function newSim(p) {
  return { t: 0, hook: p.hook, done: false, hits: 0,
    ball: { x: p.x0, z: 0, vx: p.vx, vz: p.vz, gutter: false, done: false },
    pins: PIN_POS.map((q, i) => ({ x: q[0], z: q[1], vx: 0, vz: 0, on: !!(p.mask >> i & 1), down: false, gone: false, fall: 0, dx: 0, dz: -1 })) };
}
function knock(p) { if (p.down) return; p.down = true; const v = Math.sqrt(p.vx * p.vx + p.vz * p.vz) || 1; p.dx = p.vx / v; p.dz = p.vz / v; }
function simStep(s) {
  const b = s.ball, dt = SIM_DT, pins = s.pins; s.t += dt;
  if (!b.done) {
    if (!b.gutter) { const prog = clamp(-b.z / LANE_L, 0, 1); b.vx += s.hook * prog * prog * dt; }
    b.x += b.vx * dt; b.z += b.vz * dt;
    if (!b.gutter && (b.x > LANE_W / 2 || b.x < -LANE_W / 2)) { b.gutter = true; b.x = (b.x > 0 ? 1 : -1) * (LANE_W / 2 + 0.12); b.vx = 0; }
    if (b.z < -(LANE_L + 1.7)) b.done = true;
    if (!b.gutter) for (const p of pins) {
      if (!p.on || p.gone) continue;
      const dx = p.x - b.x, dz = p.z - b.z, rr = RB + (p.down ? R_LIE : RP), d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr || d2 === 0) continue;
      const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, vn = (p.vx - b.vx) * nx + (p.vz - b.vz) * nz;
      if (vn < 0) {
        const j = -1.62 * vn / (1 / M_BALL + 1 / M_PIN);
        b.vx -= j / M_BALL * nx; b.vz -= j / M_BALL * nz; p.vx += j / M_PIN * nx; p.vz += j / M_PIN * nz;
        knock(p); s.hits++;
      }
      const push = rr - d; p.x += nx * push; p.z += nz * push;
    }
  }
  for (let i = 0; i < 10; i++) {
    const p = pins[i]; if (!p.on || p.gone) continue;
    for (let k = i + 1; k < 10; k++) {
      const q = pins[k]; if (!q.on || q.gone || (!p.down && !q.down)) continue;
      const dx = q.x - p.x, dz = q.z - p.z, rr = (p.down ? R_LIE : RP) + (q.down ? R_LIE : RP), d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr || d2 === 0) continue;
      const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, vn = (q.vx - p.vx) * nx + (q.vz - p.vz) * nz;
      if (vn < 0) {
        const j = -1.42 * vn / 2;
        p.vx -= j * nx; p.vz -= j * nz; q.vx += j * nx; q.vz += j * nz;
        for (const o of [p, q]) if (!o.down) { if (o.vx * o.vx + o.vz * o.vz > 0.75) { knock(o); s.hits++; } else { o.vx = 0; o.vz = 0; } }
      }
      const push = (rr - d) / 2;
      if (p.down) { p.x -= nx * push; p.z -= nz * push; }
      if (q.down) { q.x += nx * push; q.z += nz * push; }
    }
  }
  let moving = false;
  for (const p of pins) {
    if (!p.on || p.gone || !p.down) continue;
    p.fall = Math.min(1, p.fall + dt / 0.3);
    const v = Math.sqrt(p.vx * p.vx + p.vz * p.vz);
    if (v > 0.05) { const k = Math.max(0, v - 3.2 * dt) / v; p.vx *= k; p.vz *= k; moving = true; } else { p.vx = 0; p.vz = 0; }
    p.x += p.vx * dt; p.z += p.vz * dt;
    if (p.x > 0.66) { p.x = 0.66; p.vx = -0.45 * p.vx; } else if (p.x < -0.66) { p.x = -0.66; p.vx = -0.45 * p.vx; }
    if (p.z < -(LANE_L + 1.25)) { p.gone = true; p.vx = 0; p.vz = 0; }
    if (p.fall < 1) moving = true;
  }
  if ((b.done && !moving) || s.t > 8) s.done = true;
}
const simMask = s => { let m = 0; s.pins.forEach((p, i) => { if (p.on && !p.down) m |= 1 << i; }); return m; };
function simulate(p) { const s = newSim(p); while (!s.done) simStep(s); return { mask: simMask(s), time: s.t }; }

// ---------- scoring ----------
// Where a player is in their game: which frame, which ball, and whether a fresh rack is set.
function frameState(rolls, N) {
  let i = 0;
  for (let f = 0; f < N - 1; f++) {
    if (i >= rolls.length) return { frame: f, ball: 0, fresh: true, done: false };
    if (rolls[i] === 10) { i++; continue; }
    if (i + 1 >= rolls.length) return { frame: f, ball: 1, fresh: false, done: false };
    i += 2;
  }
  const r = rolls.slice(i), last = { frame: N - 1, done: false };
  if (r.length === 0) return { ...last, ball: 0, fresh: true };
  if (r.length === 1) return { ...last, ball: 1, fresh: r[0] === 10 };
  if (r.length === 2 && (r[0] === 10 || r[0] + r[1] === 10)) return { ...last, ball: 2, fresh: r[1] === 10 || r[0] !== 10 };
  return { frame: N - 1, ball: 0, fresh: true, done: true };
}
function scoreCard(rolls, N) {
  const frames = []; let i = 0, total = 0, open = false;
  const mark = n => n === 0 ? '-' : String(n);
  for (let f = 0; f < N; f++) {
    const a = rolls[i], b = rolls[i + 1], c = rolls[i + 2]; let marks = '', pts = null;
    if (f < N - 1) {
      if (a === undefined) { frames.push({ marks: '', total: null }); continue; }
      if (a === 10) { marks = 'X'; if (b !== undefined && c !== undefined) pts = 10 + b + c; i += 1; }
      else if (b === undefined) { marks = mark(a); i += 2; }
      else if (a + b === 10) { marks = mark(a) + '/'; if (c !== undefined) pts = 10 + c; i += 2; }
      else { marks = mark(a) + mark(b); pts = a + b; i += 2; }
    } else {
      const r = rolls.slice(i);
      const fresh = k => k === 0 || (k === 1 ? r[0] === 10 : r[1] === 10 || r[0] !== 10); // is ball k thrown at a full rack?
      marks = r.map((v, k) => fresh(k) ? (v === 10 ? 'X' : mark(v)) : r[k - 1] + v === 10 ? '/' : mark(v)).join('');
      if (frameState(rolls, N).done) pts = r.reduce((s, v) => s + v, 0);
    }
    if (pts === null || open) { open = true; frames.push({ marks, total: null }); } else { total += pts; frames.push({ marks, total }); }
  }
  return { frames, total };
}

// ---------- scenery ----------
function buildScene() {
  const scene = new T.Scene();
  scene.background = new T.Color(0x0b1020); scene.fog = new T.Fog(0x0b1020, 22, 46);
  scene.add(new T.AmbientLight(0xffffff, 1.25));
  const d = new T.DirectionalLight(0xfff0d8, 1.7); d.position.set(3, 12, 6); scene.add(d);
  const laneTex = gfx.tex(128, 1024, (g, w, h) => {
    for (let i = 0; i < 13; i++) { g.fillStyle = i % 2 ? '#d9a55e' : '#e3b26b'; g.fillRect(i * w / 13, 0, w / 13 + 1, h); }
    g.fillStyle = '#7a4a1e';
    for (let i = -3; i <= 3; i++) { const x = w / 2 + i * w / 8, y = h * (0.8 - (3 - Math.abs(i)) * 0.012); g.beginPath(); g.moveTo(x, y - 14); g.lineTo(x - 4, y); g.lineTo(x + 4, y); g.fill(); }
    for (let i = -2; i <= 2; i++) { g.beginPath(); g.arc(w / 2 + i * w / 6.5, h * 0.92, 2, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(0, 0, w, h * 0.3);
  });
  const total = LANE_L + 1.35;
  { const ox = 0; // one lane, with dark carpet either side
    gfx.ground(scene, LANE_W, total, laneTex, ox, -total / 2, 0);
    gfx.box(scene, 0.24, 0.05, total, 0x23262e, ox - LANE_W / 2 - 0.12, -0.03, -total / 2);
    gfx.box(scene, 0.24, 0.05, total, 0x23262e, ox + LANE_W / 2 + 0.12, -0.03, -total / 2);
    gfx.box(scene, 0.22, 0.12, total, 0x3a2a55, ox + LANE_W / 2 + 0.36, 0.02, -total / 2);
    gfx.box(scene, LANE_W + 0.6, 0.9, 0.1, 0x10131c, ox, 0.45, -(LANE_L + 1.5));           // pit curtain
    gfx.box(scene, 1.72, 0.55, 0.3, 0x2f5f9f, ox, 1.2, -(LANE_L - 0.2)); // pin-deck hood
    gfx.box(scene, 0.22, 0.12, total, 0x3a2a55, ox - LANE_W / 2 - 0.36, 0.02, -total / 2);
    gfx.ground(scene, 14, total + 2, 0x161b2e, 0, -total / 2 - 1, -0.06);                   // carpet beside the lane
    for (const sx of [-1, 1]) { gfx.box(scene, 0.2, 3.4, total + 9, 0x10152a, sx * 5, 1.7, -total / 2 + 3); gfx.box(scene, 0.06, 0.08, total, 0xff4fa3, sx * 4.88, 0.5, -total / 2).material = new T.MeshBasicMaterial({ color: sx > 0 ? 0xff4fa3 : 0x38d4ff }); } // side walls with a light strip
  }
  gfx.ground(scene, 12, 7, 0xb98a4c, 0, 3.5, -0.005);                // approach
  gfx.box(scene, 12, 0.012, 0.05, 0x1a1a1a, 0, 0.004, 0);             // foul line
  gfx.box(scene, 12, 3.2, 0.2, 0x151a2c, 0, 2.9, -(LANE_L + 1.7));    // back wall
  for (let i = 0; i < 6; i++) gfx.box(scene, 12, 0.06, 0.06, i % 2 ? 0xff4fa3 : 0x38d4ff, 0, 3.2, -3 - i * 3).material = new T.MeshBasicMaterial({ color: i % 2 ? 0xff4fa3 : 0x38d4ff });
  return scene;
}
function makePin() {
  const pts = [[0.001, 0], [0.03, 0], [0.052, 0.05], [0.06, 0.11], [0.05, 0.19], [0.027, 0.26], [0.03, 0.31], [0.033, 0.345], [0.02, 0.375], [0.001, 0.38]].map(p => new T.Vector2(p[0], p[1]));
  const g = new T.Group();
  g.add(new T.Mesh(new T.LatheGeometry(pts, 12), gfx.mat(0xf6f6f2)));
  const stripe = new T.Mesh(new T.CylinderGeometry(0.031, 0.028, 0.03, 12), gfx.mat(0xd22b2b)); stripe.position.y = 0.275; g.add(stripe);
  return g;
}

const sport = SP.sports.bowling = {
  name: 'Bowling', icon: '🎳', teams: false,
  blurb: 'Take turns. Four presses: position, aim, power, spin.',
  lengths: FRAMES.map(n => n + ' frames'),
  lineup: (a, b) => { const n = a + b; return n < 2 ? 'You against 1 bot.' : n + ' bowlers, everyone for themselves.'; },
  keys: '<kbd>←</kbd><kbd>→</kbd> move &nbsp; <kbd>Space</kbd> lock in',
  help: '<li><kbd>←</kbd><kbd>→</kbd> choose where to stand, then <kbd>Space</kbd></li><li><kbd>Space</kbd> stop the swinging aim arrow</li><li><kbd>Space</kbd> stop the power bar (harder throws scatter pins more)</li><li><kbd>Space</kbd> stop the spin bar (left or right curve; the middle is straight)</li><li>Strikes and spares score like real bowling</li>',
  _test: { simulate, frameState, scoreCard, newSim, simStep, simMask },
  create(ctx) {
    const { setup, isHost, myId } = ctx, N = FRAMES[setup.len], diff = setup.diff;
    const players = setup.players.map((p, i) => ({ id: p.id, name: p.name, bot: false, color: SP.PCOL[i % SP.PCOL.length], rolls: [] }));
    if (players.length < 2) players.push({ id: -1, name: 'Bot', bot: true, color: SP.PCOL[5], rolls: [] });
    const isBot = p => p.bot || SP.debug.auto;

    // ---- scene ----
    const scene = buildScene(), camera = new T.PerspectiveCamera(42, 1, 0.1, 80);
    const pins = PIN_POS.map(q => { const m = makePin(); m.position.set(q[0], 0, q[1]); scene.add(m); return m; });
    const ball = gfx.ball(RB, 0x2a4fd0, scene), ballShadow = gfx.blob(scene, RB * 1.1);
    const bowler = new T.Group(); scene.add(bowler); let dude = null;
    const ghost = []; const fade = v => { for (const m of ghost) m.opacity = v; }; // see-through while lining up, so the lane behind is never hidden
    const arrow = new T.Group(); scene.add(arrow);
    gfx.box(arrow, 0.035, 0.004, 3.2, new T.MeshBasicMaterial({ color: 0xffd23f }), 0, 0.012, -1.9);
    const head = new T.Mesh(new T.ConeGeometry(0.1, 0.3, 3), new T.MeshBasicMaterial({ color: 0xffd23f })); head.rotation.x = -Math.PI / 2; head.position.set(0, 0.012, -3.6); head.scale.set(1, 1, 0.1); arrow.add(head);

    $('hudTop').innerHTML = '<table class="bw-card" id="bwCard"></table>';
    $('hudSport').innerHTML = '<div class="hint" id="bwHint"></div>';

    // ---- state everyone keeps (from the host's announcements) ----
    let cur = { pi: 0, mask: FULL }, phase = 'wait';       // wait | aim (the bowler is choosing) | roll | show
    let step = 'pos', stepT = 0, sel = { x: 0, a: 0, p: 0.7, s: 0 }; // the local bowler's choices
    let anim = null;                                       // the roll being replayed
    let hostT = 0, hostNext = null, botT = 0;              // host timers
    const hostRolls = players.map(() => []);               // host: the real score sheet
    const me = () => players[cur.pi] && players[cur.pi].id === myId && !SP.debug.auto;

    function setBowler(p) {
      if (dude) bowler.remove(dude);
      dude = gfx.dude({ shirt: p.color, shorts: 0x2b2f3a }); dude.rotation.y = Math.PI; bowler.add(dude);
      ghost.length = 0; dude.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; ghost.push(o.material); } }); // own materials, so the bowler can fade
      ball.material = new T.MeshLambertMaterial({ color: p.color });
    }
    function renderCard() {
      const rows = players.map((p, i) => {
        const sc = scoreCard(p.rolls, N);
        return `<tr class="${i === cur.pi && phase !== 'over' ? 'cur' : ''}"><td class="nm"><i style="background:${SP.cssHex(p.color)}"></i>${esc(p.name)}</td>` +
          sc.frames.map(f => `<td><span>${f.marks || '&nbsp;'}</span><b>${f.total === null ? '&nbsp;' : f.total}</b></td>`).join('') + `<td class="tot">${sc.total}</td></tr>`;
      });
      $('bwCard').innerHTML = rows.join('');
    }
    function setPins(mask) { pins.forEach((m, i) => { m.visible = !!(mask >> i & 1); m.position.set(PIN_POS[i][0], 0, PIN_POS[i][1]); m.rotation.set(0, 0, 0); }); }
    function hint() {
      const p = players[cur.pi]; let h = '';
      if (phase === 'aim') h = me() ? { pos: '← → choose where to stand, then Space', aim: 'Space: lock the aim', pow: 'Space: lock the power', spin: 'Space: lock the spin' }[step] : esc(p.name) + ' is lining up…';
      $('bwHint').innerHTML = h;
    }
    function beginTurn(m) {
      cur = { pi: m.pi, mask: m.mask }; phase = 'aim'; anim = null;
      players.forEach((p, i) => { if (m.rolls && m.rolls[i]) p.rolls = m.rolls[i]; });
      const p = players[cur.pi]; setBowler(p); setPins(cur.mask);
      step = 'pos'; stepT = 0; sel = { x: 0, a: 0, p: 0.7, s: 0 };
      bowler.position.set(-0.36, 0, 1.3); bowler.visible = true; ball.visible = true; SP.gauge.hide();
      renderCard(); hint();
      if (me()) { SP.toast('Your turn!', '#ffd23f'); SP.sfx.good(); }
    }
    function lockStep() {
      SP.sfx.click();
      if (step === 'pos') step = 'aim';
      else if (step === 'aim') { step = 'pow'; SP.gauge.show('POWER', 0.7, 0.95, 0, 0); }
      else if (step === 'pow') { step = 'spin'; SP.gauge.show('SPIN  ◄ left · straight · right ►', 0.47, 0.53, 0, 0); }
      else if (step === 'spin') { step = 'sent'; SP.gauge.hide(); ctx.send({ t: 'roll', x: sel.x, a: sel.a, p: sel.p, s: sel.s }); }
      stepT = 0; hint();
    }

    // ---- host ----
    function hostTurn(pi, mask) { hostT = 0; botT = 1.4 + Math.random(); ctx.emit({ t: 'turn', pi, mask, rolls: hostRolls }); }
    function hostRoll(sx, sa, sp, ss) {
      if (phase !== 'aim') return;
      const x0 = clamp(+sx || 0, -0.42, 0.42), a = clamp(+sa || 0, -0.04, 0.04), pw = clamp(+sp || 0, 0, 1), spin = clamp(+ss || 0, -1, 1);
      const v = 6 + 3.5 * pw, prm = { x0, vx: v * Math.sin(a), vz: -v * Math.cos(a), hook: spin * HOOK, mask: cur.mask };
      const res = simulate(prm), fell = bits(cur.mask) - bits(res.mask);
      const rolls = hostRolls[cur.pi] = hostRolls[cur.pi].concat(fell), fs = frameState(rolls, N);
      ctx.emit({ t: 'roll', ...prm, after: res.mask, fell, pr: rolls });
      let next;
      if (fs.done || fs.ball === 0) { // this bowler's frame is finished: who is next?
        let k = cur.pi;
        do { k = (k + 1) % players.length; } while (frameState(hostRolls[k], N).done && k !== cur.pi);
        next = frameState(hostRolls[k], N).done ? null : { pi: k, mask: FULL };
      } else next = { pi: cur.pi, mask: fs.fresh ? FULL : res.mask };
      hostNext = { at: 0.65 + res.time + 1.7, next };
    }
    function botRoll() {
      const sigma = [0.2, 0.11, 0.05][diff], first = cur.mask === FULL;
      let tx = 0.05, spin = -0.55, x0 = 0.2;
      if (!first) { // aim at the middle of what is left, straight
        let sum = 0, n = 0, front = -99; PIN_POS.forEach((q, i) => { if (cur.mask >> i & 1) { if (q[1] > front) front = q[1]; } });
        PIN_POS.forEach((q, i) => { if ((cur.mask >> i & 1) && q[1] > front - 0.3) { sum += q[0]; n++; } });
        tx = n ? sum / n : 0; spin = 0; x0 = clamp(tx * 0.6, -0.4, 0.4);
      }
      tx += gauss() * sigma;
      const pw = 0.72 + Math.random() * 0.2, v = 6 + 3.5 * pw, tt = LANE_L / v, hookX = spin * HOOK * tt * tt / 12;
      hostRoll(x0, Math.atan2(tx - hookX - x0, LANE_L), pw, spin);
    }

    setBowler(players[0]); setPins(FULL); renderCard();
    let started = false; // the first announcement has to wait until the match object exists

    const game = {
      scene, camera, over: false,
      hostUpdate(dt) {
        if (!started) { started = true; hostTurn(0, FULL); return; }
        hostT += dt;
        if (phase === 'aim') {
          const p = players[cur.pi];
          if (isBot(p)) { if ((botT -= dt) <= 0) botRoll(); }
          else if (hostT > 30) botRoll(); // away from the keyboard: roll for them
        } else if (hostNext && (hostNext.at -= dt) <= 0) {
          const n = hostNext.next; hostNext = null;
          if (n) hostTurn(n.pi, n.mask);
          else {
            const totals = hostRolls.map(r => scoreCard(r, N).total), best = Math.max(...totals);
            const win = players.filter((p, i) => totals[i] === best);
            phase = 'over';
            ctx.end({ title: win.length > 1 ? 'DRAW' : win[0].name.toUpperCase() + ' WINS', sub: 'Bowling · ' + N + ' frames', winners: win.map(p => p.id).filter(id => id > 0),
              rows: players.map((p, i) => [p.name, totals[i], totals[i] === best]).sort((a, b) => b[1] - a[1]) });
          }
        }
      },
      onInput(id, m) { if (m.t === 'roll' && phase === 'aim' && players[cur.pi].id === id && !players[cur.pi].bot) hostRoll(m.x, m.a, m.p, m.s); },
      onNet(m) {
        if (m.t === 'turn') beginTurn(m);
        else if (m.t === 'roll') {
          phase = 'roll'; SP.gauge.hide(); $('bwHint').innerHTML = '';
          anim = { t: 0, sim: newSim(m), after: m.after, fell: m.fell, pr: m.pr, x0: m.x0, started: false, shown: false, hits: 0 };
          bowler.position.x = m.x0 - 0.36;
        } else if (m.t === 'left') { const p = players.find(q => q.id === m.id); if (p) { p.bot = true; p.name += ' (bot)'; renderCard(); } }
      },
      onKey(code, down) {
        if (!down || phase !== 'aim' || !me() || step === 'sent') return;
        if (code === 'Space' || code === 'Enter') lockStep();
      },
      update(dt) {
        const d = dude.userData.d;
        if (phase === 'aim') {
          stepT += dt;
          if (me()) {
            if (step === 'pos') sel.x = clamp(sel.x + SP.axis().x * 0.6 * dt, -0.42, 0.42);
            else if (step === 'aim') sel.a = Math.sin(stepT * 2.6) * 0.032;
            else if (step === 'pow') { const u = (stepT * 1.25) % 2; sel.p = u < 1 ? u : 2 - u; SP.gauge.set(sel.p); }
            else if (step === 'spin') { sel.s = Math.sin(stepT * 3.0); SP.gauge.set(0.5 + sel.s * 0.5); }
            bowler.position.x = sel.x - 0.36;
          }
          arrow.visible = me() && step !== 'sent'; arrow.position.set(sel.x, 0, 0); arrow.rotation.y = -sel.a;
          gfx.pose(dude, 0.5, -0.1, 0, 0, 0.05); fade(0.3);
          d.armR.rotation.x = -1.2 + Math.sin(stepT * 2) * 0.05;
          ball.position.set(bowler.position.x + 0.36, 1.0, bowler.position.z - 0.45); ballShadow.visible = false;
          camera.position.lerp(new T.Vector3((bowler.position.x + 0.36) * 0.6, 3.6, 4.7), Math.min(1, dt * 5)); camera.lookAt(0, 0, -8.5); // high above the bowler, looking down the whole lane
        } else if (anim) {
          const a = anim; a.t += dt; arrow.visible = false; fade(1);
          if (a.t < 0.65) { // run-up and swing
            const k = a.t / 0.65;
            bowler.position.z = lerp(1.3, 0.35, k); gfx.run(dude, k * 9, 0.7);
            d.armR.rotation.x = lerp(-1.2, 1.3, Math.min(1, k * 1.6)) - Math.max(0, k - 0.62) * 6.2;
            ball.position.set(a.x0, lerp(1.0, RB, k * k), bowler.position.z - 0.45 * (1 - k) - 0.35 * k);
          } else {
            if (!a.started) { a.started = true; SP.sfx.roll(Math.min(3, LANE_L / -a.sim.ball.vz)); gfx.pose(dude, 0.2, 1.6, 0.5, -0.5, 0.35); }
            let n = Math.round(dt / SIM_DT); while (n-- > 0 && !a.sim.done) simStep(a.sim);
            const s = a.sim;
            if (s.hits > a.hits) { SP.sfx.pins(s.hits - a.hits); a.hits = s.hits; }
            ball.position.set(s.ball.x, s.ball.gutter ? RB - 0.05 : RB, s.ball.z); ball.rotation.x -= dt * 30; ball.visible = !s.ball.done;
            ballShadow.visible = ball.visible; ballShadow.position.set(s.ball.x, 0.01, s.ball.z);
            s.pins.forEach((p, i) => {
              const m = pins[i]; m.visible = p.on && !p.gone; if (!m.visible) return;
              m.position.set(p.x, p.down ? RP * 0.8 * p.fall : 0, p.z);
              if (p.down) m.quaternion.setFromAxisAngle(new T.Vector3(p.dz, 0, -p.dx).normalize(), p.fall * Math.PI / 2);
            });
            if (s.done && !a.shown) {
              a.shown = true; phase = 'show';
              const p = players[cur.pi]; if (Array.isArray(a.pr)) p.rolls = a.pr;
              const strike = a.fell === 10 && cur.mask === FULL, spare = !strike && a.after === 0;
              if (strike) { SP.banner('STRIKE!', p.name, 1.6); SP.sfx.cheer(); }
              else if (spare) { SP.banner('SPARE!', p.name, 1.6); SP.sfx.cheer(0.7); }
              else if (a.fell === 0) { SP.toast(s.ball.gutter ? 'Gutter ball' : 'Missed', '#ff7a6e', 1.6); SP.sfx.aww(); }
              else SP.toast(a.fell + (a.fell === 1 ? ' pin' : ' pins'), '#fff', 1.6);
              cur.mask = a.after; renderCard();
            }
          }
          const bz = a.sim.ball.z, cz = clamp(bz + 6.4, -LANE_L + 5.2, 6.4);
          camera.position.lerp(new T.Vector3(a.x0 * 0.4, lerp(2.5, 1.4, clamp(-bz / LANE_L, 0, 1)), cz), Math.min(1, dt * 4));
          camera.lookAt(0, 0.25, Math.min(-11, cz - 8));
          bowler.visible = camera.position.z - bowler.position.z > 3.2; // the camera follows the ball past the bowler: do not fly through their head
        }
      },
      dispose() { /* nothing outside the scene */ },
      _dbg: { players, get cur() { return cur; }, get phase() { return phase; }, get step() { return step; }, get sel() { return sel; } },
    };
    return game;
  },
};
})();
