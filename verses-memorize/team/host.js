import {
  r, get, set, update, remove, onValue, serverTimestamp, serverNow,
  TEAM_COLORS, DEFAULT_TEAM_NAMES, LEVELS, $, el, show, safeGet, safeSet,
  norm, shuffle, splitWords, blankAnswers, renderVerse, pointsFor, teamName, rankedTeams, renderBars,
} from './common.js';

const HOST_KEY = 'verses-team:host-room';
let code = null, base = null;
let state = {}, settings = {}, players = {}, teams = [], questions = [], results = [], order = [];
let answers = {}, unsubAnswers = null, answersRound = -1;
let selectedPid = null, grading = -1, builtQuestion = -1, lobbyBuilt = false;

// ---------- 시작 ----------
async function init() {
  const saved = new URLSearchParams(location.search).get('room') || safeGet(HOST_KEY);
  if (saved) {
    const s = await get(r(`rooms/${saved}/state`));
    if (s.exists()) {
      const btn = $('#resumeBtn');
      btn.textContent = `방 ${saved} 이어서 진행`;
      btn.hidden = false;
      btn.onclick = () => openRoom(saved);
    }
  }
}

$('#createBtn').addEventListener('click', async () => {
  $('#createBtn').disabled = true;
  try {
    let c;
    for (let i = 0; i < 20; i++) {
      c = String(1000 + Math.floor(Math.random() * 9000));
      if (!(await get(r(`rooms/${c}/state`))).exists()) break;
    }
    const teamInit = {};
    DEFAULT_TEAM_NAMES.forEach((name, t) => { teamInit[t] = { name, score: 0 }; });
    await set(r(`rooms/${c}`), {
      createdAt: serverTimestamp(),
      state: { phase: 'lobby', round: 0 },
      settings: { rounds: 10, level: 'normal', seconds: 'auto' },
      teams: teamInit,
    });
    openRoom(c);
  } catch (e) {
    $('#startMsg').textContent = `방을 만들지 못했어요: ${e.message}`;
    $('#createBtn').disabled = false;
  }
});

function openRoom(c) {
  code = c;
  base = `rooms/${c}`;
  safeSet(HOST_KEY, c);
  history.replaceState(null, '', `?room=${c}`);

  onValue(r(`${base}/state`), (s) => { state = s.val() || {}; render(); });
  onValue(r(`${base}/settings`), (s) => { settings = s.val() || {}; render(); });
  onValue(r(`${base}/players`), (s) => { players = s.val() || {}; onPlayers(); render(); });
  onValue(r(`${base}/teams`), (s) => { teams = s.val() || []; render(); });
  onValue(r(`${base}/questions`), (s) => { questions = s.val() || []; render(); });
  onValue(r(`${base}/results`), (s) => { results = s.val() || []; render(); });
  onValue(r(`${base}/order`), (s) => { order = s.val() || []; render(); });
}

function playerList() {
  return Object.entries(players)
    .filter(([, p]) => p && p.name)
    .map(([pid, p]) => ({ pid, ...p, team: p.team == null ? null : p.team }));
}

// 게임 도중 들어온 사람은 인원이 가장 적은 팀에 자동 배정
function onPlayers() {
  if (!state.phase || state.phase === 'lobby') return;
  const upd = assignUpdates(false);
  if (Object.keys(upd).length) update(r(base), upd);
}

function assignUpdates(all) {
  const list = playerList();
  const counts = [0, 0, 0, 0];
  const targets = all ? shuffle(list) : list.filter((p) => p.team == null);
  if (!all) list.forEach((p) => { if (p.team != null) counts[p.team]++; });
  const upd = {};
  for (const p of targets) {
    const t = counts.indexOf(Math.min(...counts));
    counts[t]++;
    upd[`players/${p.pid}/team`] = t;
  }
  return upd;
}

function render() {
  if (!state.phase) return;
  if (state.phase === 'lobby') renderLobby();
  else if (state.phase === 'question') renderQuestion();
  else if (state.phase === 'reveal') renderReveal();
  else if (state.phase === 'final') renderFinal();
}

