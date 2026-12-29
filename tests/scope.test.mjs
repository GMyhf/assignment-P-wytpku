import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyze } from '../src/analyze.mjs';
import { encode } from '../src/input.mjs';
import { indexTrace } from '../src/scope.mjs';
import { difference, generator, subsetCounts } from './reference.mjs';

function pages(name) {
  return readFileSync(new URL(`../examples/${name}.txt`, import.meta.url), 'utf8').trim().split(' ').map(Number);
}

function check(x, optimum) {
  const result = analyze(x.join(' '), { pair: [3,4] });
  const { positions, floor, status, search } = result.evidence;
  assert.ok(status === 'exact' || status === 'bound');
  assert.equal(floor, optimum);
  assert.equal(positions.length, optimum);
  assert.ok(difference(Array.from(positions, (i) => x[i]), 3, 4) > 0);
  return { search, positions };
}

test('runs, unused prefixes, unused suffixes and an internal flush', () => {
  const fresh = Array.from({ length: 90_000 }, (_, i) => i + 1000);
  for (const [name, optimum] of [['trap', 12], ['two-turns', 16]]) {
    const x = pages(name);
    const runs = x.flatMap((p) => Array(5000).fill(p));
    const r = check(runs, optimum);
    assert.equal(r.search.indexed, x.length);
    assert.ok([...r.positions].every((i) => i % 5000 === 0));
    assert.equal(check([...fresh,...x], optimum).search.indexed, x.length);
    assert.equal(check([...x,...fresh], optimum).search.indexed, x.length);
  }
  const span = [...pages('trap'),...fresh,44];
  assert.equal(check(span, 12).search.indexed, 22);
});

test('a tied component can hide the only shortest witness', () => {
  const left = pages('two-turns');
  const right = pages('tie').map((x) => 100 + x);
  assert.equal(difference(right, 3, 4), 0);
  const { search, positions } = check([...left,...right], 12);
  assert.equal(search.upper, 16);
  assert.equal(search.regions, 2);
  assert.ok(positions[0] >= left.length);
});

test('filtering cannot erase a shortest witness in tiny randomized records', () => {
  const rng = generator(356);
  for (let i = 0; i < 24; ++i) {
    const x = pages('classic');
    for (let j = 0; j < 2 + i % 3; ++j) {
      x.splice(rng(x.length + 1), 0, rng(8) + 1);
    }
    const counts = subsetCounts(x, 3, 4);
    const best = counts.findIndex((v) => v > 0);
    const index = indexTrace(encode(x), 3, 4, 12);
    const candidates = index.ranges.map(({start, end}) => {
      const part = index.original.slice(start, end).map((j) => x[j]);
      return subsetCounts(part, 3, 4).findIndex((v) => v > 0);
    });
    assert.equal(Math.min(...candidates.filter((k) => k > 0)), best);
  }
});
