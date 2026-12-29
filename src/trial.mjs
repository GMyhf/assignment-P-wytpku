import { Fifo, HIT } from './fifo.mjs';

// Indexes into this log's trace, in increasing order. Each trial starts
// cold; it may skip one contiguous block in the selected list.
export function trialCounter(log, target = null) {
  const { ids, labels, positions: source } = log.trace;
  const left = new Fifo(log.small.capacity, labels.length);
  const right = new Fifo(log.large.capacity, labels.length);
  return (positions, dropStart = 0, dropEnd = 0) => {
    left.reset();
    right.reset();
    let smallLoad, largeLoad, eviction, firstCross, last;
    let matches = false;
    for (let j = 0; j < positions.length; ++j) {
      if (j >= dropStart && j < dropEnd) continue;
      const i = positions[j], id = ids[i];
      const x = left.access(id), y = right.access(id);
      if (!target) continue;
      last = (source ? source[i] : i) + 1;
      // Check before overwriting the load record on the crossing miss.
      if (!firstCross && right.misses > left.misses) {
        firstCross = last;
        matches = labels[id] === target.page && last === target.revisit &&
          smallLoad === target.smallLoad && largeLoad === target.largeLoad &&
          eviction === target.eviction;
      }
      if (labels[id] === target.page) {
        if (x !== HIT) smallLoad = last;
        if (y !== HIT) largeLoad = last;
      }
      if (y >= 0 && labels[y] === target.page) eviction = last;
    }
    const result = { small: left.misses, large: right.misses, delta: right.misses - left.misses };
    if (target) result.matches = matches && firstCross === last;
    return result;
  };
}

// On-demand teaching aid, separate from the evidence search and its budgets.
export const MAX_TRIALS = 512;

export function deletionTable(log, target = null) {
  const n = log.trace.ids.length;
  if (n > MAX_TRIALS) throw new RangeError(`逐次试删表仅支持至多 ${MAX_TRIALS} 项。`);
  const count = trialCounter(log, target);
  const indices = Array.from({ length: n }, (_, j) => j);
  return indices.map((j) => count(indices, j, j + 1));
}
