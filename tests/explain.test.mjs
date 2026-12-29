import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/analyze.mjs';
import { encode } from '../src/input.mjs';
import { replay } from '../src/replay.mjs';
import { explain } from '../src/explain.mjs';
import { constructExample } from '../src/bounds.mjs';
import { generator, simpleReplay } from './reference.mjs';

test('first unmatched event, first crossing, final sign are separate claims', () => {
  const input = (name) => readFileSync(new URL(`../examples/${name}.txt`, import.meta.url), 'utf8');
  const two = analyze(input('two-turns'));
  assert.equal(two.explanation.firstUnmatched.revisit, 14);
  assert.equal(two.explanation.firstUnmatched.page, 0);
  assert.equal(two.explanation.crossing.revisit, 16);
  assert.equal(two.explanation.crossing.page, 4);
  const tied = analyze(input('tie'));
  assert.equal(tied.explanation.firstUnmatched.revisit, 12);
  assert.equal(tied.explanation.crossing.revisit, 12);
  assert.equal(tied.delta, 0);
  assert.equal(analyze('0').explanation.crossing, null);
});

// Independent audit: look backwards through explicit queue snapshots instead
// of comparing last-load timestamps or indexing into the miss stream.
function audit(pages, a, b) {
  const left = simpleReplay(pages, a);
  const right = simpleReplay(pages, b);
  const charges = new Set();
  const log = replay(encode(pages), a, b);
  const info = explain(log);
  let first = null;
  let cross = null;
  for (let i = 0; i < pages.length; ++i) {
    if (right[i].faults > left[i].faults) cross ??= i + 1;
    if (!left[i].hit || right[i].hit) continue;
    let s = i - 1;
    while (pages[s] !== pages[i] || left[s].hit) --s;
    if (right[s].hit && !charges.has(s)) charges.add(s);
    else first ??= i + 1;
  }
  assert.equal(info.matched, charges.size);
  assert.equal(info.firstUnmatched?.revisit ?? null, first);
  assert.equal(info.crossing?.revisit ?? null, cross);
  assert.equal(info.gains - info.losses, right.at(-1).faults - left.at(-1).faults);
  if (cross !== null) assert.ok(first !== null && first <= cross);
  for (const span of [info.firstUnmatched, info.crossing]) {
    if (span === null) continue;
    const { page, smallLoad, largeLoad, eviction, revisit, smallMisses, largeMisses } = span;
    assert.ok(largeLoad < eviction && eviction < revisit);
    assert.equal(pages[revisit - 1], page);
    assert.equal(pages[smallLoad - 1], page);
    assert.equal(pages[largeLoad - 1], page);
    assert.equal(right[eviction - 1].evicted, page);
    assert.equal(left[smallLoad - 1].hit, false);
    assert.equal(right[largeLoad - 1].hit, false);
    assert.ok(smallMisses < a && largeMisses >= b);
    assert.equal(left.slice(smallLoad, revisit - 1).filter((x) => !x.hit).length, smallMisses);
    assert.equal(right.slice(largeLoad, revisit - 1).filter((x) => !x.hit).length, largeMisses);
    assert.ok(left.slice(smallLoad - 1, revisit).every((x) => x.queue.includes(page)));
    assert.ok(right.slice(eviction - 1, revisit - 1).every((x) => !x.queue.includes(page)));
  }
}

test('check lifetimes by walking 1,200 literal queue histories', () => {
  const random = generator(71345);
  for (let t = 0; t < 1200; ++t) {
    const a = 3 + random(7);
    const b = a + 1 + random(a - 2);
    const sequence = t % 2 ? constructExample(a, b) : [];
    for (let i = 0; i < t % 53; ++i) {
      sequence.splice(random(sequence.length + 1), 0, random(b + 2));
    }
    if (sequence.length) audit(sequence, a, b);
    else audit([42], a, b);
  }
});
