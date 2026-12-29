import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { sourceEvent } from './reference.mjs';
import { minimumForEvent, minimumLength } from '../src/bounds.mjs';
import { analyze } from '../src/analyze.mjs';

const file = new URL('../experiments/results/event-bounds.csv',import.meta.url);
const rows = readFileSync(file,'utf8').trim().split('\n').slice(1);
function asInput(word) {
  return Array.from(word,(p) => p.charCodeAt(0)-97).join(' ');
}

test('replay first crossings from tagged BFS and check the applicable length inequalities', () => {
  const count = [0,0,0];
  const observed = new Set();
  for (const row of rows) {
    const values = row.split(',');
    const [a,b,depth] = values.slice(0,3).map(Number);
    assert.ok(1 <= a && a < b && b <= 8);
    observed.add(a+'-'+b);
    assert.equal(+values[4] || null,minimumLength(a,b));
    for (let tag = 0; tag < 3; ++tag) {
      const word = values[7 + tag];
      assert.equal(word.length,+values[4+tag]);
      assert.ok(word.length <= depth);
      if (!word) continue;
      const event = sourceEvent([...word],a,b);
      assert.equal(event.revisit,word.length);
      assert.equal(Math.sign(event.smallLoad-event.largeLoad),[0,1,-1][tag]);
      const lower = minimumForEvent(a,b,event);
      assert.ok(lower <= word.length);
      const r = analyze(asInput(word), { maximum:b, pair:[a,b], keepCrossing:true, limit:0, search:0 });
      assert.equal(r.evidence.floor,lower);
      assert.equal(r.evidence.positions.length,word.length);
      assert.equal(r.evidence.status, lower === word.length ? (tag ? 'exact' : 'bound') : 'partial');
      ++count[tag];
    }
  }
  assert.equal(observed.size,28);
  assert.deepEqual(count,[9,6,6]);
});

test('a conditional floor must not apply to free witnesses or claim to be tight for all capacities', () => {
  for (const [word,expected] of [['abcdeabcfagbhcafa',17],['abcdeafcdbgbchdigb',18]]) {
    const text = asInput(word);
    const free = analyze(text,{ pair:[4,5], limit:0, search:0 }).evidence;
    const fixed = analyze(text,{ pair:[4,5], limit:0, search:0, keepCrossing:true }).evidence;
    assert.equal(fixed.floor,expected);
    assert.equal(fixed.search.states,0);
    assert.equal(free.floor,14);
    assert.equal(free.status,'partial');
  }
  const later = {smallLoad:2,largeLoad:1};
  const earlier = {smallLoad:1,largeLoad:2};
  assert.equal(minimumForEvent(5,7,later),21);
  assert.equal(minimumForEvent(5,7,earlier),22);
  assert.equal(minimumForEvent(10,14,earlier),minimumLength(10,14)+6);
  assert.equal(minimumForEvent(2,3,later),null);
});
