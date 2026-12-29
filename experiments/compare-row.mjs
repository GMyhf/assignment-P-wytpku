// Independent checks for the additional comparison fields. Baselines are
// recomputed even when a closed goal lets the product skip the same trial.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { faults, sourceEvent } from '../tests/reference.mjs';

const extra = ['crossing-blocks', 'crossing-single', 'anomaly-blocks', 'anomaly-single'];
const gapFields = ['distinct','width','earliest','room','bridges','lower'];
const names = ['free','fixed'];
const ends = ['Low','High'];
const witnessFields = ['Length','Source','Small','Large','Page','S','B','E','T','Positions'];
export const compareColumns = [
  'id', 'patternSHA256', ...gapFields, 'gapOps', 'gapPositions',
  ...extra.map(key => key+'Refs'),
  'singleFixed','blocksFixed','guidedFixed','answerFixed',
  'fixedFloor','sharedFree','sharedFixed',
  ...['before','shared','final'].flatMap(prefix => ends.map(x => prefix+x)),
  ...names.flatMap(prefix => witnessFields.map(x => prefix+x)),
];

const positionsOf = positions => Array.from(positions, i => i+1).join(' ');
const span = (lf,uf,lc,uc) => [Math.max(lc-uf,0), uc-lf];

export function compareRow(id, pages, key, event, result, baselines) {
  const { free, fixed, comparison:c } = result;
  const { a,b } = free;
  const f = free.evidence, g = fixed.evidence;
  const { gap, attempts, shared, final } = c;
  const floor = Math.max(g.floor, f.floor, gap?.lower ?? 0);
  const before = span(f.floor,f.positions.length,g.floor,g.positions.length);
  const costs = new Map();
  const choices = [];
  const matches = positions => positions.at(-1)+1 === event.revisit &&
    isDeepStrictEqual(sourceEvent(pages,a,b,positions),event);

  function offer(source, positions, pinned) {
    const ordered = positions.every((i,j) => i<pages.length && (!j || i>positions[j-1]));
    assert.ok(ordered && positions.length >= f.floor);
    const kept = Array.from(positions,i => pages[i]);
    const small = faults(kept,a), large = faults(kept,b);
    const fixed = matches(positions);
    assert.ok(small < large && (!pinned || fixed));
    if (fixed) assert.ok(floor <= positions.length);
    choices.push({ source, positions, fixed, small, large, event:sourceEvent(pages,a,b,positions) });
  }

  function optimal(pinned) {
    const own = pinned ? 'crossing' : 'anomaly';
    return choices.filter(c => !pinned || c.fixed).sort((x,y) =>
      x.positions.length-y.positions.length || Number(y.source===own)-Number(x.source===own))[0];
  }

  function check(stage) {
    for (const label of names) {
      const w = optimal(label==='fixed');
      const lower = label==='free' ? f.floor : floor;
      assert.deepEqual(stage[label],{ source:w.source, floor:lower, upper:w.positions.length });
    }
    const upper = stage.free.upper, limit = stage.fixed.upper;
    assert.ok(upper <= limit && upper <= f.positions.length && limit <= g.positions.length);
    assert.deepEqual(stage.extra,span(f.floor,upper,floor,limit));
    assert.ok(stage.extra[0] <= stage.extra[1]);
  }

  offer('anomaly', f.positions, false);
  offer('crossing', g.positions, true);
  const rebuilt = attempts.find(t => t.source === 'gap');
  assert.ok(c.operations >= 0 && c.operations <= 250000);
  if (rebuilt) {
    assert.ok(c.operations > 0 && rebuilt.references === null);
    assert.ok(rebuilt.positions.length < optimal(true).positions.length);
    offer('gap', rebuilt.positions, true);
  }
  check(shared);
  for (const { source, positions, references } of attempts) {
    if (source === 'gap') continue;
    assert.ok(extra.includes(source) && !costs.has(source));
    const [goal,name] = source.split('-');
    const baseline = baselines[goal][name];
    assert.equal(references,baseline.stats.references);
    assert.deepEqual(positions,baseline.positions);
    costs.set(source,references);
    offer(source,positions,goal==='crossing');
  }
  check(final);
  assert.deepEqual(c.bestFree,optimal(false));
  assert.deepEqual(c.bestFixed,optimal(true));
  assert.ok(final.extra[0] >= shared.extra[0] && shared.extra[0] >= before[0]);
  assert.ok(final.extra[1] <= shared.extra[1] && shared.extra[1] <= before[1]);

  // Include compatible baseline results even if the product did not use
  // them. They can refute an unjustified claim about a certified optimum.
  const compatible = [];
  for (const goal of ['anomaly','crossing']) {
    for (const { positions } of Object.values(baselines[goal])) {
      const pinned = goal === 'crossing' || matches(positions);
      if (goal === 'anomaly') compatible.push(Number(pinned));
      assert.ok(final.free.upper <= positions.length);
      if (pinned) assert.ok(floor <= positions.length);
      if (goal === 'crossing') assert.ok(final.fixed.upper <= positions.length);
    }
  }
  const witness = w => {
    const e = w.event;
    return [w.positions.length,w.source,w.small,w.large,e.page,
      e.smallLoad,e.largeLoad,e.eviction,e.revisit,positionsOf(w.positions)];
  };
  return [
    id,createHash('sha256').update(key).digest('hex'), ...gapFields.map(k => gap?.[k] ?? ''),
    c.operations,rebuilt ? positionsOf(rebuilt.positions) : '',
    ...extra.map(k => costs.get(k) ?? ''), ...compatible, Number(matches(f.positions)),
    floor,shared.free.upper,shared.fixed.upper,...before,...shared.extra,...final.extra,
    ...witness(c.bestFree), ...witness(c.bestFixed),
  ];
}
