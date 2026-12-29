#!/usr/bin/env node
import { createReadStream } from 'node:fs';
import { once } from 'node:events';
import { MAX_CHARS } from './src/input.mjs';
import { analyze } from './src/analyze.mjs';
import { formatResult, summary } from './src/format.mjs';
import { compareGoals } from './src/compare-goals.mjs';
import { comparisonSummary, formatComparison } from './src/compare-format.mjs';

const usage = `用法  node cli.mjs <文件或 -> [--max K] [--pair A B] [--keep-crossing | --compare] [--limit N] [--search N] [--steps | --json]
输入  非负整数页号，以空格、换行或逗号分隔。用 - 从标准输入读取。
目标  默认只要求保留总量异常。--keep-crossing 还要求在原记录首次反超处结束，保留同一页的装入、淘汰和重访原位。
对比  --compare 同时分析两种目标，给出保留该反超需多留的项数或其区间。最多共 6 份重放预算、3 份搜索预算。
预算  --limit 限制删减试验中合计重放的访问条数，--search 限制精确搜索操作数。
示例  node cli.mjs examples/classic.txt --pair 3 4 --steps
      printf '1 2 1 3' | node cli.mjs - --json`;

function argumentsFor(args) {
  const options = {};
  function integer(value) {
    if (!/^\d+$/.test(value)) throw new Error('选项后需要十进制整数。');
    return Number(value);
  }
  for (let i = 0; i < args.length; ++i) {
    const arg = args[i];
    if (arg === '--max') options.maximum = integer(args[++i]);
    else if (arg === '--limit') options.limit = integer(args[++i]);
    else if (arg === '--search') options.search = integer(args[++i]);
    else if (arg === '--pair') options.pair = [integer(args[++i]), integer(args[++i])];
    else if (arg === '--keep-crossing') options.keepCrossing = true;
    else if (arg === '--compare') options.compare = true;
    else if (arg === '--steps') options.steps = true;
    else if (arg === '--json') options.json = true;
    else if (arg !== '-' && arg.startsWith('-')) throw new Error('未知选项 ' + arg);
    else if (options.file !== undefined) throw new Error('请一次只提供一个输入文件。');
    else options.file = arg;
  }
  if (!options.file) throw new Error('请指定输入文件或 -。');
  if (options.compare && options.keepCrossing) throw new Error('请在 --compare 和 --keep-crossing 中选择一个。');
  if (options.steps && options.json) throw new Error('请在 --steps 和 --json 中选择一个。');
  options.maximum ??= Math.max(8, options.pair?.[1] ?? 0);
  return options;
}

async function readInput(file) {
  const stream = file === '-' ? process.stdin : createReadStream(file);
  stream.setEncoding('utf8');
  let text = '';
  for await (const chunk of stream) {
    text += chunk;
    if (text.length > MAX_CHARS) throw new Error(`文本太长，请缩短至 ${MAX_CHARS} 个字符以内。`);
  }
  return text;
}

async function main(args) {
  if (args.includes('--help') || args.includes('-h')) return console.log(usage);
  const options = argumentsFor(args);
  const solve = options.compare ? compareGoals : analyze;
  const result = solve(await readInput(options.file), options);
  if (options.json) {
    const report = options.compare ? comparisonSummary(result) : summary(result);
    return console.log(JSON.stringify(report, null, 2));
  }
  const format = options.compare ? formatComparison : formatResult;
  for (const line of format(result, options.steps)) {
    if (!process.stdout.write(line + '\n')) await once(process.stdout, 'drain');
  }
}

main(process.argv.slice(2)).catch((error) => {
  const hint = error.code === 'ENOENT' ? '找不到输入文件，请检查路径。' : error.message;
  console.error('读取或分析失败。' + hint + '\n' + usage);
  process.exitCode = 1;
});
