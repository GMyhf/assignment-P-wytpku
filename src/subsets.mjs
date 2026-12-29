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

// Check a pinned event by looking backwards through explicit queue histories.
// No symbolic step or matching window is used in the audit.
function matchesEvent(path, goal) {
  const last = path.at(-1);
  if (last.at !== goal.revisit || last.page !== goal.page) return false;
  let small, large, eviction;
  for (let j = path.length - 2; j >= 0; --j) {
    const item = path[j];
    if (item.delta > 0) return false;
    if (item.page === goal.page && item.left) small ??= item.at;
    if (item.page === goal.page && item.right) large ??= item.at;
    if (item.evicted === goal.page) eviction ??= item.at;
  }
  return small === goal.smallLoad && large === goal.largeLoad && eviction === goal.eviction;
}

export function auditSubsets(pages, a, b, target = null, positions = null) {
  if (pages.length > MAX_AUDIT) throw new RangeError(`独立穷举最多支持 ${MAX_AUDIT} 项。`);
  const histogram = Array(pages.length + 1).fill(0);
  const chosen = [], path = [];
  let tested = 0, best = null, required = [];
  function extend(start, small, large, delta) {
    ++tested;
    if (delta > 0 && (!target || matchesEvent(path, target))) {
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
      const next = delta + Number(right !== large) - Number(left !== small);
      if (target) path.push({
        at: (positions ? positions[i] : i) + 1, page: pages[i], delta: next,
        left: left !== small, right: right !== large,
        evicted: right !== large && large.length === b ? large[0] : null,
      });
      chosen.push(i);
      extend(i + 1, left, right, next);
      chosen.pop();
      if (target) path.pop();
    }
  }
  extend(0, [], [], 0);
  return { tested, best, histogram, required };
}
