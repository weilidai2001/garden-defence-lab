import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate, simulateAll, buildSchedule, trialCount, validateProgram, evalCondition } from '../js/engine.js';

// A one-row test lawn: no passive sun unless a test adds it.
function lawn(extra = {}) {
  return Object.assign(
    {
      id: 'test',
      mode: 'program',
      rows: [2],
      initialSun: 1000,
      passiveSun: null,
      plants: ['sunbloom', 'spitter', 'hedge', 'puffball', 'boomberry', 'frost'],
      maxMs: 120000,
      seed: 7,
      waves: [],
    },
    extra,
  );
}
let n = 0;
const P = (plant, row, col, failure = 'wait') => ({ id: 'p' + ++n, type: 'plant', plant, row, col, failure });
const prog = (...instructions) => ({ version: 1, instructions });
const slug = (row, offsetMs, type = 'slug') => ({ offsetMs, row, type });
const wave = (spawns, startMs = 0) => ({ startMs, label: 'Wave', spawns });

test('the same plan gives the same battle every time', () => {
  const level = lawn({ waves: [wave([slug(2, 1000), slug(2, 5000, 'snail'), slug(2, 9000)])] });
  const plan = prog(P('spitter', 2, 0), P('hedge', 2, 6));
  const a = simulate(level, plan);
  const b = simulate(level, plan);
  assert.equal(JSON.stringify(a.events), JSON.stringify(b.events));
  assert.equal(a.endTick, b.endTick);
  assert.equal(a.outcome, b.outcome);
});

test('an empty garden lets a slug reach the house', () => {
  const run = simulate(lawn({ waves: [wave([slug(2, 0)])] }), prog());
  assert.equal(run.outcome, 'lose');
  assert.equal(run.breach.row, 2);
  // 9.7 tiles at a quarter of a tile a second is about 39 seconds.
  const secs = (run.endTick * 50) / 1000;
  assert.ok(secs > 36 && secs < 42, 'breach after ' + secs + 's');
});

test('one Seed Spitter beats one slug: ten hits of 20', () => {
  const run = simulate(lawn({ waves: [wave([slug(2, 0)])] }), prog(P('spitter', 2, 0)));
  assert.equal(run.outcome, 'win');
  const hits = run.events.filter((e) => e.kind === 'hit');
  assert.equal(hits.length, 10);
});

test('a strict queue waits for sun, and the wait is explained', () => {
  const level = lawn({ initialSun: 50, passiveSun: { amount: 25, intervalMs: 10000 }, waves: [wave([slug(2, 60000)])] });
  const run = simulate(level, prog(P('spitter', 2, 0)));
  const placed = run.events.find((e) => e.kind === 'plant');
  assert.ok(placed, 'the spitter is planted eventually');
  assert.equal(placed.tick * 50, 20000, 'two passive suns later');
  const waiting = run.cursors[10];
  assert.equal(waiting.kind, 'sun');
});

test('skip-on-failure moves on instead of waiting', () => {
  const level = lawn({ initialSun: 100, waves: [wave([slug(2, 30000)])] });
  const run = simulate(level, prog(P('boomberry', 2, 3, 'skip'), P('spitter', 2, 0)));
  assert.ok(run.events.some((e) => e.kind === 'skip'));
  assert.equal(run.events.find((e) => e.kind === 'plant').plant, 'spitter');
});

test('seed cooldown stops two Hedges being bought at once', () => {
  const run = simulate(lawn({ waves: [wave([slug(2, 60000)])] }), prog(P('hedge', 2, 4), P('hedge', 2, 5)));
  const planted = run.events.filter((e) => e.kind === 'plant');
  assert.equal(planted.length, 2);
  assert.equal(planted[1].tick - planted[0].tick, 600, '30 second cooldown');
});

test('Hedge holds a slug for 36 seconds of chewing', () => {
  const run = simulate(lawn({ waves: [wave([slug(2, 0)])], maxMs: 200000 }), prog(P('hedge', 2, 5)));
  const lost = run.events.find((e) => e.kind === 'lost');
  assert.ok(lost);
  const arrive = (9.4 - 5.5 - 0.55) / 0.25; // seconds to reach the hedge
  const chew = 3600 / 100;
  const secs = (lost.tick * 50) / 1000;
  assert.ok(Math.abs(secs - (arrive + chew)) < 1.5, 'hedge lost at ' + secs);
});

