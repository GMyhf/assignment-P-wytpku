import { number, shape } from './helpers.mjs';
import { signed } from '../src/format.mjs';

// At full resolution draw exact steps. A dense column is a vertical
// min/max range. The thin orange strip marks ANY positive visit in it.
export function plotHistory(svg, history, range, select) {
  const { first, last } = range, { values } = history;
  const { low, high } = history.extrema(first,last);
  const width = Math.max(180, Math.floor(svg.clientWidth));
  const top = 16, bottom = width < 420 ? 142 : 172;
  const min = Math.min(0, values[low]), max = Math.max(0, values[high]);
  const axis = Math.max(String(signed(min)).length,String(signed(max)).length)*7.5 + 14;
  const usable = width - axis - 26;
  const n = last-first+1;
  const left = t => axis + (t-first)*usable/n;
  const middle = t => left(t+.5);
  const y = v => max === min ? (top+bottom)/2 : top+(max-v)*(bottom-top)/(max-min);
  const zero = y(0);
  const path = (d,cls) => shape(svg, 'path', {d,class:cls});
  const text = (x,y,anchor,s) => shape(svg, 'text', {x,y,'text-anchor':anchor}, s);
  svg.setAttribute('viewBox', `0 0 ${width} ${bottom+37}`);
  svg.replaceChildren();
  if (max > 0) shape(svg, 'rect', {x:axis,y:top,width:usable,height:zero-top,class:'positive-area'});
  const levels = max-min <= 5
    ? Array.from({length:max-min+1},(_,i)=>min+i)
    : [0, min, max, Math.round(min/2), Math.round(max/2)];
  const shown = [];
  for (const d of levels) {
    const y0 = y(d);
    if (shown.some(x=>Math.abs(x-y0)<20)) continue;
    shown.push(y0);
    text(axis-8,y0+4,'end',signed(d));
    path(`M${axis} ${y0}h${usable}`, d === 0 ? 'baseline' : 'grid-line');
  }

  const cols = history.columns(first,last,Math.floor(usable));
  const precise = cols.length === n;
  const round = v => +v.toFixed(2);
  let profile = `M${axis} ${round(y(values[first]))}`, bar = '';
  for (const c of cols) {
    const right = round(left(c.last+1));
    const start = round(left(c.first));
    const mid = round((start+right)/2);
    // Across two neighbouring columns the boundary is still an exact
    // single-step transition. Within a dense one draw only its extent.
    profile += `V${round(y(values[c.first]))}`;
    if (!precise) {
      profile += `H${mid}M${mid} ${round(y(values[c.low]))}V${round(y(values[c.high]))}M${mid} ${round(y(values[c.last]))}`;
    }
    profile += `H${right}`;
    if (values[c.high] > 0) bar += `M${start} ${bottom+9}H${right}`;
  }
  path(profile,'series');
  path(bar,'positive-strip');
  const gap = Math.max(32,number(last).length*7+16);
  if (n*gap <= usable || n === 1) {
    for (let t = first; t <= last; ++t) text(middle(t),bottom+30,'middle',number(t));
  } else {
    text(middle(first),bottom+30,'start',number(first));
    text(middle(last),bottom+30,'end',number(last));
    const raw = n*Math.max(gap,76)/usable;
    const scale = 10**Math.floor(Math.log10(raw));
    const stride = Math.max(1,[1,2,5,10].map(k=>k*scale).find(v=>v>=raw));
    for (let t = Math.ceil(first/stride)*stride; t < last; t += stride) {
      if (middle(t)-middle(first)>gap*1.3 && middle(last)-middle(t)>gap*1.3) {
        text(middle(t),bottom+30,'middle',number(t));
      }
    }
  }
  const line = shape(svg, 'line', {y1:top-5, y2:bottom+12, class:'cursor'});
  const dot = shape(svg, 'circle', {r:4.7, class:'current-dot'});
  svg.onclick = event => {
    const bounds = svg.getBoundingClientRect();
    const x = (event.clientX - bounds.left)*width/bounds.width;
    const at = Math.max(first,Math.min(last,first+Math.floor((x-axis)*n/usable)));
    // Invert column boundaries floor(i*n/W) exactly, including unequal bins.
    const i = Math.ceil((at-first+1)*cols.length/n)-1;
    const c = cols[i];
    const yy = (event.clientY - bounds.top)*(bottom+37)/bounds.height;
    if (values[c.low] === values[c.high]) select(at);
    else if (Math.abs(yy-bottom-9) < 6 && values[c.high] > 0) select(c.high);
    else select(yy <= (y(values[c.high])+y(values[c.low]))/2 ? c.high : c.low);
  };
  return {
    low, high, precise,
    mark(step) {
      const x = middle(step);
      line.setAttribute('x1',x);
      line.setAttribute('x2',x);
      dot.setAttribute('cx',x);
      dot.setAttribute('cy',y(values[step]));
    },
  };
}
