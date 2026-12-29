import test from 'node:test';
import assert from 'node:assert/strict';

import { encode } from '../src/input.mjs';
import { minimumLength } from '../src/bounds.mjs';
import { replay } from '../src/replay.mjs';
import { gapBound } from '../src/gap.mjs';
import { rebuildGap } from '../src/gap-rebuild.mjs';
import { difference, generator, sourceEvent } from './reference.mjs';

// Fresh pages never repeat. x=0 is always the anchor. Moving a pair
// across S changes the number of available names on BOTH sides of S.
function spaced(b,d,ell) {
  let next = 0;
  const fresh = n => Array.from({length:n},() => next++);
  const W = fresh(b), A = fresh(d), y = next++;
  const pair = [d,d+1];
  return [...W,0,...A,...pair,y,0,...pair.slice(0,ell),
    ...fresh(b-4-d),0,...pair.slice(ell),...fresh(d+1),y,0];
}

// Here B itself is the first unpaired gain, earlier than T.
// Optionally insert a harmless hit just before the original eviction.
function unpaired(b,insert) {
  let next = 0;
  const fresh = n => Array.from({length:n},() => next++);
  const W = fresh(b), x = next++, y = next++, z = next++;
  return [...W,0,1,2,x,y,z,0,1,...fresh(b-5),...(insert ? [x] : []),next++,
    x,next++,x,z,...fresh(b-2),x];
}

// Use the literal list simulator to locate the first positive prefix.
// In the large sweep its per-step snapshots would be unnecessarily costly.
function first(pages,a,b) {
  const left = [], right = [];
  const miss = (line,size,x) => {
    if (line.includes(x)) return 0;
    if (line.length === size) line.shift();
    line.push(x);
    return 1;
  };
  let delta = 0;
  for (const [i,x] of pages.entries()) {
    delta += miss(right,b,x) - miss(left,a,x);
    if (delta > 0) return i+1;
  }
  return null;
}

function confirm(pages,a,b,target,positions) {
  assert.ok(positions.every((p,i) => p < pages.length && (!i || p > positions[i-1])));
  assert.equal(positions.at(-1)+1,target.revisit);
  const word = Array.from(positions,p => pages[p]);
  assert.equal(first(word,a,b),word.length);
  assert.deepEqual(sourceEvent(pages,a,b,positions),target);
}

test('the interval between the two loads is tight with 0, 1 or 2 early gains', () => {
  let count = 0;
  for (let b = 6; b <= 128; ++b) {
    const a = b-1;
    const sizes = process.env.CACHESCOPE_ALL_GAPS
      ? Array.from({length:b-5},(_,i) => i+1) : new Set([1,b-5]);
    for (const d of sizes) for (let ell = 0; ell <= 2; ++ell) {
      const pages = spaced(b,d,ell);
      const S = 2*b+2+ell;
      const target = {
        page:0, smallLoad:S, largeLoad:b+d+5,
        eviction:pages.length-1, revisit:pages.length,
      };
      ++count;
      assert.equal(pages.length,2*b+7+d);
      assert.equal(first(pages,a,b),pages.length);
      if (b<12 || d===b-5) assert.deepEqual(sourceEvent(pages,a,b),target);
      const log = replay(encode(pages),a,b);
      const proof = gapBound(log,target,minimumLength(a,b));
      assert.equal(proof.lower,pages.length);
      assert.equal(proof.earliest,b+1);
      assert.equal(proof.width,b-4-d+ell);
      assert.equal(proof.bridges,3-ell);
      // Exercise the constructor even though no shortening is possible.
      const result = rebuildGap(log,target,proof.lower,pages.length+1,250000);
      assert.ok(result.operations <= 250000);
      assert.equal(result.positions?.length,pages.length,`b=${b} d=${d} ell=${ell}`);
      assert.ok(result.positions.every((p,j) => p===j));
    }
  }
  assert.equal(count,process.env.CACHESCOPE_ALL_GAPS ? 22878 : 735);
});

test('if B cannot have an earlier partner, its page needs another full large-queue cycle', () => {
  for (let b = 7; b <= 128; ++b) for (const insert of [false,true]) {
    const a = b-1;
    const pages = unpaired(b,insert);
    const target = sourceEvent(pages,a,b);
    assert.equal(target.revisit,pages.length);
    assert.equal(target.page,b);
    assert.equal(target.largeLoad,2*b+5+Number(insert));
    assert.equal(target.smallLoad,target.largeLoad+2);
    const log = replay(encode(pages),a,b);
    const proof = gapBound(log,target,minimumLength(a,b));
    assert.equal(proof.earliest,insert ? target.largeLoad-2 : null);
    assert.equal(proof.room,insert ? 2 : null);
    assert.equal(proof.bridges,null);
    assert.equal(proof.lower,3*b+7);
    assert.equal(proof.lower,pages.length-Number(insert));
    const chosen = pages.map((_,i) => i).filter(i => !insert || i+1 !== proof.earliest);
    confirm(pages,a,b,target,chosen);
  }
});

test('an older event keeps its feasible length after inserting unrelated steps or runs', () => {
  const random = generator(194819);
  let active = 0, rebuilt = 0, moved = 0;
  for (let i = 0; i < 1400; ++i) {
    const b = 7+random(26), a = b-1;
    const pages = (i%4 ? spaced(b,1+random(b-5),random(3)) : unpaired(b,!!(i%8)))
      .map(p => 4294967295-101*p);
    // Even if the full replay changes, the old positions are a feasible
    // fixed event in the enlarged trace. Its lower bound cannot exceed them.
    const goal = sourceEvent(pages,a,b);
    const expanded = [], positions = [];
    for (const x of pages) {
      if (!random(5)) expanded.push(random(2) ? random(10) : pages[random(pages.length)]);
      positions.push(expanded.length);
      expanded.push(x);
      if (!random(7)) expanded.push(x);
    }
    const target = sourceEvent(expanded,a,b,positions);
    assert.equal(target.page,goal.page);
    const log = replay(encode(expanded),a,b);
    const universal = minimumLength(a,b);
    const proof = gapBound(log,target,universal);
    if (proof) {
      ++active;
      assert.ok(proof.lower <= pages.length);
    }
    const limit = [0,1,128,1000,25000][i%5];
    const r = rebuildGap(log,target,Math.max(universal,proof?.lower ?? 0),expanded.length,limit);
    assert.ok(0 <= r.operations && r.operations <= limit);
    if (!r.positions) continue;
    ++rebuilt;
    confirm(expanded,a,b,target,r.positions);
    if (r.positions.length < pages.length) ++moved;
  }
  assert.ok(active>750 && rebuilt>100,`active ${active} rebuilt ${rebuilt} moved ${moved}`);
});

test('the gap rule does not impose a fixed goal on free or simultaneous-load witnesses', () => {
  const p = [1,2,3,4,1,2,5,1,2,3,4,5];
  const log = replay(encode(p),3,4);
  assert.equal(difference(p,3,4),1);
  for (const target of [null,sourceEvent(p,3,4)]) {
    assert.equal(gapBound(log,target,12),null);
    assert.deepEqual(rebuildGap(log,target,12,13,100),{positions:null,operations:0});
  }
});
