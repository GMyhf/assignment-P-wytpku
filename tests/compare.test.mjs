import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyze } from '../src/analyze.mjs';
import { compareGoals, compareEvidence } from '../src/compare-goals.mjs';
import { comparisonSummary } from '../src/compare-format.mjs';
import { auditSubsets } from '../src/subsets.mjs';
import { summary } from '../src/format.mjs';
import { sourceEvent, faults } from './reference.mjs';

const load = name => readFileSync(new URL(`../examples/${name}.txt`, import.meta.url), 'utf8').trim();

function check(text, options = {}) {
  const r = compareGoals(text, options);
  const data = comparisonSummary(r);
  assert.deepEqual(data.free, summary(analyze(text, options)));
  if (!r.free.evidence) {
    assert.equal(data.fixed, null);
    assert.equal(data.comparison, null);
    return null;
  }
  assert.deepEqual(data.fixed, summary(analyze(text, { ...options, keepCrossing: true })));
  const { a, b, pages } = data.free;
  const target = sourceEvent(pages, a, b);
  const { gap, operations, attempts, bestFree, bestFixed, shared, preLocal, local, final } = data.comparison;
  const convert = array => array.map(p => p-1);
  for (const best of [bestFree, bestFixed]) {
    const positions = convert(best.positions);
    const sub = positions.map(i => pages[i]);
    assert.ok(positions.every((p,i) => p>=0 && p<pages.length && (!i || p>positions[i-1])));
    assert.equal(best.small, faults(sub, a));
    assert.equal(best.large, faults(sub, b));
    assert.ok(best.large > best.small);
    assert.deepEqual(best.event, sourceEvent(pages, a, b, positions));
  }
  assert.ok(bestFixed.fixed);
  assert.deepEqual(bestFixed.event, target);
  assert.equal(bestFixed.positions.at(-1), target.revisit);
  assert.equal(bestFree.positions.length, final.free.upper);
  assert.equal(bestFixed.positions.length, final.fixed.upper);
  assert.ok(final.free.floor <= final.fixed.floor && final.free.upper <= final.fixed.upper);
  for (const label of ['free','fixed']) {
    const old = data[label].evidence;
    assert.ok(old.floor <= shared[label].floor && shared[label].floor === final[label].floor);
    assert.ok(final[label].upper <= shared[label].upper && shared[label].upper <= old.positions.length);
  }
  assert.ok(operations <= data.free.evidence.search.limit);
  assert.ok(attempts.length <= 5);
  const spent = attempts.reduce((n,t) => n+(t.references ?? 0),0);
  assert.ok(local.references <= local.limit && local.limit+spent <= 4*data.free.evidence.stats.limit);
  for (const item of attempts) {
    assert.equal(item.source === 'gap', item.references === null);
    assert.ok(item.references <= data.free.evidence.stats.limit);
  }
  if (pages.length <= 20) {
    // No minimumLength, interval rule, event rule or pruning in this check.
    const f = auditSubsets(pages, a, b).best.length;
    const c = auditSubsets(pages, a, b, target).best.length;
    if (gap) assert.ok(gap.lower <= c);
    for (const { free, fixed, extra } of [shared, preLocal, final]) {
      assert.ok(free.floor <= f && f <= free.upper);
      assert.ok(fixed.floor <= c && c <= fixed.upper);
      assert.ok(extra[0] <= c-f && c-f <= extra[1]);
    }
  }
  return data.comparison;
}

test('two-goal comparison separates optimal lengths from candidate lengths', () => {
  const text = load('crossing');
  const full = check(text);
  assert.deepEqual(full.final.extra, [3,3]);
  assert.deepEqual([full.bestFree.event.page, full.bestFixed.event.page], [5,6]);
  const open = check(text,{search:0, limit:17});
  assert.deepEqual(open.final.extra, [0,3]);
  assert.deepEqual(open.attempts.map(i => i.references), [13,13]);
  assert.deepEqual(open.skipped.map(i => i.minimum), [62,62]);
  const { free,fixed } = compareGoals(text,{search:0,limit:17});
  const prior = compareEvidence(free,fixed,false);
  assert.deepEqual(prior.attempts.map(i => i.references), [13,17,13,17]);
  const stop = check(text,{search:0, limit:0});
  assert.equal(stop.attempts.length, 0);
  assert.deepEqual(stop.final.extra, [0,3]);
  assert.deepEqual(check(load('classic')).final.extra, [0,0]);
  assert.equal(check(load('tie')), null);
  assert.equal(check(text,{pair:[2,4]}),null);
});

// Reduced from the short-input survey. Include both directions of transfer,
// the extra trial methods, and a strict but unresolved positive difference.
test('only compatible answers transfer and all shorter feasible lengths bound the optimum', () => {
  for (const [a,word,limit,search,free,fixed,extra] of [
    [3,'abcdaeacdfcdgbf',17,0,'crossing-single','crossing-single',[0,2]],
    [3,'aabacdefadegdhecg',17,0,'crossing-blocks','crossing-blocks',[0,0]],
    [3,'abcdaebccfbgcafbg',230,107,'anomaly','crossing',[1,4]],
    [3,'abcdaebeadfbggdaf',230,107,'crossing','crossing',[0,0]],
    [4,'aabcdefbcfagcbdhfg',0,280,'anomaly','anomaly',[0,0]],
    [4,'aabcdefbggchcbaegh',230,107,'anomaly','crossing',[0,0]],
    [5,'abcdefagbhibagdfjih',1000,0,'anomaly-blocks','anomaly-blocks',[0,0]],
    [6,'abcdefgabchijcbefkhi',230,107,'anomaly-single','anomaly-single',[0,0]],
  ]) {
    const text = Array.from(word, c => 4294967295-(c.charCodeAt(0)-97)*2371).join(',');
    const { final } = check(text,{ pair:[a,a+1], limit, search });
    assert.deepEqual([final.free.source, final.fixed.source, final.extra], [free,fixed,extra], word);
  }
});

test('tile transpose retains the actual four source positions and proves a cost of eleven', () => {
  const example = load('transpose');
  const c = check(example,{ maximum:32 });
  assert.deepEqual(c.gap, { distinct:9, width:8, earliest:1248, room:24, bridges:9, lower:55 });
  assert.equal(c.operations,3981);
  assert.equal(c.attempts.length,1);
  assert.equal(c.bestFixed.source,'gap');
  assert.deepEqual(c.bestFixed.event,
    {page:65,smallLoad:1456,largeLoad:1440,eviction:1582,revisit:1584});
  assert.deepEqual(c.final.extra,[11,11]);
  const short = check(example,{ maximum:32, limit:0, search:1 });
  assert.equal(short.operations,1);
  assert.equal(short.attempts.length,0);
  assert.equal(short.final.fixed.floor,55);
});

test('a fixed optimum can close a free interval even after the free search has stopped', () => {
  const c = check(load('budget'), {maximum:70,pair:[48,70]});
  assert.equal(c.bestFree.source,'crossing');
  assert.equal(c.bestFree.positions.length,144);
  assert.deepEqual(c.final.extra,[0,0]);
  assert.deepEqual(c.attempts,[]);
});
