// Bind one symbolic FIFO path to a subsequence of the original input.
// Every position here is in the compact input until the final original[] map.
function atLeast(list, start) {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (list[mid] < start) lo = mid + 1;
    else hi = mid;
  }
  return list[lo] ?? Infinity;
}

export function embed(plan, index, meter, lookAhead) {
  const { word, uses, release } = plan;
  const { ids, occurrences, previous, later, original, ranges, busy, b } = index;
  const k = word.length;
  const positions = new Uint32Array(k);
  const values = new Uint32Array(k);
  const repeats = Array.from({ length: k }, () => []);
  for (let j = 0; j < k; ++j) {
    if (word[j] !== j) repeats[word[j]].push(j);
  }
  let right = 0;

  // If variable v takes page p here, its later uses need enough intervening
  // positions even when all other constraints are dropped.
  function spaced(v, page, i) {
    let last = v;
    for (const j of repeats[v]) {
      if (!meter.tick('bindings')) return false;
      i = atLeast(occurrences[page], i + j - last);
      if (i > right - (k - j)) return false;
      last = j;
    }
    return true;
  }

  // On a compact interval, failing even one repeated variable is a cheap
  // way to discard a whole plan before enumerating prefix assignments.
  function fitsWindows(start) {
    for (let v = k - 1; v >= 0; --v) {
      if (uses[v] < 2) continue;
      const end = right - (k - v);
      let i = start + v;
      for (; i <= end; ++i) {
        if (!meter.tick('bindings')) return false;
        if (later[i] + 1 >= uses[v] && spaced(v, ids[i], i)) break;
      }
      if (i > end) return false;
    }
    return true;
  }

  // Forward check for large plans. Ignore equality among unbound variables,
  // retaining only prefix conflicts and groups of up to b+1 consecutive
  // single-use common misses. In each such group all pages must be distinct,
  // and prefix restrictions only get looser. See the exchange in docs/search.md.
  const seen = new Set();
  function canFit(step, at) {
    seen.clear();
    for (let j = step + 1; j < k; ++j) {
      const v = word[j];
      const end = right - (k - j);
      const single = v === j && uses[v] === 1;
      if (!single || seen.size === b + 1) seen.clear();
      if (v <= step) {
        if (!meter.tick('bindings')) return false;
        at = atLeast(occurrences[values[v]], at);
        if (at > end) return false;
      } else {
        while (at <= end) {
          if (!meter.tick('bindings')) return false;
          const id = ids[at];
          if (busy[id] <= v && (v !== j || later[at] + 1 >= uses[v]) && !seen.has(id)) {
            if (single) seen.add(id);
            break;
          }
          ++at;
        }
        if (at > end) return false;
      }
      ++at;
    }
    return true;
  }

  function bind(step, start) {
    if (step === k) return true;
    const end = right - (k - step);
    const variable = word[step];
    if (step !== variable) {
      // A bound page is forced. Its earliest occurrence leaves the largest suffix.
      if (!meter.tick('bindings')) return false;
      const i = atLeast(occurrences[values[variable]], start);
      if (i > end) return false;
      positions[step] = i;
      return bind(step + 1, i + 1);
    }
    for (let i = start; i <= end; ++i) {
      if (!meter.tick('bindings')) return false;
      if (previous[i] >= start || later[i] + 1 < uses[step]) continue;
      const page = ids[i];
      if (busy[page] > step || !spaced(step, page, i)) continue;
      positions[step] = i;
      values[step] = page;
      const old = busy[page];
      busy[page] = release[step];
      const fits = !lookAhead || canFit(step, i + 1);
      const found = fits && bind(step + 1, i + 1);
      busy[page] = old;
      if (found) return true;
      if (meter.stopped) return false;

      // This single-use choice blocks no possible suffix position. Every
      // later choice would leave a shorter suffix with at least as many constraints.
      if (uses[step] === 1) {
        const list = occurrences[page];
        const next = list[list.length - later[i]];
        if (next === undefined || next >= right - k + release[step]) return false;
      }
    }
    return false;
  }

  for (const { start, end } of ranges) {
    if (end - start < k) continue;
    right = end;
    const compact = end - start <= 2 * k;
    const feasible = !lookAhead || !compact || fitsWindows(start);
    if (feasible && bind(0, start)) return positions.map((i) => original[i]);
    if (meter.stopped) break;
  }
  return null;
}
