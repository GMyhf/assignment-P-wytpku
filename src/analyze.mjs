import { minimumLength } from './bounds.mjs';
import { explain } from './explain.mjs';
import { parseTrace, validateRange } from './input.mjs';
import { fifoCurve, anomalies } from './fifo.mjs';
import { replay } from './replay.mjs';

export function analyze(text, { maximum = 8, pair = null } = {}) {
  validateRange(maximum, pair);
  const trace = parseTrace(text);
  const fifo = fifoCurve(trace, maximum);
  const pairs = anomalies(fifo);
  const preferred = pairs[0];
  const fallback = maximum >= 4 ? [3, 4] : [1, 2];
  const [a, b] = pair ?? (preferred ? [preferred.a, preferred.b] : fallback);
  const delta = fifo[b - 1] - fifo[a - 1];
  const original = replay(trace, a, b);
  return { maximum, fifo, pairs, a, b, delta, original, explanation: explain(original), bound: minimumLength(a, b) };
}
