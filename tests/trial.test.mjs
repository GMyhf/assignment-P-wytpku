import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyze, inspectSelection } from '../src/analyze.mjs';
import { frame } from '../src/replay.mjs';
import { summary } from '../src/format.mjs';
import { trialCounter, deletionTable } from '../src/trial.mjs';
import { auditSubsets } from '../src/subsets.mjs';
import { subsetCounts, faults, generator } from './reference.mjs';

function load(name) {
  return analyze(readFileSync(new URL(`../examples/${name}.txt`, import.meta.url), 'utf8'));
}

test('a double hit is indispensable in the unique shortest reconstruction', () => {
  const r = load('restore');
  const d = summary(r);
  const pre = frame(r.original, 6);
  const post = frame(r.evidence.log, 4);
  assert.deepEqual([pre.small.hit, pre.large.hit, pre.page], [true,true,3]);
  assert.deepEqual([post.small.hit, post.large.hit, post.page, post.original], [false,false,3,6]);
  assert.equal(d.schema, 'cachescope/1');
  assert.equal(d.evidence.greedy.positions.includes(6), false);
  assert.equal(d.evidence.positions.includes(6), true);
  const independent = auditSubsets(d.pages, 3, 4);
  assert.equal(independent.tested, 65536);
  assert.deepEqual(independent.histogram, subsetCounts(d.pages, 3, 4));
  assert.deepEqual(independent.histogram.slice(12), [1,1,0,1,1]);
  assert.deepEqual(independent.required.map((i) => i + 1), d.evidence.positions);
  const greedy = d.evidence.greedy.positions.map((i) => d.pages[i - 1]);
  const reduced = auditSubsets(greedy, 3, 4);
  assert.equal(reduced.tested, 32768);
  assert.equal(reduced.best.length, 15);
  assert.equal(reduced.histogram.reduce((a,b) => a+b), 1);
});

test('no single deletion works, yet a two-deletion move succeeds', () => {
  const r = load('trap');
  const greedy = r.evidence.greedy;
  const { log } = inspectSelection(r, greedy.positions);
  const rows = deletionTable(log);
  assert.equal(rows.length, 15);
  assert.ok(rows.every((x) => x.delta <= 0));
  const selected = greedy.positions.filter((i) => ![0,7].includes(i));
  const tryBoth = trialCounter(r.original)(selected);
  assert.ok(tryBoth.delta > 0);
  assert.equal(inspectSelection(r, selected).delta, tryBoth.delta);
  const tied = summary(load('tie'));
  assert.equal(tied.evidence, null);
  assert.equal(auditSubsets(tied.pages,3,4).best.length, 12);
});

test('deletion counts and subset auditor agree with independent cold starts', () => {
  const rng = generator(3492085);
  for (let t = 0; t < 100; ++t) {
    const pages = Array.from({ length: 1 + rng(13) }, () => rng(10));
    const { original } = analyze(pages.join(' '));
    const rows = deletionTable(original);
    rows.forEach((row,j) => {
      const stay = pages.filter((_,i) => i !== j);
      const small = faults(stay,3), large = faults(stay,4);
      assert.deepEqual(row, { small, large, delta: large - small });
    });
    const audit = auditSubsets(pages, 3, 4);
    assert.equal(audit.tested, 2 ** pages.length);
    assert.deepEqual(audit.histogram, subsetCounts(pages, 3, 4));
  }
  assert.throws(() => auditSubsets(Array(21).fill(1),3,4), /20/);
  assert.throws(() => deletionTable(analyze('1 '.repeat(513)).original), /512/);
});
