import { embed } from './bind.mjs';
import { indexTrace } from './scope.mjs';
import { enumeratePlans } from './plans.mjs';
import { crossingWindow } from './crossing.mjs';
import { minimumForEvent } from './bounds.mjs';
import { tryRevisits } from './anchor.mjs';
import { intervalFloor } from './interval.mjs';
import { smallTree, selectPositions } from './direct.mjs';

export const DEFAULT_SEARCH_LIMIT = 250_000;
export const MAX_SEARCH_LIMIT = 2_000_000;
export const MAX_GENERAL_DEPTH = 32;

export function searchMeter(limit) {
  if (!Number.isInteger(limit) || limit < 0 || limit > MAX_SEARCH_LIMIT) {
    throw new RangeError(`搜索预算应为 0 至 ${MAX_SEARCH_LIMIT} 的整数。`);
  }
  return {
    limit, states: 0, bindings: 0, plans: 0, anchors: 0, direct: 0, stopped: null,
    tick(type) {
      if (this.states + this.bindings >= this.limit) {
        this.stopped = 'budget';
        return false;
      }
      ++this[type];
      return true;
    },
  };
}

// Search the full original, never just the greedy candidate. Only completed
// lengths can advance the lower bound on the optimum for this specific input.
export function improve(log, candidate, meter, target = null) {
  const a = log.small.capacity;
  const b = log.large.capacity;
  const upper = candidate.positions.length;
  const { ids } = log.trace;
  const eventLower = minimumForEvent(a,b,target,ids);
  const intervals = upper > eventLower
    ? intervalFloor(ids,target?.revisit ?? ids.length,a,b,eventLower) : null;
  const lower = intervals?.lower ?? eventLower;
  if (lower > upper) throw new Error('证据与长度下界冲突。');
  const index = upper > lower && meter.limit
    ? indexTrace(log.trace, a, b, lower, target) : null;
  if (index && !index.ranges.length) throw new Error('搜索范围与已验证的证据冲突。');
  // Only spend the extra indexing cost where a long search region
  // remains after compaction. A long run of hits alone does not qualify.
  const long = index?.ranges.some(({start,end}) => end-start >= 2*lower);
  const anchored = long && !intervals ? tryRevisits(log,target,meter,lower) : null;
  const anchorOps = meter.bindings;
  if (anchored) meter.stopped = 'found';
  else if (upper > lower && !meter.limit) meter.stopped = 'budget';
  let positions = anchored ?? candidate.positions;
  let floor = lower;
  while (floor < upper && !meter.stopped) {
    // At small theoretical minima the restricted action order is cheap.
    // Otherwise, prefer a small concrete tree over a large symbolic one.
    const tight = floor === candidate.floor;
    if (index && (!tight || floor > MAX_GENERAL_DEPTH) && smallTree(index.ranges,floor)) {
      const found = selectPositions(index,a,b,floor,target,meter);
      if (found) {
        positions = found;
        meter.stopped = 'found';
      } else if (!meter.stopped) ++floor;
      continue;
    }
    if (floor > MAX_GENERAL_DEPTH && !tight) {
      meter.stopped = 'depth';
      break;
    }
    enumeratePlans(a, b, floor, meter, (plan) => {
      const bounds = target ? crossingWindow(plan, a, b, target) : null;
      if (target && !bounds) return;
      const found = embed(plan, index, meter, floor > MAX_GENERAL_DEPTH, bounds);
      if (found) {
        positions = found;
        meter.stopped = 'found';
      }
    });
    if (!meter.stopped) ++floor;
  }

  const search = {
    lower, upper, eventLower, overlap: intervals?.overlap ?? null,
    limit: meter.limit, states: meter.states, direct: meter.direct,
    anchors: meter.anchors, anchorOps,
    regions: index?.ranges.length ?? 0,
    indexed: index?.ranges.reduce((n, r) => n + r.end - r.start, 0) ?? 0,
    bindings: meter.bindings, plans: meter.plans, stop: meter.stopped ?? 'closed',
  };
  const proved = positions.length === floor;
  const status = !proved ? candidate.status : floor === candidate.floor ? 'bound' : 'exact';
  return { positions, floor, status, stats: candidate.stats, search };
}
