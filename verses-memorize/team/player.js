import {
  r, get, set, update, push, onValue, onDisconnect, serverTimestamp, serverNow,
  TEAM_COLORS, MODES, teamCount, $, el, show, safeGet, safeSet,
  norm, blankAnswers, renderVerse, teamName, rankedTeams, renderBars, cumulativeTeams,
  typeOf, isChoice, showsChosung, chosungText, spotWords, orderChunks,
} from './common.js?v=12';

const NAME_KEY = 'verses-team:name';
const pidKey = (c) => `verses-team:pid:${c}`;

let code = null, base = null, pid = null, meRef = null;
let me = null, state = {}, settings = {}, teams = [], questions = [], results = [], gameLog = {};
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
  unsubs.push(onValue(r(`${base}/settings`), (s) => { settings = s.val() || {}; render(); }));
  unsubs.push(onValue(r(`${base}/questions`), (s) => { questions = s.val() || []; render(); }));
  unsubs.push(onValue(r(`${base}/results`), (s) => { results = s.val() || []; render(); }));
  unsubs.push(onValue(r(`${base}/history`), (s) => { gameLog = s.val() || {}; render(); }));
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
const LETTERS = 'ABCDEF';
let curQ = null, pick = null, picked = new Set(), seq = [];

function blanks() { return [...document.querySelectorAll('#qVerse .blank')]; }
function values() {
  if (!curQ) return [];
  if (isChoice(curQ)) return pick == null ? [] : [pick];
  if (typeOf(curQ) === 'spot') return [...picked].sort((a, b) => a - b);
  if (typeOf(curQ) === 'order') return seq.slice();
  return blanks().map((b) => b.value);
}

