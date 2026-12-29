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

test('regression: sparse extra visits can still contain a long tight path', () => {
  const examples = [
    [6,9,23,'10 9 1 2 3 4 5 6 7 13 8 1 2 3 4 2 10 9 1 2 4 3 10 4 4 5 6 7 8 10'],
    [16,17,38,'1 2 3 4 16 5 6 7 8 9 10 11 12 13 14 15 3 16 17 1 2 23 18 1 2 10 3 4 5 11 6 7 4 8 9 4 10 11 17 10 12 13 13 14 15 16 10 17 8 18'],
  ];
  for (const [a,b,L,text] of examples) {
    const { evidence } = analyze(text, { pair: [a,b], maximum: b });
    assert.equal(evidence.status, 'bound');
    assert.ok(evidence.search.upper > L);
    assert.equal(evidence.positions.length, L);
    const x = text.split(' ').map(Number);
    assert.equal(difference(Array.from(evidence.positions, (i) => x[i]), a, b), 1);
  }
});

test('large pairs can search the tight layer above the general depth cap', () => {
  for (const [a,b] of [[15,16], [72,128], [127,128]]) {
    const x = constructExample(a, b);
    const text = [65535,...x].join(' ');
    const { evidence: e } = analyze(text, { pair: [a,b], maximum: b, limit: 0 });
    assert.equal(e.status, 'bound');
    assert.equal(e.positions.length, x.length);
    assert.equal(e.positions[0], 1);
    assert.ok(e.search.states > 0);
  }
});

test('larger search budget closes a genuine one-step uncertainty gap', () => {
  const opts = { maximum: 70, pair: [48, 70] };
  const normal = analyze(input('budget'), opts).evidence;
  assert.deepEqual([normal.status, normal.floor, normal.positions.length], ['single',144,145]);
  assert.equal(normal.search.stop, 'budget');
  const extra = analyze(input('budget'), { ...opts, search: MAX_SEARCH_LIMIT }).evidence;
  assert.equal(extra.status, 'bound');
  assert.equal(extra.positions.length, 144);
  assert.equal(extra.delta, 1);
});
