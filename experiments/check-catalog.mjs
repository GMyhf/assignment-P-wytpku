// Deliberately enumerate *all* restricted-growth strings at n=12, with
// neither canonical suffix counting nor preselection of positive results.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { difference, sourceEvent } from '../tests/reference.mjs';

const binary = fileURLToPath(new URL('../build/catalog', import.meta.url));
const run = (...args) => execFileSync(binary, args.map(String), { encoding: 'utf8' }).trim();
const pages = Array(12).fill(0);
const positive = [];
let total = 0;
function generate(i, used) {
  if (i === pages.length) {
    ++total;
    if (difference(pages, 3, 4) > 0) {
      positive.push(pages.map((p) => String.fromCharCode(97 + p)).join(''));
    }
    return;
  }
  for (let p = 0; p <= used; ++p) {
    pages[i] = p;
    generate(i + 1, Math.max(used, p + 1));
  }
}
generate(0, 0);
assert.equal(total, 4213597);
assert.equal(positive.length, Number(run(3, 4, 12)));
assert.deepEqual(run(3, 4, 12, 0, positive.length).split('\n').map((r) => r.split(',')[0]), positive);
console.log(`All ${total} length-12 patterns, ${positive.length} positives, exact agreement.`);

const rows = run(3, 4, 13, 0, 294).split('\n');
assert.deepEqual(run(3, 4, 13, 5, 23, 9).split('\n'), Array.from({ length: 23 }, (_, i) => rows[5 + i * 9]));
for (const bad of [[3,4,12,'abcdabeabcez'], [3,4,12,'abcda'], [3,4,12,'aaaaaaaaaaaa'],
                  [3,4,12,8,1], [3,4,12,0,5,2], [3,4,12,0,1,0], [3,4,21], [2,9,12]]) {
  assert.throws(() => execFileSync(binary, bad.map(String), { stdio:'ignore' }));
}

function encode(event) {
  return [event.smallLoad,event.largeLoad,event.eviction,event.revisit]
    .map((x) => String.fromCharCode(96 + x)).join('');
}

let audited = 0;
let subsets = 0;
function audit(a,b,n,line) {
  const [word, truth, locked, code] = line.split(',');
  const pages = [...word];
  assert.ok(difference(pages,a,b)>0);
  assert.equal(encode(sourceEvent(pages,a,b)),code);
  const selected = [], indices = [];
  let best = Infinity, fixed = Infinity;
  function visit(i) {
    if (i < n) {
      visit(i + 1);
      selected.push(pages[i]);
      indices.push(i);
      visit(i + 1);
      selected.pop();
      indices.pop();
      return;
    }
    ++subsets;
    if (difference(selected,a,b) <= 0) return;
    best = Math.min(best, selected.length);
    const event = sourceEvent(pages,a,b,indices);
    if (event.revisit === indices.at(-1) + 1 && encode(event) === code) {
      fixed = Math.min(fixed, selected.length);
    }
  }
  visit(0);
  assert.equal(best, Number(truth),line);
  assert.equal(fixed, Number(locked),line);
  ++audited;
}
for (const [a,b,n,count] of [[3,4,13,294],[3,4,16,12],[4,5,16,12],[4,6,18,4],[5,6,18,4],
                             [3,4,20,2],[4,6,20,2],[5,7,20,2],[6,7,20,2]]) {
  const stride = Math.floor(Number(run(a, b, n)) / count);
  const start = Math.floor(stride / 2);
  const selected = run(a, b, n, start, count, stride).split('\n');
  assert.equal(selected.length, count);
  for (const [i,line] of selected.entries()) {
    if (i === 0 || i === count - 1) assert.equal(+run(a,b,n,line.split(',')[0]), start+i*stride);
    audit(a,b,n,line);
  }
}
for (const [a,b,word] of [[3,4,'abcbdaebeadfbdbegf'], [3,4,'abcdaebdfbadcfba'],
                          [4,5,'abcdeabcfabceghfe'], [4,5,'abcdeafcdbgbcdhigb']]) {
  const rank = run(a,b,word.length,word);
  const line = run(a,b,word.length,rank,1);
  assert.equal(line.split(',')[0],word);
  audit(a,b,word.length,line);
}
console.log(`Checked both targets on ${audited} positive cases, ${subsets} subsets without pruning.`);
