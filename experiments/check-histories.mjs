// Compare the product's segment tree and runs to the independent CSV.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseTrace } from '../src/input.mjs';
import { replay } from '../src/replay.mjs';
import { DeltaHistory } from '../src/history.mjs';

const exe = fileURLToPath(new URL('../build/workloads',import.meta.url));
const csv = readFileSync(new URL('results/histories.csv',import.meta.url),'utf8');
const [header,...rows] = csv.trim().split(/\r?\n/);
assert.equal(header,'set,id,a,b,n,delta,spells,positive,first,end,last,lowAt,low,highAt,high');
const lags = [];
let multiple = 0;
for (const line of rows) {
  const [,id,left,right,...stats] = line.split(',');
  assert.match(id,/^[a-z]+(-[0-9]+)+$/);
  const trace = parseTrace(execFileSync(exe,[id],{encoding:'utf8'}));
  const log = replay(trace,Number(left),Number(right));
  const h = new DeltaHistory(log);
  const { starts, ends, total, sustained } = h.runs;
  const { low, high } = h.extrema(1,h.n);
  assert.deepEqual([h.n,h.values[h.n],starts.length,total,starts[0],ends[0],sustained,
    low,h.values[low],high,h.values[high]],stats.map(Number),id);
  assert.equal(log.firstCross,starts[0]);
  assert.equal(ends.at(-1),h.n);
  lags.push(sustained-starts[0]);
  multiple += Number(starts.length>1);
}
lags.sort((x,y)=>x-y);
const median = (lags[Math.floor(lags.length/2)] + lags[Math.floor((lags.length-1)/2)]) / 2;
console.log('Verified',rows.length,'replays, multiple stretches',multiple,'median start gap',median);
