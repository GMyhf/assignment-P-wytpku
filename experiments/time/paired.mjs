// Time only the marginal comparison, using identical single-goal solutions.
// Compare the last result of EVERY measured block to the existing data.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyze } from '../../src/analyze.mjs';
import { compareEvidence } from '../../src/compare-goals.mjs';
import { generated } from './inputs.mjs';
import { header, sample, timed } from './harness.mjs';

function table(name) {
  const path = new URL('../results/third/'+name+'.csv',import.meta.url);
  const [top,...rows] = readFileSync(path,'utf8').trim().split(/\r?\n/);
  const keys = top.split(',');
  return new Map(rows.map(line => {
    const values = line.split(',');
    assert.equal(values.length,keys.length);
    const item = Object.fromEntries(keys.map((key,i) => [key,values[i]]));
    return [item.id,item];
  }));
}

const first = table('comparison'), refined = table('refinement');
assert.equal(first.size,757);
assert.equal(refined.size,258);
const probes = [first.keys().next().value,'heap-613-4-11-14033','hot-8881-49-15331'];
const sequence = sample ? probes : first.keys();
const positions = w => Array.from(w.positions,i => i+1).join(' ');
const fees = c => c.attempts.reduce((s,v) => s + (v.references ?? 0),0);

header();
for (const id of sequence) {
  const old = first.get(id), updated = refined.get(id);
  const text = generated(id), maximum = 64;
  const free = analyze(text,{maximum});
  const fixed = analyze(text,{maximum,pair:[free.a,free.b],keepCrossing:true});
  const n = free.original.trace.ids.length;
  const closed = [free,fixed].every(r => r.evidence.floor === r.evidence.positions.length);
  assert.equal(closed,!updated);
  const calls = closed ? 10 : 1;
  timed(id,n,maximum,{
    first:[calls, () => compareEvidence(free,fixed,false)],
    current:[calls, () => compareEvidence(free,fixed,true)],
  },({first:x,current:y}) => {
    assert.deepEqual(x.final.extra,[+old.finalLow,+old.finalHigh]);
    assert.equal(positions(x.bestFree),old.freePositions);
    assert.equal(positions(x.bestFixed),old.fixedPositions);
    const keys = ['crossing-blocksRefs','crossing-singleRefs','anomaly-blocksRefs','anomaly-singleRefs'];
    assert.equal(fees(x),keys.reduce((s,key) => s + Number(old[key]),0));
    if (!updated) {
      assert.deepEqual(x.final,y.final);
      assert.deepEqual(x.bestFree,y.bestFree);
      assert.deepEqual(x.bestFixed,y.bestFixed);
      assert.equal(fees(y)+y.local.references,0);
      return;
    }
    assert.deepEqual(y.final.extra,[+updated.low,+updated.high]);
    assert.equal(positions(y.bestFixed),updated.positions);
    assert.equal(positions(y.bestFree),updated.freeSource === 'local' ? updated.positions : old.freePositions);
    assert.equal(fees(y),+updated.chainRefs);
    assert.equal(y.local.references,+updated.localRefs);
  });
}
