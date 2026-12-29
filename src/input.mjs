// Keep the original numeric page names for display. Algorithms use 0..u-1.
export const MAX_LENGTH = 100_000;
export const MAX_CHARS = 2_000_000;
export const MAX_CAPACITY = 128;
export const MAX_PAGE = 4_294_967_295;

// Both front ends enforce the decoded length before a textarea can
// normalize CRLF. Keep a BOM as whitespace, as for pasted input.
export function utf8Reader() {
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  let length = 0;
  return function decode(bytes) {
    let value;
    try {
      value = decoder.decode(bytes, { stream: bytes !== undefined });
    } catch {
      throw new SyntaxError('无法解码，请将页号文件保存为 UTF-8 纯文本。');
    }
    length += value.length;
    if (length > MAX_CHARS) throw new RangeError(`文本太长，请缩短至 ${MAX_CHARS} 个字符以内。`);
    return value;
  };
}

export function encode(pages) {
  if (!pages.length || pages.length > MAX_LENGTH) {
    throw new RangeError('请提供 1 至 ' + MAX_LENGTH + ' 次访问。');
  }

  const code = new Map();
  const labels = [];
  const ids = new Uint32Array(pages.length);
  for (let i = 0; i < pages.length; ++i) {
    const page = pages[i];
    if (!Number.isInteger(page) || page < 0 || page > MAX_PAGE) {
      throw new RangeError('第 ' + (i + 1) + ' 项超出范围，请使用 0 至 ' + MAX_PAGE + ' 的整数。');
    }
    if (!code.has(page)) {
      code.set(page, labels.length);
      labels.push(page);
    }
    ids[i] = code.get(page);
  }
  return { ids, labels };
}

export function parseTrace(text) {
  if (typeof text !== 'string') throw new TypeError('请粘贴纯文本页号。');
  if (text.length > MAX_CHARS) {
    throw new RangeError('文本太长，请将输入缩短至 ' + MAX_CHARS + ' 个字符以内。');
  }

  // A comma requires a page on either side. Spaces and line breaks may repeat.
  const pages = [];
  let comma = false;
  for (const match of text.matchAll(/[，,]|[^\s，,]+/gu)) {
    const token = match[0];
    if (token === ',' || token === '，') {
      if (!pages.length || comma) {
        throw new SyntaxError('第 ' + (pages.length + 1) + ' 项为空，请移除多余逗号或补上页号。');
      }
      comma = true;
      continue;
    }
    if (!/^[0-9]+$/.test(token)) {
      const sample = token.length > 24 ? token.slice(0, 24) + '…' : token;
      throw new SyntaxError('第 ' + (pages.length + 1) + ' 项“' + sample +
        '”无效。请用空格、换行或逗号分隔非负十进制整数。');
    }
    if (pages.length === MAX_LENGTH) {
      throw new RangeError('访问次数超过 ' + MAX_LENGTH + '，请分段分析。');
    }
    pages.push(Number(token));
    comma = false;
  }
  if (comma) throw new SyntaxError('最后一个逗号后缺少页号，请补上或删去逗号。');
  if (!pages.length) throw new SyntaxError('请输入访问序列，例如 1 2 3 1。');
  return encode(pages);
}

export function validateRange(maximum, pair) {
  if (!Number.isInteger(maximum) || maximum < 2 || maximum > MAX_CAPACITY) {
    throw new RangeError('扫描上限应为 2 至 ' + MAX_CAPACITY + ' 的整数。');
  }
  if (pair == null) return;
  if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(Number.isInteger) ||
      pair[0] < 1 || pair[0] >= pair[1] || pair[1] > maximum) {
    throw new RangeError('容量须为整数且 1 ≤ 小容量 < 大容量 ≤ 扫描上限 ' + maximum + '。');
  }
}

// Inside algorithms positions are zero based, increasing and refer to the input.
export function subsequence(trace, positions) {
  const ids = new Uint32Array(positions.length);
  let last = -1;
  for (let j = 0; j < positions.length; ++j) {
    const p = positions[j];
    if (!Number.isInteger(p) || p <= last || p >= trace.ids.length) {
      throw new RangeError('证据下标必须严格递增且不超出原序列。');
    }
    ids[j] = trace.ids[p];
    last = p;
  }
  return { ids, labels: trace.labels, positions };
}
