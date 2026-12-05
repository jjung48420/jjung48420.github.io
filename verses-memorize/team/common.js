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
  chosung: { label: '초성 퀴즈',    levels: ['초성 전체 공개', '초성 앞 60%만', '초성 앞 30%만'] },
  ref:     { label: '장절 맞히기',  levels: ['보기: 다른 암송 장절', '보기: 비슷한 장절', '보기: 비슷한 장절 + 같은 주제 암송 장절'] },
  spot:    { label: '틀린 곳 찾기', levels: ['틀린 곳 1개', '틀린 곳 3개', '틀린 곳 5개'] },
  mix:     { label: '섞어서 (문제마다 바뀜)', levels: ['쉬움', '보통', '어려움'] },
};
const MIX_ORDER = ['chosung', 'blank', 'ref', 'spot'];
const LEVEL_IDX = { easy: 0, normal: 1, hard: 2 };
export const typeOf = (q) => q.type || 'blank';
export const isChoice = (q) => typeOf(q) === 'chosung' || typeOf(q) === 'ref';
export const roundType = (mode, i) => (mode === 'mix' ? MIX_ORDER[i % MIX_ORDER.length] : mode || 'blank');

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

// 끝 글자가 같고 길이가 비슷한 다른 구절의 어절로 바꿔치기
let WORD_POOL = null;
function fakeWord(core) {
  if (!WORD_POOL) {
    WORD_POOL = [...new Set(VERSES.flatMap((v) => splitWords(v.text).map((w) => w.core)))].filter((w) => w.length >= 2);
  }
  const last = core.slice(-1);
  const ok = (w) => w !== core && norm(w) !== norm(core);
  let cands = WORD_POOL.filter((w) => ok(w) && w.slice(-1) === last && Math.abs(w.length - core.length) <= 1);
  if (!cands.length) cands = WORD_POOL.filter((w) => ok(w) && w.length === core.length);
  if (!cands.length) cands = WORD_POOL.filter(ok);
  return cands[Math.floor(Math.random() * cands.length)];
}

export function makeQuestion(type, level, vi) {
  const L = LEVEL_IDX[level] ?? 1;
  const v = VERSES[vi];
  const words = splitWords(v.text);
  const idx = words.map((_, k) => k);

  if (type === 'chosung') {
    const shown = Math.min(words.length, Math.max(4, Math.ceil(words.length * [1, 0.6, 0.3][L])));
    const options = shuffle([v.ref, ...shuffle(VERSES.filter((_, i) => i !== vi)).slice(0, 3).map((x) => x.ref)]);
    return { type, v: vi, shown, options, answer: options.indexOf(v.ref), duration: 25 };
  }
  if (type === 'ref') {
    const fakes = refVariants(v.ref).slice(0, [0, 5, 3][L]);
    const reals = L === 0
      ? shuffle(VERSES.filter((_, i) => i !== vi)).slice(0, 5).map((x) => x.ref)
      : realRefs(vi, 5 - fakes.length);
    const options = shuffle([v.ref, ...fakes, ...reals]);
    return { type, v: vi, options, answer: options.indexOf(v.ref), duration: 20 };
  }
  if (type === 'spot') {
    const n = [1, 3, 5][L];
    const ks = shuffle(idx.filter((k) => words[k].core.length >= 2)).slice(0, n).sort((a, b) => a - b);
    return { type, v: vi, swaps: ks.map((k) => ({ k, w: fakeWord(words[k].core) })), duration: 20 + 10 * n };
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

export function statsSize(q) {
  if (isChoice(q)) return q.options.length;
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