test('Puffball arms, then pops a Beetle', () => {
  const level = lawn({ waves: [wave([slug(2, 0, 'beetle')])] });
  const run = simulate(level, prog(P('puffball', 2, 2)));
  assert.ok(run.events.some((e) => e.kind === 'armed'));
  assert.ok(run.events.some((e) => e.kind === 'boom'));
  assert.equal(run.outcome, 'win');
});

test('Boom Berry clears the three rows around it', () => {
  const level = lawn({ rows: [1, 2, 3], waves: [wave([slug(1, 0, 'snail'), slug(2, 0, 'snail'), slug(3, 0, 'snail')])] });
  const run = simulate(level, prog({ id: 'w', type: 'waitUntil', cond: { type: 'compare', m: 'nearest', row: 2, op: '<=', v: 8 } }, P('boomberry', 2, 6)));
  assert.equal(run.totals.defeated, 3);
});

test('Frost Spitter slows what it hits', () => {
  const level = lawn({ waves: [wave([slug(2, 0, 'beetle')])] });
  const run = simulate(level, prog(P('frost', 2, 0)));
  assert.ok(run.events.some((e) => e.kind === 'slow'));
});

test('IF picks the row where the invader showed up', () => {
  const level = lawn({ rows: [0, 4], trials: 2, waves: [wave([{ offsetMs: 2000, row: { pick: [0, 4], group: 'a' }, type: 'beetle' }])] });
  const seen = (row) => ({ type: 'compare', m: 'row', row, inv: 'beetle', op: '>', v: 0 });
  const plan = prog(
    { id: 'u', type: 'waitUntil', cond: { type: 'or', conditions: [seen(0), seen(4)] } },
    { id: 'i', type: 'if', cond: seen(0), then: [P('puffball', 0, 3)], else: [P('puffball', 4, 3)] },
  );
  assert.equal(trialCount(level), 2);
  const rows = new Set();
  for (const run of simulateAll(level, plan)) {
    assert.equal(run.outcome, 'win');
    rows.add(run.events.find((e) => e.kind === 'plant').row);
  }
  assert.deepEqual([...rows].sort(), [0, 4], 'both rows were tried');
});

test('mystery trials cover every combination', () => {
  const level = lawn({
    rows: [0, 1, 3, 4],
    trials: 4,
    waves: [wave([{ offsetMs: 0, row: { pick: [0, 1], group: 'top' }, type: 'slug' }, { offsetMs: 0, row: { pick: [3, 4], group: 'bottom' }, type: 'slug' }])],
  });
  assert.equal(trialCount(level), 4);
  const combos = new Set();
  for (let t = 0; t < 4; t++) combos.add(buildSchedule(level, t).map((s) => s.row).join(','));
  assert.equal(combos.size, 4);
});

test('conditions: AND, OR, NOT and missing values', () => {
  const S = { tick: 200, sun: 120, invaders: [], plants: [], defeated: 0 };
  const sun = (op, v) => ({ type: 'compare', m: 'sun', op, v });
  assert.equal(evalCondition(S, sun('>=', 100)), true);
  assert.equal(evalCondition(S, { type: 'and', conditions: [sun('>=', 100), sun('<', 100)] }), false);
  assert.equal(evalCondition(S, { type: 'or', conditions: [sun('>=', 100), sun('<', 100)] }), true);
  assert.equal(evalCondition(S, { type: 'not', condition: sun('<', 100) }), true);
  assert.equal(evalCondition(S, { type: 'compare', m: 'nearest', op: '<', v: 5 }), false, 'no invader: nothing to compare');
});

test('the checker catches plants a level does not have', () => {
  const errors = validateProgram(prog(P('frost', 2, 0)), lawn({ plants: ['spitter'] }));
  assert.ok(errors.length > 0);
});

test('a planting queue has only plant blocks', () => {
  const until = { id: 'u', type: 'waitUntil', cond: { type: 'compare', m: 'sun', op: '>=', v: 100 } };
  assert.equal(validateProgram(prog(until), lawn({ mode: 'queue' })).length, 1);
  assert.equal(validateProgram(prog(until), lawn()).length, 0);
});

test('a formation garden is planted all at once', () => {
  const level = lawn({ mode: 'formation', initialSun: 240, waves: [wave([slug(2, 0)])] });
  const run = simulate(level, prog(P('spitter', 2, 0), P('hedge', 2, 5), P('spitter', 2, 1)));
  const planted = run.events.filter((e) => e.kind === 'plant');
  assert.equal(planted.length, 2, 'the third is over budget');
  assert.ok(planted.every((e) => e.tick === 0));
  assert.ok(run.events.some((e) => e.kind === 'skip'));
});
