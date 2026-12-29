import assert from 'node:assert/strict';

export async function checkHistory({page, example, done, shot, size}) {
  const el = id => page.locator('#'+id);
  const click = id => el(id).click();
  const text = id => el(id).innerText();
  const step = async expected => assert.equal(await el('history-step').inputValue(),String(expected));
  const open = () => click('open-history');
  const close = async () => {
    await page.keyboard.press('Escape');
    await el('history').waitFor({state:'hidden'});
  };

  await example('matrix');
  await click('stage-raw');
  assert.match(await text('open-history'),/19 段正差/);
  await open();
  assert.match(await text('history-title'),/原始记录/);
  assert.match(await text('history-story'),/7,708.*19.*433.*454.*4,908/);
  await step(433);
  assert.match(await text('run-info'),/持续 21 步.*\+3.*444/);
  await shot('history');
  await click('next-run');
  await step(459);
  await click('prior-run');
  await step(433);
  await click('see-run');
  assert.match(await text('history-range'),/430～456/);
  assert.match(await text('history-hint'),/按步显示/);
  await el('history-extremes').locator('button').last().click();
  await step(444);
  await shot('history-close');
  await click('narrow');
  await click('widen');
  await step(444);
  await click('whole');
  assert.ok(await el('whole').isDisabled());
  await el('history-extremes').locator('button').first().click();
  await step(2998);
  await el('history-story').locator('button').last().click();
  await step(4908);
  assert.match(await text('run-range'),/19 \/ 19/);
  assert.ok(await el('next-run').isDisabled());
  await el('history-step').press('ArrowRight');
  await step(4909);
  await click('back-step');
  await click('history-go');
  assert.equal(await el('goto').inputValue(),'4908');
  assert.equal(await text('delta'),'累计 Δ +1');
  assert.match(await text('insight'),/再次反超 · 页 66.*第 4760 步.*第 4885 步.*第 4871 步/s);
  await el('insight').locator('button').last().click();
  assert.equal(await el('goto').inputValue(),'4871');
  assert.match(await text('insight'),/两侧命中 · 页 66/s);
  await click('stage-final');
  await open();
  await step(50);
  assert.match(await text('history-title'),/保留证据/);
  assert.match(await text('history-readout'),/原第 243 项/);
  assert.match(await text('history-story'),/共 1 步为正/);
  await close();

  // One-step positive spike. Generate an actual FIFO trace and click
  // the rendered orange indicator on both narrow and large viewports.
  const pages = Array(88875).fill(0);
  pages.push(1,2,3,4,1,2,5,1,2,3,4,5,2);
  while (pages.length<100000) pages.push(2);
  await el('trace').fill(pages.join(' '));
  await el('maximum').fill('4');
  await click('run');
  await done();
  assert.match(await text('open-history'),/后来追平/);
  await open();
  for (const w of [320,390,660,661,960,1280,1440]) {
    await size(w,w < 600 ? 742 : 850);
    const geometry = await el('history').evaluate(async d => {
      await new Promise(resolve => requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const body = d.querySelector('.dialog-body');
      const path = d.querySelector('.positive-strip');
      const box = path.getBoundingClientRect();
      return { x:box.x+box.width/2, y:box.y, width:box.width,
        overflow:body.scrollWidth-body.clientWidth, height:box.height };
    });
    assert.ok(geometry.overflow <= 1,JSON.stringify({w,geometry}));
    assert.ok(geometry.width>0 && geometry.width<2,JSON.stringify({w,geometry}));
    await el('history-story').locator('button').last().click();
    await step(88888);
    await page.mouse.click(Math.round(geometry.x),Math.round(geometry.y));
    await step(88887);
  }
  assert.match(await text('history-readout'),/页 5/);
  assert.match(await text('history-readout'),/累计 Δ \+1/);
  await click('history-go');
  assert.equal(await el('goto').inputValue(),'88887');
  assert.equal(await text('page'),'5');
  await click('next');
  assert.equal(await text('delta'),'累计 Δ 0');

  await el('trace').fill('1');
  await click('run');
  await done();
  await open();
  await step(1);
  assert.ok(await el('history-step').isDisabled());
  assert.ok(await el('history-run').isHidden());
  assert.match(await text('history-story'),/从未更多/);
  await close();
  await size(1440,900);
  console.log('PASS 19 positive intervals, zoom, exact trajectory links, single spike in 100,000, flat trace');
}
