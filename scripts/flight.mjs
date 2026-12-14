import assert from 'node:assert/strict';

/** @param {import('@forgeax/engine/devkit').PlayContext} play */
export default async function flight(play) {
  const {page}=play, read='blood-ante.compatibility';
  const scenes=[];
  for (const pass of ['first','reload']) {
    if (pass==='reload') await play.reload();
    const cover=page.locator('#ba-flight');
    if (await cover.count()) {
      scenes.push(await cover.getAttribute('data-scene'));
      await page.evaluate(()=>{
        document.addEventListener('ba-flight-approach',e=>{
          const cover=document.getElementById('ba-flight');
          if(cover)cover.dataset.approach=String(e.detail);
        });
      });
      await play.screenshot(pass+'-paper-flight');
      await page.waitForFunction(()=>{
        const el=document.getElementById('ba-flight');
        return !el||Number(el.dataset.approach)>.68;
      });
      if(await cover.count())await play.screenshot(pass+'-b1-entrance');
      await page.waitForFunction(()=>{
        const el=document.getElementById('ba-flight');
        return !el||Number(el.dataset.approach)>1.86;
      });
      if(await cover.count())await play.screenshot(pass+'-b1-turn');
    }
    await cover.waitFor({state:'detached',timeout:30000});
    const start=page.getByRole('button',{name:/开始赴约/});
    await start.waitFor({state:'visible',timeout:20000});
    assert.equal(await page.locator('html[data-ba-flight]').count(),0);
    await play.waitFor(s=>s.contractVisible,{read,timeoutMs:20000});
    await play.advance(.65,{read});
    await play.screenshot(pass+'-wall-contract');
    await start.click();
    await page.locator('section[data-phase="contract"]').waitFor({state:'attached'});
    await play.waitFor(s=>s.gripClosed,{read,timeoutMs:15000});
    await play.screenshot(pass+'-contract-in-hand');
  }
  return {scenes,landed:true,canPickUp:true};
}
