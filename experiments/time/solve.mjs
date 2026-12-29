import assert from 'node:assert/strict';
import { analyze } from '../../src/analyze.mjs';
import { compareGoals } from '../../src/compare-goals.mjs';
import { reduce } from '../../src/reduce.mjs';
import { improve, searchMeter, DEFAULT_SEARCH_LIMIT } from '../../src/search.mjs';
import { header, sample, timed } from './harness.mjs';
import { inputs } from './inputs.mjs';

header();
for (const {id,n,k,text,pair,lengths,extra} of inputs(sample)) {
  const options = {maximum:k};
  const { original:log } = analyze(text,options);
  const greedy = reduce(log);
  assert.equal(log.trace.ids.length,n);
  const calls = id === 'restore' ? 100 : 1;
  const searchCalls = greedy.positions.length === greedy.floor ? 100 : calls;
  timed(id,n,k,{
    reduce:[calls, () => reduce(log)],
    improve:[searchCalls, () => improve(log,greedy,searchMeter(DEFAULT_SEARCH_LIMIT))],
    analyze:[calls, () => analyze(text,options)],
    compare:[calls, () => compareGoals(text,options)],
  },({reduce:g, improve:s, analyze:r, compare:p}) => {
    assert.deepEqual([r.a,r.b],pair);
    assert.deepEqual([g.positions.length,s.positions.length,p.fixed.evidence.positions.length],lengths);
    assert.deepEqual(g.positions,r.evidence.greedy.positions);
    assert.deepEqual(s.positions,r.evidence.positions);
    assert.deepEqual(s.positions,p.free.evidence.positions);
    assert.deepEqual(p.comparison.final.extra,extra);
  });
}
