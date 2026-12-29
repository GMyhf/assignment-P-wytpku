import assert from 'node:assert/strict';
import { encode } from '../../src/input.mjs';
import { fifoCurve } from '../../src/fifo.mjs';
import { lruProfile } from '../../src/lru.mjs';
import { faults, generator } from '../../tests/reference.mjs';
import { linkedFaults } from './linked.mjs';
import { header, sample, timed } from './harness.mjs';

function input(kind,n) {
  const next = generator(561709);
  const source = {
    uniform: () => next(257),
    hot: () => next(16) < 15 ? next(8) : 8+next(249),
    cycle: (_,i) => i%31,
  };
  return encode(Array.from({length:n},source[kind]));
}

header();
for (const kind of ['uniform','hot','cycle']) {
  for (const n of sample ? [1024] : [1024,16384,100000]) {
    const trace = input(kind,n);
    const ids = trace.ids, u = trace.labels.length;
    const calls = sample ? 1 : Math.ceil(100000/n);
    for (const k of n === 100000 ? [2,8,32,128] : [32]) {
      const scan = fn => Array.from({length:k}, (_,i) => i+1 >= u ? u : fn(i+1));
      timed(kind,n,k,{
        arrayLRU: [calls, () => scan(c => faults(ids,c,'lru'))],
        linkedLRU: [calls, () => scan(c => linkedFaults(ids,u,c))],
        treeLRU: [calls, () => lruProfile(trace,k).misses],
        arrayFIFO: [calls, () => scan(c => faults(ids,c))],
        ringFIFO: [calls, () => fifoCurve(trace,k)],
      },r => {
        assert.deepEqual(r.treeLRU,r.arrayLRU);
        assert.deepEqual(r.linkedLRU,r.arrayLRU);
        assert.deepEqual(r.ringFIFO,r.arrayFIFO);
      });
    }
  }
}
