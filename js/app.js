// Garden Defence Lab: the screens. Plan a garden as a little program, run the experiment, then
// scrub through the recorded battle to see what happened and why. All game rules live in
// engine.js; this file only edits programs, runs the engine and shows its record.

import { INVADERS, INVADER_ORDER, MODES, PLANTS, PLANT_ORDER, TICK_MS, formatTime, formatTimePrecise } from './data.js';
import { CHAPTERS, LEVELS, levelById } from './levels.js';
import { METRICS, OPS, activeRows, allowedBlocks, buildSchedule, passed, plantCounts, simulateAll, trialCount, validateProgram } from './engine.js';
import { Lawn, iconCanvas } from './lawn.js';
import { drawInvader } from './art.js';
import * as P from './program.js';
import { attachFlat, blockText, conditionText, cursorText, eventText, firstDifference, nextQuestion, observations, opWords, programCode } from './explain.js';
import * as sound from './sound.js';
import { BattleSounds } from './cues.js';

const STORE = 'garden-defence-lab:v1';
const SPEEDS = [0.5, 1, 2, 4, 10];
const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---- saved state ------------------------------------------------------------------------------

let store = load();

function load() {
  let d = null;
  try {
    d = JSON.parse(localStorage.getItem(STORE));
  } catch (e) {
    d = null;
  }
  d = d && typeof d === 'object' ? d : {};
  return {
    eink: /[?&]eink(=1)?\b/.test(location.search) ? true : /[?&]colou?r\b/.test(location.search) ? false : typeof d.eink === 'boolean' ? d.eink : false,
    levels: d.levels && typeof d.levels === 'object' ? d.levels : {},
    notebook: d.notebook && typeof d.notebook === 'object' ? d.notebook : {},
    seenHelp: !!d.seenHelp,
    music: d.music !== false,
    sfx: d.sfx !== false,
  };
}

function save() {
  try {
    localStorage.setItem(STORE, JSON.stringify(store));
  } catch (e) {
    // storage full or blocked: the game still works, it just forgets
  }
}

function levelState(id) {
  if (!store.levels[id]) store.levels[id] = { plans: {}, active: 'A', solved: false, tries: 0, seenIntro: false };
  const st = store.levels[id];
  if (!st.plans.A) st.plans.A = P.fromStarter(levelById(id).starter);
  return st;
}

// ---- what is on screen ------------------------------------------------------------------------

let level = null;
let mode = 'plan'; // 'plan' or 'watch'
let pick = null; // the plant chosen in the palette
let selected = null; // the selected block id
let branchTarget = null; // { owner, branch } when "add here" in an IF was tapped
let codeView = false;
let moving = null; // block id waiting for a tile tap to move to
let hover = null;
let drag = null;
let prediction = null;
let runs = null;
let runProgram = null;
let trial = 0;
let shownResult = false;
let inspect = null;
const player = { time: 0, playing: false, speed: 2, dir: 1, last: 0, stepAcc: 0 };
let lawn = null;
let compareState = null;
let dirty = true;
let lastWatchTick = -1;
let firstSolve = false;
const cues = new BattleSounds();

const plan = () => levelState(level.id).plans[levelState(level.id).active];
const planKey = () => levelState(level.id).active;
const run = () => (runs ? runs[trial] : null);
const endMs = () => (run() ? run().endTick * TICK_MS : 0);

// ---- boot --------------------------------------------------------------------------------------

function boot() {
  document.body.classList.toggle('eink', store.eink);
  lawn = new Lawn($('#lawn'));
  sound.install();
  bindSound();
  bindHome();
  bindGame();
  bindModal();
  window.addEventListener('resize', () => {
    dirty = true;
    if (level) layout();
    if (compareState) layoutCompare();
  });
  document.addEventListener('keydown', onKey);
  showHome();
  syncSound();
  requestAnimationFrame(loop);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}

// ---- sound --------------------------------------------------------------------------------------

// Cheerful music on the list of experiments, calm music while planning or comparing, a march
// while a battle plays.
function screenMusic() {
  if (compareState) return 'planning';
  if (!level) return 'garden';
  return mode === 'watch' ? 'battle' : 'planning';
}

function syncSound() {
  sound.setPrefs(store.music, store.sfx);
  sound.music(screenMusic());
  renderSoundButtons();
}

function speakerIcon(on) {
  return (
    '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor"/>' +
    (on
      ? '<path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'
      : '<path d="M15.5 9.5l5 5M20.5 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>') +
    '</svg>'
  );
}

function renderSoundButtons() {
  for (const [id, on] of [['#pref-music', store.music], ['#pref-sfx', store.sfx]]) {
    const el = $(id);
    if (!el) continue;
    el.classList.toggle('on', on);
    el.setAttribute('aria-pressed', String(on));
  }
  const on = store.music || store.sfx;
  const b = $('#btn-sound');
  if (!b) return;
  b.innerHTML = speakerIcon(on);
  b.setAttribute('aria-pressed', String(on));
  b.setAttribute('aria-label', on ? 'Sound is on. Tap to turn music and sounds off.' : 'Sound is off. Tap to turn music and sounds on.');
  b.title = on ? 'Sound off' : 'Sound on';
}

// One stretch of the battle has just played: let it be heard.
function battleSounds(fromMs, toMs) {
  const r = run();
  if (!r || !store.sfx) return;
  for (const c of cues.between(r.events, fromMs, toMs, player.speed, performance.now())) sound.sfx(c.name, Object.assign({ delay: c.delay }, c.opts));
}

// The sound each plain button makes. The first match wins; null means the button's own code
// picks its sound (planting, block buttons, Run, the sound switches, seeking).
const CLICK_SFX = [
  ['#pref-music, #pref-sfx, #btn-sound, [data-foot="run"], #prog-list', null],
  ['[data-level]', 'whoosh'],
  ['#btn-home, #cmp-close, [data-foot="edit"], .close-insp', 'back'],
  ['#btn-help, #btn-brief, #btn-notebook, [data-foot="result"]', 'page'],
  ['#btn-compare, [data-trial], [data-cseek], [data-seek]', 'whoosh'],
  ['#screen-colour, #screen-eink, #plan-tabs, #btn-code, [data-ctrial]', 'tick'],
  ['#palette [data-plant]', 'pick'],
  ['[data-predict], [data-load]', 'select'],
  ['[data-t="play"], [data-ct="play"]', 'tap'],
  ['[data-t="speed"], [data-t="dir"], [data-ct]', 'tick'],
  ['[data-tip]', 'chime'],
  ['.modal-buttons .primary', 'select'],
  ['.modal-buttons button', 'tap'],
  ['.modal-body button', 'tick'],
];

function bindSound() {
  // (a page cached before sound existed has none of these buttons)
  const on = (id, fn) => $(id) && $(id).addEventListener('click', fn);
  on('#pref-music', () => {
    store.music = !store.music;
    save();
    syncSound();
  });
  on('#pref-sfx', () => {
    store.sfx = !store.sfx;
    save();
    syncSound();
    sound.sfx('select');
  });
  on('#btn-sound', () => {
    const both = !(store.music || store.sfx);
    store.music = both;
    store.sfx = both;
    save();
    syncSound();
    sound.sfx('select');
  });
  document.addEventListener(
    'click',
    (e) => {
      if (!e.target.closest) return;
      for (const [sel, name] of CLICK_SFX) {
        if (!e.target.closest(sel)) continue;
        if (name) sound.sfx(name);
        return;
      }
    },
    true,
  );
}

// ---- home --------------------------------------------------------------------------------------

function showHome() {
  level = null;
  stopPlaying();
  $('#game').hidden = true;
  $('#compare').hidden = true;
  $('#home').hidden = false;
  compareState = null;
  const solved = LEVELS.filter((l) => store.levels[l.id] && store.levels[l.id].solved).length;
  $('#home-progress').textContent = solved ? solved + ' of ' + LEVELS.length + ' experiments solved' : LEVELS.length + ' experiments';
  $('#screen-colour').classList.toggle('on', !store.eink);
  $('#screen-eink').classList.toggle('on', store.eink);
  sound.music(screenMusic());
  const list = $('#chapters');
  list.innerHTML = '';
  for (const ch of CHAPTERS) {
    const sec = document.createElement('section');
    sec.className = 'chapter';
    sec.innerHTML = '<h2><span class="ch-num">Part ' + ch.num + '</span> ' + esc(ch.title) + '</h2><p class="ch-blurb">' + esc(ch.blurb) + '</p><div class="cards"></div>';
    const cards = $('.cards', sec);
    for (const l of LEVELS.filter((x) => x.chapter === ch.num)) {
      const st = store.levels[l.id];
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'level-card' + (st && st.solved ? ' solved' : '');
      b.dataset.level = l.id;
      const invs = Array.from(new Set(l.waves.flatMap((w) => w.spawns.map((s) => s.type))));
      b.innerHTML =
        '<span class="lc-top"><span class="lc-num">' + l.num + '</span><span class="lc-title">' + esc(l.title) + '</span>' +
        (st && st.solved ? '<span class="lc-tick" aria-label="solved">✓</span>' : st && st.tries ? '<span class="lc-tries">' + st.tries + ' tries</span>' : '') +
        '</span><span class="lc-q">' + esc(l.question) + '</span><span class="lc-icons"></span>' +
        (l.trials > 1 ? '<span class="lc-trials">' + l.trials + ' battles</span>' : '');
      const icons = $('.lc-icons', b);
      for (const p of l.plants) icons.appendChild(iconCanvas('plant', p, 30, store.eink));
      icons.appendChild(Object.assign(document.createElement('span'), { className: 'lc-vs', textContent: 'vs' }));
      for (const v of invs) icons.appendChild(iconCanvas('invader', v, 30, store.eink));
      cards.appendChild(b);
    }
    list.appendChild(sec);
  }
  if (!store.seenHelp) {
    store.seenHelp = true;
    save();
    showHelp();
  }
}

