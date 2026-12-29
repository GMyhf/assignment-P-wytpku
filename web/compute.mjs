import { analyze } from '../src/analyze.mjs';
import { compareGoals } from '../src/compare-goals.mjs';
import { auditSubsets } from '../src/subsets.mjs';

export function compute(task) {
  try {
    if (task.type === 'goals') return { value:compareGoals(task.text,task.options) };
    if (task.type === 'audit') {
      const { pages, greedy, a, b, target, positions } = task;
      return { value: {
        full: auditSubsets(pages, a, b, target),
        greedy: greedy ? auditSubsets(greedy, a, b, target, positions) : null,
      } };
    }
    return { value: analyze(task.text, task.options) };
  } catch (error) {
    return { error: error.message };
  }
}

// Every job owns its worker. Editing the input can terminate a long search.
// Some file viewers disable blob workers. There the same code runs locally
// in a later task and remains usable, though a long calculation blocks input.
export function runTask(task, finish) {
  let worker = null, url = null, timer = null, done = false;
  function clean() {
    worker?.terminate();
    worker = null;
    if (url) URL.revokeObjectURL(url);
    url = null;
    clearTimeout(timer);
  }
  function settle(data) {
    if (done) return;
    done = true;
    clean();
    finish(data);
  }
  function fallback() {
    clean();
    if (!done) timer = setTimeout(() => settle(compute(task)), 0);
  }
  try {
    const source = document.getElementById('bundle').textContent;
    url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    worker = new Worker(url);
    worker.onmessage = (event) => settle(event.data);
    worker.onerror = (event) => { event.preventDefault(); fallback(); };
    worker.onmessageerror = fallback;
    worker.postMessage(task);
  } catch {
    fallback();
  }
  return () => { done = true; clean(); };
}
