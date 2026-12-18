// Words for the player: blocks and conditions as sentences and as code, why the program is
// waiting, what happened in a battle, and how two plans differ. Everything here is worked out
// from the battle record, so it is the same every time.

import { INVADERS, PLANTS, TICK_MS, formatTime } from './data.js';
import { flatten } from './engine.js';

const OP_WORDS = { '>=': 'at least', '>': 'more than', '<=': 'at most', '<': 'less than', '==': 'exactly', '!=': 'not' };
const OP_CODE = { '>=': '>=', '>': '>', '<=': '<=', '<': '<', '==': '==', '!=': '!=' };

export const opWords = (op) => OP_WORDS[op] || op;

const invWord = (inv, plural) => (!inv || inv === 'any' ? (plural ? 'invaders' : 'invader') : plural ? INVADERS[inv].plural : INVADERS[inv].name);

export function conditionText(c) {
  if (!c) return '?';
  if (c.type === 'and' || c.type === 'or')
    return c.conditions.map((x) => (x.type === 'and' || x.type === 'or' ? '(' + conditionText(x) + ')' : conditionText(x))).join(c.type === 'and' ? ' AND ' : ' OR ');
  if (c.type === 'not') return 'NOT (' + conditionText(c.condition) + ')';
  const w = opWords(c.op);
  switch (c.m) {
    case 'sun':
      return 'sun is ' + w + ' ' + c.v;
    case 'time':
      return 'time is ' + w + ' ' + formatTime(c.v * 1000);
    case 'row':
      return invWord(c.inv, true) + ' in row ' + (c.row + 1) + ': ' + w + ' ' + c.v;
    case 'lawn':
      return invWord(c.inv, true) + ' on the lawn: ' + w + ' ' + c.v;
    case 'nearest':
      return 'closest invader in row ' + (c.row + 1) + ' is at column ' + w + ' ' + c.v;
    case 'defeated':
      return 'invaders defeated: ' + w + ' ' + c.v;
    case 'plants':
      return 'my ' + PLANTS[c.plant].name + 's: ' + w + ' ' + c.v;
    default:
      return '?';
  }
}

export function conditionCode(c) {
  if (!c) return '?';
  if (c.type === 'and' || c.type === 'or') return c.conditions.map((x) => (x.type === 'compare' || x.type === 'not' ? conditionCode(x) : '(' + conditionCode(x) + ')')).join(' ' + c.type + ' ');
  if (c.type === 'not') return 'not (' + conditionCode(c.condition) + ')';
  const op = OP_CODE[c.op];
  const inv = !c.inv || c.inv === 'any' ? '' : ', "' + c.inv + '"';
  switch (c.m) {
    case 'sun':
      return 'sun ' + op + ' ' + c.v;
    case 'time':
      return 'seconds ' + op + ' ' + c.v;
    case 'row':
      return 'invaders_in_row(' + (c.row + 1) + inv + ') ' + op + ' ' + c.v;
    case 'lawn':
      return 'invaders_on_lawn(' + inv.replace(', ', '') + ') ' + op + ' ' + c.v;
    case 'nearest':
      return 'closest_column(' + (c.row + 1) + ') ' + op + ' ' + c.v;
    case 'defeated':
      return 'defeated ' + op + ' ' + c.v;
    case 'plants':
      return 'count("' + c.plant + '") ' + op + ' ' + c.v;
    default:
      return '?';
  }
}

export function blockText(ins) {
  switch (ins.type) {
    case 'plant':
      return PLANTS[ins.plant].name + ' at row ' + (ins.row + 1) + ', column ' + (ins.col + 1);
    case 'wait':
      return 'WAIT ' + ins.seconds + ' seconds';
    case 'waitUntil':
      return 'WAIT UNTIL ' + conditionText(ins.cond);
    case 'if':
      return 'IF ' + conditionText(ins.cond);
    default:
      return '?';
  }
}

// The program as Python-like code, one line per entry: { text, id, depth }.
export function programCode(program) {
  const lines = [];
  const emit = (list, depth) => {
    if (!list.length) lines.push({ text: '    '.repeat(depth) + 'pass', id: null, depth });
    for (const ins of list) {
      const pad = '    '.repeat(depth);
      if (ins.type === 'plant')
        lines.push({ text: pad + 'plant("' + ins.plant + '", row=' + (ins.row + 1) + ', col=' + (ins.col + 1) + ')' + (ins.failure === 'skip' ? '  # skip if blocked' : ''), id: ins.id, depth });
      else if (ins.type === 'wait') lines.push({ text: pad + 'wait(' + ins.seconds + ')', id: ins.id, depth });
      else if (ins.type === 'waitUntil') lines.push({ text: pad + 'wait_until(' + conditionCode(ins.cond) + ')', id: ins.id, depth });
      else if (ins.type === 'if') {
        lines.push({ text: pad + 'if ' + conditionCode(ins.cond) + ':', id: ins.id, depth });
        emit(ins.then || [], depth + 1);
        if ((ins.else || []).length) {
          lines.push({ text: pad + 'else:', id: ins.id + ':else', depth });
          emit(ins.else, depth + 1);
        }
      }
    }
  };
  emit(program.instructions || [], 0);
  return lines;
}

