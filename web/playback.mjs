import { frame } from '../src/replay.mjs';
import { signed } from '../src/format.mjs';
import { accessAt } from '../src/matrix.mjs';
import { transposeAccess } from './transpose.mjs';
import { openHistory } from './history.mjs';
import { positiveRuns } from '../src/history.mjs';
import { $, put, show, number, node, button, origin, label, readInt } from './helpers.mjs';

// Rebuild only the visible columns. The full log can have 100,000 steps.
function drawWindow(log, step, previous, widest, jump) {
  const el = $('timeline');
  const n = log.trace.ids.length;
  const size = Math.max(43, widest * 10 + 14, String(origin(log,n)).length * 8 + 10);
  const count = Math.min(n, Math.max(1, Math.floor((el.clientWidth - 28) / size)));
  const reuse = previous && previous.log === log && previous.count === count &&
                step >= previous.start && step < previous.start + count;
  if (reuse) {
    if (step !== previous.step) {
      el.children[previous.step - previous.start + 1].removeAttribute('aria-current');
      el.children[step - previous.start + 1].setAttribute('aria-current', 'step');
    }
    return { ...previous, step };
  }
  const start = Math.max(1, Math.min(n - count + 1, step - Math.floor(count / 2)));
  el.style.setProperty('--columns', count);
  const axis = node('div', 'axis');
  axis.append(node('span','','步'), node('span','','页'), node('span','','Δ'));
  el.classList.toggle('with-origin',Boolean(log.trace.positions));
  if (log.trace.positions) axis.append(node('span','','原位'));
  el.replaceChildren(axis);
  for (let t = start; t < start + count; ++t) {
    const d = log.large.prefix[t] - log.small.prefix[t];
    const p = label(log, t), source = origin(log, t);
    const title = `第 ${t} 步，原第 ${source} 项，页 ${p}，累计差 ${signed(d)}`;
    const cell = button('', 'column', () => jump(t), title);
    if (t === step) cell.setAttribute('aria-current','step');
    cell.append(node('span','step-n',t), node('strong','',p),
      node('span','step-d ' + (d > 0 ? 'positive' : d < 0 ? 'negative' : ''),signed(d)));
    if (log.trace.positions) cell.append(node('span','origin-n',source));
    el.append(cell);
  }
  return { log, start, count, step };
}

function drawQueue(root, side, view, page, jump, expanded, expand) {
  const row = $(root);
  const slots = node('div', 'slots');
  const action = node('div', 'action');
  action.append(node('b', side.hit ? 'hit' : 'miss', side.hit ? '命中' : '缺页'));
  const note = side.hit ? '顺序不变' : side.evicted == null ? '填入空位' : '淘汰 ' + side.evicted;
  action.append(node('span','',note));
  const first = side.faults - side.queue.length;
  let current = 0;
  for (let j = 0; j < view.capacity; ++j) {
    if (j >= side.queue.length) {
      slots.append(node('span', 'slot empty', '·'));
      continue;
    }
    const name = side.queue[j], time = view.loads[first + j] + 1;
    const title = `页 ${name} 在第 ${time} 步装入，点此回到该步`;
    const tile = button(name, 'slot', () => jump(time), title);
    if (name === page) {
      tile.classList.add('touched');
      current = j;
    }
    slots.append(tile);
  }
  row.replaceChildren(node('b','capacity',view.capacity+' 框'), slots, action,
    node('strong', 'faults', number(side.faults)));
  // Keep whole cells in view. Show how many slots are hidden on each side,
  // and offer a wrapped view of the entire FIFO when it exceeds the row.
  const width = slots.firstChild.offsetWidth;
  const room = slots.clientWidth - 6;
  const count = view.capacity;
  if (count * (width + 6) - 6 <= room) return false;
  if (expanded) {
    slots.classList.add('expanded');
    return true;
  }
  let start = current, end = current + 1;
  function fits(lo, hi) {
    const badges = Number(lo > 0) + Number(hi < count);
    return (hi - lo) * (width + 6) - 6 + badges * 47 <= room;
  }
  while (start > 0 || end < count) {
    if (start > 0 && current - start < end - current && fits(start-1,end)) --start;
    else if (end < count && fits(start,end+1)) ++end;
    else if (start > 0 && fits(start-1,end)) --start;
    else break;
  }
  const cells = Array.from(slots.children).slice(start,end);
  const more = (total) => button('…' + total,'more-slots',expand,`另有 ${total} 个页框，展开全部`);
  if (fits(start,end)) {
    if (start > 0) cells.unshift(more(start));
    if (end < count) cells.push(more(count-end));
  }
  slots.replaceChildren(...cells);
  return true;
}

// A hint when the first crossing only lasted for a while. Avoid rescanning
// a long trace when the user moves between adjacent replay frames.
const historyLabels = new WeakMap();
function historyLabel(log) {
  if (!historyLabels.has(log)) {
    let extra = '';
    if (log.firstCross && log.firstCross < log.trace.ids.length) {
      const { starts, sustained } = positiveRuns(log);
      if (starts.length > 1) extra = ' · '+number(starts.length)+' 段正差';
      else if (!sustained) extra = ' · 后来追平';
    }
    historyLabels.set(log,'全程 Δ'+extra);
  }
  return historyLabels.get(log);
}

