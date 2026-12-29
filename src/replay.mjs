import { Fifo, HIT } from './fifo.mjs';

// FIFO state after a prefix is the last c entries in its stream of misses.
// Save O(n) insertion steps, not O(n*c) copies of the queues.
function record(trace, capacity) {
  const cache = new Fifo(capacity, trace.labels.length);
  const prefix = new Uint32Array(trace.ids.length + 1);
  const loads = [];
  for (let i = 0; i < trace.ids.length; ++i) {
    if (cache.access(trace.ids[i]) !== HIT) loads.push(i);
    prefix[i + 1] = loads.length;
  }
  return { capacity, prefix, loads };
}

function miss(side, step) {
  return side.prefix[step] !== side.prefix[step - 1];
}

export function replay(trace, a, b) {
  const small = record(trace, a);
  const large = record(trace, b);
  let firstSplit = null;
  let firstGain = null;
  let firstCross = null;
  for (let step = 1; step <= trace.ids.length; ++step) {
    const left = miss(small, step);
    const right = miss(large, step);
    if (left !== right) firstSplit ??= step;
    if (!left && right) firstGain ??= step;
    if (large.prefix[step] > small.prefix[step]) firstCross ??= step;
  }
  return { trace, small, large, firstSplit, firstGain, firstCross };
}

function describe(trace, side, step) {
  const { capacity, loads, prefix } = side;
  const count = prefix[step];
  const start = Math.max(0, count - capacity);
  const hit = !miss(side, step);
  const name = (i) => trace.labels[trace.ids[i]];
  return {
    hit,
    faults: count,
    evicted: !hit && count > capacity ? name(loads[start - 1]) : null,
    queue: loads.slice(start, count).map(name),
  };
}

// Public step numbers and original positions count from 1.
export function frame(log, step) {
  const { trace, small, large } = log;
  if (!Number.isInteger(step) || step < 1 || step > trace.ids.length) {
    throw new RangeError(`请跳转到第 1 至 ${trace.ids.length} 步。`);
  }
  return {
    step,
    original: trace.positions ? trace.positions[step - 1] + 1 : step,
    page: trace.labels[trace.ids[step - 1]],
    small: describe(trace, small, step),
    large: describe(trace, large, step),
    delta: large.prefix[step] - small.prefix[step],
  };
}
