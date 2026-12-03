(() => {
  const $ = (s) => document.querySelector(s);
  const STORE_KEY = 'verses-memorize:v1';

  const LEVELS = {
    easy:   { label: '쉬움',      ratio: 0.2, ref: false, desc: '어절의 약 20%가 빈칸이에요.' },
    normal: { label: '보통',      ratio: 0.4, ref: false, desc: '어절의 약 40%가 빈칸이에요.' },
    hard:   { label: '어려움',    ratio: 0.7, ref: true,  desc: '어절의 약 70%와 장절이 빈칸이에요.' },
  };

  // ---------- 저장소 ----------
  function load() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { return {}; }
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) {}
  }
  const store = Object.assign({ cat: 'all', level: 'normal', shuffle: true, wrong: [] }, load());
  if (!LEVELS[store.level]) store.level = 'normal';

  // ---------- 유틸 ----------
  const norm = (s) => s.replace(/[\s.,!?·:;'"“”‘’()\[\]~\-]/g, '');

  const FULL_TO_ABBR = Object.entries(BOOK_NAMES).sort((a, b) => b[1].length - a[1].length);
  function normRef(s) {
    let r = s.replace(/\s/g, '');
    for (const [abbr, full] of FULL_TO_ABBR) {
      if (r.startsWith(full)) { r = abbr + r.slice(full.length); break; }
    }
    return r.replace(/[：]/g, ':').replace(/[~∼〜–—]/g, '-')
      .replace(/[장편]/g, ':').replace(/절/g, '').replace(/:$/, '');
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function show(id) {
    for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id;
    window.scrollTo(0, 0);
  }

  function setChips(container, attr, value) {
    for (const b of container.querySelectorAll('button')) b.classList.toggle('on', b.dataset[attr] === value);
  }

  // ---------- 홈 ----------
  const catChips = $('#catChips'), levelChips = $('#levelChips');

  function renderHome() {
    setChips(catChips, 'cat', store.cat);
    setChips(levelChips, 'level', store.level);
    $('#levelDesc').textContent = LEVELS[store.level].desc;
    $('#shuffleToggle').checked = store.shuffle;
    const n = store.wrong.length;
    $('#reviewBtn').textContent = n ? `오답 복습 (${n})` : '오답 복습 (없음)';
    $('#reviewBtn').disabled = !n;
    $('#resetBtn').disabled = !n;
    $('#resetBtn').hidden = false;
    $('#resetConfirm').hidden = true;
    show('home');
  }

  $('#resetBtn').addEventListener('click', () => {
    $('#resetBtn').hidden = true;
    $('#resetConfirm').hidden = false;
  });
  $('#resetCancel').addEventListener('click', renderHome);
  $('#resetOk').addEventListener('click', () => {
    store.wrong = []; save(); renderHome();
  });

  catChips.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    store.cat = b.dataset.cat; save(); renderHome();
  });
  levelChips.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    store.level = b.dataset.level; save(); renderHome();
  });
  $('#shuffleToggle').addEventListener('change', (e) => { store.shuffle = e.target.checked; save(); });

  $('#startBtn').addEventListener('click', () => {
    const list = VERSES.filter((v) => store.cat === 'all' || v.cat === store.cat);
    startGame(list);
  });
  $('#reviewBtn').addEventListener('click', () => {
    startGame(VERSES.filter((v) => store.wrong.includes(v.ref)));
  });
  $('#browseBtn').addEventListener('click', () => renderBrowse());

  // ---------- 게임 ----------
  let game = null;

  function startGame(list) {
    if (!list.length) return;
    game = {
      source: list,
      queue: store.shuffle ? shuffle(list) : list.slice(),
      i: 0,
      results: [],
    };
    show('play');
    renderVerse();
  }

  function makeBlank(answer, isRef) {
    const inp = document.createElement('input');
    inp.className = 'blank';
    inp.type = 'text';
    inp.autocomplete = 'off';
    inp.spellcheck = false;
    inp.setAttribute('autocapitalize', 'off');
    inp.setAttribute('enterkeyhint', 'next');
    inp.dataset.answer = answer;
    inp.hints = 0;
    inp.isRef = isRef;
    if (isRef) inp.placeholder = '장절';
    else inp.style.width = `${Math.max(answer.length, 2) * 1.1 + 0.6}em`;

    inp.addEventListener('input', (e) => {
      if (e.isComposing) return;
      // 한글 입력 중 ? 단축키를 누르면 브라우저에 따라 ?가 입력될 수 있어 제거
      if (inp.value.includes('?')) inp.value = inp.value.replace(/\?/g, '');
      checkLive(inp);
    });
    inp.addEventListener('compositionend', () => checkLive(inp));
    inp.addEventListener('focus', () => { game.focused = inp; });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); focusNext(inp); }
    });
    return inp;
  }

  function isCorrect(inp) {
    return inp.isRef
      ? normRef(inp.value) === normRef(inp.dataset.answer)
      : norm(inp.value) !== '' && norm(inp.value) === norm(inp.dataset.answer);
  }

  function renderVerse() {
    const v = game.queue[game.i];
    const level = LEVELS[store.level];
    game.graded = false;
    game.focused = null;

    $('#progress').textContent = `${game.i + 1} / ${game.queue.length}`;
    $('#progressFill').style.width = `${(game.i / game.queue.length) * 100}%`;
    $('#catTag').textContent = v.cat;
    $('#feedback').textContent = '';
    $('#feedback').className = 'feedback';
    $('#gradeBtn').hidden = false;
    $('#hintBtn').disabled = false;
    $('#nextBtn').hidden = true;

    const refArea = $('#refArea');
    refArea.textContent = '';
    if (level.ref) refArea.append(makeBlank(v.ref, true));
    else refArea.textContent = v.ref;

    const words = v.text.split(' ');
    const n = Math.max(1, Math.round(words.length * level.ratio));
    const blanks = new Set(shuffle(words.map((_, i) => i)).slice(0, n));

    const area = $('#verseArea');
    area.textContent = '';
    words.forEach((w, i) => {
      const span = document.createElement('span');
      span.className = 'w';
      if (blanks.has(i)) {
        const m = w.match(/^(.*?)([.,!?]*)$/);
        span.append(makeBlank(m[1], false));
        if (m[2]) span.append(m[2]);
      } else {
        span.textContent = w;
      }
      area.append(span, ' ');
    });

    const first = document.querySelector('#play .blank');
    if (first) first.focus({ preventScroll: true });
  }

  function blanksList() { return [...document.querySelectorAll('#play .blank')]; }

  function checkLive(inp) {
    if (game.graded || inp.classList.contains('ok')) return;
    if (isCorrect(inp)) {
      inp.classList.add('ok');
      inp.readOnly = true;
      setTimeout(() => focusNext(inp), 0);
    }
  }

  function focusNext(inp) {
    if (game.graded) return;
    const all = blanksList();
    const idx = all.indexOf(inp);
    const rest = all.slice(idx + 1).concat(all.slice(0, idx));
    const next = rest.find((b) => !b.classList.contains('ok'));
    if (next) next.focus();
    else if (all.every((b) => b.classList.contains('ok'))) grade();
    else $('#gradeBtn').focus();
  }

  function grade() {
    if (game.graded) return;
    game.graded = true;
    const v = game.queue[game.i];
    const all = blanksList();
    // 힌트를 쓴 칸은 맞게 써도 오답으로 처리
    let correct = 0, hints = 0;
    for (const b of all) {
      b.readOnly = true;
      if (b.hints) hints++;
      if (isCorrect(b)) {
        if (!b.hints) correct++;
        b.classList.add('ok');
      } else {
        b.classList.add('bad');
        if (!b.value) b.value = '?';
        const ans = document.createElement('span');
        ans.className = 'ans';
        ans.textContent = b.dataset.answer;
        b.after(ans);
      }
    }
    document.activeElement && document.activeElement.blur();

    const total = all.length;
    const perfect = correct === total;
    game.results.push({ verse: v, correct, total, hints });

    const wrong = new Set(store.wrong);
    if (perfect) wrong.delete(v.ref); else wrong.add(v.ref);
    store.wrong = VERSES.map((x) => x.ref).filter((r) => wrong.has(r));
    save();

    const fb = $('#feedback');
    fb.textContent = perfect
      ? '완벽해요! 🎉'
      : `${total}칸 중 ${correct}칸 정답` + (hints ? ` · 힌트 ${hints}칸은 오답 처리` : '');
    fb.className = `feedback ${perfect ? 'ok' : 'bad'}`;

    $('#gradeBtn').hidden = true;
    $('#hintBtn').disabled = true;
    const last = game.i === game.queue.length - 1;
    $('#nextBtn').textContent = last ? '결과 보기' : '다음 구절';
    $('#nextBtn').hidden = false;
    $('#nextBtn').focus();
  }

  $('#gradeBtn').addEventListener('click', grade);

  $('#nextBtn').addEventListener('click', () => {
    if (game.i < game.queue.length - 1) { game.i++; renderVerse(); }
    else renderResult();
  });

  // 힌트 버튼을 눌러도 입력칸 포커스(키보드)를 유지
  $('#hintBtn').addEventListener('pointerdown', (e) => e.preventDefault());
  $('#hintBtn').addEventListener('click', giveHint);

  // 단축키: ? (Shift + /) → 힌트
  document.addEventListener('keydown', (e) => {
    if ($('#play').hidden || !game || game.graded) return;
    if (e.code === 'Slash' && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      giveHint();
    }
  });

  function giveHint() {
    if (game.graded) return;
    let b = game.focused;
    if (!b || b.classList.contains('ok')) b = blanksList().find((x) => !x.classList.contains('ok'));
    if (!b) return;
    const ans = b.dataset.answer;
    b.hints = Math.min(b.hints + 1, ans.length);
    b.classList.add('hinted');
    b.value = '';
    b.placeholder = ans.slice(0, b.hints) + (b.hints < ans.length ? '…' : '');
    b.focus();
  }

  $('#quitBtn').addEventListener('click', () => {
    if (game.results.length) renderResult(); else renderHome();
  });

  // ---------- 결과 ----------
  function renderResult() {
    const rs = game.results;
    const correct = rs.reduce((s, r) => s + r.correct, 0);
    const total = rs.reduce((s, r) => s + r.total, 0);
    const perfect = rs.filter((r) => r.correct === r.total).length;
    $('#scoreBig').textContent = total ? `${Math.round((correct / total) * 100)}점` : '-';
    $('#scoreSub').textContent = `${rs.length}구절 중 ${perfect}구절 완벽 · ${LEVELS[store.level].label}`;

    const ul = $('#resultList');
    ul.textContent = '';
    for (const r of rs) {
      const li = document.createElement('li');
      const ok = r.correct === r.total;
      li.innerHTML = `<span class="r"></span><span class="s ${ok ? 'ok' : 'bad'}"></span>`;
      li.querySelector('.r').textContent = r.verse.ref;
      li.querySelector('.s').textContent = ok
        ? '✓'
        : `${r.correct} / ${r.total}` + (r.hints ? ` (힌트 ${r.hints})` : '');
      ul.append(li);
    }

    const wrongVerses = rs.filter((r) => r.correct !== r.total).map((r) => r.verse);
    $('#retryWrongBtn').hidden = !wrongVerses.length;
    $('#retryWrongBtn').onclick = () => startGame(wrongVerses);
    $('#progressFill').style.width = '100%';
    show('result');
  }

  $('#retryBtn').addEventListener('click', () => startGame(game.source));
  $('#homeBtn').addEventListener('click', renderHome);

  // ---------- 구절 보기 ----------
  let browseCat = 'all';
  const browseChips = $('#browseChips');

  function renderBrowse() {
    setChips(browseChips, 'cat', browseCat);
    const list = $('#browseList');
    list.textContent = '';
    for (const v of VERSES) {
      if (browseCat !== 'all' && v.cat !== browseCat) continue;
      const card = document.createElement('div');
      card.className = 'vcard';
      card.innerHTML = '<div class="head"><b></b><span class="tag"></span></div><p></p>';
      card.querySelector('b').textContent = v.ref;
      card.querySelector('.tag').textContent = v.cat;
      card.querySelector('p').textContent = v.text;
      card.addEventListener('click', () => card.classList.toggle('open'));
      list.append(card);
    }
    show('browse');
  }

  browseChips.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    browseCat = b.dataset.cat; renderBrowse();
  });
  $('#hideToggle').addEventListener('change', (e) => {
    $('#browseList').classList.toggle('hide-text', e.target.checked);
    for (const c of document.querySelectorAll('.vcard.open')) c.classList.remove('open');
  });
  $('#browseBack').addEventListener('click', renderHome);

  renderHome();
})();
