import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyze } from '../src/analyze.mjs';
import { DeltaHistory, around, positiveRuns } from '../src/history.mjs';
import { runSummary } from '../src/format.mjs';
import { generator } from './reference.mjs';

function example(name, maximum=8) {
  return analyze(readFileSync(new URL(`../examples/${name}.txt`,import.meta.url),'utf8'), {maximum});
}

// For interval queries it suffices to supply the two cumulative streams.
// No regularity or FIFO-specific shape is assumed by the data structure.
function profile(values) {
  const small = [0], large = [0];
  for (const d of values) {
    large.push(Math.max(d,0));
    small.push(Math.max(-d,0));
  }
  return new DeltaHistory({
    trace:{ids:{length:values.length}}, small:{prefix:small}, large:{prefix:large},
  });
}

function linear(values, left, right) {
  let low = left, high = left;
  for (let i = left+1; i <= right; ++i) {
    if (values[i-1] < values[low-1]) low = i;
    if (values[i-1] > values[high-1]) high = i;
  }
  return {low, high};
}

test('all ranges up to 58 steps, earliest ties and pixel bins vs plain scanning', () => {
  const random = generator(1719);
  for (let n = 1; n <= 58; ++n) {
    const values = Array.from({length:n}, () => random(13)-6);
    const table = profile(values);
    for (let first = 1; first <= n; ++first) {
      for (let last = first; last <= n; ++last) {
        assert.deepEqual(table.extrema(first,last),linear(values,first,last));
      }
      for (const width of [1,3,16,37,60]) {
        const last = first+random(n-first+1);
        const bins = table.columns(first,last,width);
        let start = first;
        assert.equal(bins.length, Math.min(last-first+1,width));
        for (const col of bins) {
          assert.equal(col.first,start);
          assert.deepEqual(col,{first:start,last:col.last,...linear(values,start,col.last)});
          start = col.last+1;
        }
        assert.equal(start,last+1);
      }
    }
  }
  const h = profile([0]);
  for (const range of [[0,1],[1,2],[1,0],[1.5,1],[NaN,1]]) {
    assert.throws(() => h.extrema(...range), RangeError);
    assert.throws(() => h.columns(...range,1), RangeError);
  }
  assert.throws(() => h.columns(1,1,0));
  assert.equal(h.nearestRun(1),-1);
});

test('all sign patterns through length 11 and exact closest-run navigation', () => {
  for (let n = 1; n <= 11; ++n) {
    for (let mask = 0; mask < 1<<n; ++mask) {
      const bits = mask.toString(2).padStart(n,'0');
      const h = profile(Array.from(bits,Number));
      const runs = [...bits.matchAll(/1+/g)];
      const starts = runs.map(m=>m.index+1), ends = runs.map(m=>m.index+m[0].length);
      assert.deepEqual(h.runs,{starts, ends, total:bits.replaceAll('0','').length,
        sustained:bits.endsWith('1') ? starts.at(-1) : null});
      for (let t = 1; t <= n; ++t) {
        const j = ends.findIndex(e=>e>=t);
        assert.equal(h.nearestRun(t),j<0 ? ends.length-1 : j);
      }
    }
  }
});

test('one step above zero among 100,000 survives even a single column', () => {
  const values = Array(100_000).fill(0);
  values[88886] = 1;
  values[32091] = -1;
  const history = profile(values);
  for (const width of [1, 17, 320, 1024]) {
    const peaks = history.columns(1,100000,width).filter(c=>history.values[c.high]>0);
    assert.equal(peaks.length,1);
    assert.equal(peaks[0].high,88887);
  }
  assert.deepEqual(history.runs,{starts:[88887],ends:[88887],total:1,sustained:null});
  for (const width of [1,2,3,161,2813,100000,110000]) {
    for (const t of [1,2,35001,99989,100000]) {
      const {first,last} = around(100000,t,width);
      assert.ok(first>=1 && last<=100000 && first<=t && t<=last);
      assert.equal(last-first+1,Math.min(width,100000));
    }
  }
});

test('separate transient and final crossings in original and shortened replays', () => {
  const r = example('matrix',24);
  const h = new DeltaHistory(r.original);
  assert.deepEqual(h.extrema(1,h.n),{low:2998,high:11100});
  assert.equal(h.runs.starts.length,19);
  assert.equal(h.runs.total,7708);
  assert.equal(h.runs.starts[0],433);
  assert.equal(h.runs.ends[0],453);
  assert.equal(h.runs.sustained,4908);
  assert.match(runSummary(r.original),/19 段.*433.*454.*4908/);
  assert.deepEqual(positiveRuns(r.evidence.log),{starts:[50],ends:[50],total:1,sustained:50});
  const tie = example('tie').original;
  assert.match(runSummary(tie),/12.*13.*没有保持/);
  assert.equal(positiveRuns(tie).sustained,null);
  assert.equal(runSummary(example('classic').original),null);
});
