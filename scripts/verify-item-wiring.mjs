// 真实 Chrome（无头 + 真实 GPU）验收：道具模型是否落进栏格 / 补给托盘。
// 只用 CDP 的真实指针事件与只读 DOM；不注入任何游戏状态、HP、弹膛、RNG 或 localStorage。
// 玩法：走廊 → 入场 → 用面板按钮真实打完若干回合，直到道具出现在栏格或补给托盘。
// 用法：node scripts/verify-item-wiring.mjs <url> <outDir> [debugPort] [click|supply|both|transition|hover|magnifier|gloves] [本轮独立 Chrome 配置目录名，仅用于游戏内右门续档]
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
    offeredTrial: !!q('[data-trial-rule].visible')?.textContent.includes('点击「要牌」'),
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
async function checkHover(s, mode) {
  const wanted = mode === 'magnifier' ? '放大镜' : mode === 'gloves' ? '窃贼手套' : '';
  if (wanted && !s.buttons.includes(wanted)) return false;
  await move([615,350],450);
  await screenshot('hover-before.png');
  const found = await locateItem(playerCells, title => title.startsWith(wanted) && title.endsWith('你的道具'));
  if (!found) {
    await screenshot('hover-missing.png');
    throw new Error('No tooltip for ' + (wanted || 'player item'));
  }
  const {cell, tip} = found;
  if (!tip.text || tip.left < 0 || tip.top < 0 || tip.right > 1280 || tip.bottom > 720) throw new Error('Empty or clipped tooltip');
  const [x,y] = cell;
  await sleep(300);
  await record('hover-on', found);
  await screenshot('hover-on.png');
  const off = await move([615,350],550);
  await record('hover-off');
  await screenshot('hover-off.png');
  if (off.tip || off.buttons.join() !== s.buttons.join()) throw new Error('hover did not clear cleanly');
  report.summary.hover = found;
  if (mode === 'hover') {
    const foe = await locateItem(bossCells, title => title.endsWith('对手'));
    if (foe) {
      await screenshot('hover-opponent.png');
      await record('hover-opponent',foe);
      report.summary.opponent = foe;
    }
    await move(cell);
    await send('Input.dispatchMouseEvent',{ type:'mousePressed', x, y, buttons:1, button:'left', clickCount:1 });
    await send('Input.dispatchMouseEvent',{ type:'mouseMoved', x:x+18, y, buttons:1, button:'left' });
    await sleep(100);
    await send('Input.dispatchMouseEvent',{ type:'mouseReleased', x:x+18, y, buttons:0, button:'left', clickCount:1 });
    await sleep(900);
    const dragged = await record('after-drag');
    if (dragged.buttons.join() !== s.buttons.join() || dragged.playerLine !== s.playerLine) throw new Error('drag changed action state');
    if (!(await clickButton('点枪选目标'))) throw new Error('missing target button');
    await waitFor(t=>t.buttons.includes('射向对手'), 'armed', 5000);
    await move(cell,400);
    await clickAt({x,y});
    await sleep(600);
    const armed = await record('armed-item-click');
    await screenshot('armed-item-click.png');
    if (armed.tip || armed.buttons.some(b=>ITEM_NAMES.includes(b)) || !armed.buttons.includes('射向对手') || armed.playerLine !== s.playerLine) throw new Error('armed guard failed');
    report.summary.dragAndArmed = true;
    return true;
  }
  await move(cell);
  await clickAt({x,y});
  if (mode === 'magnifier') {
    await waitFor(t=>t.notice?.startsWith('放大镜') && /窥见(实弹|空膛)/.test(t.notice),'visible reading',3500,100);
    await sleep(750);
    const reveal = await record('revealed');
    await screenshot('magnifier-result.png');
    await waitFor(t=>t.buttons.includes('点枪选目标') && !t.notice,'return to table and clear notice',13000);
    await screenshot('magnifier-return.png');
    report.summary.reading = reveal.notice;
    return true;
  }
  await waitFor(t=>t.buttons.includes('取消窃取'),'enter steal',3500);
  await clickAt({x,y});
  await waitFor(t=>!t.buttons.includes('取消窃取') && t.buttons.includes('窃贼手套'),'cancel steal',3500);
  await clickAt({x,y});
  await waitFor(t=>t.buttons.includes('取消窃取'),'reselect',3500);
  const victim = await locateItem(bossCells, title => title.endsWith('点击窃取') && !title.startsWith('镇定剂'));
  if (!victim) throw new Error('no eligible item');
  await screenshot('steal-hover.png');
  await clickAt({x:victim.cell[0],y:victim.cell[1]});
  await waitFor(t=>t.notice?.includes('偷走了') && !t.buttons.includes('取消窃取'),'steal result',3500);
  await record('steal-result',victim);
  await screenshot('steal-result.png');
  report.summary.stolen = victim;
  return true;
}

