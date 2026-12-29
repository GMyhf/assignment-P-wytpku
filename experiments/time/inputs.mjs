import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function generated(id) {
  if (!/^[a-z]+(-[0-9]+)+$/.test(id)) throw new Error('invalid workload ID');
  const exe = fileURLToPath(new URL('../../build/workloads',import.meta.url));
  return execFileSync(exe,[id],{encoding:'utf8',maxBuffer:2_000_000}).trim();
}

function example(id) {
  return readFileSync(new URL('../../examples/'+id+'.txt',import.meta.url),'utf8').trim();
}

// Four demonstrations, then a stress input: a fresh 99,988-page prefix
// followed by the familiar 12-step trace. No duplicate-prefix shortcut.
export function* inputs(sample) {
  yield {id:'restore',n:16,k:8,text:example('restore'),pair:[3,4],lengths:[15,12,12],extra:[0,0]};
  if (!sample) {
    yield {id:'row',n:2622,k:32,text:example('row'),pair:[30,31],lengths:[67,66,191],extra:[8,8]};
    yield {id:'matrix',n:11988,k:24,text:example('matrix'),pair:[22,23],lengths:[51,50,50],extra:[0,0]};
    yield {id:'heap',n:32006,k:64,text:generated('heap-613-4-11-14033'),
      pair:[51,52],lengths:[109,109,157],extra:[0,0]};
  }
  const prefix = Array.from({length:99988},(_,i) => 4294967295-i).join(' ');
  yield {id:'tail',n:100000,k:128,text:prefix+' '+example('classic'),
    pair:[3,4],lengths:[12,12,12],extra:[0,0]};
}