function bindHome() {
  $('#chapters').addEventListener('click', (e) => {
    const b = e.target.closest('[data-level]');
    if (b) openLevel(b.dataset.level);
  });
  $('#screen-colour').addEventListener('click', () => setEink(false));
  $('#screen-eink').addEventListener('click', () => setEink(true));
  $('#btn-help').addEventListener('click', showHelp);
}

function setEink(on) {
  store.eink = on;
  save();
  document.body.classList.toggle('eink', on);
  dirty = true;
  if (level) {
    renderPalette();
    renderProgram();
    layout();
  } else showHome();
}

// ---- opening a level ----------------------------------------------------------------------------

function openLevel(id) {
  level = levelById(id);
  const st = levelState(id);
  $('#home').hidden = true;
  $('#game').hidden = false;
  mode = 'plan';
  pick = level.plants.find((p) => p === 'spitter') || level.plants[0];
  selected = null;
  branchTarget = null;
  moving = null;
  prediction = null;
  runs = null;
  inspect = null;
  codeView = false;
  $('#lvl-num').textContent = level.num;
  $('#lvl-name').textContent = level.title;
  $('#lvl-mode').textContent = MODES[level.mode].name;
  save();
  renderAll();
  if (!st.seenIntro) {
    st.seenIntro = true;
    save();
    showBriefing();
  }
}

function renderAll() {
  sound.music(screenMusic());
  $('#game').dataset.mode = mode;
  $('#plan-tools').hidden = mode !== 'plan';
  $('#watch-tools').hidden = mode !== 'watch';
  renderTabs();
  renderPalette();
  renderWavePlan();
  renderProgram();
  renderFoot();
  layout();
  dirty = true;
}

function renderTabs() {
  const st = levelState(level.id);
  for (const b of $$('#plan-tabs button')) {
    const k = b.dataset.plan;
    b.classList.toggle('on', st.active === k);
    b.classList.toggle('empty', !st.plans[k]);
    b.textContent = 'Plan ' + k + (st.plans[k] ? '' : ' +');
  }
  $('#btn-compare').hidden = !(st.plans.A && st.plans.B);
}

function layout() {
  const wrap = $('#lawn-wrap');
  const r = wrap.getBoundingClientRect();
  lawn.layout(Math.max(200, r.width), Math.max(120, r.height));
  if (mode === 'plan') renderWavePlan();
  dirty = true;
}

// ---- the palette --------------------------------------------------------------------------------

function renderPalette() {
  const box = $('#palette');
  box.innerHTML = '';
  const used = plantCounts(plan());
  const limits = level.limits || {};
  for (const id of level.plants) {
    const d = PLANTS[id];
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'seed' + (pick === id ? ' on' : '');
    b.dataset.plant = id;
    b.appendChild(iconCanvas('plant', id, 46, store.eink));
    const left = limits[id] !== undefined ? '<span class="seed-left">' + Math.max(0, limits[id] - (used[id] || 0)) + ' left</span>' : '';
    b.insertAdjacentHTML('beforeend', '<span class="seed-name">' + esc(d.name) + '</span><span class="seed-cost">' + d.cost + ' sun</span>' + left);
    b.title = d.blurb;
    box.appendChild(b);
  }
  const info = $('#seed-info');
  info.innerHTML = pick ? '<b>' + esc(PLANTS[pick].name) + '</b> · ' + esc(PLANTS[pick].role) + ' · ' + esc(PLANTS[pick].blurb) : 'Pick a plant, then tap the lawn.';
}

// ---- the wave plan (who comes, when, and along which row) ---------------------------------------

function renderWavePlan() {
  const c = $('#waveplan');
  if (!c || !level) return;
  const box = c.parentElement.getBoundingClientRect();
  const W = Math.max(240, Math.floor(box.width));
  const H = Math.max(110, Math.min(170, Math.floor(box.height || 140)));
  const dpr = Math.min(2.5, window.devicePixelRatio || 1);
  c.width = W * dpr;
  c.height = H * dpr;
  c.style.width = W + 'px';
  c.style.height = H + 'px';
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  const mono = store.eink;
  g.fillStyle = mono ? '#fff' : '#f6f8ef';
  g.fillRect(0, 0, W, H);
  const left = 34;
  const top = 18;
  const rowH = (H - top - 16) / 5;
  const spawns = [];
  level.waves.forEach((w, wi) => w.spawns.forEach((s) => spawns.push({ t: w.startMs + (s.offsetMs || 0), row: s.row, type: s.type, wave: wi })));
  const lastT = Math.max(...spawns.map((s) => s.t)) + 10000;
  const span = Math.ceil(lastT / 30000) * 30000;
  const X = (t) => left + (t / span) * (W - left - 12);
  g.font = '600 11px system-ui, sans-serif';
  g.textBaseline = 'middle';
  const rows = activeRows(level);
  for (let r = 0; r < 5; r++) {
    const y = top + r * rowH + rowH / 2;
    g.fillStyle = mono ? '#000' : rows.indexOf(r) >= 0 ? '#3c5a2c' : '#b0a090';
    g.textAlign = 'right';
    g.fillText('Row ' + (r + 1), left - 4, y);
    g.strokeStyle = mono ? '#999' : '#dfe6d2';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(left, y);
    g.lineTo(W - 8, y);
    g.stroke();
  }
  g.textAlign = 'center';
  for (let t = 0; t <= span; t += 30000) {
    g.fillStyle = mono ? '#000' : '#7a8a6a';
    g.textAlign = t === 0 ? 'left' : t === span ? 'right' : 'center';
    g.fillText(formatTime(t), X(t), H - 7);
    g.strokeStyle = mono ? '#ccc' : '#e6ebdc';
    g.beginPath();
    g.moveTo(X(t), top - 2);
    g.lineTo(X(t), H - 15);
    g.stroke();
  }
  level.waves.forEach((w) => {
    g.fillStyle = mono ? '#000' : '#9a6b12';
    g.textAlign = 'left';
    g.font = '700 11px system-ui, sans-serif';
    g.fillText(w.label || '', X(w.startMs) + 2, 8);
  });
  const size = Math.min(rowH * 1.25, 30);
  for (const s of spawns) {
    const rowsFor = typeof s.row === 'object' ? s.row.pick : [s.row];
    for (const r of rowsFor) {
      const y = top + r * rowH + rowH / 2;
      drawInvader(g, s.type, X(s.t) + size * 0.1, y, size, { still: true, mono, alpha: rowsFor.length > 1 ? 0.45 : 1 });
      if (rowsFor.length > 1) {
        g.fillStyle = mono ? '#000' : '#7b3fa0';
        g.font = '800 13px system-ui, sans-serif';
        g.textAlign = 'center';
        g.fillText('?', X(s.t) + size * 0.1, y - size * 0.45);
      }
    }
  }
}

// ---- the program panel -------------------------------------------------------------------------

function blockClass(ins) {
  return { plant: 'b-plant', wait: 'b-wait', waitUntil: 'b-until', if: 'b-if' }[ins.type];
}

function renderProgram() {
  const box = $('#prog-list');
  const prog = mode === 'watch' && runProgram ? runProgram : plan();
  const errs = mode === 'plan' ? validateProgram(prog, level) : [];
  const errIds = new Set(errs.map((e) => e.id));
  $('#prog-title').textContent = mode === 'watch' ? 'Program debugger' : 'My program · Plan ' + planKey();
  $('#btn-code').textContent = codeView ? 'Blocks' : 'Code';
  const add = $('#prog-add');
  const blocks = allowedBlocks(level);
  add.hidden = mode !== 'plan' || blocks.length === 1;
  for (const b of $$('button', add)) b.hidden = blocks.indexOf(b.dataset.add) < 0;
  if (codeView) {
    const lines = programCode(prog);
    box.innerHTML = '<pre class="code">' + lines.map((l) => '<span class="code-line" data-line="' + esc(l.id || '') + '">' + esc(l.text) + '</span>').join('\n') + '</pre>';
    if (mode === 'watch') updateDebugger(true);
    return;
  }
  let n = 0;
  const statusOf = mode === 'watch' ? statusMap() : null;
  const html = (list, depth, owner, branch) => {
    let out = '';
    for (const ins of list) {
      n++;
      const id = ins.id;
      const sel = mode === 'plan' && selected === id;
      out += '<div class="blk ' + blockClass(ins) + (sel ? ' sel' : '') + (errIds.has(id) ? ' err' : '') + '" data-id="' + id + '">';
      out += '<div class="blk-row"><span class="blk-n">' + n + '</span>';
      if (ins.type === 'plant') {
        out += '<span class="blk-icon" data-icon="' + ins.plant + '"></span><span class="blk-text"><b>' + esc(PLANTS[ins.plant].name) + '</b><span class="blk-pos">row ' + (ins.row + 1) + ', col ' + (ins.col + 1) + '</span></span><span class="blk-cost">' + PLANTS[ins.plant].cost + '</span>';
      } else if (ins.type === 'wait') {
        out += '<span class="kw">WAIT</span><span class="blk-text">' + ins.seconds + ' seconds</span>';
      } else if (ins.type === 'waitUntil') {
        out += '<span class="kw">WAIT UNTIL</span><span class="blk-text cond" data-cond="' + id + '">' + esc(conditionText(ins.cond)) + '</span>';
      } else if (ins.type === 'if') {
        out += '<span class="kw">IF</span><span class="blk-text cond" data-cond="' + id + '">' + esc(conditionText(ins.cond)) + '</span>';
      }
      out += '<span class="blk-status" data-status="' + id + '"></span></div>';
      if (sel) out += actionsFor(ins);
      if (ins.type === 'if') {
        for (const br of ['then', 'else']) {
          const isTarget = mode === 'plan' && branchTarget && branchTarget.owner === id && branchTarget.branch === br;
          out += '<div class="branch b-' + br + '" data-branch-of="' + id + '" data-branch="' + br + '"><div class="branch-label">' + (br === 'then' ? 'THEN' : 'ELSE') + '</div>';
          out += html(ins[br] || [], depth + 1, id, br);
          if (mode === 'plan') out += '<button type="button" class="add-here' + (isTarget ? ' on' : '') + '" data-owner="' + id + '" data-branch="' + br + '">' + (isTarget ? 'New blocks go here' : '+ add here') + '</button>';
          out += '</div>';
        }
      }
      out += '</div>';
    }
    return out;
  };
  let body = html(prog.instructions, 0, null, null);
  if (!prog.instructions.length)
    body = '<p class="empty-prog">' + (mode === 'plan' ? 'Your program is empty. Pick a plant below the lawn, then tap a tile to add a PLANT block.' : 'No blocks.') + '</p>';
  if (mode === 'plan' && (branchTarget || selected)) body += '<button type="button" class="add-here main" data-owner="" data-branch="">Add new blocks at the end</button>';
  if (errs.length && mode === 'plan') body += '<div class="errors">' + errs.map((e) => '<p>⚠ ' + esc(e.msg) + '</p>').join('') + '</div>';
  box.innerHTML = body;
  for (const el of $$('.blk-icon', box)) el.appendChild(iconCanvas('plant', el.dataset.icon, 30, store.eink));
  if (statusOf) updateDebugger(true);
  if (mode === 'plan' && selected) {
    const el = $('.blk.sel', box);
    if (el) el.scrollIntoView({ block: 'nearest' });
  }
}

