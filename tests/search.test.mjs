import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { analyze } from '../src/analyze.mjs';
import { constructExample } from '../src/bounds.mjs';
import { searchMeter, MAX_SEARCH_LIMIT } from '../src/search.mjs';
import { enumeratePlans } from '../src/plans.mjs';
import { difference, subsetCounts } from './reference.mjs';

function input(name) {
  return readFileSync(new URL(`../examples/${name}.txt`, import.meta.url), 'utf8').trim();
}

function checkOptimal(text, options = {}) {
  const { a, b, evidence } = analyze(text, options);
  const pages = text.split(/\s+/).map(Number);
  const counts = subsetCounts(pages, a, b);
  const best = counts.findIndex((n) => n > 0);
  assert.ok(['bound', 'exact'].includes(evidence.status));
  assert.equal(evidence.positions.length, best);
  assert.equal(evidence.floor, best);
  const reduced = Array.from(evidence.positions, (i) => pages[i]);
  assert.ok(difference(reduced, a, b) > 0);
  return counts;
}

test('complete subset enumeration — six distinct lengths in one trace', () => {
  const counts = checkOptimal(input('trap'));
  assert.deepEqual(counts.slice(12), [7,12,7,4,4,1]);
  const r = analyze(input('trap'));
  assert.equal(r.evidence.search.upper, 15);
  assert.equal(r.evidence.positions.length, 12);
  assert.equal(r.evidence.status, 'bound');
});

test('shortest input witness can be longer than the universal minimum', () => {
  const counts = checkOptimal(input('two-turns'));
  assert.equal(counts.reduce((x, y) => x + y), 1);
  const r = analyze(input('two-turns'));
  assert.equal(r.bound, 12);
  assert.equal(r.evidence.floor, 16);
  assert.equal(r.evidence.status, 'exact');
});

test('capacity, alphabet and operation order are not hard-coded', () => {
  for (const [a, b] of [[3,4], [4,5], [4,6]]) {
    const x = constructExample(a, b).map((x) => 4294967295 - 19 * x);
    x.unshift(13);
    checkOptimal(x.join(' '), { pair: [a, b], limit: 0 });
  }
});

test('budget cutoffs never complete a half-searched layer', () => {
  let last = 12;
  const text = input('two-turns');
  for (let search = 0; search < 5300; search += 23) {
    const { evidence: e } = analyze(text, { search });
    assert.ok(e.search.states + e.search.bindings <= search);
    assert.ok(e.floor >= last && e.floor <= 16);
    last = e.floor;
    assert.equal(e.status === 'exact', e.floor === 16);
    if (e.floor < 16) assert.equal(e.search.stop, 'budget');
  }
  assert.equal(last, 16);
  const r = analyze(input('trap'), { search: 0, limit: 0 });
  assert.equal(r.evidence.status, 'partial');
  assert.equal(r.evidence.floor, 12);
  assert.equal(r.evidence.positions.length, 15);
  assert.equal(analyze(input('trap'), { search: 0 }).evidence.status, 'single');
  assert.equal(analyze(input('tie')).evidence, null);
  for (const n of [NaN, -1, 1.1, MAX_SEARCH_LIMIT + 1]) {
    assert.throws(() => analyze('1', { search: n }), RangeError);
  }
});

test('symbolic plans enumerate both choices, including reuse of forgotten labels', () => {
  const m = searchMeter(1_000_000);
  const words = [];
  enumeratePlans(3, 4, 12, m, ({ word }) => words.push(word.join(' ')));
  assert.deepEqual(words.sort(), ['0 1 2 3 0 1 6 0 1 9 10 6', '0 1 2 3 0 1 6 0 8 1 10 6']);
  assert.equal(m.stopped, null);
});
