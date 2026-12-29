// Inverse indexing for examples/transpose.txt (tile-59-14-20).
// Decode each source position in O(1), including the last partial tiles.
// A and B each start on a page boundary. See experiments/workloads.cpp.
export function transposeAccess(step) {
  const n = 59, m = 14, tile = 8, perPage = 20;
  if (!Number.isInteger(step) || step < 1 || step > 2*n*m) {
    throw new RangeError('原访问步号超出这条分块转置记录。');
  }
  const cell = Math.floor((step-1)/2);
  const row0 = Math.floor(cell/(tile*m))*tile;
  const height = Math.min(tile,n-row0);
  const base = cell-row0*m;
  const col0 = Math.floor(base/(tile*height))*tile;
  const width = Math.min(tile,m-col0);
  const index = base-col0*height;
  const i = row0 + Math.floor(index/width);
  const j = col0 + index%width;
  return step%2 ? {name:'A',row:i,col:j,id:Math.floor((i*m+j)/perPage)}
    : {name:'B',row:j,col:i,id:Math.ceil(n*m/perPage)+Math.floor((j*n+i)/perPage)};
}
