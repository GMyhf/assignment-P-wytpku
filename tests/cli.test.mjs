import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

function run(args, input = '') {
  return spawnSync(process.execPath, ['cli.mjs', ...args], {
    cwd: fileURLToPath(new URL('../', import.meta.url)), input, encoding: 'utf8',
  });
}

test('CLI reads files and standard input, JSON and text agree', () => {
  const example = run(['examples/classic.txt', '--steps']);
  assert.equal(example.status, 0);
  assert.match(example.stdout, /9→10/);
  assert.match(example.stdout, /12\t12\t5\t中 \[5 3 4\]/);
  const answer = run(['-', '--json', '--pair', '1', '9'], '0 1 0');
  assert.equal(answer.status, 0);
  const json = JSON.parse(answer.stdout);
  assert.deepEqual([json.length, json.a, json.b, json.delta], [3,1,9,-1]);
});

test('CLI diagnoses invalid requests on stderr', () => {
  for (const args of [[], ['missing.txt'], ['-', '--wrong'], ['-', '--max', '1'],
    ['-', '--pair', '2'], ['-', '--json', '--steps'], ['-', '--pair', '2', '2']]) {
    const result = run(args, '0');
    assert.notEqual(result.status, 0);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /用法/);
  }
});
