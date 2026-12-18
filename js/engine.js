// Garden Defence Lab: the simulation engine.
//
// One pure function, simulate(scenario, program, options), runs a whole battle on a fixed 50 ms
// clock and returns what happened: the outcome, a snapshot of every tick (for the replay), every
// event (for the timeline and the explanations) and per-plant and per-invader statistics. It
// never reads the clock, the DOM or Math.random, so the same inputs always give the same battle,
// in the browser, in a worker or in Node.
//
// Each tick runs six steps, always in this order:
//   1. spawns and sun        due invaders appear; passive sun and Sunblooms pay out
//   2. strategy              the program runs until it has to wait (at most one purchase a tick)
//   3. plant updates         Puffballs arm and go off, Boom Berries burst, shooters fire
//   4. movement and combat   seeds fly and hit, invaders walk until a plant stops them, and bite
//   5. damage and cleanup    explosions land; dead invaders and eaten plants are removed
//   6. outcome               a breach loses (and beats a win on the same tick); no invaders left
//                            after the last spawn wins; running out of time is a timeout

import {
  COLS,
  GEOMETRY as G,
  INVADERS,
  INVADER_ORDER,
  MODE_BLOCKS,
  PLANTS,
  PLANT_ORDER,
  ROWS,
  TICK_MS,
  msToTicks,
} from './data.js';

const DT = TICK_MS / 1000;
const EPS = 1e-6;
const MAX_TRANSITIONS = 64; // non-purchase program steps allowed in one tick
const MAX_INSTRUCTIONS = 80;
const MAX_DEPTH = 4;

export const PLANT_INDEX = Object.fromEntries(PLANT_ORDER.map((id, i) => [id, i]));
export const INVADER_INDEX = Object.fromEntries(INVADER_ORDER.map((id, i) => [id, i]));

// ---- seeded randomness (only for mystery rows in a scenario) --------------------------------

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(list, rnd) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}

// The spawn list for one trial. A spawn's row is a number, or { pick: [rows], group } for a
// mystery row. Spawns that share a group share a row. Each group's options are shuffled once
// from the scenario's seed, and the trials count through the groups like the digits of a
// number (trial 0 is the first option of every group, trial 1 moves the first group on, and so
// on), so running as many trials as there are combinations shows every one of them.
export function buildSchedule(scenario, trial = 0) {
  const groups = {};
  const out = [];
  let mysteryCount = 0;
  let radix = 1;
  scenario.waves.forEach((wave, wi) => {
    wave.spawns.forEach((s, si) => {
      let row = s.row;
      let mystery = false;
      if (row && typeof row === 'object') {
        mystery = true;
        const key = row.group || 'w' + wi + 's' + si;
        if (!groups[key]) {
          const rnd = mulberry32((scenario.seed || 1) * 7919 + mysteryCount++ * 104729);
          groups[key] = { order: shuffled(row.pick, rnd), radix };
          radix *= row.pick.length;
        }
        const g = groups[key];
        row = g.order[Math.floor(trial / g.radix) % g.order.length];
      }
      out.push({
        tick: msToTicks(wave.startMs + (s.offsetMs || 0)),
        row,
        type: s.type,
        wave: wi,
        mystery,
      });
    });
  });
  out.sort((a, b) => a.tick - b.tick || a.row - b.row);
  return out;
}

export function trialCount(scenario) {
  return Math.max(1, scenario.trials || 1);
}

export function activeRows(scenario) {
  return scenario.rows || [0, 1, 2, 3, 4];
}

export function allowedBlocks(scenario) {
  return scenario.blocks || MODE_BLOCKS[scenario.mode] || MODE_BLOCKS.queue;
}

// ---- programs -----------------------------------------------------------------------------

export function walk(instructions, fn, depth = 0, parent = null) {
  instructions.forEach((ins, i) => {
    fn(ins, depth, parent, i);
    if (ins.type === 'if') {
      walk(ins.then || [], fn, depth + 1, ins);
      walk(ins.else || [], fn, depth + 1, ins);
    }
  });
}

export function flatten(program) {
  const out = [];
  walk(program.instructions || [], (ins, depth) => out.push({ ins, depth }));
  return out;
}

