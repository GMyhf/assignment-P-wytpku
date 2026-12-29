import { summary } from '../src/format.mjs';
import { comparisonSummary } from '../src/compare-format.mjs';
import { $, put, show, download } from './helpers.mjs';
import { runTask } from './compute.mjs';
import { connectForm } from './form.mjs';
import { diagnosis, makeViews } from './diagnosis.mjs';
import { renderCurve } from './curve.mjs';
import { playback } from './playback.mjs';
import { openComparison } from './compare.mjs';
import { connectGoals } from './goals.mjs';

function exportButton(r, pair) {
  const label = pair ? '导出比较 JSON' : '导出 JSON';
  put('export-label',label);
  $('export').setAttribute('aria-label',label);
  $('export').title = pair ? '导出两份单独报告和比较结果，含全部页号' : '导出完整页号、贪心下标和证据';
  $('export').disabled = false;
  $('export').onclick = () => {
    const report = pair ? comparisonSummary(pair) : summary(r);
    download(`CacheScope-${r.a}-${r.b}${pair ? '-compare' : ''}.json`,
      JSON.stringify(report,null,2)+'\n','application/json');
  };
}

export function start() {
  const player = playback();
  let cancel = null;
  let disposeGoals = null;
  const form = connectForm({
    onEdit(message) {
      cancel?.();
      disposeGoals?.();
      disposeGoals = null;
      player.clear();
      $('export').disabled = true;
      put('export-label','导出 JSON');
      $('export').setAttribute('aria-label','导出 JSON');
      $('export').title = '运行分析后可导出完整报告';
      $('export').onclick = $('inspect').onclick = null;
      show('output', false);
      show('chart-panel', false);
      show('pending', true);
      put('pending', message);
    },
    onSubmit(text, options, spec, previous) {
      cancel = runTask({ text, options }, ({ error, value: r }) => {
        if (error) return form.fail(error);
        form.complete(r);
        const views = makeViews(r);
        diagnosis(r, views, player.choose, previous);
        $('switch-goal').onclick = () => form.switchGoal(r);
        renderCurve(r, form.compare);
        show('pending', false);
        show('chart-panel', true);
        show('output', true);
        player.load(r, views, spec);
        $('inspect').onclick = () => {
          player.stop();
          openComparison(r, views, player.choose);
        };
        exportButton(r);
        disposeGoals = connectGoals({text,options},r,views,spec,player,pair => exportButton(r,pair));
      });
    },
  });

  $('help').onclick = () => {
    player.stop();
    $('guide').showModal();
  };
  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.querySelector('.close').onclick = () => dialog.close();
    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right ||
          event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    });
  }
  form.load('restore');
}
