// Compare the public analysis path to the C++ population and subset oracle.
// Run after 'make build/catalog'. This command writes deterministic CSV to stdout.
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { analyze } from '../src/analyze.mjs';
import { header } from './census-format.mjs';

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

function counts() {
  return {
    bound:0, exact:0, single:0, partial:0, greedyOptimal:0, answerOptimal:0, shorter:0, saved:0,
    maxOps:0, hardCase:'', maxGain:0, gainCase:'', optimum:new Uint32Array(n+1),
    sumOps:0, sumReferences:0, unresolvedCase:'', suboptimalCase:'',
    sumGreedy:0, sumAnswer:0, intervalRaised:0, intervalCloses:0, directSearches:0, directOps:0,
  };
}

function fields(row) {
  const histogram = [];
  row.optimum.forEach((v,k) => { if (v) histogram.push(`${k}=${v}`); });
  return [row.bound,row.exact,row.single,row.partial,row.greedyOptimal,row.answerOptimal,
    row.shorter,row.saved,row.maxOps,row.hardCase,row.maxGain,row.gainCase,histogram.join('|'),
    row.sumOps,row.sumReferences,row.unresolvedCase,row.suboptimalCase,
    row.sumGreedy,row.sumAnswer,row.intervalRaised,row.intervalCloses,row.directSearches,row.directOps];
}

function empty() {
  return { free:counts(), fixed:counts(), changedEvent:0, changedPage:0,
    strictCost:0, totalCost:0, maxCost:0, costCase:'', switchAtSameOptimum:0, loadsDiffer:0 };
}

// Literal FIFO queues and eviction records. 'code' uses letters a..t for
// original one-based positions 1..20, as in the C++ stream.
function replay(pages, positions = null, drop = -1) {
  const left = [], right = [], smallIn = [], largeIn = [], out = [];
  let x = 0, y = 0, code = '', last = -1;
  const size = positions ? positions.length : pages.length;
  for (let j = 0; j < size; ++j) {
    if (j === drop) continue;
    const i = positions ? positions[j] : j;
    if (i <= last || i >= n) throw new Error('invalid index map');
    const page = pages[i];
    last = i;
    if (!left.includes(page)) {
      if (left.length === a) left.shift();
      left.push(page);
      smallIn[page] = i;
      ++x;
    }
    if (!right.includes(page)) {
      if (right.length === b) out[right.shift()] = i;
      right.push(page);
      ++y;
      if (!code && y > x) code = String.fromCharCode(97+smallIn[page],97+largeIn[page],97+out[page],97+i);
      largeIn[page] = i;
    }
  }
  return { x, y, code, end:code.charCodeAt(3) === 97+last };
}

function matches(event,code,pages) {
  return event && event.page === pages[event.revisit-1] &&
    code === String.fromCharCode(96+event.smallLoad,96+event.largeLoad,96+event.eviction,96+event.revisit);
}

