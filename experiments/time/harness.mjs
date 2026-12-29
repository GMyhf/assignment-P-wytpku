import assert from 'node:assert/strict';
import { cpus, totalmem, arch, release, platform } from 'node:os';
import { hrtime } from 'node:process';

export const sample = process.argv.includes('--sample');
assert.equal(process.argv.length, sample ? 3 : 2, 'optional flag: --sample');
export const rounds = sample ? [-1,0,1] : Array.from({length:12},(_,i) => i-1);

export function environment(extra = {}) {
  console.error(JSON.stringify({
    utc:new Date().toISOString(), system:platform(), release:release(), arch:arch(),
    cpu:cpus()[0].model, logical:cpus().length, bytes:totalmem(), node:process.version,
    v8:process.versions.v8, sample, ...extra,
  }));
}

export function header() {
  environment();
  console.log('id,n,k,round,order,method,calls,ns');
}

// Within a round, each method uses the very same data. Rotate first
// position. Keep warmups in the raw file and discard them in analysis.
export function timed(id, n, k, jobs, check) {
  const entries = Object.entries(jobs);
  const lines = [];
  for (const round of rounds) {
    const results = {};
    for (let slot = 0; slot < entries.length; ++slot) {
      const [method, [calls, fn]] = entries[(round+1+slot) % entries.length];
      let result;
      const start = hrtime.bigint();
      for (let i = 0; i < calls; ++i) result = fn();
      const ns = hrtime.bigint() - start;
      results[method] = result;
      lines.push([id,n,k,round,slot+1,method,calls,ns].join(','));
    }
    check(results);
  }
  console.log(lines.join('\n'));
}
