// For one replay, previous[t-1] holds the previous visit to the same page
// or 0. It is independent of the replacement policy. Step numbers start at 1.
function linkLoads(side, previous) {
  const load = new Uint32Array(previous.length+1);
  for (let t = 1; t <= previous.length; ++t) {
    const p = previous[t-1];
    // If p was a hit it left its FIFO insertion time unchanged.
    if (p) load[t] = side.prefix[p] > side.prefix[p-1] ? p : load[p];
  }
  return load;
}

function since(side, load, t) {
  // Reconstruct the situation BEFORE the request at t, even on a miss
  // that has reinserted this same page into the displayed queue.
  const rank = side.prefix[load];
  const misses = side.prefix[t-1] - rank;
  const eviction = misses < side.capacity ? null : side.loads[rank+side.capacity-1]+1;
  return {load,misses,eviction};
}

// This optional index belongs to one cold-start execution. In a witness
// the previous visit may be different from the one at the source index.
export function residenceIndex(log, previous) {
  if (log.trace.ids.length !== previous.length) throw new RangeError('上次访问表与轨迹长度不符。');
  const left = linkLoads(log.small,previous);
  const right = linkLoads(log.large,previous);
  return function before(step) {
    if (!Number.isInteger(step) || step < 1 || step > previous.length) {
      throw new RangeError('请提供该轨迹中的有效步号。');
    }
    if (!previous[step-1]) return null;
    return {
      previous:previous[step-1],
      small:since(log.small,left[step],step),
      large:since(log.large,right[step],step),
    };
  };
}
