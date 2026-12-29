import { frame } from '../src/replay.mjs';
import { signed, certainty } from '../src/format.mjs';
import { MAX_TRIALS, deletionTable, trialCounter } from '../src/trial.mjs';
import { MAX_AUDIT } from '../src/subsets.mjs';
import { runTask } from './compute.mjs';
import { recoveredPositions } from './diagnosis.mjs';
import { openAlignment } from './alignment.mjs';
import { $, put, node, button, label, origin, number, download } from './helpers.mjs';

function block(title, text) {
  const section = node('section', 'compare-part');
  section.append(node('h3','',title));
  if (text) section.append(node('p','',text));
  return section;
}

function statusLine(r, visit) {
  const e = r.evidence;
  const box = node('section', 'explain-proof');
  if (!e) {
    box.append(node('b', '', '原记录总差 ' + signed(r.delta)),
      node('p', '', '当前容量对没有总量异常，不会提取证据。即使某个子集出现正差，原判断也不改变。'));
    return box;
  }
  const n = r.original.trace.ids.length;
  box.append(node('b','',`${number(n)} → ${number(e.search.upper)} → ${number(e.positions.length)} 项`),
    node('span','',certainty(e) + '。'));
  const back = recoveredPositions(e);
  if (back.length) {
    const i = back[0] + 1;
    const j = e.positions.indexOf(i - 1) + 1;
    function event(row) {
      if (row.small.hit && row.large.hit) return '双命中';
      if (!row.small.hit && !row.large.hit) return '双缺页';
      return row.small.hit ? '仅大侧缺页' : '仅小侧缺页';
    }
    const old = frame(r.original,i), now = frame(e.log,j);
    const p = node('p');
    p.append(`重新选回 ${back.length} 项。其中页 ${old.page} 在 `,
      button('原第 ' + i + ' 项','inline-step', () => visit('raw', i)),
      ' 是' + event(old) + '，在 ',
      button('证据第 ' + j + ' 步','inline-step', () => visit('final', j)),
      ' 是' + event(now) + '。点步号查看。');
    box.append(p);
  } else if (e.search.upper > e.positions.length) {
    box.append(node('p','','回到全记录搜索时，可以一次跳过多项。单独删除其中一项的结果不能预测联合删除的结果。'));
  } else if (e.search.stop === 'budget' || e.search.stop === 'depth') {
    box.append(node('p','',`最短长度区间为 [${e.floor}, ${number(e.positions.length)}]。` +
      (e.search.stop === 'budget' ? '可在分析按钮旁增大搜索操作上限再试。' : '一般动作搜索最多 32 步。下界取等或原位组合较少时可继续。')));
  }
  return box;
}

function choiceGrid(r) {
  const n = r.original.trace.ids.length;
  const e = r.evidence;
  const greedy = new Set(e?.greedy.positions);
  const final = new Set(e?.positions);
  const all = Array.from({ length: n }, (_,i) => i);
  const manual = new Set(e ? greedy : all);
  const counter = trialCounter(r.original, e?.target);
  const section = block('按原下标重选', '点击任意一列切换保留状态。每次试选都从空队列重算。');
  const scroll = node('div','map-scroll');
  const map = node('div','map-grid');
  map.style.setProperty('--items', n);
  const axis = node('div','map-axis');
  axis.append(node('span','','原位'), node('span','','页号'));
  if (e) axis.append(node('span','','贪心'), node('span','','证据'));
  axis.append(node('span','','手选'));
  map.append(axis);
  const cells = [];
  const output = node('output', 'manual-result');
  output.id = 'manual-result';
  function read() {
    const keep = all.filter((i) => manual.has(i));
    const { small, large, delta, matches } = counter(keep);
    output.textContent = `${keep.length} 项 · 缺页 ${small} → ${large} · Δ ${signed(delta)}` +
      (e?.target ? matches ? ' · 保留原反超' : ' · 未保留原反超' : '');
    output.classList.toggle('positive', delta > 0 && (!e?.target || matches));
    for (const i of all) {
      cells[i].setAttribute('aria-pressed',String(manual.has(i)));
      cells[i].lastChild.textContent = manual.has(i) ? '✓' : '−';
    }
  }
  for (const i of all) {
    const page = label(r.original,i+1);
    const cell = button('', 'map-cell', () => {
      if (manual.has(i)) manual.delete(i); else manual.add(i);
      read();
    }, `切换原第 ${i+1} 项，页 ${page}`);
    const different = final.has(i) && !greedy.has(i);
    if (different) cell.classList.add('recovered');
    cell.append(node('span','map-index',i+1),node('b','',page));
    if (e) {
      for (const set of [greedy,final]) {
        cell.append(node('span',set.has(i) ? 'kept' : 'gone',set.has(i) ? '●' : '−'));
      }
    }
    cell.append(node('span','toggle'));
    cells.push(cell);
    map.append(cell);
  }
  scroll.append(map);
  const presets = node('div','row presets');
  function load(values) {
    manual.clear();
    for (const v of values) manual.add(v);
    read();
  }
  presets.append(button('全选','outline',() => load(all)));
  if (e) presets.append(button('按贪心','outline',() => load(greedy)),
    button('按证据','outline',() => load(final)));
  presets.append(output);
  section.append(scroll,presets);
  read();
  return section;
}

