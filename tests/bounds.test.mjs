import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { minimumLength, constructExample } from '../src/bounds.mjs';
import { MAX_CAPACITY } from '../src/input.mjs';
import { difference } from './reference.mjs';

test('known cases include impossible and non-adjacent capacities', () => {
  assert.equal(minimumLength(2, 3), null);
  assert.equal(minimumLength(3, 5), null);
  assert.equal(minimumLength(3, 4), 12);
  assert.equal(minimumLength(4, 6), 17);
  assert.equal(minimumLength(5, 8), 22);
  assert.deepEqual(constructExample(3, 4), [1,2,3,4,1,2,5,1,2,3,4,5]);
});

test('every feasible pair up to 128 has a checked tight construction', () => {
  let checked = 0;
  for (let b = 2; b <= MAX_CAPACITY; ++b) {
    for (let a = 1; a < b; ++a) {
      const x = constructExample(a, b);
      if (b >= 2 * a - 1) {
        assert.equal(x, null);
        continue;
      }
      assert.equal(x.length, minimumLength(a, b));
      assert.equal(new Set(x).size, b + 1);
      assert.equal(difference(x, a, b), 1, `${a}→${b}`);
      ++checked;
    }
  }
  assert.equal(checked, 3969);
});

for (const [name, limit] of [['bfs', 9], ['priority', 10]]) {
  test(`minimum length vs independent C++ ${name} results through ${limit} frames`, () => {
    const url = new URL(`../experiments/results/${name}.csv`, import.meta.url);
    const rows = readFileSync(url, 'utf8').trim().split('\n').slice(1);
    let next = 0;
    for (let b = 2; b <= limit; ++b) {
      for (let a = 1; a < b; ++a) {
        const [aa, bb, length] = rows[next++].split(',').map(Number);
        assert.deepEqual([aa, bb, length], [a, b, minimumLength(a, b) ?? 0]);
      }
    }
    assert.equal(rows.length, next);
  });
}
