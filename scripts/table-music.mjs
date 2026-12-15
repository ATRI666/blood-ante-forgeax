import assert from 'node:assert/strict';

export default async function tableMusic(play){
  const page=play.page, read='blood-ante.compatibility';
  const state=()=>play.state(read), advance=seconds=>play.advance(seconds,{read});
  const button=name=>page.getByRole('button',{name});
  const key=k=>page.keyboard.press(k);
  const enter=async ()=>{
    await page.locator('html[data-forgeax-input="open"]').waitFor({state:'attached',timeout:125000});
    if (await page.locator('#ba-flight').isVisible()) await page.mouse.click(50,50);
    await page.locator('#ba-flight').waitFor({state:'detached',timeout:60000});
    await button(/走进走廊/).click({timeout:20000});
    await page.locator('section[data-phase="walk"]').waitFor({state:'attached'});
    await advance(11.1);
    await button(/左门/).click({timeout:18000});
    await page.locator('[aria-label="牌局"]').waitFor({state:'attached'});
    await advance(41);
    const skip=page.getByTestId('trial-hold-skip');
    if(await skip.isVisible()){
      await page.keyboard.down('Space');
      try{await skip.waitFor({state:'hidden',timeout:10000});}
      finally{await page.keyboard.up('Space');}
    }
    // Card dealing also waits on the presentation clock, outside world.advance.
    const ready=await play.waitFor(s=>!!s.trial || (s.phase==='playerTurn'&&!s.locked),{read,timeoutMs:45000});
    if(ready.trial)await key('Escape');
    await play.waitFor(s=>!s.trial&&s.phase==='playerTurn'&&!s.locked,{read,timeoutMs:45000});
  };
  const results=[];
  for(const pass of ['start','reload']){
    if(pass==='reload')await play.reload();
    await page.evaluate(()=>{
      const original=AudioBufferSourceNode.prototype.connect;
      window.observedMusic=[];
      AudioBufferSourceNode.prototype.connect=function(...args){
        if(this.loop && Math.abs(this.buffer?.duration-30.385)<.01){
          window.observedMusic.push({source:this,level:args[0]});
        }
        return original.apply(this,args);
      };
    });
    await enter();
    await play.screenshot(pass+'-no-table-music');
    await key('Escape');
    await play.screenshot(pass+'-paused');
    await key('Escape');
    const count = await page.evaluate(()=>window.observedMusic.length);
    assert.equal(count,0);
    results.push({pass, count});
  }
  return results;
}
