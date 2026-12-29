import { Fifo } from './fifo.mjs';

// Indexes into this log's trace, in increasing order. Each trial starts
// cold; it may skip one contiguous block in the selected list.
export function trialCounter(log) {
  const { ids, labels } = log.trace;
  const left = new Fifo(log.small.capacity, labels.length);
  const right = new Fifo(log.large.capacity, labels.length);
  return (positions, dropStart = 0, dropEnd = 0) => {
    left.reset();
    right.reset();
    for (let j = 0; j < positions.length; ++j) {
      if (j >= dropStart && j < dropEnd) continue;
      const id = ids[positions[j]];
      left.access(id);
      right.access(id);
    }
    return { small: left.misses, large: right.misses, delta: right.misses - left.misses };
  };
}

// On-demand teaching aid, separate from the evidence search and its budgets.
export const MAX_TRIALS = 512;

export function deletionTable(log) {
  const n = log.trace.ids.length;
  if (n > MAX_TRIALS) throw new RangeError(`逐次试删表仅支持至多 ${MAX_TRIALS} 项。`);
  const count = trialCounter(log);
  const indices = Array.from({ length: n }, (_, j) => j);
  return indices.map((j) => count(indices, j, j + 1));
}
