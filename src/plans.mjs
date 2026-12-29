import { minimumLength } from './bounds.mjs';

// A plan describes a path in the product of two FIFO automata. Each time
// both queues miss, introduce a variable named by this step. Its value must
// differ from every currently resident variable. Later requests can reuse
// it while resident. Once absent from both, its old page name is free again.

// For comparing *abstract* suffixes, only the relative positions matter.
// Two small-only pages are distinct even though both map to zero.
function shapeKey(small, large, delta, remaining) {
  const indices = small.map((id) => large.indexOf(id) + 1);
  return String.fromCharCode(remaining, -delta, large.length, ...indices);
}

function insert(queue, id, capacity) {
  const next = queue.length === capacity ? queue.slice(1) : queue.slice();
  next.push(id);
  return next;
}

// Calls visit(plan) on each symbolic path first crossing at exactly 'length'.
// A plan that does not fit one input can still fit another. Only impossible
// abstract suffixes belong in 'dead'. A cutoff must never be memoized.
export function enumeratePlans(a, b, length, meter, visit) {
  const word = [];
  const forbidden = [];
  const dead = new Set();
  const tight = length === minimumLength(a, b);
  const m = b - a + 1;
  const s = Math.max(a + 1, 2 * m);

  function walk(small, large, delta) {
    if (!meter.tick('states')) return false;
    const step = word.length;
    const left = length - step;
    if (delta > 0) {
      if (left !== 0) return false;
      const uses = new Uint8Array(length);
      // A variable is live for one continuous interval in the union.
      // release[v] is one past the last fresh step that must differ from v.
      const release = new Uint16Array(length);
      for (let j = 0; j < length; ++j) {
        ++uses[word[j]];
        if (word[j] === j) {
          for (const v of forbidden[j]) release[v] = j + 1;
        }
      }
      ++meter.plans;
      visit({ word: word.slice(), uses, release });
      return true;
    }
    if (left < 1 - delta) return false;
    const key = shapeKey(small, large, delta, left);
    if (dead.has(key)) return false;

    const union = small.concat(large.filter((id) => !small.includes(id)));
    let possible = false;
    // Trying a small-only page first tends to pay off the current deficit.
    for (const id of [...union, step]) {
      const hitSmall = small.includes(id);
      const hitLarge = large.includes(id);
      if (hitSmall && hitLarge) continue; // A shortest witness has no double hits.
      // Equality in the lower bound forces s common misses, m small-only
      // misses, one common miss, then b+1 large misses (docs/bound.md).
      // This depends on step and hit type only, not on the page's name.
      if (tight) {
        if (step < s || step === s + m) {
          if (hitSmall || hitLarge) continue;
        } else if (step < s + m) {
          if (!hitLarge) continue;
        } else if (hitLarge) continue;
      }
      word.push(id);
      forbidden.push(id === step ? union : null);
      const good = walk(
        hitSmall ? small : insert(small, id, a),
        hitLarge ? large : insert(large, id, b),
        delta + Number(hitSmall) - Number(hitLarge),
      );
      word.pop();
      forbidden.pop();
      if (meter.stopped) return false;
      possible ||= good;
    }
    if (!possible) dead.add(key);
    return possible;
  }
  walk([], [], 0);
}
