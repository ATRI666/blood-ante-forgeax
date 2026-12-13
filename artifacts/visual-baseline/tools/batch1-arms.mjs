import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * 第一批手部验收：真实 Chrome + 硬件 GPU，只用真实鼠标输入。
 *
 * 覆盖：
 * - 玩家实体键（要牌 / 停牌）按下时的前景按键手（006 第 19、20 行）
 * - 首领按键：首层真臂 IK（左臂停牌 / 右臂要牌）、二三层程序手（006 第 21、38 行）
 * - 前景双手静止位（006 第 13 行）
 *
 * 用法：node artifacts/visual-baseline/tools/batch1-arms.mjs <url> <outDir> [debugPort]
 * 不注入状态、不派发内部事件、不改存档。
 */
const url = process.argv[2];
const outDir = path.resolve(process.argv[3] ?? 'artifacts/visual-baseline/native/batch1-arms');
const debugPort = Number(process.argv[4] ?? 9471);
if (new URL(url).hostname !== '127.0.0.1') throw new Error('Local verification only');
if (fs.existsSync(outDir)) throw new Error('Choose a new evidence directory');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
fs.mkdirSync(path.dirname(outDir), { recursive: true });
const profile = fs.mkdtempSync(path.join(path.dirname(outDir), 'chrome-profile-' + debugPort + '-'));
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
/** 引擎启动失败的控制台告警：出现后立即结束等待，不再空转到超时。 */
let fatalText = null;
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
    const text = msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 3000);
    consoleMessages.push({ type: msg.params.type, text });
    if (text.includes('[ForgeAX game failure]')) fatalText = text;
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
  const child = (index) => (panel && panel.children[index] ? panel.children[index].textContent : null);
  return {
    corridorPhase: corridor ? corridor.dataset.phase ?? null : null,
    corridorButtons: corridor ? [...corridor.querySelectorAll('button')].map((b) => b.textContent) : [],
    narrativeHidden: narrative ? narrative.hidden : null,
    narrativeText: narrative ? narrative.textContent : null,
    panelHidden: panel ? panel.hidden : null,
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
const topAt = (p) => evaluate('document.elementFromPoint(' + p.x + ',' + p.y + ')?.tagName');

let shotCount = 0;
async function shot(name, clip, format = 'png', scale = 1) {
  const params = { format };
  if (clip) params.clip = { ...clip, scale };
  if (format === 'jpeg') params.quality = 88;
  const { data } = await send('Page.captureScreenshot', params);
  const file = `${String(++shotCount).padStart(4, '0')}-${name}.${format === 'jpeg' ? 'jpg' : 'png'}`;
  fs.writeFileSync(path.join(outDir, file), Buffer.from(data, 'base64'));
  return file;
}
/** 首领与它的两个按键所在的画面区域。 */
const BOSS_CLIP = { x: 340, y: 170, width: 600, height: 380 };
/** 玩家两个实体键与按键手所在的画面区域。 */
const PLAYER_CLIP = { x: 380, y: 500, width: 520, height: 220 };

async function waitFor(pred, desc, timeoutMs = 180000, intervalMs = 300) {
  const started = Date.now();
  for (;;) {
    if (fatalText) throw new Error('game failed to start: ' + fatalText.slice(0, 1200));
    const s = await read();
    if (pred(s)) return s;
    if (Date.now() - started > timeoutMs) throw new Error(`timeout: ${desc} last=${JSON.stringify(s).slice(0, 700)}`);
    await sleep(intervalMs);
  }
}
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

const report = {
  url, startedAt: new Date().toISOString(), steps: [], actions: [], bursts: [], summary: {},
};
const record = async (name, extra = {}) => {
  const state = await read();
  report.steps.push({ name, at: new Date().toISOString(), state, ...extra });
  log('step', name, JSON.stringify({ heading: state.heading, player: state.playerLine, dealer: state.dealerLine, buttons: state.buttons }).slice(0, 400));
  return state;
};

/** 录帧：在给定时间内连续截取同一区域，并顺带读一次对手台词，用于判定这次是停牌还是要牌。 */
const BARK_TEXT = `document.body.innerText ?? ''`;
async function burst(label, clip, seconds, format = 'jpeg', scale = 1) {
  const started = Date.now();
  const frames = [];
  const barks = new Set();
  let lastBarkPoll = 0;
  // 台词写在 `narration`（aria-live=polite，不在 aria-label="叙事" 层里），用整页可见文本取；
  // 同一句会重复出现，只有「从无到有」的跳变才算本次窗口内的新台词。
  let previous = await evaluate(BARK_TEXT);
  while (Date.now() - started < seconds * 1000) {
    const file = await shot(`${label}-f${frames.length}`, clip, format, scale);
    frames.push({ file, ms: Date.now() - started });
    if (Date.now() - lastBarkPoll > 120) {
      lastBarkPoll = Date.now();
      const text = await evaluate(BARK_TEXT);
      for (const bark of ['再来一张', '我不要了']) {
        if (text.includes(bark) && !previous.includes(bark)) barks.add(bark);
      }
      previous = text;
    }
  }
  report.bursts.push({ label, clip, seconds, frames: frames.length, barks: [...barks], at: new Date().toISOString(), scale });
  log('burst', label, frames.length, 'frames', [...barks].join('/'));
  return { frames, barks: [...barks] };
}

try {
  await send('Page.navigate', { url });
  await sleep(750); await shot('loading'); await sleep(3250);
  const browser = await (await fetch('http://127.0.0.1:' + debugPort + '/json/version')).json();
  const gpuSocket = new WebSocket(browser.webSocketDebuggerUrl);
  try {
    report.renderer = await new Promise((resolve, reject) => {
      gpuSocket.onopen = () => gpuSocket.send(JSON.stringify({ method: 'SystemInfo.getInfo', id: 1 }));
      gpuSocket.onerror = () => reject(new Error('GPU query failed'));
      gpuSocket.onmessage = (e) => resolve(JSON.parse(e.data).result?.gpu?.auxAttributes?.glRenderer);
    });
  } finally { gpuSocket.close(); }
  log('renderer', report.renderer);
  if (!report.renderer || /swiftshader|llvmpipe|basic render/i.test(report.renderer)) throw new Error('hardware renderer unavailable');

  await waitFor((s) => s.corridorButtons.length > 0, 'corridor ready');
  await shot('start');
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
  await shot('doors');
  await click('[aria-label="走廊"] button', 0);
  await waitFor((s) => s.narrativeHidden === false, 'narrative visible', 180000);
  await record('narrative-running');
  await sleep(6500); await shot('intro');
  await waitFor((s) => s.narrativeHidden === true && s.panelHidden === false, 'intro finished', 400000);
  await record('after-intro');
  await shot('after-intro');

  await waitFor((s) => s.buttons.some((t) => t.includes('要牌')), 'turn', 40000);
  await sleep(1300);
  const table = await record('table');
  await shot('table-idle');           // 前景双手静止位与桌面整体
  report.summary.table = { heading: table.heading, player: table.playerLine, dealer: table.dealerLine };

  // 实体键位置沿用 arm-contact.mjs 的实测坐标（1280×720 桌面机位）
  const HIT = { x: 555, y: 657 };
  const STAND = { x: 715, y: 657 };

  const until = Date.now() + 16 * 60 * 1000;
  let last = '';
  let lastChange = Date.now();
  let playerPressCaptured = 0;
  let bossBursts = 0;
  let bossHitSeen = false;
  /** 每层第一次首领按键用 2× 采样：掌心是否压到键帽需要分辨率才能判定。 */
  let lastBossLevel = 0;
  let bossStandSeen = false;
  let level2 = false;
  let level2BossBursts = 0;
  let won = false;

  while (Date.now() < until) {
    if (fatalText) throw new Error('game failed to start: ' + fatalText.slice(0, 1200));
    const s = await read();
    const b = s.buttons;
    const sig = JSON.stringify([s.heading, s.playerLine, s.dealerLine, s.supply, b, s.notice, s.narrativeHidden]);
    if (sig !== last) {
      last = sig;
      lastChange = Date.now();
      report.steps.push({ at: new Date().toISOString(), name: 'state', state: s });
      log(s.heading, s.playerLine, s.dealerLine, b.join(' '));
      if (s.supply || /清层|失败|通关/.test(s.heading ?? '') || b.includes('点枪选目标')) await shot('state');
      fs.writeFileSync(path.join(outDir, 'partial.json'), JSON.stringify(report));
    }
    if (Date.now() - lastChange > 125000) throw new Error('no progress');
    if (!s.narrativeHidden) { await sleep(1300); continue; }
    if (s.heading?.startsWith('赌命收账人')) level2 = true;
    if (await evaluate("!!document.querySelector('[aria-label=敌方王牌] .trump-card')")) {
      await shot('enemy-trump');
      await clickAt({ x: 1010, y: 275 }, 65);
      await sleep(450);
      continue;
    }
    if (b.includes('重新开始') && s.heading?.includes('三层通关')) { won = true; await shot('victory'); break; }
    if (b.includes('重试本层')) { await shot('loss'); await clickButton('重试本层'); await sleep(1800); continue; }
    if (b.includes('停牌')) {
      const m = /·\s*(\d+)\s*\/(\d+)/.exec(s.playerLine ?? '');
      if (!m) throw new Error('unreadable score: ' + s.playerLine);
      const action = Number(m[1]) < 17 && b.includes('要牌') ? 'hit' : 'stand';
      const point = action === 'hit' ? HIT : STAND;
      if (await topAt(point) !== 'CANVAS') throw new Error('player key occluded at ' + point.x + ',' + point.y);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });
      await sleep(350);
      const hoverFile = await shot(`player-${action}-hover`, PLAYER_CLIP);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', buttons: 1, x: point.x, y: point.y, clickCount: 1 });
      report.actions.push({ at: new Date().toISOString(), action, point, hoverFile });
      // 桌面动作在指针抬起那一帧才派发（scene-picking 的 click 只认 up 沿），
      // 按键手 0.44s 的按压补间从抬起后开始；必须在抬起之后再录帧。
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', buttons: 0, x: point.x, y: point.y, clickCount: 1 });
      if (playerPressCaptured < 4) {
        playerPressCaptured += 1;
        await burst(`player-${action}`, PLAYER_CLIP, 0.7);
      }
      await sleep(120);
      if (action === 'stand') {
        // 首领回合：从停牌起连续录 6s，覆盖思考 0.8s 后的按键动作
        if (bossBursts < 8) {
          bossBursts += 1;
          const dealerBefore = s.dealerLine;
          const bossLevel = level2 ? 2 : 1;
          const bossScale = bossLevel === lastBossLevel ? 1 : 2;
          lastBossLevel = bossLevel;
          const result = await burst(level2 ? `boss-L2-${bossBursts}` : `boss-L1-${bossBursts}`, BOSS_CLIP, 6, 'jpeg', bossScale);
          const after = await read();
          report.actions.push({
            at: new Date().toISOString(), bossBurst: bossBursts, level: level2 ? 2 : 1,
            dealerBefore, dealerAfter: after.dealerLine, barks: result.barks,
          });
          if (result.barks.includes('再来一张')) bossHitSeen = true;
          if (result.barks.includes('我不要了')) bossStandSeen = true;
          if (level2) level2BossBursts += 1;
        } else {
          await sleep(2500);
        }
      } else {
        await sleep(600);
      }
      continue;
    }
    if (b.includes('点枪选目标')) { await clickButton('点枪选目标'); await sleep(500); continue; }
    const next = ['取消窃取', '射向对手', '跳过处决', '继续'].find((x) => b.includes(x));
    if (next) { await clickButton(next); await sleep(500); continue; }
    await sleep(380);
  }
  report.summary.won = won;
  report.summary.bossHitSeen = bossHitSeen;
  report.summary.bossStandSeen = bossStandSeen;
  report.summary.level2 = level2;
  report.summary.level2BossBursts = level2BossBursts;
  report.summary.playerPressCaptured = playerPressCaptured;
  report.summary.bossBursts = bossBursts;
} catch (error) {
  report.error = String(error?.stack ?? error);
  log('ERROR', report.error);
  try { const s = await read(); log('last', JSON.stringify(s).slice(0, 800)); } catch { /* ignore */ }
} finally {
  report.summary.screenshots = fs.readdirSync(outDir).filter((f) => f.endsWith('.png') || f.endsWith('.jpg')).length;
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
