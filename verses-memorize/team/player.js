import {
  r, get, set, update, push, onValue, onDisconnect, serverTimestamp, serverNow,
  TEAM_COLORS, $, el, show, safeGet, safeSet,
  norm, blankAnswers, renderVerse, teamName, rankedTeams, renderBars,
} from './common.js';

const NAME_KEY = 'verses-team:name';
const pidKey = (c) => `verses-team:pid:${c}`;

let code = null, base = null, pid = null, meRef = null;
let me = null, state = {}, teams = [], questions = [], results = [];
let builtRound = -1, submitted = false, draftTimer = null, joined = false;
const unsubs = [];

// ---------- 입장 ----------
const params = new URLSearchParams(location.search);
$('#joinCode').value = params.get('room') || '';
$('#joinName').value = safeGet(NAME_KEY) || '';

$('#joinForm').addEventListener('submit', (e) => {
  e.preventDefault();
  join($('#joinCode').value.trim(), $('#joinName').value.trim());
});

async function join(c, name) {
  const err = $('#joinErr');
  err.textContent = '';
  if (!/^\d{4}$/.test(c)) { err.textContent = '방 코드 4자리를 입력해 주세요.'; return; }
  if (!name) { err.textContent = '이름을 입력해 주세요.'; return; }
  $('#joinBtn').disabled = true;
  try {
    if (!(await get(r(`rooms/${c}/state`))).exists()) {
      err.textContent = '방을 찾을 수 없어요. 코드를 확인해 주세요.';
      return;
    }
    code = c;
    base = `rooms/${c}`;
    pid = safeGet(pidKey(c));
    const existing = pid ? (await get(r(`${base}/players/${pid}`))).val() : null;
    if (existing && existing.name) {
      await update(r(`${base}/players/${pid}`), { name, online: true });
    } else {
      pid = push(r(`${base}/players`)).key;
      await set(r(`${base}/players/${pid}`), { name, score: 0, online: true, joinedAt: serverTimestamp() });
    }
    safeSet(pidKey(c), pid);
    safeSet(NAME_KEY, name);
    history.replaceState(null, '', `?room=${c}`);
    connect();
  } catch (e2) {
    err.textContent = `입장하지 못했어요: ${e2.message}`;
  } finally {
    $('#joinBtn').disabled = false;
  }
}

function connect() {
  joined = true;
  meRef = r(`${base}/players/${pid}`);
  unsubs.push(onValue(r('.info/connected'), (s) => {
    if (!s.val() || !joined) return;
    onDisconnect(meRef).update({ online: false });
    update(meRef, { online: true });
  }));
  unsubs.push(onValue(meRef, (s) => {
    const v = s.val();
    if (!v || !v.name) { kicked(); return; }
    me = v;
    render();
  }));
  unsubs.push(onValue(r(`${base}/state`), (s) => { state = s.val() || {}; render(); }));
  unsubs.push(onValue(r(`${base}/teams`), (s) => { teams = s.val() || []; render(); }));
  unsubs.push(onValue(r(`${base}/questions`), (s) => { questions = s.val() || []; render(); }));
  unsubs.push(onValue(r(`${base}/results`), (s) => { results = s.val() || []; render(); }));
}

function kicked() {
  joined = false;
  onDisconnect(meRef).cancel();
  unsubs.splice(0).forEach((u) => u());
  safeSet(pidKey(code), '');
  me = null;
  builtRound = -1;
  $('#meBar').hidden = true;
  $('#joinErr').textContent = '방장이 방에서 내보냈어요. 다시 입장할 수 있어요.';
  show('join');
}

// ---------- 화면 ----------
function render() {
  if (!me || !state.phase) return;
  renderMeBar();
  if (state.phase === 'lobby') renderWait();
  else if (state.phase === 'question') renderQuestion();
  else if (state.phase === 'reveal') renderReveal();
  else if (state.phase === 'final') renderFinal();
}

function renderMeBar() {
  $('#meBar').hidden = false;
  const badge = $('#meTeam');
  if (me.team == null) {
    badge.textContent = '미배정';
    badge.style.background = '';
  } else {
    badge.textContent = teamName(teams, me.team);
    badge.style.background = TEAM_COLORS[me.team];
  }
  $('#meName').textContent = me.name;
  $('#meScore').textContent = `${(me.score || 0).toLocaleString()}점`;
}

function renderWait() {
  show('wait');
  builtRound = -1;
  const card = $('#waitCard');
  if (me.team == null) {
    card.style.background = '';
    card.classList.remove('assigned');
    $('#waitLabel').textContent = `${me.name} 님, 입장했어요!`;
    $('#waitTeam').textContent = '팀 배정 중…';
    $('#waitSub').textContent = '방장이 팀을 배정할 때까지 기다려 주세요';
  } else {
    card.style.background = TEAM_COLORS[me.team];
    card.classList.add('assigned');
    $('#waitLabel').textContent = `${me.name} 님은`;
    $('#waitTeam').textContent = teamName(teams, me.team);
    $('#waitSub').textContent = '곧 게임이 시작돼요';
  }
}

// ---------- 문제 ----------
function blanks() { return [...document.querySelectorAll('#qVerse .blank')]; }
function values() { return blanks().map((b) => b.value); }

