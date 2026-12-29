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

function possible(x, requested, a, b, pins = null) {
  const path = [];
  function visit(i) {
    if (path.length === requested.length) {
      return symbolic(path, a, b).word.every((id, j) => id === requested[j]);
    }
    if (x.length - i < requested.length - path.length) return false;
    if (!pins || pins[path.length] === -1 || pins[path.length] === i) {
      path.push(x[i]);
      if (visit(i + 1)) return true;
      path.pop();
    }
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

test('fixed positions break exchange groups, including future singletons', () => {
  const rng = generator(960173);
  let wins = 0;
  for (let i = 0; i < 10000; ++i) {
    const a = rng(4)+1, b = a + 1 + rng(4);
    const k = 4 + rng(8), n = k + rng(6);
    const x = Array.from({length:n}, () => rng(10));
    const choice = Array.from(x.keys());
    while (choice.length > k) choice.splice(rng(choice.length), 1);
    const sequence = i % 4 === 0 ? choice.map((j) => x[j]) :
      i % 4 === 1 ? x.slice(-k) : Array.from({length:k}, () => rng(8));
    const plan = symbolic(sequence, a, b);
    const index = directIndex(x, b);
    const forced = choice.map((j) => rng(3) === 0 ? j : -1);
    const earliest = [], latest = [];
    for (let j = 0; j < k; ++j) earliest[j] = forced[j] >= 0 ? forced[j] : (earliest[j-1] ?? -1) + 1;
    for (let j = k-1; j >= 0; --j) latest[j] = forced[j] >= 0 ? forced[j] : (latest[j+1] ?? n) - 1;
    const truth = possible(x, plan.word, a, b, forced);
    wins += truth;
    for (const look of [true,false]) {
      const meter = searchMeter(250_000);
      const answer = embed(plan,index,meter,look,{ forced, earliest, latest });
      assert.equal(meter.stopped,null);
      assert.equal(Boolean(answer),truth,JSON.stringify({ a,b,x,sequence,forced,look }));
      assert.ok(index.busy.every((v) => !v));
      if (answer) {
        assert.ok(answer.every((t,j) => forced[j] === -1 || t === forced[j]));
        assert.deepEqual(symbolic(Array.from(answer, (j) => x[j]),a,b).word,plan.word);
      }
    }
  }
  assert.ok(wins >= 2500 && wins <= 8500);
});
