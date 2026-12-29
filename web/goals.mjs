import { inspectSelection } from '../src/analyze.mjs';
import { lengthLabel, methodNames } from '../src/compare-format.mjs';
import { $, put, show, node, button, number } from './helpers.mjs';
import { renderStages } from './diagnosis.mjs';
import { runTask } from './compute.mjs';
import { openAlignment } from './alignment.mjs';

function viewsFor(pair, raw) {
  const { free, comparison:c } = pair;
  function witness(id,title,w) {
    const own = pair[id].evidence;
    // An additional solution has its own FIFO history and reuse distances.
    // Never borrow the single-goal replay simply because the lengths match.
    const data = w.positions === own.positions ? own : inspectSelection(free,w.positions);
    return {id,title,range:c.final[id],positions:w.positions,
      log:data.log,explanation:data.explanation,lru:data.lru};
  }
  return {raw,free:witness('free','仅复现异常',c.bestFree),
    fixed:witness('fixed','保留原反超',c.bestFixed)};
}

function headline([lo,hi]) {
  if (lo !== hi) return `保留原反超要多留 ${number(lo)}～${number(hi)} 项，差值未定。`;
  return lo ? `保留原反超恰好多留 ${number(lo)} 项。` : '两种最短长度相同，保留原反超无需多留。';
}

function events(c,select) {
  const line = $('goal-events');
  const jump = (e,id) => button(`原第 ${number(e.revisit)} 项（页 ${e.page}）`,'inline-step',() => select(id));
  const x = c.bestFree.event, y = c.bestFixed.event;
  line.replaceChildren();
  if (c.bestFree.fixed) {
    line.append('两份证据都保留了 ',jump(y,'fixed'),' 的首次反超，装入和逐出也在原位。');
  } else if (x.revisit === y.revisit) {
    line.append('两份证据都在 ',jump(y,'fixed'),' 反超。自由证据未保留全部原条件。');
  } else {
    line.append('自由证据在 ',jump(x,'free'),' 反超。固定证据保留 ',jump(y,'fixed'),' 的首次反超。');
  }
}

function explain(pair,select) {
  const {free,fixed,comparison:c} = pair;
  const {bestFixed, final, gap, local} = c;
  const box = $('goal-methods');
  box.replaceChildren();
  function note(title,text) {
    const row = node('p');
    row.append(node('b','',title),text);
    box.append(row);
  }

  const {smallLoad:s,largeLoad:b,eviction:e,revisit:t} = bestFixed.event;
  const history = node('p');
  history.append(node('b','','固定条件'),'同一页在原记录中');
  const pin = i => button(`第 ${number(i)} 项`,'inline-step',() => select('raw',i));
  if (s === b) history.append(' ',pin(s),' 同时装入两侧');
  else history.append(' ',pin(s),' 装入小侧，',pin(b),' 装入大侧');
  history.append('，',pin(e),' 从大侧逐出，',pin(t),' 重访。重访必须是证据末步，且此前累计差从未为正。');
  box.append(history);

  for (const [r,key,title] of [[free,'free','自由'],[fixed,'fixed','固定']]) {
    const w = r.evidence, f = final[key];
    const interval = w.floor === w.positions.length ? `最短 ${w.floor} 项` : `最短在 ${w.floor}～${w.positions.length} 项内`;
    note(title,`单独求解${interval}。比较后采用${methodNames[f.source]}，${lengthLabel(f)}。`);
  }
  if (gap && gap.lower > fixed.evidence.floor) {
    const why = gap.bridges === null ? '大侧这次装入没有可配对的旧装入' :
      `两次装入之间，至多 ${gap.width} 个不同页能在大侧缺页。另有 ${gap.bridges} 种候选页可在间隔前后都出现`;
    note('装入间隔',`${why}。由此得到固定目标下界 ${gap.lower} 项，计数证明见 docs/gap.md。`);
  }
  const x = final.free, y = final.fixed;
  const [lo,hi] = final.extra;
  if (x.floor === x.upper && y.floor === y.upper) {
    note('最短长度差',`固定 ${y.upper} − 自由 ${x.upper} = ${lo} 项。`);
  } else {
    note('最短长度差',`固定证据也满足自由目标。下端为 max(0, ${y.floor} − ${x.upper}) = ${lo}，`+
      `上端为 ${y.upper} − ${x.floor} = ${hi}。卡片上的项数是已找到的证据长度。`);
  }
  const cap = fixed.evidence.stats.limit, search = fixed.evidence.search.limit;
  note('单独求解',`每个目标最多重放 ${number(cap)} 项、搜索 ${number(search)} 次。`);
  const spent = c.attempts.reduce((n,a) => n + (a.references ?? 0),0);
  note('额外试验',`间隔重建 ${number(c.operations)} / ${number(search)} 次。`+
    `分块和逐项另重放 ${number(spent)} 项，联合删除处理 ${number(local.references)} 个前缀位置，`+
    `两者共用至多 ${number(4*cap)} 项额度。`);
  for (const choice of c.skipped) {
    note('跳过'+methodNames[choice.source],`即使每次都删成功，也至少要重放 ${number(choice.minimum)} 项，超过单份预算。`);
  }
  if (local.limit) {
    const active = local.cuts.reduce((n,row) => n+row.length,0);
    const extra = c.preLocal.fixed.upper - y.upper - active;
    const cuts = local.improvements === 1 && active
      ? `主动删掉原第 ${local.cuts[0].map(i=>number(i+1)).join('、')} 项`
      : `主动删掉 ${active} 项`;
    const result = local.improvements ? `成功 ${local.improvements} 轮，${cuts}，另跳过 ${extra} 项双命中。`
      : '没有找到更短的证据。';
    note('联合删除',result+
      `使用 ${number(local.references)} / ${number(local.limit)} 个前缀位置。`+
      (local.exhausted ? '这一步已用完预算。' : ''));
  }
}

