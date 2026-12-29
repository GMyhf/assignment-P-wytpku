import { Fifo, HIT } from './fifo.mjs';

// A safety limit on the size of one complete tree, not extra budget.
// Only the choice of solver depends on this estimate. See docs/direct.md.
export const DIRECT_LIMIT = 65_536;
export const MAX_DIRECT_DEPTH = 512;

// In n positions there are C(n-k+j,j) increasing prefixes of length j
// leaving enough room for k items. Sum over j=1..k: C(n+1,k)-1.
export function smallTree(ranges, k) {
  if (k > MAX_DIRECT_DEPTH) return false;
  let size = 0;
  for (const { start, end } of ranges) {
    const n = end-start;
    if (n < k) continue;
    let ways = 1;
    const count = Math.min(k,n+1-k);
    for (let i = 1; i <= count; ++i) {
      ways = ways * (n+2-i) / i;
      if (size + ways - 1 > DIRECT_LIMIT) return false;
    }
    size += ways-1;
  }
  return size > 0;
}

// Fixed searches use an uncompressed prefix. In addition to requiring
// all four steps, keep x resident on each side up to its stated endpoint.
export function pins(target, ids) {
  if (!target) return null;
  const s = target.smallLoad-1, b = target.largeLoad-1;
  const e = target.eviction-1, t = target.revisit-1;
  const x = ids[t];
  return {
    required: [Math.min(s,b),Math.max(s,b),e,t],
    last: t,
    accepts(i, left, right) {
      if ((i === s && left === HIT) || (i === b && right === HIT)) return false;
      if (i > s && left === x) return false;
      if (i > b && (right === x) !== (i === e)) return false;
      return !(i > e && i < t && ids[i] === x);
    },
  };
}

// Enumerate actual input positions instead of abstract FIFO actions.
// Every branch performs and then undoes one access in each queue.
// Stop on success or a cutoff. A cutoff never rules out this length.
export function selectPositions(index, a, b, k, target, meter) {
  const { ids, previous, original, occurrences, ranges } = index;
  const small = new Fifo(a,occurrences.length), large = new Fifo(b,occurrences.length);
  const lock = pins(target,ids);
  const path = new Uint32Array(k);

  function walk(j, start, end) {
    let last = end - (k-j);
    if (lock) {
      // Find the next compulsory step BEFORE jumping to the last one.
      for (const q of lock.required) {
        if (q >= start) {
          last = Math.min(last,q);
          break;
        }
      }
      if (j === k-1) start = lock.last;
    }
    for (let i = start; i <= last; ++i) {
      if (!meter.tick('states')) return false;
      ++meter.direct;
      if (!lock && previous[i] >= start) continue; // same page, less suffix
      const page = ids[i];
      if (small.present[page] && large.present[page]) continue;
      const left = small.access(page), right = large.access(page);
      const delta = large.misses - small.misses;
      const remaining = k-j-1;
      const valid = delta + remaining > 0 && (!lock || lock.accepts(i,left,right));
      path[j] = original[i];
      const found = valid && (!remaining || (delta <= 0 && walk(j+1,i+1,end)));
      small.undo(page,left);
      large.undo(page,right);
      if (found || meter.stopped) return found;
    }
    return false;
  }
  for (const { start, end } of ranges) {
    if (end-start >= k && walk(0,start,end)) return path;
    if (meter.stopped) break;
  }
  return null;
}
