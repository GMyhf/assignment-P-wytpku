// Each record represents a contiguous block of <=100,000 systematic ranks.
// Prefixes distinguish results on identical inputs with different objectives.
const fields = [
  'bound','exact','single','partial','greedyOptimal','answerOptimal','shorter','saved',
  'maxOps','hardCase','maxGain','gainCase','optimum','sumOps','sumReferences',
  'unresolvedCase','suboptimalCase',
  'sumGreedy','sumAnswer','intervalRaised','intervalCloses','directSearches','directOps',
];
const base = ['a','b','n','total','offset','count','stride'];
const extra = [
  'changedEvent','changedPage','strictCost','totalCost','maxCost','costCase',
  'switchAtSameOptimum','loadsDiffer',
];
export const fixedName = (s) => 'fixed' + s[0].toUpperCase() + s.slice(1);
export const header = [...base,...fields,...fields.map(fixedName),...extra].join(',');

export function parseHistogram(text, n, count) {
  const result = new Map();
  let sum = 0, previous = 0;
  for (const item of text.split('|')) {
    if (!/^\d+=\d+$/.test(item)) throw new Error('invalid histogram');
    const [size, cases] = item.split('=').map(Number);
    if (size <= previous || size > n || cases < 1) throw new Error('invalid bin');
    result.set(size,cases);
    previous = size;
    sum += cases;
  }
  if (sum !== count) throw new Error('incomplete histogram');
  return result;
}

export function readRows(csv, a, b, n, total, count) {
  const [fieldsLine, ...lines] = csv.trim().split(/\r?\n/);
  if (fieldsLine !== header) throw new Error('incompatible census schema');
  const stride = Math.floor(total/count);
  let done = 0;
  const rows = [];
  const names = header.split(',');
  for (const line of lines) {
    const entries = line.split(',');
    const row = {};
    function bad() { throw new Error('invalid batch row: ' + line); }
    if (entries.length !== names.length) bad();
    names.forEach((key, i) => {
      const value = entries[i];
      if (/Case$/.test(key)) {
        if (value && (value.length !== n || !/^[a-t]+$/.test(value))) bad();
        row[key] = value;
      } else if (/optimum$/i.test(key) && key !== 'switchAtSameOptimum') {
        row[key] = parseHistogram(value,n,row.count);
      } else {
        if (!/^\d+$/.test(value) || !Number.isSafeInteger(+value)) bad();
        row[key] = +value;
      }
    });
    if (row.a !== a || row.b !== b || row.n !== n || row.total !== total ||
        row.offset !== Math.floor(stride/2) + done*stride || row.stride !== stride ||
        row.count !== Math.min(100_000,count-done)) bad();
    const size = row.count;
    function check(value) {
      if (value('bound')+value('exact')+value('single')+value('partial') !== size ||
          value('greedyOptimal') > value('answerOptimal') || value('answerOptimal') > size ||
          value('bound')+value('exact') > value('answerOptimal') ||
          value('greedyOptimal') + value('shorter') > size ||
          value('shorter') > value('saved') || value('saved') > n*value('shorter') ||
          value('maxOps') > value('sumOps') || value('maxGain') > value('saved') ||
          Boolean(value('hardCase')) !== Boolean(value('maxOps')) ||
          Boolean(value('gainCase')) !== Boolean(value('maxGain')) ||
          Boolean(value('unresolvedCase')) !== Boolean(value('single')+value('partial')) ||
          Boolean(value('suboptimalCase')) !== (value('answerOptimal') < size)) bad();
      let sum = 0;
      for (const [k,v] of value('optimum')) sum += k*v;
      for (const [len,optimal] of [['sumGreedy','greedyOptimal'],['sumAnswer','answerOptimal']]) {
        const misses = size - value(optimal);
        if (value(len) < sum+misses || value(len) > Math.min(n*size,sum+n*misses)) bad();
      }
      if (value('sumGreedy') - value('sumAnswer') !== value('saved') ||
          value('intervalRaised') > size || value('intervalCloses') > value('intervalRaised') ||
          value('intervalCloses') > value('exact') || value('directSearches') > size ||
          value('directSearches') > value('directOps') || value('directOps') > value('sumOps') ||
          Boolean(value('directOps')) !== Boolean(value('directSearches')) ||
          value('maxOps') > 250000 || value('sumOps') > size*value('maxOps') ||
          value('sumReferences') > size*2000000) bad();
      return sum;
    }
    const free = check((k) => row[k]);
    const fixed = check((k) => row[fixedName(k)]);
    if (row.changedPage > row.changedEvent || row.changedEvent > size || row.strictCost > size ||
        row.switchAtSameOptimum > row.changedEvent || row.changedEvent-row.switchAtSameOptimum > row.strictCost ||
        row.loadsDiffer > size || row.totalCost !== fixed-free || row.strictCost > row.totalCost ||
        row.totalCost > row.maxCost*row.strictCost || Boolean(row.costCase) !== Boolean(row.maxCost)) bad();
    rows.push(row);
    done += size;
  }
  if (done !== count) throw new Error(`incomplete output ${a}-${b}-${n}`);
  return rows;
}