// Why the program is stuck on a block at this moment of the replay.
export function cursorText(cur, snap, tick, run) {
  if (!cur) return null;
  const sec = (t) => ((t - tick) * TICK_MS / 1000).toFixed(1);
  switch (cur.kind) {
    case 'sun': {
      const need = cur.cost - snap.sun;
      return 'Waiting for sun: needs ' + cur.cost + ', has ' + snap.sun + ' (' + Math.max(0, need) + ' more).';
    }
    case 'cooldown':
      return 'Waiting for the seed to grow back: ready in ' + sec(cur.ready) + ' s.';
    case 'occupied':
      return 'Waiting: there is already a plant on that tile.';
    case 'invader':
      return 'Waiting: an invader is on that tile.';
    case 'timer':
      return 'WAIT: ' + sec(cur.until) + ' s to go.';
    case 'cond':
      return 'Waiting until the condition is true. It is not true yet.';
    case 'nextTick':
      return 'Just bought something. One purchase per tick, so this is next.';
    case 'busy':
      return 'Too many steps in one tick: the program rests until the next one.';
    default:
      return null;
  }
}

export function plantName(type) {
  return PLANTS[type].name;
}

const where = (row, col) => 'row ' + (row + 1) + (col !== undefined ? ', column ' + (col + 1) : '');

// A few plain observations about a battle, facts first. Returns [{ text, tick }].
export function observations(run) {
  const out = [];
  const ev = run.events;
  const stats = run.stats;
  if (run.outcome === 'lose' && run.breach) {
    const b = run.breach;
    out.push({ tick: b.tick, text: 'A ' + INVADERS[b.inv].name + ' got to the house along ' + where(b.row) + ' at ' + formatTime(b.tick * TICK_MS) + '.' });
    const rowPlants = Object.values(stats.plants).filter((p) => p.row === b.row && (p.type === 'spitter' || p.type === 'frost'));
    if (rowPlants.length === 0) out.push({ tick: b.tick, text: 'Nothing in row ' + (b.row + 1) + ' could shoot.' });
  }
  if (run.outcome === 'timeout') out.push({ tick: run.endTick, text: 'Time ran out with invaders still on the lawn.' });
  const firstLost = ev.find((e) => e.kind === 'lost');
  if (firstLost) {
    const st = stats.plants[firstLost.id];
    let t = 'The first plant lost was the ' + PLANTS[firstLost.plant].name + ' at ' + where(firstLost.row, firstLost.col) + ', at ' + formatTime(firstLost.tick * TICK_MS) + '.';
    if (firstLost.plant === 'sunbloom') t += st.sun ? ' It had made ' + st.sun + ' sun.' : ' It had not made any sun yet.';
    out.push({ tick: firstLost.tick, text: t });
  }
  // the longest wait for sun
  let longest = null;
  for (const [id, st] of Object.entries(run.instr)) if (st.waited && (!longest || st.waited > longest.waited)) longest = { id, waited: st.waited, tick: st.tick };
  if (longest && longest.waited * TICK_MS >= 15000) {
    const flat = run._flat || [];
    const n = flat.findIndex((f) => f.ins.id === longest.id) + 1;
    out.push({ tick: longest.tick, text: 'Block ' + (n || '?') + ' waited ' + Math.round((longest.waited * TICK_MS) / 1000) + ' seconds before it could run.' });
  }
  const unspent = run.totals.sunLeft;
  if (run.formation && unspent >= 50) out.push({ tick: 0, text: 'You spent ' + run.totals.sunSpent + ' of your ' + (run.totals.sunSpent + unspent) + ' sun. ' + unspent + ' sun was never used.' });
  else if (run.outcome !== 'win' && unspent >= 150) out.push({ tick: run.endTick, text: 'There were ' + unspent + ' sun left unspent at the end.' });
  // the hardest-working plant
  let best = null;
  for (const st of Object.values(stats.plants)) if (st.damage > 0 && (!best || st.damage > best.damage)) best = st;
  if (best) out.push({ tick: best.planted, text: 'Top shooter: the ' + PLANTS[best.type].name + ' at ' + where(best.row, best.col) + ', with ' + Math.round(best.damage) + ' damage.' });
  const blooms = Object.values(stats.plants).filter((p) => p.type === 'sunbloom');
  if (blooms.length) out.push({ tick: 0, text: 'Sunblooms made ' + blooms.reduce((a, b) => a + b.sun, 0) + ' sun in all.' });
  const skipped = Object.values(run.instr).filter((s) => s.status === 'skipped').length;
  if (skipped) out.push({ tick: 0, text: skipped + (skipped === 1 ? ' block was' : ' blocks were') + ' skipped (not enough sun in the budget, or the tile was taken).' });
  const unfinished = run.unfinished;
  if (unfinished && run.outcome !== 'win') out.push({ tick: run.endTick, text: 'The program had not finished: it was still waiting when the battle ended.' });
  return out.slice(0, 5);
}

