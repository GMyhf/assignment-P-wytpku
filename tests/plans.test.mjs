import test from 'node:test';
import assert from 'node:assert/strict';
import { searchMeter } from '../src/search.mjs';
import { enumeratePlans } from '../src/plans.mjs';

// No memoization, no capacity theorem, no equality pattern, no name binding.
// A queue is the suffix of a list of miss steps. Fresh names use this step.
function direct(a, b, k) {
  const left = [], right = [], word = [], out = [];
  function visit() {
    const j = word.length;
    const delta = right.length - left.length;
    if (delta > 0) {
      if (j === k) out.push(word.join(','));
      return;
    }
    if (delta + k - j <= 0) return;
    const small = left.slice(-a);
    const large = right.slice(-b);
    for (const page of new Set([...large, ...small, j])) {
      const x = !small.includes(page), y = !large.includes(page);
      if (!x && !y) continue;
      word.push(page);
      if (x) left.push(page);
      if (y) right.push(page);
      visit();
      if (x) left.pop();
      if (y) right.pop();
      word.pop();
    }
  }
  visit();
  return out.sort();
}

test('full symbolic paths agree with an unpruned walk over literal miss histories', () => {
  for (const [a,b,k] of [[2,3,15],[3,4,11],[3,4,12],[3,4,15],[3,4,20],
                         [4,5,14],[4,5,17],[4,6,17],[4,6,19],[5,6,16],[5,7,18],[6,7,18]]) {
    const meter = searchMeter(2_000_000);
    const symbolic = [];
    enumeratePlans(a, b, k, meter, (plan) => symbolic.push(plan.word.join(',')));
    assert.equal(meter.stopped, null);
    assert.deepEqual(symbolic.sort(), direct(a, b, k), `${a}→${b}, length ${k}`);
  }
});
