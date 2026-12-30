// Optional development checks. The shipped HTML never loads Playwright or Node.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { checkAlignment } from './browser-alignment.mjs';
import { checkImports } from './browser-imports.mjs';
import { checkHistory } from './browser-history.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = fileURLToPath(new URL('../',import.meta.url));
const file = new URL('../CacheScope.html',import.meta.url).href;
const shotDir = join(root,'build','screens');
const capture = process.argv.includes('--screenshots');
const launch = process.env.CACHESCOPE_BROWSER
  ? { executablePath: process.env.CACHESCOPE_BROWSER } : { channel: 'chrome' };
const browser = await chromium.launch({ ...launch, headless: true });
const context = await browser.newContext({
  locale: 'zh-CN', offline: true, acceptDownloads: true, reducedMotion: 'reduce',
  viewport: { width: 1440, height: 900 },
});
const page = await context.newPage();
const errors = [];
let workers = 0;
page.setDefaultTimeout(12_000);
page.on('worker', () => { ++workers; });
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));
context.on('request', (req) => {
  if (!/^(file:|blob:|data:)/.test(req.url())) errors.push('external request ' + req.url());
});

const el = (sel) => page.locator(sel);
const text = (sel) => el(sel).innerText();
const click = (sel) => el(sel).click();
const visible = (sel) => el(sel).waitFor({ state: 'visible' });
const done = () => visible('#output');
const size = (width, height) => page.setViewportSize({ width, height });
const input = (name) => join(root, 'examples', name + '.txt');

