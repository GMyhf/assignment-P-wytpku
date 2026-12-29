// Read the frozen experiment design, not the set of files that happened
// to finish. A later audit can also re-count the 389 zero cells in C++.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readRows } from './census-format.mjs';

export const directory = fileURLToPath(new URL('results/census', import.meta.url));
const text = path => readFileSync(path,'utf8');

// For every k the fixed goal cannot have more successes by k than the
// free goal. Only a strict-cost pattern can contribute to the difference.
export function checkPairedBatch(row, shortest) {
  const name = [row.a,row.b,row.n,row.offset].join('-');
  let excess = 0;
  for (let k = 1; k <= row.n; ++k) {
    const free = row.optimum.get(k) ?? 0;
    const fixed = row.fixedOptimum.get(k) ?? 0;
    if (k < shortest) assert.equal(free+fixed,0,name);
    excess += free-fixed;
    assert.ok(0 <= excess && excess <= row.strictCost,name);
  }
  assert.equal(excess,0,name);
  if (row.answerOptimal === row.count) {
    assert.equal(row.changedEvent-row.switchAtSameOptimum,row.strictCost,name);
    assert.equal(row.shorter+row.greedyOptimal,row.count,name);
    assert.equal(row.bound,row.optimum.get(shortest) ?? 0,name);
  }
  if (row.fixedAnswerOptimal === row.count) {
    assert.equal(row.fixedShorter+row.fixedGreedyOptimal,row.count,name);
    assert.equal(row.fixedBound,row.fixedOptimum.get(shortest) ?? 0,name);
  }
}

export function readCensus(folder = directory) {
  const [heading, ...lines] = text(join(directory,'cells.csv')).trim().split(/\r?\n/);
  assert.equal(heading, 'a,b,n,total,count');
  assert.equal(lines.length, 31);
  const cells = new Map();
  for (const line of lines) {
    const fields = line.split(',').map(Number);
    const [a,b,n,total,count] = fields;
    assert.ok(fields.length === 5 && fields.every(Number.isSafeInteger) &&
      1 <= a && a < b && b <= 7 && n >= 1 && n <= 20 && total > 0, line);
    assert.equal(count, total <= 120_000_000 ? total : 100_000);
    const name = [a,b,n].join('-');
    assert.ok(!cells.has(name), 'duplicate cell ' + name);
    const csv = text(join(folder,name+'.csv'));
    const rows = readRows(csv,a,b,n,total,count);
    cells.set(name, {name,a,b,n,total,count,rows});
  }
  // Infer each universal threshold from the first nonempty cell,
  // independently of the product's minimum-length formula.
  for (const {a,b,rows} of cells.values()) {
    let shortest = 1;
    while (!cells.has([a,b,shortest].join('-'))) ++shortest;
    for (const row of rows) checkPairedBatch(row,shortest);
  }
  return cells;
}
