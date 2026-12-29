// Full enumerations can take hours. Each cell is written atomically and
// can be resumed from a completed batch by keeping the same output directory.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, closeSync, readFileSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { readRows } from './census-format.mjs';

const binary = fileURLToPath(new URL('../build/catalog', import.meta.url));
const program = fileURLToPath(new URL('./census.mjs', import.meta.url));
const [out = 'build/census', filter = ''] = process.argv.slice(2);
if (filter && !/^[1-6]-[2-7](-\d+)?$/.test(filter)) throw new Error('expected A-B or A-B-N');
mkdirSync(out, { recursive: true });
let tested = 0;

function run(a, b, n) {
  const name = [a,b,n].join('-');
  if (filter && filter !== name && filter !== `${a}-${b}`) return;
  const args = [a,b,n].map(String);
  const total = Number(execFileSync(binary, args, { encoding: 'utf8' }).trim());
  if (!total) return;
  const count = total <= 120_000_000 ? total : 100_000;
  const file = join(out, name + '.csv');
  const partial = file + '.part';
  const pending = !existsSync(file);
  if (pending) {
    console.log(new Date().toISOString(), 'start', name, count, '/', total);
    const fd = openSync(partial, 'w');
    const task = spawnSync(process.execPath, [program, ...args, String(count)], {
      stdio: ['ignore', fd, 'inherit'],
    });
    closeSync(fd);
    if (task.status !== 0) throw new Error(`${name} interrupted, status ${task.status}`);
  }

  let improved = 0, unresolved = 0, fixedImproved = 0, fixedUnresolved = 0, cost = 0;
  const rows = readRows(readFileSync(pending ? partial : file, 'utf8'),a,b,n,total,count);
  for (const row of rows) {
    improved += row.shorter;
    unresolved += row.single + row.partial;
    fixedImproved += row.fixedShorter;
    fixedUnresolved += row.fixedSingle + row.fixedPartial;
    cost += row.strictCost;
  }
  if (pending) renameSync(partial, file);
  tested += count;
  console.log(new Date().toISOString(), pending ? 'done' : 'exists', name,
    count, 'improved', improved, fixedImproved, 'unresolved', unresolved, fixedUnresolved, 'cost', cost);
}

// No positivity formula is used to select cells. The independent count
// excludes empty populations and includes all pairs with b <= 7.
for (let b = 2; b <= 7; ++b) {
  for (let a = 1; a < b; ++a) {
    for (let n = 1; n <= 20; ++n) run(a, b, n);
  }
}
if (!tested) throw new Error('no positive population for that choice');
console.log('total checked', tested);
