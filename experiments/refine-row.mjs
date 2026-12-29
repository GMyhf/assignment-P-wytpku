// Preserve the first comparison verbatim, and save the new policy on
// every input where either single-goal search was left open.
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { faults, sourceEvent } from '../tests/reference.mjs';

export const refineColumns = [
  'id','fixedStart','midFree','midFixed','midSource','guidePositions',
  'skipFixed','skipFree','chainRefs','allowance','localRefs','passes','improvements','cutoff','cuts',
  'free','fixed','low','high','freeSource','fixedSource','small','large','positions',
];

const oneBased = list => Array.from(list,p => p+1).join(' ');

export function refineRow(id, pages, result, first) {
  const { free, fixed, comparison:c } = result;
  const f = free.evidence, g = fixed.evidence;
  assert.deepEqual(c.gap, first.gap);
  assert.equal(c.operations, first.operations);
  if (f.floor === f.positions.length && g.floor === g.positions.length) {
    assert.deepEqual(c.final, first.final);
    assert.deepEqual(c.bestFixed, first.bestFixed);
    assert.deepEqual(c.bestFree, first.bestFree);
    assert.equal(c.local.references,0);
    assert.equal(c.attempts.length,0);
    return null;
  }

  // All old offered candidates stay available except when a provably
  // uncompetitive chain is skipped. The intermediate witness may help.
  const { a, b } = free;
  const { preLocal:stage, final, bestFixed:chosen, local } = c;
  const guide = f.greedy.positions;
  const compatible = guide.at(-1)+1 === g.target.revisit &&
    isDeepStrictEqual(sourceEvent(pages,a,b,guide),g.target);
  const previous = first.bestFixed.positions;
  const start = stage.fixed.source === 'anomaly-guided' ? guide : previous;
  assert.equal(stage.free.upper,first.final.free.upper);
  assert.equal(stage.fixed.upper, compatible ? Math.min(guide.length,previous.length) : previous.length);
  assert.equal(start.length,stage.fixed.upper);
  assert.ok(final.extra[0] >= first.final.extra[0] && final.extra[1] <= first.final.extra[1]);
  assert.ok(final.fixed.upper <= start.length && final.free.upper <= stage.free.upper);
  assert.equal(final.fixed.floor,first.final.fixed.floor);
  assert.equal(final.free.floor,first.final.free.floor);
  assert.ok(final.extra[0] <= final.extra[1]);

  for (const item of c.attempts) {
    assert.deepEqual(item,first.attempts.find(o => o.source === item.source));
  }
  const refs = c.attempts.reduce((n,t) => n+(t.references ?? 0),0);
  assert.ok(refs+local.limit <= 4*f.stats.limit);
  assert.ok(local.references <= local.limit);
  assert.equal(local.improvements,local.cuts.length);
  assert.equal(Boolean(local.improvements),chosen.source === 'local');
  const skip = key => c.skipped.find(t => t.source === key+'-single')?.minimum ?? '';
  for (const w of [c.bestFree,chosen]) {
    const pos = w.positions;
    const sub = Array.from(pos,p => pages[p]);
    assert.ok(pos.every((p,i) => p>=0 && p<pages.length && (!i || pos[i-1]<p)));
    assert.equal(w.small,faults(sub,a));
    assert.equal(w.large,faults(sub,b));
    assert.ok(w.large>w.small);
    assert.deepEqual(sourceEvent(pages,a,b,pos),w.event);
  }
  assert.equal(chosen.positions.at(-1)+1,g.target.revisit);
  assert.deepEqual(chosen.event,g.target);
  if (!local.improvements) assert.deepEqual(chosen.positions,start);
  if (c.bestFree.source === 'local') assert.deepEqual(c.bestFree,chosen);
  else assert.deepEqual(c.bestFree,first.bestFree);
  return [
    id, c.shared.fixed.upper, stage.free.upper, stage.fixed.upper, stage.fixed.source, oneBased(guide),
    skip('crossing'), skip('anomaly'), refs, local.limit, local.references,
    local.passes, local.improvements, Number(local.exhausted),
    local.cuts.map(row => oneBased(row) || '-').join('|'),
    final.free.upper, final.fixed.upper, ...final.extra, final.free.source, final.fixed.source,
    chosen.small, chosen.large, oneBased(chosen.positions),
  ];
}