export const METRICS = {
  sun: { label: 'sun', unit: 'sun' },
  time: { label: 'time', unit: 'seconds' },
  row: { label: 'invaders in row', needsRow: true, needsInvader: true },
  lawn: { label: 'invaders on the lawn', needsInvader: true },
  nearest: { label: 'closest invader in row is at column', needsRow: true },
  defeated: { label: 'invaders defeated' },
  plants: { label: 'my plants of type', needsPlant: true },
};

export const OPS = ['>=', '>', '<=', '<', '==', '!='];

function validateCondition(c, scenario, errors, id) {
  if (!c || typeof c !== 'object') {
    errors.push({ id, msg: 'A condition is missing.' });
    return;
  }
  if (c.type === 'and' || c.type === 'or') {
    if (!Array.isArray(c.conditions) || c.conditions.length < 1) {
      errors.push({ id, msg: c.type.toUpperCase() + ' needs at least one condition.' });
      return;
    }
    c.conditions.forEach((x) => validateCondition(x, scenario, errors, id));
    return;
  }
  if (c.type === 'not') {
    validateCondition(c.condition, scenario, errors, id);
    return;
  }
  if (c.type !== 'compare') {
    errors.push({ id, msg: 'Unknown condition.' });
    return;
  }
  const m = METRICS[c.m];
  if (!m) errors.push({ id, msg: 'Unknown thing to check: ' + c.m });
  if (OPS.indexOf(c.op) < 0) errors.push({ id, msg: 'Unknown comparison: ' + c.op });
  if (typeof c.v !== 'number' || !isFinite(c.v)) errors.push({ id, msg: 'A condition needs a number.' });
  if (m && m.needsRow && !(c.row >= 0 && c.row < ROWS)) errors.push({ id, msg: 'Pick a row.' });
  if (m && m.needsInvader && c.inv && c.inv !== 'any' && !INVADERS[c.inv])
    errors.push({ id, msg: 'Unknown invader.' });
  if (m && m.needsPlant && !PLANTS[c.plant]) errors.push({ id, msg: 'Unknown plant.' });
}

// Problems that stop a program from running at all. A plant that is merely too expensive is not
// an error: it waits for sun, like a real queue.
export function validateProgram(program, scenario) {
  const errors = [];
  const blocks = allowedBlocks(scenario);
  const rows = activeRows(scenario);
  const allowedPlants = scenario.plants || PLANT_ORDER;
  let count = 0;
  const ids = new Set();
  walk(program.instructions || [], (ins, depth) => {
    count++;
    if (!ins.id || ids.has(ins.id)) errors.push({ id: ins.id, msg: 'Two blocks share an id.' });
    ids.add(ins.id);
    if (depth >= MAX_DEPTH) errors.push({ id: ins.id, msg: 'Too many IF blocks inside each other.' });
    if (blocks.indexOf(ins.type) < 0) {
      errors.push({ id: ins.id, msg: 'This level does not use ' + ins.type.toUpperCase() + ' blocks.' });
      return;
    }
    if (ins.type === 'plant') {
      if (!PLANTS[ins.plant] || allowedPlants.indexOf(ins.plant) < 0)
        errors.push({ id: ins.id, msg: 'This level does not have that plant.' });
      if (rows.indexOf(ins.row) < 0) errors.push({ id: ins.id, msg: 'Nothing can grow in that row.' });
      if (!(ins.col >= 0 && ins.col < COLS)) errors.push({ id: ins.id, msg: 'That column is off the lawn.' });
    } else if (ins.type === 'wait') {
      if (!(ins.seconds > 0 && ins.seconds <= 300)) errors.push({ id: ins.id, msg: 'WAIT needs 1 to 300 seconds.' });
    } else if (ins.type === 'waitUntil' || ins.type === 'if') {
      validateCondition(ins.cond, scenario, errors, ins.id);
    }
  });
  if (count > MAX_INSTRUCTIONS) errors.push({ id: null, msg: 'Programs can have up to ' + MAX_INSTRUCTIONS + ' blocks.' });
  const limits = scenario.limits || {};
  const used = plantCounts(program);
  for (const id of Object.keys(limits))
    if ((used[id] || 0) > limits[id])
      errors.push({ id: null, msg: 'This level has only ' + limits[id] + ' ' + PLANTS[id].name + (limits[id] === 1 ? '' : 's') + '.' });
  return errors;
}