function landmarks(log, step, jump, inspect) {
  const root = $('milestones');
  root.replaceChildren();
  if (log.firstSplit) root.append(node('span', '', '跳到'));
  for (const [name, time] of [['首次分岔',log.firstSplit],['首次仅大侧缺页',log.firstGain],
                             ['首次反超',log.firstCross]]) {
    if (!time) continue;
    const link = button('', 'milestone', () => jump(time));
    link.append(name, node('b','',time));
    if (time === step) link.setAttribute('aria-current','step');
    root.append(link);
  }
  const history = button(historyLabel(log), 'link history-link', inspect);
  history.title = '查看全程累计差与正差区段';
  history.id = 'open-history';
  history.setAttribute('aria-haspopup','dialog');
  root.append(history);
}

function explainEvent(view, jump) {
  const box = $('insight');
  const { crossing: c, gains, losses } = view.explanation;
  const { small, large } = view.log;
  box.replaceChildren();
  if (!c) {
    box.append(node('b','','全程未反超'), node('span','',
      `仅大侧缺页 ${number(gains)} 次，仅小侧缺页 ${number(losses)} 次。两边都缺或都中时，累计差保持不变。`));
    return;
  }
  const tag = (step) => button('第 ' + step + ' 步', 'inline-step', () => jump(step));
  const line = node('p');
  if (c.smallLoad === c.largeLoad) line.append(tag(c.smallLoad), ' 两边同时装入。');
  else line.append('小侧在 ', tag(c.smallLoad), '、大侧在 ', tag(c.largeLoad), ' 装入。');
  line.append(`到重访前，小侧又缺 ${c.smallMisses} 次，未满 ${small.capacity} 次。大侧又缺 ${c.largeMisses} 次，`,
    '已在 ', tag(c.eviction), ' 淘汰它。', tag(c.revisit), ' 重访，仅大侧缺页。');
  box.append(node('b', '', '首次反超 · 页 ' + c.page), line);
  if (view.log.firstCross < view.log.trace.ids.length) {
    line.append(` 全程仅大侧缺 ${gains} 次，仅小侧缺 ${losses} 次。`);
  }
}

function showDistance(view, step, a, b, jump) {
  const previous = view.lru.previous[step - 1];
  const d = view.lru.distance[step - 1];
  const status = (c) => d >= 0 && d < c ? '命中' : '缺页';
  const name = d < 0 ? '首次访问' : '重用距离 ' + d;
  put('lru-line', `换用 LRU　${name}，${a} 框${status(a)}，${b} 框${status(b)}`);
  const note = $('lru-note');
  note.replaceChildren();
  if (previous) note.append('上次访问在 ', button('第 ' + previous + ' 步','inline-step', () => jump(previous)),
    `。中间出现 ${d} 个不同页，重用距离小于容量时 LRU 命中。`);
  else note.append('上次访问不存在，所有容量的 LRU 都会冷缺页。');
  note.append(`FIFO 的命中不改变队列次序，不能用同一规则判断。此轨迹的 LRU 总缺页为 ${view.lru.misses[a-1]} → ${view.lru.misses[b-1]}。`);
}

