import assert from 'node:assert/strict';

export default async function mobileStartup(play) {
  const {page} = play;
  const read = 'blood-ante.compatibility';
  const c=await page.context().newCDPSession(page);
  await c.send('Emulation.setUserAgentOverride',{userAgent:'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36'});
  await c.send('Emulation.setDeviceMetricsOverride',{width:844,height:390,mobile:true,deviceScaleFactor:2});
  await c.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
  const touch=(type,touchPoints=[])=>c.send('Input.dispatchTouchEvent',{type,touchPoints});
  async function press(el,hold=false){
    await el.waitFor({state:'visible',timeout:45000});
    const b=await el.boundingBox();
    await touch('touchStart',[{x:b.x+b.width/2,y:b.y+b.height/2}]);
    try{if(hold)await el.waitFor({state:'hidden',timeout:15000})}finally{await touch('touchEnd')}
  }
  await play.reload();
  const results = [];
  for (const pass of ['cold','reload']) {
    if (pass === 'reload') await play.reload();
    await page.locator('html[data-forgeax-input="open"]').waitFor({state:'attached',timeout:120000});
    if (await page.locator('#ba-flight').isVisible()) await page.mouse.click(40,40);
    const start = page.getByRole('button',{name:/走进走廊/});
    await start.waitFor({state:'visible', timeout:20000});
    assert.equal((await play.state(read)).corridorActive, true);
    await play.screenshot(pass+'-menu');
    await press(start);
    const skip = page.getByTestId('corridor-hold-skip');
    await skip.waitFor({state:'visible', timeout:8000});
    await play.advance(1.7,{read});
    await play.screenshot(pass+'-corridor');
    if (pass === 'cold') {
      await play.advance(6, {read});
      const walking = await play.state(read);
      assert.equal(walking.corridorActive, true);
      assert.equal(walking.mobileTable, true);
      await play.screenshot('cold-walk');
      await play.advance(9, {read});
    } else {
      await press(skip,true);
    }
    await press(page.getByRole('button',{name:/左门/}));
    await play.waitFor(s=>s.tableReady,{read,timeoutMs:100000});
    await page.locator('[aria-label="牌局"]').waitFor({state:'attached',timeout:60000});
    await play.advance(41,{read});
    const intro = page.getByTestId('trial-hold-skip');
    if (await intro.isVisible()) {await press(intro,true);
    }
    const ready = await play.waitFor(s=>!!s.trial || (s.phase==='playerTurn'&&!s.locked),{read,timeoutMs:45000});
    if(ready.trial) await press(intro,true);
    await play.waitFor(s=>!s.trial&&s.phase==='playerTurn'&&!s.locked,{read,timeoutMs:45000});
    const scene=await play.state(read);
    assert.equal(scene.corridorActive,false);
    assert.equal(scene.corridorLight,0);
    assert.equal(scene.heads,6);
    assert.equal(scene.mobileTable,true);
    await play.screenshot(pass+'-table');
    assert.equal(await page.locator('.ba-mobile button').count(), 0);
    // The owner browser may restore its viewport during reload.
    // Project the physical key from the actual landscape surface.
    const surface = await page.locator('canvas:not(#ba-flight canvas)').first().boundingBox();
    assert.ok(surface);
    const x = surface.x + surface.width / 2 - surface.height * .11;
    const y = surface.y + surface.height * .914;
    await play.advance(.65, {read});
    await touch('touchStart', [{x,y}]);
    await touch('touchEnd');
    const dealt = await play.waitFor(s=>s.total>scene.total && s.round===scene.round, {read,timeoutMs:12000});
    await play.advance(.8,{read});
    await play.screenshot(pass+'-hit');
    results.push({pass,before:scene.total,after:dealt.total,room:scene.tableReady,mobile:scene.mobileTable,phase:scene.phase,locked:scene.locked,metrics:await page.evaluate(()=>[innerWidth,innerHeight,navigator.maxTouchPoints])});
  }
  return results;
}