async function shot(name) {
  if (!capture) return;
  mkdirSync(shotDir, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  // Some panels extend below a laptop viewport. Keep their last row
  // and the complete audit table in the exported teaching images.
  const viewport = page.viewportSize();
  const dialog = await el('dialog[open]').count() > 0;
  if (name === 'audit') await size(viewport.width,1200);
  await page.evaluate(() => new Promise(r => requestAnimationFrame(()=>requestAnimationFrame(r))));
  await page.screenshot({ path: join(shotDir, name+'.png'), fullPage: !dialog, animations: 'disabled' });
  if (name === 'audit') await page.setViewportSize(viewport);
}

async function example(name) {
  await page.selectOption('#sample', name);
  await done();
}

async function chooseStep(step) {
  await el('#goto').fill(String(step));
  await el('#goto').press('Enter');
  assert.equal(await el('#goto').inputValue(),String(step));
}

async function exported(example, ...args) {
  const next = page.waitForEvent('download');
  await click('#export');
  const download = await next;
  const data = readFileSync(await download.path(), 'utf8');
  const cli = execFileSync(process.execPath, [join(root,'cli.mjs'), input(example), '--json', ...args],
    { encoding: 'utf8', maxBuffer: 12_000_000 });
  assert.equal(data,cli);
  await download.delete();
  return JSON.parse(data);
}

async function primary() {
  await page.goto(file);
  await done();
  assert.ok(workers > 0);
  assert.match(await text('#verdict'),/11 次增至 12 次/);
  assert.deepEqual(await el('.stage-data strong').allTextContents(), ['16','15','12']);
  assert.equal(await el('#stage-final').getAttribute('aria-pressed'),'true');
  assert.equal(await text('#play-total'),'总缺页 9 → 10');
  assert.equal(await el('.column').count(),12);
  assert.equal(await el('.column').nth(3).locator('.origin-n').innerText(),'6');
  assert.equal(await text('#left-queue .faults'),'9');
  assert.equal(await text('#right-queue .faults'),'10');
  assert.match(await text('#right-queue .action'),/淘汰 2/);
  await shot('diagnosis');
  assert.equal((await exported('restore')).evidence.status,'bound');
  await click('#takeaway .inline-step');
  assert.equal(await el('#goto').inputValue(),'6');
  assert.equal(await el('.hit').count(),2);
  assert.match(await text('#insight'),/两侧命中 · 页 3.*第 3 步.*小侧又缺 2 次.*大侧又缺 1 次/s);
  await click('#origin-link');
  assert.equal(await el('#goto').inputValue(),'4');
  assert.equal(await el('.miss').count(),2);
  assert.match(await text('#insight'),/首次访问 · 页 3.*原第 3 项.*都已删去/s);
  await click('#insight button');
  assert.equal(await el('#goto').inputValue(),'3');
  assert.equal(await el('#stage-raw').getAttribute('aria-pressed'),'true');
  await click('#stage-final');
  assert.equal(await el('#goto').inputValue(),'12');
  await click('#first');
  await click('#last');
  await click('#left-queue .touched');
  assert.equal(await el('#goto').inputValue(),'7');
  await click('#stage-greedy');
  assert.equal(await el('#goto').inputValue(),'15');
  await click('#inspect');
  assert.equal(await el('.delete-cell').count(),15);
  assert.equal(await el('.delete-cell .positive').count(),0);
  await el('button:has-text("核查 65,536")').click();
  await visible('.audit-result strong');
  assert.match(await text('.audit-result'),/最短 12 项，最短解 1 个/);
  assert.match(await text('.audit-result'),/32,768 种中最短 15 项/);
  assert.match(await text('.highlight'),/原第 6 项/);
  await shot('audit');
  await click('button:has-text("按证据")');
  assert.equal(await text('#manual-result'),'12 项 · 缺页 9 → 10 · Δ +1');
  await click('.map-cell.recovered');
  assert.doesNotMatch(await text('#manual-result'),/Δ \+/);
  await page.keyboard.press('Escape');
  await example('trap');
  await click('#inspect');
  await el('.map-cell').nth(0).click();
  assert.doesNotMatch(await text('#manual-result'),/Δ \+/);
  await el('.map-cell').nth(7).click();
  assert.match(await text('#manual-result'),/^13 项 .*Δ \+1$/);
  await click('#comparison .close');
  console.log('PASS cold starts, original indices, manual selection, tiny independent audit and JSON');
}

async function replay() {
  await example('classic');
  assert.equal(await el('#stages').isVisible(),false);
  await click('#first');
  assert.equal(await el('#prev').isDisabled(),true);
  assert.match(await text('#insight'),/首次访问 · 页 1.*两侧都要装入/s);
  await page.keyboard.press('ArrowRight');
  assert.equal(await el('#goto').inputValue(),'2');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await el('#goto').inputValue(),'1');
  await click('#next');
  await click('#play');
  await page.waitForFunction(() => Number(document.getElementById('goto').value) > 2);
  await click('#play');
  assert.equal(await el('#play').getAttribute('aria-label'),'播放');
  for (const [i,t] of [5,8,12].entries()) {
    await el('.milestone').nth(i).click();
    assert.equal(await el('#goto').inputValue(),String(t));
    const reason = await text('#insight');
    if (t === 5) assert.match(reason,/首次分岔 · 页 1.*第 1 步.*第 4 步.*大侧又缺 3 次/s);
    if (t === 8) {
      assert.match(reason,/首次仅大侧缺页 · 页 1.*第 5 步.*第 1 步.*第 7 步.*大侧命中不调序/s);
      await shot('split');
      await el('#insight button').last().click();
      assert.equal(await el('#goto').inputValue(),'7');
      assert.match(await text('#right-queue .action'),/淘汰 1/);
    }
    if (t === 12) assert.match(reason,/首次反超 · 页 5.*第 7 步.*第 11 步.*本步仅大侧缺页/s);
  }
  await chooseStep(11);
  assert.match(await text('#right-queue .action'),/淘汰 5/);
  await click('#next');
  assert.equal(await el('#next').isDisabled(),true);
  assert.match(await text('#lru-line'),/重用距离 4/);
  await click('#lru-line');
  await click('#lru-note .inline-step');
  assert.equal(await el('#goto').inputValue(),'7');
  await click('#lru-line');
  await example('tie');
  assert.match(await text('#takeaway'),/曾经反超/);
  assert.match(await text('#delta'),/\+1/);
  await click('#last');
  assert.equal(await text('#delta'),'累计 Δ 0');
  assert.match(await text('#insight'),/累计追平 · 页 2.*第 6 步.*第 9 步.*第 11 步/s);
  assert.equal((await exported('tie')).evidence,null);
  await example('two-turns');
  assert.match(await text('#takeaway'),/排除所有短于 16 项/);
  await click('#inspect');
  await el('summary:has-text("关键事件")').click();
  assert.match(await text('#comparison-body'),/第 14 步/);
  await click('#comparison .close');
  console.log('PASS play, single step, keyboard, eviction, LRU history, tie and later crossing');
}

