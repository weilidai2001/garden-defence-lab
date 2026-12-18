// Balance check for the built-in levels.
//
//   node tools/balance.mjs [level-id ...] [--seed 1] [--iters 2500] [--kids 300] [--save]
//
// For each level it:
//   1. searches for the strongest plan it can find (simulated annealing on STRENGTH, the largest
//      multiplier on invader health the plan still beats in every trial);
//   2. checks the best plan's near neighbours (one small change each) at normal health;
//   3. plays a few hundred plans of the kind a child might make, and counts the wins.
//
// Targets: best strength 1.2-1.45 (a plan 80% as good as the best still wins), most one-change
// neighbours still win, and child-style plans win sometimes but not mostly (fewer later on).
// Run each level with two seeds to see how much the search itself varies.

import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { LEVELS } from '../js/levels.js';
import { compile, context, describe, fitness, kidGenome, neighbours, rng, search, strength, thoughtfulGenome, winRate } from './lab.mjs';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf('--' + name);
  return i >= 0 ? args[i + 1] : dflt;
};
const flag = (name) => args.indexOf('--' + name) >= 0;
const ids = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--') && !['--save'].includes(args[i - 1])));
const seed = Number(opt('seed', 1));
const iterations = Number(opt('iters', 2500));
const kids = Number(opt('kids', 300));
const SOL = new URL('./solutions.json', import.meta.url);

const sunOverride = opt('sun', null);
const levels = (ids.length ? LEVELS.filter((l) => ids.includes(l.id) || ids.includes(String(l.num))) : LEVELS).map((l) =>
  sunOverride === null ? l : Object.assign({}, l, { initialSun: Number(sunOverride) }),
);
const saved = existsSync(SOL) ? JSON.parse(readFileSync(SOL, 'utf8')) : {};

for (const level of levels) {
  const t0 = Date.now();
  const ctx = context(level);
  const rnd = rng(seed * 1000 + level.num);
  // Start the search from the best few of many thoughtful plans.
  const pool = [];
  for (let i = 0; i < 160; i++) {
    const g = thoughtfulGenome(ctx, rnd, 0);
    pool.push({ g, f: fitness(level, compile(g)) });
  }
  pool.sort((a, b) => b.f - a.f);
  const starts = pool.slice(0, 4).map((x) => x.g);
  if (saved[level.id] && flag('warm')) starts.unshift(saved[level.id].genome);
  const best = search(level, { seed: seed * 7 + level.num, iterations, starts });
  const near = neighbours(best.genome, ctx, rng(seed * 31 + level.num), 150);
  const nearRate = winRate(level, near);
  const kidRnd = rng(seed * 97 + level.num);
  const kidPlans = [];
  for (let i = 0; i < kids; i++) kidPlans.push(kidGenome(ctx, kidRnd));
  const kidRate = winRate(level, kidPlans);
  const carefulPlans = [];
  for (let i = 0; i < kids; i++) carefulPlans.push(thoughtfulGenome(ctx, kidRnd, 0.15));
  const carefulRate = winRate(level, carefulPlans);
  const kidStrengths = kidPlans.slice(0, 60).map((g) => strength(level, compile(g), 7));
  kidStrengths.sort((a, b) => a - b);
  const median = kidStrengths[Math.floor(kidStrengths.length / 2)];
  const row = {
    level: level.num,
    id: level.id,
    seed,
    sun: level.initialSun,
    best: +best.strength.toFixed(3),
    near: +nearRate.toFixed(2),
    kids: +kidRate.toFixed(3),
    careful: +carefulRate.toFixed(3),
    kidMedian: +median.toFixed(2),
    poolBest: +pool[0].f.toFixed(2),
    secs: Math.round((Date.now() - t0) / 1000),
    plan: describe(best.genome),
    genome: best.genome,
  };
  console.log(JSON.stringify(row));
  if (flag('save')) {
    const prev = saved[level.id];
    if (!prev || prev.strength < best.strength) saved[level.id] = { strength: best.strength, genome: best.genome };
    writeFileSync(SOL, JSON.stringify(saved, null, 1) + '\n');
  }
}
