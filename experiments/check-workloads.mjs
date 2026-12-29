// A second implementation of the read/write order in both protocols.
// Reconstruct the sampled inputs and boundary cases, including odd tails.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { faults } from '../tests/reference.mjs';

const binary = fileURLToPath(new URL('../build/workloads',import.meta.url));
const execute = arg => execFileSync(binary,[arg],{encoding:'utf8',maxBuffer:16*1024*1024}).trim();

function visits(line) {
  const [,kind,...fields] = line.split(',');
  const [n,param,width,seed] = fields.map(Number);
  let state = BigInt(seed);
  function draw(limit) {
    state = (state*1664525n+1013904223n) % 4294967296n;
    return Number(state*BigInt(limit)/4294967296n);
  }
  const pages = [];
  if (!width) {
    const h = Math.max(2,Math.ceil(param/4));
    for (let i = 0; i < n; ++i) {
      if (kind === 'cycle') pages.push(i%param);
      else if (kind === 'uniform' || draw(10)>=8) pages.push(draw(param));
      else pages.push((Math.floor(i/64)*h+draw(h))%param);
    }
    return pages;
  }
  const page = i => Math.floor(i/width);
  if (kind === 'inplace') {
    for (let p = 0; p < n*n; ++p) {
      const transposed = (p%n)*n+Math.floor(p/n);
      if (p<transposed) pages.push(page(p),page(transposed),page(p),page(transposed));
    }
  } else if (kind === 'row' || kind === 'tile') {
    const order = Array.from({length:n*param},(_,i) => i);
    function tile(p) {
      return Math.floor(p/(8*param))*Math.ceil(param/8)+Math.floor((p%param)/8);
    }
    if (kind === 'tile') order.sort((i,j) => tile(i)-tile(j) || i-j);
    for (const p of order) {
      pages.push(page(p),Math.ceil(n*param/width)+page((p%param)*n+Math.floor(p/param)));
    }
  } else {
    const input = Array.from({ length:n },() => draw(8*n+1));
    const sorted = [...input].sort((a,b) => a-b);
    if (kind === 'heap') {
      const swap = (i,j) => {
        pages.push(page(i),page(j),page(i),page(j));
        [input[i],input[j]] = [input[j],input[i]];
      };
      const down = (root,limit) => {
        const left = param*root+1;
        if (left>=limit) return;
        let best = left;
        for (let j = 1; j < param && j+left < limit; ++j) {
          pages.push(page(best),page(left+j));
          if (input[left+j]>input[best]) best=left+j;
        }
        pages.push(page(root),page(best));
        if (input[root] >= input[best]) return;
        swap(root,best);
        down(best,limit);
      };
      for (let i = n-1; i >= 0; --i) down(i,n);
      for (let j = n-1; j >= 1; --j) {
        swap(0,j);
        down(0,j);
      }
      assert.deepEqual(input,sorted);
    } else {
      assert.equal(kind,'merge');
      let runs = input.map(x => [x]), base = 0;
      while (runs.length>1) {
        const next = [];
        const other = Math.ceil(n/width)-base;
        let start = 0;
        for (let t = 0; t < runs.length; t += 2) {
          const x = runs[t], y = runs[t+1] ?? [], output = [];
          let i = 0, j = 0;
          while (i < x.length || j < y.length) {
            if (i < x.length) pages.push(base+page(start+i));
            if (j < y.length) pages.push(base+page(start+x.length+j));
            pages.push(other+page(start+output.length));
            if (j===y.length || (i<x.length && x[i]<=y[j])) output.push(x[i++]);
            else output.push(y[j++]);
          }
          next.push(output);
          start += output.length;
        }
        runs = next;
        base = other;
      }
      assert.deepEqual(runs[0],sorted);
    }
  }
  return pages;
}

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