async function matrix() {
  await example('matrix');
  const r = await exported('matrix','--max','24');
  assert.equal(r.delta,75);
  assert.equal(r.evidence.positions.length,50);
  assert.deepEqual(r.evidence.event,{page:1,smallLoad:128,largeLoad:128,eviction:242,revisit:243});
  assert.equal(r.evidence.positions.at(-1),243);
  assert.equal(await text('#operation'),'读 A[0,10]');
  await click('#stage-raw');
  assert.equal(await el('#goto').inputValue(),'433');
  assert.equal(await text('#operation'),'读 B[12,11]');
  await shot('matrix');
  await click('#switch-goal');
  await done();
  const fixed = await exported('matrix','--max','24','--keep-crossing');
  assert.deepEqual(fixed.evidence.event,{page:69,smallLoad:322,largeLoad:322,eviction:421,revisit:433});
  assert.equal(fixed.evidence.positions.at(-1),433);
  assert.equal(fixed.evidence.positions.length,50);
  assert.equal(await text('#operation'),'读 B[12,11]');
  await click('#switch-goal');
  await done();
  await click('#stage-raw');
  await click('#expand-queues');
  assert.equal(await el('#right-queue .slot').count(),23);
  assert.equal(await el('#left-queue .slot').count(),22);
  await click('#expand-queues');
  await page.selectOption('#order','jik');
  await done();
  assert.equal(await el('#mode').inputValue(),'pair');
  assert.match(await text('#verdict'),/3,978 次/);
  await el('#dimension').fill('37');
  await click('#run');
  assert.match(await text('#error'),/36/);
  await el('#dimension').fill('12');
  await page.selectOption('#mode','auto');
  await done();
  await page.selectOption('#order','ijk');
  await done();
  await page.selectOption('#mode','auto');
  await done();
  assert.match(await text('#verdict'),/16 → 17 框/);
  await page.selectOption('#pair-list','0');
  await done();
  assert.match(await text('#verdict'),/15 → 17 框/);
  console.log('PASS 11,988 accesses, equal JSON/CLI mapping, matrix order, expanded queues and nonadjacent pair');
}

async function fixedCrossing() {
  await example('crossing');
  assert.match(await text('#event-text'),/第 18 项.*页 6.*第 16 项.*页 5/);
  await click('#switch-goal');
  await done();
  assert.match(await text('#takeaway'),/15 项已证最短/);
  assert.match(await text('#event-text'),/自由复现为 12 项/);
  assert.equal(await el('#stage-final .stage-description').innerText(),'条件下最短');
  const data = await exported('crossing','--keep-crossing');
  assert.equal(data.goal,'crossing');
  assert.equal(data.evidence.positions.length,15);
  await shot('crossing');
  await click('#inspect');
  assert.match(await text('#manual-result'),/保留原反超/);
  await el('button:has-text("核查 262,144")').click();
  await visible('.audit-result strong');
  assert.match(await text('.audit-result'),/最短 15 项，最短解 2 个/);
  await click('#comparison .close');
  await click('#switch-goal');
  await done();
  assert.equal(await el('#stage-final strong').innerText(),'12');
  console.log('PASS switch to same crossing and back, including a provably necessary extra three steps');
}

async function compare() {
  await click('#compare-goals');
  await visible('#dual-note');
  assert.equal(await text('#export-label'),'导出比较 JSON');
  assert.equal(await el('#stage-fixed').getAttribute('aria-pressed'),'true');
}

