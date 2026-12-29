import { lowerBound } from './scope.mjs';
import { trialCounter } from './trial.mjs';

// A sufficient pattern for adjacent capacities with B < S. Separate from
// gapBound: failure here says nothing about the minimum. See docs/gap.md.
//
// Positions are zero-based. Try W, x, A, p, q, y, C (insert S), y, [z], x.
// |W|=|C|=b, |A|=d. The two y visits are at t and R. The optional z
// at E is needed iff B occupies C[1] instead of C[0].
export function rebuildGap(log, target, floor, upper, limit) {
  const { ids, labels } = log.trace;
  const b = log.large.capacity;
  let operations = 0, best = null;
  const done = () => ({ positions: best, operations });
  if (!limit || upper <= floor || !target || b < 6 ||
      log.small.capacity !== b-1 || target.largeLoad >= target.smallLoad) return done();

  const B = target.largeLoad-1, S = target.smallLoad-1;
  const E = target.eviction-1, T = target.revisit-1;
  const x = ids[B], z = ids[E];
  const lists = new Array(labels.length);
  for (let i = 0; i <= T; ++i) (lists[ids[i]] ??= []).push(i);
  const before = (p,end) => lists[p][lowerBound(lists[p],end)-1] ?? -1;
  const pay = () => operations < limit && ++operations;
  const replay = trialCounter(log,target);

  // W[0] = x, with p and q in slots that can be small-only faults after A.
  // All other slots are filled backwards. W[i] may appear in C only
  // at rank >= i-d, to give the large side enough misses to evict it.
  function warmup(p,q,d,I,rank,reserved) {
    const W = new Uint32Array(b);
    W[0] = lists[x][0];
    for (const ip of [d,d+1]) for (const iq of [d,d+1,d+2]) {
      if (!pay()) return null;
      if (!ip || !iq || ip === iq) continue;
      const seen = new Set(reserved);
      let end = I;
      for (let i = b-1; i >= 1; --i) {
        if (i === ip || i === iq) end = before(i === ip ? p : q,end);
        else {
          while (--end >= W[0]+i) {
            if (!pay()) return null;
            const page = ids[end];
            if (seen.has(page) || (rank.has(page) && rank.get(page) < i-d)) continue;
            seen.add(page);
            break;
          }
        }
        if (end < W[0]+i) break;
        W[i] = end;
        if (i === 1) return W;
      }
    }
    return null;
  }

  function prefix(p,q,d,rank,t) {
    const V = before(q,t), U = before(p,V);
    if (U <= lists[x][0]+b+d) return null;
    const seen = new Set([x,ids[t],p,q]);
    const A = new Uint32Array(d);
    let end = U;
    for (let i = d-1; i >= 0; --i) {
      while (--end >= 0) {
        if (!pay()) return null;
        const page = ids[end];
        if (seen.has(page) || (rank.has(page) && rank.get(page) < b-d+i)) continue;
        A[i] = end;
        seen.add(page);
        break;
      }
      if (end < 0) return null;
    }
    const I = before(x,end);
    if (I < lists[x][0]+b) return null;
    const W = warmup(p,q,d,I,rank,seen);
    return W ? [...W,I,...A,U,V,t] : null;
  }

  // Get b distinct large faults. Keep E for y itself or a separate z.
  // Maximize u (the number strictly between B and S) up to b-3.
  function fill(R,h) {
    const seen = new Set([x,ids[R],z]);
    const C = [B];
    function append(start,end,size) {
      for (let i = start; i < end && C.length < size; ++i) {
        if (!pay()) return false;
        if (!seen.has(ids[i])) {
          seen.add(ids[i]);
          C.push(i);
        }
      }
      return true;
    }
    if (!append(B+1,S,b-2)) return null;
    const u = C.length-1;
    if (!u || !append(S+1,R,b-h) || C.length < b-h) return null;
    if (h) {
      let pos = B-1;
      while (pos >= 0 && seen.has(ids[pos])) {
        if (!pay()) return null;
        --pos;
      }
      if (pos < 0) return null;
      C.unshift(pos);
    }
    return { C, u };
  }

  function attempt(R) {
    const h = Number(R !== E);
    const packed = fill(R,h);
    if (!packed) return null;
    const { C, u } = packed;
    const t = before(ids[R],C[0]);
    if (t < lists[x][0]+b+3) return null;
    const rank = new Map(C.map((j,k) => [ids[j],k]));
    const options = C.slice(1+h,-1).map(i => ids[i]).filter(p => lists[p][0]+b < t);
    // ell paired gains precede S. To evict x after its earlier small
    // reload I, exactly b-1 small misses must intervene in this pattern.
    for (let ell = 0; ell <= 2; ++ell) {
      const d = b-4-u+ell-h;
      const size = 2*b+7+d+h;
      if (d < 0 || d+h > b-5 || size < floor || size >= upper) continue;
      for (const p of options) for (const q of options) {
        if (!pay()) return null;
        const i = rank.get(p), j = rank.get(q), cut = h+u;
        if (p === q || Number(i <= cut)+Number(j <= cut) !== ell) continue;
        if (i-Number(j<i)+Number(i>cut) > b-3 ||
            j-Number(i<j)+Number(j>cut) > b-2) continue;
        const left = prefix(p,q,d,rank,t);
        if (!left) continue;
        const pos = Uint32Array.of(...left,...C.slice(0,cut+1),S,
          ...C.slice(cut+1),R,...(h ? [E] : []),T);
        if (pos.length !== size || !replay(pos).matches) {
          throw new Error('装入间隔构造复核失败，未采用该证据。');
        }
        return pos;
      }
    }
    return null;
  }

  // For an alternative y, prefer a late occurrence before B. Only
  // distinct names in (S,E) are considered, using their last occurrence.
  const latest = new Map();
  for (let j = S+1; j < E; ++j) {
    if (!pay()) return done();
    if (ids[j] !== x && ids[j] !== z) latest.set(ids[j],j);
  }
  const options = [...latest.values()].sort((u,v) => before(ids[v],B)-before(ids[u],B));
  for (const R of [E,...options]) {
    if (!pay()) break;
    const found = attempt(R);
    if (found) {
      best = found;
      upper = best.length;
      if (upper === floor) break;
    }
  }
  return done();
}
