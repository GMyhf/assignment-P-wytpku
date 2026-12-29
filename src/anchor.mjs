import { lowerBound } from './scope.mjs';
import { tryReload } from './reload.mjs';

// Construct a length-L witness around an actual large-cache eviction.
// This is a sufficient test only. Failure never excludes a length.
// docs/anchors.md gives the sequence W, P, x, C, x and index conventions.

// The paired pages P are the first m of W, in the same order. x is
// inserted at load, evicted at eviction, and revisited at end.
// All positions and ranks in this module are zero-based.
function build(ids, lists, a, b, load, eviction, end, pay) {
  const m = b - a + 1, s = Math.max(a+1, 2*m);
  const gap = b - s;
  if (load < s + m || eviction - load < b) return null;
  const x = ids[load], last = ids[eviction];
  const before = (p, i) => lists[p][lowerBound(lists[p], i) - 1] ?? -1;

  // Reserve C[b-1] for the original eviction. A paired page must
  // also have two visits before load, at least s positions apart.
  const latest = new Map(), options = [];
  for (let i = load + 1; i < eviction; ++i) {
    if (!pay()) return null;
    const p = ids[i];
    if (p === last || p === x) continue;
    if (!latest.has(p)) {
      const span = before(p,load) - lists[p][0];
      if (span >= s) options.push({ p, span });
    }
    latest.set(p,i);
  }
  if (latest.size < b-1 || options.length < m) return null;
  options.sort((u,v) => v.span - u.span);

  const W = new Uint32Array(s), P = new Uint32Array(m), C = new Uint32Array(b);
  const paired = new Map(), middle = new Map(), tail = new Map();
  C[b-1] = eviction;

  // W[m..s) may share a page with C[j] only after it is absent from
  // the large FIFO. Build latest-first as this restriction gets looser.
  function fillMiddle() {
    middle.clear();
    let i = P[0];
    for (let r = s-1; r >= m; --r) {
      while (true) {
        if (!pay() || --i <= W[m-1] + r - m) return false;
        const p = ids[i];
        if (p === x || paired.has(p) || middle.has(p)) continue;
        if (tail.has(p) && tail.get(p) < gap + r) continue;
        W[r] = i;
        middle.set(p,r);
        break;
      }
    }
    return true;
  }

  // Extend C with distinct pages. 'hits' counts paired pages already
  // used. 'slack' is the number of distinct unused names that may be lost.
  function extend(j, start, hits, slack) {
    if (j === b-1) return hits === m;
    let limit = eviction - (b-1-j);
    let deadline = Infinity;
    for (const [p,r] of paired) {
      if (tail.has(p)) continue;
      limit = Math.min(limit, latest.get(p) - Math.max(0, gap+r-j));
      deadline = Math.min(deadline, a-m+r-1);
    }
    const tried = new Set();
    for (let i = start; i <= limit; ++i) {
      if (!pay()) return false;
      const p = ids[i];
      if (p === x || p === last || tail.has(p)) continue;
      const finalVisit = latest.get(p) === i;
      if (finalVisit && slack === 0) limit = i;
      const room = slack; // taking this occurrence does not lose its name
      if (finalVisit) --slack;
      if (tried.has(p)) continue;
      tried.add(p);

      const hit = paired.has(p);
      const priorMisses = j - hits;
      if (hit) {
        const r = paired.get(p);
        if (j < gap+r || priorMisses > a-m+r-1) continue;
      } else if (priorMisses >= deadline) continue;

      C[j] = i;
      tail.set(p,j);
      // Changing C may require new W positions. On success they stay
      // valid for every ancestor with a shorter C. Restore on failure.
      if (middle.has(p) && gap + middle.get(p) > j && !fillMiddle()) {
        tail.delete(p);
        if (!fillMiddle()) return false;
        continue;
      }
      if (extend(j+1,i+1,hits+Number(hit),room)) return true;
      tail.delete(p);
    }
    return false;
  }

  function choose(r,start) {
    if (r === m) {
      let i = load;
      for (let h = m-1; h >= 0; --h) {
        if (!pay()) return false;
        i = before(ids[W[h]],i);
        if (i <= W[m-1] + s - m + h) return false;
        P[h] = i;
      }
      return fillMiddle() && extend(0,load+1,0,latest.size-b+1);
    }
    for (const {p} of options) {
      if (!pay()) return false;
      if (paired.has(p)) continue;
      const i = lists[p][lowerBound(lists[p],start)];
      if (i === undefined || i + s - r + m > load) continue;
      W[r] = i;
      paired.set(p,r);
      if (choose(r+1,i+1)) return true;
      paired.delete(p);
    }
    return false;
  }
  return choose(0,0) ? Uint32Array.of(...W,...P,load,...C,end) : null;
}

// Use at most a quarter of the joint budget. In free mode, try original
// large-only faults in chronological order and cap effort per revisit.
// With a fixed target only the specified load/eviction/revisit is allowed.
export function tryRevisits(log, target, meter, lower = null) {
  const { ids, labels } = log.trace;
  const { large, small } = log;
  const a = small.capacity, b = large.capacity;
  const cap = Math.floor(meter.limit / 4);
  const reload = target && target.smallLoad > target.largeLoad;
  if (!cap || (target && target.largeLoad > target.smallLoad)) return null;
  if (reload && (b !== a+1 || lower === null)) return null;
  const lists = new Array(labels.length);
  const n = target ? target.revisit : ids.length;
  for (let i = 0; i < n; ++i) (lists[ids[i]] ??= []).push(i);

  function attempt(load, eviction, revisit) {
    const stop = target ? cap : Math.min(cap,meter.bindings + 8192);
    const pay = () => meter.bindings < stop && meter.tick('bindings');
    if (!pay()) return null;
    ++meter.anchors;
    if (reload) return tryReload(ids,lists,b,target,lower,pay);
    return build(ids,lists,a,b,load,eviction,revisit,pay);
  }
  if (target) return attempt(target.largeLoad-1,target.eviction-1,target.revisit-1);

  const previous = new Int32Array(labels.length).fill(-1);
  for (let rank = 0; rank < large.loads.length && meter.bindings < cap; ++rank) {
    const step = large.loads[rank], page = ids[step];
    if (small.prefix[step+1] === small.prefix[step]) {
      const prior = previous[page];
      const found = attempt(large.loads[prior],large.loads[prior+b],step);
      if (found) return found;
    }
    previous[page] = rank;
  }
  return null;
}