// How many PLANT blocks of each type a program has (counting both branches of every IF).
export function plantCounts(program) {
  const used = {};
  walk(program.instructions || [], (ins) => {
    if (ins.type === 'plant') used[ins.plant] = (used[ins.plant] || 0) + 1;
  });
  return used;
}

// ---- the simulation -----------------------------------------------------------------------

function compare(a, op, b) {
  if (a === null || a === undefined) return false; // "no invader" never compares true
  switch (op) {
    case '>=':
      return a >= b;
    case '>':
      return a > b;
    case '<=':
      return a <= b;
    case '<':
      return a < b;
    case '==':
      return a === b;
    case '!=':
      return a !== b;
    default:
      return false;
  }
}

function metricValue(S, c) {
  switch (c.m) {
    case 'sun':
      return S.sun;
    case 'time':
      return (S.tick * TICK_MS) / 1000;
    case 'row': {
      let n = 0;
      for (const v of S.invaders)
        if (v.hp > 0 && v.row === c.row && v.x <= G.visibleX && (!c.inv || c.inv === 'any' || v.type === c.inv)) n++;
      return n;
    }
    case 'lawn': {
      let n = 0;
      for (const v of S.invaders) if (v.hp > 0 && v.x <= G.visibleX && (!c.inv || c.inv === 'any' || v.type === c.inv)) n++;
      return n;
    }
    case 'nearest': {
      let best = null;
      for (const v of S.invaders) if (v.hp > 0 && v.row === c.row && v.x <= G.visibleX && (best === null || v.x < best)) best = v.x;
      return best === null ? null : Math.min(COLS, Math.max(1, Math.floor(best) + 1));
    }
    case 'defeated':
      return S.defeated;
    case 'plants': {
      let n = 0;
      for (const p of S.plants) if (p.hp > 0 && p.type === c.plant) n++;
      return n;
    }
    default:
      return null;
  }
}

export function evalCondition(S, c) {
  if (!c) return false;
  if (c.type === 'and') return c.conditions.every((x) => evalCondition(S, x));
  if (c.type === 'or') return c.conditions.some((x) => evalCondition(S, x));
  if (c.type === 'not') return !evalCondition(S, c.condition);
  return compare(metricValue(S, c), c.op, c.v);
}

// An invader whose body is over the tile, or which is close enough to be biting it, stops a plant
// from going in there. One that has already walked past the tile does not.
function invaderBlocksCell(v, row, col) {
  return v.hp > 0 && v.row === row && v.x > col - G.halfWidth && v.x < col + 0.5 + G.contact + G.halfWidth;
}

// Why a plant cannot go in right now, or null if it can.
function plantBlocker(S, ins, ignoreSun, ignoreCooldown) {
  const def = PLANTS[ins.plant];
  for (const p of S.plants) if (p.hp > 0 && p.row === ins.row && p.col === ins.col) return { kind: 'occupied', by: p.id };
  for (const v of S.invaders) if (invaderBlocksCell(v, ins.row, ins.col)) return { kind: 'invader', by: v.id };
  if (!ignoreCooldown && (S.seedReady[ins.plant] || 0) > S.tick) return { kind: 'cooldown', ready: S.seedReady[ins.plant] };
  if (!ignoreSun && S.sun < def.cost) return { kind: 'sun', cost: def.cost };
  return null;
}

function addPlant(S, ins) {
  const def = PLANTS[ins.plant];
  const ab = def.ability;
  const p = {
    id: S.nextId++,
    type: ins.plant,
    row: ins.row,
    col: ins.col,
    x: ins.col + 0.5,
    hp: def.hp,
    maxHp: def.hp,
    instr: ins.id,
    planted: S.tick,
    nextShot: S.tick,
    lastShot: -9999,
    nextSun: ab.type === 'producer' ? S.tick + msToTicks(ab.intervalMs) : 0,
    armAt: ab.type === 'mine' ? S.tick + msToTicks(ab.armMs) : 0,
    fuseAt: ab.type === 'bomb' ? S.tick + msToTicks(ab.fuseMs) : 0,
    consumed: false,
  };
  S.plants.push(p);
  S.sun -= def.cost;
  S.sunSpent += def.cost;
  S.seedReady[ins.plant] = S.tick + msToTicks(def.cooldownMs);
  S.stats.plants[p.id] = {
    id: p.id,
    type: p.type,
    row: p.row,
    col: p.col,
    instr: ins.id,
    planted: S.tick,
    ended: null,
    end: null,
    damage: 0,
    kills: 0,
    sun: 0,
    eatenBy: null,
  };
  S.events.push({ tick: S.tick, kind: 'plant', instr: ins.id, plant: ins.plant, row: ins.row, col: ins.col, id: p.id, cost: def.cost, sun: S.sun });
  return p;
}

