import assert from 'node:assert/strict';

export default async function landscape(play) {
  const {page} = play, read = 'blood-ante.compatibility';
  const session = await page.context().newCDPSession(page);
  const phone = {width:390,height:844}, wide = {width:844,height:390};
  const prompt = page.locator('body > .ba-rotate');
  const title = page.getByRole('button',{name:/走进走廊/});
  const cover = page.locator('#ba-flight');
  const touch = enabled => session.send('Emulation.setTouchEmulationEnabled',{enabled,maxTouchPoints:5});
  const rotate = async (size,visible) => {
    await page.setViewportSize(size);
    await prompt.waitFor({state:visible?'visible':'hidden',timeout:5000});
    const ui = page.locator('#game-ui');
    assert.equal(await ui.evaluate(el=>el.inert),false,'engine must release input after loading');
    assert.equal(await ui.evaluate(el=>getComputedStyle(el).visibility==='hidden'),visible,'UI availability on rotation');
    assert.equal(await page.locator('.ba-rotate:visible').count(),visible?1:0);
  };
  try {
    await cover.waitFor({state:'detached',timeout:45000});
    await title.waitFor({state:'visible'});
    await page.locator('html[data-forgeax-input="open"]').waitFor({state:'attached'});
    await rotate(phone,false);
    await play.screenshot('desktop-narrow');
    await touch(true);
    await rotate(phone,true);
    for(const pass of ['first','reload']){
      if(pass==='reload'){
        await play.reload();
        if(await cover.count()){
          await cover.locator('.ba-rotate').waitFor({state:'visible',timeout:5000});
          await play.screenshot('loading-portrait');
          await cover.waitFor({state:'detached',timeout:45000});
        }
        await page.locator('html[data-forgeax-input="open"]').waitFor({state:'attached'});
        await rotate(phone,true);
      }
      assert.match(await prompt.innerText(),/推荐横屏游玩/);
      await play.waitFor(s=>s.contractVisible,{read,timeoutMs:20000});
      await play.screenshot(pass+'-portrait');
      await rotate(wide,false);
      await title.waitFor({state:'visible'});
      await play.advance(.65,{read});
      await play.screenshot(pass+'-landscape');
      const box=await title.boundingBox();
      assert.ok(box);
      await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:box.x+box.width/2,y:box.y+box.height/2}]});
      await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await play.waitFor(s=>s.gripClosed,{read,timeoutMs:18000});
      await play.screenshot(pass+'-entered');
      await rotate(phone,true);
      await play.screenshot(pass+'-rotated-back');
    }
    await rotate(wide,false);
    await touch(false);
    await rotate({width:1280,height:720},false);
    await page.locator('section[data-phase="walk"]').waitFor({state:'attached',timeout:20000});
    await play.advance(11.5,{read});
    await page.getByRole('button',{name:/左门/}).waitFor({state:'visible'});
    return {portraitHint:true,landscapeTouchStarted:true,desktopNarrowUnblocked:true,reloaded:true};
  } finally {
    await session.detach();
  }
}