function tryDeletions(view, target) {
  const { log } = view;
  const section = block('逐项试删 · ' + view.title);
  const rows = deletionTable(log,target);
  const count = rows.filter((r) => r.delta > 0 && (!target || r.matches)).length;
  const goal = target ? '原反超' : '正差';
  const title = count ? `有 ${count} 次能保持${goal}。` : `没有一次能保持${goal}。`;
  section.append(node('p','',`分别删除一项，共 ${rows.length} 次。${title}每格显示原位和删后总差。`));
  const board = node('div','deletions');
  const note = node('output', 'delete-out');
  rows.forEach(({ small, large, delta, matches },i) => {
    const t = origin(log,i+1), page = label(log,i+1);
    const message = `只删原第 ${t} 项（页 ${page}），缺页 ${small} → ${large}，Δ ${signed(delta)}。` +
      (target ? matches ? '保留原反超。' : '未保留原反超。' : '');
    const cell = button('', 'delete-cell', () => {
      board.querySelector('[aria-pressed="true"]')?.removeAttribute('aria-pressed');
      cell.setAttribute('aria-pressed','true');
      note.textContent = message;
    }, message);
    cell.append(node('small','', '#' + t), node('b', delta > 0 && (!target || matches) ? 'positive' : '',signed(delta)));
    board.append(cell);
  });
  board.firstChild.click();
  section.append(board,note);
  return section;
}

function independent(r, dialog) {
  const pages = Array.from(r.original.trace.ids, (id) => r.original.trace.labels[id]);
  const e = r.evidence;
  const greedy = e && e.search.upper < pages.length ? Array.from(e.greedy.positions, (i) => pages[i]) : null;
  const target = e?.target;
  const section = block('独立穷举', '不用下界和搜索剪枝。枚举全部下标子集，分别用朴素队列计数。' +
    (target ? '只统计保留原反超的解。' : ''));
  const out = node('div','audit-result');
  out.setAttribute('aria-live','polite');
  const run = button('核查 ' + number(2 ** pages.length) + ' 种保留方式', 'outline', () => {
    run.disabled = true;
    out.textContent = '正在逐个核查…';
    const cancel = runTask({ type: 'audit', pages, greedy, a: r.a, b: r.b, target,
      positions: e?.greedy.positions }, ({ value, error }) => {
      if (error) {
        out.textContent = error;
        run.disabled = false;
        return;
      }
      run.hidden = true;
      const { full, greedy: reduced } = value;
      const first = full.best?.length;
      const result = first ? `最短 ${first} 项，最短解 ${number(full.histogram[first])} 个。` : '所有子集都没有正差。';
      out.replaceChildren(node('strong','',`全部 ${number(full.tested)} 种中，${result}`));
      if (first) {
        const hist = full.histogram.flatMap((c,k) => c ? [`${k} 项 × ${number(c)}`] : []);
        out.append(node('p','', (target ? '保留事件的子集　' : '正差子集　') + hist.join('　')));
        if (reduced) {
          out.append(node('p','',`只在贪心结果里重选，${number(reduced.tested)} 种中最短 ${reduced.best.length} 项。`));
          const lost = full.required.filter((i) => !e.greedy.positions.includes(i));
          if (lost.length) out.append(node('p', 'highlight',
            '当前目标的所有最短解都需要被贪心删掉的原第 ' + lost.map((i) => i + 1).join('、') + ' 项。'));
        }
        if (!e) out.append(node('p','','子集正差与原记录总量判断分开。'));
      }
    });
    dialog.addEventListener('close', cancel, { once: true });
  });
  section.append(run,out);
  return section;
}

