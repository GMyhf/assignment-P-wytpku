import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { matrixText, accessAt } from '../src/matrix.mjs';
import { analyze } from '../src/analyze.mjs';
import { difference } from './reference.mjs';

test('two by two multiplication — page alignment, row order and pretransposed B', () => {
  const small = { n: 2, page: 2, order: 'ijk' };
  const x = '0 2 0 3 4\n', y = '1 2 1 3 5\n';
  assert.equal(matrixText(small), x + x + y + y);
  assert.equal(matrixText({ ...small, order: 'jik' }), x + y + x + y);
  assert.equal(matrixText({ ...small, order: 'bt' }),
    '0 2 0 2 4\n0 3 0 3 4\n1 2 1 2 5\n1 3 1 3 5\n');
  for (const step of [0,21,3.25]) assert.throws(() => accessAt(small, step), /步号/);
  for (const bad of [{ n: 37 }, { n: 2.1 }, { page: 0 }, { page: 65 }, { order: 'kji' }]) {
    assert.throws(() => matrixText({ ...small, ...bad }), RangeError);
  }
});

test('C++ fixture, real matrix coordinates and independent compressed replay', () => {
  const spec = { n: 18, page: 8, order: 'ijk' };
  const text = readFileSync(new URL('../examples/matrix.txt', import.meta.url), 'utf8');
  assert.equal(matrixText(spec), text);
  const r = analyze(text, { maximum: 24 });
  assert.equal(r.original.trace.ids.length, 11988);
  assert.deepEqual(r.pairs, [{ a: 22, b: 23, delta: 75 }]);
  assert.deepEqual(r.fifo.slice(21,23), [2529,2604]);
  assert.deepEqual(r.lru.misses.slice(21,23), [1054,889]);
  assert.deepEqual(accessAt(spec, 322), { name: 'B', row: 12, col: 8, id: 69 });
  assert.deepEqual(accessAt(spec, 433), { name: 'B', row: 12, col: 11, id: 69 });
  assert.equal(r.explanation.crossing.eviction, 421);
  const e = r.evidence;
  assert.deepEqual([e.status, e.search.upper, e.positions.length], ['bound',51,50]);
  const kept = Array.from(e.positions, (i) => accessAt(spec, i + 1).id);
  assert.equal(difference(kept, 22, 23), 1);
  assert.equal(e.event.revisit,243);
  assert.equal(e.explanation.crossing.page,1); // a NEW cold start, not the same crossing
  assert.deepEqual(accessAt(spec,e.event.revisit), { name:'A', row:0, col:10, id:1 });
});

test('removing an anomaly does not imply fewer faults', () => {
  const spec = { n: 18, page: 8, order: 'jik' };
  const r = analyze(matrixText(spec), { maximum: 24, pair: [22,23] });
  assert.deepEqual(r.pairs, []);
  assert.deepEqual(r.fifo.slice(21,23), [3978,3978]);
  assert.equal(r.evidence, null);
});
