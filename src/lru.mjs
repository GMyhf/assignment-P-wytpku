// Maintain exactly one marker per distinct page, at its latest access.
class Fenwick {
  constructor(n) {
    this.tree = new Int32Array(n + 1);
  }

  add(i, change) {
    for (; i < this.tree.length; i += i & -i) this.tree[i] += change;
  }

  sum(i) {
    let total = 0;
    for (; i > 0; i -= i & -i) total += this.tree[i];
    return total;
  }
}

// A repeated page is in an LRU of size c iff its zero-based reuse distance
// is < c. First accesses are cold and use the distinct sentinel -1.
export function lruProfile(trace, maximum) {
  const { ids, labels } = trace;
  const bit = new Fenwick(ids.length);
  const last = new Uint32Array(labels.length);
  const previous = new Uint32Array(ids.length);
  const distance = new Int32Array(ids.length);
  const counts = new Uint32Array(maximum); // omit distances too large for any hit
  let cold = 0;

  for (let i = 0; i < ids.length; ++i) {
    const page = ids[i];
    const prior = last[page];
    previous[i] = prior;
    if (prior === 0) {
      ++cold;
      distance[i] = -1;
    } else {
      // sum(prior) includes this page. Only strictly newer markers count.
      const d = cold - bit.sum(prior);
      distance[i] = d;
      if (d < maximum) ++counts[d];
      bit.add(prior, -1);
    }
    last[page] = i + 1;
    bit.add(i + 1, 1);
  }

  const misses = [];
  let total = ids.length;
  for (const hits of counts) {
    total -= hits; // At capacity c, newly admitted hits have distance c-1.
    misses.push(total);
  }
  return { cold, previous, distance, misses };
}
