// One page, two ages. A FIFO insertion lasts until exactly c more misses.
// Step numbers are one-based, loads[] stores zero-based input positions.
function lifetime(log, id, smallLoad, largeLoad, revisit) {
  const { small, large, trace } = log;
  const k = large.prefix[largeLoad] + large.capacity;
  return {
    page: trace.labels[id],
    smallLoad,
    largeLoad,
    eviction: large.loads[k - 1] + 1,
    revisit,
    smallMisses: small.prefix[revisit - 1] - small.prefix[smallLoad],
    largeMisses: large.prefix[revisit - 1] - large.prefix[largeLoad],
  };
}

// Match each large-only miss (+) to the most recent small-side loading of the
// same page if that was a small-only miss (-) and has not yet been matched.
// A large loading at or after the small loading means that no match is left.
export function explain(log) {
  const { trace, small, large } = log;
  const lastSmall = new Uint32Array(trace.labels.length);
  const lastLarge = new Uint32Array(trace.labels.length);
  let gains = 0;
  let losses = 0;
  let matched = 0;
  let firstUnmatched = null;
  let crossing = null;
  for (let i = 1; i <= trace.ids.length; ++i) {
    const id = trace.ids[i - 1];
    const left = small.prefix[i] > small.prefix[i - 1];
    const right = large.prefix[i] > large.prefix[i - 1];
    if (left && !right) ++losses;
    if (right && !left) {
      ++gains;
      const s = lastSmall[id];
      const t = lastLarge[id];
      if (t < s) ++matched;
      else firstUnmatched ??= lifetime(log, id, s, t, i);
      if (i === log.firstCross) crossing = lifetime(log, id, s, t, i);
    }
    if (left) lastSmall[id] = i;
    if (right) lastLarge[id] = i;
  }
  return { gains, losses, matched, firstUnmatched, crossing };
}
