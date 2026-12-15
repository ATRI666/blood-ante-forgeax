import assert from 'node:assert/strict';

export default async function items(play) {
  const page=play.page, read='blood-ante.compatibility';
  const state=()=>play.state(read), advance=seconds=>play.advance(seconds,{read});
  const wait=(predicate,timeoutMs=15000)=>play.waitFor(predicate,{read,timeoutMs});
  const button=name=>page.getByRole('button',{name});
  const panel=page.getByTestId('dev-panel');
  const key=k=>page.keyboard.press(k);
  const report=[];
  const shot=async name=>{
    const s=await state();
    if(s.itemAction)assert.equal(await page.locator('.ba-notice').textContent(),'','unexpected item message');
    report.push({name,action:s.itemAction,hp:s.playerHp,reading:s.revealed,model:s.sawAppearance});
    await play.screenshot(name);
  };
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
  const clickItem=async (item,prefix)=>{
    await advance(.9);
    await setup(async()=>{
      await panel.getByLabel('选择道具').selectOption(item);
      await panel.getByText('获取',{exact:true}).click();

    });
    await advance(.65);
    const s=await state(),i=s.items.indexOf(item);
    assert.ok(i>=0&&s.targetPickActive,JSON.stringify(s));
    await shot(prefix+'-cards');
    const {width,height}=page.viewportSize(),pitch=Math.atan2(1.44,8.32);
    const x=.78+.56*(i%4),dy=2.62-1.00,dz=5.02-(.92+.56*Math.floor(i/4));
    const scale=2*Math.tan(41*Math.PI/360)*(dz*Math.cos(pitch)+dy*Math.sin(pitch));
    await play.mouse.click([.5+x/scale*height/width,.5+(dy*Math.cos(pitch)-dz*Math.sin(pitch))/scale]);
    await page.mouse.move(12,12);
    const started=await wait(s=>!!s.itemAction,5000);
    assert.equal(started.itemAction.item,item);
    assert.equal(started.itemAction.actor,'player');
  };

  for(const name of ['iou','iou-reload']){
    if(name==='iou-reload') await play.reload();
    await enter();
    await setup(async()=>panel.getByText('直接赢下这一关',{exact:true}).click());
    await wait(s=>s.phase!=='playerTurn',7000);
    await advance(35);
    await wait(s=>s.phase==='playerTurn'&&!s.locked,100000);
    await round();
    await clickItem('iou',name);
    const signed=await wait(s=>s.itemAction?.item==='iou'&&s.itemAction.time>=1.15);
    assert.equal(signed.itemAction.actor,'player');
    await shot(name+'-sign');
    await wait(s=>s.itemAction?.item==='iou'&&s.itemAction.committed);
    await shot(name+'-seal');
    await wait(s=>!s.itemAction);
    await advance(.85);
    await shot(name+'-cleared');
  }
  return report;
}
