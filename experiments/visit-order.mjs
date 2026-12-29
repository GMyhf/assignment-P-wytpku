// Independent reconstruction of recorded array page numbers.
import assert from 'node:assert/strict';

export function visits(line) {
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
