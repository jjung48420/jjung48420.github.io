'use strict';

// ============================================================
//  Kingdom Codex: every tower with its levels and branches, every enemy, and the game's keywords.
//  Also wires up the English / Korean switch. Loaded after game.js and uses its data and drawing.
// ============================================================
const guide = { tab: 'towers', tower: 'arrow', from: 'menu', scrollY: 0 };
const guideBody = $('guideBody'), guideTabs = $('guideTabs');

const ENEMY_ORDER = ['grunt', 'runner', 'tank', 'boss', 'shield', 'slime', 'slimeling', 'shaman', 'golem'];
const KEYWORDS = ['armor', 'pierce', 'slow', 'stun', 'dot', 'vuln', 'hex', 'knock', 'beacon', 'target', 'early', 'stars'];

function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}

// tab: 'towers' | 'enemies' | 'keywords'; tower: open on that tower's page
function openGuide(tab, tower) {
  if (!els.guide.hidden) return;
  guide.from = els.app.hidden ? 'menu' : 'app';
  guide.scrollY = window.scrollY;
  if (tab) guide.tab = tab;
  // In a game, open on the tower that's selected or about to be built
  const pick = tower || (guide.from === 'app' && state && ((state.selected && state.selected.type) || state.build));
  if (pick) { guide.tower = pick; if (!tab) guide.tab = 'towers'; }
  els.menu.hidden = true;
  els.app.hidden = true; // the game doesn't advance while its screen is hidden
  els.guide.hidden = false;
  renderGuide();
  window.scrollTo(0, 0);
}

function closeGuide() {
  els.guide.hidden = true;
  if (guide.from === 'app') { els.app.hidden = false; lastMeter = -Infinity; }
  else { els.menu.hidden = false; renderMenu(); }
  window.scrollTo(0, guide.scrollY);
}

function renderGuide() {
  for (const b of guideTabs.children) {
    const on = b.dataset.tab === guide.tab;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', on);
  }
  guideBody.innerHTML = '';
  if (guide.tab === 'towers') renderTowerTab();
  else if (guide.tab === 'enemies') renderEnemyTab();
  else renderKeywordTab();
}

// ---------- Towers ----------
const seals = list => (list.length ? `<div class="facts">${list.map(s => `<span class="seal">${s}</span>`).join('')}</div>` : '');

function renderTowerTab() {
  guideBody.append(el('p', 'codex-intro', T('guide.towersIntro')));
  const wrap = el('div', 'codex-towers');
  const index = el('nav', 'tower-index');
  const folio = el('article', 'folio');
  for (const type of Object.keys(TOWER_TYPES)) {
    const b = el('button', 'ti' + (type === guide.tower ? ' on' : ''));
    b.append(towerIcon(type, 64, 3));
    b.append(el('span', 'ti-name', towerName(type)), el('span', 'ti-lead'), el('span', 'ti-cost', TOWER_TYPES[type].cost));
    b.addEventListener('click', () => {
      guide.tower = type;
      for (const o of index.children) o.classList.toggle('on', o === b);
      renderFolio(folio, type);
      // On narrow screens the page sits under the index, so bring it into view
      if (folio.getBoundingClientRect().top < 0 || folio.getBoundingClientRect().top > window.innerHeight * 0.6) {
        folio.scrollIntoView({ block: 'start', behavior: 'smooth' });
      }
    });
    index.append(b);
  }
  wrap.append(index, folio);
  guideBody.append(wrap);
  renderFolio(folio, guide.tower);
}

