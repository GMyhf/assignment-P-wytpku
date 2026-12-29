import { Fifo } from './fifo.mjs';
import { pins } from './direct.mjs';

// Only an upper-bound improvement for the fixed goal. Deliberately skip
// one or two references; drop any double hits they create for free in
// the resulting subsequence. The input is already a valid fixed witness.
export function trimFixed(log, target, initial, floor, limit) {
  let positions = initial;
  const stats = { limit, references:0, passes:0, improvements:0, cuts:[], exhausted:false };
  if (!limit || initial.length <= floor) return { positions, stats };

  const { ids, labels } = log.trace;
  const small = new Fifo(log.small.capacity, labels.length);
  const large = new Fifo(log.large.capacity, labels.length);
  const lock = pins(target, ids);
  const kept = new Uint32Array(initial.length);
  const left = new Int32Array(initial.length), right = new Int32Array(initial.length);
  const cuts = [];

  // Recurse only on an intentional omission. All shared prefix accesses
  // stay in the rings until the current branch has been exhausted.
  function walk(start, height, drops) {
    const base = height;
    let valid = true;
    for (let j = start; j < positions.length; ++j) {
      if (stats.references === limit) {
        stats.exhausted = true;
        return false;
      }
      ++stats.references;
      const p = positions[j], id = ids[p];
      if (!lock.required.includes(p)) {
        if (small.present[id] && large.present[id]) continue;
        if (drops) {
          cuts.push(p);
          if (walk(j+1, height, drops-1)) return true;
          cuts.pop();
        }
        if (stats.exhausted) return false;
      }
      const l = small.access(id), r = large.access(id);
      kept[height] = p;
      left[height] = l;
      right[height++] = r;
      const delta = large.misses - small.misses;
      const remaining = positions.length - j - 1;
      if (!lock.accepts(p,l,r) || (delta > 0) !== (p === lock.last) || delta + remaining <= 0) {
        valid = false;
        break;
      }
    }
    if (valid && height < positions.length) {
      if (height < floor) throw new Error('联合删除与长度下界矛盾。');
      positions = kept.slice(0,height);
      return true;
    }
    while (height > base) {
      const id = ids[kept[--height]];
      small.undo(id,left[height]);
      large.undo(id,right[height]);
    }
    return false;
  }

  let drops = 1;
  while (positions.length - floor >= drops && drops <= 2 && !stats.exhausted) {
    if (stats.references === limit) {
      stats.exhausted = true;
      break;
    }
    ++stats.passes;
    small.reset();
    large.reset();
    if (walk(0,0,drops)) {
      ++stats.improvements;
      stats.cuts.push(cuts.slice());
      cuts.length = 0;
      drops = 1;
    } else ++drops;
  }
  return { positions, stats };
}
