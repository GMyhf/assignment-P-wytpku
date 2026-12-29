// Metamorphic audit. Repeating a visit adjacently cannot change the
// minimum for either goal. Include page 0, large names and small budgets.
import { once } from 'node:events';
import { compareGoals } from '../src/compare-goals.mjs';
import { comparisonSummary } from '../src/compare-format.mjs';
import { readCensus } from './census-data.mjs';
import { representatives } from './census-examples.mjs';

let rng = 0x982edff3;
function random(n) {
  rng = (Math.imul(1664525, rng) + 1013904223) >>> 0;
  return Math.floor((rng / 2**32) * n);
}
const limits = [0,1,6,7,8,11,12,15,16,17,18,20,21,26,30,32,42,92,104,300,511,720,5000,2000000];
const searches = [0,1,2,3,4,11,12,30,60,200,511,2100,50000,250000];

for (const cell of readCensus().values()) {
  const { a, b } = cell;
  for (const {word, free, fixed, code} of representatives(cell)) {
    for (const size of [4, 2]) {
      const copies = Array.from(word, () => 1 + random(size));
      const length = copies.reduce((sum, x) => sum+x, 0);
      copies[word.length-1] += Math.max(0, 21-length);
      const pages = Array.from(word, (c, i) => {
        const p = c === 'a' ? 0 : 4294967295 - 37*(c.charCodeAt(0)-98);
        return Array(copies[i]).fill(p);
      }).flat();
      const limit = limits[random(limits.length)], search = searches[random(searches.length)];
      const data = compareGoals(pages.join(' '), {maximum:b, pair:[a,b], limit, search});
      const report = comparisonSummary(data);
      const line = JSON.stringify({a,b,word,copies,limit,search,free,fixed,code,report});
      if (!process.stdout.write(line+'\n')) await once(process.stdout, 'drain');
    }
  }
}
