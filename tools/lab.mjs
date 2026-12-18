// Shared helpers for the balance tools: plans as compact "genomes", a search for the strongest
// plan, and generators for the kind of plan a child might make.
//
// A plan's STRENGTH is the largest multiplier on every invader's health that it still beats (in
// every trial). Strength 1.25 means the plan would still win if the invaders were 25% tougher,
// which is the same as saying a plan only 80% as effective would still just win.

import { simulate, trialCount, activeRows } from '../js/engine.js';
import { PLANTS, COLS } from '../js/data.js';

export function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (rnd, list) => list[Math.floor(rnd() * list.length)];
const randint = (rnd, a, b) => a + Math.floor(rnd() * (b - a + 1));
function weighted(rnd, items, weights) {
  let total = 0;
  for (const w of weights) total += w;
  let r = rnd() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r < 0) return items[i];
  }
  return items[items.length - 1];
}

// ---- genomes ----------------------------------------------------------------------------------
// P plant  { k:'P', plant, row, col }
// W wait   { k:'W', s }
// T wait until time >= s            { k:'T', s }
// R wait until row has >= n invaders  { k:'R', row, n }
// C choose: wait until an invader of `inv` shows up in one of `rows`, then plant in that row
//           { k:'C', plant, rows, inv, col }

export function context(level) {
  const rows = activeRows(level);
  const mystery = [];
  const seen = new Set();
  const threat = {};
  rows.forEach((r) => (threat[r] = 0));
  for (const w of level.waves)
    for (const s of w.spawns) {
      if (s.row && typeof s.row === 'object') {
        const key = (s.row.group || '') + s.row.pick.join(',') + s.type;
        if (!seen.has(key)) {
          seen.add(key);
          mystery.push({ rows: s.row.pick, inv: s.type });
        }
        s.row.pick.forEach((r) => (threat[r] = (threat[r] || 0) + 1 / s.row.pick.length));
      } else threat[s.row] = (threat[s.row] || 0) + 1;
    }
  return { level, mode: level.mode, rows, plants: level.plants, mystery, threat };
}

let uid = 0;
const nid = () => 'g' + uid++;

export function compile(genome) {
  const out = [];
  for (const g of genome) {
    if (g.k === 'P') out.push({ id: nid(), type: 'plant', plant: g.plant, row: g.row, col: g.col, failure: 'wait' });
    else if (g.k === 'W') out.push({ id: nid(), type: 'wait', seconds: g.s });
    else if (g.k === 'T') out.push({ id: nid(), type: 'waitUntil', cond: { type: 'compare', m: 'time', op: '>=', v: g.s } });
    else if (g.k === 'R')
      out.push({ id: nid(), type: 'waitUntil', cond: { type: 'compare', m: 'row', row: g.row, inv: 'any', op: '>=', v: g.n } });
    else if (g.k === 'C') {
      const seen = (r) => ({ type: 'compare', m: 'row', row: r, inv: g.inv, op: '>', v: 0 });
      out.push({ id: nid(), type: 'waitUntil', cond: { type: 'or', conditions: g.rows.map(seen) } });
      let tail = [{ id: nid(), type: 'plant', plant: g.plant, row: g.rows[g.rows.length - 1], col: g.col, failure: 'wait' }];
      for (let i = g.rows.length - 2; i >= 0; i--) {
        tail = [
          {
            id: nid(),
            type: 'if',
            cond: seen(g.rows[i]),
            then: [{ id: nid(), type: 'plant', plant: g.plant, row: g.rows[i], col: g.col, failure: 'wait' }],
            else: tail,
          },
        ];
      }
      out.push(...tail);
    }
  }
  return { version: 1, instructions: out };
}

export function describe(genome) {
  return genome
    .map((g) => {
      if (g.k === 'P') return g.plant + '@R' + (g.row + 1) + 'C' + (g.col + 1);
      if (g.k === 'W') return 'wait' + g.s;
      if (g.k === 'T') return 'until t>=' + g.s;
      if (g.k === 'R') return 'until R' + (g.row + 1) + '>=' + g.n;
      if (g.k === 'C') return 'choose ' + g.plant + '@R' + g.rows.map((r) => r + 1).join('/') + 'C' + (g.col + 1) + ' on ' + g.inv;
      return '?';
    })
    .join(', ');
}

