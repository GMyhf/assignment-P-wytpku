// Check a theoretical lower bound against a separate C++ subset oracle.
// A prefix ending at T contains every position eligible for this goal.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { minimumLength, minimumForEvent } from '../src/bounds.mjs';
import { gapBound } from '../src/gap.mjs';
import { sourceEvent } from '../tests/reference.mjs';

const binary = fileURLToPath(new URL('../build/gap-catalog',import.meta.url));
const child = spawn(binary,[],{stdio:['ignore','pipe','inherit']});
const done = new Promise((resolve,reject) => {
  child.on('error',reject);
  child.on('close',resolve);
});
const cells = new Map();
try {
  for await (const line of createInterface({input:child.stdout,crlfDelay:Infinity})) {
    const [left,right,word,optimum,code] = line.split(',');
    const a = +left, b = +right, n = word.length;
    const key = [a,b,n].join(',');
    if (!cells.has(key)) cells.set(key,{
      a,b,n,count:0,active:0,forced:0,improved:0,base:0,closed:0,sumFixed:0,sample:0,
    });
    const r = cells.get(key);
    const ids = Uint32Array.from(word,p => p.charCodeAt(0)-97);
    const [smallLoad,largeLoad,eviction,revisit] = Array.from(code,c => c.charCodeAt(0)-96);
    assert.ok(largeLoad < smallLoad && smallLoad < eviction && eviction < revisit && revisit === n);
    const target = {page:ids[n-1],smallLoad,largeLoad,eviction,revisit};
    if (r.count % 251 === 0) {
      assert.deepEqual(sourceEvent([...ids],a,b),target);
      ++r.sample;
    }
    const log = {trace:{ids},small:{capacity:a},large:{capacity:b}};
    const prior = minimumForEvent(a,b,target,ids);
    const extra = gapBound(log,target,minimumLength(a,b));
    const lower = Math.max(prior,extra?.lower ?? 0);
    assert.ok(lower <= +optimum && +optimum <= n,line);
    ++r.count;
    if (extra) ++r.active;
    if (extra?.bridges === null) ++r.forced;
    if (lower > prior) ++r.improved;
    if (prior === +optimum) ++r.base;
    if (lower === +optimum) ++r.closed;
    r.sumFixed += +optimum;
  }
  assert.equal(await done,0);
} finally {
  if (child.exitCode === null) child.kill();
}
assert.ok(cells.size > 0);
console.log(Object.keys(cells.values().next().value).join(','));
for (const row of cells.values()) console.log(Object.values(row).join(','));
