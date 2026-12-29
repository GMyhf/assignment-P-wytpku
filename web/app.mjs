import { summary } from '../src/format.mjs';
import { $, put, show, download } from './helpers.mjs';
import { runTask } from './compute.mjs';
import { connectForm } from './form.mjs';
import { diagnosis, makeViews } from './diagnosis.mjs';
import { renderCurve } from './curve.mjs';
import { playback } from './playback.mjs';
import { openComparison } from './compare.mjs';

export function start() {
  const player = playback();
  let cancel = null;
  const form = connectForm({
    onEdit(message) {
      cancel?.();
      player.clear();
      $('export').disabled = true;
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
        $('export').disabled = false;
        $('export').onclick = () => download(`CacheScope-${r.a}-${r.b}.json`,
          JSON.stringify(summary(r), null, 2) + '\n', 'application/json');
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
