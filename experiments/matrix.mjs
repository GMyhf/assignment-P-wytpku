// Compare C++ output to the inverse index formula, then use literal list
// simulations on ALL capacity curves, including traces without any anomaly.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { matrixText } from '../src/matrix.mjs';
import { analyze } from '../src/analyze.mjs';
import { faults } from '../tests/reference.mjs';

const binary = fileURLToPath(new URL('../build/matmul', import.meta.url));
const capacities = Array.from({ length: 24 }, (_, i) => i + 1);

function run(order, n, page) {
  const text = execFileSync(binary, [n, page, order].map(String), { encoding: 'utf8' });
  assert.equal(text, matrixText({ n, page, order }));
  const pages = text.trim().split(/\s+/).map(Number);
  assert.equal(pages.length, n * n * (2 * n + 1));
  const r = analyze(text, { maximum: capacities.length });
  const fifo = capacities.map((c) => faults(pages, c));
  const lru = capacities.map((c) => faults(pages, c, 'lru'));
  assert.deepEqual(r.fifo, fifo);
  assert.deepEqual(r.lru.misses, lru);
  const expected = [];
  for (const b of capacities) {
    for (let a = 1; a < b; ++a) {
      const delta = fifo[b - 1] - fifo[a - 1];
      if (delta > 0) expected.push(`${a}-${b}+${delta}`);
    }
  }
  const actual = r.pairs.map(({ a, b, delta }) => `${a}-${b}+${delta}`);
  assert.deepEqual(actual.slice().sort(), expected.sort());
  const e = r.evidence;
  assert.equal(Boolean(e), expected.length > 0);
  if (e) {
    const reduced = Array.from(e.positions, (i, j) => {
      assert.ok(i < pages.length && (j === 0 || i > e.positions[j - 1]));
      return pages[i];
    });
    assert.equal(e.log.small.loads.length, faults(reduced, r.a));
    assert.equal(e.log.large.loads.length, faults(reduced, r.b));
    assert.ok(e.log.large.loads.length > e.log.small.loads.length);
  }
  console.log([order,n,page,pages.length,actual.length,actual.join('|'),
    e?.search.upper ?? '',e?.positions.length ?? '',e?.floor ?? '',e?.status ?? '',
    ...fifo,...lru].join(','));
}

console.log(['order,n,page,accesses,count,pairs,greedy,witness,floor,status',
  ...capacities.map((c) => 'fifo' + c),...capacities.map((c) => 'lru' + c)].join(','));
for (const order of ['ijk', 'jik', 'bt']) {
  for (let n = 2; n <= 36; ++n) {
    for (const page of [1,2,4,8,16,32,64]) run(order, n, page);
  }
}