const sameWhy = (a, b) =>
  a === b ||
  (a && b && a.id === b.id && a.kind === b.kind && a.cost === b.cost && a.ready === b.ready && a.until === b.until);

// Run the program until it has to wait. Returns the cursor: the block it is waiting on and why.
function runStrategy(S, ctx) {
  const frames = S.frames;
  let transitions = 0;
  let bought = false;
  while (frames.length) {
    const top = frames[frames.length - 1];
    if (top.i >= top.list.length) {
      frames.pop();
      continue;
    }
    if (transitions++ > MAX_TRANSITIONS) return { id: top.list[top.i].id, kind: 'busy' };
    const ins = top.list[top.i];
    if (ins.type === 'plant') {
      if (ctx.formation) {
        const block = plantBlocker(S, ins, true, true);
        const cost = PLANTS[ins.plant].cost;
        if (block) {
          S.events.push({ tick: S.tick, kind: 'skip', instr: ins.id, why: block.kind });
          S.instr[ins.id] = { status: 'skipped', tick: S.tick, why: block.kind };
        } else if (S.sun < cost) {
          S.events.push({ tick: S.tick, kind: 'skip', instr: ins.id, why: 'budget' });
          S.instr[ins.id] = { status: 'skipped', tick: S.tick, why: 'budget' };
        } else {
          addPlant(S, ins);
          S.instr[ins.id] = { status: 'done', tick: S.tick, waited: 0 };
        }
        top.i++;
        continue;
      }
      if (bought) return { id: ins.id, kind: 'nextTick' };
      const block = plantBlocker(S, ins, false, false);
      if (!block) {
        addPlant(S, ins);
        const st = S.instr[ins.id];
        S.instr[ins.id] = { status: 'done', tick: S.tick, waited: st && st.since !== undefined ? S.tick - st.since : 0 };
        bought = true;
        top.i++;
        continue;
      }
      if ((block.kind === 'occupied' || block.kind === 'invader') && ins.failure === 'skip') {
        S.events.push({ tick: S.tick, kind: 'skip', instr: ins.id, why: block.kind });
        S.instr[ins.id] = { status: 'skipped', tick: S.tick, why: block.kind };
        top.i++;
        continue;
      }
      if (!S.instr[ins.id]) S.instr[ins.id] = { status: 'waiting', since: S.tick };
      return { id: ins.id, kind: block.kind, cost: block.cost, ready: block.ready };
    }
    if (ins.type === 'wait') {
      if (top.until === undefined) {
        top.until = S.tick + msToTicks(ins.seconds * 1000);
        S.instr[ins.id] = { status: 'waiting', since: S.tick };
      }
      if (S.tick >= top.until) {
        S.instr[ins.id] = { status: 'done', tick: S.tick, waited: S.tick - S.instr[ins.id].since };
        top.until = undefined;
        top.i++;
        continue;
      }
      return { id: ins.id, kind: 'timer', until: top.until };
    }
    if (ins.type === 'waitUntil') {
      if (evalCondition(S, ins.cond)) {
        const st = S.instr[ins.id];
        S.instr[ins.id] = { status: 'done', tick: S.tick, waited: st ? S.tick - st.since : 0 };
        S.events.push({ tick: S.tick, kind: 'until', instr: ins.id });
        top.i++;
        continue;
      }
      if (!S.instr[ins.id]) S.instr[ins.id] = { status: 'waiting', since: S.tick };
      return { id: ins.id, kind: 'cond' };
    }
    if (ins.type === 'if') {
      const yes = evalCondition(S, ins.cond);
      S.instr[ins.id] = { status: 'done', tick: S.tick, branch: yes ? 'then' : 'else' };
      S.events.push({ tick: S.tick, kind: 'if', instr: ins.id, branch: yes ? 'then' : 'else' });
      top.i++;
      const list = (yes ? ins.then : ins.else) || [];
      if (list.length) frames.push({ list, i: 0 });
      continue;
    }
    top.i++; // unknown block: validation stops these, so just move on
  }
  return null;
}

