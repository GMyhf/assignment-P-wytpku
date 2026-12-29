// Public representative words are stored in several columns. Count each
// (capacity pair, word) once and resolve it in the independent C++ oracle.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const catalog = fileURLToPath(new URL('../build/catalog', import.meta.url));
export function runCatalog(args, input) {
  return execFileSync(catalog, args.map(String), { input, encoding:'utf8' }).trim();
}

export function* representatives({ a, b, n, rows }) {
  const words = new Map();
  for (const r of rows) {
    for (const key of ['hardCase', 'fixedHardCase', 'gainCase', 'fixedGainCase', 'costCase']) {
      const word = r[key];
      if (!word) continue;
      if (!words.has(word)) words.set(word, { row:r, fields:0 });
      const item = words.get(word);
      assert.equal(item.row, r, 'rank belongs to two batches');
      ++item.fields;
    }
  }
  if (!words.size) return;
  const lines = runCatalog([a,b,n,'--lookup'], [...words.keys()].join('\n')+'\n').split('\n');
  assert.equal(lines.length, words.size);
  let j = 0;
  for (const [word, { row, fields }] of words) {
    const [rank, out, free, fixed, code] = lines[j++].split(',');
    assert.equal(out, word);
    const i = (+rank-row.offset)/row.stride;
    assert.ok(Number.isInteger(i) && 0 <= i && i < row.count, word);
    assert.ok(row.optimum.has(+free) && row.fixedOptimum.has(+fixed), word);
    yield { word, row, fields, free:+free, fixed:+fixed, code };
  }
}
