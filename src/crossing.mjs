import { Fifo, HIT } from './fifo.mjs';

// A fingerprint of the first strictly positive prefix in ORIGINAL positions.
// The two load times can differ. Access counts and intervening misses can change.
export function crossingOf(log, explanation) {
  const c = explanation.crossing;
  if (!c) return null;
  const source = log.trace.positions;
  const at = (step) => source ? source[step - 1] + 1 : step;
  return {
    page: c.page, smallLoad: at(c.smallLoad), largeLoad: at(c.largeLoad),
    eviction: at(c.eviction), revisit: at(c.revisit),
  };
}

export function sameCrossing(x, y) {
  return x === y || Boolean(x && y && x.page === y.page &&
    x.smallLoad === y.smallLoad && x.largeLoad === y.largeLoad &&
    x.eviction === y.eviction && x.revisit === y.revisit);
}

// Identify the path steps that create the final page's current residence.
// Late reuse of a forgotten page can start a fresh variable, but cannot
// change any of these last load/eviction events.
function stepsOf(word, a, b) {
  const left = new Fifo(a, word.length);
  const right = new Fifo(b, word.length);
  const last = word.length - 1;
  const page = word[last];
  let smallLoad, largeLoad, eviction;
  for (let i = 0; i < last; ++i) {
    const x = left.access(word[i]), y = right.access(word[i]);
    if (word[i] === page && x !== HIT) smallLoad = i;
    if (word[i] === page && y !== HIT) largeLoad = i;
    if (y === page) eviction = i;
  }
  return { smallLoad, largeLoad, eviction, revisit: last };
}

// Place the four required events, then propagate the order constraints
// in both directions. Here both path and source positions are zero-based.
export function crossingWindow(plan, a, b, target) {
  const k = plan.word.length;
  const steps = stepsOf(plan.word, a, b);
  const forced = new Int32Array(k).fill(-1);
  const earliest = new Int32Array(k);
  const latest = new Int32Array(k);
  for (const name of ['smallLoad','largeLoad','eviction','revisit']) {
    const j = steps[name], position = target[name] - 1;
    if (forced[j] !== -1 && forced[j] !== position) return null;
    forced[j] = position;
  }
  let end = target.revisit;
  for (let j = k-1; j >= 0; --j) {
    const bound = forced[j] === -1 ? end - 1 : forced[j];
    if (bound < j || bound >= end) return null;
    latest[j] = end = bound;
  }
  let start = 0;
  for (let j = 0; j < k; ++j) {
    earliest[j] = forced[j] === -1 ? start : forced[j];
    start = earliest[j] + 1;
  }
  return { earliest, latest, forced };
}
