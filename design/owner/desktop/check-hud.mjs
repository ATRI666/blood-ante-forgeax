// Observe the HUD through Chrome. Only viewport changes and normal key presses.
export async function checkHud({send, evaluate, report, record, screenshot, sleep, read}) {
  const viewport = async (width,height,touch) => {
    await send('Emulation.setTouchEmulationEnabled',{enabled:touch});
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    await sleep(900);
  };
  const keypress = async key => {
    const code = key === 'Escape' ? key : 'Key'+key.toUpperCase();
    for(const type of ['keyDown','keyUp']) await send('Input.dispatchKeyEvent',{type,key,code});
    report.actions.push(key);
  };
  const closeReveal = async () => {
    if(await evaluate('!!document.querySelector(\'[aria-label="敌方王牌"]\')?.getClientRects().length')){
      await keypress('Escape');
      await sleep(900);
    }
  };
  await closeReveal();
  report.layouts=[];
  for(const [w,h,touch] of [[1280,720,false],[1280,600,false],[1024,768,false],[844,390,true],[390,844,true],[844,390,true]]) {
    await viewport(w,h,touch);
    const name='hud-'+report.layouts.length+'-'+w+'x'+h;
    const data=await evaluate(`(() => {
      const gate=!!document.querySelector('[aria-label="旋转设备"]')?.getClientRects().length;
      const inputs=[...document.querySelectorAll('.ba-hud>nav button,.ba-hud>nav input')].map(el=>{
        const {left,top,right,bottom,width,height}=el.getBoundingClientRect();
        const hit=document.elementFromPoint(left+width/2,top+height/2);
        return {label:el.getAttribute('aria-label')||el.textContent,left,top,right,bottom,hit:el.contains(hit)};
      });
      return {gate,inputs,touch:matchMedia('(pointer: coarse)').matches};
    })()`);
    report.layouts.push({name,...data});
    await screenshot(name+'.png');
    if(w<h ? !data.gate : data.gate || data.inputs.length!==5 ||
      data.inputs.some(b=>!b.hit || b.left<0 || b.top<0 || b.right>w || b.bottom>h-26))
      throw Error('HUD bounds, occlusion or rotation failure: '+name);
  }
  await viewport(1280,720,false);
  for(const key of ['h','s']){
    await closeReveal();
    const state=await read();
    if(!state.heading?.includes('你的行动')) break;
    await keypress(key);
    await sleep(450);
    await record(key+'-early');
    await screenshot(key+'-early.png');
    await sleep(3200);
    await record(key);
    await screenshot(key+'.png');
  }
  await closeReveal();
  await sleep(1400);
  await record('final');
  await screenshot('final.png');
}
