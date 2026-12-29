import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { transposeAccess } from '../web/transpose.mjs';

test('every source step in the C++ tile transpose maps to its matrix address and page', () => {
  const file = new URL('../examples/transpose.txt',import.meta.url);
  const pages = readFileSync(file,'utf8').trim().split(/\s+/).map(Number);
  let t = 0;
  for (let r = 0; r < 59; r += 8) {
    for (let c = 0; c < 14; c += 8) {
      for (let i = r; i < Math.min(59,r+8); ++i) {
        for (let j = c; j < Math.min(14,c+8); ++j) {
          assert.deepEqual(transposeAccess(++t), {name:'A',row:i,col:j,id:pages[t-1]});
          assert.deepEqual(transposeAccess(++t), {name:'B',row:j,col:i,id:pages[t-1]});
        }
      }
    }
  }
  assert.equal(t,pages.length);
  for (const bad of [0,-1,t+1,1.5,NaN]) assert.throws(() => transposeAccess(bad),RangeError);
});
