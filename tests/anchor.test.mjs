import test from 'node:test';
import assert from 'node:assert/strict';

import { analyze } from '../src/analyze.mjs';
import { tryRevisits } from '../src/anchor.mjs';
import { minimumLength, constructExample } from '../src/bounds.mjs';
import { encode } from '../src/input.mjs';
import { replay } from '../src/replay.mjs';
import { searchMeter } from '../src/search.mjs';
import { difference, generator, sourceEvent } from './reference.mjs';

// Logical out-of-place transpose with disjoint page-aligned arrays.
function transpose(m,n,width) {
  const base = Math.ceil(m*n/width), pages = [];
  for (let i = 0; i < m; ++i) {
    for (let j = 0; j < n; ++j) {
      pages.push(Math.floor((i*n+j)/width),base + Math.floor((j*m+i)/width));
    }
  }
  return pages;
}

function audit(pages, a, b, positions, target) {
  const cut = Array.from(positions,(i,j) => {
    assert.ok(i < pages.length && (j === 0 || positions[j-1] < i));
    return pages[i];
  });
  assert.equal(difference(cut,a,b),1);
  const event = sourceEvent(pages,a,b,positions);
  assert.equal(event.revisit,positions.at(-1)+1);
  if (target) assert.deepEqual(event,target);
}

test('rebuilding a suffix can require an original large-side hit', () => {
  const pages = transpose(14,5,4);
  const r = analyze(pages.join(' '), { maximum:9, pair:[8,9], keepCrossing:true });
  const e = r.evidence;
  assert.equal(e.search.anchors,1);
  assert.equal(e.search.plans,0);
  assert.equal(e.search.upper,24);
  assert.equal(e.positions.length,22);
  assert.deepEqual(e.event,{page:34,smallLoad:90,largeLoad:90,eviction:116,revisit:120});
  const interior = e.positions.slice(-10,-1);
  assert.ok(interior.some((pos) => !r.original.large.loads.includes(pos)));
  audit(pages,8,9,e.positions,sourceEvent(pages,8,9));
});

test('every feasible capacity pair admits the unmodified construction in the shortcut', () => {
  let cases = 0;
  for (let b = 2; b <= 128; ++b) for (let a = 1; a < b; ++a) {
    const x = constructExample(a,b);
    if (!x) continue;
    const meter = searchMeter(250_000);
    const positions = tryRevisits(replay(encode(x),a,b),null,meter);
    assert.ok(positions);
    assert.equal(positions.length,x.length);
    assert.ok(positions.every((p,i) => p === i));
    assert.equal(difference(x,a,b),1);
    assert.ok(meter.bindings <= meter.limit/4);
    ++cases;
  }
  assert.equal(cases,3969);
});

test('source disruptions, large labels and unsuccessful anchors never supply a false witness', () => {
  const random = generator(132791);
  let rebuilt = 0, pinned = 0, rejected = 0;
  for (let k = 0; k < 1600; ++k) {
    const a = 3 + random(12), b = a+1+random(a-2);
    const x = constructExample(a,b);
    const noise = 2 + random(2*x.length);
    for (let j = 0; j < noise; ++j) {
      const i = random(x.length);
      x.splice(i,0,j%3 ? x[i] : random(2*b));
    }
    const pages = x.map((p) => 4294967295 - 101*p);
    const log = replay(encode(pages),a,b);
    const target = sourceEvent(pages,a,b);
    for (const fixed of target ? [null,target] : [null]) {
      const meter = searchMeter(k%2 ? 100_000 : 1000);
      const pos = tryRevisits(log,fixed,meter);
      assert.ok(meter.bindings <= meter.limit/4);
      if (!pos) {
        ++rejected;
        continue;
      }
      assert.equal(pos.length,minimumLength(a,b));
      audit(pages,a,b,pos,fixed);
      ++rebuilt;
      if (fixed) ++pinned;
    }
  }
  assert.ok(rebuilt > 200 && pinned > 30 && rejected > 100);
});

test('failed shortcuts resume the general search and share one operation budget', () => {
  for (const [m,n,a] of [[14,5,8],[15,6,9],[17,7,10]]) {
    const pages = transpose(m,n,4);
    for (const keepCrossing of [false,true]) {
      let floor = 0, size = Infinity;
      for (const search of [0,1,3,4,17,90,330,500,1000,16384,65536,250000]) {
        const {evidence:e} = analyze(pages.join(' '),{pair:[a,a+1],maximum:a+1,keepCrossing,search});
        const h = e.search;
        assert.ok(h.states+h.bindings <= search);
        assert.ok(h.anchors <= h.anchorOps && h.anchorOps <= h.bindings && h.anchorOps <= search/4);
        assert.ok(e.floor >= floor && e.positions.length <= size);
        floor = e.floor;
        size = e.positions.length;
        audit(pages,a,a+1,e.positions,keepCrossing ? sourceEvent(pages,a,a+1) : null);
        if (search === 250000 && m === 15 && keepCrossing) {
          assert.ok(h.anchorOps > 0 && h.states > 0);
          assert.equal(h.stop,'budget');
          assert.ok(e.floor < size);
        }
      }
    }
  }
});
