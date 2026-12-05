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

export const TEAM_COLORS = ['#e5484d', '#3e63dd', '#30a46c', '#e89a00'];
export const DEFAULT_TEAM_NAMES = ['1팀', '2팀', '3팀', '4팀'];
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

export function rankedTeams(teams) {
  return [0, 1, 2, 3]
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