function actionsFor(ins) {
  let a = '<div class="blk-actions">';
  a += '<button type="button" data-act="up" aria-label="Move up">▲</button><button type="button" data-act="down" aria-label="Move down">▼</button>';
  a += '<button type="button" data-act="copy">Copy</button>';
  if (ins.type === 'plant') {
    a += '<button type="button" data-act="move"' + (moving === ins.id ? ' class="on"' : '') + '>' + (moving === ins.id ? 'Tap a tile…' : 'Move') + '</button>';
    if (level.mode === 'program')
      a += '<button type="button" data-act="failure" title="What to do if the tile is blocked">If blocked: ' + (ins.failure === 'skip' ? 'skip' : 'wait') + '</button>';
  }
  if (ins.type === 'wait') a += '<button type="button" data-act="less">−5 s</button><button type="button" data-act="more">+5 s</button>';
  if (ins.type === 'waitUntil' || ins.type === 'if') a += '<button type="button" data-act="cond">Change condition</button>';
  a += '<button type="button" data-act="delete" class="danger">Delete</button></div>';
  return a;
}

function renderFoot() {
  const foot = $('#prog-foot');
  if (mode === 'watch') {
    foot.innerHTML =
      '<div class="foot-row"><button type="button" class="big" data-foot="edit">✎ Change the plan</button><button type="button" class="big" data-foot="result">Result</button></div>';
    return;
  }
  const prog = plan();
  let cost = 0;
  P.numbered(prog).forEach((x) => {
    if (x.ins.type === 'plant') cost += PLANTS[x.ins.plant].cost;
  });
  let money = '';
  if (level.mode === 'formation') {
    const over = cost > level.initialSun;
    money = '<p class="money' + (over ? ' over' : '') + '">Budget: <b>' + cost + '</b> of ' + level.initialSun + ' sun used' + (over ? ' (too much: the last plants will be skipped)' : '') + '</p>';
  } else {
    money = '<p class="money">Plan costs <b>' + cost + '</b> sun. You start with ' + level.initialSun + (level.passiveSun ? ' and get 25 every 10 s' : '') + '.</p>';
  }
  const n = trialCount(level);
  foot.innerHTML =
    money +
    '<div class="predict"><span>Predict first: will the garden be safe?</span><span class="seg">' +
    ['yes', 'no', 'unsure']
      .map((k) => '<button type="button" data-predict="' + k + '" class="' + (prediction === k ? 'on' : '') + '">' + { yes: 'Yes', no: 'No', unsure: 'Not sure' }[k] + '</button>')
      .join('') +
    '</span></div>' +
    '<button type="button" class="run" data-foot="run">▶ Run the experiment' + (n > 1 ? ' (' + n + ' battles)' : '') + '</button>';
}

// ---- watching: status of every block at the current moment -----------------------------------------

function statusMap() {
  const r = run();
  if (!r) return {};
  if (r._status) return r._status;
  const m = {};
  for (const e of r.events) {
    if (e.kind === 'plant') m[e.instr] = { kind: 'done', tick: e.tick, text: 'planted at ' + formatTime(e.tick * TICK_MS) };
    else if (e.kind === 'skip') m[e.instr] = { kind: 'skip', tick: e.tick, text: 'skipped' };
    else if (e.kind === 'if') m[e.instr] = { kind: 'done', tick: e.tick, branch: e.branch, text: (e.branch === 'then' ? 'THEN' : 'ELSE') + ' at ' + formatTime(e.tick * TICK_MS) };
    else if (e.kind === 'until') m[e.instr] = { kind: 'done', tick: e.tick, text: 'true at ' + formatTime(e.tick * TICK_MS) };
  }
  for (const [id, st] of Object.entries(r.instr)) if (!m[id] && st.status === 'done') m[id] = { kind: 'done', tick: st.tick, text: 'done at ' + formatTime(st.tick * TICK_MS) };
  r._status = m;
  return m;
}

function untakenAt(tick) {
  const r = run();
  const skip = new Set();
  if (!r || !runProgram) return skip;
  const st = statusMap();
  const mark = (list) => list.forEach((ins) => {
    skip.add(ins.id);
    if (ins.type === 'if') {
      mark(ins.then || []);
      mark(ins.else || []);
    }
  });
  const look = (list) =>
    list.forEach((ins) => {
      if (ins.type !== 'if') return;
      const s = st[ins.id];
      if (s && s.tick <= tick) mark(ins[s.branch === 'then' ? 'else' : 'then'] || []);
      look(ins.then || []);
      look(ins.else || []);
    });
  look(runProgram.instructions);
  return skip;
}

function updateDebugger(force) {
  const r = run();
  if (!r) return;
  const tick = Math.min(r.snapshots.length - 1, Math.floor(player.time / TICK_MS));
  if (!force && tick === lastWatchTick) return;
  lastWatchTick = tick;
  const snap = r.snapshots[tick];
  const cur = r.cursors[tick];
  const st = statusMap();
  const untaken = untakenAt(tick);
  for (const el of $$('#prog-list [data-status]')) {
    const id = el.dataset.status;
    const blk = el.closest('.blk');
    const s = st[id];
    let cls = 'queued';
    let text = '';
    if (untaken.has(id)) {
      cls = 'untaken';
      text = 'not taken';
    } else if (s && s.tick <= tick) {
      cls = s.kind === 'skip' ? 'skipped' : 'done';
      text = s.text;
    } else if (cur && cur.id === id) {
      cls = 'now';
      text = 'now';
    }
    el.textContent = text;
    blk.dataset.state = cls;
  }
  for (const el of $$('#prog-list .code-line')) {
    const id = el.dataset.line;
    const s = st[id];
    el.className = 'code-line' + (cur && cur.id === id ? ' now' : s && s.tick <= tick ? ' done' : untaken.has(id) ? ' untaken' : '');
  }
  const nowBox = $('#now-box');
  const why = cursorText(cur, snap, tick, r);
  let text;
  if (cur) {
    const f = P.find(runProgram, cur.id);
    const n = f ? P.numbered(runProgram).find((x) => x.ins.id === cur.id).n : '?';
    text = '<b>Block ' + n + ':</b> ' + esc(f ? blockText(f.ins) : '') + '<br><span class="why">' + esc(why || '') + '</span>';
    if (f && (f.ins.type === 'waitUntil' || f.ins.type === 'if')) text += '<br><span class="why">' + esc(conditionNow(f.ins.cond, snap, tick, r)) + '</span>';
  } else {
    const done = tick >= r.snapshots.length - 1 || Object.keys(st).length;
    text = done ? '<span class="why">The program has finished. The battle carries on.</span>' : '';
    if (r.errors.length) text = '<span class="why">The program has a problem and did not run: ' + esc(r.errors[0].msg) + '</span>';
  }
  nowBox.innerHTML = text;
  const nowEl = $('#prog-list .blk[data-state="now"]');
  if (nowEl && player.playing) nowEl.scrollIntoView({ block: 'nearest' });
  renderLog(tick);
}