function renderQuestion() {
  const i = state.round;
  const q = questions[i];
  if (!q) return;
  show('question');
  if (builtRound === i) return;
  builtRound = i;
  submitted = false;
  curQ = q;
  pick = null;
  picked = new Set();
  seq = [];
  const type = typeOf(q);

  $('#qRound').textContent = `${i + 1}번`;
  $('#qType').textContent = MODES[type].label;
  // 초성·장절 문제는 장절이 곧 정답이라 숨김
  $('#qRef').textContent = isChoice(q) ? '' : VERSES[q.v].ref;
  $('#qMsg').textContent = '';
  $('#qMsg').className = 'feedback';
  $('#submitBtn').hidden = isChoice(q);
  $('#submitBtn').disabled = false;
  $('#submitBtn').textContent = '제출하기';
  $('#qTask').textContent = { blank: '', ref: showsChosung(q) ? '초성을 보고 장절을 고르세요' : '이 구절의 장절은?' }[type] || '';

  const verse = $('#qVerse');
  verse.className = 'verse' + (showsChosung(q) ? ' chosung' : '');
  const opts = $('#qOptions');
  opts.hidden = !isChoice(q);
  opts.textContent = '';

  if (type === 'blank') {
    renderVerse(verse, q, (answer) => {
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
  } else if (type === 'ref') {
    verse.textContent = showsChosung(q) ? chosungText(q) : VERSES[q.v].text;
  } else if (type === 'spot') {
    verse.textContent = '';
    for (const w of spotWords(q)) {
      const tok = el('button', 'tok', w.fake || w.core);
      tok.type = 'button';
      tok.dataset.k = w.k;
      tok.addEventListener('click', () => toggleSpot(w.k, tok));
      verse.append(tok);
      if (w.tail) verse.append(w.tail);
      verse.append(' ');
    }
    updateSpotTask();
  } else if (type === 'order') {
    renderOrder();
  }

  if (isChoice(q)) {
    opts.classList.toggle('six', q.options.length > 4);
    q.options.forEach((o, k) => {
      const b = el('button', 'opt');
      b.type = 'button';
      b.append(el('span', 'letter', LETTERS[k]), el('span', 'otext', o));
      b.addEventListener('click', () => {
        if (submitted) return;
        pick = k;
        b.classList.add('picked');
        submit(false);
      });
      opts.append(b);
    });
  }

  // 새로고침한 경우 입력했던 답 복원
  get(r(`${base}/answers/${i}/${pid}`)).then((s) => {
    const a = s.val();
    if (!a || builtRound !== i) return;
    const vals = a.vals || [];
    if (type === 'blank') {
      const all = blanks();
      vals.forEach((v, j) => { if (all[j] && v) all[j].value = v; });
    } else if (isChoice(q) && vals.length) {
      pick = Number(vals[0]);
      const b = opts.children[pick];
      if (b) b.classList.add('picked');
    } else if (type === 'spot') {
      picked = new Set(vals.map(Number));
      for (const t of verse.querySelectorAll('.tok')) t.classList.toggle('sel', picked.has(Number(t.dataset.k)));
      updateSpotTask();
    } else if (type === 'order') {
      seq = vals.map(Number);
      renderOrder();
    }
    if (a.submittedAt) lock('제출 완료! 다른 사람을 기다리는 중…');
  });
  const first = blanks()[0];
  if (first) first.focus({ preventScroll: true });
}

// 순서 맞추기: 아래 조각을 탭하면 위 답안에 순서대로 쌓이고, 답안의 조각을 탭하면 빠짐
function renderOrder() {
  const verse = $('#qVerse');
  const chunks = orderChunks(curQ);
  const n = chunks.length;
  verse.textContent = '';
  const ans = el('div', 'order-answer');
  const pool = el('div', 'order-pool');
  if (!seq.length) ans.append(el('span', 'order-empty', '아래 조각을 순서대로 탭하세요'));
  seq.forEach((id, j) => {
    const b = el('button', 'chunk-btn placed');
    b.type = 'button';
    b.append(el('b', 'num', `${j + 1}`), chunks[id]);
    b.addEventListener('click', () => {
      if (submitted) return;
      seq.splice(j, 1);
      renderOrder();
      saveDraftSoon();
    });
    ans.append(b);
  });
  for (const id of curQ.perm) {
    if (seq.includes(id)) continue;
    const b = el('button', 'chunk-btn', chunks[id]);
    b.type = 'button';
    b.addEventListener('click', () => {
      if (submitted) return;
      seq.push(id);
      renderOrder();
      saveDraftSoon();
    });
    pool.append(b);
  }
  verse.append(ans, pool);
  if (submitted) for (const b of verse.querySelectorAll('button')) b.disabled = true;
  $('#qTask').textContent = `순서대로 맞추세요 (${seq.length}/${n})`;
}

function updateSpotTask() {
  const n = curQ.swaps.length;
  $('#qTask').textContent = `틀린 곳 ${n}개를 찾으세요 (${picked.size}/${n} 선택)`;
}

function toggleSpot(k, tok) {
  if (submitted) return;
  const n = curQ.swaps.length;
  if (picked.has(k)) picked.delete(k);
  else if (picked.size >= n) {
    $('#qMsg').textContent = `${n}개까지만 고를 수 있어요. 다른 걸 먼저 취소하세요`;
    $('#qMsg').className = 'feedback bad';
    return;
  } else picked.add(k);
  $('#qMsg').textContent = '';
  tok.classList.toggle('sel', picked.has(k));
  updateSpotTask();
  saveDraftSoon();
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
  for (const b of document.querySelectorAll('#qOptions .opt, #qVerse .tok, #qVerse .chunk-btn')) b.disabled = true;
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
  const type = typeOf(q);
  const mineKnown = builtRound === i;
  const myVals = mineKnown ? values() : [];

  const mine = (res.players || {})[pid];
  if (mine) {
    $('#rGain').textContent = `+${mine.pts.toLocaleString()}점`;
    $('#rDetail').textContent = isChoice(q)
      ? (mine.c ? '정답!' : '아쉬워요, 오답')
      : type === 'spot'
        ? `틀린 곳 ${res.total}개 중 ${mine.c}개 찾음`
        : type === 'order'
          ? `${res.total}조각 중 ${mine.c}개 제자리`
          : `${res.total}칸 중 ${mine.c}칸 정답`;
  } else {
    $('#rGain').textContent = '참여하지 않았어요';
    $('#rDetail').textContent = '';
  }

  $('#rRef').textContent = VERSES[q.v].ref;
  const verse = $('#rVerse');
  const opts = $('#rOptions');
  opts.hidden = !isChoice(q);

  if (type === 'blank') {
    const keys = blankAnswers(q);
    renderVerse(verse, q, (answer, j) => {
      const mineV = myVals[j] || '';
      const ok = mineV && norm(mineV) === norm(keys[j]);
      const wrap = el('span', 'res ' + (ok ? 'ok' : 'bad'));
      if (!ok && mineV) wrap.append(el('s', null, mineV), ' ');
      wrap.append(el('b', null, answer));
      return wrap;
    });
  } else if (type === 'spot') {
    const picks = new Set(myVals.map(Number));
    verse.textContent = '';
    for (const w of spotWords(q)) {
      let node;
      if (w.fake) {
        node = el('span', 'res ' + (picks.has(w.k) ? 'ok' : 'bad'));
        node.append(el('s', null, w.fake), ' ', el('b', null, w.core));
      } else {
        node = el('span', picks.has(w.k) ? 'res miss' : null, w.core);
      }
      verse.append(node);
      if (w.tail) verse.append(w.tail);
      verse.append(' ');
    }
  } else if (type === 'order') {
    // 정답 순서대로 보여주고, 내가 그 자리에 맞게 놓았는지 표시
    verse.textContent = '';
    orderChunks(q).forEach((c, j) => {
      const ok = myVals[j] != null && Number(myVals[j]) === j;
      const b = el('div', 'order-res res ' + (ok ? 'ok' : 'bad'));
      b.append(el('b', 'num', `${j + 1}`), c);
      verse.append(b);
    });
  } else {
    verse.textContent = VERSES[q.v].text;
    opts.textContent = '';
    opts.classList.toggle('six', q.options.length > 4);
    q.options.forEach((o, k) => {
      const d = el('div', 'opt' + (k === q.answer ? ' correct' : ' dim') + (mineKnown && myVals[0] === k ? ' picked' : ''));
      d.append(el('span', 'letter', LETTERS[k]), el('span', 'otext', o));
      opts.append(d);
    });
  }

  renderBars($('#rTeams'), rankedTeams(teams, teamCount(settings)).map((x) => ({ ...x, value: x.score })), me.team);
}

function renderFinal() {
  show('final');
  const ranked = rankedTeams(teams, teamCount(settings));
  const idx = ranked.findIndex((x) => x.t === me.team);
  $('#fTeamRank').textContent = idx >= 0 ? `${teamName(teams, me.team)} ${idx + 1}위!` : '-';
  $('#fMe').textContent = `내 점수 ${(me.score || 0).toLocaleString()}점`;
  renderBars($('#fTeams'), ranked.map((x) => ({ ...x, value: x.score })), me.team);
  renderBars($('#fCum'), cumulativeTeams(gameLog, teams, teamCount(settings)), me.team);
}

$('#joinBtn').disabled = false;

// ---------- 자동 재입장 ----------
const savedRoom = params.get('room');
const savedName = safeGet(NAME_KEY);
if (savedRoom && savedName && safeGet(pidKey(savedRoom))) join(savedRoom, savedName);
