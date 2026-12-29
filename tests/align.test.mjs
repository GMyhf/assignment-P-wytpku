import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { alignPositions, classify, faultCode, locate } from '../web/align-data.mjs';
import { generator, simpleReplay } from './reference.mjs';
import { compareGoals } from '../src/compare-goals.mjs';
import { analyze, inspectSelection } from '../src/analyze.mjs';
import { makeViews } from '../web/diagnosis.mjs';

const sample = file => readFileSync(new URL('../examples/'+file+'.txt',import.meta.url),'utf8');

test('a linear merge aligns strictly by source index and keeps omitted steps distinct', () => {
  const rng = generator(9127);
  for (let n = 0; n <= 80; ++n) {
    const all = Array.from({length:n},(_,i) => i);
    for (let j = 0; j < 16; ++j) {
      const a = all.filter(() => rng(5)<2), b = all.filter(() => rng(3)===0);
      const pairs = all.map(x => ({raw:x+1,left:a.indexOf(x)+1,right:b.indexOf(x)+1}));
      assert.deepEqual(alignPositions(Uint32Array.from(a),Uint32Array.from(b)),
        pairs.filter(p => p.left || p.right));
    }
  }
  const all = Uint32Array.from({length:100000},(_,i)=>i);
  const rows = alignPositions(all,all.slice(1));
  assert.equal(rows.length,100000);
  assert.deepEqual(rows.at(-1),{raw:100000,left:100000,right:99999});
  assert.equal(locate(rows,100000),99999);
  assert.equal(locate(rows,100001),-1);
  assert.equal(locate([],1),-1);
  const odds = rows.filter(r=>r.raw%2);
  for (let i = 0; i <= 100000; ++i) {
    assert.equal(locate(odds,i),i%2 ? (i-1)/2 : -1);
  }
});

function verify(views) {
  const group = classify(views);
  const codes = views.map(({log}) => {
    const pages = Array.from(log.trace.ids,i => log.trace.labels[i]);
    const left = simpleReplay(pages,log.small.capacity);
    const right = simpleReplay(pages,log.large.capacity);
    return left.map((l,i) => {
      const code = (l.hit ? 0 : 2) + (right[i].hit ? 0 : 1);
      assert.equal(faultCode(log,i+1),code);
      return code;
    });
  });
  assert.deepEqual(group.changed,group.rows.filter(({raw,left,right}) =>
    (left && codes[0][raw-1] !== codes[1][left-1]) || (right && codes[0][raw-1] !== codes[2][right-1])));
  return group;
}

test('same page, different histories: original #6, dropped by greedy, becomes a double fault', () => {
  const r = analyze(sample('restore'));
  const views = Object.values(makeViews(r));
  const g = verify(views);
  assert.deepEqual(g.changed.find(r => r.raw===6),{raw:6,left:0,right:4});
  assert.equal(faultCode(views[0].log,6),0);
  assert.equal(faultCode(views[2].log,4),3);
});

test('more positions need not mean a superset, and tied witnesses need not be equal', () => {
  for (const [id,max,both,total] of [['crossing',8,11,16],['matrix',24,1,99],['transpose',32,0,99]]) {
    const {free,comparison:c} = compareGoals(sample(id),{maximum:max});
    const view = w => ({positions:w.positions,...inspectSelection(free,w.positions)});
    const g = verify([makeViews(free).raw,view(c.bestFree),view(c.bestFixed)]);
    assert.equal(g.tags[0].get(free.explanation.crossing.eviction),'逐出 '+free.explanation.crossing.page);
    assert.equal(g.both.length,both);
    assert.equal(g.rows.length,total);
    assert.equal(g.different.length,total-both);
    for (const w of [c.bestFree,c.bestFixed]) {
      for (const key of ['smallLoad','largeLoad','eviction','revisit']) {
        assert.ok(g.event.some(row => row.raw===w.event[key]),id+' '+key);
      }
    }
  }
});
