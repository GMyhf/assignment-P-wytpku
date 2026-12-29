import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { analyze } from '../src/analyze.mjs';
import { encode } from '../src/input.mjs';
import { replay } from '../src/replay.mjs';
import { reduce, MAX_REPLAY_LIMIT } from '../src/reduce.mjs';
import { constructExample } from '../src/bounds.mjs';
import { generator, difference } from './reference.mjs';

const trap = readFileSync(new URL('../examples/trap.txt', import.meta.url), 'utf8');
const methods = ['single', 'blocks', 'guided'];

function verify(pages, a, b, method, limit) {
  const log = replay(encode(pages), a, b);
  const candidate = reduce(log, { method, limit });
  if (difference(pages, a, b) <= 0) {
    assert.equal(candidate, null);
    return;
  }
  const { positions, floor, stats, status } = candidate;
  assert.ok(stats.references <= limit);
  const kept = Array.from(positions, (i, j) => {
    assert.ok(i < pages.length && (j === 0 || positions[j - 1] < i));
    return pages[i];
  });
  assert.ok(kept.length >= floor);
  assert.ok(difference(kept, a, b) > 0);
  if (status === 'bound') assert.equal(kept.length, floor);
  if (status === 'single') assert.equal(stats.checked, kept.length);
  if (status === 'partial') {
    assert.ok(stats.exhausted);
    assert.ok(stats.checked < kept.length);
  }
  // Even a partially tested prefix of the deletion list must be truthful.
  const count = status === 'partial' ? stats.checked : kept.length;
  for (let i = 0; i < count; ++i) {
    assert.ok(difference(kept.slice(0, i).concat(kept.slice(i + 1)), a, b) <= 0);
  }
}

test('all three reductions can get stuck three above the global minimum', () => {
  for (const method of methods) {
    const candidate = reduce(analyze(trap).original, { method });
    assert.equal(candidate.status, 'single');
    assert.equal(candidate.positions.length, 15);
    assert.equal(candidate.stats.checked, 15);
  }
  const pages = trap.trim().split(' ').map(Number);
  const shorter = [2,3,4,5,9,11,12,13,14,15,16,17].map((k) => pages[k - 1]);
  assert.equal(difference(shorter, 3, 4), 1);
});

test('every replay limit from 0 through 450 on an irreducible trap', () => {
  const pages = trap.trim().split(' ').map(Number);
  for (let limit = 0; limit <= 450; ++limit) {
    for (const method of methods) verify(pages, 3, 4, method, limit);
  }
  for (const limit of [-1, NaN, 1.5, MAX_REPLAY_LIMIT + 1]) {
    assert.throws(() => analyze(trap, { limit }), RangeError);
  }
});

test('first prefix and double-hit shortcuts stay valid on long records', () => {
  const classic = constructExample(3, 4);
  const repeated = classic.flatMap((page) => Array(8000).fill(page));
  const log = replay(encode(repeated), 3, 4);
  const c = reduce(log, { limit: 0 });
  assert.equal(c.status, 'bound');
  assert.equal(c.stats.references, 0);
  assert.deepEqual(Array.from(c.positions, (i) => repeated[i]), classic);
});

test('positive and negative perturbed traces, with and without a cutoff', () => {
  const random = generator(889325);
  let count = 0;
  for (let t = 0; t < 600; ++t) {
    const a = 3 + random(6);
    const b = a + 1 + random(a - 2);
    const pages = constructExample(a, b);
    if (t % 2) pages.push(...pages.map((x) => 50 + x));
    for (let i = 0; i < t % 8; ++i) {
      pages.splice(random(pages.length + 1), 0, random(b + 1) + 1);
    }
    if (difference(pages, a, b) > 0) ++count;
    for (const method of methods) {
      verify(pages, a, b, method, random(1000));
      verify(pages, a, b, method, MAX_REPLAY_LIMIT);
    }
  }
  assert.ok(count > 100 && count < 600);
});