function renderFolio(folio, type) {
  const d = TOWER_TYPES[type];
  const no = Object.keys(TOWER_TYPES).indexOf(type) + 1;
  const levels = [0, 1, 2, 3].map(l => ({
    head: T('info.level', { n: l + 1 }), level: l, spec: null,
    cost: l ? Math.round(d.cost * UPGRADE_COST[l - 1]) : d.cost,
  }));
  folio.innerHTML = `
    <header class="folio-head">
      <div class="folio-icon"></div>
      <div class="folio-title">
        <div class="kicker">№ ${no} · ${d.unlock ? T('guide.unlock', { n: d.unlock, map: mapName(d.unlock - 1) }) : T('guide.starting')}</div>
        <h3>${towerName(type)}</h3>
        <p class="folio-desc">${towerDesc(type)}</p>
        <div class="facts">
          <span class="fact"><i>${T('guide.cost')}</i><b class="gold">${d.cost}</b></span>
          <span class="fact"><i>${T('guide.key')}</i><kbd>${d.key.toUpperCase()}</kbd></span>
          ${statFlags(type, statsFor(type, 0, null)).map(f => `<span class="seal">${T('flag.' + f)}</span>`).join('')}
        </div>
      </div>
    </header>
    <h4 class="rubric">${T('guide.levels')}</h4>
    ${ledger(type, levels)}
    <h4 class="rubric">${T('guide.branches')}</h4>
    <div class="branches">${SPEC_KEYS.map(s => branchHTML(type, s)).join('')}</div>`;
  folio.querySelector('.folio-icon').append(towerIcon(type, 192, 3));
  for (const s of SPEC_KEYS) folio.querySelector(`.branch.spec-${s} .branch-icon`).append(towerIcon(type, 128, MAX_LEVEL, s));
}

// A table of stats across levels; rows in `mods` are the ones a branch changes
function ledger(type, cols, mods = new Set()) {
  const stats = cols.map(c => statsFor(type, c.level, c.spec));
  let rows = `<tr class="cost"><th>${T('guide.cost')}</th>${cols.map(c => `<td>${c.cost}</td>`).join('')}</tr>`;
  for (const [key, dec, suf, mul] of STAT_ROWS) {
    const vals = stats.map(s => s[key] || 0);
    if (vals.every(v => !v)) continue;
    if (COUNT_KEYS.has(key) && vals.every(v => v <= 1)) continue;
    rows += `<tr${mods.has(key) ? ' class="mod"' : ''}><th>${statLabel(type, key)}</th>`
      + vals.map(v => `<td>${v ? statValue(v, dec, suf, mul) : '–'}</td>`).join('') + '</tr>';
  }
  return `<table class="ledger"><thead><tr><th></th>${cols.map(c => `<th>${c.head}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
}

function branchHTML(type, s) {
  const d = TOWER_TYPES[type];
  const mods = new Set(d.specs[s].tiers.flatMap(t => Object.keys(t)).map(k => (k === 'chainAdd' ? 'chain' : k)));
  const tiers = [1, 2, 3].map(n => ({
    head: ROMAN[n - 1], level: CHOICE_LEVEL + n, spec: s, // just I, II, III so three columns fit
    cost: Math.round(d.cost * UPGRADE_COST[CHOICE_LEVEL + n - 1]),
  }));
  // Only the abilities this branch adds (not the ones the tower always has)
  const base = new Set(statFlags(type, statsFor(type, CHOICE_LEVEL, null)));
  const flags = statFlags(type, statsFor(type, MAX_LEVEL, s)).filter(f => !base.has(f));
  return `<section class="branch spec-${s}">
    <div class="branch-head"><div class="branch-icon"></div><div><h5>${specName(type, s)}</h5><p>${specDesc(type, s)}</p></div></div>
    ${ledger(type, tiers, mods)}
    ${seals(flags.map(f => T('flag.' + f)))}
  </section>`;
}

// ---------- Enemies ----------
function enemyTags(type) {
  const d = ENEMY_TYPES[type], tags = [];
  if (type === 'boss') tags.push('boss');
  if (d.shield) tags.push('shield');
  if (d.split) tags.push('split');
  if (d.heal) tags.push('heal');
  if (d.ccImmune) tags.push('cc');
  if (d.armor >= 3) tags.push('armored');
  if (d.speed >= 80) tags.push('fast');
  return tags;
}

function appearsText(type) {
  if (type === 'grunt') return T('appear.every');
  if (type === 'boss') return T('appear.boss');
  if (Object.values(ENEMY_TYPES).some(d => d.split === type)) return T('appear.split');
  const lands = MAPS.map((m, i) => ((m.foes || []).includes(type) ? i : -1)).filter(i => i >= 0);
  if (lands.length) return T('appear.lands', { a: lands[0] + 1, map: mapName(lands[0]), w: WAVE_FROM[type] });
  return T('appear.from', { w: WAVE_FROM[type] });
}

