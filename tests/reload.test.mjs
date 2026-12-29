import assert from 'node:assert/strict';
import test from 'node:test';

import { analyze } from '../src/analyze.mjs';
import { tryRevisits } from '../src/anchor.mjs';
import { minimumForEvent } from '../src/bounds.mjs';
import { encode } from '../src/input.mjs';
import { matrixText } from '../src/matrix.mjs';
import { replay } from '../src/replay.mjs';
import { searchMeter } from '../src/search.mjs';
import { difference, generator, sourceEvent } from './reference.mjs';

// The role of x is played by 0. W and C share precisely three pages.
// The optional fresh page that evicts x rules out both L+3 alternatives.
function fixture(b, extra, insertBeforeLast) {
  const W = Array.from({length:b},(_,i) => i);
  const C = W.map((p) => b+1+p);
  C.splice(extra,3,0,1,2);
  C.splice(b-insertBeforeLast,0,0);
  return [...W,0,1,2,b,...C,b,...(extra ? [2*b+1] : []),0];
}

function checkAttempt(pages,b,limit,required = false) {
  const a = b-1;
  const target = sourceEvent(pages,a,b);
  if (!(target && target.largeLoad < target.smallLoad)) {
    assert.ok(!required);
    return 0;
  }
  const trace = encode(pages);
  const lower = minimumForEvent(a,b,target,trace.ids);
  assert.ok(lower <= target.revisit);
  const meter = searchMeter(limit);
  const positions = tryRevisits(replay(trace,a,b),target,meter,lower);
  assert.ok(meter.bindings <= limit/4);
  if (!positions) {
    assert.ok(!required);
    return 0;
  }
  assert.equal(positions.length,lower);
  assert.ok(positions.every((p,i) => p < pages.length && (!i || p > positions[i-1])));
  const kept = Array.from(positions,(i) => pages[i]);
  assert.equal(difference(kept,a,b),1);
  assert.deepEqual(sourceEvent(pages,a,b,positions),target);
  assert.equal(target.revisit,positions.at(-1)+1);
  return 1;
}

test('the two late-small-load patterns hold up to capacity 128, on both sides of the last common miss', () => {
  let count = 0;
  for (const extra of [0,1]) for (let b = 5+extra; b <= 128; ++b) {
    for (const beforeLast of [0,1]) {
      const pages = fixture(b,extra,beforeLast).map((p) => 4294967295-9173*p);
      const event = sourceEvent(pages,b-1,b);
      assert.equal(event.revisit,pages.length);
      assert.equal(event.largeLoad,b+5+extra);
      assert.equal(event.smallLoad,2*b+5-beforeLast);
      assert.equal(event.eviction,pages.length-1);
      assert.equal(minimumForEvent(b-1,b,event,pages),2*b+7+extra);
      count += checkAttempt(pages,b,250000,true);
      assert.equal(checkAttempt(pages,b,3),0);
    }
  }
  assert.equal(count,494);
});

test('new names, inserted hits, reordering and limited budgets never give a false positional proof', () => {
  const rand = generator(208299);
  let accepted = 0, failed = 0;
  for (let k = 0; k < 1200; ++k) {
    const b = 6+rand(17), x = fixture(b,rand(2),rand(2));
    const copies = 1+rand(b);
    for (let i = 0; i < copies; ++i) {
      const p = rand(x.length);
      x.splice(p,0,k%5 && rand(5) ? x[p] : rand(2*b));
    }
    if (k%3 === 1) {
      const i = rand(b), j = rand(x.length);
      [x[i],x[j]] = [x[j],x[i]];
    }
    const budget = [24,250000,2000,64][k%4];
    if (checkAttempt(x,b,budget)) ++accepted;
    else ++failed;
  }
  assert.ok(accepted > 40 && failed > 40);
});

test('pin the same two asynchronous matrix crossings, including a stricter source-specific floor', () => {
  for (const [n,page,a,goal,greedy,step,smallLoad,largeLoad,eviction,revisit] of [
    [16,11,21,52,764,45,5211,5145,5291,5312],
    [20,15,23,55,304,29,2466,2300,2486,2507],
  ]) {
    const text = matrixText({n,page,order:'ijk'});
    const pages = text.trim().split(/\s+/).map(Number);
    const target = {page:step,smallLoad,largeLoad,eviction,revisit};
    assert.deepEqual(sourceEvent(pages,a,a+1),target);
    const options = { maximum:24, keepCrossing:true };
    const r = analyze(text,options);
    const e = r.evidence;
    assert.deepEqual([r.a,r.b],[a,a+1]);
    assert.equal(e.search.lower,goal);
    assert.equal(e.search.upper,greedy);
    assert.equal(e.search.anchors,1);
    assert.equal(e.search.stop,'found');
    assert.equal(e.search.states,0);
    assert.equal(e.status,'exact');
    assert.equal(e.positions.length,goal);
    assert.deepEqual(e.event,target);
    assert.deepEqual(sourceEvent(pages,a,a+1,e.positions),target);
    assert.equal(difference(Array.from(e.positions,(p) => pages[p]),a,a+1),1);
    const renumbered = pages.map((p) => (Math.imul(p,234569) ^ 0xffffffff) >>> 0);
    const renamed = analyze(renumbered.join(' '),options).evidence;
    assert.deepEqual(renamed.positions,e.positions);
    assert.deepEqual(renamed.search,e.search);
    const cutoff = analyze(text,{...options,search:1}).evidence;
    assert.equal(cutoff.search.stop,'depth');
    assert.equal(cutoff.positions.length,greedy);
    assert.equal(cutoff.floor,goal);
    assert.equal(cutoff.status,'partial');
  }
});
