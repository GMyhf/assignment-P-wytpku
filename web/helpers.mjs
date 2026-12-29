export const $ = (id) => document.getElementById(id);

export function node(tag, cls, value) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (value != null) el.textContent = value;
  return el;
}

export function button(label, cls, action, title) {
  const el = node('button', cls, label);
  el.type = 'button';
  if (title) {
    el.title = title;
    el.setAttribute('aria-label', title);
  }
  el.addEventListener('click', action);
  return el;
}

export function show(id, visible) {
  $(id).hidden = !visible;
}

export function put(id, value) {
  $(id).textContent = value;
}

export function number(value) {
  return value.toLocaleString('en-US');
}

export function download(name, content, type) {
  const a = node('a');
  const url = URL.createObjectURL(new Blob([content], { type }));
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function readInt(id) {
  const raw = $(id).value.trim();
  return /^\d+$/.test(raw) ? Number(raw) : NaN;
}

export function origin(log, step) {
  return log.trace.positions ? log.trace.positions[step - 1] + 1 : step;
}

export function label(log, step) {
  return log.trace.labels[log.trace.ids[step - 1]];
}

export function kind(status) {
  if (status === 'bound' || status === 'exact') return '已证最短';
  if (status === 'single') return '单删不可约';
  return '已验有效';
}

export function shape(svg, type, attributes, text) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', type);
  for (const [key,value] of Object.entries(attributes)) el.setAttribute(key, String(value));
  if (text != null) el.textContent = text;
  svg.append(el);
  return el;
}