// The enemy drawn as it looks in game, scaled up so small ones stay readable
function enemyPlate(type, size = 120) {
  const def = ENEMY_TYPES[type];
  const c = document.createElement('canvas');
  const px = size * 2; // drawn at 2× for sharp edges
  c.width = c.height = px;
  const g = c.getContext('2d');
  const reach = def.shield ? 1.45 : 1; // the Shieldbearer's shield sticks out past its body
  const s = Math.min(3, Math.max(1.8, 40 / (def.r * reach))) * 2;
  g.setTransform(s, 0, 0, s, px / 2, px / 2);
  const e = {
    type, def, r: def.r, x: 0, y: 0, dir: 0, anim: 0.6, flash: 0, stunT: 0, vulnT: 0, hexT: 0,
    hp: 1, maxHp: 1, shieldHp: def.shield ? 1 : 0, maxShield: 1, armorNow: def.armor,
    poison: null, burn: null, frozen: false, healCd: 1, // the shaman's orb, half lit
  };
  drawEnemy(e, 0.3, g, false);
  return c;
}

function renderEnemyTab() {
  guideBody.append(el('p', 'codex-intro', T('guide.enemiesIntro')));
  const grid = el('div', 'bestiary');
  for (const type of ENEMY_ORDER) {
    const d = ENEMY_TYPES[type];
    const hp = d.shield ? `${d.hp} <small>+${Math.round(d.hp * d.shield)} ${T('tag.shield')}</small>` : d.hp;
    const stat = (key, v) => `<div><dt>${T('guide.' + key)}</dt><dd>${v}</dd></div>`;
    const card = el('article', 'beast', `
      <div class="plate"></div>
      <div class="beast-body">
        <h3>${enemyName(type)}</h3>
        ${seals(enemyTags(type).map(t => T('tag.' + t)))}
        <p class="beast-desc">${enemyDesc(type) || T('about.' + type)}</p>
        <dl class="beast-stats">
          ${stat('hp', hp)}${stat('speed', d.speed)}${stat('armor', d.armor)}${stat('lives', d.lives)}${stat('reward', d.reward)}
        </dl>
        <p class="appears"><b>${T('guide.appears')}</b> ${appearsText(type)}</p>
      </div>`);
    card.querySelector('.plate').append(enemyPlate(type));
    grid.append(card);
  }
  guideBody.append(grid);
}

// ---------- Keywords ----------
function renderKeywordTab() {
  guideBody.append(el('p', 'codex-intro', T('guide.keywordsIntro')));
  guideBody.append(el('dl', 'glossary',
    KEYWORDS.map(k => `<div><dt>${T('kw.' + k)}</dt><dd>${T('kw.' + k + '.d')}</dd></div>`).join('')));
}

guideTabs.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || b.dataset.tab === guide.tab) return;
  Sound.init(); Sound.play('click');
  guide.tab = b.dataset.tab;
  renderGuide();
});
$('guideBack').addEventListener('click', closeGuide);
$('btnGuideMenu').addEventListener('click', () => { Sound.init(); Sound.play('click'); openGuide(); });

// ============================================================
//  Language
// ============================================================
// Text written into the page itself (everything else is drawn by the code with T())
function applyStaticText() {
  document.documentElement.lang = LANG;
  for (const e of document.querySelectorAll('[data-i18n]')) e.textContent = T(e.dataset.i18n);
  for (const e of document.querySelectorAll('[data-i18n-html]')) e.innerHTML = T(e.dataset.i18nHtml);
  for (const e of document.querySelectorAll('[data-i18n-title]')) e.title = T(e.dataset.i18nTitle);
  for (const b of document.querySelectorAll('.lang-switch button')) {
    b.classList.toggle('on', b.dataset.lang === LANG);
    b.setAttribute('aria-pressed', b.dataset.lang === LANG);
  }
}

function setLanguage(lang) {
  if (lang === LANG || !LANGS.includes(lang)) return;
  LANG = lang;
  try { localStorage.setItem(LANG_KEY, lang); } catch (e) { /* storage unavailable */ }
  applyStaticText();
  if (!els.menu.hidden) renderMenu();
  if (!els.guide.hidden) renderGuide();
  if (state) { lastMeter = -Infinity; if (overlayRedraw) overlayRedraw(); }
}

for (const b of document.querySelectorAll('.lang-switch button')) {
  b.addEventListener('click', () => { Sound.init(); Sound.play('click'); setLanguage(b.dataset.lang); });
}
applyStaticText();
