import test from 'node:test';
import assert from 'node:assert/strict';
import { linkedFaults } from '../experiments/time/linked.mjs';
import { faults, generator } from './reference.mjs';

test('timing baseline: circular LRU links agree with a moved-to-end array', () => {
  // All words of length <= 7 over the labels 0, 1 and 2, even when
  // some labels are missing. Include re-insertion of an evicted page.
  function visit(ids) {
    for (let c=1; c<=4; ++c) {
      assert.equal(linkedFaults(ids,3,c),faults(ids,c,'lru'));
    }
    if (ids.length < 7) for (let p=0; p<3; ++p) visit([...ids,p]);
  }
  visit([]);
  const next = generator(9613);
  for (let trial=0; trial<60; ++trial) {
    const u = 1+next(250);
    const ids = Uint32Array.from({length:2000},() => next(u));
    for (const c of [1,2,32,128]) {
      assert.equal(linkedFaults(ids,u,c),faults(ids,c,'lru'));
    }
  }
});
