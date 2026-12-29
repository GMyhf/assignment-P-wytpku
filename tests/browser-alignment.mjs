import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Compare downloads to the page numbers behind the selected original
// indices, not to the text that the alignment table happens to display.
async function checkDownload(page,id,expected) {
  const pending = page.waitForEvent('download');
  await page.locator('#save-'+id).click();
  const file = await pending;
  assert.equal(file.suggestedFilename(),'CacheScope-'+id+'.txt');
  assert.equal(readFileSync(await file.path(),'utf8'),expected.join(' ')+'\n');
  await file.delete();
}

export async function checkAlignment({page,example,compare,done,shot,size,exported}) {
  const at = sel => page.locator(sel);
  const click = sel => at(sel).click();
  const text = sel => at(sel).innerText();
  const field = at('#align-source');
  async function locate(t) {
    await field.fill(String(t));
    await field.press('Enter');
    assert.ok(await at('#alignment').isVisible(),'locating should not activate the jump button');
  }

  await example('restore');
  await click('#inspect');
  await click('#align-single');
  await locate(6);
  const selected = '.align-table tr.located';
  assert.equal(await at(selected).getAttribute('data-origin'),'6');
  assert.deepEqual(await at(selected+' .step-no').allTextContents(),['6','4']);
  assert.deepEqual(await at(selected+' .step-hits').allTextContents(),['中 / 中','缺 / 缺']);
  assert.equal(await text(selected+' td:nth-child(3)'),'—');
  await shot('recovered');
  await click('#align-next');
  assert.equal(await text('#align-page'),'9–16 / 16');
  await click('#align-prev');
  await page.selectOption('#align-filter','changed');
  await click('tr[data-origin="6"] td:last-child button');
  assert.equal(await at('dialog[open]').count(),0);
  assert.equal(await at('#stage-final').getAttribute('aria-pressed'),'true');
  assert.equal(await at('#goto').inputValue(),'4');
  assert.equal(await at('.miss').count(),2);

  await example('crossing');
  await compare();
  const source = await exported('crossing','--compare');
  const pages = (await at('#trace').inputValue()).trim().split(/\s+/).map(Number);
  await click('#align-goals');
  assert.match(await text('#alignment .explain-proof'),/共同保留 11 项.*自由独有 1 项.*固定独有 4 项/s);
  await page.selectOption('#align-filter','different');
  const origins = () => at('.align-table tbody tr').evaluateAll(rs=>rs.map(r=>+r.dataset.origin));
  assert.deepEqual(await origins(),[7,9,11,17,18]);
  await checkDownload(page,'free',source.comparison.bestFree.positions.map(i=>pages[i-1]));
  await checkDownload(page,'fixed',source.comparison.bestFixed.positions.map(i=>pages[i-1]));
  await locate(4);
  assert.match(await field.evaluate(f=>f.validationMessage),/都没有保留/);
  await locate(19);
  assert.match(await field.evaluate(f=>f.validationMessage),/1 至 18/);
  await locate(17);
  assert.equal(await text(selected+' td:last-child .align-tag'),'逐出 6');
  await click(selected+' td:last-child button');
  assert.equal(await at('#stage-fixed').getAttribute('aria-pressed'),'true');
  assert.equal(await at('#goto').inputValue(),'14');
  await click('#origin-link');
  assert.equal(await at('#goto').inputValue(),'17');
  await example('matrix');
  await compare();
  await click('#align-goals');
  assert.match(await text('#alignment .explain-proof'),/共同保留 1 项/);
  await page.selectOption('#align-filter','both');
  assert.deepEqual(await origins(),[1]);
  await page.keyboard.press('Escape');
  await example('transpose');
  await compare();
  await click('#align-goals');
  assert.match(await text('#alignment .explain-proof'),/共同保留 0 项/);
  assert.equal(await at('#align-filter').inputValue(),'event');
  assert.deepEqual(await origins(),[244,497,500,1440,1456,1582,1584]);
  await shot('aligned');
  await click('tr[data-origin="500"] td:nth-child(3) button');
  assert.equal(await text('#operation'),'写 B[1,19]');
  assert.equal(await at('#goto').inputValue(),'44');
  console.log('PASS aligned origins, filter, Enter, TXT witnesses, eviction tags and source jumps');

  // Leading distinct pages keep every prior reference a miss; a disjoint
  // final suffix first goes positive at the very last reference.
  const full = Array.from({length:99988},(_,i)=>4294967295-i);
  full.push(...[1,2,3,4,1,2,5,1,2,3,4,5].map(x=>4200000000+x));
  await at('#trace').fill(full.join(' '));
  await at('#maximum').fill('4');
  await click('#options');
  await at('#limit').fill('0');
  await at('#search').fill('0');
  await click('#run');
  await done();
  await click('#options');
  await compare();
  assert.deepEqual(await at('.stage-data strong').allTextContents(),Array(3).fill('100,000'));
  assert.match(await text('#goal-message'),/0～99,988 项，差值未定/);
  await click('#align-goals');
  await locate(100000);
  assert.equal(await text('#align-page'),'99,993–100,000 / 100,000');
  assert.equal(await at('.align-table tbody tr').count(),8);
  assert.equal(await at('.align-table tr.located .step-no').count(),3);
  const issues = [];
  for (const w of [320,360,390,520,540,541,640,780,781,960,961,1024,1280,1440]) {
    await size(w, w <= 540 ? 700 : 860);
    const clipped = await page.evaluate(async () => {
      await new Promise(r => requestAnimationFrame(()=>requestAnimationFrame(r)));
      const test = ['#alignment','#alignment-body','.align-table','.aligned-step','.align-controls',
        '.align-pager','.align-table th','.align-tag','.stage','.stage-data','#verdict','.play-top',
        '.queue-row','.column span','.column strong','.slots','.slot','#goal-methods'];
      return [...new Set([...document.querySelectorAll(test.join(','))]
        .filter(el => el.clientWidth>0 && el.scrollWidth > el.clientWidth+1)
        .map(el=>el.id || el.className || el.tagName))];
    });
    if (clipped.length) issues.push({w,clipped});
  }
  assert.deepEqual(issues,[]);
  await click('.align-table tr.located td:last-child button');
  assert.equal(await text('#page'),'4200000005');
  assert.equal(await text('#delta'),'累计 Δ +1');
  assert.equal(await at('#goto').inputValue(),'100000');
  await size(1440,900);
  console.log('PASS 100,000 retained 10-digit page visits, last page, 14 widths, at most 8 rows rendered');
}
