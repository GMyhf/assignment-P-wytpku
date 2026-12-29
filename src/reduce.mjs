import { Fifo } from './fifo.mjs';
import { minimumLength } from './bounds.mjs';

export const DEFAULT_REPLAY_LIMIT = 2_000_000;
export const MAX_REPLAY_LIMIT = 20_000_000;

// A trial costs one unit for each reference processed by the pair of FIFOs.
// The initial sweep and final verification always run outside this budget.
function makeProbe(log, limit, stats) {
  const { ids, labels } = log.trace;
  const left = new Fifo(log.small.capacity, labels.length);
  const right = new Fifo(log.large.capacity, labels.length);
  return function probe(positions, dropStart = 0, dropEnd = 0) {
    const cost = positions.length - (dropEnd - dropStart);
    if (stats.references + cost > limit) {
      stats.exhausted = true;
      return false;
    }
    ++stats.trials;
    stats.references += cost;
    left.reset();
    right.reset();
    for (let j = 0; j < positions.length; ++j) {
      if (j >= dropStart && j < dropEnd) continue;
      const page = ids[positions[j]];
      left.access(page);
      right.access(page);
    }
    return right.misses > left.misses;
  };
}

function cut(positions, from, to) {
  const out = new Uint32Array(positions.length - (to - from));
  out.set(positions.subarray(0, from));
  out.set(positions.subarray(to), from);
  return out;
}

function seed(log, guided) {
  const end = guided ? log.firstCross : log.trace.ids.length;
  const positions = new Uint32Array(end);
  let count = 0;
  for (let i = 0; i < end; ++i) {
    const hitBoth = log.small.prefix[i] === log.small.prefix[i + 1] &&
                    log.large.prefix[i] === log.large.prefix[i + 1];
    if (!guided || !hitBoth) positions[count++] = i;
  }
  // The first positive prefix still wins. Deleting a double hit changes
  // neither FIFO nor either counter. These are only upper-bound shortcuts.
  return positions.subarray(0, count);
}

// Split into blocks. Try a block alone, then its complement, and refine.
// Any accepted candidate must replay positively from two empty queues.
function byBlocks(positions, floor, probe, stats) {
  let parts = 2;
  while (positions.length > floor && !stats.exhausted) {
    const n = positions.length;
    const width = Math.ceil(n / parts);
    if (width <= 1) break; // Hand off to the explicit one-deletion check.
    let next = null;
    for (let i = 0; i < n && !next && !stats.exhausted; i += width) {
      const block = positions.subarray(i, i + width);
      if (block.length >= floor && probe(block)) next = block;
    }
    // For two blocks, each complement is the other block.
    if (parts > 2) {
      for (let i = 0; i < n && !next && !stats.exhausted; i += width) {
        const end = Math.min(n, i + width);
        if (n - end + i >= floor && probe(positions, i, end)) next = cut(positions, i, end);
      }
    }
    if (next) {
      positions = next;
      ++stats.blocks;
      parts = Math.max(2, parts - 1);
    } else {
      parts = Math.min(n, parts * 2);
    }
  }
  return positions;
}

export function reduce(log, { method = 'guided', limit = DEFAULT_REPLAY_LIMIT } = {}) {
  if (!Number.isInteger(limit) || limit < 0 || limit > MAX_REPLAY_LIMIT) {
    throw new RangeError(`缩减预算应为 0 至 ${MAX_REPLAY_LIMIT} 的整数。`);
  }
  if (!['single', 'blocks', 'guided'].includes(method)) throw new Error('未知的缩减方法。');
  if (log.large.loads.length <= log.small.loads.length) return null;
  const floor = minimumLength(log.small.capacity, log.large.capacity);
  if (floor === null) throw new Error('FIFO 总量与容量可行条件冲突。');
  let positions = seed(log, method === 'guided');
  const stats = {
    limit, seedLength: positions.length, references: 0, trials: 0,
    blocks: 0, singles: 0, checked: 0, exhausted: false,
  };
  const probe = makeProbe(log, limit, stats);
  if (method !== 'single') positions = byBlocks(positions, floor, probe, stats);
  while (positions.length > floor && stats.checked < positions.length && !stats.exhausted) {
    const j = stats.checked;
    if (probe(positions, j, j + 1)) {
      positions = cut(positions, j, j + 1);
      ++stats.singles;
      // Deletability is not monotone: all earlier checks are now obsolete.
      stats.checked = 0;
    } else if (!stats.exhausted) {
      ++stats.checked;
    }
  }

  const optimal = positions.length === floor;
  const status = optimal ? 'bound' : stats.checked === positions.length ? 'single' : 'partial';
  return { positions, floor, status, stats };
}
