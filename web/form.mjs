import { $, show, put, readInt, number } from './helpers.mjs';
import { MAX_CHARS, utf8Reader, validateRange } from '../src/input.mjs';
import { DEFAULT_REPLAY_LIMIT, MAX_REPLAY_LIMIT } from '../src/reduce.mjs';
import { DEFAULT_SEARCH_LIMIT, MAX_SEARCH_LIMIT } from '../src/search.mjs';
import { matrixText } from '../src/matrix.mjs';

export function connectForm({ onSubmit, onEdit }) {
  const samples = JSON.parse($('examples').textContent);
  // A preset can pin 48→70 or disable search. Only a user selection
  // should carry those special values over to an unrelated personal log.
  const edited = new Set();
  let generation = 0;
  let busy = false;

  function markBusy(running) {
    busy = running;
    put('run-label', running ? '取消计算' : '分析记录');
    $('run').classList.toggle('cancel', running);
    $('workspace').setAttribute('aria-busy', String(running));
  }

  function invalidate(message = '输入已改变，请重新分析记录。') {
    ++generation; // Ignore a file that finishes loading after the next edit.
    markBusy(false);
    show('error', false);
    put('trace-size', '');
    onEdit(message);
  }

  function fail(message) {
    invalidate('请修正输入后重新分析。');
    show('error', true);
    put('error', message);
  }

  function showSettings(open) {
    show('budgets', open);
    $('options').setAttribute('aria-expanded', String(open));
  }

  function budget(id, label, maximum) {
    const value = readInt(id);
    if (value >= 0 && value <= maximum) return value;
    showSettings(true);
    $(id).focus();
    $(id).select();
    throw new Error(`${label}预算应为 0 至 ${maximum} 的整数。`);
  }

  function options() {
    const maximum = readInt('maximum');
    const pair = $('mode').value === 'pair' ? [readInt('small'), readInt('large')] : null;
    validateRange(maximum, pair);
    const limit = budget('limit', '删减', MAX_REPLAY_LIMIT);
    const search = budget('search', '搜索', MAX_SEARCH_LIMIT);
    return { maximum, pair, limit, search, keepCrossing: $('keep').checked };
  }

  function run(previous = null) {
    invalidate('正在扫描容量并核验记录…');
    try {
      const name = $('sample').value;
      const spec = name === 'matrix' ? {
        n: readInt('dimension'), page: readInt('elements'), order: $('order').value,
      } : name === 'transpose' ? { order:'tile' } : null;
      if (name === 'matrix') $('trace').value = matrixText(spec);
      const settings = options();
      markBusy(true);
      onSubmit($('trace').value, settings, spec, previous);
    } catch (error) {
      fail(error.message);
    }
  }

  function pairMode(pair) {
    $('mode').value = pair ? 'pair' : 'auto';
    show('manual', Boolean(pair));
    if (pair) {
      $('small').value = pair[0];
      $('large').value = pair[1];
    }
  }

  function compare(a, b) {
    edited.add('pair');
    pairMode([a,b]);
    run();
  }

  function switchGoal(result) {
    $('keep').checked = result.goal !== 'crossing';
    run(result.evidence.positions.length);
  }

  function resetBudgets() {
    $('limit').value = DEFAULT_REPLAY_LIMIT;
    $('search').value = DEFAULT_SEARCH_LIMIT;
  }

  function configure(name, label = '空格、换行或逗号分隔') {
    $('sample').value = name;
    show('matrix-spec', name === 'matrix');
    put('input-name', label);
    $('input-name').title = label;
  }

  function custom(label) {
    configure('custom', label);
    if (!edited.has('pair')) pairMode(null);
    if (!edited.has('maximum') && $('mode').value === 'auto') $('maximum').value = 32;
    if (!edited.has('search')) $('search').value = DEFAULT_SEARCH_LIMIT;
  }

  function load(name) {
    if (name === 'custom') {
      custom();
      invalidate();
      $('trace').focus();
      $('trace').select();
      return;
    }
    edited.clear();
    configure(name, name === 'transpose' ? '59×14 转置 · 每页 20 元素' : undefined);
    $('keep').checked = false;
    resetBudgets();
    if (name === 'joint') $('search').value = 0;
    pairMode(name === 'budget' ? [48,70] : null);
    $('maximum').value = ({matrix:24, transpose:32, budget:70})[name] ?? 8;
    if (name === 'matrix') {
      $('dimension').value = 18;
      $('elements').value = 8;
      $('order').value = 'ijk';
    } else $('trace').value = samples[name];
    $('trace').scrollTop = 0;
    run();
  }

  async function loadFile() {
    const [file] = $('pick').files;
    $('pick').value = '';
    if (!file) return;
    invalidate('正在读取本地文件…');
    const token = generation;
    const rejected = message => fail(`${message} 未导入新文件，输入框保留原内容。`);
    if (file.size > MAX_CHARS * 4 + 3) {
      rejected(`文件太大，请提供最多 ${MAX_CHARS} 字符的 UTF-8 纯文本。`);
      return;
    }
    let bytes;
    try {
      bytes = await file.arrayBuffer();
    } catch {
      if (generation === token) rejected('无法读取文件，请检查它是否仍可打开，再重新选择。');
      return;
    }
    if (generation !== token) return;
    try {
      const decode = utf8Reader();
      $('trace').value = decode(bytes) + decode();
    } catch (error) {
      rejected(error.message);
      return;
    }
    custom(file.name);
    $('trace').scrollTop = 0;
    run();
  }

  $('import').onclick = () => $('pick').click();
  $('pick').onchange = loadFile;
  $('sample').onchange = () => load($('sample').value);
  $('mode').onchange = () => {
    if ($('mode').value === 'pair') edited.add('pair');
    else edited.delete('pair');
    show('manual', $('mode').value === 'pair');
    if ($('mode').value === 'auto') run();
    else invalidate();
  };
  $('trace').oninput = () => {
    custom();
    invalidate();
  };
  $('keep').onchange = () => run();
  for (const id of ['maximum','small','large','limit','search','dimension','elements']) {
    $(id).oninput = () => {
      edited.add(id === 'small' || id === 'large' ? 'pair' : id);
      invalidate();
    };
    $(id).onkeydown = (event) => {
      if (event.key === 'Enter' && !event.isComposing && !event.ctrlKey && !event.metaKey) run();
    };
  }
  $('order').onchange = () => {
    // Keep the comparison pair fixed when changing only the loop order.
    if (!$('output').hidden) pairMode([readInt('small'), readInt('large')]);
    run();
  };
  $('run').onclick = () => busy ? invalidate('已取消计算。可修改输入后重新分析。') : run();
  $('options').onclick = () => showSettings($('budgets').hidden);
  $('defaults').onclick = () => { resetBudgets(); invalidate(); };
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing && (event.metaKey || event.ctrlKey) &&
        !document.querySelector('dialog[open]')) {
      event.preventDefault();
      run();
    }
  });

  function complete(r) {
    markBusy(false);
    $('small').value = r.a;
    $('large').value = r.b;
    put('trace-size', number(r.original.trace.ids.length) + ' 项');
  }

  return { load, compare, fail, complete, switchGoal };
}
