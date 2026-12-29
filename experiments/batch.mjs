// Full enumerations can take hours. Each cell is written atomically and
// can be resumed from a completed batch by keeping the same output directory.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, closeSync, readFileSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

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
  const stride = Math.floor(total / count);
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

  let done = 0;
  let improved = 0;
  let unresolved = 0;
  const rows = readFileSync(pending ? partial : file, 'utf8').trim().split('\n').slice(1);
  for (const row of rows) {
    const v = row.split(',').map(Number);
    if (v[0] !== a || v[1] !== b || v[2] !== n || v[3] !== total ||
        v[4] !== Math.floor(stride / 2) + done * stride || v[6] !== stride ||
        v[5] !== v[7] + v[8] + v[9] + v[10] || v[11] > v[12] || v[12] > v[5]) {
      throw new Error(`invalid batch row ${row}`);
    }
    done += v[5];
    improved += v[13];
    unresolved += v[9] + v[10];
  }
  if (done !== count) throw new Error(`incomplete output ${name}`);
  if (pending) renameSync(partial, file);
  tested += done;
  console.log(new Date().toISOString(), pending ? 'done' : 'exists', name,
    done, 'improved', improved, 'unresolved', unresolved);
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
