// Small offline build for this repository's named imports & declarations.
// Fail on unsupported syntax. No transpiler, network access or browser eval.
import { readFileSync, writeFileSync } from 'node:fs';
import { posix } from 'node:path';
import { Script } from 'node:vm';

const root = new URL('../', import.meta.url);
const read = (file) => readFileSync(new URL(file, root), 'utf8');
const built = new Set();
const visiting = new Set();
const parts = [];

function include(file) {
  if (built.has(file)) return;
  if (visiting.has(file)) throw new Error('Circular dependency in ' + file);
  if (!/^(web|src)\/[-\w]+\.mjs$/.test(file)) throw new Error('Unexpected module ' + file);
  visiting.add(file);
  const names = [];
  const code = read(file)
    .replace(/^import \{ ([$\w, ]+) \} from '([^']+)';$/gm, (_, ids, path) => {
      const dep = posix.join(posix.dirname(file), path);
      include(dep);
      return `const { ${ids} } = modules['${dep}'];`;
    })
    .replace(/^export (function\*?|const|class) ([$\w]+)/gm, (_, kind, name) => {
      names.push(name);
      return kind + ' ' + name;
    });
  if (/^\s*(?:export|import)\b/m.test(code)) throw new Error('Unsupported syntax in ' + file);
  parts.push(`modules['${file}'] = (() => {\n${code}return { ${names.join(', ')} };\n})();`);
  visiting.delete(file);
  built.add(file);
}

include('web/start.mjs');
const script = `(() => {\n'use strict';\nconst modules = Object.create(null);\n${parts.join('\n\n')}\n})();`;
new Script(script); // syntax check only
if (/<\/script/i.test(script)) throw new Error('Unsafe closing tag inside bundle');

const examples = {};
for (const id of ['restore', 'classic', 'trap', 'crossing', 'two-turns', 'tie', 'budget', 'joint', 'transpose']) {
  examples[id] = read(`examples/${id}.txt`).trim();
}
const data = JSON.stringify(examples).replaceAll('<', '\\u003c');
const css = ['web/style.css', 'web/compare.css', 'web/responsive.css',
  'web/goals.css', 'web/alignment.css', 'web/history.css'].map(read).join('\n');
const template = read('web/shell.html');
const html = template
  .replace('/* STYLE */', () => css)
  .replace('/* EXAMPLES */', () => data)
  .replace('/* SCRIPT */', () => script);
const target = 'CacheScope.html';
if (!html.includes(script) || !html.includes(css) || !html.includes(data)) {
  throw new Error('Template marker missing');
}
if (process.argv[2] === '--check') {
  if (html !== read(target)) throw new Error('页面已过期，请运行 node tools/pack.mjs 重新生成。');
} else {
  writeFileSync(new URL(target, root), html);
}
console.log(`${target} · ${built.size} modules · ${Buffer.byteLength(html)} bytes`);
