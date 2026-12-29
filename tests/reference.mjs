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