// Options:
//   trial    which trial of a mystery scenario (0-based)
//   record   keep a snapshot of every tick (default true)
//   hpScale  multiply every invader's health (for balance testing)
export function simulate(scenario, program, options = {}) {
  const trial = options.trial || 0;
  const record = options.record !== false;
  const hpScale = options.hpScale || 1;
  const formation = scenario.mode === 'formation';
  const schedule = buildSchedule(scenario, trial);
  const maxTicks = msToTicks(scenario.maxMs || 180000);
  const passive = !formation && scenario.passiveSun ? scenario.passiveSun : null;
  const passiveEvery = passive ? msToTicks(passive.intervalMs) : 0;
  const errors = validateProgram(program, scenario);

  const S = {
    tick: 0,
    sun: scenario.initialSun || 0,
    nextId: 1,
    plants: [],
    invaders: [],
    projectiles: [],
    seedReady: {},
    spawnIdx: 0,
    defeated: 0,
    sunCollected: 0,
    sunSpent: 0,
    frames: errors.length ? [] : [{ list: program.instructions || [], i: 0 }],
    instr: {},
    events: [],
    stats: { plants: {}, invaders: {} },
    closestX: G.spawnX,
  };
  const snapshots = [];
  const cursors = [];
  let cursor = null;
  let outcome = null;
  let breach = null;
  const waveStarts = new Set();

  for (;;) {
    const tick = S.tick;
    const explosions = [];

    // 1. spawns and sun
    while (S.spawnIdx < schedule.length && schedule[S.spawnIdx].tick <= tick) {
      const sp = schedule[S.spawnIdx++];
      const def = INVADERS[sp.type];
      const v = {
        id: S.nextId++,
        type: sp.type,
        row: sp.row,
        x: G.spawnX,
        hp: def.hp * hpScale,
        maxHp: def.hp * hpScale,
        slowUntil: -1,
        biting: 0,
        lastHitBy: 0,
        wave: sp.wave,
      };
      S.invaders.push(v);
      S.stats.invaders[v.id] = { id: v.id, type: v.type, row: v.row, spawned: tick, ended: null, by: null, minX: v.x, wave: sp.wave, mystery: sp.mystery };
      if (!waveStarts.has(sp.wave)) {
        waveStarts.add(sp.wave);
        S.events.push({ tick, kind: 'wave', wave: sp.wave, label: (scenario.waves[sp.wave] || {}).label || '' });
      }
      S.events.push({ tick, kind: 'spawn', id: v.id, inv: v.type, row: v.row, mystery: sp.mystery });
    }
    if (passive && tick > 0 && tick % passiveEvery === 0) {
      S.sun += passive.amount;
      S.sunCollected += passive.amount;
      S.events.push({ tick, kind: 'sun', from: 0, amount: passive.amount, sun: S.sun });
    }
    for (const p of S.plants) {
      if (p.hp > 0 && p.nextSun && tick >= p.nextSun) {
        const amount = PLANTS[p.type].ability.amount;
        S.sun += amount;
        S.sunCollected += amount;
        S.stats.plants[p.id].sun += amount;
        p.nextSun += msToTicks(PLANTS[p.type].ability.intervalMs);
        S.events.push({ tick, kind: 'sun', from: p.id, row: p.row, col: p.col, amount, sun: S.sun });
      }
    }

    // 2. strategy
    if (S.frames.length || (formation && tick === 0)) {
      const c = runStrategy(S, { formation: formation && tick === 0 });
      if (formation) S.frames = [];
      if (!sameWhy(c, cursor)) cursor = c;
    } else if (cursor) {
      cursor = null;
    }

    // 3. plant updates
    for (const p of S.plants) {
      if (p.hp <= 0 || p.consumed) continue;
      const ab = PLANTS[p.type].ability;
      if (ab.type === 'mine') {
        if (tick === p.armAt) S.events.push({ tick, kind: 'armed', id: p.id, row: p.row, col: p.col });
        if (tick >= p.armAt) {
          let touched = false;
          for (const v of S.invaders)
            if (v.hp > 0 && v.row === p.row && v.x <= p.x + G.contact + 0.05 && v.x >= p.x - G.halfWidth) touched = true;
          if (touched) {
            explosions.push({ source: p, rows: [p.row], from: p.x - ab.reachBack, to: p.x + ab.reachFront, damage: ab.damage });
            p.consumed = true;
          }
        }
      } else if (ab.type === 'bomb') {
        if (tick >= p.fuseAt) {
          const rows = [];
          for (let r = p.row - ab.rowsEachSide; r <= p.row + ab.rowsEachSide; r++) if (r >= 0 && r < ROWS) rows.push(r);
          explosions.push({ source: p, rows, from: p.x - ab.reach, to: p.x + ab.reach, damage: ab.damage });
          p.consumed = true;
        }
      } else if (ab.type === 'shooter') {
        if (tick < p.nextShot) continue;
        let target = false;
        for (const v of S.invaders)
          if (v.hp > 0 && v.row === p.row && v.x >= p.x - 0.2 && v.x <= G.visibleX) {
            target = true;
            break;
          }
        if (target) {
          S.projectiles.push({
            id: S.nextId++,
            row: p.row,
            x: p.x + G.projectileStartOffset - ab.speed * DT,
            from: p.id,
            damage: ab.damage,
            speed: ab.speed,
            slow: ab.slow || null,
          });
          p.nextShot = tick + msToTicks(ab.intervalMs);
          p.lastShot = tick;
        }
      }
    }

    // 4. movement and combat: seeds first (nearest invader in the swept span is hit), then invaders
    const keep = [];
    for (const s of S.projectiles) {
      const x0 = s.x;
      const x1 = s.x + s.speed * DT;
      let hit = null;
      for (const v of S.invaders) {
        if (v.hp <= 0 || v.row !== s.row) continue;
        if (v.x - G.halfWidth <= x1 && v.x + G.halfWidth >= x0) {
          if (!hit || v.x < hit.x - EPS || (Math.abs(v.x - hit.x) <= EPS && v.id < hit.id)) hit = v;
        }
      }
      if (hit) {
        const dealt = Math.min(hit.hp, s.damage);
        hit.hp -= s.damage;
        hit.lastHitBy = s.from;
        const ps = S.stats.plants[s.from];
        if (ps) ps.damage += dealt;
        if (s.slow) {
          if (hit.slowUntil < tick) S.events.push({ tick, kind: 'slow', id: hit.id, row: hit.row });
          hit.slowUntil = tick + msToTicks(s.slow.ms);
        }
        S.events.push({ tick, kind: 'hit', id: hit.id, row: hit.row, x: hit.x, frost: !!s.slow });
        continue;
      }
      s.x = x1;
      if (s.x < COLS + 0.6) keep.push(s);
    }
    S.projectiles = keep;

    for (const v of S.invaders) {
      if (v.hp <= 0) continue;
      const def = INVADERS[v.type];
      const slowed = v.slowUntil >= tick;
      const mult = slowed ? 0.5 : 1;
      let block = null;
      for (const p of S.plants) {
        if (p.hp <= 0 || p.consumed || p.row !== v.row) continue;
        if (p.x + G.contact <= v.x + EPS && (!block || p.x > block.x)) block = p;
      }
      const step = def.speed * mult * DT;
      if (block && v.x - step <= block.x + G.contact + EPS) {
        v.x = block.x + G.contact;
        v.biting = block.id;
        block.hp -= def.bite * mult * DT;
        if (block.hp <= 0 && !S.stats.plants[block.id].eatenBy) S.stats.plants[block.id].eatenBy = v.id;
      } else {
        v.x -= step;
        v.biting = 0;
      }
      const st = S.stats.invaders[v.id];
      if (v.x < st.minX) st.minX = v.x;
      if (v.x < S.closestX) S.closestX = v.x;
    }

    // 5. damage and cleanup
    for (const e of explosions) {
      const hits = [];
      for (const v of S.invaders) {
        if (v.hp <= 0 || e.rows.indexOf(v.row) < 0) continue;
        if (v.x + G.halfWidth >= e.from && v.x - G.halfWidth <= e.to && v.x <= G.spawnX) {
          const dealt = Math.min(v.hp, e.damage);
          v.hp -= e.damage;
          v.lastHitBy = e.source.id;
          S.stats.plants[e.source.id].damage += dealt;
          hits.push(v.id);
        }
      }
      S.events.push({
        tick,
        kind: 'boom',
        id: e.source.id,
        plant: e.source.type,
        row: e.source.row,
        col: e.source.col,
        rows: e.rows,
        hits,
      });
    }
    const alive = [];
    for (const v of S.invaders) {
      if (v.hp > 0) {
        alive.push(v);
        continue;
      }
      S.defeated++;
      const st = S.stats.invaders[v.id];
      st.ended = tick;
      st.by = v.lastHitBy;
      const ps = S.stats.plants[v.lastHitBy];
      if (ps) ps.kills++;
      S.events.push({ tick, kind: 'defeat', id: v.id, inv: v.type, row: v.row, x: v.x, by: v.lastHitBy });
    }
    S.invaders = alive;
    const living = [];
    for (const p of S.plants) {
      if (p.consumed) {
        const st = S.stats.plants[p.id];
        st.ended = tick;
        st.end = 'burst';
        continue;
      }
      if (p.hp <= 0) {
        const st = S.stats.plants[p.id];
        st.ended = tick;
        st.end = 'eaten';
        S.events.push({ tick, kind: 'lost', id: p.id, plant: p.type, row: p.row, col: p.col, by: st.eatenBy });
        continue;
      }
      living.push(p);
    }
    S.plants = living;

    // 6. outcome
    for (const v of S.invaders) {
      if (v.x <= G.breachX) {
        breach = { tick, row: v.row, id: v.id, inv: v.type };
        outcome = 'lose';
        S.events.push({ tick, kind: 'breach', id: v.id, inv: v.type, row: v.row });
        break;
      }
    }
    if (!outcome && S.spawnIdx >= schedule.length && S.invaders.length === 0) {
      outcome = 'win';
      S.events.push({ tick, kind: 'win' });
    }
    if (!outcome && tick >= maxTicks) {
      outcome = 'timeout';
      S.events.push({ tick, kind: 'timeout' });
    }

    if (record) {
      snapshots.push(snapshot(S));
      cursors.push(cursor);
    }
    if (outcome) break;
    S.tick++;
  }

  for (const p of S.plants) {
    const st = S.stats.plants[p.id];
    if (st.ended === null) st.end = 'alive';
  }

  return {
    engine: 'garden-v1',
    scenarioId: scenario.id,
    formation,
    trial,
    hpScale,
    errors,
    schedule,
    outcome,
    breach,
    endTick: S.tick,
    snapshots,
    cursors,
    events: S.events,
    instr: S.instr,
    stats: S.stats,
    totals: {
      invaders: schedule.length,
      spawned: S.spawnIdx,
      defeated: S.defeated,
      plantsPlaced: Object.keys(S.stats.plants).length,
      plantsLost: S.events.filter((e) => e.kind === 'lost').length,
      sunCollected: S.sunCollected,
      sunSpent: S.sunSpent,
      sunLeft: S.sun,
      closestX: S.closestX,
    },
    unfinished: S.frames.length > 0 ? cursor : null,
  };
}

