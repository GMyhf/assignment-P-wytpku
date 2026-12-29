import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { analyze } from '../src/analyze.mjs';
import { minimumLength, constructExample } from '../src/bounds.mjs';
import { intervalFloor } from '../src/interval.mjs';
import { difference, generator, sourceEvent } from './reference.mjs';

// A structured family with a tunable difference from the universal
// minimum. See docs/interval.md. All nonspecial fillers are fresh.
function build(b,t) {
  const first = Array.from({length:b},(_,i) => i);
  let fresh = b;
  const gap = Array.from({length:t},() => fresh++);
  const y = fresh++;
  const end = Array.from({length:b-2},() => fresh++);
  return [...first,0,...gap,t+1,y,0,t+1,...end,y];
}

test('the input floor can exceed the universal minimum by up to 124 items in the supported range', () => {
  let count = 0;
  for (let b = 4; b <= 128; ++b) for (let t = 0; t <= b-4; ++t) {
    const x = build(b,t);
    assert.equal(difference(x,b-1,b),1);
    const L = minimumLength(b-1,b);
    const result = intervalFloor(x,x.length,b-1,b,L);
    assert.equal(x.length,L+t);
    if (t) assert.deepEqual(result,{lower:x.length,overlap:b-t});
    else assert.equal(result,null);
    ++count;
  }
  assert.equal(count,7875);
});

// Deliberately check pairs of later visits and every possible common
// segment directly. No heap, precomputed penultimate visit or binary search.
function slow(x,a,b,L) {
  const pages = x.filter((p,i) => !i || x[i-1] !== p);
  const n = pages.length;
  const intervals = [];
  for (const p of new Set(pages)) {
    const left = pages.indexOf(p);
    let right = -1;
    for (let j = left+a+1; j+b+2 < n; ++j) {
      if (pages[j] !== p) continue;
      for (let k = j+2; k+1 < n; ++k) {
        if (pages[k] === p && k-left >= b+2) right = j;
      }
    }
    if (right >= 0) intervals.push([left,right]);
  }
  assert.ok(intervals.length >= b-a+1);
  let overlap = 0;
  for (let left = 0; left < n; ++left) {
    for (let right = left+overlap; right < n; ++right) {
      let count = 0;
      for (const [l,r] of intervals) count += l <= left && r >= right;
      if (count < b-a+1) break;
      overlap = right-left+1;
    }
  }
  const lower = 2*a+b+6-overlap;
  return lower > L ? {lower,overlap} : null;
}

test('heap sweep agrees with independent segment coverage on noisy, repeated and nonadjacent records', () => {
  const random = generator(934331);
  let tested = 0, improved = 0;
  for (let k = 0; k < 2500; ++k) {
    const a = 4+random(10), b = k%3 ? a+1 : a+1+random(a-2);
    const pages = k%3 ? build(b,1+random(b-4)) : constructExample(a,b);
    for (let i = 0; i < k%6; ++i) {
      const j = random(pages.length);
      pages.splice(j,0,random(2) ? pages[j] : random(b+6));
    }
    if (difference(pages,a,b) <= 0) continue;
    const L = minimumLength(a,b), end = sourceEvent(pages,a,b).revisit;
    for (const n of [pages.length,end]) {
      const given = intervalFloor(pages,n,a,b,L);
      assert.deepEqual(given,slow(pages.slice(0,n),a,b,L));
      assert.ok((given?.lower ?? L) <= n);
      ++tested;
      improved += given !== null;
    }
  }
  assert.ok(tested > 2000 && improved > 800);
});

test('the 8→9 example needs no search, even with duplicate visits and a fixed event', () => {
  const text = readFileSync(new URL('../examples/interval.txt',import.meta.url),'utf8');
  const x = build(9,3);
  assert.equal(text.trim(),x.join(' '));
  for (const pages of [x,x.flatMap((p) => [p,p,p])]) {
    for (const keepCrossing of [false,true]) {
      const r = analyze(pages.join(' '),{maximum:9,keepCrossing,limit:0,search:0});
      const e = r.evidence;
      assert.deepEqual([r.a,r.b,r.bound],[8,9,22]);
      assert.deepEqual([e.search.eventLower,e.search.overlap,e.search.lower],[22,6,25]);
      assert.equal(e.status,'exact');
      assert.equal(e.positions.length,25);
      assert.equal(e.search.states+e.search.bindings,0);
      if (keepCrossing) assert.deepEqual(e.event,sourceEvent(pages,8,9));
    }
  }
});
