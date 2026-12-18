import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LEVELS } from '../js/levels.js';
import { simulate, trialCount, validateProgram, buildSchedule, activeRows } from '../js/engine.js';
import { fromStarter } from '../js/program.js';
import { compile } from '../tools/lab.mjs';

const solutions = JSON.parse(readFileSync(new URL('../tools/solutions.json', import.meta.url), 'utf8'));

function winsAll(level, program, hpScale = 1) {
  for (let t = 0; t < trialCount(level); t++) {
    const run = simulate(level, program, { trial: t, hpScale, record: false });
    if (run.outcome !== 'win') return false;
  }
  return true;
}

for (const level of LEVELS) {
  test(`${level.num}. ${level.title}: the saved best plan wins every battle, with room to spare`, () => {
    const sol = solutions[level.id];
    assert.ok(sol, 'tools/solutions.json has a plan for this level');
    const program = compile(sol.genome);
    assert.deepEqual(validateProgram(program, level), []);
    assert.ok(winsAll(level, program), 'wins as the level is');
    // Tuned so the best plan survives invaders with 15% more health: a plan a bit weaker than the
    // best can still win.
    assert.ok(winsAll(level, program, 1.15), 'wins with 15% tougher invaders');
  });

  test(`${level.num}. ${level.title}: the level is well formed`, () => {
    const rows = activeRows(level);
    for (let t = 0; t < trialCount(level); t++) {
      for (const s of buildSchedule(level, t)) assert.ok(rows.includes(s.row), 'invaders only walk on grass rows');
    }
    if (level.starter) {
      const starter = fromStarter(level.starter);
      assert.deepEqual(validateProgram(starter, level), []);
      assert.equal(winsAll(level, starter), false, 'the starter plan is a first guess, not the answer');
    }
  });
}

test('mystery levels test every combination of mystery rows', () => {
  for (const level of LEVELS.filter((l) => trialCount(l) > 1)) {
    const seen = new Set();
    for (let t = 0; t < trialCount(level); t++)
      seen.add(buildSchedule(level, t).filter((s) => s.mystery).map((s) => s.row).join(','));
    assert.equal(seen.size, trialCount(level), level.id);
  }
});
