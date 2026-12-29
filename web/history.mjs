import { DeltaHistory, around } from '../src/history.mjs';
import { signed } from '../src/format.mjs';
import { $, put, show, node, button, origin, label, number } from './helpers.mjs';
import { plotHistory } from './history-plot.mjs';

// Build only on demand. Selecting another step in the same chart moves
// a marker, without rebuilding the index or the SVG path.
export function openHistory(view, initial, jump) {
  const {log} = view;
  const history = new DeltaHistory(log);
  const {values, n, runs:{starts,ends,total,sustained}} = history;
  const dialog = $('history'), slider = $('history-step');
  const initialRange = {first:1,last:n};
  let step = initial, range = initialRange, graph;
  const at = t => button('第 '+number(t)+' 步','inline-step',()=>select(t));

  function story() {
    put('history-title','全程累计差 · '+view.title);
    const box = $('history-story');
    const a = log.small.capacity, b = log.large.capacity;
    const suffix = values[n] > 0 ? 'positive' : values[n] < 0 ? 'negative' : '';
    box.replaceChildren(`Δ = ${b} 框缺页数 − ${a} 框缺页数，末步 `,
      node('b',suffix,signed(values[n])),'。');
    if (!starts.length) {
      box.append('这条轨迹中，大容量的累计缺页数从未更多。');
      return;
    }
    box.append(`共 ${number(total)} 步为正，分为 ${number(starts.length)} 段。`,
      at(starts[0]),' 首次反超');
    if (ends[0] < n) box.append('，',at(ends[0]+1),' 追平');
    if (sustained===n && starts.length>1) box.append('。末步 ',at(n),' 又一次转正');
    else if (sustained && starts.length>1) box.append('。从 ',at(sustained),' 起一直为正');
    else if (sustained && sustained<n) box.append('，此后一直为正');
    box.append('。');
  }

  function focusRun(index) {
    const begin = starts[index], end = ends[index];
    const padding = Math.max(2,Math.ceil((end-begin+1)/8));
    const first = Math.max(1,begin-padding), last = Math.min(n,end+padding);
    select(begin, {first,last});
  }

  function runInfo() {
    const i = history.nearestRun(step);
    show('history-run', i >= 0);
    if (i < 0) return;
    const begin = starts[i], end = ends[i];
    const tag = step < begin ? '后续' : step > end ? '此前' : '当前';
    put('run-range',`${tag}正差段 · 第 ${number(i+1)} / ${number(starts.length)} 段`);
    const {high} = history.extrema(begin,end);
    const info = $('run-info');
    info.replaceChildren(at(begin),' 转正，持续 ',number(end-begin+1),' 步，段内最高 ',
      node('b','positive',signed(values[high])),' 在 ',at(high),'。');
    if (end < n) info.append(at(end+1),' 重回 0。');
    else if (begin!==end) info.append('直到结束都为正。');
    $('prior-run').disabled = i === 0;
    $('next-run').disabled = i+1 === starts.length;
    $('prior-run').onclick = () => select(starts[i-1]);
    $('next-run').onclick = () => select(starts[i+1]);
    $('see-run').onclick = () => focusRun(i);
  }

  function redraw() {
    const {first,last} = range;
    graph = plotHistory($('delta-plot'),history,range,select);
    const {low, high, precise} = graph;
    $('history-extremes').replaceChildren(
      button('最低 '+signed(values[low])+' · 第 '+number(low)+' 步','inline-step',()=>select(low)),
      button('最高 '+signed(values[high])+' · 第 '+number(high)+' 步','inline-step',()=>select(high)));
    put('history-range',first===1 && last===n ? `全程 · ${number(n)} 步` :
      `第 ${number(first)}～${number(last)} 步 · 共 ${number(n)} 步`);
    const label = precise ? '按步显示。点击图中位置选步。' :
      '密集区每列画最低到最高值。点击选较近的极值。';
    put('history-hint','橙线标出含正差的列。'+label);
    $('delta-plot').setAttribute('aria-label',
      `第 ${first} 至 ${last} 步，累计差最低 ${values[low]}，最高 ${values[high]}。`);
    $('narrow').disabled = last-first+1 <= 2;
    $('widen').disabled = $('whole').disabled = first===1 && last===n;
    slider.min = first;
    slider.max = last;
    slider.value = step;
    slider.disabled = first === last;
    graph.mark(step);
  }

  function select(t, zoom = null) {
    step = Math.max(1,Math.min(n,t));
    if (zoom || step < range.first || step > range.last || !graph) {
      range = zoom || around(n,step,range.last-range.first+1);
      redraw();
    } else graph.mark(step);
    slider.value = step;
    $('back-step').disabled = step === 1;
    $('forward-step').disabled = step === n;
    const effect = queue => queue.prefix[step] === queue.prefix[step-1] ? '命中' : '缺页';
    const source = log.trace.positions ? `（原第 ${number(origin(log,step))} 项）` : '';
    const message = `第 ${number(step)} 步${source} · 页 ${label(log,step)}`;
    const change = `小侧${effect(log.small)}，大侧${effect(log.large)}，累计 Δ ${signed(values[step])}`;
    $('history-readout').replaceChildren(node('b','',message), node('span','',change));
    slider.setAttribute('aria-valuetext', message+'，'+change);
    runInfo();
  }

  story();
  $('narrow').onclick = () => select(step,around(n,step,Math.ceil((range.last-range.first+1)/2)));
  $('widen').onclick = () => select(step,around(n,step,2*(range.last-range.first+1)));
  $('whole').onclick = () => select(step,initialRange);
  slider.oninput = () => select(Number(slider.value));
  $('back-step').onclick = () => select(step-1);
  $('forward-step').onclick = () => select(step+1);
  $('history-go').onclick = () => { dialog.close(); jump(step); };
  dialog.showModal();
  dialog.querySelector('.dialog-body').scrollTop = 0;
  select(initial);
  const observer = new ResizeObserver(() => { if (dialog.open) redraw(); });
  observer.observe($('delta-plot'));
  dialog.addEventListener('close', () => {
    observer.disconnect();
    for (const el of dialog.querySelectorAll('[id]')) {
      el.onclick = el.oninput = null;
    }
    for (const id of ['delta-plot','history-extremes','history-story','run-info']) $(id).replaceChildren();
  }, {once:true});
}