function extra(r) {
  const e = r.evidence;
  const more = node('details','proof-extra');
  more.append(node('summary','','关键事件、长度下界和预算'));
  const { gains, losses, matched, firstUnmatched } = r.explanation;
  more.append(node('p','',`原记录仅大侧缺页 ${gains} 次，仅小侧缺页 ${losses} 次，合计 Δ ${signed(gains-losses)}。`));
  if (firstUnmatched) more.append(node('p','',
    `按最近的小侧同页装入配成 ${matched} 对，首个未能抵消的仅大侧缺页在第 ${firstUnmatched.revisit} 步。` +
    '这是按页的配对，累计差还要考虑所有页。'));
  more.append(node('p','',r.bound
    ? `对容量 a = ${r.a}，b = ${r.b}，任意冷启动日志至少需 2b + 4 + max(0, 2(b−a)+1−a) = ${r.bound} 项才可能出现正差。推导见 docs/bound.md。`
    : '容量 b ≥ 2a − 1 时不可能有总量异常。推导见 docs/bound.md。'));
  if (e) {
    const { stats: s, search: h } = e;
    if (h.eventLower > r.bound) more.append(node('p','',
      `反超页在两边的装入步不同。若要保留该次反超，证据至少需 ${h.eventLower} 项。推导见 docs/loads.md。`));
    if (h.overlap !== null) more.append(node('p','',
      `至少需要 ${r.b-r.a+1} 个配对页。各自区间的公共部分最多 ${h.overlap} 项，所以当前目标至少需 ${h.lower} 项。推导见 docs/interval.md。`));
    const rebuild = h.anchors
      ? `根据 ${number(h.anchors)} 次重访尝试重建，用了 ${number(h.anchorOps)} 次匹配检查。` : '';
    const paths = h.indexed ? `在 ${number(h.indexed)} 项中检索，尝试 ${number(h.plans)} 种完整动作。` : '';
    more.append(node('p','',`删减阶段从 ${number(s.seedLength)} 项起步，尝试 ${number(s.trials)} 次，总计重放 ${number(s.references)} / ${number(s.limit)} 项。末轮在贪心结果上单删复查 ${s.checked} 项。`),
      node('p','',rebuild + paths +
        `搜索访问 ${number(h.states-h.direct)} 个抽象节点，原位回溯 ${number(h.direct)} 次，匹配检查 ${number(h.bindings)} 次，合计 ${number(h.states+h.bindings)} / ${number(h.limit)} 次。原记录扫描和最终复核另算。`));
  }
  return more;
}

function saved(r) {
  const log = r.evidence.log;
  const pages = Array.from(log.trace.ids, (id) => log.trace.labels[id]).join(' ');
  const details = node('details','proof-extra');
  details.append(node('summary','','完整证据与原下标'),
    node('p','', '原下标（从 1 起）'), node('pre','', Array.from(log.trace.positions,(i) => i + 1).join(' ')),
    node('p','','证据页号'), node('pre','',pages),
    button('下载证据 TXT','outline', () => download('evidence.txt',pages + '\n','text/plain;charset=utf-8')));
  return details;
}

export function openComparison(r, views, choose) {
  const dialog = $('comparison');
  const body = $('comparison-body');
  dialog.style.setProperty('--digits', $('output').style.getPropertyValue('--digits'));
  function visit(id, step) {
    dialog.close();
    choose(id, step);
    $('play-title').scrollIntoView({ block: 'nearest' });
  }
  put('comparison-title', '核验 ' + r.a + ' → ' + r.b + ' 框');
  body.replaceChildren(statusLine(r,visit));
  if (views.greedy) {
    const align = button('对齐贪心与证据的原下标','inline-step',() => openAlignment(views,visit));
    align.id = 'align-single';
    body.firstChild.append(align);
  }
  const n = r.original.trace.ids.length;
  if (n <= 64) body.append(choiceGrid(r));
  if (n <= MAX_AUDIT) body.append(independent(r,dialog));
  const view = views.greedy ?? views.final ?? views.raw;
  if (r.evidence && view.log.trace.ids.length <= MAX_TRIALS) body.append(tryDeletions(view,r.evidence.target));
  if (r.evidence) body.append(saved(r));
  body.append(extra(r));
  dialog.showModal();
  body.scrollTop = 0;
}
