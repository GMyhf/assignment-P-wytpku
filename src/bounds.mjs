// See docs/bound.md for a proof. This bound concerns ALL cold-start traces.
// A specific input need not contain an anomalous subsequence of this length.
export function minimumLength(a, b) {
  const gap = b - a;
  if (b >= 2 * a - 1) return null;
  return 2 * b + 4 + Math.max(0, 2 * gap + 1 - a);
}

// For first-crossing witnesses only, not for arbitrary positive replays.
// These are lower bounds, not necessarily attained. See docs/loads.md.
export function minimumForEvent(a, b, target, ids = null) {
  const base = minimumLength(a,b);
  if (base === null || !target || target.smallLoad === target.largeLoad) return base;
  if (target.largeLoad < target.smallLoad) {
    return base + 3 + Number(ids !== null && !allowsThreeExtra(ids,a,target));
  }
  const s = Math.max(a + 1, 2 * (b - a + 1));
  return base + Math.max(4,b - s + 3);
}

// At L+3 one of two positional patterns must still be possible. Failure
// of both raises only the *fixed-event* bound, by one. See docs/loads.md.
function allowsThreeExtra(ids, a, target) {
  const B = target.largeLoad-1, S = target.smallLoad-1;
  const E = target.eviction-1, T = target.revisit-1;
  const x = ids[T], y = ids[E];
  const distinct = (start,end,needed,exclude = x) => {
    const seen = new Set();
    for (let i = start+1; i < end; ++i) {
      if (ids[i] !== x && ids[i] !== exclude) seen.add(ids[i]);
      if (seen.size >= needed) return true;
    }
    return false;
  };
  if (distinct(B,S,a) && distinct(E,T,2,y)) return true;
  // Otherwise B must be a paired gain and E the first unmatched one.
  const first = ids.indexOf(x);
  const reload = ids.indexOf(x,first+a+1);
  if (reload < 0 || reload >= B) return false;
  const prior = ids.indexOf(y,reload+1);
  return prior >= 0 && prior < B;
}

// A synthetic teaching example. Never substitute it for input-derived evidence.
export function constructExample(a, b) {
  if (minimumLength(a, b) === null) return null;
  const needed = b - a + 1;
  const split = Math.max(a + 1, 2 * needed);
  const pages = [];
  function run(from, to) {
    for (let p = from; p <= to; ++p) pages.push(p);
  }
  run(1, split);
  run(1, needed);
  pages.push(b + 1);
  run(split + 1, b);
  run(1, split);
  pages.push(b + 1);
  return pages;
}
