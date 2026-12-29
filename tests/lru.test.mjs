import test from 'node:test';
import assert from 'node:assert/strict';
import { encode } from '../src/input.mjs';
import { analyze } from '../src/analyze.mjs';
import { lruProfile } from '../src/lru.mjs';
import { generator, faults } from './reference.mjs';

function compare(x, max) {
  const profile = lruProfile(encode(x), max);
  assert.equal(profile.cold, new Set(x).size);
  for (let i = 0; i < x.length; ++i) {
    const last = x.slice(0, i).lastIndexOf(x[i]);
    const d = last < 0 ? -1 : new Set(x.slice(last + 1, i)).size;
    assert.equal(profile.previous[i], last + 1);
    assert.equal(profile.distance[i], d);
  }
  for (let c = 1; c <= max; ++c) {
    assert.equal(profile.misses[c - 1], faults(x, c, 'lru'));
    if (c > 1) assert.ok(profile.misses[c - 1] <= profile.misses[c - 2]);
  }
}

test('classic distances and sharp separation of FIFO and LRU', () => {
  const r = analyze('1 2 3 4 1 2 5 1 2 3 4 5');
  assert.deepEqual([...r.lru.distance], [-1,-1,-1,-1,3,3,-1,2,2,4,4,4]);
  assert.deepEqual(r.lru.misses, [12,12,10,8,5,5,5,5]);
  assert.deepEqual(r.fifo.slice(2,4), [9,10]);
  const rep = lruProfile(encode([0,0,0,0]), 2);
  assert.deepEqual([...rep.distance], [-1,0,0,0]);
  assert.deepEqual(rep.misses, [1,1]);
});

test('LRU vs direct distance sets and a move-on-hit queue through length 8', () => {
  const x = [];
  let tested = 0;
  function enumerate(next) {
    if (x.length) {
      ++tested;
      compare(x, 9);
    }
    if (x.length === 8) return;
    for (let id = 0; id <= next; ++id) {
      x.push(id);
      enumerate(Math.max(next, id + 1));
      x.pop();
    }
  }
  enumerate(0);
  assert.equal(tested, 5295);
});

test('1,000 random LRU traces, with 32 capacities per input', () => {
  const random = generator(623987);
  for (let t = 0; t < 1000; ++t) {
    const alphabet = 1 + random(75);
    compare(Array.from({ length: 1 + random(120) }, () => random(alphabet)), 32);
  }
});

test('LRU of the reduced trace is a separate cold start', () => {
  const r = analyze('44 10 28 36 44 36 44 83 10 44 28 59 10 28 36 44 59');
  assert.deepEqual(r.lru.misses.slice(2,4), [13,11]);
  assert.deepEqual(r.evidence.lru.misses.slice(2,4), [10,8]);
  assert.equal(r.lru.cold, 6);
  assert.equal(r.evidence.lru.cold, 5);
});
