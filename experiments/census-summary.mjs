// Rebuild summary.md directly from the 31 raw tables (no product imports).
import { readCensus } from './census-data.mjs';
import { fixedName } from './census-format.mjs';

const cells = [...readCensus(process.argv[2]).values()];
const number = new Intl.NumberFormat('en-US');
const fmt = v => typeof v === 'number' ? number.format(v) : v;
const log = console.log;
const line = (...args) => log('| '+args.map(fmt).join(' | ')+' |');
function header(...args) {
  log('');
  line(...args);
  log('|'+'---|'.repeat(args.length));
}
const total = (rows,k) => rows.reduce((n,row) => n+row[k],0);
const max = (rows,k) => rows.reduce((n,row) => Math.max(n,row[k]),0);

function section(title,cells) {
  const rows = cells.flatMap(c => c.rows);
  const hits = total(rows,'count');
  const sum = k => total(rows,k);
  log(`\n## ${title}\n\n${cells.length} 格、${fmt(rows.length)} 批、${fmt(hits)} 个容量对与页名模式的组合。`);
  header('目标','达到下界','其余已证','未证','贪心最优','再缩短','最终最优','仍长于最优');
  for (const fixed of [false,true]) {
    const get = k => sum(fixed ? fixedName(k) : k);
    line(fixed?'固定':'自由',get('bound'),get('exact'),get('single')+get('partial'),
      get('greedyOptimal'),get('shorter'),get('answerOptimal'),hits-get('answerOptimal'));
  }
  header('目标','共省项数','单例最多省','区间提高下界','由此直接证完','直接搜索','单例最多搜索操作');
  for (const fixed of [false,true]) {
    const field = k => fixed ? fixedName(k) : k;
    const get = k => sum(field(k));
    line(fixed?'固定':'自由',get('saved'),max(rows,field('maxGain')),get('intervalRaised'),
      get('intervalCloses'),get('directSearches'),max(rows,field('maxOps')));
  }
  header('自由换事件','其中换页','换事件但可同长','固定必须更长','共多留项数','最多多留','原反超两次装入不同步');
  line(sum('changedEvent'),sum('changedPage'),sum('switchAtSameOptimum'),sum('strictCost'),
    sum('totalCost'),max(rows,'maxCost'),sum('loadsDiffer'));
  header('容量与长度','总模式','核对数','自由缩短','固定缩短','必须多留','自由换事件','步长');
  for (const {name,a,b,n,total:population,count,rows:batch} of cells) {
    line(`[${a}→${b} · ${n}](${name}.csv)`,population,count,total(batch,'shorter'),
      total(batch,'fixedShorter'),total(batch,'strictCost'),total(batch,'changedEvent'),batch[0].stride);
  }
}

log('# 短串中，贪心离最短有多远\n');
log('由 [census-summary.mjs](../../census-summary.mjs) 从 [31 格原始数据](cells.csv) 生成。'+
  '每格只计原记录总缺页数有正差的页名相等模式。容量、长度或页号相等关系不同，分开计数。'+
  '两个目标都使用默认单目标求解，与 C++ 按下标子集求得的真值逐条比较。');
log('\n“再缩短”以各自的引导贪心为基线。“达到下界”指到达只由容量给出的通用下界，'+
  '“其余已证”含利用原事件、区间重叠或排除更短层后获得的证明。“换事件”包括同一页的原位变化。'+
  '“必须多留”比较最短长度，和当前自由解选择哪一条同长证据无关。[定义与重做](README.md)');
section('整格穷举',cells.filter(c => c.count === c.total));
section('按正差模式的字典序等距抽取',cells.filter(c => c.count < c.total));
log('\n这是对有限范围和系统样本的核对。不能由抽样推断未抽部分，'+
    '不能由相等模式的计数推断自然访问的频率。两类均未使用双目标追加预算。');
