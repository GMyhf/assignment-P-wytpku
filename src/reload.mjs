import { lowerBound } from './scope.mjs';

// A sufficient pattern for adjacent capacities, when the large side
// loads x before the small side. It is accepted only at the proved lower
// bound. See docs/reload.md. Positions and ranks here are zero-based.
export function tryReload(ids, lists, b, target, lower, pay) {
  const B = target.largeLoad-1, S = target.smallLoad-1;
  const E = target.eviction-1, T = target.revisit-1;
  const x = ids[B];
  const d = lower - (2*b+7); // insert 0 or 1 extra common miss
  if ((d !== 0 && d !== 1) || b < 5+d) return null;
  const before = (p,i) => lists[p][lowerBound(lists[p],i)-1] ?? -1;
  if (before(x,B) - lists[x][0] < b) return null;

  // The pattern is W, P, y, C (with S inserted near its end), y,
  // an optional common miss at E, then x. P repeats W's first three
  // pages. C[d] is the required large-side reload of x at B.
  function build(revisit) {
    const y = ids[revisit];
    const reserved = new Set([x,y,ids[E]]);
    const C = [B];
    for (let i = B+1; i < S && C.length < b-d; ++i) {
      if (!pay()) return null;
      if (!reserved.has(ids[i])) {
        reserved.add(ids[i]);
        C.push(i);
      }
    }
    // At most one common miss may occur after S, before y returns.
    if (C.length === b-d-1) {
      for (let i = S+1; i < revisit; ++i) {
        if (!pay()) return null;
        if (!reserved.has(ids[i])) {
          reserved.add(ids[i]);
          C.push(i);
          break;
        }
      }
    }
    if (C.length < b-d) return null;
    if (d) {
      let i = B-1;
      while (i >= 0 && reserved.has(ids[i])) {
        if (!pay()) return null;
        --i;
      }
      if (i < 0) return null;
      C.unshift(i);
    }
    const load = before(y,C[0]);
    if (load < b+3) return null;
    const rank = new Map(C.map((i,j) => [ids[i],j]));
    const options = C.slice(d+1).filter((i) => i < S && lists[ids[i]][0] + b < load)
      .map((i) => ids[i]).sort((u,v) => lists[u][0] - lists[v][0]);

    const W = new Uint32Array(b), P = new Uint32Array(3);
    W[0] = lists[x][0];
    for (const u of options) {
      if (!pay()) return null;
      const left = lists[u][lowerBound(lists[u],W[0]+1)];
      if (left === undefined || left+b >= load) continue;
      W[1] = left;
      for (const v of options) {
        if (!pay()) return null;
        if (v === u || rank.get(v) < 2) continue;
        // W[1] must still be in the small queue at its C visit. W[2]
        // tolerates one extra intervening common miss, hence always fits.
        const misses = rank.get(u) - 1 - Number(rank.get(v) < rank.get(u));
        if (misses > b-4) continue;
        const right = lists[v][lowerBound(lists[v],left+1)];
        if (right === undefined || right+b >= load) continue;
        W[2] = right;
        P[2] = before(v,load);
        const mid = before(u,P[2]);
        const first = before(x,mid);
        if (first <= right+b-3) continue;
        P[0] = first;
        P[1] = mid;

        // Fill W[3..b) backwards, avoiding every premature reuse in C.
        const taken = new Set([x,y,u,v]);
        let r = b-1;
        for (let i = first-1; r >= 3 && i > right+r-3; --i) {
          if (!pay()) return null;
          const p = ids[i];
          if (taken.has(p) || (rank.has(p) && rank.get(p) < r)) continue;
          W[r--] = i;
          taken.add(p);
        }
        if (r >= 3) continue;
        return Uint32Array.of(...W,...P,load,...C.filter((i) => i < S),S,
          ...C.filter((i) => i > S),revisit,...(d ? [E] : []),T);
      }
    }
    return null;
  }

  if (!d) return build(E);
  const seen = new Set([ids[E],x]);
  for (let i = S+1; i < E; ++i) {
    if (!pay()) return null;
    const p = ids[i];
    if (seen.has(p) || lists[p][0] >= B) continue;
    seen.add(p);
    const answer = build(i);
    if (answer) return answer;
  }
  return null;
}