let seen = 0;
let previous = '';
let row = empty();
function consume(line) {
  const [word, first, second, code] = line.split(',');
  const free = +first, fixed = +second;
  function fail(reason) {
    throw new Error(`${a}->${b}, n=${n}, rank=${start + seen * stride}, ${line}: ${reason}`);
  }
  if (word.length !== n || word <= previous || !Number.isInteger(free) || !Number.isInteger(fixed) ||
      free < 1 || fixed < free || fixed > n || !/^[a-t]{4}$/.test(code)) fail('malformed label');
  previous = word;
  const pages = Array.from(word, (c) => c.charCodeAt(0)-97);
  const source = replay(pages);
  if (source.x >= source.y || code !== source.code) fail('source event');
  const text = pages.join(' ');
  function inspect(keepCrossing, truth, group) {
    const result = analyze(text, { maximum:b, pair:[a,b], keepCrossing });
    const e = result.evidence;
    if (!e || result.delta !== source.y-source.x || result.fifo[a-1] !== source.x ||
        result.fifo[b-1] !== source.y || !matches(result.explanation.crossing,code,pages) ||
        (keepCrossing ? !matches(e.target,code,pages) : e.target !== null)) fail('source replay');
    const r = replay(pages,e.positions);
    if (r.y <= r.x || e.delta !== r.y-r.x || r.x !== e.log.small.loads.length ||
        r.y !== e.log.large.loads.length || !matches(e.event,r.code,pages) ||
        (keepCrossing && (!r.end || r.code !== code))) fail('cold replay');
    const size = e.positions.length;
    for (let j = 0; j < size; ++j) {
      if (e.log.trace.labels[e.log.trace.ids[j]] !== pages[e.positions[j]]) fail('page mapping');
    }
    const { lower, upper, states, bindings, direct, overlap, eventLower } = e.search;
    const greedy = e.greedy.positions;
    const proved = e.status === 'bound' || e.status === 'exact';
    if (upper !== greedy.length || e.floor > truth || size < truth || upper < size ||
        lower > e.floor || eventLower > lower || (overlap !== null) !== (lower > eventLower) ||
        states + bindings > e.search.limit || direct > states || e.stats.references > e.stats.limit ||
        (proved && (size !== truth || e.floor !== size))) fail('incorrect lower or upper bound');
    if (greedy !== e.positions) {
      const g = replay(pages,greedy);
      if (g.y <= g.x || (keepCrossing && (!g.end || g.code !== code))) fail('greedy upper bound');
    }
    // When the greedy length is the true optimum, no shorter subset can
    // meet the goal. Otherwise also recheck the reported one-item trials.
    if (upper !== truth) {
      const checked = e.greedy.status === 'single' ? upper : e.stats.checked;
      for (let j = 0; j < checked; ++j) {
        const trial = replay(pages,greedy,j);
        if (trial.y > trial.x && (!keepCrossing || (trial.end && trial.code === code))) {
          fail('incorrect single-deletion claim');
        }
      }
    }
    ++group[e.status];
    ++group.optimum[truth];
    group.greedyOptimal += upper === truth;
    group.answerOptimal += size === truth;
    group.shorter += size < upper;
    group.saved += upper-size;
    group.sumOps += states+bindings;
    group.sumReferences += e.stats.references;
    group.sumGreedy += upper;
    group.sumAnswer += size;
    group.intervalRaised += overlap !== null;
    group.intervalCloses += overlap !== null && upper === lower;
    group.directSearches += direct > 0;
    group.directOps += direct;
    if (states+bindings > group.maxOps) {
      group.maxOps = states+bindings;
      group.hardCase = word;
    }
    if (upper-size > group.maxGain) {
      group.maxGain = upper-size;
      group.gainCase = word;
    }
    if (!proved && !group.unresolvedCase) group.unresolvedCase = word;
    if (size !== truth && !group.suboptimalCase) group.suboptimalCase = word;
    return e.event;
  }
  const event = inspect(false, free, row.free);
  const target = inspect(true, fixed, row.fixed);
  const switched = !matches(event,code,pages);
  row.changedEvent += switched;
  row.changedPage += event.page !== target.page;
  row.switchAtSameOptimum += switched && free === fixed;
  row.loadsDiffer += target.smallLoad !== target.largeLoad;
  row.strictCost += fixed > free;
  row.totalCost += fixed-free;
  if (fixed-free > row.maxCost) {
    row.maxCost = fixed-free;
    row.costCase = word;
  }
  ++seen;
  if (seen % batch === 0 || seen === count) {
    const length = seen % batch || batch;
    console.log([a,b,n,total,start+(seen-length)*stride,length,stride,
      ...fields(row.free),...fields(row.fixed),row.changedEvent,row.changedPage,row.strictCost,
      row.totalCost,row.maxCost,row.costCase,row.switchAtSameOptimum,row.loadsDiffer].join(','));
    row = empty();
  }
}

console.log(header);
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
