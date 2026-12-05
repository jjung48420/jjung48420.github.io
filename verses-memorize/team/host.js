import {
  r, get, set, update, remove, onValue, serverTimestamp, serverNow,
  TEAM_COLORS, DEFAULT_TEAM_NAMES, MODES, teamCount, teamIds, $, el, show, safeGet, safeSet,
  push, shuffle, renderVerse, pointsFor, teamName, rankedTeams, renderBars, gameLabel, sortedGames, cumulativeTeams,
  makeQuestion, roundType, gradeAnswer, statsSize, typeOf, isChoice, showsChosung, normMode, chosungText, spotWords, orderChunks,
} from './common.js?v=12';

const HOST_KEY = 'verses-team:host-room';
let code = null, base = null;
let state = {}, settings = {}, players = {}, teams = [], questions = [], results = [], order = [];
let game = {}, gameLog = {};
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
      settings: { mode: 'blank', teamCount: 4, rounds: 10, level: 'normal', seconds: 'auto' },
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
  onValue(r(`${base}/game`), (s) => { game = s.val() || {}; });
  onValue(r(`${base}/history`), (s) => { gameLog = s.val() || {}; render(); });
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
  const n = teamCount(settings);
  const counts = new Array(n).fill(0);
  // 팀 수를 줄여서 없어진 팀에 있던 사람도 미배정으로 취급
  const unassigned = (p) => p.team == null || p.team >= n;
  const targets = all ? shuffle(list) : list.filter(unassigned);
  if (!all) list.forEach((p) => { if (!unassigned(p)) counts[p.team]++; });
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

  for (const [id, key] of [['#setMode', 'mode'], ['#setTeams', 'teamCount'], ['#setRounds', 'rounds'], ['#setLevel', 'level'], ['#setSeconds', 'seconds']]) {
    $(id).addEventListener('change', (e) => {
      const v = key === 'rounds' || key === 'teamCount' ? Number(e.target.value) : e.target.value;
      const upd = { [`settings/${key}`]: v };
      // 없어지는 팀에 있던 사람은 미배정으로
      if (key === 'teamCount') {
        for (const p of playerList()) if (p.team != null && p.team >= v) upd[`players/${p.pid}/team`] = null;
      }
      update(r(base), upd);
    });
  }
}

