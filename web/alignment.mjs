import { $, node, button, download, number, label } from './helpers.mjs';
import { signed } from '../src/format.mjs';
import { classify, faultCode, locate } from './align-data.mjs';

const states = ['中 / 中','中 / 缺','缺 / 中','缺 / 缺'];
const stepKeys = ['raw','left','right'];
const pageSize = 8;

function cell(view,step,tag,visit) {
  const td = node('td');
  if (!step) {
    td.append(node('span','absent','—'));
    td.setAttribute('aria-label','未保留');
    return td;
  }
  const {log} = view;
  const delta = log.large.prefix[step] - log.small.prefix[step];
  const code = faultCode(log,step);
  const what = code === 0 ? '两边命中' : code === 3 ? '两边缺页' :
    code === 1 ? '小侧命中，大侧缺页' : '小侧缺页，大侧命中';
  const action = button('','aligned-step',() => visit(view.id,step),
    `${view.title}第 ${step} 步，${what}，累计差 ${signed(delta)}${tag ? '，'+tag : ''}，点此回放`);
  action.append(node('b','step-no',step),
    node('span','step-hits code-'+code,states[code]),node('span','align-delta','Δ '+signed(delta)));
  if (tag) {
    action.classList.add('marked');
    action.append(node('span','align-tag',tag));
  }
  td.append(action);
  return td;
}

function savePages(v) {
  const log = v.log;
  const pages = Array.from(log.trace.ids,id => log.trace.labels[id]);
  download('CacheScope-'+v.id+'.txt',pages.join(' ')+'\n','text/plain;charset=utf-8');
}

export function openAlignment(available,select) {
  const paired = Boolean(available.fixed);
  const ids = paired ? ['raw','free','fixed'] : ['raw','greedy','final'];
  const views = ids.map(id => available[id]);
  const names = paired ? ['原记录','自由','固定'] : ['原记录','贪心','证据'];
  const [raw,left,right] = views;
  const groups = classify(views);
  const both = groups.both.length;
  const l = left.positions.length-both, r = right.positions.length-both;

  const dialog = $('alignment'), body = $('alignment-body');
  const title = `共同保留 ${number(both)} 项`;
  const caption = `${names[1]}独有 ${number(l)} 项　${names[2]}独有 ${number(r)} 项`;
  const overview = node('div','explain-proof');
  overview.append(node('b','',title),node('span','',caption));
  const change = r-l;
  if (l || r) {
    const diff = change ? `${names[2]}比${names[1]}${change > 0 ? '多' : '少'} ${number(Math.abs(change))} 项`
      : '当前两份证据一样长';
    const relation = !both ? '没有共用的原下标' : l && r ?
      `从${names[1]}换成${names[2]}要去掉 ${number(l)} 项，选回 ${number(r)} 项` :
      '短的那份完全包含在长的那份中';
    overview.append(node('p','',`${diff}。在这两份结果中，${relation}。`));
  } else overview.append(node('p','','两份结果保留了完全相同的原下标。'));
  const note = node('p','alignment-note',
    '格内为步号、小 / 大侧命中情况和累计差。横线表示未选。“逐出”标明大侧淘汰的页。点步号回放。');
  const controls = node('div','row align-controls');
  const selectGroup = node('select');
  selectGroup.id = 'align-filter';
  selectGroup.setAttribute('aria-label','筛选对齐的记录');
  for (const [k,title] of [
    ['rows','全部保留项'],['different','仅一边保留'],['both','双方都保留'],
    ['changed','命中变化'],['event','反超相关位置'],
  ]) {
    const count = groups[k].length;
    const option = new Option(`${title}（${number(count)}）`,k);
    option.disabled = !count;
    selectGroup.add(option);
  }
  if (groups.rows.length > 24) selectGroup.value = 'event';
  const page = node('output','align-page');
  page.id = 'align-page';
  const prev = button('上一页','outline',() => move(-1));
  const next = button('下一页','outline',() => move(1));
  prev.id = 'align-prev';
  next.id = 'align-next';
  const pager = node('div','row align-pager');
  pager.append(prev,page,next);
  const jump = node('div','row align-jump');
  const input = node('input');
  input.id = 'align-source';
  input.inputMode = 'numeric';
  input.setAttribute('aria-label','在全部保留项中定位原下标');
  input.placeholder = '原下标';
  jump.append(input,button('定位','outline',find));
  controls.append(selectGroup,jump,pager);

  const table = node('table','align-table');
  table.classList.toggle('wide-pages',raw.log.trace.labels.some(page => page >= 1_000_000));
  table.setAttribute('aria-label','按原下标对应的三条回放');
  const head = node('thead'), tr = node('tr');
  for (const title of ['页号',...names]) {
    const th = node('th','',title);
    th.scope = 'col';
    tr.append(th);
  }
  head.append(tr);
  const rows = node('tbody');
  table.append(head,rows);
  const actions = node('div','row align-downloads');
  for (let i = 1; i < 3; ++i) {
    const download = button(names[i]+'页号 TXT','outline',() => savePages(views[i]));
    download.id = 'save-'+ids[i];
    actions.append(download);
  }
  actions.append(node('span','hint','TXT 仅含页号。导出 JSON 可保留原下标。'));
  body.replaceChildren(overview,note,controls,table,actions);
  let index = 0;
  function visit(id,step) {
    dialog.close();
    select(id,step);
    $('play-title').scrollIntoView({block:'nearest'});
  }
  function find() {
    const text = input.value.trim();
    const t = /^\d+$/.test(text) ? Number(text) : NaN;
    const n = raw.log.trace.ids.length;
    const at = locate(groups.rows,t);
    if (!Number.isInteger(t) || t < 1 || t > n || at < 0) {
      input.setCustomValidity(t >= 1 && t <= n ?
        `两份结果都没有保留原第 ${t} 项。` : `请输入 1 至 ${n} 的原下标。`);
      input.reportValidity();
      return;
    }
    input.setCustomValidity('');
    selectGroup.value = 'rows';
    index = Math.floor(at/pageSize)*pageSize;
    render(t);
    const selected = rows.querySelector('.located');
    selected.querySelector('button').focus({preventScroll:true});
    selected.scrollIntoView({block:'nearest'});
  }
  function render(at = null) {
    const subset = groups[selectGroup.value];
    const end = Math.min(index+pageSize,subset.length);
    page.value = `${number(index+1)}–${number(end)} / ${number(subset.length)}`;
    prev.disabled = index === 0;
    next.disabled = end >= subset.length;
    rows.replaceChildren();
    for (const row of subset.slice(index,end)) {
      const tr = node('tr');
      if (row.raw === at) tr.className = 'located';
      tr.dataset.origin = row.raw;
      const th = node('th','',label(raw.log,row.raw));
      th.scope = 'row';
      tr.append(th);
      stepKeys.forEach((field,i) => {
        const t = row[field];
        tr.append(cell(views[i],t,groups.tags[i].get(t),visit));
      });
      rows.append(tr);
    }
  }
  function move(direction) {
    index += pageSize*direction;
    render();
  }
  input.oninput = () => input.setCustomValidity('');
  input.onkeydown = e => {
    if (e.key !== 'Enter' || e.isComposing) return;
    // The focus moves into a button. Without preventDefault, Enter
    // can activate it in the same keypress and close both dialogs.
    e.preventDefault();
    find();
  };
  selectGroup.onchange = () => { index = 0; render(); };
  render();
  dialog.showModal();
  body.scrollTop = 0;
  // Avoid keeping a large trace alive when another input is loaded.
  dialog.addEventListener('close',() => { if (!dialog.open) body.replaceChildren(); },{once:true});
}
