import test from 'node:test';
import assert from 'node:assert/strict';
import { embed } from '../src/bind.mjs';
import { searchMeter } from '../src/search.mjs';
import { generator } from './reference.mjs';

// Build a symbolic word from literal page histories, including hits. No
// pruning, compact-index shortcuts or plan generation in this reference.
function symbolic(x, a, b) {
  const small = [], large = [], word = [], births = new Map();
  const release = new Uint16Array(x.length);
  const uses = new Uint8Array(x.length);
  function touch(q, capacity, p) {
    if (q.includes(p)) return;
    if (q.length === capacity) q.shift();
    q.push(p);
  }
  x.forEach((p, j) => {
    if (!small.includes(p) && !large.includes(p)) {
      for (const resident of [...small,...large]) release[births.get(resident)] = j + 1;
      births.set(p, j);
    }
    word.push(births.get(p));
    ++uses[births.get(p)];
    touch(small, a, p);
    touch(large, b, p);
  });
  return { word, release, uses };
}

function possible(x, requested, a, b) {
  const path = [];
  function visit(i) {
    if (path.length === requested.length) {
      return symbolic(path, a, b).word.every((id, j) => id === requested[j]);
    }
    if (x.length - i < requested.length - path.length) return false;
    path.push(x[i]);
    if (visit(i + 1)) return true;
    path.pop();
    return visit(i + 1);
  }
  return visit(0);
}

function directIndex(x, b) {
  const u = Math.max(...x) + 1;
  const occurrences = Array.from({ length: u }, () => []);
  x.forEach((p, i) => occurrences[p].push(i));
  return {
    ids: x, occurrences, b, original: x.map((_, i) => i),
    ranges: [{ start: 0, end: x.length }], busy: new Uint16Array(u),
    previous: x.map((p, i) => x.slice(0, i).lastIndexOf(p)),
    later: x.map((p, i) => x.slice(i + 1).filter((q) => p === q).length),
  };
}

test('binding and optional look-ahead vs unpruned subsequence enumeration', () => {
  const random = generator(102940);
  let yes = 0;
  for (let t = 0; t < 5000; ++t) {
    const a = 1 + random(4);
    const b = a + 1 + random(3);
    const k = 3 + random(6);
    const x = Array.from({ length: k + random(5) }, () => random(9));
    const source = t % 3 ? Array.from({ length: k }, () => random(8)) : x.slice(-k);
    const plan = symbolic(source, a, b);
    const index = directIndex(x, b);
    const truth = possible(x, plan.word, a, b);
    yes += truth;
    for (const lookAhead of [false, true]) {
      const meter = searchMeter(100_000);
      const answer = embed(plan, index, meter, lookAhead);
      assert.equal(meter.stopped, null);
      assert.equal(Boolean(answer), truth, JSON.stringify({ t, a, b, x, source, lookAhead }));
      assert.ok(index.busy.every((v) => v === 0));
      if (answer) {
        const labels = Array.from(answer, (i) => x[i]);
        assert.deepEqual(symbolic(labels, a, b).word, plan.word);
      }
    }
  }
  assert.ok(yes > 1500 && yes < 4500);
});
