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
    for(let i=0;i<120;i++){
      const s=await state();
      if(s.trial)await key('Escape');
      if(!s.trial&&s.phase==='playerTurn'&&!s.locked)return;
      await advance(1);
    }
    throw Error('entry '+JSON.stringify(await state()));
  };
  const round=async ()=>{
    const until=Date.now()+65000;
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
  const clickItem=async item=>{
    await setup(async()=>{
      await panel.getByLabel('选择道具').selectOption(item);
      await panel.getByText('获取',{exact:true}).click();
      await panel.getByText('实弹',{exact:true}).click();
    });
    await advance(.65);
    const s=await state(),i=s.items.indexOf(item);
    assert.ok(i>=0&&s.targetPickActive,JSON.stringify(s));
    const {width,height}=page.viewportSize(),pitch=Math.atan2(1.44,8.32);
    const x=.78+.56*(i%4),dy=2.62-1.03,dz=5.02-(.92+.56*Math.floor(i/4));
    const scale=2*Math.tan(42*Math.PI/360)*(dz*Math.cos(pitch)+dy*Math.sin(pitch));
    await play.mouse.click([.5+x/scale*height/width,.5+(dy*Math.cos(pitch)-dz*Math.sin(pitch))/scale]);
    await page.mouse.move(12,12);
    const started=await wait(s=>!!s.itemAction,5000);
    assert.equal(started.itemAction.item,item);
    assert.equal(started.itemAction.actor,'player');
  };
  const complete=async()=>wait(s=>!s.itemAction&&s.targetPickActive);
  await enter();
  await round();
  await shot('ready');
  await clickItem('magnifier');
  const focus=await wait(s=>s.itemAction?.committed);
  assert.equal(focus.revealed,'live');
  await shot('magnifier');
  await complete();
  await clickItem('saw');
  await wait(s=>s.itemAction?.time>=1.6);
  await shot('saw');
  await wait(s=>s.itemAction?.time>=3.1);
  await shot('detached');
  const shortened=await complete();
  assert.equal(shortened.sawAppearance.mode,'short');
  assert.equal(shortened.sawBoost,1);
  await shot('short');
  await key('f');
  await wait(s=>s.sawAppearance.mode==='ghost'&&s.sawAppearance.opacity>.015,24000);
  await shot('restoring');
  await wait(s=>s.sawAppearance.mode==='full'&&!s.sawBoost);
  await shot('restored');
  await play.reload();
  await enter();
  await round();
  await setup(async()=>panel.getByText('实弹',{exact:true}).click());
  await key('r');
  await wait(s=>s.playerHp===1,20000);
  await round();
  await clickItem('sedative');
  await wait(s=>s.itemAction?.time>=1.92);
  await shot('syringe');
  const recovered=await complete();
  assert.equal(recovered.playerHp,2);
  await shot('recovered');
  await clickItem('magnifier');
  await wait(s=>s.itemAction?.committed);
  await shot('lens-after-reload');
  await complete();
  return report;
}
