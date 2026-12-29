// Compare the public analysis path to the C++ population and subset oracle.
// Run after 'make build/catalog'. This command writes deterministic CSV to stdout.
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { analyze } from '../src/analyze.mjs';
import { faults, difference } from '../tests/reference.mjs';

const binary = fileURLToPath(new URL('../build/catalog', import.meta.url));
const [a, b, n, sample, offset = 0] = process.argv.slice(2).map(Number);
if (![a, b, n, offset].every(Number.isSafeInteger) || offset < 0 || process.argv.length > 7) {
  throw new Error('usage: node experiments/census.mjs A B N [SAMPLE [OFFSET]]');
}
const args = [a,b,n].map(String);
const total = Number(execFileSync(binary, args, { encoding: 'utf8' }).trim());
const count = sample ?? total;
if (!Number.isSafeInteger(count) || count < 1 || count + offset > total) {
  throw new Error(`need 1..${total} cases within the population`);
}
// A sample uses systematic ranks. Specifying an offset requests a contiguous
// range instead, useful for resuming an interrupted exhaustive enumeration.
const contiguous = process.argv.length === 7;
const stride = contiguous ? 1 : Math.floor(total / count);
const start = contiguous ? offset : Math.floor(stride / 2);
const batch = 100_000;
const child = spawn(binary, [...args, ...[start, count, stride].map(String)], {
  stdio: ['ignore', 'pipe', 'inherit'],
});
const finished = new Promise((resolve, reject) => {
  child.on('error', reject);
  child.on('close', (code) => resolve(code));
});

function empty() {
  return {
    bound: 0, exact: 0, single: 0, partial: 0,
    greedyOptimal: 0, answerOptimal: 0, shorter: 0, saved: 0,
    difficulty: 0, difficultWord: '', largestGain: 0, gainWord: '',
    optimum: new Uint32Array(n + 1),
  };
}

let seen = 0;
let previous = '';
let row = empty();
function consume(line) {
  const [word, label] = line.split(',');
  const truth = Number(label);
  const pages = Array.from(word, (c) => c.charCodeAt(0) - 97);
  const result = analyze(pages.join(' '), { maximum: b, pair: [a, b] });
  const e = result.evidence;
  function fail(reason) {
    throw new Error(`${a}->${b}, n=${n}, rank=${start + seen * stride}, ${line}: ${reason}`);
  }
  if (word.length !== n || word <= previous || !Number.isInteger(truth) || truth < 1 || truth > n) {
    fail('malformed or out-of-order label');
  }
  previous = word;
  if (!e || result.delta <= 0 ||
      result.fifo[a - 1] !== faults(pages, a) || result.fifo[b - 1] !== faults(pages, b)) {
    fail('source replay');
  }
  const reduced = new Array(e.positions.length);
  for (let j = 0; j < e.positions.length; ++j) {
    const k = e.positions[j];
    if (k >= n || (j && k <= e.positions[j - 1])) fail('positions');
    reduced[j] = pages[k];
    if (e.log.trace.labels[e.log.trace.ids[j]] !== pages[k]) fail('page mapping');
  }
  if (e.delta <= 0 || faults(reduced, a) !== e.log.small.loads.length ||
      faults(reduced, b) !== e.log.large.loads.length) fail('cold replay');
  const size = reduced.length;
  const { upper, states, bindings } = e.search;
  const proved = e.status === 'bound' || e.status === 'exact';
  if (e.floor > truth || size < truth || upper < size || (proved && size !== truth)) {
    fail('incorrect lower or upper bound');
  }
  if (!proved) {
    const checked = e.status === 'single' ? size : e.stats.checked;
    for (let j = 0; j < checked; ++j) {
      if (difference(reduced.slice(0, j).concat(reduced.slice(j + 1)), a, b) > 0) {
        fail('incorrect single-deletion claim');
      }
    }
  }
  ++row[e.status];
  ++row.optimum[truth];
  row.greedyOptimal += upper === truth;
  row.answerOptimal += size === truth;
  row.shorter += size < upper;
  row.saved += upper - size;
  if (states + bindings > row.difficulty) {
    row.difficulty = states + bindings;
    row.difficultWord = word;
  }
  if (upper - size > row.largestGain) {
    row.largestGain = upper - size;
    row.gainWord = word;
  }
  ++seen;
  if (seen % batch === 0 || seen === count) {
    const length = seen % batch || batch;
    const histogram = [];
    row.optimum.forEach((v, k) => { if (v) histogram.push(`${k}=${v}`); });
    console.log([a,b,n,total,start + (seen - length) * stride,length,stride,
      row.bound,row.exact,row.single,row.partial,row.greedyOptimal,row.answerOptimal,
      row.shorter,row.saved,row.difficulty,row.difficultWord,row.largestGain,row.gainWord,
      histogram.join('|')].join(','));
    row = empty();
  }
}

console.log('a,b,n,total,offset,count,stride,bound,exact,single,partial,greedyOptimal,answerOptimal,shorter,saved,maxOps,hardCase,maxGain,gainCase,optimum');
let buffer = '';
try {
  child.stdout.setEncoding('ascii');
  for await (const chunk of child.stdout) {
    const lines = (buffer + chunk).split('\n');
    buffer = lines.pop();
    for (const line of lines) consume(line);
  }
  if (await finished !== 0 || seen !== count || buffer) throw new Error('incomplete C++ stream');
} finally {
  if (child.exitCode === null) child.kill();
}
