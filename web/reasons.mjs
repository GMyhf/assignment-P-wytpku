import { residenceIndex } from '../src/residence.mjs';
import { $, node, button, number } from './helpers.mjs';

const lookups = new WeakMap();

function title(log, row) {
  const { step, delta, small, large } = row;
  if (step === log.firstCross) return '首次反超';
  if (step === log.firstSplit) return '首次分岔';
  if (step === log.firstGain) return '首次仅大侧缺页';
  if (small.hit === large.hit) return small.hit ? '两侧命中' : '两侧缺页';
  if (delta === 0) return '累计追平';
  if (delta === 1 && small.hit) return '再次反超';
  return small.hit ? '仅大侧缺页' : '仅小侧缺页';
}

// Queue tiles show the state AFTER the current request. Explain it from
// the last insertion BEFORE this request, even if it just reloaded the page.
export function showReason(view, row, raw, jump, choose) {
  const { log } = view;
  if (!lookups.has(log)) lookups.set(log,residenceIndex(log,view.lru.previous));
  const before = lookups.get(log)(row.step);
  const box = $('insight'), line = node('p');
  const name = before ? title(log,row) : '首次访问';
  box.replaceChildren(node('b','',name+' · 页 '+row.page),line);
  if (!before) {
    const prior = raw.lru.previous[row.original-1];
    if (prior) {
      line.append('上一次访问是 ',
        button('原第 '+prior+' 项','inline-step',()=>choose('raw',prior)),
        '。此前对该页的访问都已删去，重放到这里才第一次遇到它，两侧都缺页。');
    } else line.append('这条轨迹此前没有访问过它，两侧都要装入，累计差不变。');
    return;
  }

  const tag = t => button('第 '+t+' 步','inline-step',()=>jump(t));
  const { small, large, previous } = before;
  if (small.load === large.load) line.append(tag(small.load),' 两侧同时装入。');
  else line.append('小侧在 ',tag(small.load),'、大侧在 ',tag(large.load),' 装入。');
  line.append('到本步前，');
  for (const [side,cap,label] of [[small,log.small.capacity,'小侧'],[large,log.large.capacity,'大侧']]) {
    line.append(label+'又缺 '+number(side.misses)+' 次，');
    if (side.eviction) line.append('已在 ',tag(side.eviction),' 淘汰它。');
    else line.append('未满 '+cap+' 次。');
  }
  if (previous > Math.max(small.load,large.load)) {
    line.append('上次在 ',tag(previous),' 访问时，两侧命中不调序。');
  } else if (small.load !== large.load) {
    line.append('上次访问时，'+(previous === small.load ? '大侧' : '小侧')+'命中不调序。');
  }
  if (row.step === log.firstCross) {
    line.append('本步仅大侧缺页。');
    if (row.step === log.trace.ids.length) return;
    const { gains, losses } = view.explanation;
    line.append('全程仅大侧缺 '+number(gains)+' 次，仅小侧缺 '+number(losses)+' 次。');
  }
}
