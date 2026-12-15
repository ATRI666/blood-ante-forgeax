import assert from 'node:assert/strict';

// Exercise the existing in-game chapter controls, then watch the actual hit and camera handoff.
export default async function struggle(play) {
  const page=play.page, read='blood-ante.compatibility';
  const state=()=>play.state(read), advance=seconds=>play.advance(seconds,{read});
  const wait=(predicate,timeoutMs=30000)=>play.waitFor(predicate,{read,timeoutMs});
  const key=k=>page.keyboard.press(k), button=name=>page.getByRole('button',{name});
  const panel=page.getByTestId('dev-panel');
  async function setup(action){
    for(let i=0;i<4;i++) await key('e');
    await panel.waitFor({state:'visible',timeout:5000});
    await action();
    await button('关闭开发者面板').click();
  }
  async function enterMenu(){
    await page.locator('html[data-forgeax-input="open"]').waitFor({state:'attached',timeout:120000});
    if(await page.locator('#ba-flight').isVisible())await page.mouse.click(40,40);
  }
  await enterMenu();
  await button(/走进走廊/).click({timeout:40000});
  await page.getByTestId('corridor-hold-skip').waitFor({state:'visible'});
  await page.keyboard.down('Space');
  try{await page.locator('section[data-phase="choose"]').waitFor({state:'attached'});}
  finally{await page.keyboard.up('Space');}
  await button(/左门/).click();
  await page.locator('[aria-label="牌局"]').waitFor({state:'attached',timeout:60000});
  await advance(41);
  const skip=page.getByTestId('trial-hold-skip');
  if(await skip.isVisible()){
    await page.keyboard.down('Space');
    try{await skip.waitFor({state:'hidden',timeout:10000});}
    finally{await page.keyboard.up('Space');}
  }
  for(let n=0;n<60;n++){
    const s=await state();
    if(s.trial)await key('Escape');
    if(!s.trial&&s.phase==='playerTurn'&&!s.locked)break;
    await advance(1);
  }
  for(let floor=0;floor<2;floor++){
    await wait(s=>s.levelIndex===floor&&s.phase==='playerTurn'&&!s.trial&&!s.locked);
    await setup(()=>panel.getByText('直接赢下这一关').click());
    await wait(s=>s.levelIndex===floor+1,45000);
    const skipChapter=page.getByRole('button',{name:'跳过',exact:true});
    if(await skipChapter.isVisible())await skipChapter.click();
    await wait(s=>s.levelIndex===floor+1&&s.phase==='playerTurn'&&!s.locked&&s.bossPose==='idle',60000);
  }
  async function capture(prefix){
    const deadline=Date.now()+90000;
    while(Date.now()<deadline){
      const s=await state();
      if(s.targetPickActive)break;
      if(s.bossTrump)await play.mouse.click([.25,.5]);
      else if(s.phase==='playerTurn'&&!s.locked){
        await setup(async()=>{
          await panel.getByLabel('目标点数').fill('21');
          await panel.getByText('应用').click();
        });
        await key('s');
      }
      else await wait(s=>s.targetPickActive||s.bossTrump||(s.phase==='playerTurn'&&!s.locked),45000);
      await advance(.38);
    }
    const before=await state();
    assert.equal(before.levelIndex,2);
    assert.ok(before.targetPickActive,JSON.stringify(before));
    await setup(()=>panel.getByText('实弹',{exact:true}).click());
    await key('f');
    // Compositor captures take time; avoid waiting for a second short phase
    // inside the same 1.55 s motion after a screenshot.
    const fold=await wait(s=>s.bossPose==='struggle');
    await play.screenshot(prefix+'-struggle');
    const still=await wait(s=>s.bossPose==='still');
    assert.equal(still.headPitch,-.1);
    await play.screenshot(prefix+'-still');
    const seen=new Set();
    await wait(s=>{
      seen.add(s.bossPose);
      return s.bossPose==='idle'&&s.shot==='table';
    });
    assert.ok(seen.has('headTurn')||seen.has('recover'),[...seen].join(','));
    await advance(1);
    await play.screenshot(prefix+'-restored');
    return {start:fold.bossProgress,still:still.headPitch,return:[...seen]};
  }
  const first=await capture('third');
  await play.reload();
  await enterMenu();
  await button(/继续赴约/).click({timeout:45000});
  await wait(s=>s.levelIndex===2&&s.phase==='playerTurn',60000);
  await advance(10);
  return {first,reloaded:await capture('repeat')};
}