const ITEM_NAMES = ['放大镜', '镇定剂', '锯子', '手铐', '护心镜', '重锤', '借据', '窃贼手套'];
const report = { url, startedAt: new Date().toISOString(), steps: [], actions: [], summary: {} };
const record = async (name, extra = {}) => {
  const state = await read();
  report.steps.push({ name, at: new Date().toISOString(), state, ...extra });
  log('step', name, JSON.stringify({ heading: state.heading, buttons: state.buttons, supply: state.supply }).slice(0, 400));
  return state;
};
const parseTotal = (line) => {
  const m = /·\s*(\d+)\s*\//.exec(line ?? '');
  return m ? Number(m[1]) : null;
};

try {
  await send('Page.navigate', { url });
  await sleep(4000);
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

  await waitFor((s) => s.corridorButtons.length > 0, 'corridor ready');
  await click('[aria-label="走廊"] button', 0);
  await sleep(2500);
  const skipWalk = await evaluate(`(() => {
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
  if (resumeName) {
    await record('resume-door');
    await screenshot('resume-door.png');
    await click('[aria-label="走廊"] button', 1);
    await waitFor(s=>s.heading?.startsWith('深渊执刑者') && s.panelHidden === false,'third floor from right door',35000);
  } else {
    await click('[aria-label="走廊"] button', 0);
    await waitFor((s) => s.narrativeHidden === false, 'narrative visible', 180000);
    await record('narrative-running');
    const opening = await waitFor(s => s.offeredTrial || (s.narrativeHidden && !s.panelHidden), 'trial choice', 400000);
    if (opening.offeredTrial) {
      await send('Input.dispatchKeyEvent', {type:'keyDown', key:'s', code:'KeyS'});
      await send('Input.dispatchKeyEvent', {type:'keyUp', key:'s', code:'KeyS'});
    }
  }
  await waitFor((s) => s.narrativeHidden === true && s.panelHidden === false, 'intro finished', 400000);
  const afterIntro = await record('after-intro');
  await screenshot('00-after-intro.png');

  // ── 真实打牌：直到道具出现在栏格（targeting 阶段的道具按钮）或补给托盘出现候选 ──
  const attempts = [];
  let blockedSince = 0;
  const deadline = Date.now() + (resumeName ? 3 : mode === 'gloves' ? 6 : 11) * 60 * 1000;
  let lastSig = '';
  let shots = 0;
  let rounds = 0;
  let itemButtons = null;
  let supplySeen = null;
  let idle = 0;
  while (Date.now() < deadline) {
    const s = await read();
    const sig = JSON.stringify([s.heading, s.playerLine, s.dealerLine, s.supply, s.notice, s.buttons, s.narrativeHidden]);
    if (sig !== lastSig) {
      lastSig = sig;
      idle = 0;
      report.steps.push({ name: 'state', at: new Date().toISOString(), state: s });
      log('state', JSON.stringify({ heading: s.heading, player: s.playerLine, buttons: s.buttons, supply: s.supply }).slice(0, 400));
      if (shots < 24) await screenshot(`s${String(++shots).padStart(3, '0')}.png`);
    } else {
      idle += 1;
    }

    const nextLevel = s.heading?.startsWith('赌命收账人');
    if (nextLevel && s.buttons.includes('点枪选目标') && !report.summary.nextReady) {
      report.summary.nextReady = await record('next-level-ready');
      await screenshot('next-level-ready.png');
    }
    if (nextLevel && s.heading.endsWith('选择枪口') && !s.buttons.includes('点枪选目标')) {
      if (!blockedSince) blockedSince = Date.now();
      if (Date.now() - blockedSince > 20000) {
        await record('next-level-wait');
        await screenshot('next-level-wait.png');
        break;
      }
    } else blockedSince = 0;
    const items = s.buttons.filter((b) => ITEM_NAMES.includes(b));
    if (interaction && items.length && s.buttons.includes('点枪选目标') && await checkHover(s,mode)) {
      report.summary.interaction = mode;
      break;
    }
    if (interaction && s.heading?.startsWith('深渊执刑者') && (resumeName ? !/血袋 [45]$/.test(s.dealerLine) : mode !== 'gloves' || s.buttons.includes('点枪选目标') || s.buttons.includes('重试本层') || /回合 [3-9] /.test(s.heading))) break;
    if (!interaction && mode !== 'transition' && items.length >= 1 && !itemButtons && s.buttons.includes('点枪选目标') &&
        !(items[0] === '镇定剂' && s.playerLine.endsWith(nextLevel ? '血袋 3' : '血袋 2'))) {
      itemButtons = items;
      await record('item-buttons-visible', { itemButtons: items });
      // 落格补间 0.34s + 机位回桌面：隔几秒连拍，确认模型确实在栏格里
      for (const [i, wait] of [1500, 2000, 3000].entries()) {
        await sleep(wait);
        await screenshot(`item-grid-${i + 1}.png`);
      }
      await record('item-settled');

      const point = items[0] === '镇定剂' ? { x: 808, y: 546 } : items[0] === '锯子' ? { x: 802, y: 545 } : { x: 820, y: 555 };
      report.summary.canvasClick = attempts;
      if (await topAt(point) !== 'CANVAS') throw new Error('test point not on canvas');
      for (const type of ['mousePressed', 'mouseReleased']) {
        await send('Input.dispatchMouseEvent', { type, ...point, button: 'right', buttons: type === 'mousePressed' ? 2 : 0, clickCount: 1 });
      }
      await sleep(650);
      const control = await record('after-right-click', { point });
      if (!control.buttons.includes(items[0])) throw new Error('right click changed item availability');
      for (const holdMs of [0, 550]) {
        const before = await read();
        const topBefore = await topAt(point);
        if (topBefore !== 'CANVAS') throw new Error('Canvas obscured by ' + topBefore);
        await clickAt(point, holdMs);
        const topAfter = await topAt(point);
        await sleep(1800);
        const after = await record('after-item-canvas-click', { point, holdMs, topBefore, topAfter });
        await screenshot('item-canvas-click-' + holdMs + '.png');
        const settled = await waitFor(st => st.buttons.includes('点枪选目标') || st.heading !== before.heading, 'item action finished', 20000);
        const gone = items.slice(0,1).filter(i => !settled.buttons.includes(i));
        attempts.push({ point, holdMs, topBefore, topAfter, before, after, settled, gone });
        log('click result', holdMs, topBefore, topAfter, gone);
        await screenshot('item-result-' + holdMs + '.png');
        if (gone.length || settled.heading !== before.heading) break;
      }
      if (mode === 'click' || supplySeen) break;
      continue;
    }
    if (!interaction && s.supply && !supplySeen && !nextLevel) {
      supplySeen = s.supply;
      await record('supply-offer');
      const start = Date.now();
      let closed = false;
      for (let i = 0; i < 35; i++) {
        const frame = await record('tray-' + i, { elapsedMs: Date.now() - start });
        await screenshot('supply-tray-' + String(i).padStart(2,'0') + '.png');
        if (!frame.supply) {
          await sleep(2000);
          await record('supply-closed');
          await screenshot('supply-closed.png');
          closed = true;
          break;
        }
        await sleep(230);
      }
      if (!closed) throw new Error('supply did not close');
      if (mode === 'supply') break;
      continue;
    }

    if (!interaction && nextLevel && (report.summary.nextReady || s.buttons.includes('重试本层') || s.heading.endsWith('清层'))) break;
    if (s.narrativeHidden === false) { await sleep(1000); continue; }
    if (s.buttons.includes('跳过处决')) { await clickButton('跳过处决'); await sleep(700); continue; }
    if (s.buttons.includes('要牌')) {
      const total = parseTotal(s.playerLine);
      const target = Number(/\/(\d+)/.exec(s.playerLine)?.[1] || 21);
      const take = s.buttons.filter(b => b.startsWith('索牌·') && '一二三四五六七'.indexOf(b.at(-1)) + 1 <= target - total).sort((a,b) => '一二三四五六七'.indexOf(b.at(-1)) - '一二三四五六七'.indexOf(a.at(-1)))[0];
      const label = take || (total !== null && total < target - 4 ? '要牌' : '停牌');
      if (await clickButton(label)) report.actions.push({ at: new Date().toISOString(), action: label, total });
      await sleep(700);
      continue;
    }
    if (s.buttons.includes('停牌')) {
      if (await clickButton('停牌')) report.actions.push({ at: new Date().toISOString(), action: '停牌' });
      await sleep(700);
      continue;
    }
    if (s.buttons.includes('点枪选目标')) {
      if (await clickButton('点枪选目标')) report.actions.push({ at: new Date().toISOString(), action: '点枪选目标' });
      await sleep(900);
      continue;
    }
    if (s.buttons.includes('射向对手')) {
      if (await clickButton('射向对手')) {
        rounds += 1;
        report.actions.push({ at: new Date().toISOString(), action: '射向对手', rounds });
      }
      await sleep(1500);
      continue;
    }
    if (s.buttons.includes('重试本层')) {
      if (await clickButton('重试本层')) report.actions.push({ at: new Date().toISOString(), action: '重试本层' });
      await sleep(2500);
      continue;
    }
    if (s.buttons.includes('继续')) {
      if (await clickButton('继续')) report.actions.push({ at: new Date().toISOString(), action: '继续' });
      await sleep(800);
      continue;
    }
    if (idle > 40) { await sleep(1000); idle = 0; }
    await sleep(600);
  }

  report.summary = {
    ...report.summary,
    afterIntroButtons: afterIntro.buttons,
    roundsShotAtBoss: rounds,
    itemButtons,
    supplySeen,
    actions: report.actions.length,
    screenshots: fs.readdirSync(outDir).filter(f => f.endsWith('.png')).length,
  };
  report.summary.fastConsumed = attempts.some(a => !a.holdMs && a.gone.length && a.before.heading === a.settled.heading && a.settled.buttons.includes('点枪选目标'));
  report.summary.traySequence = ['门前补给', '对手补给'].every(phase => report.steps.some(s => s.name.startsWith('tray-') && s.state.heading?.endsWith(phase) && s.state.supply)) && report.steps.some(s => s.name === 'supply-closed' && !s.state.supply);
  if (interaction && report.summary.interaction !== mode) report.error = mode + ' not covered';
  if (!interaction && report.summary.nextReady) {
    if (await clickButton('点枪选目标')) {
      await waitFor(s => s.buttons.includes('射向对手') && s.buttons.includes('射向自己'), 'next-level action', 8000);
      report.summary.nextAction = await record('next-level-action');
      await screenshot('next-level-action.png');
    }
  }
  if ((mode === 'both' || mode === 'transition') && !report.summary.nextAction) report.error = 'next-level input not verified';
  if ((mode === 'both' || mode === 'click') && !report.summary.fastConsumed) report.error = (report.error || '') + ' fast item consumption unverified';
  if (!interaction && mode !== 'click' && !report.summary.traySequence) report.error = (report.error || '') + ' supply sequence unverified';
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
