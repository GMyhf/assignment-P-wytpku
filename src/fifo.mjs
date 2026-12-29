// Dense IDs are nonnegative. A miss can occur even when no page is displaced.
export const HIT = -1;
export const FREE = -2;

export class Fifo {
  constructor(capacity, universe) {
    this.ring = new Uint32Array(capacity);
    this.present = new Uint8Array(universe);
    this.head = 0;
    this.size = 0;
    this.misses = 0;
  }

  reset() {
    // Only residents can still have a membership bit. No O(universe) clear
    // between the many small, independent replay trials in the reducer.
    for (let i = 0; i < this.size; ++i) this.present[this.ring[i]] = 0;
    this.head = 0;
    this.size = 0;
    this.misses = 0;
  }

  access(id) {
    if (this.present[id]) return HIT; // FIFO hits never move a page.
    ++this.misses;
    const capacity = this.ring.length;
    let evicted = FREE;
    if (this.size < capacity) {
      this.ring[this.size++] = id; // head is zero until the first eviction.
    } else {
      evicted = this.ring[this.head];
      this.present[evicted] = 0;
      this.ring[this.head] = id;
      this.head = (this.head + 1) % capacity;
    }
    this.present[id] = 1;
    return evicted;
  }

  // Backtracking only. Undo exactly the most recent access, using its
  // return value. Newer accesses must already have been undone.
  undo(id, evicted) {
    if (evicted === HIT) return;
    --this.misses;
    this.present[id] = 0;
    if (evicted === FREE) {
      --this.size; // partial ring, head is still zero
    } else {
      if (!this.head) this.head = this.ring.length;
      this.ring[--this.head] = evicted;
      this.present[evicted] = 1;
    }
  }
}

export function fifoFaults(trace, capacity) {
  const cache = new Fifo(capacity, trace.labels.length);
  for (let i = 0; i < trace.ids.length; ++i) cache.access(trace.ids[i]);
  return cache.misses;
}

export function fifoCurve(trace, maximum) {
  // Array offset 0 corresponds to ONE frame. Replays of a subsequence may
  // retain unused labels, so only use the cold-miss shortcut on a full trace.
  return Array.from({ length: maximum }, (_, i) =>
    !trace.positions && i + 1 >= trace.labels.length
      ? trace.labels.length
      : fifoFaults(trace, i + 1));
}

export function anomalies(curve) {
  const pairs = [];
  for (let a = 1; a < curve.length; ++a) {
    for (let b = a + 1; b <= curve.length; ++b) {
      const delta = curve[b - 1] - curve[a - 1];
      if (delta > 0) pairs.push({ a, b, delta });
    }
  }
  // Prefer more excess faults, then less added capacity, then smaller a.
  return pairs.sort((x, y) => y.delta - x.delta || (x.b - x.a) - (y.b - y.a) || x.a - y.a);
}
