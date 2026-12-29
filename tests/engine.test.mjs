import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

import { encode, parseTrace, subsequence, utf8Reader, validateRange, MAX_LENGTH, MAX_CHARS } from '../src/input.mjs';
import { anomalies, fifoCurve, fifoFaults } from '../src/fifo.mjs';
import { frame, replay } from '../src/replay.mjs';
import { analyze } from '../src/analyze.mjs';
import { simpleReplay, generator, faults } from './reference.mjs';

const classic = readFileSync(new URL('../examples/classic.txt', import.meta.url), 'utf8').trim();

test('classic FIFO trace — known queues, totals, and three distinct landmarks', () => {
  const r = analyze(classic);
  assert.deepEqual(r.fifo, [12, 12, 9, 10, 5, 5, 5, 5]);
  assert.deepEqual(r.pairs, [{ a: 3, b: 4, delta: 1 }]);
  const log = r.original;
  assert.deepEqual([log.firstSplit, log.firstGain, log.firstCross], [5, 8, 12]);
  const rows = Array.from({ length: 12 }, (_, i) => frame(log, i + 1));
  assert.deepEqual(rows.map((x) => x.delta), [0,0,0,0,-1,-2,-2,-1,0,0,0,1]);
  assert.deepEqual(rows.map((r) => r.small.queue.join('')),
    ['1','12','123','234','341','412','125','125','125','253','534','534']);
  assert.deepEqual(rows.map((r) => r.large.queue.join('')),
    ['1','12','123','1234','1234','1234','2345','3451','4512','5123','1234','2345']);
  assert.equal(rows[10].large.evicted, 5);
  assert.equal(rows[11].small.hit, true);
  assert.equal(rows[11].large.hit, false);
  for (const i of [0, -1, 1.5, 13, NaN]) assert.throws(() => frame(log, i), RangeError);
});

test('a positive prefix may tie by the end', () => {
  const tied = analyze(classic + ' 2');
  assert.equal(tied.original.firstCross, 12);
  assert.equal(tied.delta, 0);
  assert.deepEqual(tied.pairs, []);
  assert.equal(analyze(classic + ' 1').delta, 1); // both miss on page 1
  assert.equal(analyze(classic, { pair: [4, 5] }).delta, -5);
  assert.deepEqual(anomalies([11, 8, 8, 10, 9]), [
    { a: 3, b: 4, delta: 2 }, { a: 2, b: 4, delta: 2 },
    { a: 3, b: 5, delta: 1 }, { a: 2, b: 5, delta: 1 },
  ]);
});

test('page 0, largest ID, leading zeroes, mixed separators and all hits', () => {
  const t = parseTrace('\ufeff0,01 1，\n4294967295\t 00');
  assert.deepEqual(t.labels, [0, 1, 4294967295]);
  assert.deepEqual([...t.ids], [0, 1, 1, 2, 0]);
  assert.deepEqual(fifoCurve(t, 4), [4, 4, 3, 3]);
  for (const x of ['0', '7 7 7 7']) {
    const r = analyze(x, { maximum: 2 });
    assert.deepEqual(r.fifo, [1, 1]);
    assert.equal(r.original.firstSplit, null);
  }
  const limit = analyze('1 '.repeat(MAX_LENGTH), { maximum: 128 });
  assert.equal(limit.fifo[127], 1);
});

test('invalid syntax, sizes and capacities fail with useful errors', () => {
  for (const [s, message] of [
    ['', /输入/], [' \n', /输入/], ['1.5', /第 1 项/], ['1 -1', /第 2 项/],
    ['7e0', /无效/], ['0x10', /无效/], ['1, ,2', /为空/], [',1', /为空/],
    ['3,', /缺少/], ['4294967296', /范围/], ['9'.repeat(400), /范围/],
    ['1 '.repeat(MAX_LENGTH + 1), /超过/], [' '.repeat(MAX_CHARS + 1), /太长/],
  ]) assert.throws(() => parseTrace(s), message);
  for (const k of [0, 1, -1, 129, NaN, 1.5]) assert.throws(() => validateRange(k), RangeError);
  for (const pair of [[1,1],[0,1],[4,3],[2,9],[1,3.5],[1],[1,2,3]]) {
    assert.throws(() => validateRange(8, pair), /容量/);
  }
});

test('UTF-8 input boundaries are checked before CRLF normalization', () => {
  const original = '\ufeff0，4294967295\u2003 01\r\n0';
  const data = Buffer.from(original);
  for (let i = 0; i <= data.length; ++i) {
    const decode = utf8Reader();
    assert.equal(decode(data.subarray(0,i)) + decode(data.subarray(i)) + decode(), original);
  }
  for (const bytes of [[255], [49, 0xe3, 0x80]]) {
    const decode = utf8Reader();
    assert.throws(() => decode(Uint8Array.from(bytes)) + decode(), /UTF-8/);
  }
  const decode = utf8Reader();
  decode(Buffer.from('\r\n'.repeat(MAX_CHARS/2)));
  assert.throws(() => decode(Buffer.from('0')), /太长/);
});

test('subsequence origins survive a new cold start and omitted labels', () => {
  const t = encode([42,7,2,7,2,1]);
  const s = subsequence(t, [1, 3, 4]);
  assert.deepEqual(fifoCurve(s, 5), [2,2,2,2,2]);
  const log = replay(s, 1, 3);
  assert.equal(frame(log, 1).original, 2);
  assert.equal(frame(log, 1).small.hit, false);
  assert.equal(frame(log, 2).small.hit, true);
  assert.equal(frame(log, 3).original, 5);
  for (const positions of [[-1],[0,0],[2,1],[0,2.5],[0,6]]) {
    assert.throws(() => subsequence(t, positions), RangeError);
  }
});

test('500 seeded traces — every eviction and queue vs independent arrays', () => {
  const random = generator(20261230);
  for (let trial = 0; trial < 500; ++trial) {
    const u = random(24) + 1;
    const pages = Array.from({ length: 1 + random(100) }, () => random(u) * 7919);
    const trace = encode(pages);
    const a = 1 + random(12);
    const b = a + 1 + random(8);
    const log = replay(trace, a, b);
    const small = simpleReplay(pages, a);
    const large = simpleReplay(pages, b);
    for (let j = 0; j < pages.length; ++j) {
      const row = frame(log, j + 1);
      assert.equal(row.page, pages[j]);
      assert.deepEqual(row.small, small[j]);
      assert.deepEqual(row.large, large[j]);
      assert.equal(row.delta, large[j].faults - small[j].faults);
    }
    const counts = Array.from({ length: b }, (_, i) => faults(pages, i + 1));
    assert.deepEqual(fifoCurve(trace, b), counts);
    assert.equal(fifoFaults(trace, a), counts[a - 1]);
  }
});
