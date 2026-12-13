import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const url = process.argv[2];
const outDir = path.resolve(process.argv[3] ?? 'artifacts/item-wiring/attempt');
const debugPort = Number(process.argv[4] ?? 9421);
if (new URL(url).hostname !== '127.0.0.1') throw new Error('Local verification only');
if (fs.existsSync(outDir)) throw new Error('Choose a new evidence directory');
const mode = process.argv[5]==='--presentation'?'both':process.argv[5] ?? 'both';
const interaction = ['hover','magnifier','gloves'].includes(mode);
if (!interaction && !['click', 'supply', 'both', 'transition'].includes(mode)) throw new Error('invalid probe mode');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
fs.mkdirSync(path.dirname(outDir), { recursive: true });
const resumeName = process.argv[6];
if (resumeName && (!interaction || !/^chrome-profile-\d+-[a-z0-9]{6}$/i.test(resumeName) ||
    !fs.existsSync(path.join(path.dirname(outDir),resumeName)))) throw new Error('Unknown probe profile');
const profile = resumeName ? path.join(path.dirname(outDir),resumeName) : fs.mkdtempSync(path.join(path.dirname(outDir), 'chrome-profile-' + debugPort + '-'));
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(profile, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(`[${new Date().toISOString().slice(11, 19)}]`, ...a);

const chrome = spawn(CHROME, [
  '--headless=new',
  `--remote-debugging-port=${debugPort}`,
  `--user-data-dir=${profile}`,
  '--window-size=1280,720',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-extensions',
  '--mute-audio',
  // 真实 GPU（ANGLE/D3D11）。SwiftShader 实测走廊只有 ~1.45 fps，不得用于验收。
  '--ignore-gpu-blocklist',
  '--enable-webgl',
  'about:blank',
], { stdio: ['ignore', 'pipe', 'pipe'] });
let chromeErr = '';
chrome.stderr.on('data', (d) => { chromeErr += String(d); if (chromeErr.length > 20000) chromeErr = chromeErr.slice(-20000); });

async function waitForDebugger() {
  for (let i = 0; i < 100; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* 还没起来 */ }
    await sleep(200);
  }
  throw new Error('chrome debugger not ready:\n' + chromeErr.slice(-2000));
}
const wsUrl = await waitForDebugger();
const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });

let nextId = 1;
const pending = new Map();
const exceptions = [];
const consoleMessages = [];
const failedRequests = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'));
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
    return;
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    exceptions.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
  } else if (msg.method === 'Runtime.consoleAPICalled') {
    consoleMessages.push({ type: msg.params.type, text: msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300) });
  } else if (msg.method === 'Network.loadingFailed') {
    failedRequests.push({ requestId: msg.params.requestId, errorText: msg.params.errorText, canceled: msg.params.canceled ?? false });
  }
});
const send = (method, params = {}) => {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
};
const evaluate = async (expression) => {
  const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (res.exceptionDetails) throw new Error('evaluate failed: ' + (res.exceptionDetails.exception?.description ?? res.exceptionDetails.text));
  return res.result.value;
};

