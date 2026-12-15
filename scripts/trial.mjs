import assert from 'node:assert/strict';

/** @param {import('@forgeax/engine/devkit').PlayContext} play */
export default async function trial(play) {
  const read = 'blood-ante.compatibility';
  const page = play.page;
  const advance = seconds => play.advance(seconds, { read });
  const button = name => page.getByRole('button', { name });
  const enter = async (reload=false) => {
    await button(/走进走廊/).click();
    const skip=page.getByTestId('corridor-hold-skip');
    await skip.waitFor({state:'visible'});
    if(!reload){
      await page.keyboard.down('Space');
      await page.waitForFunction(()=>Number(document.querySelector('[data-testid="corridor-hold-skip"]')?.getAttribute('data-progress'))>=30);
      await page.keyboard.up('Space');
      await page.locator('[data-testid="corridor-hold-skip"][data-progress="0"]').waitFor({state:'visible'});
      await page.locator('section[data-phase="walk"]').waitFor({state:'attached'});
      await page.keyboard.down('Space');
      await page.waitForFunction(()=>Number(document.querySelector('[data-testid="corridor-hold-skip"]')?.getAttribute('data-progress'))>=35);
      await play.screenshot('skip-progress');
    }else{
      await skip.hover();
      await page.mouse.down();
    }
    await page.locator('section[data-phase="choose"]').waitFor({state:'attached'});
    if(reload)await page.mouse.up();
    else await page.keyboard.up('Space');
    assert.equal(await skip.count(),0);
    await button(/左门/).click();
    await page.locator('[aria-label="牌局"]').waitFor({ state: 'attached' });
    await advance(41);
  };
  let advances = 0;
  const check = async (label, text, expected) => {
    const prompt = page.locator('[data-trial-rule].visible').filter({ hasText:text });
    const deadline=Date.now()+32000;
    while (Date.now()<deadline && !await prompt.isVisible()) {
      const passive = await page.locator('[data-trial-black] + div').evaluate(el => getComputedStyle(el).pointerEvents === 'auto');
      if (passive && !await prompt.isVisible()) {
        await play.mouse.click([.5,.5]);
        advances++;
      } else if (!passive) await advance(.25);
    }
    assert.ok(await prompt.isVisible(), 'missing rule '+text);
    await advance(1.25);
    assert.equal(await page.locator('.ba-trial').count(), 0);
    assert.equal(await page.locator('[data-dialogue="clue"]:visible').count(), 0);
    assert.ok(await prompt.evaluate(el => {
      const r=el.getBoundingClientRect();
      return r.left>=0 && r.right<=innerWidth && Math.abs((r.top+r.height/2)/innerHeight-.23)<.02;
    }));
    const state = await play.state(read);
    for (const [k,v] of Object.entries(expected)) assert.equal(state[k],v,label+' '+k);
    if (label === 'trump') assert.ok(Math.abs(state.cameraY - 1.94)<.1);
    await play.screenshot('lesson-' + label);
  };
  await enter();
  const {width,height}=page.viewportSize();
  const project = (x,y,z,eye,look,fov) => {
    const pitch=Math.atan2(eye[1]-look[1],eye[2]-look[2]);
    const s=Math.sin(pitch), c=Math.cos(pitch);
    const scale=2*Math.tan(fov*Math.PI/360)*((eye[2]-z)*c+(eye[1]-y)*s);
    return play.mouse.click([.5+(x-eye[0])/scale*height/width,.5+((eye[1]-y)*c-(eye[2]-z)*s)/scale]);
  };
  const key = side => {
    const d=Math.max(1,.95/Math.max(.45,width/height)), x=.1*side;
    return project(.2624*side,1.1,2.12,[x,1+2.12*d,1.55+1.68*d],[x,1,1.55],40);
  };
  const atTable = (x,y,z) => project(x,y,z,[0,2.62,5.02],[0,1.18,-3.3],42);
  await check('hit','点击「要牌」',{total:17,goal:21});
  assert.ok(advances > 0, 'clicked past passive cues');
  await play.mouse.click([.03,.04]);
  await advance(1);
  assert.equal((await play.state(read)).lesson,'hit','an empty click cannot play the hand');
  await key(-1);
  await check('trump','点击左侧的王牌堆',{total:24,goal:21});
  await play.mouse.click([.5,.5]);
  await check('trump-hand','血注·廿四',{goal:21});
  await button(/使用血注·廿四/).click();
  await check('stand','保留当前点数',{total:24,goal:24});
  await key(1);
  await check('confirm','重新确认停牌',{trial:'confirm'});
  await key(1);
  // Rush the score announcement while the engine is still revealing cards.
  await play.waitFor(s=>s.lesson==='reveal',{read,timeoutMs:10000});
  for(let i=0;i<8;i++) await page.mouse.click(width/2,height/2);
  await play.screenshot('lesson-rapid-reveal');
  await check('heal','点击「镇定剂」',{playerHp:1});
  await play.mouse.click([.5,.5]);
  await check('transfer','对敌人开出空枪',{playerHp:2,shot:'bloodBoss'});
  await check('end-round','对自己开出空枪',{playerHp:2,shot:'bloodPlayer'});
  await check('result','开始裁决',{targetPickActive:true});
  await atTable(0,1.25,.65);
  await check('armed','选择裁决对象',{targetArmed:true});
  await atTable(-1.62,1.48,-3.05);
  await check('settle','裁决权已转移至敌方',{playerHp:2,phase:'roundEnd'});
  const firstRound = async () => {
    const until=Date.now()+45000;
    while(Date.now()<until) {
      const state=await play.state(read);
      if (!state.trial && state.phase==='playerTurn') {
        assert.equal(state.goal,21);
        assert.equal(state.round,1);
        assert.equal(state.playerHp,3);
        return;
      }
      if (state.trial && await page.locator('[data-trial-black] + div').evaluate(el => getComputedStyle(el).pointerEvents === 'auto')) {
        await play.mouse.click([.5,.5]);
      } else if (!state.trial) {
        await play.waitFor(s=>!s.trial&&s.phase==='playerTurn',{read,timeoutMs:30000});
      } else await advance(1);
    }
    assert.fail('new round did not start');
  };
  await firstRound();
  await play.screenshot('lesson-fresh-start');
  await play.reload();
  await enter(true);
  await firstRound();
  await play.screenshot('lesson-after-reload');
  return { complete:true, advances };
}
