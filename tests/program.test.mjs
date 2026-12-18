import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyProgram, insert, remove, duplicate, move, find, numbered, fromStarter } from '../js/program.js';
import { programCode, conditionText, blockText } from '../js/explain.js';

const plant = (row, col) => ({ type: 'plant', plant: 'spitter', row, col, failure: 'wait' });
const sunAtLeast = (v) => ({ type: 'compare', m: 'sun', op: '>=', v });

function sample() {
  const p = emptyProgram();
  const a = insert(p, plant(0, 0));
  const iff = insert(p, { type: 'if', cond: sunAtLeast(100), then: [], else: [] });
  const t = insert(p, plant(1, 1), { owner: iff.id, branch: 'then' });
  const e = insert(p, plant(2, 2), { owner: iff.id, branch: 'else' });
  const z = insert(p, plant(3, 3));
  return { p, a, iff, t, e, z };
}

test('blocks go where they are put', () => {
  const { p, a, iff, t, e, z } = sample();
  assert.deepEqual(p.instructions.map((b) => b.id), [a.id, iff.id, z.id]);
  assert.equal(find(p, t.id).branch, 'then');
  assert.equal(find(p, e.id).branch, 'else');
  const after = insert(p, plant(4, 4), { after: a.id });
  assert.equal(p.instructions[1].id, after.id);
});

test('moving up out of an IF branch lands just before the IF', () => {
  const { p, iff, t } = sample();
  assert.ok(move(p, t.id, -1));
  const f = find(p, t.id);
  assert.equal(f.owner, null);
  assert.equal(p.instructions[f.index + 1].id, iff.id);
});

test('copies get new ids; deleting removes one block', () => {
  const { p, iff } = sample();
  const copy = duplicate(p, iff.id);
  assert.notEqual(copy.id, iff.id);
  assert.notEqual(copy.then[0].id, iff.then[0].id);
  assert.equal(numbered(p).length, 8);
  remove(p, copy.id);
  assert.equal(numbered(p).length, 5);
});

test('a starter plan is a program with ids', () => {
  const p = fromStarter([{ type: 'plant', plant: 'hedge', row: 2, col: 5 }]);
  assert.equal(p.instructions.length, 1);
  assert.ok(p.instructions[0].id);
  assert.equal(p.instructions[0].failure, 'wait');
});

test('the code view reads like a program', () => {
  const { p } = sample();
  const lines = programCode(p).map((l) => l.text).join('\n');
  assert.match(lines, /if sun >= 100:/);
  assert.match(lines, /else:/);
  assert.match(conditionText(sunAtLeast(100)), /sun/i);
  assert.match(blockText(plant(1, 1)), /Seed Spitter/);
});
