import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyze } from '../src/analyze.mjs';
import { difference } from './reference.mjs';

function rows(name) {
  const file = new URL(`../experiments/results/${name}.csv`, import.meta.url);
  const [header, ...data] = readFileSync(file, 'utf8').trim().split(/\r?\n/);
  const keys = header.split(',');
  return data.map(line => {
    const values = line.split(',');
    assert.equal(values.length, keys.length);
    return Object.fromEntries(keys.map((key,i) => [key,
      /^\d+$/.test(values[i]) ? Number(values[i]) : values[i]]));
  });
}
const group = r => [r.a,r.b,r.family].join('/');
const key = r => group(r)+'/'+r.trial;

test('targeted challenge rows agree with all group totals and known optima', () => {
  const cases = rows('challenge-cases');
  assert.equal(cases.length,1601);
  assert.equal(new Set(cases.map(key)).size,cases.length);
  const jobs = rows('challenge');
  assert.equal(jobs.length,36);
  assert.equal(new Set(jobs.map(group)).size,jobs.length);
  assert.equal(jobs.reduce((n,r) => n+r.selected,0),cases.length);
  for (const row of jobs) {
    const { a, b, family, attempts, positive, selected } = row;
    assert.ok(['immediate','delayed'].includes(family));
    assert.ok(attempts <= 12000 && selected <= positive && positive <= attempts);
    assert.ok(attempts === 12000 || selected === 50);
    const part = cases.filter(r => group(r) === group(row));
    assert.equal(part.length,selected);
    assert.equal(row.defaultSolved,part.filter(r => r.defaultLength === r.optimum).length);
    assert.equal(row.extendedSolved,part.filter(r => r.extendedLength === r.optimum).length);
    for (const r of part) {
      assert.equal(r.optimum, Math.max(a+1,2*(b-a+1)) + (b-a+1) + b + 2);
      assert.ok(1 <= r.trial && r.trial <= attempts);
      assert.ok(r.n >= r.optimum+2 && r.n <= r.optimum+14);
      assert.ok(r.optimum < r.greedy && r.greedy <= r.n);
      assert.ok(r.optimum <= r.extendedLength && r.extendedLength <= r.defaultLength);
      assert.ok(r.defaultLength <= r.greedy && r.operations <= 250000);
    }
  }
});

test('each recorded default cutoff replays and closes with the larger budget', () => {
  const unresolved = rows('challenge-cases').filter(r => r.defaultLength > r.optimum);
  const retry = rows('challenge-failures');
  assert.equal(retry.length,4);
  assert.deepEqual(retry.map(key),unresolved.map(key));
  for (const [i, r] of retry.entries()) {
    const pages = r.pages.split(' ').map(Number);
    const {a,b} = r;
    const options = {pair:[a,b],maximum:b};
    assert.equal(pages.length,unresolved[i].n);
    assert.ok(difference(pages,a,b)>0);
    const e = analyze(r.pages,options).evidence;
    assert.equal(e.positions.length,unresolved[i].defaultLength);
    assert.equal(e.search.stop,'budget');
    const proof = analyze(r.pages,{...options,search:2_000_000}).evidence;
    assert.equal(proof.status,'bound');
    assert.equal(proof.positions.length,r.extendedLength);
    assert.equal(proof.positions.length,unresolved[i].optimum);
    assert.equal(r.optimum,proof.positions.length);
    assert.equal(difference(Array.from(proof.positions,j => pages[j]),a,b),1);
  }
});