function displayMode(mode) {
  show('single-note',mode === 'single');
  show('goal-status',mode !== 'single');
  show('dual-note',mode === 'paired');
  show('replay-panel',mode !== 'pending');
  $('goal-details').open = false;
  $('output').setAttribute('aria-busy',String(mode === 'pending'));
  put('return-single',mode === 'pending' ? '取消比较' : '返回单独分析');
}

// This controller lives for exactly one input and one selected capacity
// pair. Editing the form invalidates it along with the main calculation.
export function connectGoals(task, result, views, spec, player, setExport) {
  let cancel, saved, cache;
  displayMode('single');
  show('goal-error',false);
  function restore() {
    cancel?.();
    cancel = null;
    player.stop();
    displayMode('single');
    renderStages(views,player.choose);
    player.load(result,views,spec,saved);
    setExport();
    $('compare-goals').focus({preventScroll:true});
  }
  function showPair(pair) {
    const c = pair.comparison;
    displayMode('paired');
    put('goal-message',headline(c.final.extra));
    renderStages(cache.views,player.choose);
    events(c,player.choose);
    explain(pair,player.choose);
    player.load(result,cache.views,spec);
    $('align-goals').onclick = () => {
      player.stop();
      openAlignment(cache.views,player.choose);
    };
    setExport(pair);
  }
  $('compare-goals').onclick = () => {
    saved = player.position();
    player.stop();
    show('goal-error',false);
    displayMode('pending');
    show('stages',false);
    put('goal-message','正在分别求解，再核对额外候选…');
    $('export').disabled = true;
    $('return-single').focus({preventScroll:true});
    if (cache) return showPair(cache.pair);
    cancel = runTask({type:'goals',...task},({value,error}) => {
      cancel = null;
      if (error || !value.comparison) {
        restore();
        put('goal-error',error || '未找到可比较的异常，请重新分析。');
        show('goal-error',true);
        return;
      }
      cache = {pair:value,views:viewsFor(value,views.raw)};
      showPair(value);
    });
  };
  $('return-single').onclick = restore;
  return () => {
    cancel?.();
    cache = null;
    $('return-single').onclick = $('compare-goals').onclick = null;
    $('align-goals').onclick = null;
    $('goal-events').replaceChildren();
    $('goal-methods').replaceChildren();
    displayMode('single');
  };
}
