// See docs/bound.md for a proof. This bound concerns ALL cold-start traces.
// A specific input need not contain an anomalous subsequence of this length.
export function minimumLength(a, b) {
  const gap = b - a;
  if (b >= 2 * a - 1) return null;
  return 2 * b + 4 + Math.max(0, 2 * gap + 1 - a);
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
