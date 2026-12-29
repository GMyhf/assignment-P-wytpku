// Deliberately small & slow. Original page numbers, linear search and a literal
// queue; never import product code here. Suitable for hand checks and fuzzing.
export function simpleReplay(pages, capacity, policy = 'fifo') {
  const queue = [];
  let faults = 0;
  return pages.map((page) => {
    const position = queue.indexOf(page);
    const hit = position >= 0;
    let evicted = null;
    if (!hit) {
      ++faults;
      if (queue.length === capacity) evicted = queue.shift();
      queue.push(page);
    } else if (policy === 'lru') {
      queue.splice(position, 1);
      queue.push(page);
    }
    return { hit, faults, evicted, queue: queue.slice() };
  });
}

export function faults(pages, capacity, policy = 'fifo') {
  const queue = [];
  let count = 0;
  for (const page of pages) {
    const i = queue.indexOf(page);
    if (i < 0) {
      if (queue.length === capacity) queue.shift();
      queue.push(page);
      ++count;
    } else if (policy === 'lru') {
      queue.splice(i, 1);
      queue.push(page);
    }
  }
  return count;
}

export function difference(pages, a, b) {
  return faults(pages, b) - faults(pages, a);
}

// Fixed, portable sequence of 32-bit test inputs. No dependence on Math.random.
export function generator(seed) {
  return (limit) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * limit);
  };
}

// Enumerate every subset, including the empty one, with no FIFO-specific
// lower bound. Kept only for tiny regression cases.
export function subsetCounts(pages, a, b) {
  if (pages.length > 20) throw new RangeError('Tiny-input oracle only');
  const counts = Array(pages.length + 1).fill(0);
  const chosen = [];
  function visit(i) {
    if (i === pages.length) {
      if (difference(chosen, a, b) > 0) ++counts[chosen.length];
      return;
    }
    visit(i + 1);
    chosen.push(pages[i]);
    visit(i + 1);
    chosen.pop();
  }
  visit(0);
  return counts;
}

// Map an actual crossing back by walking queue snapshots in reverse.
// Inputs are the original pages and optional zero-based kept positions.
export function sourceEvent(pages, a, b, positions = Array.from(pages.keys())) {
  const kept = Array.from(positions, (i) => pages[i]);
  const left = simpleReplay(kept, a), right = simpleReplay(kept, b);
  const j = right.findIndex((entry,i) => entry.faults > left[i].faults);
  if (j < 0) return null;
  const page = kept[j];
  const find = (predicate) => {
    for (let i = j-1; i >= 0; --i) {
      if (predicate(i)) return positions[i]+1;
    }
    throw new Error('Missing event in the independent snapshots');
  };
  return {
    page,
    smallLoad: find((i) => kept[i] === page && !left[i].hit),
    largeLoad: find((i) => kept[i] === page && !right[i].hit),
    eviction: find((i) => right[i].evicted === page),
    revisit: positions[j]+1,
  };
}
