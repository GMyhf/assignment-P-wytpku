// Deliberately enumerate *all* restricted-growth strings at n=12, with
// neither canonical suffix counting nor preselection of positive results.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { difference, subsetCounts } from '../tests/reference.mjs';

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
let audited = 0;
for (const [a,b,n,count] of [[3,4,13,294],[3,4,16,12],[4,5,16,12],[4,6,18,4],[5,6,18,4]]) {
  const stride = Math.floor(Number(run(a, b, n)) / count);
  const selected = run(a, b, n, Math.floor(stride / 2), count, stride).split('\n');
  assert.equal(selected.length, count);
  for (const line of selected) {
    const [word, truth] = line.split(',');
    const counts = subsetCounts([...word], a, b);
    assert.ok(counts[n] > 0);
    assert.equal(counts.findIndex((v) => v > 0), Number(truth));
    ++audited;
  }
}
console.log(`Replayed all subsets for ${audited} positive cases without pruning.`);
