import { lruProfile } from './lru.mjs';
import { minimumLength } from './bounds.mjs';
import { explain } from './explain.mjs';
import { crossingOf, sameCrossing } from './crossing.mjs';
import { parseTrace, validateRange, subsequence } from './input.mjs';
import { fifoCurve, anomalies } from './fifo.mjs';
import { replay } from './replay.mjs';
import { reduce } from './reduce.mjs';
import { improve, searchMeter, DEFAULT_SEARCH_LIMIT } from './search.mjs';

// Both the greedy intermediate and final evidence can be replayed from
// their original positions. No state is copied from the source execution.
export function inspectSelection(result, positions) {
  const { original, a, b, maximum } = result;
  const log = replay(subsequence(original.trace, positions), a, b);
  const delta = log.large.loads.length - log.small.loads.length;
  return { log, delta, explanation: explain(log), lru: lruProfile(log.trace, maximum) };
}

export function analyze(text, options = {}) {
  const { maximum = 8, pair = null } = options;
  validateRange(maximum, pair);
  const meter = searchMeter(options.search ?? DEFAULT_SEARCH_LIMIT);
  const trace = parseTrace(text);
  const fifo = fifoCurve(trace, maximum);
  const pairs = anomalies(fifo);
  const preferred = pairs[0];
  const fallback = maximum >= 4 ? [3, 4] : [1, 2];
  const [a, b] = pair ?? (preferred ? [preferred.a, preferred.b] : fallback);
  const delta = fifo[b - 1] - fifo[a - 1];
  const original = replay(trace, a, b);
  const result = {
    maximum, fifo, lru: lruProfile(trace, maximum), pairs, a, b, delta, original,
    explanation: explain(original), bound: minimumLength(a, b), evidence: null,
  };
  const target = options.keepCrossing ? crossingOf(original, result.explanation) : null;
  result.goal = options.keepCrossing ? 'crossing' : 'anomaly';
  const greedy = reduce(original, options, target);
  if (greedy) {
    const candidate = improve(original, greedy, meter, target);
    // Never splice states from the source replay. Validate order and start
    // both queues cold, even on a budget cutoff.
    const selection = inspectSelection(result, candidate.positions);
    if (selection.delta <= 0 || candidate.positions.length < candidate.floor) {
      throw new Error('证据复核失败，已停止输出。');
    }
    const event = crossingOf(selection.log, selection.explanation);
    if (target && (!sameCrossing(event, target) || selection.log.firstCross !== candidate.positions.length)) {
      throw new Error('原事件复核失败，已停止输出。');
    }
    result.evidence = {
      ...candidate, ...selection, event, target,
      greedy: { status: greedy.status, positions: greedy.positions },
    };
  }
  return result;
}
