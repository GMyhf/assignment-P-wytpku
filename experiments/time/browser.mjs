// Exercise the shipped offline bundle. The worker listener just stamps
// message arrival, before the application's onmessage handler runs.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { inputs } from './inputs.mjs';
import { environment, sample, rounds } from './harness.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const config = process.env.CACHESCOPE_BROWSER
  ? {executablePath:process.env.CACHESCOPE_BROWSER} : {channel:'chrome'};
const browser = await chromium.launch({headless:true,...config});
environment({browser:browser.version(),playwright:require('playwright/package.json').version});

try {
  const context = await browser.newContext({
    locale:'zh-CN',offline:true,reducedMotion:'reduce',viewport:{width:1440,height:900},
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('request', req => {
    if (!/^(file|blob|data):/.test(req.url())) errors.push(req.url());
  });
  await page.addInitScript(() => {
    window.Worker = class extends Worker {
      constructor(...args) {
        super(...args);
        this.addEventListener('message', () => { window.arrival = performance.now(); });
      }
    };
  });
  await page.goto(new URL('../../CacheScope.html',import.meta.url).href);
  await page.locator('#output').waitFor({state:'visible'});
  await page.evaluate(() => document.fonts.ready);
  console.log('id,n,k,round,waitMs,layoutMs,jumpMs,historyMs');
  for (const {id,n,k,text,pair,lengths} of inputs(sample)) {
    await page.locator('#trace').fill(text);
    await page.locator('#maximum').fill(String(k));
    for (const round of rounds) {
      const r = await page.evaluate(async () => {
        const el = id => document.getElementById(id);
        const click = id => el(id).click();
        const afterLayout = () => {
          void document.body.offsetHeight;
          return performance.now();
        };
        const settle = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        await settle();
        window.arrival = null;
        let start;
        const end = await new Promise((resolve,reject) => {
          const observer = new MutationObserver(() => {
            if (!el('error').hidden) reject(new Error(el('error').textContent));
            if (el('output').hidden) return;
            const time = afterLayout();
            observer.disconnect();
            clearTimeout(timer);
            resolve(time);
          });
          const timer = setTimeout(() => reject(new Error('analysis timeout')),20000);
          for (const name of ['error','output']) observer.observe(el(name),{attributeFilter:['hidden']});
          start = performance.now();
          click('run');
        });
        const arrival = window.arrival;
        if (!(arrival >= start && end >= arrival)) throw new Error('missing or late Worker event');
        const final = +el('scrub').max;
        const pair = ['left-queue','right-queue'].map(key =>
          parseInt(el(key).querySelector('.capacity').textContent,10));
        click('stage-raw');
        click('first');
        await settle();
        const beginJump = performance.now();
        click('last');
        const jump = afterLayout()-beginJump;
        const step = +el('goto').value;
        await settle();
        const beginPlot = performance.now();
        click('open-history');
        const history = afterLayout()-beginPlot;
        const at = +el('history-step').value;
        const active = el('history').open;
        el('history').close();
        return {times:[arrival-start,end-arrival,jump,history],step,at,active,pair,final};
      });
      assert.deepEqual(errors,[]);
      assert.deepEqual([r.pair,r.final,r.step,r.at,r.active],[pair,lengths[1],n,n,true]);
      console.log([id,n,k,round,...r.times.map(t => t.toFixed(3))].join(','));
    }
  }
} finally {
  await browser.close();
}