// A compact copy of one tick, for the replay. Plants: [id, type, row, col, hp, state, lastShot]
// where state is 0 growing, 1 armed (Puffball), 2 fusing (Boom Berry). Invaders: [id, type, row,
// x, hp, slowed, biting]. Seeds: [id, row, x, frost].
function snapshot(S) {
  const P = [];
  for (const p of S.plants) {
    if (p.consumed) continue;
    const ab = PLANTS[p.type].ability;
    let state = 0;
    if (ab.type === 'mine' && S.tick >= p.armAt) state = 1;
    if (ab.type === 'bomb') state = 2;
    P.push([p.id, PLANT_INDEX[p.type], p.row, p.col, Math.max(0, Math.round(p.hp)), state, p.lastShot, p.planted]);
  }
  const I = [];
  for (const v of S.invaders)
    I.push([v.id, INVADER_INDEX[v.type], v.row, v.x, Math.max(0, Math.round(v.hp)), v.slowUntil >= S.tick ? 1 : 0, v.biting, v.maxHp]);
  const J = [];
  for (const s of S.projectiles) J.push([s.id, s.row, s.x, s.slow ? 1 : 0]);
  return { sun: S.sun, P, I, J };
}

// Run every trial of a scenario. A level is passed only when every trial is a win.
export function simulateAll(scenario, program, options = {}) {
  const runs = [];
  for (let t = 0; t < trialCount(scenario); t++) runs.push(simulate(scenario, program, Object.assign({}, options, { trial: t })));
  return runs;
}

export function passed(runs) {
  return runs.length > 0 && runs.every((r) => r.outcome === 'win');
}
