// Separate direct-indexed LRU, counting misses for just one capacity.
// Dense page p owns node p+1. Node 0 joins the newest and oldest pages.
// prev[node] === -1 marks a node outside the list.
export function linkedFaults(ids, unique, capacity) {
  const next = new Uint32Array(unique+1);
  const prev = new Int32Array(unique+1).fill(-1);
  prev[0] = 0;
  let faults = 0, size = 0;
  for (let i = 0; i < ids.length; ++i) {
    const p = ids[i]+1;
    if (prev[p] !== -1) {
      if (next[p] === 0) continue; // already newest
      next[prev[p]] = next[p];
      prev[next[p]] = prev[p];
    } else {
      ++faults;
      if (size < capacity) ++size;
      else {
        const oldest = next[0];
        next[0] = next[oldest];
        prev[next[0]] = 0;
        prev[oldest] = -1;
      }
    }
    next[prev[0]] = p;
    prev[p] = prev[0];
    next[p] = 0;
    prev[0] = p;
  }
  return faults;
}
