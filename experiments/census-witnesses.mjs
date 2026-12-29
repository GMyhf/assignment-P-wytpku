// Re-count all cells and re-run the named examples in each output row.
// Verifying a maximum witness by itself does not rule out a larger value
// elsewhere. Full reproduction uses batch.mjs and compares entire files.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { analyze } from '../src/analyze.mjs';
import { sourceEvent, difference, simpleReplay } from '../tests/reference.mjs';
import { readCensus } from './census-data.mjs';

const binary = fileURLToPath(new URL('../build/catalog', import.meta.url));
const run = (args,input) => execFileSync(binary,args.map(String),{input, encoding:'utf8'}).trim();
const cells = readCensus();
let grids = 0, witnesses = 0, fields = 0;

for (let b = 2; b <= 7; ++b) {
  for (let a = 1; a < b; ++a) {
    for (let n = 1; n <= 20; ++n) {
      const name = [a,b,n].join('-');
      assert.equal(Number(run([a,b,n])), cells.get(name)?.total ?? 0, name);
      ++grids;
    }
  }
}
console.log('Population counts checked for',grids,'cells,',cells.size,'nonempty.');

function inspect(word,a,b,keepCrossing,truth,target) {
  const pages = Array.from(word,c => c.charCodeAt(0)-97);
  const r = analyze(pages.join(' '), {maximum:b,pair:[a,b],keepCrossing});
  const misses = (c,load) => simpleReplay(pages,c).slice(load,target.revisit-1)
    .filter(x => !x.hit).length;
  assert.deepEqual(r.explanation.crossing,{
    ...target, smallMisses:misses(a,target.smallLoad), largeMisses:misses(b,target.largeLoad),
  });
  const e = r.evidence;
  const seq = Array.from(e.positions,i => pages[i]);
  assert.equal(e.positions.length,truth,word);
  assert.equal(e.floor,truth,word);
  assert.ok(difference(seq,a,b) > 0,word);
  assert.deepEqual(e.event,sourceEvent(pages,a,b,e.positions));
  if (keepCrossing) {
    assert.deepEqual(e.event,target);
    assert.equal(e.positions.at(-1)+1,target.revisit);
  }
  return {gain:e.greedy.positions.length-truth, ops:e.search.states+e.search.bindings};
}

for (const {name,a,b,n,rows} of cells.values()) {
  const words = new Map();
  for (const r of rows) {
    for (const key of ['hardCase','fixedHardCase','gainCase','fixedGainCase','costCase']) {
      const word = r[key];
      if (!word) continue;
      if (!words.has(word)) words.set(word,r);
      assert.equal(words.get(word),r,'rank belongs to two batches');
      ++fields;
    }
  }
  if (!words.size) continue;
  const lines = run([a,b,n,'--lookup'],[...words.keys()].join('\n')+'\n').split('\n');
  assert.equal(lines.length,words.size,name);
  let j = 0;
  for (const [word,r] of words) {
    const [rank,out,free,fixed,code] = lines[j++].split(',');
    assert.equal(out,word);
    const i = (+rank-r.offset)/r.stride;
    assert.ok(Number.isInteger(i) && 0 <= i && i < r.count,word);
    assert.ok(r.optimum.has(+free) && r.fixedOptimum.has(+fixed),word);
    const pages = Array.from(word,c => c.charCodeAt(0)-97);
    const target = sourceEvent(pages,a,b);
    assert.equal(code,String.fromCharCode(96+target.smallLoad,96+target.largeLoad,
      96+target.eviction,96+target.revisit));
    const x = inspect(word,a,b,false,+free,target);
    const y = inspect(word,a,b,true,+fixed,target);
    if (r.hardCase === word) assert.equal(x.ops,r.maxOps,word);
    if (r.fixedHardCase === word) assert.equal(y.ops,r.fixedMaxOps,word);
    if (r.gainCase === word) assert.equal(x.gain,r.maxGain,word);
    if (r.fixedGainCase === word) assert.equal(y.gain,r.fixedMaxGain,word);
    if (r.costCase === word) assert.equal(+fixed-free,r.maxCost,word);
    ++witnesses;
  }
}
console.log('Checked',fields,'nonempty example fields across',witnesses,'pair-patterns.');