// What the condition's numbers are right now, e.g. "now: sun 75".
function conditionNow(c, snap, tick, r) {
  const parts = [];
  const visit = (x) => {
    if (x.type === 'and' || x.type === 'or') x.conditions.forEach(visit);
    else if (x.type === 'not') visit(x.condition);
    else if (x.type === 'compare') {
      if (x.m === 'sun') parts.push('sun ' + snap.sun);
      else if (x.m === 'time') parts.push('time ' + formatTime(tick * TICK_MS));
      else if (x.m === 'row') parts.push((x.inv && x.inv !== 'any' ? INVADERS[x.inv].plural : 'invaders') + ' in row ' + (x.row + 1) + ': ' + snap.I.filter((v) => v[2] === x.row && v[3] <= 9.2 && (!x.inv || x.inv === 'any' || INVADER_ORDER[v[1]] === x.inv)).length);
      else if (x.m === 'lawn') parts.push('on the lawn: ' + snap.I.filter((v) => v[3] <= 9.2 && (!x.inv || x.inv === 'any' || INVADER_ORDER[v[1]] === x.inv)).length);
      else if (x.m === 'defeated') parts.push('defeated: ' + r.events.filter((e) => e.kind === 'defeat' && e.tick <= tick).length);
    }
  };
  visit(c);
  return parts.length ? 'Now: ' + parts.join(', ') : '';
}

function renderLog(tick) {
  const r = run();
  const box = $('#event-log');
  const shown = r.events.filter((e) => e.tick <= tick && ['plant', 'lost', 'defeat', 'wave', 'boom', 'breach', 'win', 'if', 'until', 'skip', 'armed', 'timeout'].includes(e.kind));
  const last = shown.slice(-7).reverse();
  box.innerHTML = last.map((e) => '<li class="ev-' + e.kind + '">' + esc(eventText(e)) + '</li>').join('') || '<li>Nothing yet.</li>';
}

function renderStatus() {
  const r = run();
  if (!r) return;
  const tick = Math.min(r.snapshots.length - 1, Math.floor(player.time / TICK_MS));
  const snap = r.snapshots[tick];
  const waves = r.events.filter((e) => e.kind === 'wave' && e.tick <= tick);
  const w = waves.length ? waves[waves.length - 1] : null;
  $('#st-time').textContent = formatTimePrecise(player.time);
  $('#st-sun').textContent = snap.sun;
  $('#st-wave').textContent = w ? (w.label || 'Wave ' + (w.wave + 1)) + ' (' + (w.wave + 1) + ' of ' + level.waves.length + ')' : 'Waiting for the first wave';
  $('#btn-play').textContent = player.playing ? '❚❚' : '▶';
  $('#btn-play').setAttribute('aria-label', player.playing ? 'Pause' : 'Play');
  $('#btn-speed').textContent = (player.dir < 0 ? '◀ ' : '') + player.speed + '×';
  const k = endMs() ? player.time / endMs() : 0;
  $('#scrub-fill').style.width = k * 100 + '%';
  $('#scrub-knob').style.left = k * 100 + '%';
}

// ---- running an experiment --------------------------------------------------------------------------

function runExperiment() {
  const prog = plan();
  const errs = validateProgram(prog, level);
  if (errs.length) {
    sound.sfx('nope');
    toast(errs[0].msg);
    return;
  }
  if (!P.numbered(prog).length) {
    sound.sfx('nope');
    toast('Add some plants first: pick one below the lawn, then tap a tile.');
    return;
  }
  runProgram = P.clone(prog);
  runs = simulateAll(level, runProgram).map((r) => attachFlat(r, runProgram));
  const st = levelState(level.id);
  st.tries++;
  const win = passed(runs);
  firstSolve = win && !st.solved;
  if (win) st.solved = true;
  const book = store.notebook[level.id] || (store.notebook[level.id] = []);
  book.unshift({
    at: Date.now(),
    plan: planKey(),
    program: P.clone(runProgram),
    prediction,
    outcomes: runs.map((r) => r.outcome),
    defeated: runs.map((r) => r.totals.defeated),
    invaders: runs[0].totals.invaders,
    sun: runs.map((r) => r.totals.sunCollected),
  });
  if (book.length > 40) book.length = 40;
  save();
  trial = win ? 0 : Math.max(0, runs.findIndex((r) => r.outcome !== 'win'));
  mode = 'watch';
  shownResult = false;
  inspect = null;
  player.time = 0;
  player.dir = 1;
  player.playing = !store.eink;
  if (store.eink) player.speed = 1;
  lastWatchTick = -1;
  sound.sfx('go');
  renderAll();
  renderTrials();
  renderMarkers();
  renderStatus();
  updateDebugger(true);
}

function renderTrials() {
  const box = $('#trials');
  if (!runs || runs.length < 2) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  box.innerHTML =
    '<span>Battles:</span>' +
    runs
      .map((r, i) => {
        const rows = Array.from(new Set(r.schedule.filter((s) => s.mystery).map((s) => s.row + 1)));
        return '<button type="button" data-trial="' + i + '" class="' + (i === trial ? 'on ' : '') + (r.outcome === 'win' ? 'won' : 'lost') + '">' + (i + 1) + ' ' + (r.outcome === 'win' ? '✓' : '✗') + '<small>mystery row' + (rows.length > 1 ? 's ' : ' ') + rows.join(', ') + '</small></button>';
      })
      .join('');
}

function renderMarkers() {
  const box = $('#scrub-marks');
  const r = run();
  box.innerHTML = '';
  if (!r) return;
  const end = Math.max(1, r.endTick);
  const keep = ['plant', 'lost', 'wave', 'boom', 'breach', 'win', 'defeat', 'if', 'until'];
  const frag = document.createDocumentFragment();
  for (const e of r.events) {
    if (keep.indexOf(e.kind) < 0) continue;
    const m = document.createElement('button');
    m.type = 'button';
    m.className = 'mark m-' + e.kind;
    m.style.left = (e.tick / end) * 100 + '%';
    m.dataset.tick = e.tick;
    m.title = eventText(e);
    m.setAttribute('aria-label', eventText(e));
    frag.appendChild(m);
  }
  box.appendChild(frag);
}

let lastStep = 0;

// quiet: a jump the game makes itself (a new battle, Watch again), not one the player asked for
function seek(ms, quiet) {
  const now = Date.now();
  if (!quiet && now - lastStep > 60) {
    sound.sfx('step');
    lastStep = now;
  }
  player.time = Math.max(0, Math.min(endMs(), ms));
  dirty = true;
  renderStatus();
  updateDebugger();
  if (inspect) renderInspector();
}

function stopPlaying() {
  player.playing = false;
}

// ---- results ------------------------------------------------------------------------------------

function showResult() {
  stopPlaying();
  const win = passed(runs);
  if (!shownResult) sound.stinger(win ? (firstSolve ? 'solved' : 'win') : 'lose');
  shownResult = true;
  const r = run();
  const lost = runs.filter((x) => x.outcome !== 'win').length;
  let head;
  if (win) head = runs.length > 1 ? 'All ' + runs.length + ' battles won!' : 'The garden is safe!';
  else head = runs.length > 1 ? 'Won ' + (runs.length - lost) + ' of ' + runs.length + ' battles' : r.outcome === 'timeout' ? 'Time ran out' : 'The invaders got through';
  let predict = '';
  if (prediction && prediction !== 'unsure') {
    const right = (prediction === 'yes') === win;
    predict = '<p class="predicted ' + (right ? 'right' : 'wrong') + '">You predicted <b>' + (prediction === 'yes' ? 'safe' : 'not safe') + '</b>. ' + (right ? 'Your prediction was right!' : 'A surprise! What did you not expect?') + '</p>';
  }
  const obs = observations(r)
    .map((o) => '<li><button type="button" class="link" data-seek="' + o.tick + '">' + formatTime(o.tick * TICK_MS) + '</button> ' + esc(o.text) + '</li>')
    .join('');
  const stats = [
    ['Invaders defeated', r.totals.defeated + ' of ' + r.totals.invaders],
    ['Plants planted', r.totals.plantsPlaced],
    ['Plants lost', r.totals.plantsLost],
    ['Sun collected', r.totals.sunCollected],
    ['Battle time', formatTime(r.endTick * TICK_MS)],
  ];
  const st = levelState(level.id);
  const nextLevel = LEVELS.find((l) => l.num === level.num + 1);
  openModal(
    '<div class="result ' + (win ? 'win' : 'lose') + '">' +
      '<h2>' + esc(head) + '</h2>' +
      (runs.length > 1 ? '<p class="sub">Showing battle ' + (trial + 1) + '. ' + (win ? '' : 'Every battle must be won to solve this experiment.') + '</p>' : '') +
      predict +
      '<table class="stats">' + stats.map((s) => '<tr><td>' + s[0] + '</td><td><b>' + s[1] + '</b></td></tr>').join('') + '</table>' +
      '<h3>What happened</h3><ul class="obs">' + obs + '</ul>' +
      '<p class="question">' + esc(nextQuestion(r, level)) + '</p>' +
      '</div>',
    [
      { label: 'Watch again', act: () => { closeModal(); seek(0, true); player.playing = !store.eink; } },
      { label: 'Change the plan', act: () => { closeModal(); toPlan(); } },
      { label: 'Try a change in Plan ' + (planKey() === 'A' ? 'B' : 'A'), act: () => { closeModal(); copyToOther(); } },
      ...(st.plans.A && st.plans.B ? [{ label: 'Compare A and B', act: () => { closeModal(); openCompare(); } }] : []),
      ...(win && nextLevel ? [{ label: 'Next experiment ›', primary: true, act: () => { closeModal(); openLevel(nextLevel.id); } }] : []),
    ],
  );
}

function toPlan() {
  mode = 'plan';
  stopPlaying();
  inspect = null;
  $('#inspector').hidden = true;
  renderAll();
}

function copyToOther() {
  const st = levelState(level.id);
  const other = st.active === 'A' ? 'B' : 'A';
  st.plans[other] = P.reId(P.clone(runProgram || plan()));
  st.active = other;
  save();
  toast('Plan ' + other + ' is a copy of your plan. Change ONE thing, run it, then compare.');
  toPlan();
}

// ---- inspector --------------------------------------------------------------------------------------

