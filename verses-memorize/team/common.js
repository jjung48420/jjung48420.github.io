import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getDatabase, ref, onValue } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';
export {
  get, set, update, remove, push, onValue, onDisconnect, serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';

const DB_URL = 'https://verse-game-d80eb-default-rtdb.asia-southeast1.firebasedatabase.app';
export const db = getDatabase(initializeApp({ databaseURL: DB_URL }));
export const r = (path) => ref(db, path);

// 기기마다 시계가 달라서 서버 기준 시간으로 타이머를 맞춤
let offset = 0;
onValue(r('.info/serverTimeOffset'), (s) => { offset = s.val() || 0; });
export const serverNow = () => Date.now() + offset;

export const TEAM_COLORS = ['#e5484d', '#3e63dd', '#30a46c', '#e89a00', '#8e4ec6', '#d6409f'];
export const DEFAULT_TEAM_NAMES = ['1팀', '2팀', '3팀', '4팀', '5팀', '6팀'];
export const teamCount = (settings) => Math.min(6, Math.max(2, Number(settings && settings.teamCount) || 4));
export const teamIds = (n) => [...Array(n).keys()];
export const LEVELS = {
  easy:   { label: '쉬움',   ratio: 0.2 },
  normal: { label: '보통',   ratio: 0.4 },
  hard:   { label: '어려움', ratio: 0.7 },
};

export const $ = (s) => document.querySelector(s);
export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
export function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id;
}
export function safeGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
export function safeSet(key, v) { try { localStorage.setItem(key, v); } catch (e) {} }

