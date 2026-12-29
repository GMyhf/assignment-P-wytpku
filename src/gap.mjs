// Extra information for the two-goal comparison. See docs/gap.md.
// S and B are the last small and large loads of the crossing page.
// Work with zero-based positions inside this module, one-based in reports.
export function gapBound(log, target, universal) {
  if (!target || target.largeLoad >= target.smallLoad) return null;
  const { ids } = log.trace;
  const a = log.small.capacity, b = log.large.capacity;
  const B = target.largeLoad - 1, S = target.smallLoad - 1, E = target.eviction - 1;
  const x = ids[B], z = ids[E];
  const others = (start, end) => {
    const pages = new Set(ids.subarray(start, end));
    pages.delete(x);
    return pages;
  };
  const middle = others(B + 1, S);
  if (middle.size >= a) return null;
  // If B were also a small load, a distinct other pages would be
  // needed to evict x before S. Thus B must hit in the small queue.
  const distinct = middle.size;
  middle.delete(z); // z's large fault is reserved for E.
  const width = middle.size;

  // Earliest possible prior small reload. A later reload can only
  // decrease the set of available names between that visit and S.
  const seen = new Set();
  let prior = -1;
  for (let i = ids.indexOf(x) + 1; i < B; ++i) {
    if (ids[i] !== x) seen.add(ids[i]);
    else if (seen.size >= a) {
      prior = i;
      break;
    }
  }
  const room = prior < 0 ? null : others(prior + 1, S).size;
  const info = { distinct, width, earliest: prior < 0 ? null : prior + 1, room };
  if (room === null || room < a) {
    // B cannot be paired. The first unpaired gain precedes T by at
    // least the b large faults after B, the small reload S, and T.
    return { ...info, bridges: null, lower: universal + b + 3 };
  }

  const left = others(prior + 1, B);
  const right = others(S + 1, E + 1);
  let bridges = 0;
  for (const p of left) if (right.has(p) && !middle.has(p)) ++bridges;
  const needed = b - a + 2;
  const lower = 2 * a + b + 5 - width + Math.max(0, needed - bridges);
  return { ...info, bridges, lower };
}
