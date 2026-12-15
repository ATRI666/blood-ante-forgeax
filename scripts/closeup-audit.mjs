import assert from 'node:assert/strict';

// Exercise the existing in-game chapter controls, then watch the actual hit and camera handoff.
export default async function closeupAudit(play) {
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

  const samples=[];
  const compact=s=>[s.levelIndex+1,s.round,s.phase,s.shot,s.total,s.bossPose,s.items.length,s.cameraSettled,s.reloadBusy,s.grantBusy,s.cardsBusy,s.dealPending];
  const observe=async(name,pred,timeout=60000)=>{
    const seen=[],start=Date.now();
    const got=await wait(s=>{
      if(!s.tableReady||!s.items)return false;
      if(s.phase==='dealing'||s.phase==='playerTurn'){
        assert.equal(s.shot,'table',name);
        assert.ok(s.cameraSettled&&!s.reloadBusy&&!s.grantBusy,name);
        if(s.phase==='playerTurn')assert.ok(!s.dealPending&&!s.cardsBusy,name);
      }
      if(s.phase==='preparing')assert.equal(s.total,0,name);
      const row=compact(s),key=JSON.stringify(row);
      if(!seen.length||seen.at(-1)[1]!==key)seen.push([Date.now()-start,key]);
      return pred(s);
    },timeout);
    samples.push({name,seen,got:compact(got)});
    return got;
  };
  await wait(s=>s.phase==='playerTurn'&&!s.trial&&!s.locked&&s.levelIndex===0);
  for(let turn=0;turn<2;turn++){
    let ready=false;
    for(let i=0;i<30;i++){
      const s=await wait(s=>s.targetPickActive||s.bossTrump||(s.phase==='playerTurn'&&!s.locked),45000);
      if(s.targetPickActive){ready=true;break;}
      if(s.bossTrump)await play.mouse.click([.25,.5]);
      else{
        await setup(async()=>{
          await panel.getByLabel('目标点数').fill('21');
          await panel.getByText('应用').click();
        });
        await key('s');
      }
      await advance(.38);
    }
    assert.ok(ready);
    await setup(()=>panel.getByText('空膛',{exact:true}).click());
    const r=(await state()).round;
    await key('r');
    if(turn===1){
      await observe('bullet-closeup',s=>s.shot==='bulletTray'&&s.cameraSettled&&s.phase==='preparing');
      await key('h');
      await play.screenshot('reload-tray');
      await observe('supply',s=>s.phase==='preparing'&&s.grantBusy&&!s.reloadBusy&&s.cameraSettled&&s.shot==='table');
      await play.screenshot('supply');
    }
    await observe('round-'+turn,s=>s.round>r&&s.total>0);
    if(turn===1)await play.screenshot('reload-first-card');
    await observe('ready-'+turn,s=>s.phase==='playerTurn'&&!s.locked);
    if(turn===1)await play.screenshot('reload-turn');
  }
  await advance(5);
  for(let floor=0;floor<2;floor++){
    await wait(s=>s.levelIndex===floor&&s.phase==='playerTurn'&&!s.trial&&!s.locked);
    await setup(()=>panel.getByText('直接赢下这一关').click());
    await wait(s=>s.levelIndex===floor+1,45000);
    const skipChapter=page.getByRole('button',{name:'跳过',exact:true});
    if(await skipChapter.isVisible())await skipChapter.click();
    if(floor===1){
      await observe('tally',s=>s.shot==='tally'&&s.cameraSettled&&s.phase==='preparing');
      await key('s');
      await play.screenshot('third-tally');
      await page.getByText('现在，我就是她',{exact:true}).first().waitFor({state:'visible',timeout:16000});
      const clue=await state();
      assert.equal(clue.phase,'preparing');
      assert.equal(clue.total,0);
    }
    await observe('level-'+(floor+2)+'-deal',s=>s.levelIndex===floor+1&&s.round===1&&s.total>0);
    if(floor===1)await play.screenshot('third-first-card');
    await observe('level-'+(floor+2)+'-turn',s=>s.phase==='playerTurn'&&!s.locked);
    if(floor===1)await play.screenshot('third-player-turn');
  }
  await advance(5);
  await play.reload();
  await enterMenu();
  await button(/继续赴约/).click({timeout:45000});
  await observe('resume-tally',s=>s.shot==='tally'&&s.cameraSettled);
  await observe('resume-turn',s=>s.levelIndex===2&&s.phase==='playerTurn');
  await play.screenshot('resume-ready');
  return {samples,final:compact(await state())};
}
