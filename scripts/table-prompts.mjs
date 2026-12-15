import assert from 'node:assert/strict';

// Check the normal HUD after leaving the tutorial, then repeat on reload.
export default async function prompts(play) {
  const page=play.page, read='blood-ante.compatibility';
  const state=()=>play.state(read), advance=seconds=>play.advance(seconds,{read});
  const button=name=>page.getByRole('button',{name});
  const panel=page.getByTestId('dev-panel');
  const key=k=>page.keyboard.press(k);
  const setup=async (operation)=>{
    for(let i=0;i<4;i++)await key('e');
    await panel.waitFor({state:'visible',timeout:5000});
    await operation();
    await button('关闭开发者面板').click();
  };
  const enter=async ()=>{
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

  const results=[];
  for(const pass of ['first','reload']){
    if(pass==='reload'){
      // Start from the same one-use return marker written by the ending film.
      await page.evaluate(()=>sessionStorage.setItem('blood-ante.return-to-opening','1'));
      await play.reload();
      const cover=page.locator('#ba-flight');
      const meter=cover.getByRole('progressbar',{includeHidden:true});
      await page.locator('#game-ui .ba-title').waitFor({state:'attached', timeout:60000});
      await page.waitForFunction(()=>{
        const el=document.querySelector('[data-return-prompt].visible');
        return el && getComputedStyle(el).opacity==='1';
      });
      assert.equal(await meter.isVisible(),false);
      const scene=await cover.getAttribute('data-scene');
      await page.waitForFunction(previous=>document.querySelector('#ba-flight')?.dataset.scene!==previous,scene);
      await play.screenshot('return-prompt');
      await page.mouse.click(420,270);
      await page.locator('html[data-ba-return]').waitFor({state:'detached',timeout:5000});
      assert.equal(await meter.isVisible(),false);
      assert.equal(await cover.count(),1);
      await cover.waitFor({state:'detached',timeout:30000});
      await button(/走进走廊/).waitFor({state:'visible'});
      await play.screenshot('return-corridor');
    }
    await enter();
    await round();
    const hint=page.locator('.ba-hud .ba-hint');
    await page.waitForFunction(()=>{
      const el=document.querySelector('.ba-hint.visible');
      return el && getComputedStyle(el).opacity==='1';
    },null,{timeout:12000});
    const style=await hint.evaluate(el=>{
      const css=getComputedStyle(el), rect=el.getBoundingClientRect();
      return {bg:css.backgroundColor,border:css.borderTopWidth,events:css.pointerEvents,
        y:(rect.y+rect.height/2)/innerHeight,width:rect.width/innerWidth,
        duration:css.transitionDuration,text:el.textContent};
    });
    assert.equal(style.bg,'rgba(0, 0, 0, 0)');
    assert.equal(style.border,'0px');
    assert.equal(style.events,'none');
    assert.ok(Math.abs(style.y-.23)<.01 && style.width<=.92,JSON.stringify(style));
    assert.match(style.duration,/1\.2s/);
    await play.screenshot(pass+'-hint');
    await key('Escape');
    await page.waitForFunction(()=>!document.querySelector('.ba-hint.visible'));
    const fadeOut=await hint.evaluate(el=>getComputedStyle(el).transitionDuration);
    assert.match(fadeOut,/0\.8s/);
    await page.waitForFunction(()=>document.querySelector('.ba-hint').textContent==='');
    await key('Escape');
    await play.waitFor(s=>s.targetPickActive,{read,timeoutMs:15000});
    await page.waitForFunction(()=>{
      const el=document.querySelector('.ba-hint.visible');
      return el && getComputedStyle(el).opacity==='1';
    });
    await play.screenshot(pass+'-restored');
    results.push({style,fadeOut});
  }
  return {results};
}