function renderInspector() {
  const box = $('#inspector');
  const r = run();
  if (!inspect || !r || mode !== 'watch') {
    box.hidden = true;
    return;
  }
  const f = lawn.frame(r, player.time);
  let html = '';
  if (inspect.kind === 'plant') {
    const p = f.plants.find((x) => x.id === inspect.id);
    const st = r.stats.plants[inspect.id];
    if (!p && !st) {
      box.hidden = true;
      return;
    }
    const def = PLANTS[st.type];
    html += '<h4>' + esc(def.name) + ' · row ' + (st.row + 1) + ', col ' + (st.col + 1) + '</h4>';
    if (p) html += '<p>Health: <b>' + p.hp + '</b> of ' + def.hp + '</p>';
    else html += '<p>' + (st.end === 'burst' ? 'It has burst.' : 'It was eaten at ' + formatTime(st.ended * TICK_MS) + '.') + '</p>';
    html += '<p>Planted at ' + formatTime(st.planted * TICK_MS) + '</p>';
    if (def.ability.type === 'mine' && p) html += '<p>' + (p.state === 1 ? 'Ready to burst!' : 'Getting ready: ' + Math.max(0, (def.ability.armMs - (player.time - st.planted * TICK_MS)) / 1000).toFixed(1) + ' s to go') + '</p>';
    if (st.damage) html += '<p>Damage so far (whole battle): ' + Math.round(st.damage) + '</p>';
    if (st.sun) html += '<p>Sun made (whole battle): ' + st.sun + '</p>';
    const biters = f.invaders.filter((v) => v.biting === inspect.id);
    if (biters.length) html += '<p class="warn">Being eaten by ' + biters.length + ' invader' + (biters.length > 1 ? 's' : '') + '!</p>';
  } else {
    const v = f.invaders.find((x) => x.id === inspect.id);
    const st = r.stats.invaders[inspect.id];
    const def = INVADERS[st.type];
    html += '<h4>' + esc(def.name) + ' · row ' + (st.row + 1) + '</h4>';
    if (v) {
      html += '<p>Health: <b>' + v.hp + '</b> of ' + Math.round(v.maxHp) + '</p><p>Position: column ' + Math.max(0, v.x + 0.5).toFixed(1) + '</p>';
      if (v.slowed) html += '<p>Frozen: walking and biting at half speed.</p>';
      if (v.biting) {
        const p = f.plants.find((x) => x.id === v.biting);
        if (p) html += '<p>Biting the ' + esc(PLANTS[p.type].name) + ' at col ' + (p.col + 1) + '.</p>';
      }
    } else if (st.ended !== null) html += '<p>Defeated at ' + formatTime(st.ended * TICK_MS) + (st.by && r.stats.plants[st.by] ? ' by the ' + esc(PLANTS[r.stats.plants[st.by].type].name) : '') + '.</p>';
    html += '<p>Arrived at ' + formatTime(st.spawned * TICK_MS) + (st.mystery ? ' (a mystery row)' : '') + '</p>';
  }
  box.innerHTML = html + '<button type="button" class="close-insp" aria-label="Close">✕</button>';
  box.hidden = false;
}

// ---- input on the lawn ---------------------------------------------------------------------------------

