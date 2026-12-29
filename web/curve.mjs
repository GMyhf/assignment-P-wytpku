import { $, show, node, number } from './helpers.mjs';
import { signed } from '../src/format.mjs';

function shape(svg, type, attributes, text) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', type);
  for (const [key,value] of Object.entries(attributes)) el.setAttribute(key, String(value));
  if (text != null) el.textContent = text;
  svg.append(el);
  return el;
}

function plot(r) {
  const { a, b, fifo, maximum } = r;
  const lru = r.lru.misses;
  const high = Math.max(...fifo, ...lru);
  const low = Math.min(...fifo, ...lru);
  const scale = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, (high - low) / 3))));
  const inc = [1,2,3,4,5,10].map((v) => v * scale).find((v) => 4 * v >= high - low);
  const top = Math.ceil(high / inc) * inc;
  const bottom = Math.max(0, Math.floor(Math.min(low, top - inc * 2) / inc) * inc);
  const left = String(number(top)).length * 7 + 9;
  const x = (i) => left + (305 - left) * (i - 1) / (maximum - 1);
  const y = (v) => 12 + 108 * (top - v) / (top - bottom);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 320 145');
  svg.setAttribute('aria-hidden', 'true');
  shape(svg, 'rect', { x: x(a) - 6, y: 4, width: x(b) - x(a) + 12,
    height: 121, rx: 4, class: 'chart-focus' });
  for (let t = bottom; t <= top; t += inc) {
    shape(svg, 'path', { d: `M${left} ${y(t)}H308`, class: 'grid-line' });
    shape(svg, 'text', { x: left - 8, y: y(t) + 4, 'text-anchor': 'end' }, number(t));
  }
  const step = Math.ceil(maximum / 8);
  for (let i = 1; i <= maximum; ++i) {
    if (i !== 1 && i !== maximum && (i % step || x(maximum) - x(i) < 24 || x(i) - x(1) < 22)) continue;
    shape(svg, 'text', { x: x(i), y: 141, 'text-anchor': 'middle' }, i);
  }
  for (const [curve,name] of [[fifo,'fifo'],[lru,'lru']]) {
    const points = curve.map((v,i) => x(i+1) + ',' + y(v)).join(' ');
    shape(svg, 'polyline', { points, class: name });
  }
  if (r.delta > 0 && b === a + 1) {
    shape(svg, 'path', { d: `M${x(a)} ${y(fifo[a-1])}L${x(b)} ${y(fifo[b-1])}`, class: 'rise' });
  }
  for (let i = 1; i <= maximum; ++i) {
    const emphasis = i === a || i === b;
    if (!emphasis && maximum > 16) continue;
    const dot = shape(svg, 'circle', { cx: x(i), cy: y(fifo[i-1]), r: emphasis ? 4.7 : 2.8,
      class: emphasis && r.delta > 0 ? 'focus-dot' : 'dot' });
    shape(dot, 'title', {}, `${i} 框，FIFO ${fifo[i-1]}，LRU ${lru[i-1]}`);
  }
  $('chart').setAttribute('aria-label', `原记录缺页曲线，选中 ${a} 到 ${b} 框。精确数值见下表。`);
  $('chart').replaceChildren(svg);
}

function row(labels, header = false) {
  const tr = node('tr');
  labels.forEach((label,i) => {
    const cell = node(header || i === 0 ? 'th' : 'td', '', label);
    if (header || i === 0) cell.scope = header ? 'col' : 'row';
    tr.append(cell);
  });
  return tr;
}

function table(root, head, rows) {
  const thead = node('thead'), body = node('tbody');
  thead.append(row(head, true));
  body.append(...rows);
  root.replaceChildren(thead, body);
}

export function renderCurve(r, compare) {
  const { a, b, fifo, lru, pairs } = r;
  plot(r);
  const curves = [['FIFO', fifo],['LRU',lru.misses]];
  table($('pair-table'), ['策略', a + ' 框', b + ' 框', '变化'], curves.map(([name,values]) => {
    const x = values[a-1], y = values[b-1];
    const tr = row([name,number(x),number(y),signed(y-x)]);
    tr.lastChild.className = y > x ? 'positive' : y < x ? 'negative' : '';
    return tr;
  }));
  table($('curve-data'), ['容量','FIFO','LRU'], fifo.map((value,i) => {
    const tr = row([i+1, number(value), number(lru.misses[i])]);
    if (i + 1 === a || i + 1 === b) tr.className = 'selected';
    return tr;
  }));
  const others = pairs.filter((p) => p.a !== a || p.b !== b);
  show('all-pairs', others.length > 0);
  const select = $('pair-list');
  select.replaceChildren(new Option(`另有 ${others.length} 对，选择查看`, ''));
  others.forEach((p,i) => select.add(new Option(`${p.a} → ${p.b} 框　多缺 ${p.delta} 次`, String(i))));
  select.onchange = () => {
    const p = others[select.value];
    if (p) compare(p.a, p.b);
  };
}
