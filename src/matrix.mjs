// Teaching fixture, independent of the analyzer. Three disjoint, page-aligned
// row-major matrices, scalar accumulation, two reads per k and one final write.
function check({ n, page, order }) {
  if (!Number.isInteger(n) || n < 2 || n > 36) throw new RangeError('矩阵阶数应为 2 至 36 的整数。');
  if (!Number.isInteger(page) || page < 1 || page > 64) {
    throw new RangeError('每页元素数应为 1 至 64 的整数。');
  }
  if (!['ijk', 'jik', 'bt'].includes(order)) throw new RangeError('请选择 ijk、jik 或预转置 B。');
}

// Invert the one-based origination step even when a replay skips accesses.
// Matrix coordinates are zero-based, as in the C++ companion program.
export function accessAt(spec, step) {
  check(spec);
  if (!Number.isInteger(step) || step < 1 || step > spec.n ** 2 * (2 * spec.n + 1)) {
    throw new RangeError('原访问步号超出这条矩阵记录。');
  }
  return decode(spec, step);
}

function decode({ n, page, order }, step) {
  const width = 2 * n + 1;
  const cell = Math.floor((step - 1) / width);
  const local = (step - 1) % width;
  const inner = cell % n;
  const outer = Math.floor(cell / n);
  const i = order === 'jik' ? inner : outer;
  const j = order === 'jik' ? outer : inner;
  const k = Math.floor(local / 2);
  const span = Math.ceil(n * n / page);
  if (local === 2 * n) return { name: 'C', row: i, col: j, id: 2 * span + Math.floor((i * n + j) / page) };
  if (local % 2 === 0) return { name: 'A', row: i, col: k, id: Math.floor((i * n + k) / page) };
  const bt = order === 'bt';
  const row = bt ? j : k, col = bt ? k : j;
  return { name: bt ? 'Bᵀ' : 'B', row, col, id: span + Math.floor((row * n + col) / page) };
}

export function matrixText(spec) {
  check(spec);
  const width = 2 * spec.n + 1;
  const rows = [];
  let t = 1;
  for (let r = 0; r < spec.n * spec.n; ++r) {
    const row = [];
    for (let v = 0; v < width; ++v) row.push(decode(spec, t++).id);
    rows.push(row.join(' '));
  }
  return rows.join('\n') + '\n';
}
