import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

import { analyze } from '../src/analyze.mjs';
import { auditSubsets } from '../src/subsets.mjs';
import { certainty } from '../src/format.mjs';
import { deletionTable } from '../src/trial.mjs';
import { sourceEvent, difference, generator } from './reference.mjs';

function load(name) {
  return readFileSync(new URL(`../examples/${name}.txt`, import.meta.url), 'utf8').trim();
}

function check(text, a = 3, b = 4, options = {}) {
  const pages = text.trim().split(/\s+/).map(Number);
  const r = analyze(text, { maximum: b, pair: [a,b], ...options, keepCrossing: true });
  const e = r.evidence;
  assert.equal(r.goal, 'crossing');
  if (difference(pages,a,b) <= 0) {
    assert.equal(e,null);
    return null;
  }
  const source = sourceEvent(pages,a,b);
  assert.deepEqual(e.target,source);
  assert.deepEqual(e.event,source);
  for (const indices of [e.positions, e.greedy.positions]) {
    assert.equal(indices.at(-1)+1,source.revisit);
    assert.deepEqual(sourceEvent(pages,a,b,indices),source);
    assert.ok(difference(Array.from(indices,(i)=>pages[i]),a,b)>0);
  }
  if (pages.length > 20) return e;
  const audit = auditSubsets(pages,a,b,source);
  const truth = audit.best.length;
  assert.ok(e.floor <= truth && e.positions.length >= truth);
  if (['bound','exact'].includes(e.status)) assert.equal(e.positions.length,truth);
  for (let i = 0; i < e.stats.checked; ++i) {
    const shortened = e.greedy.positions.filter((_,j) => j !== i);
    if (shortened.at(-1)+1 === source.revisit) assert.notDeepEqual(sourceEvent(pages,a,b,shortened),source);
  }
  return e;
}

test('keeping the original crossing can cost three extra accesses', () => {
  const text = load('crossing');
  const free = analyze(text).evidence;
  assert.equal(free.positions.length,12);
  assert.equal(free.event.page,5);
  const locked = check(text);
  assert.equal(locked.target.page,6);
  assert.equal(locked.status,'exact');
  assert.equal(locked.positions.length,15);
  assert.match(certainty(locked),/条件下最短/);
  const pages = text.split(' ').map(Number);
  const hist = auditSubsets(pages,3,4,locked.target).histogram;
  assert.deepEqual(hist.slice(12), [0,0,0,2,5,4,1]);
  assert.equal(deletionTable(locked.log,locked.target).filter((s)=>s.matches).length,0);
});

test('two load times can differ in either order', () => {
  const later = check('0 1 2 3 4 0 1 2 8 0 1 2 4 13 14 8 4', 4,5);
  const earlier = check('0 1 2 3 4 0 6 2 3 1 10 1 2 3 14 15 10 1', 4,5);
  assert.deepEqual([later.event.smallLoad,later.event.largeLoad,later.floor],[13,5,17]);
  assert.deepEqual([earlier.event.smallLoad,earlier.event.largeLoad,earlier.floor],[10,12,18]);
});

test('a different tight witness explains the same matrix event', () => {
  const locked = check(load('matrix'), 22,23);
  assert.equal(locked.positions.length,50);
  assert.equal(locked.search.upper,88);
  assert.deepEqual(locked.event, {page:69,smallLoad:322,largeLoad:322,eviction:421,revisit:433});
});

test('prefix, positive suffix, no anomaly, duplicate runs and interrupted proofs', () => {
  check(load('tie'));
  const prefix = load('classic') + ' 8 9 10 11';
  for (const method of ['guided','single','blocks']) {
    const e = check(prefix,3,4,{ method, limit:0, search:0 });
    assert.equal(e.positions.at(-1),11);
  }
  for (const search of [0,1,600,1100,2000,10000]) {
    check(load('crossing'),3,4,{limit:0,search});
  }
  const r = check(load('restore').split(' ').flatMap((s)=>Array(20).fill(s)).join(' '));
  assert.ok(r.positions.length <= 15);
});

test('independent all-subset audit on perturbed inputs with fixed locations', () => {
  const rng = generator(29043);
  let positives = 0;
  for (let trial = 0; trial < 96; ++trial) {
    const pages = load(trial%3 ? 'classic' : 'restore').split(' ');
    const extra = Math.min(18-pages.length,1+trial%4);
    for (let j = 0; j < extra; ++j) {
      const at = rng(pages.length);
      pages.splice(at,0,trial%2 ? pages[at] : String(rng(9)));
    }
    if (check(pages.join(' '))) ++positives;
  }
  assert.ok(positives >= 48);
});
