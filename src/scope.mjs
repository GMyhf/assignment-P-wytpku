// First index in a sorted position list with value >= key.
export function lowerBound(list, key) {
  let lo = 0, hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (list[mid] < key) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// Safe preprocessing for the *exact* search. A greedy deletion need not
// preserve a shortest solution. These three reductions do. See docs/search.md.
export function indexTrace(trace, a, b, floor, target = null) {
  const runs = [];
  const frequency = new Uint32Array(trace.labels.length);
  // With a required event, do NOT rename/delete equivalent visits. A
  // prescribed index must stay available. Keep the whole prefix intact.
  const length = target ? target.revisit : trace.ids.length;
  for (let i = 0; i < length; ++i) {
    const page = trace.ids[i];
    // Two adjacent equal references can contribute at most one useful step.
    if (!target && i && trace.ids[i - 1] === page) continue;
    ++frequency[page];
    runs.push(i);
  }

  const original = [];
  const ids = [];
  const occurrences = new Array(frequency.length);
  const previous = [];
  let singletons = 0;
  for (const i of runs) {
    const page = trace.ids[i];
    singletons = frequency[page] === 1 ? singletons + 1 : 0;
    // Any b selected singletons in a row flush BOTH queues. They have no
    // future references and each adds the same fault to both sides.
    if (!target && singletons > b) continue;
    const list = occurrences[page] ??= [];
    previous.push(list.length ? list[list.length - 1] : -1);
    list.push(ids.length);
    original.push(i);
    ids.push(page);
  }

  // Partition at every boundary where no name occurs on both sides.
  // Fault differences add across such a cut for *any* subsequence, hence
  // an optimum lies wholly in one part. Even a non-anomalous part can win.
  const ranges = [];
  const later = new Uint32Array(ids.length);
  const busy = new Uint16Array(frequency.length);
  const index = { ids, occurrences, previous, later, original, ranges, busy, b };
  for (const list of occurrences) {
    if (!list) continue;
    for (let j = 0; j < list.length; ++j) later[list[j]] = list.length - j - 1;
  }
  if (target) {
    ranges.push({ start: 0, end: length });
    return index;
  }
  const needed = b - a + 1;
  let start = 0, last = 0, unique = 0, twice = 0, thrice = 0;
  for (let i = 0; i < ids.length; ++i) {
    const list = occurrences[ids[i]];
    if (previous[i] === -1) {
      ++unique;
      twice += list.length >= 2;
      thrice += list.length >= 3;
      last = Math.max(last, list[list.length - 1]);
    }
    if (i !== last) continue;
    // The proof in docs/bound.md needs m distinct matched pages (at least
    // three visits apiece) plus the revisited page x.
    if (i + 1 - start >= floor && unique > b && twice > needed && thrice >= needed) {
      ranges.push({ start, end: i + 1 });
    }
    start = i + 1;
    unique = twice = thrice = 0;
  }
  return index;
}