function lawnPoint(e) {
  const r = $('#lawn').getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

function tileProblem(row, col) {
  if (activeRows(level).indexOf(row) < 0) return 'Nothing can grow in row ' + (row + 1) + ' in this experiment.';
  return null;
}

function onLawnDown(e) {
  const pt = lawnPoint(e);
  if (mode === 'watch') {
    const thing = lawn.thingAt(run(), player.time, pt.x, pt.y);
    if (thing) sound.sfx('tap');
    inspect = thing;
    renderInspector();
    dirty = true;
    return;
  }
  const tile = lawn.tileAt(pt.x, pt.y);
  if (!tile) return;
  const here = P.plantAt(plan(), tile.row, tile.col);
  if (here.length && !moving) {
    drag = { id: here[here.length - 1].ins.id, from: tile, moved: false };
    $('#lawn').setPointerCapture(e.pointerId);
  } else drag = null;
}

function onLawnMove(e) {
  if (mode !== 'plan') return;
  const pt = lawnPoint(e);
  const tile = lawn.tileAt(pt.x, pt.y);
  if (drag && tile && (tile.row !== drag.from.row || tile.col !== drag.from.col)) drag.moved = true;
  const prevKey = hover ? hover.row + ':' + hover.col : '';
  hover = tile ? { row: tile.row, col: tile.col, plant: drag ? P.find(plan(), drag.id).ins.plant : moving ? P.find(plan(), moving).ins.plant : pick, bad: !!tileProblem(tile.row, tile.col) } : null;
  if ((hover ? hover.row + ':' + hover.col : '') !== prevKey) dirty = true;
}

function onLawnUp(e) {
  if (mode !== 'plan') return;
  const pt = lawnPoint(e);
  const tile = lawn.tileAt(pt.x, pt.y);
  const d = drag;
  drag = null;
  if (d && d.moved) {
    if (tile) moveBlockTo(d.id, tile);
    return;
  }
  if (!tile) return;
  if (moving) {
    moveBlockTo(moving, tile);
    moving = null;
    renderProgram();
    return;
  }
  const here = P.plantAt(plan(), tile.row, tile.col);
  if (here.length) {
    // tapping a planned plant selects its block; tapping again cycles through blocks on that tile
    const ids = here.map((x) => x.ins.id);
    const i = ids.indexOf(selected);
    selected = ids[(i + 1) % ids.length];
    sound.sfx('tick');
    branchTarget = null;
    renderProgram();
    dirty = true;
    return;
  }
  addPlant(tile);
}

function addPlant(tile) {
  const bad = tileProblem(tile.row, tile.col);
  if (bad) {
    sound.sfx('nope');
    toast(bad);
    return;
  }
  if (!pick) {
    sound.sfx('nope');
    toast('Pick a plant first.');
    return;
  }
  const limits = level.limits || {};
  if (limits[pick] !== undefined && (plantCounts(plan())[pick] || 0) >= limits[pick]) {
    sound.sfx('nope');
    toast('This experiment has only ' + limits[pick] + ' ' + PLANTS[pick].name + 's.');
    return;
  }
  sound.sfx('sprout');
  const block = { type: 'plant', plant: pick, row: tile.row, col: tile.col, failure: 'wait' };
  P.insert(plan(), block, selected ? { after: selected } : branchTarget);
  selected = block.id;
  save();
  renderPalette();
  renderProgram();
  renderFoot();
  dirty = true;
}

function moveBlockTo(id, tile) {
  const bad = tileProblem(tile.row, tile.col);
  if (bad) {
    sound.sfx('nope');
    toast(bad);
    return;
  }
  const f = P.find(plan(), id);
  if (!f) return;
  sound.sfx('move');
  f.ins.row = tile.row;
  f.ins.col = tile.col;
  selected = id;
  save();
  renderProgram();
  dirty = true;
}

// ---- input on the program -------------------------------------------------------------------------

function onProgramClick(e) {
  if (mode === 'watch') {
    const blk = e.target.closest('.blk');
    if (!blk) return;
    const st = statusMap()[blk.dataset.id];
    if (st) seek(st.tick * TICK_MS);
    return;
  }
  const addHere = e.target.closest('.add-here');
  if (addHere) {
    sound.sfx('tick');
    branchTarget = addHere.dataset.owner ? { owner: addHere.dataset.owner, branch: addHere.dataset.branch } : null;
    selected = null;
    renderProgram();
    dirty = true;
    return;
  }
  const act = e.target.closest('[data-act]');
  if (act) {
    blockAction(act.dataset.act, act.closest('.blk').dataset.id);
    return;
  }
  const cond = e.target.closest('[data-cond]');
  const blk = e.target.closest('.blk');
  if (cond && blk && selected === blk.dataset.id) {
    sound.sfx('tap');
    editCondition(blk.dataset.id);
    return;
  }
  if (blk) {
    sound.sfx('tick');
    selected = selected === blk.dataset.id ? null : blk.dataset.id;
    moving = null;
    branchTarget = null;
    renderProgram();
    dirty = true;
  }
}

// The sound of each button on a block; the rest tick.
const BLOCK_SFX = { copy: 'blockAdd', delete: 'remove', move: 'tap', cond: 'tap' };

function blockAction(act, id) {
  const prog = plan();
  const f = P.find(prog, id);
  if (!f) return;
  sound.sfx(BLOCK_SFX[act] || 'tick');
  if (act === 'up' || act === 'down') P.move(prog, id, act === 'up' ? -1 : 1);
  else if (act === 'copy') {
    const c = P.duplicate(prog, id);
    if (c && c.type === 'plant') toast('Copied. Move the copy to an empty tile, or it will wait for this tile to be free.');
    selected = c ? c.id : id;
  } else if (act === 'delete') {
    P.remove(prog, id);
    selected = null;
  } else if (act === 'move') {
    moving = moving === id ? null : id;
    if (moving) toast('Now tap the tile to move it to (or drag the plant on the lawn).');
  } else if (act === 'failure') f.ins.failure = f.ins.failure === 'skip' ? 'wait' : 'skip';
  else if (act === 'less') f.ins.seconds = Math.max(5, f.ins.seconds - 5);
  else if (act === 'more') f.ins.seconds = Math.min(300, f.ins.seconds + 5);
  else if (act === 'cond') {
    editCondition(id);
    return;
  }
  save();
  renderPalette();
  renderProgram();
  renderFoot();
  dirty = true;
}

function addBlock(type) {
  let block;
  if (type === 'wait') block = { type: 'wait', seconds: 10 };
  else if (type === 'waitUntil') block = { type: 'waitUntil', cond: { type: 'compare', m: 'sun', op: '>=', v: 150 } };
  else block = { type: 'if', cond: { type: 'compare', m: 'row', row: activeRows(level)[0], inv: 'any', op: '>', v: 0 }, then: [], else: [] };
  sound.sfx('blockAdd');
  P.insert(plan(), block, selected ? { after: selected } : branchTarget);
  selected = block.id;
  if (type === 'if') branchTarget = null;
  save();
  renderProgram();
  renderFoot();
  if (type !== 'wait') editCondition(block.id);
}

// ---- the condition builder ---------------------------------------------------------------------------

function editCondition(id) {
  const f = P.find(plan(), id);
  if (!f) return;
  // work on a copy as a list of simple parts joined by AND/OR, each possibly NOT
  const parts = [];
  let joiner = 'and';
  const c = f.ins.cond;
  const pushPart = (x) => {
    if (x.type === 'not' && x.condition.type === 'compare') parts.push(Object.assign({ not: true }, x.condition));
    else if (x.type === 'compare') parts.push(Object.assign({ not: false }, x));
    else parts.push({ type: 'compare', m: 'sun', op: '>=', v: 100, not: false });
  };
  if (c.type === 'and' || c.type === 'or') {
    joiner = c.type;
    c.conditions.forEach(pushPart);
  } else pushPart(c);
  let at = 0;
  const rows = activeRows(level);
  const build = () => {
    const list = parts.map((p) => {
      const q = Object.assign({}, p);
      delete q.not;
      return p.not ? { type: 'not', condition: q } : q;
    });
    return list.length === 1 ? list[0] : { type: joiner, conditions: list };
  };
  const render = () => {
    const p = parts[at];
    const m = METRICS[p.m];
    let h = '<div class="cond-builder">';
    h += '<p class="cond-preview">' + (f.ins.type === 'if' ? 'IF ' : 'WAIT UNTIL ') + esc(conditionText(build())) + '</p>';
    if (parts.length > 1)
      h += '<div class="cond-parts">' + parts.map((x, i) => '<button type="button" data-part="' + i + '" class="' + (i === at ? 'on' : '') + '">Part ' + (i + 1) + '</button>').join('') + '<span class="seg">' + ['and', 'or'].map((j) => '<button type="button" data-join="' + j + '" class="' + (joiner === j ? 'on' : '') + '">' + j.toUpperCase() + '</button>').join('') + '</span></div>';
    h += '<h4>1. What to check</h4><div class="choices">';
    const metricLabels = { sun: 'Sun', time: 'Time', row: 'Invaders in a row', lawn: 'Invaders on the lawn', nearest: 'Closest invader (column)', defeated: 'Invaders defeated', plants: 'My plants' };
    for (const k of Object.keys(METRICS)) h += '<button type="button" data-metric="' + k + '" class="' + (p.m === k ? 'on' : '') + '">' + metricLabels[k] + '</button>';
    h += '</div>';
    if (m.needsRow) {
      h += '<h4>Which row</h4><div class="choices">';
      for (const r of rows) h += '<button type="button" data-row="' + r + '" class="' + (p.row === r ? 'on' : '') + '">Row ' + (r + 1) + '</button>';
      h += '</div>';
    }
    if (m.needsInvader) {
      h += '<h4>Which invaders</h4><div class="choices">';
      for (const k of ['any', ...INVADER_ORDER]) h += '<button type="button" data-inv="' + k + '" class="' + ((p.inv || 'any') === k ? 'on' : '') + '">' + (k === 'any' ? 'Any' : INVADERS[k].plural) + '</button>';
      h += '</div>';
    }
    if (m.needsPlant) {
      h += '<h4>Which plant</h4><div class="choices">';
      for (const k of level.plants) h += '<button type="button" data-plant="' + k + '" class="' + (p.plant === k ? 'on' : '') + '">' + PLANTS[k].name + '</button>';
      h += '</div>';
    }
    h += '<h4>2. Compare</h4><div class="choices">';
    for (const op of OPS) h += '<button type="button" data-op="' + op + '" class="' + (p.op === op ? 'on' : '') + '">' + opWords(op) + ' <small>' + esc(op) + '</small></button>';
    h += '</div><h4>3. Number' + (p.m === 'time' ? ' (seconds)' : '') + '</h4><div class="number">';
    const steps = p.m === 'sun' ? [25] : p.m === 'time' ? [5, 30] : [1];
    for (const s of steps.slice().reverse()) h += '<button type="button" data-add="' + -s + '">−' + s + '</button>';
    h += '<output>' + p.v + '</output>';
    for (const s of steps) h += '<button type="button" data-add="' + s + '">+' + s + '</button>';
    h += '</div><div class="choices"><button type="button" data-not class="' + (p.not ? 'on' : '') + '">NOT (flip it)</button>';
    if (parts.length < 3) h += '<button type="button" data-more>+ another condition</button>';
    if (parts.length > 1) h += '<button type="button" data-drop>Remove this part</button>';
    h += '</div></div>';
    return h;
  };
  const box = openModal(render(), [
    { label: 'Done', primary: true, act: () => { f.ins.cond = build(); save(); closeModal(); renderProgram(); } },
  ]);
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.closest('.modal-buttons')) return;
    const p = parts[at];
    if (b.dataset.metric) {
      p.m = b.dataset.metric;
      const m = METRICS[p.m];
      if (m.needsRow && !(p.row >= 0)) p.row = rows[0];
      if (m.needsInvader && !p.inv) p.inv = 'any';
      if (m.needsPlant && !p.plant) p.plant = level.plants[0];
      p.v = { sun: 150, time: 60, row: 0, lawn: 0, nearest: 5, defeated: 5, plants: 1 }[p.m];
      p.op = p.m === 'row' || p.m === 'lawn' ? '>' : p.m === 'nearest' ? '<=' : '>=';
    } else if (b.dataset.row !== undefined) p.row = Number(b.dataset.row);
    else if (b.dataset.inv) p.inv = b.dataset.inv;
    else if (b.dataset.plant) p.plant = b.dataset.plant;
    else if (b.dataset.op) p.op = b.dataset.op;
    else if (b.dataset.add) p.v = Math.max(0, p.v + Number(b.dataset.add));
    else if (b.dataset.not !== undefined) p.not = !p.not;
    else if (b.dataset.more !== undefined) {
      parts.push({ type: 'compare', m: 'row', row: rows[rows.length - 1], inv: 'any', op: '>', v: 0, not: false });
      at = parts.length - 1;
      joiner = 'or';
    } else if (b.dataset.drop !== undefined) {
      parts.splice(at, 1);
      at = 0;
    } else if (b.dataset.part !== undefined) at = Number(b.dataset.part);
    else if (b.dataset.join) joiner = b.dataset.join;
    $('.modal-body', box).innerHTML = render();
  });
}

// ---- briefing, help and notebook ---------------------------------------------------------------------

function showBriefing() {
  const newPlants = level.plants.map((p) => '<div class="brief-card"><span data-bicon="' + p + '" data-kind="plant"></span><b>' + esc(PLANTS[p].name) + '</b> <small>' + PLANTS[p].cost + ' sun</small><p>' + esc(PLANTS[p].blurb) + '</p></div>').join('');
  const invs = Array.from(new Set(level.waves.flatMap((w) => w.spawns.map((s) => s.type))));
  const invHtml = invs.map((v) => '<div class="brief-card"><span data-bicon="' + v + '" data-kind="invader"></span><b>' + esc(INVADERS[v].name) + '</b><p>' + esc(INVADERS[v].blurb) + ' Walks a tile every 4 seconds.</p></div>').join('');
  const tips = (level.tips || []).map((t, i) => '<button type="button" class="tip" data-tip="' + i + '">Hint ' + (i + 1) + '</button>').join('');
  const box = openModal(
    '<div class="brief"><p class="brief-mode">' + esc(MODES[level.mode].name) + ': ' + esc(MODES[level.mode].short) + '</p>' +
      '<h2>' + level.num + '. ' + esc(level.title) + '</h2><p class="brief-q">' + esc(level.question) + '</p><p>' + esc(level.intro) + '</p>' +
      (level.trials > 1 ? '<p class="brief-trials">Your plan is tested in <b>' + level.trials + ' battles</b>, with the mystery rows different each time. Win all of them!</p>' : '') +
      '<h3>Your plants</h3><div class="brief-cards">' + newPlants + '</div><h3>The invaders</h3><div class="brief-cards">' + invHtml + '</div>' +
      '<div class="tips">' + tips + '</div><p class="tip-text" hidden></p></div>',
    [{ label: 'Start planning', primary: true, act: closeModal }],
  );
  for (const el of $$('[data-bicon]', box)) el.appendChild(iconCanvas(el.dataset.kind, el.dataset.bicon, 52, store.eink));
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tip]');
    if (!b) return;
    const p = $('.tip-text', box);
    p.hidden = false;
    p.textContent = level.tips[Number(b.dataset.tip)];
  });
}

