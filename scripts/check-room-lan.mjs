import fs from 'node:fs';
import path from 'node:path';
const wd=process.env.BA_SCREENSHOTS;
export default async function diagnose(play){
 const page=play.page,home=page.url(),lan=process.env.BA_PREVIEW_URL;
 if(!lan||!wd) throw Error('Set BA_PREVIEW_URL and BA_SCREENSHOTS');
 const log=(...v)=>fs.appendFileSync(path.join(wd,'bench.txt'),JSON.stringify([new Date,...v])+'\n');
 const shot=async n=>page.screenshot({path:path.join(wd,n+'.png'),timeout:45000});
 page.on('pageerror',e=>log(String(e).slice(0,400)));
 page.on('console',m=>{if(['warning','error'].includes(m.type()))log(m.text().slice(0,4800))});
 async function enter(tag){
  const start=page.getByRole('button',{name:/走进走廊/});
  await page.locator('#ba-flight[data-audio-prompt], .ba-title').first().waitFor({state:'attached',timeout:90000});
  if(await page.locator('#ba-flight[data-audio-prompt]').isVisible())await page.mouse.click(60,70);
  await start.waitFor({state:'visible',timeout:180000});
  await shot(tag+'-hall');
  const measure = async label => log(tag,label, await page.evaluate(async () => {
    const canvases = Array.from(document.querySelectorAll('canvas')).sort((a,b)=> b.width*b.height-a.width*a.height);
    const c=canvases[0],video=document.createElement('video'),frames=[],rafTimes=[],fps=[];
    const stream=c.captureStream();video.muted=true;video.srcObject=stream;
    let live=true;function recv(t){if(live){frames.push(t); video.requestVideoFrameCallback(recv)}}
    video.requestVideoFrameCallback(recv);video.play().catch(()=>{});
    const t0=performance.now();
    await new Promise(resolve=>{function tick(t){rafTimes.push(t);
       if(rafTimes.length%16===1){const m=document.body.innerText.match(/FPS.?\s*([0-9.]+)/i);if(m)fps.push(m[1])}
       if(t-t0>5300)resolve();else requestAnimationFrame(tick)}requestAnimationFrame(tick)});
    live=false;video.pause();stream.getTracks().forEach(t=>t.stop());video.srcObject=null;
    function metrics(ts){let gaps=ts.slice(1).map((v,i)=>v-ts[i]).sort((a,b)=>a-b);return [ts.length,Math.round((ts.length-1)*10000/(ts.at(-1)-ts[0]))/10,Math.round(gaps[Math.floor(gaps.length*.95)])]}
    return {size:[c.width,c.height],fps,canvas:metrics(frames),browser:metrics(rafTimes),count:canvases.length}
  }));
  await measure('menu');
  await start.click();log('start');
  const skip=page.getByTestId('corridor-hold-skip');
  if(await skip.waitFor({state:'visible',timeout:10000}).then(()=>true,()=>false)){
   await page.keyboard.down('Space');try{await skip.waitFor({state:'hidden',timeout:12000}).catch(()=>{})}finally{await page.keyboard.up('Space')}
  }
  const door=page.getByRole('button',{name:/左门/});
  await door.waitFor({state:'visible',timeout:130000});await door.click();log("left");
  await page.waitForFunction(()=>document.body.textContent.includes("app-system-update-failed")||document.querySelector('[aria-label="牌局"]'),null,{timeout:155000});
  if(!await page.locator('[aria-label="牌局"]').count())throw Error((await page.locator('body').innerText()).slice(0,2200));log("inside");
  await shot(tag+'-first');
  const intro=page.getByTestId('narrative-hold-skip'); if(await intro.waitFor({state:'visible',timeout:9000}).then(()=>true,()=>false)) {await page.keyboard.down('Space');try{await intro.waitFor({state:'hidden',timeout:12000}).catch(()=>{})}finally{await page.keyboard.up('Space')}}
  await page.getByTestId('trial-hold-skip').waitFor({state:'visible',timeout:130000});
  log(tag,await page.evaluate(()=>({gpu:!!navigator.gpu,w:innerWidth,h:innerHeight,ui:document.body.innerText.slice(0,200)})));
  await shot(tag+'-early');
  await page.waitForFunction(()=>document.body.innerText.includes('还活着'),null,{timeout:14500}).catch(()=>{});
  await shot(tag+'-intro');
  await page.keyboard.down('Space');
  try{await page.getByTestId('trial-hold-skip').waitFor({state:'hidden',timeout:12000})}finally{await page.keyboard.up('Space')}
  await measure('deal');
  await page.waitForFunction(()=>document.body.innerText.includes('你的行动')||document.body.innerText.includes('你的回合'),null,{timeout:12000}).catch(()=>{});
  await shot(tag+'-table');
  await measure('match');await measure('match-2');
  await page.setViewportSize({width:896,height:600});await measure('small');
  await page.setViewportSize({width:1370,height:916});await measure('large');
  await shot(tag+'-after');
  if(!await page.getByRole('button',{name:/要牌/}).count()&&!await page.evaluate(()=>document.body.innerText.includes("你的行动"))) throw Error("No turn after opening");
 }
 const passed=[];
 for (const [tag,url] of [['lan',lan],['local',process.env.BA_LOCAL_URL]]){
 if(!url)continue;
 try{
 await page.setViewportSize({width:1370,height:916});
 await page.goto(url,{waitUntil:'domcontentloaded',timeout:45000});
 log('enter',await page.evaluate(()=>({gpu:!!navigator.gpu,webgl2:!!document.createElement('canvas').getContext('webgl2')})));
 await enter(tag);passed.push(tag);
 }catch(e){log(String(e));await shot(tag+'-error').catch(()=>{})}
 }
 if(!passed.length)throw Error('No completed matches')
 await page.setViewportSize({width:1280,height:720});await page.goto(home,{waitUntil:'domcontentloaded'});
 await page.locator('html[data-forgeax-input="open"]').waitFor({state:'attached',timeout:185000});
 if(await page.locator('#ba-flight[data-audio-prompt]').isVisible())await page.mouse.click(40,40);
 await page.getByRole('button',{name:/走进走廊/}).waitFor({state:'visible',timeout:45000});
 await play.screenshot("corridor");return {passed};
}