async function goalReplay() {
  await example('crossing');
  await click('#stage-greedy');
  await chooseStep(8);
  await compare();
  assert.deepEqual(await el('.stage-data strong').allTextContents(),['18','12','15']);
  assert.match(await text('#goal-message'),/恰好多留 3 项/);
  assert.match(await text('#goal-events'),/16 项.*页 5.*18 项.*页 6/);
  await shot('two-goals');
  const pair = await exported('crossing','--compare');
  assert.deepEqual(pair.comparison.final.extra,[3,3]);
  for (const [name,k] of [['free','bestFree'],['fixed','bestFixed']]) {
    await click('#stage-'+name);
    const data = pair.comparison[k];
    assert.equal(await text('#page'),String(data.event.page));
    assert.equal(await text('#play-total'),`总缺页 ${data.small} → ${data.large}`);
    assert.deepEqual((await el('.origin-n').allTextContents()).map(Number),data.positions);
    await chooseStep(7);
    await click('#origin-link');
    assert.equal(await el('#goto').inputValue(),String(data.positions[6]));
    await click('#origin-link');
    assert.equal(await el('#stage-'+name).getAttribute('aria-pressed'),'true');
    assert.equal(await el('#goto').inputValue(),'7');
  }
  const count = workers;
  await click('#return-single');
  assert.equal(await el('#stage-greedy').getAttribute('aria-pressed'),'true');
  assert.equal(await el('#goto').inputValue(),'8');
  assert.equal(await text('#export-label'),'导出 JSON');
  await exported('crossing');
  await compare();
  assert.equal(workers,count);
  await click('#return-single');
  await click('#switch-goal');
  await done();
  await compare();
  await exported('crossing','--compare');
  await click('#return-single');
  await exported('crossing','--keep-crossing');

  await example('transpose');
  await compare();
  const tile = await exported('transpose','--max','32','--compare');
  assert.deepEqual(tile.comparison.final.extra,[11,11]);
  assert.equal(await text('#operation'),'写 B[7,56]');
  assert.match(await text('#goal-message'),/恰好多留 11 项/);
  await shot('transpose');
  await click('#goal-details summary');
  assert.match(await text('#goal-methods'),/固定目标下界 55 项/);
  await el('#goal-methods .inline-step').nth(0).click();
  assert.equal(await el('#goto').inputValue(),'1456');
  assert.equal(await text('#operation'),'写 B[7,54]');
  await click('#stage-free');
  assert.equal(await text('#operation'),'写 B[1,19]');
  assert.equal(await el('#goto').inputValue(),'44');

  await example('matrix');
  await compare();
  assert.equal(await text('#operation'),'读 B[12,11]');
  assert.match(await text('#goal-message'),/最短长度相同/);
  await click('#stage-free');
  assert.equal(await text('#operation'),'读 A[0,10]');
  await click('#origin-link');
  assert.equal(await el('#goto').inputValue(),'243');
  await click('#origin-link');
  assert.equal(await el('#stage-free').getAttribute('aria-pressed'),'true');
  await exported('matrix','--max','24','--compare');

  await example('joint');
  assert.match(await text('#takeaway'),/已关闭精确搜索/);
  await compare();
  await click('#goal-details summary');
  assert.match(await text('#goal-methods'),/主动删掉原第 1、6 项，另跳过 1 项双命中/);
  const joint = await exported('joint','--search','0','--compare');
  assert.deepEqual(joint.comparison.local.cuts,[[1,6]]);
  assert.deepEqual(await el('.stage-data strong').allTextContents(),['15','12','12']);
  await example('budget');
  assert.match(await text('#takeaway'),/144～145/);
  await compare();
  assert.deepEqual(await el('.stage-data strong').allTextContents(),['152','144','144']);
  await exported('budget','--pair','48','70','--compare');
  await example('tie');
  assert.ok(await el('#compare-goals').isHidden());
  await example('classic');
  await compare();
  assert.deepEqual(await el('.stage-data strong').allTextContents(),['12','12','12']);
  await click('#return-single');
  assert.ok(await el('#stages').isHidden());
  assert.ok(await el('#origin-link').isHidden());
  console.log('PASS goal-specific cold replays, preserved source jumps, cached return, joint deletions and CLI exports');
}