let builtCols = 0;
function buildTeamCols(n) {
  builtCols = n;
  const cols = $('#teamCols');
  cols.textContent = '';
  cols.style.gridTemplateColumns = `repeat(${n + 1}, minmax(0, 1fr))`;
  for (const t of [null, ...teamIds(n)]) {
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
}

function renderLobby() {
  show('lobby');
  if (!lobbyBuilt) buildLobby();
  const n = teamCount(settings);
  if (builtCols !== n) buildTeamCols(n);
  $('#setTeams').value = String(n);

  const mode = normMode(settings.mode);
  $('#setMode').value = mode;
  [...$('#setLevel').options].forEach((o, k) => {
    const label = ['쉬움', '보통', '어려움'][k];
    o.textContent = mode === 'mix' ? label : `${label} · ${MODES[mode].levels[k]}`;
  });
  $('#levelDesc').textContent = mode === 'mix'
    ? '빈칸 → 장절 → 틀린 곳 순서로 돌아가요. 난이도는 각 게임에 똑같이 적용돼요.'
    : '';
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
  renderHistory($('#cumBars'), $('#historyList'));
}

$('#autoBtn').addEventListener('click', () => update(r(base), assignUpdates(false)));
$('#shuffleBtn').addEventListener('click', () => {
  if (confirm('모든 사람을 팀에 새로 섞어서 배정할까요?')) update(r(base), assignUpdates(true));
});

$('#startGameBtn').addEventListener('click', async () => {
  const upd = assignUpdates(false);
  const newOrder = shuffle(VERSES.map((_, i) => i)).slice(0, settings.rounds || 10);
  upd.order = newOrder;
  // 이번 게임의 기록 id (끝날 때 history/{id}에 팀 점수를 저장)
  upd.game = {
    id: push(r(`${base}/history`)).key,
    mode: settings.mode || 'blank', level: settings.level || 'normal', startedAt: serverTimestamp(),
  };
  for (let t = 0; t < DEFAULT_TEAM_NAMES.length; t++) upd[`teams/${t}/score`] = 0;
  for (const p of playerList()) upd[`players/${p.pid}/score`] = 0;
  upd.answers = null;
  upd.results = null;
  upd.questions = null;
  await update(r(base), upd);
  order = newOrder;
  startRound(0);
});

function startRound(i) {
  const q = makeQuestion(roundType(settings.mode, i), settings.level || 'normal', order[i]);
  const duration = settings.seconds === 'auto' || !settings.seconds ? q.duration : Number(settings.seconds);
  grading = -1;
  return update(r(base), {
    [`questions/${i}`]: q,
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
    const type = typeOf(q);
    $('#qRound').textContent = `${i + 1} / ${order.length}`;
    $('#qType').textContent = MODES[type].label;
    // 초성·장절 문제는 장절이 곧 정답이라 숨김
    $('#qRef').textContent = isChoice(q) ? '' : VERSES[q.v].ref;
    const stage = $('#qVerse');
    stage.className = 'verse stage' + (showsChosung(q) ? ' chosung' : '');
    $('#qTask').textContent = {
      blank: '', ref: showsChosung(q) ? '초성을 보고 장절을 고르세요!' : '이 구절의 장절은?',
      spot: `틀린 곳 ${(q.swaps || []).length}개를 찾으세요!`,
      order: '순서대로 맞추세요!',
    }[type];
    const opts = $('#qOptions');
    opts.hidden = !isChoice(q);
    if (type === 'blank') {
      renderVerse(stage, q, (answer) => {
        const b = el('span', 'hole');
        b.style.width = `${Math.max(answer.length, 2) * 1.05 + 0.4}em`;
        return b;
      });
    } else if (type === 'ref') {
      stage.textContent = showsChosung(q) ? chosungText(q) : VERSES[q.v].text;
    } else if (type === 'spot') {
      stage.textContent = spotWords(q).map((w) => (w.fake || w.core) + w.tail).join(' ');
    } else if (type === 'order') {
      stage.textContent = '';
      const chunks = orderChunks(q);
      for (const id of q.perm) stage.append(el('span', 'chunk', chunks[id]));
    }
    if (isChoice(q)) renderOptions(opts, q);
  }
}

const LETTERS = 'ABCDEF';
function renderOptions(box, q, res) {
  box.textContent = '';
  box.classList.toggle('six', q.options.length > 4);
  q.options.forEach((o, k) => {
    const opt = el('div', 'opt');
    opt.append(el('span', 'letter', LETTERS[k]), el('span', 'otext', o));
    if (res) {
      const pct = res.participants ? Math.round(((res.stats || [])[k] || 0) / res.participants * 100) : 0;
      opt.append(el('span', 'pct', `${pct}%`));
      opt.classList.add(k === q.answer ? 'correct' : 'dim');
    }
    box.append(opt);
  });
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
  const stats = new Array(statsSize(q)).fill(0);
  const roundPlayers = {};
  const upd = {};

  for (const p of playerList()) {
    if (p.team == null) continue;
    const a = ans[p.pid];
    if (!a && !p.online) continue;
    const { c, total, marks } = gradeAnswer(q, a && a.vals);
    marks.forEach((j) => { stats[j]++; });
    const secs = a && a.submittedAt ? (a.submittedAt - state.startedAt) / 1000 : state.duration;
    const pts = pointsFor(c, total, secs, state.duration);
    roundPlayers[p.pid] = { c, pts, team: p.team, name: p.name };
    upd[`players/${p.pid}/score`] = (p.score || 0) + pts;
  }

  const teamRound = teamIds(teamCount(settings)).map((t) => {
    const m = Object.values(roundPlayers).filter((x) => x.team === t);
    return m.length ? Math.round(m.reduce((s, x) => s + x.pts, 0) / m.length) : 0;
  });
  teamRound.forEach((v, t) => { upd[`teams/${t}/score`] = ((teams[t] && teams[t].score) || 0) + v; });
  upd[`results/${i}`] = {
    players: roundPlayers, teams: teamRound, stats, total: gradeAnswer(q, []).total,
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
  const type = typeOf(q);
  const pctOf = (j) => (res.participants ? Math.round(((res.stats || res.blankCorrect || [])[j] || 0) / res.participants * 100) : 0);
  $('#rRound').textContent = `${i + 1} / ${order.length}`;
  $('#rType').textContent = MODES[type].label;
  $('#rRef').textContent = VERSES[q.v].ref;
  const stage = $('#rVerse');
  stage.className = 'verse stage';
  $('#rOptions').hidden = !isChoice(q);
  if (type === 'blank') {
    renderVerse(stage, q, (answer, j) => {
      const b = el('span', 'shown', answer);
      b.append(el('small', null, `${pctOf(j)}%`));
      return b;
    });
  } else if (type === 'spot') {
    stage.textContent = '';
    let j = 0;
    for (const w of spotWords(q)) {
      const span = el('span', 'w');
      if (w.fake) {
        const b = el('span', 'shown');
        b.append(el('s', 'fake', w.fake), ' ', w.core, el('small', null, `${pctOf(j++)}% 찾음`));
        span.append(b);
      } else {
        span.textContent = w.core;
      }
      if (w.tail) span.append(w.tail);
      stage.append(span, ' ');
    }
  } else if (type === 'order') {
    stage.textContent = '';
    orderChunks(q).forEach((c, j) => {
      const b = el('span', 'chunk shown');
      b.append(el('b', 'num', `${j + 1}`), c, el('small', null, `${pctOf(j)}%`));
      stage.append(b);
    });
  } else {
    stage.textContent = VERSES[q.v].text;
    renderOptions($('#rOptions'), q, res);
  }

  renderBars($('#rRoundTeams'), teamIds(teamCount(settings))
    .map((t) => ({ t, name: teamName(teams, t), value: (res.teams || [])[t] || 0 }))
    .sort((a, b) => b.value - a.value));
  renderBars($('#rTotal'), rankedTeams(teams, teamCount(settings)).map((x) => ({ ...x, value: x.score })));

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
  if (i >= order.length - 1) finishGame();
  else startRound(i + 1);
});

// ---------- 최종 ----------
// 게임이 끝나면 팀 점수를 기록으로 남김 (채점된 문제가 없으면 남기지 않음)
function finishGame() {
  const upd = { 'state/phase': 'final' };
  const played = Object.values(results || {}).filter(Boolean).length;
  if (game.id && played > 0) {
    const n = teamCount(settings);
    const rec = {
      endedAt: serverTimestamp(), mode: game.mode, level: game.level,
      played, total: order.length, teamCount: n, teams: {},
    };
    for (const t of teamIds(n)) rec.teams[t] = { name: teamName(teams, t), score: (teams[t] && teams[t].score) || 0 };
    upd[`history/${game.id}`] = rec;
  }
  return update(r(base), upd);
}

function renderHistory(cumEl, listEl) {
  const games = sortedGames(gameLog);
  renderBars(cumEl, cumulativeTeams(gameLog, teams, teamCount(settings)));
  if (!listEl) return;
  listEl.textContent = '';
  if (!games.length) { listEl.append(el('p', 'hint', '아직 끝난 게임이 없어요.')); return; }
  games.forEach((g, k) => {
    const row = el('div', 'game-row');
    const time = g.endedAt ? new Date(g.endedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : '';
    const info = el('div', 'game-info');
    info.append(el('b', null, `${k + 1}번째 게임`), el('span', 'hint', ` ${gameLabel(g)} · ${time}`));
    const scores = el('div', 'game-scores');
    for (const [t, v] of Object.entries(g.teams || {})) {
      const chip = el('span', 'score-chip', `${v.name} ${(v.score || 0).toLocaleString()}`);
      chip.style.setProperty('--team', TEAM_COLORS[t]);
      scores.append(chip);
    }
    const del = el('button', 'btn small end-game', '삭제');
    del.addEventListener('click', () => {
      if (!confirm(`${k + 1}번째 게임(${gameLabel(g)})의 점수를 삭제할까요?\n누적 팀 점수에서 빠지고, 되돌릴 수 없어요.`)) return;
      remove(r(`${base}/history/${g.id}`));
    });
    row.append(info, scores, del);
    listEl.append(row);
  });
}

function renderFinal() {
  show('final');
  const podium = $('#podium');
  podium.textContent = '';
  const medals = ['🥇', '🥈', '🥉', '4위', '5위', '6위'];
  podium.style.gridTemplateColumns = `repeat(${teamCount(settings)}, minmax(0, 1fr))`;
  rankedTeams(teams, teamCount(settings)).forEach((x, i) => {
    const card = el('div', `pod pod-${i + 1}`);
    card.style.setProperty('--team', TEAM_COLORS[x.t]);
    card.append(el('div', 'medal', medals[i]), el('div', 'pname', x.name), el('div', 'pscore', x.score.toLocaleString()));
    podium.append(card);
  });
  const top = playerList().sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, 5);
  renderTop($('#fTop'), top.map((p) => ({ name: p.name, team: p.team, value: p.score || 0 })));
  renderHistory($('#fCum'));
}

// 중간 종료: 진행 중인 문제는 채점하지 않고 지금까지 점수로 최종 결과를 보여줌
for (const b of document.querySelectorAll('.end-game')) {
  b.addEventListener('click', () => {
    if (!confirm('게임을 종료할까요?\n진행 중인 문제는 점수에 들어가지 않고, 지금까지 점수로 최종 결과를 보여줘요.')) return;
    grading = state.round;
    finishGame();
  });
}

$('#lobbyBtn').addEventListener('click', () => {
  builtQuestion = -1;
  update(r(`${base}/state`), { phase: 'lobby', round: 0 });
});

init();
$('#createBtn').disabled = false;
