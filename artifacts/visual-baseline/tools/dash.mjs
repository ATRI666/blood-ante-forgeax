import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const url = process.argv[2];
const outDir = path.resolve(process.argv[3] ?? 'artifacts/item-wiring/attempt');
const debugPort = Number(process.argv[4] ?? 9421);
if (new URL(url).hostname !== '127.0.0.1') throw new Error('Local verification only');
if (fs.existsSync(outDir)) throw new Error('Choose a new evidence directory');
const mode = process.argv[5] ?? 'both';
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
  const { data } = await send('Page.captureScreenshot', { format: 'png', ...(name.startsWith('rush-')?{clip:{x:0,y:0,width:1280,height:720,scale:.45}}:name.startsWith('arm-')?{clip:{x:450,y:225,width:380,height:210,scale:1}}:{}) });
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
    await waitFor(s=>s.corridorPhase==='open','open',10000);
    const t0=Date.now();
    const frames=[];
    const onFrame=ev=>{
      const msg=JSON.parse(typeof ev.data==='string'?ev.data:Buffer.from(ev.data).toString('utf8'));
      if(msg.method!=='Page.screencastFrame')return;
      const {sessionId,data,metadata}=msg.params;
      void send('Page.screencastFrameAck',{sessionId});
      frames.push({ms:Date.now()-t0,ts:metadata.timestamp,data});
    };
    await sleep(610);
    ws.addEventListener('message',onFrame);
    await send('Page.startScreencast',{format:'jpeg',quality:88,maxWidth:768,maxHeight:432,everyNthFrame:1});
    await sleep(1650);
    await send('Page.stopScreencast');
    ws.removeEventListener('message',onFrame);
    frames.forEach(({data,ms,ts},i)=>{
      fs.writeFileSync(path.join(outDir,'dash-'+i+'.jpg'),Buffer.from(data,'base64'));
      report.actions.push({rush:i,ms,ts});
    });
    if(!frames.length)throw Error('No frames');
    await waitFor((s) => s.narrativeHidden === false, 'narrative visible', 180000);
    await record('narrative-running');await sleep(6500);await screenshot('intro.png');
  }
  await waitFor((s) => s.narrativeHidden === true && s.panelHidden === false, 'intro finished', 400000);
  const afterIntro = await record('after-intro');
  await screenshot('00-after-intro.png');

await waitFor(s=>s.buttons.some(t=>t.includes('要牌')),'turn',40000);await sleep(1300);await record('table');await screenshot('table.png');

const realClick=async(name,x,y)=>{
  const p={x,y},tag=await topAt(p);
  report.actions.push({name,x,y,tag});
  if(tag!=='CANVAS') throw Error(name+' hit '+tag);
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});
  await sleep(350);
  await screenshot(name+'-hover.png');
  await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,x,y,clickCount:1});
  await sleep(135);
  await screenshot(name+'-down.png');
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,x,y,clickCount:1});
  if(name==='hit'){
    const start=Date.now();
    for(let i=0;Date.now()-start<2000 && i<60;i++){
      await screenshot('arm-'+i+'.png');
      report.actions.push({frame:i,ms:Date.now()-start});
    }
  }else{await sleep(125);await screenshot(name+'-contact.png');await sleep(170);}await record(name);await screenshot(name+'.png');
};
const hand='[aria-label="王牌手牌"] button';
const names=()=>evaluate("Array.from(document.querySelectorAll("+JSON.stringify(hand)+"), b=>b.getAttribute('aria-label'))");
await sleep(2700);
const table=await read();
if(process.argv[7]==='trump'){
  await realClick('deck',282,626);
  await sleep(800);await screenshot('open.png');report.summary.names=await names();
  if(!report.summary.names.length)throw Error('hand missing');
  await clickAt({x:840,y:270},70);await sleep(700);
  if((await names()).length || (await read()).buttons.join()!==table.buttons.join())throw Error('cancel');
  report.summary.cancel=true;
  await realClick('again',282,626);await sleep(700);
  const chosen=await click(hand,1);
  await sleep(1100);const used=await record('used');await screenshot('used.png');
  if((await names()).length || used.buttons.join()===table.buttons.join())throw Error('use not proven');
  report.summary.choice=chosen.text;
}else{
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:715,y:657});
  await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,x:715,y:657,clickCount:1});
  await sleep(200);
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',buttons:1,x:555,y:657});
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,x:555,y:657,clickCount:1});
  await sleep(500);const drag=await record('drag-cancel');
  if(drag.heading!==table.heading||drag.playerLine!==table.playerLine)throw Error('cross-key drag accepted');
  await click('[aria-label="牌局"] button',table.buttons.indexOf('暂停'));
  await waitFor(s=>s.buttons.includes('继续'),'pause',3000);
  await realClick('locked',555,657);
  const locked=await read();
  if(!locked.buttons.includes('继续')||locked.playerLine!==table.playerLine)throw Error('pause guard failed');
  await click('[aria-label="牌局"] button',locked.buttons.indexOf('继续'));
  await waitFor(s=>s.buttons.includes('要牌'),'resume',3000);
  report.summary.guard=true;
  await realClick('hit',555,657);
  const h=await waitFor(s=>s.playerLine!==table.playerLine && s.heading?.includes('你的行动') && s.buttons.includes('停牌'),'hit changed cards',20000);
  await sleep(1250);await screenshot('returned.png');await record('returned');
  await realClick('stand',715,657);
  await waitFor(s=>!s.heading?.includes('你的行动'),'stand advances',4000);
  report.summary.hitStand=true;
  await sleep(2950);await record('revealed');await screenshot('revealed.png');
}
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
