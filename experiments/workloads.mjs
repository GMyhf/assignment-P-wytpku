// Paired experiments. See protocol.md and protocol-compare.md.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { createInterface } from 'node:readline';
import { openSync, closeSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { compareGoals, compareEvidence } from '../src/compare-goals.mjs';
import { compareColumns, compareRow } from './compare-row.mjs';
import { refineColumns, refineRow } from './refine-row.mjs';
import { reduce } from '../src/reduce.mjs';
import { difference, sourceEvent } from '../tests/reference.mjs';

const flags = process.argv.slice(2);
const sample = flags.includes('--sample');
const confirm = flags.includes('--confirm');
if (flags.length !== Number(sample)+Number(confirm)) {
  throw new Error('usage: node experiments/workloads.mjs [--confirm] [--sample]');
}
const maximum = confirm ? 48 : 32;
const total = confirm ? 12568 : 12284;
const out = (confirm ? 'build/confirm' : 'build/workload') + (sample ? '-sample' : '');
const binary = fileURLToPath(new URL('../build/workloads',import.meta.url));
mkdirSync(out,{recursive:true});
const files = [];

function table(name, header) {
  const path = join(out,name+'.csv');
  const fd = openSync(path+'.part','w');
  files.push({path,fd});
  const append = (fields) => {
    assert.equal(fields.length,header.length);
    assert.ok(fields.every(v => typeof v === 'number' ? Number.isSafeInteger(v) : typeof v === 'string' && !/[,\r\n]/.test(v)));
    writeFileSync(fd,fields.join(',')+'\n');
  };
  append(header);
  return append;
}

const curve = (name) => Array.from({length:maximum},(_,i) => name+(i+1));
const logComparison = table('comparison',compareColumns);
const logRefined = table('refinement',refineColumns);
const logCase = table('cases',[
  'id','kind','n','param','page','seed','length','unique','pairCount','pairs',
  ...curve('fifo'),...curve('lru'),
]);
const baseline = (key) => ['Length','Status','Checked','Refs'].map(s => key+s);
const logEvidence = table('evidence',[
  'id','representative','goal','a','b','originalDelta','originalPage','S','B','E','T',
  ...baseline('single'), ...baseline('blocks'), ...baseline('guided'),
  'length','small','large','status','initial','floor','stop','ops','direct','anchorOps',
  'eventPage','smallLoad','largeLoad','eviction','revisit','positions',
]);

// Rerun a deletion claim with literal page numbers and plain lists.
// For a fixed goal, record the last loads of x and the actual eviction,
// and reject a positive prefix before the specified terminal visit.
function stillWorks(pages,positions,skip,a,b,goal) {
  const small = [], large = [];
  let delta = 0, s, l, ev;
  for (let j = 0; j < positions.length; ++j) {
    if (j === skip) continue;
    const t = positions[j]+1, x = pages[t-1];
    if (!small.includes(x)) {
      if (small.length === a) small.shift();
      small.push(x);
      --delta;
      if (goal && x === goal.page) s = t;
    }
    if (!large.includes(x)) {
      if (large.length === b) {
        const old = large.shift();
        if (goal && old === goal.page) ev = t;
      }
      large.push(x);
      ++delta;
      if (goal && delta > 0) return t === goal.revisit && x === goal.page &&
        s === goal.smallLoad && l === goal.largeLoad && ev === goal.eviction;
      if (goal && x === goal.page) l = t;
    }
  }
  return !goal && delta > 0;
}

function inspect(pages,a,b,goal,positions) {
  const kept = Array.from(positions,(p,i) => {
    assert.ok(p < pages.length && (i === 0 ? p >= 0 : positions[i-1] < p));
    return pages[p];
  });
  assert.ok(difference(kept,a,b)>0);
  const event = sourceEvent(pages,a,b,positions);
  if (goal) {
    assert.equal(positions.at(-1)+1,goal.revisit);
    assert.deepEqual(event,goal);
  }
  return event;
}

function measure(pages,representative,id,r,event) {
  const { a,b,evidence:e } = r;
  const goal = r.goal === 'crossing' ? event : null;
  assert.deepEqual(e.target,goal);
  const checked = new Set();
  function observe(candidate,stats = candidate.stats) {
    const { positions,status } = candidate;
    assert.ok(stats.references <= stats.limit);
    inspect(pages,a,b,goal,positions);
    if (status === 'single') {
      assert.equal(positions.length,stats.checked);
      // Different reducers may produce the very same candidate.
      const key = positions.join(' ');
      if (!checked.has(key)) {
        for (let j = 0; j < positions.length; ++j) {
          assert.ok(!stillWorks(pages,positions,j,a,b,goal), 'false single-deletion claim');
        }
        checked.add(key);
      }
    }
    return [positions.length,status,stats.checked,stats.references];
  }
  const baselines = {
    single: reduce(r.original,{method:'single'},goal),
    blocks: reduce(r.original,{method:'blocks'},goal),
    guided: e.greedy,
  };
  const single = observe(baselines.single);
  const blocks = observe(baselines.blocks);
  const guided = observe(e.greedy,e.stats);
  const actual = inspect(pages,a,b,goal,e.positions);
  assert.deepEqual(actual,e.event);
  const q = e.search;
  assert.ok(q.lower <= e.floor && e.floor <= e.positions.length && e.positions.length <= guided[0]);
  assert.equal(['bound','exact'].includes(e.status), e.positions.length === e.floor);
  assert.ok(e.floor <= single[0] && e.floor <= blocks[0]);
  assert.ok(q.states+q.bindings <= q.limit);
  logEvidence([id,representative,r.goal,a,b,r.delta,event.page,event.smallLoad,
    event.largeLoad,event.eviction,event.revisit,...single,...blocks,...guided,
    e.positions.length,e.log.small.loads.length,e.log.large.loads.length,e.status,
    q.lower,e.floor,q.stop,q.states+q.bindings,q.direct,q.anchorOps,
    actual.page,actual.smallLoad,actual.largeLoad,actual.eviction,actual.revisit,
    Array.from(e.positions,p => p+1).join(' ')]);
  return baselines;
}

const ids = new Set(), patterns = new Map();
let positive = 0, references = 0;
function processRow(line) {
  const [meta,text] = line.split('\t');
  const [id,kind,n,param,page,seed,...counts] = meta.split(',');
  assert.ok(!ids.has(id));
  ids.add(id);
  const pages = text.split(' ').map(Number);
  references += pages.length;
  const fifo = counts.slice(0,maximum).map(Number), lru = counts.slice(maximum).map(Number);
  const expected = [];
  for (let b = 2; b <= maximum; ++b) for (let a = 1; a < b; ++a) {
    if (fifo[b-1] > fifo[a-1]) expected.push({a,b,delta:fifo[b-1]-fifo[a-1]});
  }
  expected.sort((l,r) => r.delta-l.delta || (l.b-l.a)-(r.b-r.a) || l.a-r.a);
  const compared = compareGoals(text,{maximum});
  const {free,fixed} = compared;
  assert.deepEqual(free.fifo,fifo);
  assert.deepEqual(free.lru.misses,lru);
  assert.deepEqual(free.pairs,expected);
  assert.equal(Boolean(free.evidence),expected.length>0);
  const trace = free.original.trace;
  assert.equal(trace.ids.length,pages.length);
  for (let i = 0; i < pages.length; ++i) assert.equal(trace.labels[trace.ids[i]],pages[i]);
  logCase([id,kind,n,param,page,seed,pages.length,trace.labels.length,expected.length,
    expected.map(p => `${p.a}-${p.b}+${p.delta}`).join('|'),...fifo,...lru]);
  if (!expected.length) return;
  ++positive;
  const key = trace.ids.join(' ');
  if (!patterns.has(key)) patterns.set(key,id);
  const {a,b,delta} = expected[0];
  const event = sourceEvent(pages,a,b);
  const baselines = {};
  for (const r of [free,fixed]) {
    assert.deepEqual([r.a,r.b,r.delta],[a,b,delta]);
    assert.deepEqual(r.fifo,fifo);
    assert.deepEqual(r.lru.misses,lru);
    baselines[r.goal] = measure(pages,patterns.get(key),id,r,event);
  }
  const first = compareEvidence(free,fixed,false);
  logComparison(compareRow(id,pages,key,event,{free,fixed,comparison:first},baselines));
  const updated = refineRow(id,pages,compared,first);
  if (updated) logRefined(updated);
  // These inequalities hold even when one or both goals remain open.
  assert.ok(free.evidence.floor <= fixed.evidence.positions.length);
  if (isDeepStrictEqual(free.evidence.event,event) &&
      free.evidence.event.revisit === free.evidence.positions.at(-1)+1) {
    assert.ok(fixed.evidence.floor <= free.evidence.positions.length);
  }
}

const mode = (confirm ? '--confirm-' : '--') + (sample ? 'sample' : 'stream');
const child = spawn(binary,[mode],{stdio:['ignore','pipe','inherit']});
const done = new Promise((resolve,reject) => {
  child.on('error',reject);
  child.on('close',resolve);
});
let completed = false;
try {
  for await (const line of createInterface({input:child.stdout,crlfDelay:Infinity})) {
    try { processRow(line); }
    catch (error) {
      console.error('failed input',line.split(',',1)[0]);
      writeFileSync(join(out,'failure.txt'),line+'\n');
      throw error;
    }
    if (ids.size % 500 === 0) console.log('checked',ids.size,'positive',positive);
  }
  assert.equal(await done,0);
  assert.equal(ids.size,sample ? Math.ceil(total/157) : total);
  completed = true;
} finally {
  for (const {fd} of files) closeSync(fd);
  if (child.exitCode === null) child.kill();
}
if (completed) {
  for (const {path} of files) renameSync(path+'.part',path);
  console.log('inputs',ids.size,'references',references,'positive',positive,'positive patterns',patterns.size);
}
