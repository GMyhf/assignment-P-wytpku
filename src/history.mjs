import { lowerBound } from './scope.mjs';

// Index maximal positive intervals of this replay, not necessarily of
// the original trace. Every position in the public history is one-based.
export function positiveRuns(log) {
  const starts = [], ends = [];
  const left = log.small.prefix, right = log.large.prefix;
  const n = left.length - 1;
  let inside = false, total = 0;
  for (let i = 1; i <= n; ++i) {
    const positive = right[i] > left[i];
    if (positive) ++total;
    if (positive && !inside) starts.push(i);
    if (!positive && inside) ends.push(i-1);
    inside = positive;
  }
  if (inside) ends.push(n);
  return { starts, ends, total, sustained: inside ? starts.at(-1) : null };
}

// Frame a selected step, keeping the requested width whenever possible.
export function around(n, step, width) {
  width = Math.max(1, Math.min(n, Math.floor(width)));
  const first = Math.max(1, Math.min(n-width+1, step-Math.floor(width/2)));
  return { first, last:first+width-1 };
}

// On-demand segment tree. Store POSITIONS of both extrema. Internal
// sentinel 0 is never a query result. Break ties at the earlier step.
export class DeltaHistory {
  constructor(log) {
    this.runs = positiveRuns(log);
    this.n = log.trace.ids.length;
    const values = this.values = new Int32Array(this.n+1);
    let size = 1;
    while (size < this.n) size *= 2;
    this.size = size;
    const lows = this.lows = new Uint32Array(2*size);
    const highs = this.highs = new Uint32Array(2*size);
    for (let t = 1; t <= this.n; ++t) {
      values[t] = log.large.prefix[t] - log.small.prefix[t];
      lows[size+t-1] = highs[size+t-1] = t;
    }
    for (let i = size-1; i >= 1; --i) {
      lows[i] = this.better(lows[2*i], lows[2*i+1], -1);
      highs[i] = this.better(highs[2*i], highs[2*i+1], 1);
    }
  }

  better(a, b, sign) {
    if (!a || !b) return a || b;
    const difference = this.values[a] - this.values[b];
    if (!difference) return Math.min(a,b);
    return sign * difference > 0 ? a : b;
  }

  validateRange(first, last) {
    if (!Number.isInteger(first) || !Number.isInteger(last) ||
        first < 1 || last > this.n || first > last) {
      throw new RangeError('请选择轨迹中的非空步号区间。');
    }
  }

  // [first, last] maps to a half-open range of leaves. Consume an
  // unmatched sibling at either edge, then move up one level.
  extrema(first, last) {
    this.validateRange(first,last);
    let l = this.size+first-1, r = this.size+last;
    let low = 0, high = 0;
    const take = i => {
      low = this.better(low,this.lows[i],-1);
      high = this.better(high,this.highs[i],1);
    };
    while (l < r) {
      if (l & 1) take(l++);
      if (r & 1) take(--r);
      l >>>= 1;
      r >>>= 1;
    }
    return { low, high };
  }

  // Each input step belongs to exactly one column. A one-step incursion
  // above zero must survive even if most of its column is negative.
  columns(first, last, width) {
    this.validateRange(first,last);
    if (!Number.isInteger(width) || width < 1) throw new RangeError('图宽必须为正整数。');
    const n = last-first+1, count = Math.min(width,n);
    const result = [];
    for (let i = 0; i < count; ++i) {
      const from = first + Math.floor(i*n/count);
      const to = first + Math.floor((i+1)*n/count) - 1;
      result.push({ first:from, last:to, ...this.extrema(from,to) });
    }
    return result;
  }

  // The active run, otherwise the next one. After all runs select the last.
  nearestRun(step) {
    const { ends } = this.runs;
    return Math.min(ends.length-1, lowerBound(ends, step));
  }
}