// ---- measuring -----------------------------------------------------------------------------

export function passesAt(level, program, scale) {
  const n = trialCount(level);
  for (let t = 0; t < n; t++) {
    const r = simulate(level, program, { record: false, hpScale: scale, trial: t });
    if (r.outcome !== 'win') return false;
  }
  return true;
}

export function strength(level, program, iterations = 9, hi = 4) {
  if (passesAt(level, program, hi)) return hi;
  let lo = 0;
  for (let i = 0; i < iterations; i++) {
    const mid = (lo + hi) / 2;
    if (passesAt(level, program, mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

// ---- searching ------------------------------------------------------------------------------

function randomGene(ctx, rnd) {
  const r = rnd();
  if (ctx.mode === 'program') {
    if (r < 0.08) return { k: 'W', s: pick(rnd, [5, 10, 15, 20, 30, 40, 60]) };
    if (r < 0.16) return { k: 'T', s: randint(rnd, 2, 36) * 5 };
    if (r < 0.22) return { k: 'R', row: pick(rnd, ctx.rows), n: randint(rnd, 1, 4) };
    if (ctx.mystery.length && r < 0.4) {
      const m = pick(rnd, ctx.mystery);
      return { k: 'C', plant: pick(rnd, ctx.plants), rows: m.rows, inv: m.inv, col: randint(rnd, 0, COLS - 1) };
    }
  }
  return { k: 'P', plant: pick(rnd, ctx.plants), row: pick(rnd, ctx.rows), col: randint(rnd, 0, COLS - 1) };
}

function tweak(g, ctx, rnd) {
  const c = Object.assign({}, g);
  if (c.k === 'P' || c.k === 'C') {
    const r = rnd();
    if (r < 0.45) c.col = Math.max(0, Math.min(COLS - 1, c.col + pick(rnd, [-2, -1, 1, 2])));
    else if (r < 0.7 && c.k === 'P') c.row = pick(rnd, ctx.rows);
    else c.plant = pick(rnd, ctx.plants);
  } else if (c.k === 'W') c.s = Math.max(1, c.s + pick(rnd, [-10, -5, 5, 10]));
  else if (c.k === 'T') c.s = Math.max(1, c.s + pick(rnd, [-10, -5, 5, 10]));
  else if (c.k === 'R') {
    if (rnd() < 0.5) c.n = Math.max(1, c.n + pick(rnd, [-1, 1]));
    else c.row = pick(rnd, ctx.rows);
  }
  return c;
}

export function mutate(genome, ctx, rnd) {
  const g = genome.slice();
  const r = rnd();
  if (g.length === 0 || r < 0.18) g.splice(randint(rnd, 0, g.length), 0, randomGene(ctx, rnd));
  else if (r < 0.32 && g.length > 1) g.splice(randint(rnd, 0, g.length - 1), 1);
  else if (r < 0.75) {
    const i = randint(rnd, 0, g.length - 1);
    g[i] = tweak(g[i], ctx, rnd);
  } else if (r < 0.88 && g.length > 1) {
    const i = randint(rnd, 0, g.length - 2);
    const t = g[i];
    g[i] = g[i + 1];
    g[i + 1] = t;
  } else if (g.length > 1) {
    const i = randint(rnd, 0, g.length - 1);
    const [x] = g.splice(i, 1);
    g.splice(randint(rnd, 0, g.length), 0, x);
  }
  return g;
}

// How far a losing plan got, in [0, 1): the share of invaders defeated and of the battle survived,
// averaged over the trials. It lets the search climb out of plans that lose at any health.
export function partial(level, program) {
  const n = trialCount(level);
  let total = 0;
  for (let t = 0; t < n; t++) {
    const r = simulate(level, program, { record: false, trial: t });
    if (r.errors.length) return 0;
    const last = r.schedule.length ? r.schedule[r.schedule.length - 1].tick + 800 : 1;
    total += 0.6 * (r.totals.defeated / Math.max(1, r.totals.invaders)) + 0.39 * Math.min(1, r.endTick / last);
  }
  return total / n;
}

// The search's score: strength, or for a plan that loses even against the weakest invaders, a
// tiny score for how far it got.
export function fitness(level, program) {
  const s = strength(level, program, 8);
  return s > 0 ? s : 0.01 * partial(level, program);
}

// Simulated annealing on strength, from a few starting plans.
export function search(level, { seed = 1, iterations = 2500, starts = [], log = false } = {}) {
  const ctx = context(level);
  const rnd = rng(seed);
  const score = (genome) => fitness(level, compile(genome));
  let best = null;
  let bestS = -1;
  const seeds = starts.length ? starts : [kidGenome(ctx, rnd)];
  for (const start of seeds) {
    let cur = start;
    let curS = score(cur);
    if (curS > bestS) {
      best = cur;
      bestS = curS;
    }
    const n = Math.round(iterations / seeds.length);
    for (let i = 0; i < n; i++) {
      const temp = 0.08 * Math.pow(0.02 / 0.08, i / n);
      const cand = mutate(cur, ctx, rnd);
      const s = score(cand);
      if (s >= curS || rnd() < Math.exp((s - curS) / temp)) {
        cur = cand;
        curS = s;
      }
      if (s > bestS || (s === bestS && cand.length < best.length)) {
        best = cand;
        bestS = s;
      }
      if (log && i % 500 === 0) console.error('  iter', i, 'cur', curS.toFixed(3), 'best', bestS.toFixed(3));
    }
  }
  return { genome: best, strength: strength(level, compile(best), 12) };
}

// ---- plans a child might make -------------------------------------------------------------------
// A child who has read the wave preview: plants go more often in the rows with more invaders,
// shooters and Sunblooms lean towards the house, Hedges towards the invaders. Formation plans
// spend the budget; queue plans buy 4 to 14 plants in no particular order.

const COL_W = {
  sunbloom: [5, 4, 3, 2, 1, 1, 1, 0.5, 0.5],
  spitter: [4, 4, 3, 3, 2, 2, 1, 1, 1],
  frost: [4, 4, 3, 3, 2, 2, 1, 1, 1],
  hedge: [0.5, 1, 1, 2, 2, 3, 3, 3, 2],
  puffball: [1, 1, 1, 1, 1, 1, 1, 1, 1],
  boomberry: [1, 1, 1, 1, 1, 1, 1, 1, 1],
};
const PLANT_W = { sunbloom: 3, spitter: 4, hedge: 2, puffball: 1.5, boomberry: 1, frost: 1.5 };

// A careful child also makes sure every row that has invaders gets a shooter near the house
// first, and (when there are Sunblooms) buys a couple of them early.
export function kidGenome(ctx, rnd, careful = false) {
  const rowW = ctx.rows.map((r) => 0.5 + (ctx.threat[r] || 0));
  const genes = [];
  const place = (plant, row) => ({
    k: 'P',
    plant,
    row: row === undefined ? weighted(rnd, ctx.rows, rowW) : row,
    col: weighted(rnd, [0, 1, 2, 3, 4, 5, 6, 7, 8], COL_W[plant]),
  });
  const pw = ctx.plants.map((p) => PLANT_W[p] || 1);
  const limits = ctx.level.limits || {};
  const used = {};
  const can = (plant) => !(limits[plant] >= 0) || (used[plant] || 0) < limits[plant];
  const threatened = ctx.rows.filter((r) => ctx.threat[r] > 0);
  if (ctx.mode === 'formation') {
    let budget = ctx.level.initialSun;
    if (careful)
      for (const r of threatened) {
        if (budget < PLANTS.spitter.cost) break;
        budget -= PLANTS.spitter.cost;
        genes.push({ k: 'P', plant: 'spitter', row: r, col: randint(rnd, 0, 2) });
      }
    for (let tries = 0; tries < 40 && budget > 0; tries++) {
      const plant = weighted(rnd, ctx.plants, pw);
      if (PLANTS[plant].cost > budget || !can(plant)) continue;
      budget -= PLANTS[plant].cost;
      used[plant] = (used[plant] || 0) + 1;
      genes.push(place(plant));
    }
    return genes;
  }
  if (careful) {
    const blooms = ctx.plants.includes('sunbloom') ? randint(rnd, 1, 4) : 0;
    const shooters = threatened.map((r) => ({ k: 'P', plant: 'spitter', row: r, col: randint(rnd, 0, 2) }));
    for (let i = 0; i < blooms; i++) shooters.splice(randint(rnd, 0, shooters.length), 0, place('sunbloom'));
    genes.push(...shooters);
    const extra = randint(rnd, 2, 8);
    for (let i = 0; i < extra; i++) {
      if (ctx.mode === 'program' && rnd() < 0.15) genes.push(randomGene(ctx, rnd));
      else genes.push(place(weighted(rnd, ctx.plants, pw)));
    }
    return genes;
  }
  const n = randint(rnd, 4, 14);
  for (let i = 0; i < n; i++) {
    if (ctx.mode === 'program' && rnd() < 0.12) genes.push(randomGene(ctx, rnd));
    else genes.push(place(weighted(rnd, ctx.plants, pw)));
  }
  return genes;
}

// ---- thoughtful plans ---------------------------------------------------------------------------
// The shape of plan a child who has read the wave plan tends to make: some Sunblooms near the
// house, a shooter for each row in the order the rows are first attacked, then more shooters
// row by row, a Hedge or two in the busiest rows, a trap for each heavy invader. `noise` then
// makes the small slips a child makes (a swapped line, a column out by one).

function firstThreats(ctx) {
  const first = {};
  for (const w of ctx.level.waves)
    for (const s of w.spawns) {
      const t = w.startMs + (s.offsetMs || 0);
      const rows = s.row && typeof s.row === 'object' ? s.row.pick : [s.row];
      for (const r of rows) if (first[r] === undefined || t < first[r]) first[r] = t;
    }
  return first;
}

export function thoughtfulGenome(ctx, rnd, noise = 0) {
  const has = (p) => ctx.plants.includes(p);
  const first = firstThreats(ctx);
  const rows = ctx.rows.filter((r) => first[r] !== undefined).sort((a, b) => first[a] - first[b]);
  const heavy = {};
  for (const w of ctx.level.waves)
    for (const s of w.spawns)
      if (s.type === 'beetle' && !(s.row && typeof s.row === 'object')) heavy[s.row] = (heavy[s.row] || 0) + 1;
  const genes = [];
  const shooter = () => (has('frost') && rnd() < 0.25 ? 'frost' : 'spitter');
  if (ctx.mode === 'formation') {
    let budget = ctx.level.initialSun;
    const limits = ctx.level.limits || {};
    let traps = 0;
    const cols = {};
    let round = 0;
    while (budget >= 50 && round < 8) {
      for (const r of rows) {
        const busy = (ctx.threat[r] || 0) / Math.max(...rows.map((x) => ctx.threat[x] || 0));
        if (round > 0 && rnd() > busy + 0.2) continue;
        let plant = 'spitter';
        if (round > 0 && has('hedge') && rnd() < 0.3) plant = 'hedge';
        if (has('puffball') && rnd() < 0.3 && traps < (limits.puffball ?? 99)) plant = 'puffball';
        if (PLANTS[plant].cost > budget) plant = budget >= 50 && has('hedge') ? 'hedge' : null;
        if (!plant) continue;
        if (plant === 'puffball') traps++;
        budget -= PLANTS[plant].cost;
        const col = plant === 'hedge' ? randint(rnd, 4, 7) : plant === 'puffball' ? randint(rnd, 2, 5) : (cols[r] = (cols[r] ?? -1) + 1);
        genes.push({ k: 'P', plant, row: r, col: Math.min(COLS - 1, col) });
        if (budget < 25) break;
      }
      round++;
    }
    return jitter(genes, ctx, rnd, noise);
  }
  const blooms = has('sunbloom') ? randint(rnd, 1, Math.min(6, 2 + rows.length)) : 0;
  const early = rows.length && first[rows[0]] < 20000;
  const taken = new Set();
  const free = (r, c) => {
    while (c < COLS - 1 && taken.has(r * 10 + c)) c++;
    taken.add(r * 10 + c);
    return c;
  };
  const cols = {};
  const nextCol = (r) => (cols[r] = free(r, (cols[r] ?? (blooms > 0 ? 0 : -1)) + 1));
  const bloomGenes = [];
  for (let i = 0; i < blooms; i++) {
    const row = rows[i % rows.length];
    bloomGenes.push({ k: 'P', plant: 'sunbloom', row, col: free(row, 0) });
  }
  if (early) genes.push({ k: 'P', plant: 'spitter', row: rows[0], col: nextCol(rows[0]) });
  const firstBlooms = randint(rnd, Math.min(1, blooms), blooms);
  genes.push(...bloomGenes.slice(0, firstBlooms));
  const later = bloomGenes.slice(firstBlooms);
  for (const r of rows) {
    if (early && r === rows[0]) continue;
    genes.push({ k: 'P', plant: shooter(), row: r, col: nextCol(r) });
    if (later.length && rnd() < 0.5) genes.push(later.shift());
  }
  genes.push(...later);
  for (const m of ctx.mystery) {
    const plant = m.inv === 'beetle' ? (has('puffball') && rnd() < 0.5 ? 'puffball' : has('boomberry') ? 'boomberry' : 'spitter') : shooter();
    const col = plant === 'puffball' ? randint(rnd, 3, 5) : plant === 'boomberry' ? randint(rnd, 4, 6) : randint(rnd, 3, 4);
    m.rows.forEach((r) => taken.add(r * 10 + col));
    genes.push({ k: 'C', plant, rows: m.rows, inv: m.inv, col });
  }
  for (const r of Object.keys(heavy).map(Number)) {
    if (has('puffball') && rnd() < 0.6) genes.push({ k: 'P', plant: 'puffball', row: r, col: free(r, randint(rnd, 3, 5)) });
    else if (has('boomberry')) {
      if (ctx.mode === 'program') genes.push({ k: 'R', row: r, n: 1 });
      genes.push({ k: 'P', plant: 'boomberry', row: r, col: free(r, randint(rnd, 4, 6)) });
    }
  }
  const top = Math.max(...rows.map((x) => ctx.threat[x] || 0));
  if (has('boomberry') && !Object.keys(heavy).length && rnd() < 0.6) {
    const busiest = rows.slice().sort((a, b) => (ctx.threat[b] || 0) - (ctx.threat[a] || 0))[0];
    if (ctx.mode === 'program') genes.push({ k: 'R', row: busiest, n: randint(rnd, 2, 4) });
    genes.push({ k: 'P', plant: 'boomberry', row: busiest, col: free(busiest, randint(rnd, 3, 6)) });
  }
  const rounds = randint(rnd, 3, 6);
  for (let k = 0; k < rounds; k++)
    for (const r of rows) {
      if (rnd() > 0.35 + (ctx.threat[r] || 0) / top) continue;
      if (has('hedge') && k > 0 && rnd() < 0.25) genes.push({ k: 'P', plant: 'hedge', row: r, col: free(r, randint(rnd, 5, 7)) });
      else genes.push({ k: 'P', plant: shooter(), row: r, col: nextCol(r) });
    }
  return jitter(genes, ctx, rnd, noise);
}

function jitter(genes, ctx, rnd, noise) {
  const g = genes.slice();
  for (let i = 0; i < g.length; i++) {
    if (rnd() < noise && i + 1 < g.length) {
      const t = g[i];
      g[i] = g[i + 1];
      g[i + 1] = t;
    }
    if (rnd() < noise && g[i].k === 'P') g[i] = Object.assign({}, g[i], { col: Math.max(0, Math.min(COLS - 1, g[i].col + pick(rnd, [-1, 1]))) });
  }
  return g;
}

export function winRate(level, genomes) {
  let wins = 0;
  for (const g of genomes) if (passesAt(level, compile(g), 1)) wins++;
  return wins / genomes.length;
}

export function neighbours(genome, ctx, rnd, n) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(mutate(genome, ctx, rnd));
  return out;
}