// One gentle question to try next, from what went wrong.
export function nextQuestion(run, level) {
  if (run.outcome === 'win') return 'It worked! Could a cheaper plan work too? Change one thing and test it.';
  const b = run.breach;
  const early = run.events.find((e) => e.kind === 'lost' && (e.plant === 'spitter' || e.plant === 'frost'));
  if (early && early.tick * TICK_MS < 25000 && early.col >= 5)
    return 'Your ' + PLANTS[early.plant].name + ' in column ' + (early.col + 1) + ' was eaten after only ' + formatTime(early.tick * TICK_MS) + '. What if it stood further from the invaders?';
  if (run.formation && run.totals.sunLeft >= 50) return 'You still had ' + run.totals.sunLeft + ' sun to spend. What else could you plant?';
  if (b) {
    const shooters = Object.values(run.stats.plants).filter((p) => p.row === b.row && (p.type === 'spitter' || p.type === 'frost'));
    if (!shooters.length) return 'Row ' + (b.row + 1) + ' had no shooter. What could you plant there?';
    const late = shooters.every((p) => p.planted * TICK_MS > 30000);
    if (late && level.mode !== 'formation') return 'The shooters in row ' + (b.row + 1) + ' arrived late. Could they be bought sooner?';
    if (INVADERS[b.inv].hp >= 1000) return 'A ' + INVADERS[b.inv].name + ' is very tough. What could stop it or slow it down?';
    return 'Rewind to just before the house was reached. Which plant was doing the most work in row ' + (b.row + 1) + '?';
  }
  return 'Rewind and watch the first plant you lost. What happened just before?';
}

export function resultSummary(run) {
  return {
    outcome: run.outcome,
    endTick: run.endTick,
    defeated: run.totals.defeated,
    invaders: run.totals.invaders,
    plantsPlaced: run.totals.plantsPlaced,
    plantsLost: run.totals.plantsLost,
    sunCollected: run.totals.sunCollected,
    sunSpent: run.totals.sunSpent,
  };
}

// The first place two runs of the same scenario do different things.
export function firstDifference(a, b, programA, programB) {
  const acts = (run) => run.events.filter((e) => e.kind === 'plant' || e.kind === 'skip' || e.kind === 'if' || e.kind === 'lost' || e.kind === 'breach');
  const ea = acts(a);
  const eb = acts(b);
  const key = (e) => e.kind + ':' + e.tick + ':' + (e.plant || '') + ':' + (e.row ?? '') + ':' + (e.col ?? '') + ':' + (e.branch || '');
  const n = Math.max(ea.length, eb.length);
  for (let i = 0; i < n; i++) {
    const x = ea[i];
    const y = eb[i];
    if (x && y && key(x) === key(y)) continue;
    const tick = Math.min(x ? x.tick : Infinity, y ? y.tick : Infinity);
    return { tick, a: x ? eventText(x) : 'nothing more happens', b: y ? eventText(y) : 'nothing more happens' };
  }
  return null;
}

export function eventText(e) {
  const t = formatTime(e.tick * TICK_MS);
  switch (e.kind) {
    case 'plant':
      return t + ' planted ' + PLANTS[e.plant].name + ' at ' + where(e.row, e.col);
    case 'skip':
      return t + ' skipped a block (' + (e.why === 'budget' ? 'not enough sun' : 'tile blocked') + ')';
    case 'if':
      return t + ' IF chose ' + (e.branch === 'then' ? 'THEN' : 'ELSE');
    case 'until':
      return t + ' WAIT UNTIL came true';
    case 'lost':
      return t + ' lost the ' + PLANTS[e.plant].name + ' at ' + where(e.row, e.col);
    case 'breach':
      return t + ' a ' + INVADERS[e.inv].name + ' reached the house in row ' + (e.row + 1);
    case 'defeat':
      return t + ' defeated a ' + INVADERS[e.inv].name + ' in row ' + (e.row + 1);
    case 'spawn':
      return t + ' a ' + INVADERS[e.inv].name + ' appeared in row ' + (e.row + 1);
    case 'wave':
      return t + ' ' + (e.label || 'wave ' + (e.wave + 1)) + ' begins';
    case 'boom':
      return t + ' ' + PLANTS[e.plant].name + ' burst' + (e.hits.length ? ' and hit ' + e.hits.length : ' but hit nothing');
    case 'armed':
      return t + ' Puffball at ' + where(e.row, e.col) + ' is ready';
    case 'win':
      return t + ' the garden is safe!';
    case 'timeout':
      return t + ' time ran out';
    default:
      return t + ' ' + e.kind;
  }
}

export function attachFlat(run, program) {
  run._flat = flatten(program);
  return run;
}
