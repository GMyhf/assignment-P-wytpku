import { enumeratePlans } from './plans.mjs';

export const DEFAULT_SEARCH_LIMIT = 250_000;
export const MAX_SEARCH_LIMIT = 2_000_000;
export const MAX_DEPTH = 32;

export function searchMeter(limit) {
  if (!Number.isInteger(limit) || limit < 0 || limit > MAX_SEARCH_LIMIT) {
    throw new RangeError(`搜索预算应为 0 至 ${MAX_SEARCH_LIMIT} 的整数。`);
  }
  return {
    limit, states: 0, bindings: 0, plans: 0, stopped: null,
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

function indexTrace(trace) {
  const { ids, labels } = trace;
  const occurrences = Array.from({ length: labels.length }, () => []);
  const previous = new Int32Array(ids.length);
  const later = new Uint32Array(ids.length);
  for (let i = 0; i < ids.length; ++i) {
    const list = occurrences[ids[i]];
    previous[i] = list.length ? list[list.length - 1] : -1;
    list.push(i);
  }
  for (const list of occurrences) {
    for (let j = 0; j < list.length; ++j) later[list[j]] = list.length - j - 1;
  }
  return { ids, occurrences, previous, later };
}

function atLeast(list, start) {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (list[mid] < start) lo = mid + 1;
    else hi = mid;
  }
  return list[lo] ?? Infinity;
}

function embed({ word, forbidden, uses }, index, meter) {
  const { ids, occurrences, previous, later } = index;
  const positions = new Uint32Array(word.length);
  const values = new Uint32Array(word.length);

  function bind(step, start) {
    if (step === word.length) return true;
    const end = ids.length - (word.length - step);
    const variable = word[step];
    if (step !== variable) {
      // For a fixed page the earliest position leaves the largest suffix.
      if (!meter.tick('bindings')) return false;
      const i = atLeast(occurrences[values[variable]], start);
      if (i > end) return false;
      positions[step] = i;
      return bind(step + 1, i + 1);
    }
    for (let i = start; i <= end; ++i) {
      if (!meter.tick('bindings')) return false;
      if (previous[i] >= start || later[i] + 1 < uses[step]) continue;
      const page = ids[i];
      if (forbidden[step].some((v) => values[v] === page)) continue;
      positions[step] = i;
      values[step] = page;
      if (bind(step + 1, i + 1)) return true;
      if (meter.stopped) return false;
    }
    return false;
  }
  return bind(0, 0) ? positions : null;
}

// Search the full original, never just the greedy candidate. Only completed
// lengths can advance the lower bound on the optimum for this specific input.
export function improve(log, candidate, meter) {
  const a = log.small.capacity;
  const b = log.large.capacity;
  const upper = candidate.positions.length;
  const index = upper > candidate.floor && candidate.floor <= MAX_DEPTH && meter.limit
    ? indexTrace(log.trace) : null;
  let positions = candidate.positions;
  let floor = candidate.floor;
  while (floor < upper && !meter.stopped) {
    if (floor > MAX_DEPTH) {
      meter.stopped = 'depth';
      break;
    }
    enumeratePlans(a, b, floor, meter, (plan) => {
      const found = embed(plan, index, meter);
      if (found) {
        positions = found;
        meter.stopped = 'found';
      }
    });
    if (!meter.stopped) ++floor;
  }

  const search = {
    lower: candidate.floor, upper, limit: meter.limit, states: meter.states,
    bindings: meter.bindings, plans: meter.plans, stop: meter.stopped ?? 'closed',
  };
  const proved = positions.length === floor;
  const status = !proved ? candidate.status : floor === candidate.floor ? 'bound' : 'exact';
  return { positions, floor, status, stats: candidate.stats, search };
}
