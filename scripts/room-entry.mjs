import assert from 'node:assert/strict';

export default async function roomEntry(play) {
  const page = play.page, read = 'blood-ante.compatibility';
  const results = [];
  for (const pass of ['start', 'reload']) {
    if (pass === 'reload') await play.reload();
    await page.evaluate(()=>{
      const start = AudioBufferSourceNode.prototype.start;
      window.tableLoops = 0;
      AudioBufferSourceNode.prototype.start = function(...args) {
        if(this.loop && Math.abs(this.buffer?.duration-30.385)<.01) window.tableLoops++;
        return start.apply(this,args);
      };
    });
    await page.locator('html[data-forgeax-input="open"]').waitFor({state:'attached',timeout:125000});
    if (await page.locator('#ba-flight').isVisible()) await page.mouse.click(50,50);
    await page.locator('#ba-flight').waitFor({state:'detached',timeout:60000});
    await page.getByRole('button',{name:/走进走廊/}).click({timeout:20000});
    await page.locator('section[data-phase="walk"]').waitFor({state:'attached'});
    await play.advance(11.1,{read});
    await page.getByRole('button',{name:/左门/}).click({timeout:18000});
    await page.locator('[aria-label="牌局"]').waitFor({state:'attached',timeout:120000});
    await page.locator('[aria-label="走廊"]').waitFor({state:'detached'});
    const first=await play.state(read);
    assert.equal(first.corridorLight,0);
    await play.advance(41,{read});
    await page.waitForFunction(()=>document.body.innerText.includes('她还活着'),null,{timeout:6000}).catch(()=>{});
    await play.screenshot(pass+'-opening');
    const skip=page.getByTestId('trial-hold-skip');
    if (await skip.isVisible()){
      await page.keyboard.down('Space');
      try{await skip.waitFor({state:'hidden',timeout:15000});}
      finally{await page.keyboard.up('Space');}
    }
    const ready=await play.waitFor(s=>!!s.trial || (s.phase==='playerTurn'&&!s.locked),{read,timeoutMs:45000});
    if(ready.trial) await page.keyboard.press('Escape');
    const turn=await play.waitFor(s=>!s.trial&&s.phase==='playerTurn'&&!s.locked,{read,timeoutMs:45000});
    await play.screenshot(pass+'-room');
    const loops = await page.evaluate(()=>window.tableLoops);
    assert.equal(loops,0);
    results.push([pass,first.shot,turn.phase,turn.total,{tableLoops:loops}]);
  }
  return results;
}