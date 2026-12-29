import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generator, simpleReplay } from './reference.mjs';
import { encode } from '../src/input.mjs';
import { replay } from '../src/replay.mjs';
import { lruProfile } from '../src/lru.mjs';
import { compareGoals } from '../src/compare-goals.mjs';
import { residenceIndex } from '../src/residence.mjs';

// Literal snapshot history. Walk backwards to the most recent miss
// for this page. Count faults and observe the actual eviction on the way.
function scan(pages,rows,i) {
  let misses = 0, eviction = null;
  for (let t = i-1; t >= 0; --t) {
    if (rows[t].hit) continue;
    if (pages[t] === pages[i]) return {load:t+1,misses,eviction};
    if (rows[t].evicted === pages[i]) eviction = t+1;
    ++misses;
  }
  return null;
}

function check(log,lru) {
  const {trace,small:{capacity:a},large:{capacity:b}} = log;
  const pages = Array.from(trace.ids,id => trace.labels[id]);
  const left = simpleReplay(pages,a), right = simpleReplay(pages,b);
  const before = residenceIndex(log,lru.previous);
  for (let i = 0; i < pages.length; ++i) {
    const p = pages.slice(0,i).lastIndexOf(pages[i])+1;
    const small = scan(pages,left,i), large = scan(pages,right,i);
    assert.deepEqual(before(i+1),p ? {previous:p,small,large} : null);
    assert.equal(small?.eviction === null,left[i].hit);
    assert.equal(large?.eviction === null,right[i].hit);
  }
  return before;
}

test('prior visit, insertion time, eviction and miss count before every selected step', () => {
  const random = generator(43057);
  for (let trial = 0; trial < 900; ++trial) {
    const u = 1+random(55);
    const pages = Array.from({length:1+random(100)},()=>4294967295-random(u));
    const trace = encode(pages);
    const a = 1+random(20), b = a+1+random(15);
    check(replay(trace,a,b),lruProfile(trace,b));
  }
});

test('a hit is not a fresh load, and losing all previous visits makes a request cold', () => {
  const pages = encode([1,2,3,4,1,2,5,1,2,3,4,5]);
  const lookup = check(replay(pages,3,4),lruProfile(pages,8));
  assert.deepEqual(lookup(8),{
    previous:5, small:{load:5,misses:2,eviction:null}, large:{load:1,misses:4,eviction:7},
  });
  const read = name => readFileSync(new URL('../examples/'+name+'.txt',import.meta.url),'utf8');
  for (const name of ['restore','crossing','two-turns','joint']) {
    const {free,fixed} = compareGoals(read(name));
    for (const r of [free,fixed]) {
      const raw = check(r.original,r.lru);
      const witness = check(r.evidence.log,r.evidence.lru);
      if (name === 'restore' && r === free) {
        assert.equal(raw(6).previous,3);
        assert.equal(witness(4),null);
      }
    }
  }
});

test('a long hit chain keeps its initial insertion, queries may arrive out of order', () => {
  const trace = encode(Array(100000).fill(0)), log = replay(trace,1,128);
  const {previous} = lruProfile(trace,128);
  assert.throws(() => residenceIndex(log,previous.slice(1)),RangeError);
  const before = residenceIndex(log,previous);
  for (const t of [100000,2,501,20001,77777]) {
    assert.deepEqual(before(t),{previous:t-1,small:{load:1,misses:0,eviction:null},
      large:{load:1,misses:0,eviction:null}});
  }
  assert.equal(before(1),null);
  for (const t of [-1,0,12.3,100001]) assert.throws(() => before(t),RangeError);
});
