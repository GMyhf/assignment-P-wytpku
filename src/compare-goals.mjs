import { analyze } from './analyze.mjs';
import { crossingOf, sameCrossing } from './crossing.mjs';
import { gapBound } from './gap.mjs';
import { rebuildGap } from './gap-rebuild.mjs';
import { reduce } from './reduce.mjs';
import { replay } from './replay.mjs';
import { subsequence } from './input.mjs';
import { explain } from './explain.mjs';

// All fixed witnesses are free witnesses. Transfer in the other direction
// requires both the four original positions AND the terminal crossing.
function evaluate(result, positions, target) {
  const log = replay(subsequence(result.original.trace, positions), result.a, result.b);
  const event = crossingOf(log, explain(log));
  const small = log.small.loads.length, large = log.large.loads.length;
  if (small >= large) throw new Error('比较候选未通过空队列重放。');
  const fixed = log.firstCross === positions.length && sameCrossing(event, target);
  return { positions, event, small, large, fixed };
}

function interval(floor, candidate) {
  const { source, positions } = candidate;
  if (floor > positions.length) throw new Error('可行证据与已证明的下界矛盾。');
  return { floor, upper: positions.length, source };
}

function snapshot(floorFree, floorFixed, bestFree, bestFixed) {
  const free = interval(floorFree, bestFree);
  const fixed = interval(floorFixed, bestFixed);
  const low = Math.max(0, fixed.floor - free.upper);
  const high = fixed.upper - free.floor;
  return { free, fixed, extra: [low, high] };
}

// The single-goal results, including their budgets and certainty labels,
// stay intact. Only the optional comparison spends the extra budgets.
export function compareGoals(text, options = {}) {
  const { maximum, pair, limit, search } = options;
  const free = analyze(text, { maximum, pair, limit, search });
  if (!free.evidence) return { free, fixed: null, comparison: null };
  const fixed = analyze(text, { maximum, pair: [free.a, free.b], limit, search, keepCrossing: true });
  const f = free.evidence, c = fixed.evidence;
  const target = c.target, log = free.original;
  const gap = gapBound(log, target, free.bound);
  const floorFree = f.floor;
  const floorFixed = Math.max(c.floor, floorFree, gap?.lower ?? 0);
  let bestFree, bestFixed;
  const attempts = [];

  function offer(source, positions, requireFixed, references = null) {
    const candidate = { source, ...evaluate(free, positions, target) };
    if (requireFixed && !candidate.fixed) throw new Error('固定候选没有保留原首次反超。');
    if (!bestFree || positions.length < bestFree.positions.length) bestFree = candidate;
    if (candidate.fixed && (!bestFixed || positions.length < bestFixed.positions.length)) {
      bestFixed = candidate;
    }
    if (source !== 'anomaly' && source !== 'crossing') attempts.push({ source, positions, references });
    return candidate;
  }

  offer('anomaly', f.positions, false);
  const own = offer('crossing', c.positions, true);
  // Break a first-round tie in favour of the original route for each goal.
  if (bestFixed.positions.length === own.positions.length) bestFixed = own;

  const built = rebuildGap(log, target, floorFixed, bestFixed.positions.length, c.search.limit);
  if (built.positions) offer('gap', built.positions, true);
  const state = () => snapshot(floorFree, floorFixed, bestFree, bestFixed);
  const shared = state();

  // Extra chains start at the raw prefix (fixed) or full trace (free).
  // Skip a block pass with exactly the same seed as the guided analysis.
  // The fixed goal goes first since each success can help both goals.
  for (const r of [fixed, free]) {
    const pinned = r === fixed, goal = pinned ? target : null;
    const stats = r.evidence.stats;
    const rawLength = pinned ? target.revisit : log.trace.ids.length;
    for (const method of ['blocks', 'single']) {
      const settled = pinned ? bestFixed.positions.length === floorFixed :
        bestFree.positions.length === floorFree;
      if (settled || !stats.limit) break;
      if (method === 'blocks' && rawLength === stats.seedLength) continue;
      const next = reduce(log, { method, limit: stats.limit }, goal);
      offer(r.goal + '-' + method, next.positions, pinned, next.stats.references);
    }
  }
  const comparison = {
    gap, operations: built.operations, attempts, shared, final: state(), bestFree, bestFixed,
  };
  return { free, fixed, comparison };
}
