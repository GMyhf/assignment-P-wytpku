// Compare the two archived, matched runs. With --join DIR the same tool
// assembles a single CSV from 6a89114's per-cell outputs in manifest order.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readCensus, directory } from './census-data.mjs';
import { header, parseHistogram } from './census-format.mjs';

const cells = readCensus();
const columns = header.split(',').filter(k =>
  !/^(fixed)?(sumGreedy|sumAnswer|intervalRaised|intervalCloses|directSearches|directOps)$/i.test(k));
const oldHeader = columns.join(',');
const load = path => readFileSync(path,'utf8').trim().split(/\r?\n/);
const args = process.argv.slice(2);
if (args.length === 2 && args[0] === '--join') {
  console.log(oldHeader);
  for (const {name,rows} of cells.values()) {
    const [h,...lines] = load(join(args[1],name+'.csv'));
    assert.equal(h,oldHeader,name);
    assert.equal(lines.length,rows.length,name);
    for (const line of lines) console.log(line);
  }
} else {
  assert.equal(args.length,0,'optional arguments: --join <old CSV folder>');
  summarize(merged());
}

function merged() {
  const [h,...lines] = load(join(directory,'baseline.csv'));
  assert.equal(h,oldHeader);
  let i = 0;
  const paired = [];
  const vary = new Set(['maxOps','hardCase','sumOps','fixedMaxOps','fixedHardCase','fixedSumOps',
                        'changedEvent','switchAtSameOptimum']);
  for (const {name,total,count,n,rows} of cells.values()) {
    for (const row of rows) {
      const parts = lines[i++].split(',');
      assert.equal(parts.length,columns.length,name);
      const old = {};
      for (const [j,k] of columns.entries()) {
        const s = parts[j];
        if (k === 'optimum' || k === 'fixedOptimum') old[k] = parseHistogram(s,n,row.count);
        else if (k.endsWith('Case')) old[k] = s;
        else {
          assert.match(s,/^\d+$/);
          old[k] = Number(s);
        }
        if (!vary.has(k)) assert.deepEqual(old[k],row[k],name+' '+k);
      }
      for (const [sum,max,example] of [['sumOps','maxOps','hardCase'],['fixedSumOps','fixedMaxOps','fixedHardCase']]) {
        assert.ok(old[max] <= 250000 && old[max] <= old[sum] && old[sum] <= old[max]*row.count);
        assert.ok(old[max] ? old[example].length === n : old[example] === '');
      }
      assert.ok(old.changedPage <= old.changedEvent && old.changedEvent <= row.count);
      assert.equal(old.changedEvent-old.switchAtSameOptimum,old.strictCost);
      paired.push({old,row,full:total===count});
    }
  }
  assert.equal(lines.length,i);
  return paired;
}

function summarize(all) {
  const fmt = x => x.toLocaleString('en-US');
  const sum = (set,version,key) => set.reduce((n,r) => n+r[version][key],0);
  console.log('# 区间下界和原位搜索加入前后\n');
  console.log('用 [6a89114 的同批记录](baseline.csv) 与 5d8b4e6 的[分格数据](summary.md)逐行核对。'+
    '两边的容量、长度、起始秩、步长、批量、真值直方图、贪心和最短计数、试删额度、严格代价都相同。'+
    '不同版本可以选择不同的同长证据。');
  console.log('\n| 取样 | 目标 | 批数 | 旧搜索计数 | 新搜索计数 | 减少批数 | 持平批数 | 增加批数 |');
  console.log('|'+'---|'.repeat(8));
  const groups = [['整格',all.filter(p=>p.full)],['等距',all.filter(p=>!p.full)]];
  for (const [label,group] of groups) {
    for (const [goal,k] of [['自由','sumOps'],['固定','fixedSumOps']]) {
      const less = group.filter(({row,old}) => row[k]<old[k]).length;
      const more = group.filter(({row,old}) => row[k]>old[k]).length;
      console.log('| '+[label,goal,group.length,sum(group,'old',k),sum(group,'row',k),less,
        group.length-less-more,more].map(fmt).join(' | ')+' |');
    }
  }
  console.log('\n搜索计数为求解器使用的搜索额度。展开形状、尝试绑定和新版直接枚举的原位前缀成本不同。'+
    '计数不包含建索引、区间预处理、试删或显示，不能用来换算运行时间。');
  for (const [label,group] of groups) {
    const value = (k,v) => fmt(sum(group,v,k));
    console.log(`\n${label}中，当前自由解改变事件的次数从 ${value('changedEvent','old')} 变成 ${value('changedEvent','row')}。`+
      `其中可以同长保留事件的从 ${value('switchAtSameOptimum','old')} 变成 ${value('switchAtSameOptimum','row')}。`+
      `必须多留的次数保持为 ${value('strictCost','row')}。`);
  }
}
