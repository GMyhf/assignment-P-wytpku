import assert from 'node:assert/strict';
import test from 'node:test';
import { header, parseHistogram, readRows } from '../experiments/census-format.mjs';

// All eight positive equality patterns of length 12 at 3→4 have no
// shorter solution, for either objective. This fixture has no searches.
const record = '3,4,12,8,0,8,1,8,0,0,0,8,8,0,0,0,,0,,12=8,0,0,,,96,96,0,0,0,0,' +
               '8,0,0,0,8,8,0,0,0,,0,,12=8,0,0,,,96,96,0,0,0,0,0,0,0,0,0,,0,0';
const load = (s) => readRows(s,3,4,12,8,8);

test('incomplete rows, broken rank coverage and mutually inconsistent census totals fail closed', () => {
  const [row] = load(header+'\r\n'+record+'\r\n');
  assert.equal(row.optimum.get(12),8);
  assert.equal(row.fixedSumAnswer,96);
  for (const invalid of [record, header, header+'\n'+record+'\n'+record, header+'\n'+record+',']) {
    assert.throws(() => load(invalid));
  }
  for (const [column,value] of Object.entries({
    offset:1, count:7, stride:2, total:7, answerOptimal:7, bound:7, maxOps:5,
    sumAnswer:95, fixedSumGreedy:97, fixedSumReferences:18000000,
    fixedDirectOps:2, intervalCloses:1, directSearches:1, totalCost:1,
    changedPage:1, strictCost:1, costCase:'abcdabeabecd',
  })) {
    const fields = record.split(',');
    const i = header.split(',').indexOf(column);
    assert.ok(i>=0);
    fields[i] = String(value);
    assert.throws(() => load(header+'\n'+fields.join(',')),column);
  }
});

test('histograms retain integer counts and strictly ascending, nonempty bins', () => {
  assert.deepEqual([...parseHistogram('12=5|15=3',15,8)],[[12,5],[15,3]]);
  for (const x of ['12=7','12=5|12=3','15=3|12=5','12=8|15=0','16=8','12=-1','']) {
    assert.throws(() => parseHistogram(x,15,8));
  }
});
