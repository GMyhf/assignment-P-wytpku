import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { Fifo, FREE, HIT } from '../src/fifo.mjs';
import { encode } from '../src/input.mjs';
import { indexTrace } from '../src/scope.mjs';
import { minimumLength } from '../src/bounds.mjs';
import { searchMeter } from '../src/search.mjs';
import { selectPositions, smallTree, DIRECT_LIMIT, MAX_DIRECT_DEPTH } from '../src/direct.mjs';
import { analyze } from '../src/analyze.mjs';
import { auditSubsets } from '../src/subsets.mjs';
import { difference, generator, sourceEvent } from './reference.mjs';

test('FIFO stack rollback restores cold slots, hits, wraparound and branching reuse', () => {
  const rand = generator(210123);
  for (const capacity of [1,2,3,4,13,63,128]) {
    const universe = 2*capacity+1;
    const fifo = new Fifo(capacity,universe);
    const versions = [{ queue:[], misses:0 }];
    for (let j = 0; j < 4000; ++j) {
      if (versions.length > 1 && (rand(10)<4 || j%211 === 0)) {
        const depth = j%211 === 0 ? 1 : versions.length-1;
        while (versions.length > depth) {
          const {id,out} = versions.pop();
          fifo.undo(id,out);
        }
      } else {
        const old = versions.at(-1);
        const queue = old.queue.slice();
        const id = rand(universe);
        const out = queue.includes(id) ? HIT : queue.length < capacity ? FREE : queue.shift();
        if (out !== HIT) queue.push(id);
        assert.equal(fifo.access(id),out);
        versions.push({queue,id,out,misses:old.misses+Number(out !== HIT)});
      }
      const {queue,misses} = versions.at(-1);
      assert.equal(fifo.size,queue.length);
      assert.equal(fifo.misses,misses);
      const expected = new Uint8Array(universe);
      queue.forEach((p,i) => {
        expected[p] = 1;
        assert.equal(fifo.ring[(fifo.head+i)%capacity],p);
      });
      assert.deepEqual(fifo.present,expected);
    }
  }
});

test('tree switch uses an exact clipped node count over all eligible regions', () => {
  const range = (end) => ({start:0,end});
  for (let n = 1; n <= 550; ++n) {
    let v = 1n;
    for (let k = 1; k <= n; ++k) {
      v = v*BigInt(n+2-k)/BigInt(k);
      const okay = k <= MAX_DIRECT_DEPTH && v-1n <= DIRECT_LIMIT;
      assert.equal(smallTree([range(n)],k),okay);
      assert.equal(smallTree([range(n),range(n)],k),okay && 2n*(v-1n)<=DIRECT_LIMIT);
    }
  }
  assert.equal(smallTree([range(100000)],260),false);
});

function audit(x,a,b,goal) {
  const truth = auditSubsets(x,a,b,goal).best.length;
  const index = indexTrace(encode(x),a,b,minimumLength(a,b),goal);
  for (let k = minimumLength(a,b); k <= truth; ++k) {
    const meter = searchMeter(2000000);
    const answer = selectPositions(index,a,b,k,goal,meter);
    assert.equal(meter.stopped,null);
    assert.equal(meter.states,meter.direct);
    assert.equal(Boolean(answer),k === truth);
    if (answer) {
      assert.equal(answer.length,k);
      assert.ok(answer.every((p,j) => p<x.length && (!j || answer[j-1]<p)));
      assert.equal(difference(Array.from(answer,i => x[i]),a,b),1);
      if (goal) assert.deepEqual(sourceEvent(x,a,b,answer),goal);
    }
  }
}

test('direct layers agree with every-subset audit for free, synchronous and both asynchronous orders', () => {
  const rand = generator(78091);
  const seed = [1,2,3,4,1,2,5,1,2,3,4,5];
  const inputs = [];
  for (let i = 0; i < 130; ++i) {
    const x = seed.slice();
    for (let j = 0; j < i%5; ++j) {
      const at = rand(x.length);
      x.splice(at,0,rand(2) ? x[at] : rand(7));
    }
    if (difference(x,3,4)>0) inputs.push([3,4,x]);
  }
  assert.ok(inputs.length>60);
  for (const [a,b,word] of [
    [4,5,'abcdeabcfagbhcafa'],[4,5,'abcdeafcdbgbchdigb'],
    [5,6,'abcdefaghedbacidejb'],[5,6,'abcdefaghciajcfbkid'],
    [5,6,'abcdefabcghabcijagka'],
  ]) inputs.push([a,b,Array.from(word,p => p.charCodeAt(0)-97)]);
  for (const [a,b,x] of inputs) {
    const goal = sourceEvent(x,a,b);
    assert.ok(goal);
    audit(x,a,b,null);
    audit(x,a,b,goal);
  }
});

test('a cutoff anywhere inside a concrete layer keeps the last proven bound', () => {
  const text = readFileSync(new URL('../examples/crossing.txt',import.meta.url),'utf8');
  const options = {keepCrossing:true,limit:0};
  const full = analyze(text,options).evidence;
  assert.equal(full.floor,15);
  const work = full.search.states+full.search.bindings;
  assert.ok(full.search.direct>0 && full.search.plans>0);
  let previous = 0;
  for (let search = 0; search <= work; ++search) {
    const e = analyze(text,{...options,search}).evidence;
    const h = e.search;
    assert.equal(h.states+h.bindings,search);
    assert.ok(h.direct<=h.states);
    assert.ok(e.floor>=previous && e.floor<=15);
    previous = e.floor;
    if (search<work) {
      assert.equal(h.stop,'budget');
      assert.ok(e.floor<15);
    } else assert.equal(e.status,'exact');
  }
});