function showHelp() {
  openModal(
    '<div class="help"><h2>How the lab works</h2>' +
      '<ol><li><b>Predict.</b> Read the question and the wave plan. What do you think will happen?</li>' +
      '<li><b>Plan.</b> Pick a plant, tap the lawn. Each plant becomes a block in your program. The program runs from the top.</li>' +
      '<li><b>Run.</b> The battle plays out on its own. You can\'t change anything once it starts: just like a real program.</li>' +
      '<li><b>Observe.</b> Drag the timeline to go backwards and forwards. Tap a plant or an invader to look closer.</li>' +
      '<li><b>Improve.</b> Copy your plan to Plan B, change ONE thing, and compare the two.</li></ol>' +
      '<p>The same plan always gives the same battle, so a change you make is the only reason the result changes. That is how scientists test ideas.</p>' +
      '<p>Listen while the battle plays: seeds hitting, sun arriving, bursts, invaders defeated, plants eaten. Your program makes sounds too: a blip when an IF chooses, a ding when a WAIT UNTIL comes true. Turn music and sounds off on the home page, or with the speaker button at the top. No sound on an iPad? Check that silent mode is off (the bell in Control Center).</p>' +
      '<p class="small">Invaders: Slug 200 health, Snail 560 (with a shell), Beetle 1300. They crawl one tile every 4 seconds and bite plants for 100 damage a second.</p></div>',
    [{ label: 'Got it', primary: true, act: closeModal }],
  );
}

function showNotebook() {
  const book = store.notebook[level.id] || [];
  const rows = book
    .map((b, i) => {
      const won = b.outcomes.every((o) => o === 'win');
      const pred = b.prediction ? { yes: 'safe', no: 'not safe', unsure: 'not sure' }[b.prediction] : '—';
      const plants = P.numbered(b.program).filter((x) => x.ins.type === 'plant').length;
      return '<tr><td>' + new Date(b.at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + '</td><td>Plan ' + b.plan + '</td><td>' + plants + ' plants</td><td>' + pred + '</td><td class="' + (won ? 'won' : 'lost') + '">' + (won ? 'Safe' : 'Lost') + (b.outcomes.length > 1 ? ' (' + b.outcomes.filter((o) => o === 'win').length + '/' + b.outcomes.length + ')' : '') + '</td><td>' + b.defeated[0] + '/' + b.invaders + '</td><td><button type="button" data-load="' + i + '">Load</button></td></tr>';
    })
    .join('');
  const box = openModal(
    '<div class="notebook"><h2>Lab notebook: ' + esc(level.title) + '</h2>' +
      (book.length ? '<table><tr><th>When</th><th>Plan</th><th>Size</th><th>Predicted</th><th>Result</th><th>Defeated</th><th></th></tr>' + rows + '</table>' : '<p>No experiments yet. Every run is written down here.</p>') +
      '</div>',
    [{ label: 'Close', primary: true, act: closeModal }],
  );
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-load]');
    if (!b) return;
    const entry = book[Number(b.dataset.load)];
    const st = levelState(level.id);
    st.plans[st.active] = P.reId(P.clone(entry.program));
    save();
    closeModal();
    toPlan();
    toast('Loaded into Plan ' + st.active + '.');
  });
}

// ---- comparing two plans -------------------------------------------------------------------------------

function openCompare() {
  const st = levelState(level.id);
  if (!st.plans.A || !st.plans.B) return;
  for (const k of ['A', 'B']) {
    const errs = validateProgram(st.plans[k], level);
    if (errs.length) {
      toast('Plan ' + k + ' has a problem: ' + errs[0].msg);
      return;
    }
  }
  stopPlaying();
  const progA = P.clone(st.plans.A);
  const progB = P.clone(st.plans.B);
  compareState = {
    progA,
    progB,
    runsA: simulateAll(level, progA),
    runsB: simulateAll(level, progB),
    trial: 0,
    time: 0,
    playing: false,
    lawnA: new Lawn($('#cmp-a')),
    lawnB: new Lawn($('#cmp-b')),
  };
  $('#compare').hidden = false;
  sound.music(screenMusic());
  renderCompare();
  layoutCompare();
}

function layoutCompare() {
  const c = compareState;
  if (!c) return;
  const wa = $('#cmp-a').parentElement.getBoundingClientRect();
  c.lawnA.layout(wa.width, wa.height);
  c.lawnB.layout(wa.width, wa.height);
}

function renderCompare() {
  const c = compareState;
  const a = c.runsA[c.trial];
  const b = c.runsB[c.trial];
  const trials = c.runsA.length > 1 ? '<div class="cmp-trials">' + c.runsA.map((r, i) => '<button type="button" data-ctrial="' + i + '" class="' + (i === c.trial ? 'on' : '') + '">Battle ' + (i + 1) + '</button>').join('') + '</div>' : '';
  const row = (label, f, better) => {
    const va = f(a);
    const vb = f(b);
    return '<tr><td>' + label + '</td><td class="' + (better && better(va, vb) > 0 ? 'better' : '') + '">' + va + '</td><td class="' + (better && better(va, vb) < 0 ? 'better' : '') + '">' + vb + '</td></tr>';
  };
  const outcome = (r) => (r.outcome === 'win' ? 'Safe ✓' : r.outcome === 'timeout' ? 'Time ran out' : 'Lost ✗');
  const diff = firstDifference(a, b);
  const maxSun = Math.max(1, a.totals.sunCollected, b.totals.sunCollected);
  $('#cmp-side').innerHTML =
    trials +
    '<table class="cmp-table"><tr><th></th><th>Plan A</th><th>Plan B</th></tr>' +
    row('Result', outcome, (x, y) => (x === y ? 0 : x.startsWith('Safe') ? 1 : y.startsWith('Safe') ? -1 : 0)) +
    row('Invaders defeated', (r) => r.totals.defeated + ' of ' + r.totals.invaders, (x, y) => parseInt(x) - parseInt(y)) +
    row('Plants lost', (r) => r.totals.plantsLost, (x, y) => y - x) +
    row('Sun collected', (r) => r.totals.sunCollected, (x, y) => x - y) +
    row('Sun spent', (r) => r.totals.sunSpent) +
    row('Battle time', (r) => formatTime(r.endTick * TICK_MS)) +
    '</table>' +
    '<div class="bars"><p>Sun collected</p><div class="bar"><span>A</span><i style="width:' + (a.totals.sunCollected / maxSun) * 100 + '%"></i><b>' + a.totals.sunCollected + '</b></div><div class="bar b"><span>B</span><i style="width:' + (b.totals.sunCollected / maxSun) * 100 + '%"></i><b>' + b.totals.sunCollected + '</b></div></div>' +
    (diff
      ? '<div class="first-diff"><h4>First difference at ' + formatTime(diff.tick * TICK_MS) + '</h4><p><b>A:</b> ' + esc(diff.a) + '</p><p><b>B:</b> ' + esc(diff.b) + '</p><button type="button" data-cseek="' + diff.tick + '">Go there</button></div>'
      : '<div class="first-diff"><p>The two battles are exactly the same.</p></div>') +
    '<p class="small">Same invaders, same timing: the only difference is your plan. A good experiment changes just one thing.</p>';
  updateCompareStatus();
}

function updateCompareStatus() {
  const c = compareState;
  const end = Math.max(c.runsA[c.trial].endTick, c.runsB[c.trial].endTick) * TICK_MS;
  $('#cmp-time').textContent = formatTimePrecise(c.time);
  $('#cmp-fill').style.width = (c.time / end) * 100 + '%';
  $('#cmp-play').textContent = c.playing ? '❚❚' : '▶';
  for (const [k, runsK] of [['a', c.runsA], ['b', c.runsB]]) {
    const r = runsK[c.trial];
    const tick = Math.min(r.snapshots.length - 1, Math.floor(c.time / TICK_MS));
    const over = c.time >= r.endTick * TICK_MS;
    $('#cmp-' + k + '-status').textContent = 'Sun ' + r.snapshots[tick].sun + (over ? ' · ' + (r.outcome === 'win' ? 'Safe!' : 'Lost') : '');
  }
}

function compareEnd() {
  const c = compareState;
  return Math.max(c.runsA[c.trial].endTick, c.runsB[c.trial].endTick) * TICK_MS;
}

// ---- modal and toast ------------------------------------------------------------------------------

function bindModal() {
  $('#modal').addEventListener('click', (e) => {
    if (e.target.id === 'modal') closeModal();
    const s = e.target.closest('[data-seek]');
    if (s) {
      closeModal();
      seek(Number(s.dataset.seek) * TICK_MS);
    }
  });
}

let modalButtons = [];
function openModal(html, buttons) {
  const m = $('#modal');
  const box = $('.modal-box', m);
  const fresh = box.cloneNode(false);
  fresh.innerHTML = '<div class="modal-body"></div><div class="modal-buttons"></div>';
  box.replaceWith(fresh);
  $('.modal-body', fresh).innerHTML = html;
  modalButtons = buttons || [];
  $('.modal-buttons', fresh).innerHTML = modalButtons.map((b, i) => '<button type="button" data-mb="' + i + '" class="' + (b.primary ? 'primary' : '') + '">' + esc(b.label) + '</button>').join('');
  $('.modal-buttons', fresh).addEventListener('click', (e) => {
    const b = e.target.closest('[data-mb]');
    if (b) modalButtons[Number(b.dataset.mb)].act();
  });
  m.hidden = false;
  return fresh;
}

function closeModal() {
  $('#modal').hidden = true;
}

let toastTimer = 0;
function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 3800);
}

// ---- binding the game screen ----------------------------------------------------------------------

