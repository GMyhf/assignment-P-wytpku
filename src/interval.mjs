// Keep the m greatest right endpoints seen in a sweep. The root is
// their minimum, so it limits the common intersection with the current
// left endpoint. See docs/interval.md.
function keepLargest(heap, m, right) {
  if (heap.length < m) {
    let i = heap.length;
    while (i) {
      const parent = (i-1) >>> 1;
      if (heap[parent] <= right) break;
      heap[i] = heap[parent];
      i = parent;
    }
    heap[i] = right;
  } else if (right > heap[0]) {
    let i = 0;
    while (2*i+1 < m) {
      let child = 2*i+1;
      if (child+1 < m && heap[child+1] < heap[child]) ++child;
      if (heap[child] >= right) break;
      heap[i] = heap[child];
      i = child;
    }
    heap[i] = right;
  }
}

// In some positive prefix, m distinct paired pages each require a+2
// selected positions BEFORE the same load t. Their original intervals
// cannot overlap by more than the best m-way intersection D. Therefore
// at least 2(a+2)-D positions precede t. Count b+2 from t onwards.
// Return null when this cannot improve an existing bound.
export function intervalFloor(ids, length, a, b, known) {
  const m = b-a+1, threshold = 2*a+b+6 - known;
  if (threshold <= 0) return null;

  // An optimal replay takes at most one visit per equal run. Here we
  // only count runs, never replace a prescribed original position.
  const lists = new Map();
  let n = 0, prior;
  for (let i = 0; i < length; ++i) {
    const p = ids[i];
    if (p === prior) continue;
    if (!lists.has(p)) lists.set(p,[]);
    lists.get(p).push(n++);
    prior = p;
  }
  // The final run cannot contain a paired gain before the unpaired one.
  if (n) lists.get(prior).pop();

  const heap = [];
  let overlap = 0;
  // Map iteration is in order of first appearance, hence increasing left.
  for (const visits of lists.values()) {
    if (visits.length < 3) continue;
    const left = visits[0], gain = visits.at(-1);
    if (gain-left < b+2) continue;
    // At least b+2 items after the small-only fault, with t strictly
    // between this fault and the matching large-only fault.
    const latest = Math.min(n-b-3,gain-2);
    let j = visits.length-2;
    while (j > 0 && visits[j] > latest) --j;
    const right = visits[j];
    if (right-left < a+1) continue;
    keepLargest(heap,m,right);
    if (heap.length === m) {
      overlap = Math.max(overlap,heap[0]-left+1);
      if (overlap >= threshold) return null;
    }
  }
  if (heap.length < m) throw new Error('配对页数量与已验证的正差前缀冲突。');
  return { lower:2*a+b+6-overlap, overlap };
}
