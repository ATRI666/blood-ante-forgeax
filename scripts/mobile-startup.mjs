import assert from 'node:assert/strict';

export default async function mobileStartup(play) {
  const {page} = play;
  const read = 'blood-ante.compatibility';
  const results = [];
  for (const pass of ['cold','reload']) {
    if (pass === 'reload') await play.reload();
    await page.locator('html[data-forgeax-input="open"]').waitFor({state:'attached',timeout:120000});
    if (await page.locator('#ba-flight').isVisible()) await page.mouse.click(40,40);
    const start = page.getByRole('button',{name:/走进走廊/});
    await start.waitFor({state:'visible', timeout:20000});
    assert.equal((await play.state(read)).corridorActive, true);
    await play.screenshot(pass+'-menu');
    await start.click();
    const skip = page.getByTestId('corridor-hold-skip');
    await skip.waitFor({state:'visible', timeout:8000});
    await play.advance(1.7,{read});
    await play.screenshot(pass+'-corridor');
    await page.keyboard.down('Space');
    try { await skip.waitFor({state:'hidden',timeout:16000}); }
    finally { await page.keyboard.up('Space'); }
    await page.getByRole('button',{name:/左门/}).click();
    await play.waitFor(s=>s.tableReady,{read,timeoutMs:100000});
    await page.locator('[aria-label="牌局"]').waitFor({state:'attached',timeout:60000});
    await play.advance(41,{read});
    const intro = page.getByTestId('trial-hold-skip');
    if (await intro.isVisible()) {
      await page.keyboard.down('Space');
      try { await intro.waitFor({state:'hidden',timeout:15000}); }
      finally { await page.keyboard.up('Space'); }
    }
    const ready = await play.waitFor(s=>!!s.trial || (s.phase==='playerTurn'&&!s.locked),{read,timeoutMs:45000});
    if (ready.trial) await page.keyboard.press('Escape');
    await play.waitFor(s=>!s.trial&&s.phase==='playerTurn'&&!s.locked,{read,timeoutMs:45000});
    const scene=await play.state(read);
    assert.equal(scene.corridorActive,false);
    assert.equal(scene.corridorLight,0);
    assert.equal(scene.heads,6);
    assert.equal(scene.mobileTable,false);
    await play.screenshot(pass+'-table');
    results.push({pass,room:scene.tableReady,shot:scene.shot});
  }
  return results;
}