function renderQuestion() {
  const i = state.round;
  const q = questions[i];
  if (!q) return;
  show('question');
  if (builtRound === i) return;
  builtRound = i;
  submitted = false;

  $('#qRound').textContent = `${i + 1}번 문제`;
  $('#qRef').textContent = VERSES[q.v].ref;
  $('#qMsg').textContent = '';
  $('#qMsg').className = 'feedback';
  $('#submitBtn').disabled = false;
  $('#submitBtn').textContent = '제출하기';

  renderVerse($('#qVerse'), q, (answer) => {
    const inp = el('input', 'blank');
    inp.type = 'text';
    inp.autocomplete = 'off';
    inp.spellcheck = false;
    inp.setAttribute('autocapitalize', 'off');
    inp.setAttribute('enterkeyhint', 'next');
    inp.style.width = `${Math.max(answer.length, 2) * 1.1 + 0.6}em`;
    inp.addEventListener('input', saveDraftSoon);
    inp.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      const all = blanks();
      const next = all[all.indexOf(inp) + 1];
      if (next) next.focus(); else $('#submitBtn').focus();
    });
    return inp;
  });

  // 새로고침한 경우 입력했던 답 복원
  get(r(`${base}/answers/${i}/${pid}`)).then((s) => {
    const a = s.val();
    if (!a || builtRound !== i) return;
    const all = blanks();
    (a.vals || []).forEach((v, j) => { if (all[j] && v) all[j].value = v; });
    if (a.submittedAt) lock('제출 완료! 다른 사람을 기다리는 중…');
  });
  const first = blanks()[0];
  if (first) first.focus({ preventScroll: true });
}

// 제출 전에 시간이 끝나도 입력한 답이 채점되도록 중간 저장
function saveDraftSoon() {
  if (submitted) return;
  clearTimeout(draftTimer);
  const i = builtRound;
  draftTimer = setTimeout(() => {
    if (!submitted && builtRound === i) set(r(`${base}/answers/${i}/${pid}/vals`), values());
  }, 400);
}

function submit(auto) {
  if (submitted || state.phase !== 'question') return;
  clearTimeout(draftTimer);
  update(r(`${base}/answers/${builtRound}/${pid}`), { vals: values(), submittedAt: serverTimestamp() });
  lock(auto ? '시간 종료! 입력한 답이 제출됐어요' : '제출 완료! 다른 사람을 기다리는 중…');
}

function lock(msg) {
  submitted = true;
  for (const b of blanks()) b.readOnly = true;
  document.activeElement && document.activeElement.blur();
  $('#submitBtn').disabled = true;
  $('#submitBtn').textContent = '제출됨';
  $('#qMsg').textContent = msg;
  $('#qMsg').className = 'feedback ok';
}

$('#submitBtn').addEventListener('click', () => submit(false));

setInterval(() => {
  if (!joined || state.phase !== 'question' || !state.startedAt) return;
  const remain = state.startedAt + state.duration * 1000 - serverNow();
  $('#qTimer').textContent = Math.max(0, Math.ceil(remain / 1000));
  $('#qTimer').classList.toggle('urgent', remain < 10000);
  $('#qTimerFill').style.width = `${Math.max(0, Math.min(1, remain / (state.duration * 1000))) * 100}%`;
  if (remain <= 0 && builtRound === state.round) submit(true);
}, 200);

// ---------- 결과 ----------
function renderReveal() {
  const i = state.round;
  const q = questions[i];
  const res = results[i];
  if (!q || !res) return;
  show('reveal');

  const mine = (res.players || {})[pid];
  const myVals = values();
  if (mine) {
    $('#rGain').textContent = `+${mine.pts.toLocaleString()}점`;
    $('#rDetail').textContent = `${res.total}칸 중 ${mine.c}칸 정답`;
  } else {
    $('#rGain').textContent = '참여하지 않았어요';
    $('#rDetail').textContent = '';
  }

  $('#rRef').textContent = VERSES[q.v].ref;
  const keys = blankAnswers(q);
  renderVerse($('#rVerse'), q, (answer, j) => {
    const mineV = builtRound === i ? (myVals[j] || '') : '';
    const ok = mineV && norm(mineV) === norm(keys[j]);
    const wrap = el('span', 'res ' + (ok ? 'ok' : 'bad'));
    if (!ok && mineV) wrap.append(el('s', null, mineV), ' ');
    wrap.append(el('b', null, answer));
    return wrap;
  });

  renderBars($('#rTeams'), rankedTeams(teams).map((x) => ({ ...x, value: x.score })), me.team);
}

function renderFinal() {
  show('final');
  const ranked = rankedTeams(teams);
  const idx = ranked.findIndex((x) => x.t === me.team);
  $('#fTeamRank').textContent = idx >= 0 ? `${teamName(teams, me.team)} ${idx + 1}위!` : '-';
  $('#fMe').textContent = `내 점수 ${(me.score || 0).toLocaleString()}점`;
  renderBars($('#fTeams'), ranked.map((x) => ({ ...x, value: x.score })), me.team);
}

$('#joinBtn').disabled = false;

// ---------- 자동 재입장 ----------
const savedRoom = params.get('room');
const savedName = safeGet(NAME_KEY);
if (savedRoom && savedName && safeGet(pidKey(savedRoom))) join(savedRoom, savedName);