export const norm = (s) => String(s || '').replace(/[\s.,!?·:;'"“”‘’()\[\]~\-]/g, '');

export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function splitWords(text) {
  return text.split(' ').map((w) => {
    const m = w.match(/^(.*?)([.,!?]*)$/);
    return { core: m[1], tail: m[2] };
  });
}

// ---------- 게임 종류 ----------
export const MODES = {
  blank:   { label: '빈칸 채우기',  levels: ['빈칸 20%', '빈칸 40%', '빈칸 70%'] },
  ref:     { label: '장절 맞히기',  levels: ['본문 + 다른 암송 장절 보기', '초성 + 비슷한 장절 보기', '초성 앞 절반 + 비슷한 장절 보기'] },
  spot:    { label: '틀린 곳 찾기', levels: ['틀린 곳 1개', '틀린 곳 3개', '틀린 곳 5개'] },
  order:   { label: '순서 맞추기',  levels: ['4조각', '6조각', '8조각'] },
  mix:     { label: '섞어서 (문제마다 바뀜)', levels: ['쉬움', '보통', '어려움'] },
};
const MIX_ORDER = ['blank', 'ref', 'spot', 'order'];
const LEVEL_IDX = { easy: 0, normal: 1, hard: 2 };
// 초성 퀴즈는 장절 맞히기에 합쳐짐 (예전 'chosung' 데이터도 장절 맞히기로 취급)
export const typeOf = (q) => (q.type === 'chosung' ? 'ref' : q.type || 'blank');
export const isChoice = (q) => typeOf(q) === 'ref';
export const showsChosung = (q) => q.shown != null;
export const normMode = (mode) => (mode === 'chosung' ? 'ref' : MODES[mode] ? mode : 'blank');
export const roundType = (mode, i) => (normMode(mode) === 'mix' ? MIX_ORDER[i % MIX_ORDER.length] : normMode(mode));

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
export function toChosung(s) {
  return [...s].map((ch) => {
    const c = ch.charCodeAt(0) - 0xac00;
    return c >= 0 && c < 11172 ? CHO[Math.floor(c / 588)] : ch;
  }).join('');
}
export function chosungText(q) {
  const words = splitWords(VERSES[q.v].text);
  return words.slice(0, q.shown).map((w) => toChosung(w.core) + w.tail).join(' ')
    + (q.shown < words.length ? ' …' : '');
}

// 장절을 살짝 비틀어 헷갈리는 가짜 장절 만들기
const PAIR_BOOK = { '고전': '고후', '고후': '고전', '벧전': '벧후', '딤후': '딤전' };
function parseRef(ref) {
  const m = ref.match(/^(\D+)(\d+):(\d+)(?:-(\d+))?$/);
  return { book: m[1], ch: +m[2], v1: +m[3], v2: m[4] ? +m[4] : null };
}
const fmtRef = (o) => `${o.book}${o.ch}:${o.v1}${o.v2 ? `-${o.v2}` : ''}`;
function refVariants(ref) {
  const o = parseRef(ref);
  const out = new Set();
  const add = (x) => { if (x.ch >= 1 && x.v1 >= 1 && (!x.v2 || x.v2 > x.v1)) out.add(fmtRef(x)); };
  for (const d of [-2, -1, 1, 2]) add({ ...o, ch: o.ch + d });
  for (const d of [-1, 1, 2]) add({ ...o, v1: o.v1 + d, v2: o.v2 ? o.v2 + d : null });
  if (o.v2) { add({ ...o, v2: o.v2 + 1 }); add({ ...o, v2: null }); } else add({ ...o, v2: o.v1 + 1 });
  if (o.ch < 10) add({ ...o, ch: o.ch + 10 });
  add({ ...o, ch: o.v1, v1: o.ch, v2: o.v2 ? o.ch + (o.v2 - o.v1) : null });
  if (PAIR_BOOK[o.book]) add({ ...o, book: PAIR_BOOK[o.book] });
  out.delete(ref);
  for (const v of VERSES) out.delete(v.ref);
  // 책이 바뀐 보기는 특히 헷갈리므로 항상 앞쪽에
  const all = shuffle([...out]);
  const swapped = all.filter((x) => /^\D+/.exec(x)[0] !== o.book);
  return [...swapped, ...all.filter((x) => !swapped.includes(x))];
}

function realRefs(vi, n) {
  const v = VERSES[vi];
  const book = parseRef(v.ref).book;
  const others = shuffle(VERSES.map((_, i) => i).filter((i) => i !== vi));
  // 같은 책 > 같은 주제 > 나머지 순으로 우선
  const score = (i) => (parseRef(VERSES[i].ref).book === book ? 2 : 0) + (VERSES[i].cat === v.cat ? 1 : 0);
  return others.sort((a, b) => score(b) - score(a)).slice(0, n).map((i) => VERSES[i].ref);
}

// ---------- 틀린 곳 찾기: 원래 단어를 살짝 바꾼 오답 ----------
// 어미 바꾸기 (양방향)
const ENDING_PAIRS = [
  ['시리라', '느니라'], ['하리라', '하느니라'], ['리라', '니라'], ['리라', '리로다'], ['시니라', '시리라'],
  ['느니라', '나니라'], ['이니라', '이라'], ['이라', '이로다'], ['도다', '로다'], ['니이다', '나이다'],
  ['리이까', '리요'], ['하라', '하여라'], ['하자', '하라'], ['노라', '도다'],
  ['하시며', '하며'], ['하시리라', '하리라'], ['하시고', '하고'], ['하시나니', '하나니'], ['하시느니라', '하느니라'],
  ['나니', '느니'], ['하면', '하거든'], ['으면', '거든'], ['지라도', '더라도'],
  ['치', '하지'], ['케', '하게'], ['것이요', '것이니'], ['이요', '이니'],
  ['겠고', '리니'], ['하나', '하되'], ['으니', '으매'], ['계시니', '있으니'], ['하였노라', '하였도다'],
];
// 비슷한 낱말 바꾸기 (양방향, 뒤에 조사만 붙은 경우에 적용)
const STEM_PAIRS = [
  ['하나님', '여호와'], ['하나님', '주'], ['그리스도', '예수'], ['마음', '생각'], ['지혜', '지식'], ['명철', '지혜'],
  ['기도', '간구'], ['평강', '평안'], ['영광', '능력'], ['시험', '환난'], ['진실', '진정'], ['비밀', '신비'],
  ['사람', '자'], ['길', '뜻'], ['말', '입'], ['하늘', '땅'], ['금', '은'], ['성령', '성신'], ['사랑', '은혜'],
  ['제사', '예물'], ['심령', '마음'], ['성도', '형제'], ['약속', '언약'], ['행위', '행실'], ['형상', '모양'],
  ['나라', '뜻'], ['열매', '결실'], ['전심', '진심'], ['탄식', '눈물'], ['지각', '생각'],
  ['너희', '우리'], ['너', '나'], ['내', '네'],
];
// 통째로 바꾸기 (양방향)
const WORD_PAIRS = [
  ['항상', '늘'], ['먼저', '오직'], ['오직', '다만'], ['또한', '그리고'], ['친히', '스스로'], ['능히', '족히'],
  ['함부로', '급히'], ['잠잠히', '조용히'], ['즐거이', '기쁘게'], ['첫째', '먼저'], ['마땅히', '반드시'],
  ['귀히', '천히'], ['모든', '온갖'], ['크고', '높고'], ['무엇이든지', '무엇이나'], ['의뢰하고', '의지하고'],
  ['진실하게', '정직하게'], ['가까이', '가까이서'], ['곧', '또'], ['거기', '그곳에'], ['어디로', '어디에'],
  ['이', '그'], ['이가', '그가'], ['이는', '그는'], ['그가', '그는'], ['하사', '하여'],
];
const PARTICLES = new Set(['', '은', '는', '이', '가', '을', '를', '의', '에', '에게', '께', '께서', '과', '와', '도',
  '으로', '로', '에서', '이여', '여', '이라', '에는', '에게서', '들아', '들은', '들이', '들의', '께서는', '이니라']);
const PARTICLE_FORMS = [['을', '를'], ['은', '는'], ['이', '가'], ['과', '와'], ['으로', '로'], ['이여', '여'], ['이라', '라'], ['이니라', '니라']];

const jong = (ch) => { const c = ch.charCodeAt(0) - 0xac00; return c >= 0 && c < 11172 ? c % 28 : 0; };
const hasBatchim = (ch) => jong(ch) !== 0;
function attach(stem, particle) {
  const pair = PARTICLE_FORMS.find((f) => f.includes(particle));
  if (!pair) return stem + particle;
  const last = stem.slice(-1);
  // ㄹ 받침 뒤에는 '로' (눈물로)
  if (pair[0] === '으로' && jong(last) === 8) return `${stem}로`;
  return stem + (hasBatchim(last) ? pair[0] : pair[1]);
}
// 어미를 바꾸다 생기는 잘못된 형태 (하시시리라, 거두느리라 …)
const BROKEN = /시시|하하|느리라/;

function subtleFakes(core) {
  const out = new Set();
  for (const [a, b] of ENDING_PAIRS) {
    for (const [x, y] of [[a, b], [b, a]]) {
      if (core.endsWith(x) && core.length > x.length) out.add(core.slice(0, -x.length) + y);
    }
  }
  // -며 ↔ -고 (받침 있으면 -으며: 찾고 ↔ 찾으며)
  const stemOf = (suffix) => core.slice(0, -suffix.length);
  if (core.endsWith('으며') && core.length > 2) out.add(`${stemOf('으며')}고`);
  else if (core.endsWith('며') && core.length > 1 && !hasBatchim(stemOf('며').slice(-1))) out.add(`${stemOf('며')}고`);
  if (core.endsWith('고') && core.length > 1) {
    const st = stemOf('고');
    // ㄹ 받침은 '으' 없이 (말고 → 말며)
    const needEu = hasBatchim(st.slice(-1)) && jong(st.slice(-1)) !== 8;
    if (!/[겠었았였]$/.test(st)) out.add(needEu ? `${st}으며` : `${st}며`);
  }
  for (const [a, b] of STEM_PAIRS) {
    for (const [x, y] of [[a, b], [b, a]]) {
      if (core.startsWith(x) && PARTICLES.has(core.slice(x.length))) out.add(attach(y, core.slice(x.length)));
    }
  }
  for (const [a, b] of WORD_PAIRS) {
    if (core === a) out.add(b);
    if (core === b) out.add(a);
  }
  out.delete(core);
  return [...out].filter((w) => norm(w) !== norm(core) && !BROKEN.test(w));
}

// 바꿀 만한 비슷한 단어가 없을 때만: 끝 글자가 같은 다른 구절의 어절
let WORD_POOL = null;
function fakeWord(core) {
  const subtle = subtleFakes(core);
  if (subtle.length) return subtle[Math.floor(Math.random() * subtle.length)];
  if (!WORD_POOL) {
    WORD_POOL = [...new Set(VERSES.flatMap((v) => splitWords(v.text).map((w) => w.core)))].filter((w) => w.length >= 2);
  }
  const last = core.slice(-1);
  const ok = (w) => w !== core && norm(w) !== norm(core);
  let cands = WORD_POOL.filter((w) => ok(w) && w.slice(-1) === last && Math.abs(w.length - core.length) <= 1);
  if (!cands.length) cands = WORD_POOL.filter(ok);
  return cands[Math.floor(Math.random() * cands.length)];
}

export function makeQuestion(type, level, vi) {
  const L = LEVEL_IDX[level] ?? 1;
  const v = VERSES[vi];
  const words = splitWords(v.text);
  const idx = words.map((_, k) => k);

  if (type === 'ref') {
    const fakes = refVariants(v.ref).slice(0, [0, 5, 3][L]);
    const reals = L === 0
      ? shuffle(VERSES.filter((_, i) => i !== vi)).slice(0, 5).map((x) => x.ref)
      : realRefs(vi, 5 - fakes.length);
    const options = shuffle([v.ref, ...fakes, ...reals]);
    const q = { type, v: vi, options, answer: options.indexOf(v.ref), duration: 20 };
    // 보통부터는 본문 대신 초성으로 (어려움은 앞 절반만)
    if (L >= 1) {
      q.shown = L === 1 ? words.length : Math.max(4, Math.ceil(words.length / 2));
      q.duration = 25;
    }
    return q;
  }
  if (type === 'spot') {
    const n = [1, 3, 5][L];
    // 살짝 바꿀 수 있는 단어를 우선으로 고르고, 모자랄 때만 나머지에서
    const subtle = shuffle(idx.filter((k) => subtleFakes(words[k].core).length));
    const rest = shuffle(idx.filter((k) => !subtle.includes(k) && words[k].core.length >= 2));
    const ks = [...subtle, ...rest].slice(0, n).sort((a, b) => a - b);
    return { type, v: vi, swaps: ks.map((k) => ({ k, w: fakeWord(words[k].core) })), duration: 20 + 10 * n };
  }
  if (type === 'order') {
    const n = Math.min([4, 6, 8][L], words.length);
    // 어절을 n조각에 고르게 나누고 남는 어절은 무작위 조각에 하나씩
    const sizes = new Array(n).fill(Math.floor(words.length / n));
    for (const j of shuffle([...Array(n).keys()]).slice(0, words.length % n)) sizes[j]++;
    const cuts = [];
    sizes.reduce((acc, sz) => { cuts.push(acc); return acc + sz; }, 0);
    let perm;
    do { perm = shuffle([...Array(n).keys()]); } while (perm.every((x, j) => x === j));
    return { type, v: vi, cuts, perm, duration: 15 + 5 * n };
  }
  const n = Math.max(1, Math.round(words.length * [0.2, 0.4, 0.7][L]));
  const blanks = shuffle(idx).slice(0, n).sort((a, b) => a - b);
  return { type: 'blank', v: vi, blanks, duration: Math.min(120, 10 + 6 * n) };
}

// 틀린 곳 찾기: 바뀐 어절이 반영된 단어 목록
export function spotWords(q) {
  const words = splitWords(VERSES[q.v].text);
  const fakes = new Map((q.swaps || []).map((s) => [s.k, s.w]));
  return words.map((w, k) => ({ ...w, k, fake: fakes.get(k) }));
}

// 순서 맞추기: 조각별 문장
export function orderChunks(q) {
  const words = splitWords(VERSES[q.v].text);
  return q.cuts.map((c, j) => words.slice(c, q.cuts[j + 1] ?? words.length).map((w) => w.core + w.tail).join(' '));
}

export function statsSize(q) {
  if (isChoice(q)) return q.options.length;
  if (typeOf(q) === 'order') return q.cuts.length;
  if (typeOf(q) === 'spot') return q.swaps.length;
  return q.blanks.length;
}

// → { c: 맞힌 수, total, marks: 통계에 +1 할 인덱스 }
export function gradeAnswer(q, vals) {
  vals = vals || [];
  if (isChoice(q)) {
    const pick = vals[0] == null || vals[0] === '' ? null : Number(vals[0]);
    return { c: pick === q.answer ? 1 : 0, total: 1, marks: pick == null ? [] : [pick] };
  }
  if (typeOf(q) === 'order') {
    // 제자리에 놓인 조각 수
    const marks = q.cuts.map((_, j) => j).filter((j) => vals[j] != null && Number(vals[j]) === j);
    return { c: marks.length, total: q.cuts.length, marks };
  }
  if (typeOf(q) === 'spot') {
    const picks = vals.map(Number);
    const marks = [];
    q.swaps.forEach((s, j) => { if (picks.includes(s.k)) marks.push(j); });
    return { c: marks.length, total: q.swaps.length, marks };
  }
  const keys = blankAnswers(q);
  const marks = [];
  keys.forEach((k, j) => { const v = norm(vals[j]); if (v && v === norm(k)) marks.push(j); });
  return { c: marks.length, total: keys.length, marks };
}

export function blankAnswers(q) {
  const words = splitWords(VERSES[q.v].text);
  return q.blanks.map((k) => words[k].core);
}

// makeBlank(answer, j) → 빈칸 자리에 넣을 요소
export function renderVerse(container, q, makeBlank) {
  container.textContent = '';
  const words = splitWords(VERSES[q.v].text);
  const pos = new Map(q.blanks.map((k, j) => [k, j]));
  words.forEach((w, k) => {
    const span = el('span', 'w');
    if (pos.has(k)) {
      span.append(makeBlank(w.core, pos.get(k)));
      if (w.tail) span.append(w.tail);
    } else {
      span.textContent = w.core + w.tail;
    }
    container.append(span, ' ');
  });
}

// 맞힌 비율 × (기본 500 + 속도 보너스 최대 500)
export function pointsFor(correct, total, seconds, duration) {
  if (!correct) return 0;
  const speed = Math.max(0, Math.min(1, 1 - seconds / duration));
  return Math.round(1000 * (correct / total) * (0.5 + 0.5 * speed));
}

export function teamName(teams, t) {
  return (teams && teams[t] && teams[t].name) || DEFAULT_TEAM_NAMES[t];
}

export function rankedTeams(teams, n) {
  return teamIds(n)
    .map((t) => ({ t, name: teamName(teams, t), score: (teams && teams[t] && teams[t].score) || 0 }))
    .sort((a, b) => b.score - a.score);
}

// ---------- 게임 기록 / 누적 팀 점수 ----------
const LEVEL_LABEL = { easy: '쉬움', normal: '보통', hard: '어려움' };
export function gameLabel(rec) {
  const mode = (MODES[normMode(rec.mode)] || MODES.blank).label;
  return `${mode} · ${LEVEL_LABEL[rec.level] || ''} · ${rec.total}문제 중 ${rec.played}문제`;
}
export function sortedGames(log) {
  return Object.entries(log || {})
    .map(([id, rec]) => ({ id, ...rec }))
    .sort((a, b) => (a.endedAt || 0) - (b.endedAt || 0));
}
// 팀 번호 기준으로 모든 게임 점수를 합산 (이름은 현재 팀 이름)
export function cumulativeTeams(log, teams, n) {
  let max = n;
  for (const rec of Object.values(log || {})) {
    for (const t of Object.keys(rec.teams || {})) max = Math.max(max, Number(t) + 1);
  }
  const sums = teamIds(max).map((t) => ({ t, name: teamName(teams, t), value: 0 }));
  for (const rec of Object.values(log || {})) {
    for (const [t, v] of Object.entries(rec.teams || {})) sums[Number(t)].value += (v && v.score) || 0;
  }
  return sums.sort((a, b) => b.value - a.value);
}

export function renderBars(container, rows, highlight) {
  container.textContent = '';
  const max = Math.max(1, ...rows.map((x) => x.value));
  rows.forEach((x, i) => {
    const row = el('div', 'bar-row' + (x.t === highlight ? ' me' : ''));
    const label = el('span', 'bar-label');
    label.append(el('span', 'rank', `${i + 1}`), el('span', 'dot'), x.name);
    label.querySelector('.dot').style.background = TEAM_COLORS[x.t];
    const track = el('span', 'bar-track');
    const fill = el('span', 'bar-fill');
    fill.style.width = `${(x.value / max) * 100}%`;
    fill.style.background = TEAM_COLORS[x.t];
    track.append(fill);
    row.append(label, track, el('span', 'bar-val', x.value.toLocaleString()));
    container.append(row);
  });
}
