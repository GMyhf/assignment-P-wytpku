import { frame } from './replay.mjs';

export function signed(x) {
  return x > 0 ? '+' + x : String(x);
}

export function describeSide(side) {
  const action = side.hit ? '中' : side.evicted === null ? '缺' : '缺−' + side.evicted;
  return `${action} [${side.queue.join(' ')}] (${side.faults})`;
}

export function* formatSteps(log) {
  yield '步\t原位\t页\t小队列（旧→新）\t大队列（旧→新）\tΔ';
  for (let i = 1; i <= log.trace.ids.length; ++i) {
    const { original, page, small, large, delta } = frame(log, i);
    yield [i, original, page, describeSide(small), describeSide(large), signed(delta)].join('\t');
  }
}

export function summary(result) {
  const { original, maximum, fifo, pairs, a, b, delta } = result;
  return {
    length: original.trace.ids.length,
    unique: original.trace.labels.length,
    maximum, fifo, pairs, a, b, delta,
    bound: result.bound, explanation: result.explanation,
    firstSplit: original.firstSplit,
    firstGain: original.firstGain,
    firstCross: original.firstCross,
  };
}

export function* formatResult(result, steps = false) {
  const { length, unique, maximum, fifo, pairs, a, b, delta, firstSplit, firstGain, firstCross } = summary(result);
  yield `原记录 ${length} 次访问，${unique} 个不同页。冷启动，全相联，等长页。`;
  yield `FIFO 缺页（容量 1…${maximum}） ${fifo.join(' ')}`;
  const matches = pairs.map((p) => `${p.a}→${p.b}(+${p.delta})`);
  yield matches.length ? '扩容异常 ' + matches.join('、') : '扫描范围内无总缺页数上升的容量对。';
  yield `选定 ${a}→${b} 框，缺页 ${fifo[a-1]}→${fifo[b-1]}，Δ（大容量缺页 − 小容量缺页）= ${signed(delta)}。`;
  if (firstSplit) yield `首次命中结果不同在第 ${firstSplit} 步。`;
  if (firstGain) yield `首次仅大容量缺页在第 ${firstGain} 步。`;
  if (firstCross) {
    yield `第 ${firstCross} 步累计差首次为正。` +
      (delta <= 0 ? '结束时已恢复，选定容量对没有总量异常。' : '');
  }
  const { gains, losses, crossing } = result.explanation;
  yield `仅大容量缺页 ${gains} 次，仅小容量缺页 ${losses} 次。`;
  if (crossing) {
    yield `页 ${crossing.page} 在第 ${crossing.eviction} 步离开大队列，第 ${crossing.revisit} 步仍在小队列。`;
  }
  if (result.bound === null) yield '所选容量在此模型中不可能出现扩容异常。';
  else yield `该容量对在任意冷启动记录中至少需要 ${result.bound} 次访问才可能出现异常。`;
  if (steps) {
    yield '原记录逐步回放（中为命中，缺−x 为缺页且淘汰 x，括号内为累计缺页）';
    yield* formatSteps(result.original);
  }
}
