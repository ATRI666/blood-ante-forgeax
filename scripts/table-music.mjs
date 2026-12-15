import assert from 'node:assert/strict';

export default async function tableMusic(play) {
  const page=play.page, read='blood-ante.compatibility';
  const state=()=>play.state(read), advance=seconds=>play.advance(seconds,{read});
  const wait=(predicate,timeoutMs=15000)=>play.waitFor(predicate,{read,timeoutMs});
  const button=name=>page.getByRole('button',{name});
  const panel=page.getByTestId('dev-panel');
  const key=k=>page.keyboard.press(k);
  const report=[];
  const setup=async (operation)=>{
    for(let i=0;i<4;i++)await key('e');
    await panel.waitFor({state:'visible',timeout:5000});
    await operation();
    await button('关闭开发者面板').click();
  };
  const enter=async ()=>{
    await page.locator('html[data-forgeax-input="open"]').waitFor({state:'attached',timeout:125000});
    const prompt=page.locator('#ba-flight[data-audio-prompt] [data-return-prompt]');
    if(await prompt.isVisible())await page.mouse.click(20,20);
    await page.locator('#ba-flight').waitFor({state:'detached',timeout:60000});
    assert.equal(await page.evaluate(()=>window.tableTracks.length),0);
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
  const round=async ()=>{
    const until=Date.now()+105000;
    while(Date.now()<until){
      const s=await state();
      if(s.targetPickActive)return;
      if(s.phase==='gameOver')throw Error('game over');
      if(s.bossTrump)await play.mouse.click([.25,.5]);
      else if(s.phase==='playerTurn'&&!s.locked){
        await setup(async()=>{await panel.getByLabel('目标点数').fill('21');await panel.getByText('应用').click()});
        await key('s');
      }
      await advance(.75);
    }
    throw Error('round '+JSON.stringify(await state()));
  };

  for(const name of ['music','reload']){
    if(name==='reload')await play.reload();
    await page.evaluate(()=>{
      window.tableTracks=[];
      const original=AudioBufferSourceNode.prototype.connect;
      AudioBufferSourceNode.prototype.connect=function(...args){
        if(this.loop && Math.abs(this.buffer?.duration-150)<.1){
          window.tableTracks.push({level:args[0],source:this});
        }
        return original.apply(this,args);
      };
    });
    await enter();
    await page.waitForFunction(()=>window.tableTracks.some(t=>t.level.gain.value>.98),null,{timeout:30000});
    const info=await page.evaluate(()=>window.tableTracks.map(t=>({
      duration:t.source.buffer.duration,rate:t.source.buffer.sampleRate,channels:t.source.buffer.numberOfChannels,
    })));
    assert.equal(info.length,1);
    assert.equal(info[0].channels,2);
    await play.screenshot(name+'-playing');
    await key('Escape');
    await play.screenshot(name+'-pause');
    await key('Escape');
    await round();
    await setup(async()=>panel.getByText('实弹',{exact:true}).click());
    await advance(.35);
    await key('r');
    await wait(s=>s.recoveryMs!==null && s.playerHp>0,30000);
    const sample=()=>page.evaluate(()=>({
      gain:window.tableTracks[0].level.gain.value,
      at:window.tableTracks[0].source.context.currentTime,
      count:window.tableTracks.length,
    }));
    const mute=await sample();
    assert.ok(mute.gain<.01,JSON.stringify(mute));
    await play.screenshot(name+'-blackout');
    await page.waitForFunction(()=>window.tableTracks[0].level.gain.value>.04,null,{timeout:12000});
    const rising=await sample();
    assert.ok(rising.gain<.95,JSON.stringify(rising));
    await play.screenshot(name+'-fade');
    await page.waitForFunction(()=>window.tableTracks[0].level.gain.value>.99,null,{timeout:12000});
    const restored=await sample();
    assert.equal(restored.count,1);
    await play.screenshot(name+'-restored');
    report.push({name,info,mute,rising,restored});
  }
  return report;
}
