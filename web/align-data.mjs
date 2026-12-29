// Raw source positions are zero-based. A row uses one-based step numbers
// for all three histories, with zero meaning absent in that subsequence.
export function alignPositions(left, right) {
  const rows = [];
  let i = 0, j = 0;
  while (i < left.length || j < right.length) {
    const x = left[i] ?? Infinity, y = right[j] ?? Infinity;
    rows.push({raw:Math.min(x,y)+1, left:x <= y ? ++i : 0, right:y <= x ? ++j : 0});
  }
  return rows;
}

// Binary search within any of the order-preserving filters.
export function locate(rows,raw) {
  let lo = 0, hi = rows.length;
  while (lo < hi) {
    const mid = Math.floor((lo+hi)/2);
    if (rows[mid].raw < raw) lo = mid+1;
    else hi = mid;
  }
  return rows[lo]?.raw === raw ? lo : -1;
}

export function eventTags(crossing) {
  const tags = new Map();
  if (!crossing) return tags;
  const { smallLoad, largeLoad, eviction, revisit } = crossing;
  if (smallLoad === largeLoad) tags.set(smallLoad,'两侧装入');
  else {
    tags.set(smallLoad,'小侧装入');
    tags.set(largeLoad,'大侧装入');
  }
  tags.set(eviction,'逐出 '+crossing.page);
  tags.set(revisit,'反超');
  return tags;
}

// Reading two prefix differences is enough for a row, even when the
// cumulative delta changed. No queue snapshots are needed for filtering.
export function faultCode(log,t) {
  const miss = side => side.prefix[t] - side.prefix[t-1];
  return 2*miss(log.small)+miss(log.large);
}

export function classify(views) {
  const [raw,left,right] = views;
  const rows = alignPositions(left.positions,right.positions);
  const tags = views.map(v => eventTags(v.explanation.crossing));
  const both = [], different = [], changed = [], event = [];
  for (const r of rows) {
    (r.left && r.right ? both : different).push(r);
    const original = faultCode(raw.log,r.raw);
    if ((r.left && original !== faultCode(left.log,r.left)) ||
        (r.right && original !== faultCode(right.log,r.right))) changed.push(r);
    if (tags[0].has(r.raw) || tags[1].has(r.left) || tags[2].has(r.right)) event.push(r);
  }
  return {rows,both,different,changed,event,tags};
}