// ---------- 대기실 ----------
function buildLobby() {
  lobbyBuilt = true;
  const url = new URL(`./?room=${code}`, location.href).href;
  $('#joinUrl').textContent = url.replace(/^https?:\/\//, '');
  $('#roomCode').textContent = code;
  if (window.qrcode) {
    const qr = window.qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    $('#qr').innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  }

  const cols = $('#teamCols');
  for (const t of [null, 0, 1, 2, 3]) {
    const col = el('div', 'team-col');
    col.dataset.team = t == null ? '' : t;
    const head = el('div', 'team-head');
    if (t == null) {
      head.append(el('span', 'team-title', '미배정'));
    } else {
      col.style.setProperty('--team', TEAM_COLORS[t]);
      const input = el('input', 'team-name');
      input.maxLength = 12;
      input.addEventListener('click', (e) => e.stopPropagation());
      input.addEventListener('change', () => {
        update(r(`${base}/teams/${t}`), { name: input.value.trim() || DEFAULT_TEAM_NAMES[t] });
      });
      head.append(input);
    }
    head.append(el('span', 'team-count'));
    col.append(head, el('div', 'chips-list'));
    col.addEventListener('click', () => {
      if (!selectedPid) return;
      update(r(`${base}/players/${selectedPid}`), { team: t });
      selectedPid = null;
    });
    cols.append(col);
  }

  for (const [id, key] of [['#setRounds', 'rounds'], ['#setLevel', 'level'], ['#setSeconds', 'seconds']]) {
    $(id).addEventListener('change', (e) => {
      const v = key === 'rounds' ? Number(e.target.value) : e.target.value;
      update(r(`${base}/settings`), { [key]: v });
    });
  }
}

function renderLobby() {
  show('lobby');
  if (!lobbyBuilt) buildLobby();

  if (settings.rounds) $('#setRounds').value = String(settings.rounds);
  if (settings.level) $('#setLevel').value = settings.level;
  if (settings.seconds) $('#setSeconds').value = String(settings.seconds);

  const list = playerList();
  const online = list.filter((p) => p.online).length;
  $('#playerCount').textContent = `접속 ${online}명` + (list.length > online ? ` (연결 끊김 ${list.length - online}명)` : '');

  for (const col of document.querySelectorAll('.team-col')) {
    const t = col.dataset.team === '' ? null : Number(col.dataset.team);
    const members = list.filter((p) => p.team === t).sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
    const input = col.querySelector('.team-name');
    if (input && document.activeElement !== input) input.value = teamName(teams, t);
    col.querySelector('.team-count').textContent = `${members.length}명`;
    col.classList.toggle('drop', !!selectedPid);

    const box = col.querySelector('.chips-list');
    box.textContent = '';
    for (const p of members) {
      const chip = el('span', 'pchip' + (p.online ? '' : ' off') + (p.pid === selectedPid ? ' sel' : ''));
      chip.append(el('span', null, p.name));
      const x = el('button', 'x', '×');
      x.title = '내보내기';
      x.addEventListener('click', (e) => {
        e.stopPropagation();
        if (confirm(`${p.name} 님을 내보낼까요?`)) remove(r(`${base}/players/${p.pid}`));
      });
      chip.append(x);
      chip.addEventListener('click', (e) => {
        e.stopPropagation();
        selectedPid = selectedPid === p.pid ? null : p.pid;
        renderLobby();
      });
      box.append(chip);
    }
  }
  $('#startGameBtn').disabled = list.length === 0;
}

$('#autoBtn').addEventListener('click', () => update(r(base), assignUpdates(false)));
$('#shuffleBtn').addEventListener('click', () => {
  if (confirm('모든 사람을 팀에 새로 섞어서 배정할까요?')) update(r(base), assignUpdates(true));
});

$('#startGameBtn').addEventListener('click', async () => {
  const upd = assignUpdates(false);
  const newOrder = shuffle(VERSES.map((_, i) => i)).slice(0, settings.rounds || 10);
  upd.order = newOrder;
  for (let t = 0; t < 4; t++) upd[`teams/${t}/score`] = 0;
  for (const p of playerList()) upd[`players/${p.pid}/score`] = 0;
  upd.answers = null;
  upd.results = null;
  upd.questions = null;
  await update(r(base), upd);
  order = newOrder;
  startRound(0);
});

function startRound(i) {
  const vi = order[i];
  const words = splitWords(VERSES[vi].text);
  const n = Math.max(1, Math.round(words.length * LEVELS[settings.level || 'normal'].ratio));
  const blanks = shuffle(words.map((_, k) => k)).slice(0, n).sort((a, b) => a - b);
  const duration = settings.seconds === 'auto' || !settings.seconds
    ? Math.min(120, 10 + 6 * n)
    : Number(settings.seconds);
  grading = -1;
  return update(r(base), {
    [`questions/${i}`]: { v: vi, blanks },
    state: { phase: 'question', round: i, startedAt: serverTimestamp(), duration },
  });
}

// ---------- 문제 ----------
function watchAnswers(i) {
  if (answersRound === i) return;
  if (unsubAnswers) unsubAnswers();
  answersRound = i;
  answers = {};
  unsubAnswers = onValue(r(`${base}/answers/${i}`), (s) => { answers = s.val() || {}; });
}

function activePlayers() {
  return playerList().filter((p) => p.team != null && (p.online || answers[p.pid]));
}

function renderQuestion() {
  const i = state.round;
  const q = questions[i];
  if (!q) return;
  show('question');
  watchAnswers(i);
  if (builtQuestion !== i) {
    builtQuestion = i;
    $('#qRound').textContent = `${i + 1} / ${order.length}`;
    $('#qRef').textContent = VERSES[q.v].ref;
    renderVerse($('#qVerse'), q, (answer) => {
      const b = el('span', 'hole');
      b.style.width = `${Math.max(answer.length, 2) * 1.05 + 0.4}em`;
      return b;
    });
  }
}

$('#closeBtn').addEventListener('click', () => {
  if (state.phase !== 'question') return;
  // 참가자 타이머를 0으로 만들어 입력 중이던 답을 자동 제출시킴
  const elapsed = Math.max(0, (serverNow() - state.startedAt) / 1000);
  update(r(`${base}/state`), { duration: elapsed });
});

async function grade(i) {
  grading = i;
  const ans = (await get(r(`${base}/answers/${i}`))).val() || {};
  const q = questions[i];
  const keys = blankAnswers(q);
  const blankCorrect = keys.map(() => 0);
  const roundPlayers = {};
  const upd = {};

  for (const p of playerList()) {
    if (p.team == null) continue;
    const a = ans[p.pid];
    if (!a && !p.online) continue;
    const vals = (a && a.vals) || [];
    let c = 0;
    keys.forEach((k, j) => {
      const v = norm(vals[j]);
      if (v && v === norm(k)) { c++; blankCorrect[j]++; }
    });
    const secs = a && a.submittedAt ? (a.submittedAt - state.startedAt) / 1000 : state.duration;
    const pts = pointsFor(c, keys.length, secs, state.duration);
    roundPlayers[p.pid] = { c, pts, team: p.team, name: p.name };
    upd[`players/${p.pid}/score`] = (p.score || 0) + pts;
  }

  const teamRound = [0, 1, 2, 3].map((t) => {
    const m = Object.values(roundPlayers).filter((x) => x.team === t);
    return m.length ? Math.round(m.reduce((s, x) => s + x.pts, 0) / m.length) : 0;
  });
  teamRound.forEach((v, t) => { upd[`teams/${t}/score`] = ((teams[t] && teams[t].score) || 0) + v; });
  upd[`results/${i}`] = {
    players: roundPlayers, teams: teamRound, blankCorrect, total: keys.length,
    participants: Object.keys(roundPlayers).length,
  };
  upd.state = { ...state, phase: 'reveal' };
  await update(r(base), upd);
}

setInterval(() => {
  if (state.phase !== 'question' || !state.startedAt) return;
  const remain = state.startedAt + state.duration * 1000 - serverNow();
  $('#qTimer').textContent = Math.max(0, Math.ceil(remain / 1000));
  $('#qTimer').classList.toggle('urgent', remain < 10000);
  $('#qTimerFill').style.width = `${Math.max(0, Math.min(1, remain / (state.duration * 1000))) * 100}%`;

  const active = activePlayers();
  const submitted = active.filter((p) => answers[p.pid] && answers[p.pid].submittedAt).length;
  $('#qSubmitted').textContent = `제출 ${submitted} / ${active.length}명`;

  // 마감 후 1.5초는 자동 제출이 도착할 시간을 기다림
  const allIn = active.length > 0 && submitted >= active.length;
  if (grading !== state.round && (remain < -1500 || allIn)) grade(state.round);
}, 200);

// ---------- 정답 공개 ----------
function renderReveal() {
  const i = state.round;
  const q = questions[i];
  const res = results[i];
  if (!q || !res) return;
  show('reveal');
  $('#rRound').textContent = `${i + 1} / ${order.length}`;
  $('#rRef').textContent = VERSES[q.v].ref;
  renderVerse($('#rVerse'), q, (answer, j) => {
    const b = el('span', 'shown', answer);
    const pct = res.participants ? Math.round(((res.blankCorrect || [])[j] || 0) / res.participants * 100) : 0;
    b.append(el('small', null, `${pct}%`));
    return b;
  });

  renderBars($('#rRoundTeams'), [0, 1, 2, 3]
    .map((t) => ({ t, name: teamName(teams, t), value: (res.teams || [])[t] || 0 }))
    .sort((a, b) => b.value - a.value));
  renderBars($('#rTotal'), rankedTeams(teams).map((x) => ({ ...x, value: x.score })));

  const top = Object.values(res.players || {}).filter((p) => p.pts > 0).sort((a, b) => b.pts - a.pts).slice(0, 3);
  renderTop($('#rTop'), top.map((p) => ({ name: p.name, team: p.team, value: p.pts })));

  const last = i >= order.length - 1;
  $('#nextRoundBtn').textContent = last ? '최종 결과 보기' : '다음 문제 →';
}

function renderTop(ol, rows) {
  ol.textContent = '';
  if (!rows.length) { ol.append(el('li', 'empty', '맞힌 사람이 없어요')); return; }
  for (const x of rows) {
    const li = el('li');
    const dot = el('span', 'dot');
    dot.style.background = TEAM_COLORS[x.team];
    li.append(dot, el('span', 'nm', x.name), el('span', 'pt', x.value.toLocaleString()));
    ol.append(li);
  }
}

$('#nextRoundBtn').addEventListener('click', () => {
  const i = state.round;
  if (i >= order.length - 1) update(r(`${base}/state`), { phase: 'final' });
  else startRound(i + 1);
});

// ---------- 최종 ----------
function renderFinal() {
  show('final');
  const podium = $('#podium');
  podium.textContent = '';
  const medals = ['🥇', '🥈', '🥉', '4위'];
  rankedTeams(teams).forEach((x, i) => {
    const card = el('div', `pod pod-${i + 1}`);
    card.style.setProperty('--team', TEAM_COLORS[x.t]);
    card.append(el('div', 'medal', medals[i]), el('div', 'pname', x.name), el('div', 'pscore', x.score.toLocaleString()));
    podium.append(card);
  });
  const top = playerList().sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, 5);
  renderTop($('#fTop'), top.map((p) => ({ name: p.name, team: p.team, value: p.score || 0 })));
}

$('#lobbyBtn').addEventListener('click', () => {
  builtQuestion = -1;
  update(r(`${base}/state`), { phase: 'lobby', round: 0 });
});

init();
$('#createBtn').disabled = false;