function bindGame() {
  $('#btn-home').addEventListener('click', showHome);
  $('#btn-brief').addEventListener('click', showBriefing);
  $('#btn-notebook').addEventListener('click', showNotebook);
  $('#btn-compare').addEventListener('click', openCompare);
  $('#plan-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-plan]');
    if (!b) return;
    const st = levelState(level.id);
    const k = b.dataset.plan;
    if (!st.plans[k]) {
      st.plans[k] = P.reId(P.clone(st.plans[st.active]));
      toast('Plan ' + k + ' starts as a copy of Plan ' + st.active + '. Change one thing!');
    }
    st.active = k;
    selected = null;
    branchTarget = null;
    save();
    toPlan();
  });
  $('#palette').addEventListener('click', (e) => {
    const b = e.target.closest('[data-plant]');
    if (!b) return;
    pick = b.dataset.plant;
    moving = null;
    renderPalette();
  });
  const cv = $('#lawn');
  cv.addEventListener('pointerdown', onLawnDown);
  cv.addEventListener('pointermove', onLawnMove);
  cv.addEventListener('pointerup', onLawnUp);
  cv.addEventListener('pointerleave', () => {
    hover = null;
    dirty = true;
  });
  $('#prog-list').addEventListener('click', onProgramClick);
  $('#prog-add').addEventListener('click', (e) => {
    const b = e.target.closest('[data-add]');
    if (b) addBlock(b.dataset.add);
  });
  $('#btn-code').addEventListener('click', () => {
    codeView = !codeView;
    renderProgram();
  });
  $('#prog-foot').addEventListener('click', (e) => {
    const pr = e.target.closest('[data-predict]');
    if (pr) {
      prediction = prediction === pr.dataset.predict ? null : pr.dataset.predict;
      renderFoot();
      return;
    }
    const f = e.target.closest('[data-foot]');
    if (!f) return;
    if (f.dataset.foot === 'run') runExperiment();
    else if (f.dataset.foot === 'edit') toPlan();
    else if (f.dataset.foot === 'result') showResult();
  });
  $('#inspector').addEventListener('click', (e) => {
    if (e.target.closest('.close-insp')) {
      inspect = null;
      renderInspector();
      dirty = true;
    }
  });
  $('#trials').addEventListener('click', (e) => {
    const b = e.target.closest('[data-trial]');
    if (!b) return;
    trial = Number(b.dataset.trial);
    inspect = null;
    renderTrials();
    renderMarkers();
    renderProgram();
    seek(0, true);
    player.playing = !store.eink;
  });
  // transport
  $('#transport').addEventListener('click', (e) => {
    const b = e.target.closest('[data-t]');
    if (!b) return;
    const t = b.dataset.t;
    if (t === 'start') seek(0);
    else if (t === 'end') {
      seek(endMs());
      if (!shownResult) showResult();
    } else if (t === 'back1') seek(player.time - 1000);
    else if (t === 'fwd1') seek(player.time + 1000);
    else if (t === 'backtick') seek(Math.round(player.time / TICK_MS) * TICK_MS - TICK_MS);
    else if (t === 'fwdtick') seek(Math.round(player.time / TICK_MS) * TICK_MS + TICK_MS);
    else if (t === 'play') {
      if (!player.playing && player.dir > 0 && player.time >= endMs()) seek(0);
      if (!player.playing && player.dir < 0 && player.time <= 0) seek(endMs());
      player.playing = !player.playing;
    } else if (t === 'speed') {
      const i = SPEEDS.indexOf(player.speed);
      player.speed = SPEEDS[(i + 1) % SPEEDS.length];
    } else if (t === 'dir') player.dir = -player.dir;
    renderStatus();
  });
  // scrubbing
  const track = $('#scrub');
  let scrubbing = false;
  const scrubTo = (e) => {
    const r = $('#scrub-track').getBoundingClientRect();
    const k = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    seek(k * endMs());
  };
  track.addEventListener('pointerdown', (e) => {
    const m = e.target.closest('.mark');
    if (m) {
      seek(Number(m.dataset.tick) * TICK_MS);
      return;
    }
    scrubbing = true;
    player.playing = false;
    track.setPointerCapture(e.pointerId);
    scrubTo(e);
  });
  track.addEventListener('pointermove', (e) => {
    if (scrubbing) scrubTo(e);
  });
  track.addEventListener('pointerup', () => (scrubbing = false));
  // compare screen
  $('#cmp-close').addEventListener('click', () => {
    $('#compare').hidden = true;
    compareState = null;
    sound.music(screenMusic());
  });
  $('#compare').addEventListener('click', (e) => {
    const c = compareState;
    if (!c) return;
    const t = e.target.closest('[data-ct]');
    if (t) {
      const k = t.dataset.ct;
      if (k === 'play') {
        if (!c.playing && c.time >= compareEnd()) c.time = 0;
        c.playing = !c.playing;
      } else if (k === 'start') c.time = 0;
      else if (k === 'back') c.time = Math.max(0, c.time - 1000);
      else if (k === 'fwd') c.time = Math.min(compareEnd(), c.time + 1000);
      updateCompareStatus();
    }
    const tr = e.target.closest('[data-ctrial]');
    if (tr) {
      c.trial = Number(tr.dataset.ctrial);
      c.time = 0;
      renderCompare();
    }
    const cs = e.target.closest('[data-cseek]');
    if (cs) {
      c.time = Math.max(0, Number(cs.dataset.cseek) * TICK_MS - 1500);
      c.playing = false;
      updateCompareStatus();
    }
  });
  const ctrack = $('#cmp-scrub');
  let cdrag = false;
  const cto = (e) => {
    const r = ctrack.getBoundingClientRect();
    compareState.time = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * compareEnd();
    compareState.playing = false;
    updateCompareStatus();
  };
  ctrack.addEventListener('pointerdown', (e) => {
    cdrag = true;
    ctrack.setPointerCapture(e.pointerId);
    cto(e);
  });
  ctrack.addEventListener('pointermove', (e) => cdrag && cto(e));
  ctrack.addEventListener('pointerup', () => (cdrag = false));
}

function onKey(e) {
  if (!level || !$('#modal').hidden) {
    if (e.key === 'Escape') closeModal();
    return;
  }
  if (e.target.closest && e.target.closest('input, textarea')) return;
  if (mode === 'watch') {
    const step = e.shiftKey ? TICK_MS : 1000;
    if (e.key === ' ') {
      player.playing = !player.playing;
      sound.sfx('tap');
      e.preventDefault();
    } else if (e.key === 'ArrowLeft') seek(player.time - step);
    else if (e.key === 'ArrowRight') seek(player.time + step);
    else if (e.key === 'Home') seek(0);
    else if (e.key === 'End') seek(endMs());
    else if (e.key === 'Escape') toPlan();
    renderStatus();
  } else if (mode === 'plan') {
    if ((e.key === 'Delete' || e.key === 'Backspace') && selected) blockAction('delete', selected);
    else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) runExperiment();
    else if (e.key === 'Escape') {
      selected = null;
      moving = null;
      renderProgram();
      dirty = true;
    }
  }
}

// ---- the animation loop ------------------------------------------------------------------------------

function loop(now) {
  requestAnimationFrame(loop);
  const dt = player.last ? Math.min(100, now - player.last) : 0;
  player.last = now;
  const mono = store.eink;
  if (compareState) {
    const c = compareState;
    if (c.playing) {
      c.time += dt * 2;
      if (c.time >= compareEnd()) {
        c.time = compareEnd();
        c.playing = false;
      }
      updateCompareStatus();
    }
    if (!mono || c.playing || c.dirtyT !== c.time) {
      c.dirtyT = c.time;
      c.lawnA.draw({ level, mono, t: now, battle: { run: c.runsA[c.trial], time: Math.min(c.time, c.runsA[c.trial].endTick * TICK_MS) }, ghosts: [] });
      c.lawnB.draw({ level, mono, t: now, battle: { run: c.runsB[c.trial], time: Math.min(c.time, c.runsB[c.trial].endTick * TICK_MS) }, ghosts: [] });
    }
    return;
  }
  if (!level || $('#game').hidden) return;
  if (mode === 'watch' && run()) {
    if (player.playing) {
      const before = player.time;
      if (mono) {
        // e-ink: jump a whole second at a time, so the screen only changes once a second
        player.stepAcc += dt * player.speed;
        if (player.stepAcc >= 1000) {
          player.stepAcc -= 1000;
          player.time += 1000 * player.dir;
          dirty = true;
        }
      } else {
        player.time += dt * player.speed * player.dir;
        dirty = true;
      }
      if (player.time >= endMs()) {
        player.time = endMs();
        player.playing = false;
        renderStatus();
        updateDebugger();
        if (!shownResult) setTimeout(showResult, mono ? 0 : 500);
      } else if (player.time <= 0 && player.dir < 0) {
        player.time = 0;
        player.playing = false;
        renderStatus();
      }
      if (player.time > before) battleSounds(before, player.time);
      if (dirty) {
        renderStatus();
        updateDebugger();
        if (inspect) renderInspector();
      }
    }
  }
  if (!mono || dirty) {
    lawn.draw(viewFor(now));
    dirty = false;
  }
}

function viewFor(now) {
  const view = { level, mono: store.eink, t: now, ghosts: [], hover: null, battle: null, inspect };
  const prog = mode === 'watch' ? runProgram : plan();
  const nums = P.numbered(prog);
  let skip = new Set();
  let done = {};
  let tick = 0;
  if (mode === 'watch' && run()) {
    tick = Math.floor(player.time / TICK_MS);
    skip = untakenAt(tick);
    done = statusMap();
    view.battle = { run: run(), time: player.time };
  }
  for (const x of nums) {
    if (x.ins.type !== 'plant') continue;
    if (mode === 'watch') {
      const s = done[x.ins.id];
      if (skip.has(x.ins.id) || (s && s.tick <= tick)) continue;
    }
    view.ghosts.push({ plant: x.ins.plant, row: x.ins.row, col: x.ins.col, n: x.n, selected: mode === 'plan' && selected === x.ins.id, branch: !!x.branch, faint: mode === 'watch' });
  }
  if (mode === 'plan') view.hover = hover;
  return view;
}

boot();