async function goalCutoffs() {
  await example('crossing');
  await click('#options');
  await el('#search').fill('0');
  await el('#limit').fill('17');
  await click('#run');
  await done();
  await compare();
  assert.match(await text('#goal-message'),/0～3 项，差值未定/);
  assert.deepEqual(await el('.stage-data strong').allTextContents(),['18','15','15']);
  assert.match(await text('#stage-fixed'),/12～15/);
  await exported('crossing','--compare','--search','0','--limit','17');
  await el('#limit').fill('0');
  assert.equal(await el('#output').isHidden(),true);
  assert.equal(await el('#export').isDisabled(),true);
  await click('#run');
  await done();
  await compare();
  await exported('crossing','--compare','--search','0','--limit','0');
  await click('#options');

  await example('matrix');
  await page.evaluate(() => {
    document.getElementById('compare-goals').click();
    document.getElementById('return-single').click();
  });
  assert.ok(await el('#single-note').isVisible());
  await exported('matrix','--max','24');
  await page.evaluate(() => {
    document.getElementById('compare-goals').click();
    const trace = document.getElementById('trace');
    trace.value = '1 0 1 2 3';
    trace.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert.ok(await el('#output').isHidden());
  await click('#run');
  await done();
  assert.match(await text('#meta'),/5 次访问/);
  assert.ok(await el('#dual-note').isHidden());
  assert.ok(await el('#compare-goals').isHidden());
  console.log('PASS equal upper bounds with unknown cost, zero budgets and same-turn cancellation and edits');
}

async function budgets() {
  await example('budget');
  assert.match(await text('#takeaway'),/144～145/);
  assert.equal((await exported('budget','--pair','48','70')).evidence.status,'single');
  await click('#options');
  await el('#search').fill('2000000');
  await click('#run');
  await done();
  assert.equal((await exported('budget','--pair','48','70','--search','2000000')).evidence.status,'bound');
  await example('restore');
  await el('#limit').fill('0');
  await el('#search').fill('0');
  await click('#run');
  await done();
  assert.match(await text('#takeaway'),/单删未查完/);
  assert.equal((await exported('restore','--search','0','--limit','0')).evidence.status,'partial');
  await el('#search').fill('2000001');
  await click('#run');
  assert.match(await text('#error'),/搜索预算/);
  await click('#defaults');
  await click('#options');
  console.log('PASS budget exhaustion, partial proof, independent JSON equality and retry');
}


async function editing() {
  await el('#trace').fill('1, ,2');
  assert.ok(await el('#output').isHidden());
  assert.ok(await el('#export').isDisabled());
  await click('#run');
  await visible('#error');
  assert.match(await text('#error'),/第 2 项/);
  await el('#trace').fill('1 -3');
  await el('#trace').press('Control+Enter');
  await visible('#error');
  assert.match(await text('#error'),/非负/);
  await el('#trace').fill('0');
  await page.selectOption('#mode','pair');
  await el('#large').fill('129');
  await click('#run');
  assert.match(await text('#error'),/容量/);
  await page.selectOption('#mode','auto');
  await done();
  assert.ok(await el('#play').isDisabled());
  assert.match(await text('#verdict'),/均为 1 次/);

  await el('#pick').setInputFiles({ name: 'invalid.txt', mimeType: 'text/plain',buffer:Buffer.from([255]) });
  await visible('#error');
  assert.match(await text('#error'),/UTF-8/);
  for (let i = 0; i < 2; ++i) {
    await el('#pick').setInputFiles(input('matrix'));
    await done();
    assert.equal((await exported('matrix','--max','32')).delta,75);
  }

  // Deliberately place two actions in one event loop turn. A task that was
  // cancelled or invalidated must never repopulate a fresh form.
  await page.evaluate(() => {
    const run = document.getElementById('run');
    run.click(); run.click();
  });
  assert.match(await text('#pending'), /取消/);
  await page.evaluate(() => {
    const trace = document.getElementById('trace');
    document.getElementById('run').click();
    trace.value = '0,4294967295，00\n0 7';
    trace.dispatchEvent(new Event('input', { bubbles:true }));
  });
  assert.ok(await el('#export').isDisabled());
  await click('#run');
  await done();
  assert.match(await text('#meta'),/5 次访问 · 3 种页/);
  await el('#maximum').fill('128');
  await el('#pick').setInputFiles({ name: 'max.txt', mimeType:'text/plain',
    buffer: Buffer.from(Array.from({ length:100000 }, (_,i) => 4294967295-i).join(' ')) });
  await done();
  assert.match(await text('#meta'),/100,000 次访问 · 100,000 种页/);
  assert.ok(await el('.column').count() <= 10);
  await chooseStep(100000);
  assert.equal(await text('#page'),'4294867296');
  await el('#trace').fill('1 '.repeat(100001));
  await click('#run');
  await visible('#error');
  assert.match(await text('#error'),/100000/);
  console.log('PASS stale state, malformed inputs, duplicate file imports, cancellation and 100,000 accesses');
}

async function layout() {
  const widths = [320,360,390,530,660,661,768,960,961,1024,1210,1280,1440,1920];
  const reports = [];
  for (const sample of ['restore','budget','matrix','wide','transpose','crossing','joint']) {
    if (sample === 'wide') {
      await page.selectOption('#mode','pair');
      await el('#small').fill('127');
      await el('#large').fill('128');
      await el('#maximum').fill('128');
      await el('#trace').fill(Array.from({length:281},(_,i)=>4294967295 - i).join(' '));
      await click('#run');
      await done();
    } else await example(sample);
    if (['transpose','crossing','joint'].includes(sample)) {
      await compare();
      await click('#goal-details summary');
    }
    for (const w of widths) {
      await size(w, w <= 660 ? 812 : 800);
      const issues = await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const failures = [];
        const visible = (el) => el.getBoundingClientRect().width > 0;
        const tooWide = (el) => el.scrollWidth > el.clientWidth + 1;
        if (document.documentElement.scrollWidth > innerWidth + 1) failures.push('page overflow');
        const test = '.column strong,.column span,.slot,.stage,.controls,.queue-row,.slots,.head-meta,.play-top,'+
          '#goal-methods,#goal-status,#goal-events,.evidence-note,.tools,#event-goal';
        for (const el of document.querySelectorAll(test)) {
          if (visible(el) && tooWide(el)) failures.push('clipped ' + el.className);
        }
        const fields = [...document.querySelectorAll('.source input, .source textarea, .source button, .source select')].filter(visible);
        for (let i = 0; i < fields.length; ++i) {
          const x = fields[i].getBoundingClientRect();
          for (const yEl of fields.slice(0,i)) {
            const y = yEl.getBoundingClientRect();
            if (x.left < y.right-1 && x.right > y.left+1 && x.top < y.bottom-1 && x.bottom > y.top+1) {
              failures.push('overlap ' + fields[i].id + '/' + yEl.id);
            }
          }
        }
        if (innerWidth === 1280 && document.querySelector('#sample').value === 'restore' &&
            document.querySelector('#insight').getBoundingClientRect().bottom > innerHeight) {
          failures.push('key explanation below first viewport');
        }
        return [...new Set(failures)];
      });
      if (issues.length) reports.push({sample, w, issues});
    }
  }
  assert.deepEqual(reports,[]);
  await size(390,844);
  await example('restore');
  await click('#inspect');
  assert.equal(await el('#comparison').evaluate((d) => d.scrollWidth <= d.clientWidth+1),true);
  await click('#comparison .close');
  await size(1440,900);
  console.log(`PASS ${widths.length * 7} layouts including comparisons, long page numbers and 128 frames`);
}

async function fallback() {
  const before = workers;
  await page.addInitScript(() => {
    Object.defineProperty(window, 'Worker', { value: undefined });
  });
  await page.reload();
  await done();
  assert.equal(workers,before);
  assert.equal((await exported('restore')).evidence.pages.length,12);
  await compare();
  await exported('restore','--compare');
  await click('#return-single');
  await click('#inspect');
  await el('button:has-text("核查 65,536")').click();
  await visible('.audit-result strong');
  assert.equal(workers,before);
  console.log('PASS no-worker fallback, zero external requests, zero console errors');
}

try {
  console.log('Offline browser',browser.version(),'Playwright',require('playwright/package.json').version);
  await primary();
  await replay();
  await matrix();
  await fixedCrossing();
  await goalReplay();
  await goalCutoffs();
  await checkAlignment({page,example,compare,done,shot,size,exported});
  await budgets();
  await editing();
  await checkImports({page,example,compare,done,input,shot,exported});
  await checkHistory({page,example,done,shot,size});
  await layout();
  await fallback();
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
