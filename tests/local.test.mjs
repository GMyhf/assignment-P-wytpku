import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { visits } from '../experiments/visit-order.mjs';
import { encode } from '../src/input.mjs';
import { replay } from '../src/replay.mjs';
import { compareGoals, compareEvidence, singleCost } from '../src/compare-goals.mjs';
import { comparisonSummary } from '../src/compare-format.mjs';
import { trimFixed } from '../src/local.mjs';
import { difference, sourceEvent, generator } from './reference.mjs';

const joint = readFileSync(new URL('../examples/joint.txt',import.meta.url),'utf8').trim();
const pages = joint.split(' ').map(Number);
const all = n => Uint32Array.from({length:n},(_,i) => i);

function accepts(trace, positions, a, b, event) {
  if (positions.at(-1)+1 !== event.revisit) return false;
  if (difference(Array.from(positions,p => trace[p]),a,b) <= 0) return false;
  const actual = sourceEvent(trace,a,b,positions);
  return Object.keys(event).every(key => actual[key] === event[key]);
}

test('budget lower bound is for one-deletion steps, including the last strict improvement', () => {
  for (let n = 12; n <= 500; n++) {
    let sum = 0;
    for (let u = n; u >= 12; --u) {
      sum += u-1;
      assert.equal(singleCost(n,u),sum);
    }
  }
  assert.equal(singleCost(100000,12),4999949945);
});

test('two intentional omissions turn a third visit into a removable double hit', () => {
  const log = replay(encode(pages),3,4);
  const target = sourceEvent(pages,3,4);
  const input = all(15);
  const keep = all(15).filter(i => ![0,5,7].includes(i));
  for (let i=0; i<15; ++i) {
    assert.ok(!accepts(pages,input.filter(j => j!==i),3,4,target));
  }
  assert.ok(accepts(pages,input.filter(j => j!==0 && j!==5),3,4,target));
  for (let limit=0; limit<=153; ++limit) {
    const { positions,stats } = trimFixed(log, target, input,12,limit);
    assert.ok(stats.references <= limit);
    assert.deepEqual(positions, limit<152 ? input : keep);
    assert.deepEqual(input, all(15));
  }
  const c = comparisonSummary(compareGoals(joint,{search:0})).comparison;
  assert.deepEqual(c.local.cuts,[[1,6]]);
  assert.deepEqual(c.preLocal.extra,[0,3]);
  assert.deepEqual(c.final.extra,[0,0]);
  assert.deepEqual(c.bestFixed.positions, Array.from(keep,p=>p+1));
  assert.equal(c.bestFree.source,'local');
});

test('literal one- and two-item checks agree after the last completed local pass', () => {
  const rand = generator(329177);
  let positive = 0, changed = 0, multi = 0;
  for (let i=0; i<240; ++i) {
    const p = pages.slice();
    for (let j=0; j<1+i%8; ++j) {
      const k = rand(p.length);
      p.splice(k,0,rand(4) ? p[k] : rand(10));
    }
    const target = sourceEvent(p,3,4);
    if (!target) continue;
    ++positive;
    const trace = replay(encode(p),3,4);
    const init = all(target.revisit);
    const {positions,stats} = trimFixed(trace,target,init,12,250000);
    assert.equal(stats.exhausted,false);
    assert.ok(accepts(p,positions,3,4,target));
    if (stats.improvements) ++changed;
    if (stats.improvements>1) ++multi;
    assert.equal(stats.improvements,stats.cuts.length);
    for (let u=0; u<positions.length; ++u) {
      const sub = positions.filter((_,j) => j!==u);
      assert.ok(!accepts(p,sub,3,4,target));
      for (let v=u; v<sub.length; ++v) {
        assert.ok(!accepts(p,sub.filter((_,k)=>k!==v),3,4,target));
      }
    }
  }
  assert.ok(positive>=90 && changed>=70 && multi>10, `${positive} ${changed} ${multi}`);
});

test('the depth bound applies to decisions, even on 99001 visits with repeated hits', () => {
  const n = 9000;
  const p = [1,2,3,4,1,2,5,1,2,3,4].flatMap(x => Array(n).fill(x)).concat(5);
  const log = replay(encode(p),3,4);
  const event = { page:5, smallLoad:6*n+1, largeLoad:6*n+1, eviction:10*n+1, revisit:11*n+1 };
  const { positions, stats } = trimFixed(log,event,all(p.length),12,250000);
  assert.equal(positions.length,12);
  assert.ok(stats.references <= 250000);
  assert.ok(accepts(p,positions,3,4,event));
});

test('a five-way heap has a compatible intermediate solution hidden by the shorter free answer', () => {
  const p = visits('heap-409-5-6-10937,heap,409,5,6,10937');
  const result = compareGoals(p.join(' '),{maximum:48});
  const {free, fixed, comparison} = result;
  const first = compareEvidence(free,fixed,false);
  assert.equal(p.length,20354);
  assert.deepEqual(first.final.extra,[0,10]);
  assert.deepEqual(comparison.final.extra,[0,6]);
  assert.equal(comparison.bestFixed.source,'anomaly-guided');
  assert.deepEqual(comparison.bestFixed.positions,free.evidence.greedy.positions);
  assert.equal(comparison.bestFixed.positions.length,100);
  assert.ok(accepts(p,comparison.bestFixed.positions,44,45,sourceEvent(p,44,45)));
  assert.deepEqual(comparison.skipped,[{source:'crossing-single',minimum:44095285}]);
});