export function playback() {
  let context, view, step, timer, windowState, expanded = false;
  function expand() {
    expanded = !expanded;
    jump(step);
  }
  $('expand-queues').onclick = expand;
  function stop() {
    clearInterval(timer);
    timer = null;
    $('play-icon').setAttribute('href','#i-step');
    $('play').title = '播放';
    $('play').setAttribute('aria-label','播放');
  }
  function jump(t) {
    stop();
    display(t);
  }
  function linkOrigin(row) {
    const link = $('origin-link');
    const { goal, views } = context;
    show('origin-link', Boolean(views[goal]));
    if (!views[goal]) return;
    link.disabled = false;
    if (view.id !== 'raw') {
      link.textContent = `查看原第 ${row.original} 项 ↗`;
      link.onclick = () => choose('raw', row.original);
      return;
    }
    const pos = context.indices[goal][step-1];
    const name = goal === 'final' ? '证据' : goal === 'free' ? '自由证据' : '固定证据';
    link.textContent = pos ? `查看${name}第 ${pos} 步 ↗` : `${name}未保留此项`;
    link.disabled = !pos;
    link.onclick = pos ? () => choose(goal,pos) : null;
  }
  function display(t) {
    const { log } = view;
    const { spec, result: r, widest } = context;
    const n = log.trace.ids.length;
    step = Math.max(1,Math.min(n,t));
    const row = frame(log,step);
    $('first').disabled = $('prev').disabled = step === 1;
    $('last').disabled = $('next').disabled = step === n;
    $('play').disabled = n === 1;
    $('scrub').disabled = n === 1;
    $('scrub').max = n;
    $('scrub').value = step;
    $('scrub').style.setProperty('--played', (100 * (step - 1) / Math.max(1,n-1)) + '%');
    $('goto').value = step;
    $('goto').setCustomValidity('');
    $('goto').style.width = Math.max(42, String(n).length * 9 + 18) + 'px';
    put('length','/ ' + number(n));
    put('at-step',`第 ${step} 步 · 访问页 `);
    put('page',row.page);
    const item = spec?.order === 'tile' ? transposeAccess(row.original) : spec && accessAt(spec, row.original);
    const write = item && (item.name === 'C' || (spec.order === 'tile' && item.name === 'B'));
    put('operation', item ? `${write ? '写' : '读'} ${item.name}[${item.row},${item.col}]` : '');
    put('delta', '累计 Δ ' + signed(row.delta));
    $('delta').className = row.delta > 0 ? 'positive' : row.delta < 0 ? 'negative' : '';
    linkOrigin(row);
    windowState = drawWindow(log,step,windowState,widest,jump);
    landmarks(log,step,jump,() => {
      stop();
      openHistory(view,step,jump);
    });
    const left = drawQueue('left-queue',row.small,log.small,row.page,jump,expanded,expand);
    const right = drawQueue('right-queue',row.large,log.large,row.page,jump,expanded,expand);
    show('expand-queues', left || right);
    put('expand-queues',expanded ? '收起页框' : '展开全部页框');
    $('expand-queues').setAttribute('aria-expanded',String(expanded));
    showDistance(view,step,r.a,r.b,jump);
  }
  function choose(id, at) {
    const { views } = context;
    view = views[id] ?? views.raw;
    // Returning from the original must target the selected witness, even
    // when both goals have equally long but different subsequences.
    if (context.indices[view.id]) context.goal = view.id;
    const { log } = view;
    for (const key of Object.keys(views)) {
      $('stage-' + key).setAttribute('aria-pressed', String(key === view.id));
    }
    put('play-mode', view.id === 'raw' ? '原始记录' : view.title + ' · 冷启动');
    put('play-total', `总缺页 ${number(log.small.loads.length)} → ${number(log.large.loads.length)}`);
    explainEvent(view, jump);
    jump(at ?? log.firstCross ?? log.firstSplit ?? log.trace.ids.length);
  }
  function load(result, views, spec, resume) {
    expanded = false;
    const indices = {};
    for (const id of ['final','free','fixed']) {
      if (!views[id]) continue;
      const map = indices[id] = new Uint32Array(result.original.trace.ids.length);
      views[id].positions.forEach((p,i) => { map[p] = i+1; });
    }
    const widest = result.original.trace.labels.reduce((w,p) => Math.max(w,String(p).length), 1);
    context = { result, views, spec, indices, goal:views.fixed ? 'fixed' : 'final', widest };
    $('output').style.setProperty('--digits',widest);
    choose(resume?.id ?? context.goal,resume?.step);
  }
  function clear() {
    stop();
    context = view = windowState = null;
  }
  $('prev').onclick = () => jump(step-1);
  $('next').onclick = () => jump(step+1);
  $('first').onclick = () => jump(1);
  $('last').onclick = () => jump(view.log.trace.ids.length);
  $('play').onclick = () => {
    if (timer) return stop();
    const end = view.log.trace.ids.length;
    if (step === end) display(1);
    $('play-icon').setAttribute('href','#i-pause');
    $('play').title = '暂停';
    $('play').setAttribute('aria-label','暂停');
    timer = setInterval(() => {
      display(step+1);
      if (step === end) stop();
    }, 750);
  };
  $('scrub').oninput = () => jump(Number($('scrub').value));
  $('goto').oninput = () => $('goto').setCustomValidity('');
  $('goto').onkeydown = (event) => {
    if (event.key === 'Escape') jump(step);
    if (event.key !== 'Enter') return;
    const t = readInt('goto');
    if (t >= 1 && t <= view.log.trace.ids.length) jump(t);
    else {
      $('goto').setCustomValidity('请输入 1 至 ' + view.log.trace.ids.length + ' 的整数步号。');
      $('goto').reportValidity();
    }
  };
  $('goto').onfocus = () => { stop(); $('goto').select(); };
  $('goto').onblur = () => {
    const t = readInt('goto');
    if (view && t !== step) jump(t >= 1 && t <= view.log.trace.ids.length ? t : step);
  };
  document.addEventListener('keydown', (event) => {
    if (!view || document.querySelector('dialog[open]') ||
        event.target.closest('input,select,textarea') || event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      jump(step + (event.key === 'ArrowLeft' ? -1 : 1));
    }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  let lastWidth;
  new ResizeObserver(([entry]) => {
    const width = entry.contentRect.width;
    if (lastWidth !== width && view && !$('output').hidden) display(step);
    lastWidth = width;
  }).observe($('timeline'));
  return { load, clear, choose, stop, position:() => ({id:view.id,step}) };
}
