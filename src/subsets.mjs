// An optional, tiny-input audit in the browser. No imports, no theorem or
// pruning. Visit every subset of positions exactly once, including the empty
// set. Branches share immutable prefixes but never use the source queue state.
export const MAX_AUDIT = 20;

function touch(queue, capacity, page) {
  if (queue.includes(page)) return queue;
  const next = queue.length === capacity ? queue.slice(1) : queue.slice();
  next.push(page);
  return next;
}

export function auditSubsets(pages, a, b) {
  if (pages.length > MAX_AUDIT) throw new RangeError(`独立穷举最多支持 ${MAX_AUDIT} 项。`);
  const histogram = Array(pages.length + 1).fill(0);
  const chosen = [];
  let tested = 0, best = null, required = [];
  function extend(start, small, large, delta) {
    ++tested;
    if (delta > 0) {
      ++histogram[chosen.length];
      if (!best || chosen.length < best.length) {
        best = chosen.slice();
        required = best.slice();
      } else if (chosen.length === best.length) {
        required = required.filter((i) => chosen.includes(i));
      }
    }
    for (let i = start; i < pages.length; ++i) {
      const left = touch(small, a, pages[i]);
      const right = touch(large, b, pages[i]);
      chosen.push(i);
      extend(i + 1, left, right, delta + Number(right !== large) - Number(left !== small));
      chosen.pop();
    }
  }
  extend(0, [], [], 0);
  return { tested, best, histogram, required };
}
