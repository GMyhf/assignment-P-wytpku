// A second implementation of the read/write order in both protocols.
// Reconstruct the sampled inputs and boundary cases, including odd tails.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { faults } from '../tests/reference.mjs';
import { visits } from './visit-order.mjs';

const binary = fileURLToPath(new URL('../build/workloads',import.meta.url));
const execute = arg => execFileSync(binary,[arg],{encoding:'utf8',maxBuffer:16*1024*1024}).trim();

const confirm = process.argv[2] === '--confirm';
assert.equal(process.argv.length,confirm ? 3 : 2);
const maximum = confirm ? 48 : 32;
const prefix = confirm ? '--confirm-' : '--';
const grid = execute(prefix+'list').split('\n');
assert.equal(grid.length,confirm ? 12568 : 12284);
assert.equal(new Set(grid.map(s => s.split(',')[0])).size,grid.length);
const expected = confirm
  ? {row:4960,tile:4960,inplace:240,heap:1920,merge:200,uniform:128,hot:128,cycle:32}
  : {row:4500,tile:4500,inplace:900,heap:1584,merge:324,uniform:224,hot:224,cycle:28};
for (const [kind,count] of Object.entries(expected)) {
  const group = grid.filter(s => s.split(',')[1]===kind);
  assert.equal(group.length,count);
  for (const info of [group[0],group.at(-1)]) {
    const id = info.split(',')[0];
    assert.deepEqual(execute(id).split(' ').map(Number),visits(info),id);
  }
}
const sample = execute(prefix+'sample').split('\n');
assert.equal(sample.length,Math.ceil(grid.length/157));
let references = 0;
sample.forEach((row,i) => {
  const [meta,text] = row.split('\t');
  const fields = meta.split(',');
  const info = fields.slice(0,6).join(',');
  assert.equal(info,grid[i*157]);
  const pages = text.split(' ').map(Number);
  assert.deepEqual(pages,visits(info),info);
  references += pages.length;
  const curves = ['fifo','lru'].flatMap(mode =>
    Array.from({length:maximum},(_,i) => faults(pages,i+1,mode)));
  assert.deepEqual(fields.slice(6).map(Number),curves,info);
});
for (const args of [[],['bad-id'],['--confirm-x'],['row-51-4-3','unexpected']]) {
  assert.equal(spawnSync(binary,args).status,1);
}
console.log('Grid',grid.length,'boundary checks',2*Object.keys(expected).length,
  'sample',sample.length,'references',references,'curves',2*sample.length);
