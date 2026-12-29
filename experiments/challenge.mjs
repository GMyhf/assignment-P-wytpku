// A targeted stress test, not a frequency estimate. Every retained input
// contains a known optimum and defeats the initial greedy reducer.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { analyze } from '../src/analyze.mjs';
import { constructExample } from '../src/bounds.mjs';
import { MAX_SEARCH_LIMIT } from '../src/search.mjs';
import { generator, difference } from '../tests/reference.mjs';

const pairs = [
  [4,5],[5,7],[6,9],[8,9],[10,13],[12,13],[15,16],[16,17],[16,24],
  [20,31],[24,40],[32,40],[40,50],[48,70],[64,80],[72,128],[100,127],[127,128],
];
const random = generator(514229);
const attempts = 12_000;
const target = 50;

function perturb(base, a, b, delayed) {
  const x = base.slice();
  if (delayed) {
    // Move the last of the m paired large-only misses later by h positions.
    // Use distinct new pages to fill its old position and the intervening gap.
    const m = b - a + 1;
    const s = Math.max(a + 1, 2 * m);
    const at = s + m + 1 + (b - s) + m - 1;
    const h = 1 + random(a - 2 - (b - s));
    for (let j = 0; j < h; ++j) x[at + j] = b + 2 + j;
    x[at + h] = m;
    assert.equal(difference(x, a, b), 1);
  }
  const insertions = 2 + random(13);
  for (let j = 0; j < insertions; ++j) {
    x.splice(random(x.length + 1), 0, 1 + random(b + 6));
  }
  return x;
}

function audit(result, pages, optimum) {
  const { a, b, evidence: e } = result;
  const replay = Array.from(e.positions, (i) => pages[i]);
  assert.ok(difference(replay, a, b) > 0);
  assert.equal(e.floor, optimum);
  assert.equal(e.status === 'bound', replay.length === optimum);
  assert.ok(e.search.states + e.search.bindings <= e.search.limit);
  return replay.length;
}

const rows = ['a,b,family,attempts,positive,selected,defaultSolved,extendedSolved'];
const cases = ['a,b,family,trial,n,optimum,greedy,defaultLength,extendedLength,operations'];
const failures = ['a,b,family,trial,optimum,extendedLength,pages'];
for (const [a,b] of pairs) {
  const base = constructExample(a, b);
  for (const family of ['immediate', 'delayed']) {
    let tries = 0, positive = 0, selected = 0, solved = 0, extended = 0;
    while (tries < attempts && selected < target) {
      ++tries;
      const x = perturb(base, a, b, family === 'delayed');
      if (difference(x, a, b) <= 0) continue;
      ++positive;
      const text = x.join(' ');
      const options = { maximum: b, pair: [a, b] };
      const r = analyze(text, options);
      const length = audit(r, x, base.length);
      const search = r.evidence.search;
      if (search.upper === base.length) continue;
      ++selected;
      let more = length;
      if (length === base.length) ++solved;
      else {
        const retry = analyze(text, { ...options, search: MAX_SEARCH_LIMIT });
        more = audit(retry, x, base.length);
        failures.push([a,b,family,tries,base.length,more,x.join(' ')].join(','));
      }
      if (more === base.length) ++extended;
      cases.push([a,b,family,tries,x.length,base.length,search.upper,length,more,
        search.states + search.bindings].join(','));
    }
    rows.push([a,b,family,tries,positive,selected,solved,extended].join(','));
  }
}
if (process.argv.includes('--check')) {
  mkdirSync('build', { recursive: true });
  for (const [name, lines] of [['challenge',rows],['challenge-cases',cases],['challenge-failures',failures]]) {
    const text = lines.join('\n') + '\n';
    writeFileSync(`build/${name}.csv`,text);
    assert.ok(text === readFileSync(`experiments/results/${name}.csv`,'utf8'), `${name}.csv differs`);
  }
  console.log(`Checked ${cases.length-1} targeted cases, ${failures.length-1} default cutoffs.`);
} else {
  console.log((process.argv.includes('--cases') ? cases : rows).join('\n'));
  if (process.argv.includes('--failures')) console.error(failures.join('\n'));
}