await send('Page.enable');
await send('Runtime.enable');
await send('Network.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

// 只读 DOM：面板子元素顺序为 heading / player / dealer / supply / hint / notice / actions
const READ = `(() => {
  const q = (s) => document.querySelector(s);
  const corridor = q('[aria-label="走廊"]');
  const narrative = q('[aria-label="叙事"]');
  const panel = q('[aria-label="牌局"]');
  const tip = q('[aria-label="道具说明"]');
  const child = (index) => (panel && panel.children[index] ? panel.children[index].textContent : null);
  return {
    recovering:[...document.querySelectorAll('div')].some(x=>x.style.zIndex==='62'&&Number(x.style.opacity)>0),
    film:[...document.querySelectorAll('section')].find(el=>el.querySelector(':scope > canvas')&&el.getBoundingClientRect().width>0)?.getAttribute('aria-label')??null,
    corridorPhase: corridor ? corridor.dataset.phase ?? null : null,
    corridorButtons: corridor ? [...corridor.querySelectorAll('button')].map((b) => b.textContent) : [],
    narrativeHidden: narrative ? narrative.hidden : null,
    panelHidden: panel ? panel.hidden : null,
    tip: tip && !tip.hidden ? { title: tip.firstElementChild.textContent, text: tip.lastElementChild.textContent, ...tip.getBoundingClientRect().toJSON() } : null,
    heading: child(0),
    playerLine: child(1),
    dealerLine: child(2),
    supply: child(3),
    hint: child(4),
    notice: child(5),
    buttons: panel ? [...panel.querySelectorAll('button')].map((b) => b.textContent) : [],
    canvas: (() => { const c = document.querySelector('canvas'); return c ? { w: c.width, h: c.height } : null; })(),
  };
})()`;
const read = () => evaluate(READ);

const topAt = p => evaluate('document.elementFromPoint(' + p.x + ',' + p.y + ')?.tagName');
async function screenshot(name) {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(outDir, name), Buffer.from(data, 'base64'));
  log('screenshot', name);
}
async function waitFor(pred, desc, timeoutMs = 180000, intervalMs = 300) {
  const started = Date.now();
  for (;;) {
    const s = await read();
    if (pred(s)) return s;
    if (Date.now() - started > timeoutMs) throw new Error(`timeout: ${desc} last=${JSON.stringify(s).slice(0, 700)}`);
    await sleep(intervalMs);
  }
}
/** 真实指针点击：先确认目标确实在最上层，再用 CDP 输入事件按下 / 抬起。 */
async function clickAt(point, holdMs = 0) {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', buttons: 1, clickCount: 1 });
  if (holdMs) await sleep(holdMs);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', buttons: 0, clickCount: 1 });
}
async function click(selector, index = 0) {
  let point = null; let last = null;
  for (let i = 0; i < 240; i += 1) {
    const p = await evaluate(`(() => {
      const el = [...document.querySelectorAll(${JSON.stringify(selector)})][${index}];
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return { pending: true, text: el.textContent };
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const hit = document.elementFromPoint(cx, cy);
      return { x: cx, y: cy, text: el.textContent, hitOk: !!hit && (hit === el || el.contains(hit)) };
    })()`);
    if (p && p.hitOk) { point = p; break; }
    last = p;
    await sleep(400);
  }
  if (!point) throw new Error(`click target never top-most: ${selector}[${index}] last=${JSON.stringify(last).slice(0, 200)}`);
  await clickAt(point);
  log('click', JSON.stringify(point.text).slice(0, 40));
  return point;
}
const report = { url, startedAt: new Date().toISOString(), steps: [], actions: [], summary: {} };
try {
  await send('Page.navigate', { url });
  await sleep(750); await screenshot('loading.png');await sleep(3250);
  const browser = await (await fetch('http://127.0.0.1:' + debugPort + '/json/version')).json();
  const gpuSocket = new WebSocket(browser.webSocketDebuggerUrl);
  try {
    report.renderer = await new Promise((resolve, reject) => {
      gpuSocket.onopen = () => gpuSocket.send(JSON.stringify({ method: 'SystemInfo.getInfo', id: 1 }));
      gpuSocket.onerror = () => reject(new Error('GPU query failed'));
      gpuSocket.onmessage = e => resolve(JSON.parse(e.data).result?.gpu?.auxAttributes?.glRenderer);
    });
  } finally { gpuSocket.close(); }
  log('renderer', report.renderer);
  if (!report.renderer || /swiftshader|llvmpipe|basic render/i.test(report.renderer)) throw new Error('hardware renderer unavailable');
const record = async (name, extra = {}) => {
  const state = await read();
  report.steps.push({ name, at: new Date().toISOString(), state, ...extra });
  log('step', name, JSON.stringify({ heading: state.heading, buttons: state.buttons, supply: state.supply }).slice(0, 400));
  return state;
};
  await waitFor((s) => s.corridorButtons.length > 0, 'corridor ready');
  await screenshot('start.png');await click('[aria-label="走廊"] button', 0);
  await sleep(2500);
  await screenshot('corridor.png');const skipWalk = await evaluate(`(() => {
    const b = [...document.querySelectorAll('[aria-label="走廊"] button')].find((x) => x.textContent.includes('跳过'));
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  if (skipWalk) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: skipWalk.x, y: skipWalk.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: skipWalk.x, y: skipWalk.y, button: 'left', buttons: 1, clickCount: 1 });
    await sleep(1500);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: skipWalk.x, y: skipWalk.y, button: 'left', buttons: 0, clickCount: 1 });
  }
  await waitFor((s) => s.corridorPhase === 'choose', 'corridor choose');
  await screenshot('doors.png');if (resumeName) {
    await record('resume-door');
    await screenshot('resume-door.png');
    await click('[aria-label="走廊"] button', 1);
    await waitFor(s=>s.heading?.startsWith('深渊执刑者') && s.panelHidden === false,'third floor from right door',35000);
  } else {
    await click('[aria-label="走廊"] button', 0);
    await waitFor((s) => s.narrativeHidden === false, 'narrative visible', 180000);
    await record('narrative-running');await sleep(6500);await screenshot('intro.png');
  }
  await waitFor((s) => s.narrativeHidden === true && s.panelHidden === false, 'intro finished', 400000);
  const afterIntro = await record('after-intro');
  await screenshot('00-after-intro.png');

await waitFor(s=>s.buttons.some(t=>t.includes('要牌')),'turn',40000);await sleep(1300);await record('table');await screenshot('table.png');
/** 按文本点面板按钮（真实点击，不调用引擎动作）。 */
async function clickButton(text) {
  const point = await evaluate(`(() => {
    const panel = document.querySelector('[aria-label="牌局"]');
    if (!panel) return null;
    const el = [...panel.querySelectorAll('button')].find((b) => b.textContent === ${JSON.stringify(text)});
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return { pending: true };
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const hit = document.elementFromPoint(cx, cy);
    return { x: cx, y: cy, text: el.textContent, hitOk: !!hit && (hit === el || el.contains(hit)) };
  })()`);
  if (!point || point.pending || !point.hitOk) return false;
  await clickAt(point);
  log('click button', text);
  return true;
}


// 1280×720 桌面机位。只以真实鼠标移动后出现的可见说明识别道具，不从按钮顺序推断重复格。
const playerCells = [[820,555],[937,555],[1055,555],[1170,555],[850,605],[980,605],[1110,605],[1240,605]];
const bossCells = [[761,442],[837,442],[916,442],[995,442],[750,405],[822,405],[894,405],[966,405]];
const move = async ([x,y], delay = 235) => {
  if (await topAt({ x, y }) !== 'CANVAS') throw new Error('occluded at ' + x + ',' + y);
  await send('Input.dispatchMouseEvent', { type:'mouseMoved', x, y });
  await sleep(delay);
  return read();
};
async function locateItem(cells, match) {
  for (const cell of cells) {
    const s = await move(cell);
    if (s.tip && match(s.tip.title)) return { cell, tip: s.tip };
  }
  return null;
}
const ITEM_NAMES = ['放大镜', '镇定剂', '锯子', '手铐', '护心镜', '重锤', '借据', '窃贼手套'];

const until=Date.now()+17*60*1000;
let last='',lastChange=Date.now(),sequence=0,won=false;
const tried=new Set();
const shot=async label=>screenshot(String(++sequence).padStart(3,'0')+'-'+label+'.png');
const logClick=async label=>{
  if(!await clickButton(label))return false;
  report.actions.push({action:label,at:new Date().toISOString()});await sleep(510);return true;
};
const full=process.argv.includes('--presentation');
const key=async(key,code,modifiers=0)=>{
  for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key,code,modifiers,windowsVirtualKeyCode:({Escape:27,Tab:9,ArrowLeft:37,ArrowDown:40,Enter:13,' ':32})[key]??key.toUpperCase().charCodeAt(0)});
  await sleep(180);
};
const issues=report.issues=[];
const verify=(ok,msg)=>{log(ok?'pass':'issue',msg);if(!ok)issues.push(msg)};
const dialog='dialog[open]';
const prefs=()=>evaluate("(()=>{const d=document.querySelector('dialog[open]');return [d?.querySelector('input')?.value,d?.querySelector('select')?.value]})()");
if(full){
  await logClick('规则');
  if(await evaluate("!!document.querySelector('dialog[open]')")){
    await shot('rules');
    verify(await evaluate("document.querySelector('dialog[open]').innerText.includes('二十一袋血契')"),'规则正文');
    await key('Tab','Tab',8);
    verify(await evaluate("document.activeElement.textContent==='返回'"),'Shift Tab 首尾循环');
    await key('Tab','Tab');
    verify(await evaluate("document.activeElement.textContent==='规则'"),'Tab 首尾循环');
    for(const [i,label,n] of [[1,'trumps',14],[2,'items',8],[3,'log',1],[4,'settings',1]]){
      await click(dialog+' nav button',i);await sleep(200);
      verify(await evaluate("document.querySelectorAll('dialog[open] article strong').length")===n,label+' entries');
      await shot(label);
    }
    await click(dialog+' input');await key('ArrowLeft','ArrowLeft');
    await click(dialog+' nav button',4);await key('Tab','Tab');await key('Tab','Tab');await key('Tab','Tab');await key('ArrowDown','ArrowDown');await key('Tab','Tab');
    report.settings=await prefs();verify(report.settings[1]==='high'&&report.settings[0]!=='90','音量和画质实际变更');log('settings',report.settings);
    await key('Escape','Escape');await sleep(450);
    verify(await evaluate("!document.querySelector('dialog[open]')"),'Escape 关闭手册');
    verify(await evaluate("document.activeElement.textContent==='规则'"),'焦点返回');
    verify((await read()).buttons.includes('停牌'),'手册退出恢复');
  }else verify(false,'手册入口');
  for(const [width,height,dpr,mobile] of [[1280,600,1,false],[390,844,2,true],[844,390,2,true],[1024,768,1,false],[1280,720,1,false]]){
    await send('Emulation.setTouchEmulationEnabled',{enabled:mobile,maxTouchPoints:5});
    await send('Emulation.setDeviceMetricsOverride',{width,height,mobile,deviceScaleFactor:dpr});
    await sleep(1100);await shot(width+'x'+height);
    const ui=await evaluate("['旋转设备','触屏操作','牌局'].map(name=>document.querySelector('[aria-label='+name+']')?.getBoundingClientRect().width>0)");
    verify(ui[0]===(height>width)&&ui[1]===(mobile&&width>height)&&ui[2]===(width>height),width+' layout '+ui);
  }
}
await logClick('暂停');await waitFor(s=>s.buttons.includes('继续'),'paused',3500);
await record('pause');await shot('pause');if(full)await key('Escape','Escape');else await logClick('继续');
await waitFor(s=>s.buttons.includes('停牌'),'resume',5000);report.summary.resumed=true;
let refreshed=false,keyboardHit=false,keyboardStand=false;
const films=new Set(),chapters=new Set();
let lastFilm=null;

while(Date.now()<until){
 const s=await read(),b=s.buttons;
 if(full && s.recovering && !report.summary.recovery){
   report.summary.recovery=true;
   await shot('blackout');await sleep(1720);await shot('down');await sleep(1650);await shot('rise');
   await sleep(2650);await shot('drain');continue;
 }
 if(s.film){
   if(s.film!==lastFilm){
     lastFilm=s.film;films.add(s.film);
     await sleep(1400);await record(s.film);await shot(s.film);
   }
   await sleep(300);continue;
 }
 lastFilm=null;
 if(s.panelHidden===false&&s.heading?.includes('你的行动')){
   const chapter=s.heading.split(' · ')[0];
   if(!chapters.has(chapter)){chapters.add(chapter);await shot(chapter)}
 }
 const sig=JSON.stringify([s.heading,s.playerLine,s.dealerLine,s.supply,b,s.notice,s.narrativeHidden]);
 if(sig!==last){
  last=sig;lastChange=Date.now();
  report.steps.push({at:new Date().toISOString(),name:'state',state:s});
  log(s.heading,s.playerLine,b.join(' '));
  if(s.supply || !s.narrativeHidden || /清层|失败|通关/.test(s.heading)||b.includes('点枪选目标')||s.notice && !s.notice.includes('没有这张'))await shot('state');
  fs.writeFileSync(path.join(outDir,'partial.json'),JSON.stringify(report));
 }
 if(Date.now()-lastChange>125000)throw Error('no progress');
 if(!s.narrativeHidden){
   if(s.heading?.includes('三层通关')&&!report.summary.endingB){
     await sleep(4350);await shot('endingB');report.summary.endingB=true;
   }else await sleep(1300);
   continue
 }
 if(await evaluate("!!document.querySelector('[aria-label=敌方王牌] .trump-card')")){
   await shot('enemy');await clickAt({x:1010,y:275},65);await sleep(450);continue;
 }
 if(b.includes('重新开始') && s.heading.includes('三层通关')){
   won=true;report.summary.won=true;await shot('victory');await logClick('重新开始');await waitFor(t=>t.narrativeHidden&&t.heading?.startsWith('锈蚀看门人')&&t.buttons.includes('停牌'),'restart',120000);
   await record('restart');await shot('restart');report.summary.restart=true;
   if(!full)break;
   continue;
 }
 if(won&&full){
   if(b.includes('重试本层')){
     await record('defeat');await shot('defeat');await logClick('重试本层');
     await waitFor(t=>t.buttons.includes('停牌')&&t.heading.startsWith('锈蚀看门人'),'real retry',65000);
     await record('retry');await shot('retry');report.summary.retry=true;
     await logClick('暂停');await waitFor(t=>t.buttons.includes('继续'),'pause after retry',4500);
     await logClick('返回走廊');await waitFor(t=>t.corridorPhase==='ready','back to corridor',90000);
     await sleep(5500);await shot('back');report.summary.back=true;break;
   }
   if(b.includes('停牌'))await logClick('停牌');
   else if(b.includes('点枪选目标'))await key('r','KeyR');
   else if(b.includes('跳过处决'))await key(' ','Space');
   else await sleep(340);
   continue;
 }
 if(b.includes('重试本层')){await shot('loss');await logClick('重试本层');await sleep(1800);continue}
 if(!refreshed && s.heading?.startsWith('赌命收账人') && b.includes('停牌')){
   await shot('before-refresh');await send('Page.reload',{ignoreCache:false});await sleep(3500);
   await waitFor(t=>t.corridorButtons.length,'reload',120000);await click('[aria-label="走廊"] button',0);
   await waitFor(t=>t.corridorPhase==='choose','doors',90000);await shot('resume-door');await click('[aria-label="走廊"] button',1);
   await waitFor(t=>t.heading?.startsWith('赌命收账人')&&t.buttons.includes('停牌'),'continued level2',90000);
   if(full&&report.settings){
     await logClick('设置');
     const saved=await prefs();verify(JSON.stringify(saved)===JSON.stringify(report.settings),'刷新后音量和画质 '+saved);
     await key('Escape','Escape');await sleep(500);
   }
   refreshed=true;report.summary.refresh=true;await record('level2-continued');await shot('continued');continue;
 }
 if(b.includes('停牌')){
   const m=/·\s*(\d+)\s*\/(\d+)/.exec(s.playerLine);
   if(!m)throw Error('unreadable score');
   const diff=Number(m[2])-Number(m[1]);
   const hit=Number(m[1])<17 && b.includes('要牌');
   if(full&&((hit&&!keyboardHit)||(!hit&&!keyboardStand))){
     if(hit)keyboardHit=true;else keyboardStand=true;
     await key(hit?'h':'s',hit?'KeyH':'KeyS');await sleep(320);
     const after=await record(hit?'H':'S');
     verify(after.playerLine!==s.playerLine||after.heading!==s.heading||!after.buttons.includes('停牌'),hit?'H 要牌':'S 停牌');
   }else if(full&&!tried.has(hit?'hit':'stand')&&s.heading.startsWith('锈蚀看门人')){
     const label=hit?'hit':'stand',x=hit?552:714,y=659;
     tried.add(label);
     await sleep(650);
     await move([x,y]);
     await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,buttons:1,button:'left',clickCount:1});
     await sleep(135);await shot(label+'-held');
     await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:640,y:580,buttons:1,button:'left'});
     await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:640,y:580,buttons:0,button:'left',clickCount:1});
     await sleep(440);
     const cancel=await record(label+'-dragged');
     const unchanged=cancel.playerLine===s.playerLine&&cancel.buttons.includes('停牌')&&cancel.heading===s.heading;
     verify(unchanged,label+' 拖出取消');
     if(!unchanged)continue;
     await clickAt({x,y},110);await sleep(120);await shot(label+'-pressed');
     await sleep(225);const after=await record(label+'-release');
     verify(after.playerLine!==s.playerLine||after.heading!==s.heading||!after.buttons.includes('停牌'),label+' 实体键生效');
   }else await logClick(hit?'要牌':'停牌');
   continue;
 }
 if(b.includes('点枪选目标')){
   if(full&&b.includes('窃贼手套')&&!tried.has('gloves')){
     tried.add('gloves');
     const glove=await locateItem(playerCells,t=>t.startsWith('窃贼手套'));
     if(glove){
       const [x,y]=glove.cell;
       await clickAt({x,y},90);
       await waitFor(t=>t.buttons.includes('取消窃取'),'enter steal',3500);
       await key('Escape','Escape');
       await waitFor(t=>t.buttons.includes('窃贼手套'),'cancel steal',3500);
       await clickAt({x,y},90);
       await waitFor(t=>t.buttons.includes('取消窃取'),'reselect',3500);
       const victim=await locateItem(bossCells,t=>t.endsWith('点击窃取'));
       if(victim){
         await shot('steal-hover');
         await clickAt({x:victim.cell[0],y:victim.cell[1]},90);
         await waitFor(t=>t.notice?.includes('偷走了'),'steal result',3500);
         await sleep(550);await shot('reach');
         await key('Escape','Escape');await sleep(550);
         verify((await read()).buttons.includes('继续'),'道具动作中暂停');
         await shot('action-pause');await key('Escape','Escape');
         await sleep(1300);await shot('take');
         await waitFor(t=>t.buttons.includes('点枪选目标'),'release after item',14000);
         await shot('steal-result');report.summary.stolen=victim.tip.title;
       }else await key('Escape','Escape');
     }
     verify(!!report.summary.stolen,'手套实体窃取与恢复');
     continue;
   }
   await logClick('点枪选目标');continue
 }
 const next=['取消窃取','射向对手','跳过处决','继续'].find(x=>b.includes(x));
 if(next){await logClick(next);continue}
 await sleep(380);
}
report.summary.films=[...films];report.summary.chapters=[...chapters];
report.summary.won=won;
if(!won)throw Error('victory not reached');
if(full&&(!films.has('补针')||!report.summary.retry||!films.has('赎契')||!films.has('章节过场')||chapters.size!==3||issues.length||exceptions.length||failedRequests.length))throw Error('review evidence: '+JSON.stringify({issues,exceptions,failedRequests,summary:report.summary}));
} catch (error) {
  report.error = String(error?.stack ?? error);
  log('ERROR', report.error);
  try { const s = await read(); log('last', JSON.stringify(s).slice(0, 800)); } catch { /* ignore */ }
} finally {
  if (report.summary) report.summary.screenshots = fs.readdirSync(outDir).filter(f => f.endsWith('.png')).length;
  report.finishedAt = new Date().toISOString();
  report.exceptions = exceptions;
  report.consoleMessages = consoleMessages;
  report.failedRequests = failedRequests;
  report.chromeStderrTail = chromeErr.slice(-1200);
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  log('report written', path.join(outDir, 'report.json'));
  try { ws.close(); } catch { /* ignore */ }
  chrome.kill();
  await sleep(500);
  process.exit(report.error ? 1 : 0);
}
