#!/usr/bin/env node
/* Native Zaohua preview acceptance: real Chrome + real DOM/pointer input only. */
const fs = require('node:fs');
const path = require('node:path');

let chromium;
for (const candidate of [
  '../forgeax-three-evaluation/node_modules/playwright',
  '../../forgeax-three-evaluation/node_modules/playwright',
]) {
  try {
    ({ chromium } = require(candidate));
    break;
  } catch (error) {
    if (error && error.code !== 'MODULE_NOT_FOUND') throw error;
  }
}
if (!chromium) throw new Error('Playwright not found in forgeax-three-evaluation/node_modules');

const URL = process.env.ZAOHUA_PREVIEW_URL || 'http://127.0.0.1:59795/__zaohua/preview';
const BROWSER_MODE = process.env.ZAOHUA_BROWSER_MODE || 'swiftshader';
if (!['swiftshader', 'hardware-d3d11'].includes(BROWSER_MODE)) throw new Error(`Unknown ZAOHUA_BROWSER_MODE: ${BROWSER_MODE}`);
const OUT = process.env.ZAOHUA_OUTPUT_DIR
  ? path.resolve(process.env.ZAOHUA_OUTPUT_DIR)
  : path.resolve(__dirname, '../../../outputs/zaohua-native-playthrough');
const BROWSER_ARGS = BROWSER_MODE === 'hardware-d3d11'
  ? ['--use-angle=d3d11', '--disable-dev-shm-usage']
  : [
    '--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader',
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-vulkan-surface',
    '--disable-dev-shm-usage', '--no-sandbox',
  ];
const CHROMIUM_SANDBOX = BROWSER_MODE === 'hardware-d3d11';
const MAX_ATTEMPTS = Number(process.env.ZAOHUA_MAX_ATTEMPTS || 6);
const MAX_ACTIONS = Number(process.env.ZAOHUA_MAX_ACTIONS || 500);
const DEADLINE = Date.now() + Number(process.env.ZAOHUA_MAX_MS || 12 * 60 * 1000);
const USE_ITEMS = process.env.ZAOHUA_USE_ITEMS !== '0';
const USE_TRUMPS = process.env.ZAOHUA_USE_TRUMPS !== '0';
fs.mkdirSync(OUT, { recursive: true });

const report = {
  schema: 1,
  url: URL,
  startedAt: new Date().toISOString(),
  browser: { channel: 'chrome', headless: true, mode: BROWSER_MODE, chromiumSandbox: CHROMIUM_SANDBOX, args: BROWSER_ARGS },
  policy: {
    input: 'Playwright DOM click and pointer only; no engine calls, HP/chamber/RNG mutation, or state injection',
    strategy: `Public panel text: hit below 17, otherwise stand; prefer boss; items=${USE_ITEMS}; trumps=${USE_TRUMPS}`,
    maxAttempts: MAX_ATTEMPTS,
    maxActions: MAX_ACTIONS,
    deadline: new Date(DEADLINE).toISOString(),
  },
  state: 'running',
  playable: false,
  victory: false,
  failure: null,
  attempts: [],
  actions: [],
  transitions: [],
  milestones: [],
  errors: [],
  responses: [],
  workers: [],
  frames: [],
  diagnostics: {},
  coverage: {
    items: {},
    trumps: {},
    itemCatalog: ['放大镜', '镇定剂', '锯子', '手铐', '护心镜', '重锤', '借据', '窃贼手套'],
    trumpCatalog: ['血注·廿四', '血注·廿七', '封牌', '割牌', '易牌', '索牌·二', '索牌·三', '索牌·四', '索牌·五', '索牌·六', '索牌·七', '双喜', '销注', '以爱资敌'],
  },
};
const itemLabels = ['放大镜', '镇定剂', '锯子', '手铐', '护心镜', '重锤', '借据', '窃贼手套'];
const trumpLabels = report.coverage.trumpCatalog;
const levelNames = ['锈蚀看门人', '赌命收账人', '深渊执刑者'];
let browser;
let page;
let gameFrame;
let panel;
let attempt = null;
let actionCount = 0;
let lastSignature = '';
let lastPhase = '';
let lastRound = '';
let maxLevel = 0;
let pauseChecked = false;
let checkpointChecked = false;
let chamberKnown = null;
let itemsThisTargeting = new Set();

function save() {
  report.finishedAt = report.state === 'running' ? null : new Date().toISOString();
  report.maxLevelReached = maxLevel;
  report.actionCount = actionCount;
  for (const label of itemLabels) {
    report.coverage.items[label] = report.actions.filter(a => a.success && a.kind === 'item' && a.catalogLabel === label).length;
  }
  for (const label of trumpLabels) {
    report.coverage.trumps[label] = report.actions.filter(a => a.success && a.kind === 'trump' && a.catalogLabel === label).length;
  }
  report.coverage.uncoveredItems = itemLabels.filter(x => !report.coverage.items[x]);
  report.coverage.uncoveredTrumps = trumpLabels.filter(x => !report.coverage.trumps[x]);
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
}
function logError(kind, data) {
  report.errors.push({ at: new Date().toISOString(), kind, ...data });
  save();
}
async function screenshot(name) {
  try {
    const file = `${String(report.milestones.length + 1).padStart(2, '0')}-${name}.png`;
    await page.screenshot({ path: path.join(OUT, file), fullPage: true, timeout: 20000 });
    report.milestones.push({ name, file, at: new Date().toISOString(), signature: lastSignature });
    save();
  } catch (error) {
    logError('screenshot', { name, text: String(error) });
  }
}
function attachDiagnostics(targetPage) {
  targetPage.on('console', msg => {
    if (['warning', 'error'].includes(msg.type())) {
      logError(`console-${msg.type()}`, { text: msg.text(), location: msg.location() });
    }
  });
  targetPage.on('pageerror', error => logError('pageerror', { text: String(error), stack: error.stack }));
  targetPage.on('requestfailed', request => logError('requestfailed', {
    url: request.url(), method: request.method(), resourceType: request.resourceType(), failure: request.failure(),
  }));
  targetPage.on('response', response => {
    if (response.status() >= 400) {
      const row = { at: new Date().toISOString(), url: response.url(), status: response.status(), statusText: response.statusText(), resourceType: response.request().resourceType() };
      report.responses.push(row);
      logError('http-response', row);
    }
  });
  targetPage.on('worker', worker => {
    report.workers.push({ at: new Date().toISOString(), url: worker.url() });
    worker.on('close', () => logError('worker-close', { url: worker.url() }));
    save();
  });
  targetPage.on('crash', () => logError('page-crash', {}));
  targetPage.on('framenavigated', frame => {
    report.frames.push({ at: new Date().toISOString(), url: frame.url(), name: frame.name() });
  });
}
async function collectDiagnostics(reason) {
  const frames = [];
  for (const frame of page.frames()) {
    try {
      frames.push({
        url: frame.url(),
        text: (await frame.locator('body').innerText({ timeout: 1500 })).slice(0, 5000),
        canvases: await frame.locator('canvas').count(),
        corridorPhase: await frame.locator('section[aria-label="走廊"]').evaluateAll(nodes => nodes[0]?.getAttribute('data-phase') ?? null),
        iframes: await frame.locator('iframe').evaluateAll(nodes => nodes.map(n => ({ src: n.src, sandbox: n.getAttribute('sandbox') }))),
      });
    } catch (error) {
      frames.push({ url: frame.url(), readError: String(error) });
    }
  }
  report.diagnostics[reason] = { at: new Date().toISOString(), frames };
  await screenshot(reason);
  save();
}
async function findGameFrame() {
  for (const frame of page.frames()) {
    if (frame === page.mainFrame()) continue;
    try {
      if (await frame.locator('section[aria-label="走廊"], section[aria-label="牌局验证"]').count()) return frame;
    } catch {}
  }
  return null;
}
async function waitForButton(names, timeoutMs, reason) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    gameFrame = await findGameFrame();
    if (gameFrame) {
      for (const name of names) {
        const button = gameFrame.getByRole('button', { name, exact: true });
        try {
          if (await button.isVisible()) return button;
        } catch {}
      }
    }
    if (Date.now() > DEADLINE) break;
    await page.waitForTimeout(250);
  }
  await collectDiagnostics(reason || `missing-${names.join('-')}`);
  throw new Error(`Timed out waiting for real UI button: ${names.join(' / ')} after ${Date.now() - started} ms`);
}
async function holdSkip(button, doorName) {
  const box = await button.boundingBox();
  if (!box) throw new Error('Long-press skip has no pointer bounding box');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  try {
    const door = await waitForButton([doorName], 12000, 'skip-no-door-choice');
    await page.mouse.up();
    return door;
  } catch (error) {
    await page.mouse.up();
    // The localized label comes from corridor.json; discover it only after the real phase changes.
    gameFrame = await findGameFrame();
    if (gameFrame) {
      const corridor = gameFrame.locator('section[aria-label="走廊"]');
      const buttons = await corridor.getByRole('button').allTextContents();
      report.diagnostics.doorButtons = buttons;
      const doorButton = corridor.getByRole('button', { name: doorName, exact: true });
      if (buttons.includes(doorName)) return doorButton;
    }
    throw error;
  }
}
async function readState() {
  if (!gameFrame || gameFrame.isDetached()) {
    gameFrame = await findGameFrame();
    if (!gameFrame) return null;
  }
  panel = gameFrame.locator('section[aria-label="牌局验证"]');
  if (!await panel.count()) return null;
  const divs = await panel.locator(':scope > div').allTextContents();
  const buttons = await panel.getByRole('button').allTextContents();
  const heading = divs[0] || '';
  const player = divs[1] || '';
  const dealer = divs[2] || '';
  const total = player.match(/·\s*(\d+)\/(\d+)/);
  const hp = player.match(/血袋\s*(\d+)/);
  const bossHp = dealer.match(/血袋\s*(\d+)/);
  const level = levelNames.findIndex(x => heading.includes(x)) + 1;
  return {
    heading, player, dealer, supply: divs[3] || '', notice: divs[4] || '', buttons,
    level, round: Number((heading.match(/回合\s*(\d+)/) || [])[1] || 0),
    phase: (heading.match(/([^·]+)$/) || [''])[0].trim(),
    total: total ? Number(total[1]) : null,
    target: total ? Number(total[2]) : null,
    hp: hp ? Number(hp[1]) : null,
    bossHp: bossHp ? Number(bossHp[1]) : null,
    signature: divs.slice(0, 5).join('\n') + '\n' + buttons.join('|'),
  };
}
function beginAttempt(level, restarted = false) {
  attempt = {
    index: report.attempts.length + 1,
    startedAt: new Date().toISOString(),
    startLevel: level,
    restarted,
    maxLevel: level,
    rounds: [],
    result: 'running',
    endPhase: null,
  };
  report.attempts.push(attempt);
  chamberKnown = null;
  itemsThisTargeting = new Set();
  save();
}
function observe(state) {
  if (!state) return;
  lastSignature = state.signature;
  if (state.level > maxLevel) {
    maxLevel = state.level;
    screenshot(`level-${maxLevel}`);
  }
  if (attempt) {
    attempt.maxLevel = Math.max(attempt.maxLevel, state.level);
    if (state.round && !attempt.rounds.includes(`${state.level}:${state.round}`)) attempt.rounds.push(`${state.level}:${state.round}`);
    attempt.endPhase = state.heading;
  }
  const phaseKey = `${state.level}:${state.round}:${state.phase}`;
  const roundKey = `${state.level}:${state.round}`;
  if (phaseKey !== lastPhase || roundKey !== lastRound) {
    report.transitions.push({ at: new Date().toISOString(), attempt: attempt && attempt.index, heading: state.heading, player: state.player, dealer: state.dealer, supply: state.supply, notice: state.notice, buttons: state.buttons });
    lastPhase = phaseKey;
    lastRound = roundKey;
    save();
  }
}
async function resolveActionableButton(label) {
  const matches = panel.getByRole('button', { name: label, exact: true });
  const domCount = await matches.count();
  const viewport = page.viewportSize();
  const candidates = [];
  for (let index = 0; index < domCount; index++) {
    const candidate = matches.nth(index);
    if (!await candidate.isVisible() || !await candidate.isEnabled()) continue;
    const box = await candidate.boundingBox();
    const inViewport = Boolean(box && viewport && box.width > 0 && box.height > 0 &&
      box.x < viewport.width && box.y < viewport.height &&
      box.x + box.width > 0 && box.y + box.height > 0);
    if (!inViewport) continue;
    candidates.push({
      index,
      id: await candidate.getAttribute('id'),
      box: { x: box.x, y: box.y, width: box.width, height: box.height },
      locator: candidate,
    });
  }
  if (!candidates.length) return { button: null, resolution: { domCount, actionableCount: 0, candidates: [] } };
  const selected = candidates[0];
  return {
    button: selected.locator,
    resolution: {
      domCount,
      actionableCount: candidates.length,
      selectedDomIndex: selected.index,
      selectionRule: 'lowest DOM index among visible, enabled, viewport-intersecting exact-name buttons',
      duplicateActionableLabels: candidates.length > 1,
      candidates: candidates.map(({ locator, ...descriptor }) => descriptor),
    },
  };
}
async function clickAction(label, kind = 'control', catalogLabel = null) {
  const before = await readState();
  if (!before) throw new Error(`No table panel before click ${label}`);
  const resolved = await resolveActionableButton(label);
  const locator = resolved.button;
  if (!locator) return false;
  const row = {
    at: new Date().toISOString(), attempt: attempt && attempt.index, label, kind, catalogLabel,
    locatorResolution: resolved.resolution,
    before: { heading: before.heading, player: before.player, dealer: before.dealer, notice: before.notice, buttons: before.buttons },
    success: false,
  };
  report.actions.push(row);
  actionCount++;
  try {
    await locator.click({ timeout: 10000 });
    const started = Date.now();
    let after = before;
    while (Date.now() - started < 10000) {
      await page.waitForTimeout(100);
      after = await readState();
      if (!after || after.signature !== before.signature) break;
    }
    row.after = after && { heading: after.heading, player: after.player, dealer: after.dealer, notice: after.notice, buttons: after.buttons };
    row.success = Boolean(after && after.signature !== before.signature);
    if (!row.success) {
      row.failure = 'No DOM state change after real click; not replayed';
      report.state = 'failed';
      report.failure = `${label}: ${row.failure}`;
      save();
      throw new Error(row.failure);
    }
    if (kind === 'item' && label === '放大镜') {
      if (/窥见实弹/.test(after.notice)) chamberKnown = 'live';
      if (/窥见空膛/.test(after.notice)) chamberKnown = 'blank';
      row.revealed = chamberKnown;
    }
    if (label === '射向对手' || label === '射向自己') {
      chamberKnown = null;
      itemsThisTargeting = new Set();
    }
    observe(after);
    save();
    return true;
  } catch (error) {
    row.error = String(error);
    save();
    throw error;
  }
}
function lastCardRank(text) {
  const matches = [...text.matchAll(/[♠♥♦♣](\d+)/g)];
  return matches.length ? Number(matches[matches.length - 1][1]) : null;
}
async function playTrump(state) {
  const has = label => state.buttons.includes(label);
  const click = label => clickAction(label, 'trump', label);
  if (state.total > state.target) {
    if (has('血注·廿七')) return click('血注·廿七');
    if (has('血注·廿四') && state.total <= 24) return click('血注·廿四');
    if (has('割牌')) {
      const rank = lastCardRank(state.player);
      if (rank !== null && state.total - rank <= state.target) return click('割牌');
    }
    if (has('易牌')) {
      const mine = lastCardRank(state.player);
      const theirs = lastCardRank(state.dealer);
      if (mine !== null && theirs !== null && mine > theirs) return click('易牌');
    }
    if (has('以爱资敌')) return click('以爱资敌');
  }
  if (state.target !== 21 && has('销注') && state.total <= 21) return click('销注');
  let best = null;
  for (let rank = 2; rank <= 7; rank++) {
    const label = `索牌·${['零', '一', '二', '三', '四', '五', '六', '七'][rank]}`;
    if (has(label) && state.total + rank <= state.target && (state.total < 17 || state.total + rank === state.target)) best = label;
  }
  if (best) return click(best);
  if (has('封牌') && /[♠♥♦♣]\d+/.test(state.dealer) && (state.total >= 17 || state.total > state.target)) return click('封牌');
  if (has('双喜') && state.buttons.filter(x => trumpLabels.includes(x)).length <= 2) return click('双喜');
  return false;
}
async function playItems(state) {
  const has = label => state.buttons.includes(label);
  const maxHp = [0, 2, 3, 4][state.level] || 4;
  const once = label => !itemsThisTargeting.has(label);
  const use = async label => {
    itemsThisTargeting.add(label);
    return clickAction(label, 'item', label === '窃取' ? '窃贼手套' : label);
  };
  if (has('镇定剂') && state.hp < maxHp && once('镇定剂')) return use('镇定剂');
  if (has('放大镜') && !chamberKnown && once('放大镜')) return use('放大镜');
  if (has('重锤') && chamberKnown === 'blank' && once('重锤')) {
    const used = await use('重锤');
    if (used) chamberKnown = 'live';
    return used;
  }
  if (has('锯子') && chamberKnown !== 'blank' && once('锯子')) return use('锯子');
  if (has('手铐') && once('手铐')) return use('手铐');
  if (has('护心镜') && chamberKnown === 'blank' && once('护心镜')) {
    const used = await use('护心镜');
    if (used) chamberKnown = null;
    return used;
  }
  const steal = state.buttons.find(x => x.startsWith('窃取 ') && !x.includes('借据'));
  if (steal && once('窃取')) {
    itemsThisTargeting.add('窃取');
    return clickAction(steal, 'item', '窃贼手套');
  }
  if (has('借据') && state.hp >= 4 && state.hp < maxHp && once('借据')) return use('借据');
  return false;
}
async function pressAccessibleButton(button) {
  await button.focus();
  await button.press('Enter');
}
async function waitFirstFrameReady() {
  const started = Date.now();
  while (Date.now() - started < 180000) {
    let loadingVisible = false;
    for (const frame of page.frames()) {
      try {
        const loading = frame.getByText(/Waiting for the first frame/);
        if (await loading.isVisible()) loadingVisible = true;
      } catch {}
    }
    gameFrame = await findGameFrame();
    if (!loadingVisible && gameFrame) {
      const canvas = gameFrame.locator('canvas').first();
      if (await canvas.isVisible()) return;
    }
    await page.waitForTimeout(100);
  }
  await collectDiagnostics('first-frame-loading-stuck');
  throw new Error('Waiting for the first frame did not become hidden within 180000 ms');
}
async function closeOperationGuideIfVisible() {
  for (const frame of page.frames()) {
    for (const name of ['关闭操作指南', '关闭指南', '知道了', '关闭']) {
      const button = frame.getByRole('button', { name, exact: true });
      try {
        if (await button.isVisible()) {
          await button.click();
          report.diagnostics.operationGuideClosed = { at: new Date().toISOString(), name, frame: frame.url() };
          save();
          return;
        }
      } catch {}
    }
  }
}
async function waitCorridorAfterPointer() {
  const started = Date.now();
  while (Date.now() - started < 35000) {
    for (const frame of page.frames()) {
      try {
        if (await frame.locator('section[aria-label="牌局验证"]').count()) return 'table';
        const phase = await frame.locator('section[aria-label="走廊"]').evaluateAll(nodes => nodes[0]?.getAttribute('data-phase') ?? null);
        if (phase === 'walk' || phase === 'choose') return phase;
      } catch {}
    }
    await page.waitForTimeout(100);
  }
  await collectDiagnostics('cta-pointer-no-phase-transition');
  throw new Error('Canvas CTA pointer did not reach corridor phase walk/choose within 35000 ms');
}
async function enterCorridor(doorName = '左门 · 血色底注', checkpointResume = false) {
  const cta = await waitForButton(['点击画面 · 走进走廊'], 35000, 'missing-corridor-cta');
  if (!checkpointResume) await collectDiagnostics('corridor-ready');
  await waitFirstFrameReady();
  await screenshot(checkpointResume ? 'checkpoint-first-frame-ready' : 'first-frame-ready');
  await closeOperationGuideIfVisible();
  report.diagnostics.ctaPointer = {
    at: new Date().toISOString(),
    method: 'Playwright CTA locator click; automatic actionability and receives-events checks',
    checkpointResume,
  };
  await cta.click({ timeout: 180000 });
  report.diagnostics.ctaPointerResult = await waitCorridorAfterPointer();
  save();
  const skipLabel = '长按空格或触摸跳过廊道剧情';
  const skipOrDoor = await waitForButton([skipLabel, doorName], 35000, 'walk-stuck');
  let door = skipOrDoor;
  if (await skipOrDoor.getAttribute('aria-label') === skipLabel) {
    door = await holdSkip(skipOrDoor, doorName);
  }
  await screenshot(checkpointResume ? 'checkpoint-door-choice' : 'door-choice');
  await pressAccessibleButton(door);
  // Wait on real table controls, not a fixed sleep; sessions may enter playerTurn directly.
  const start = await waitForButton(['开始对局', '要牌', '停牌', '射向对手'], 240000, 'table-bootstrap-stuck');
  await screenshot(checkpointResume ? 'checkpoint-table-ready' : 'table-ready');
  if (await start.textContent() === '开始对局') await pressAccessibleButton(start);
  gameFrame = await findGameFrame();
  panel = gameFrame.locator('section[aria-label="牌局验证"]');
}
async function verifyCheckpointResume(before) {
  checkpointChecked = true;
  report.checkpoint = {
    checked: true,
    method: 'Real page reload, corridor CTA/door keyboard input, and real right-door resume UI only',
    before: { heading: before.heading, player: before.player, dealer: before.dealer },
  };
  await screenshot('checkpoint-before-reload');
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 45000 });
  gameFrame = null;
  panel = null;
  const resumeDoor = `右门 · 继续第 ${before.level} 层`;
  await enterCorridor(resumeDoor, true);
  const after = await readState();
  report.checkpoint.after = after && { heading: after.heading, player: after.player, dealer: after.dealer };
  report.checkpoint.restoredSameLevel = Boolean(after && after.level === before.level);
  if (!report.checkpoint.restoredSameLevel) {
    throw new Error(`Checkpoint resume level mismatch: expected ${before.level}, got ${after && after.level}`);
  }
  await screenshot('checkpoint-restored');
  save();
}
async function run() {
  browser = await chromium.launch({
    channel: 'chrome', headless: true,
    chromiumSandbox: CHROMIUM_SANDBOX,
    args: BROWSER_ARGS,
  });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  page = await context.newPage();
  attachDiagnostics(page);
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 45000 });
  report.userAgent = await page.evaluate(() => navigator.userAgent);
  await enterCorridor();
  beginAttempt(1);
  report.playable = true;
  report.state = 'playing';
  save();
  while (Date.now() < DEADLINE && actionCount < MAX_ACTIONS && report.attempts.length <= MAX_ATTEMPTS) {
    const state = await readState();
    if (!state) {
      await collectDiagnostics('table-panel-lost');
      throw new Error('Table panel disappeared during play');
    }
    observe(state);
    if (state.heading.includes('三层通关')) {
      report.victory = true;
      report.state = 'victory';
      attempt.result = 'victory';
      attempt.endedAt = new Date().toISOString();
      await screenshot('victory');
      break;
    }
    if (state.level >= 2 && !checkpointChecked && state.buttons.some(x => ['要牌', '停牌', '射向对手'].includes(x))) {
      await verifyCheckpointResume(state);
      continue;
    }
    if (state.buttons.includes('重试本层')) {
      attempt.result = 'gameOver';
      attempt.endedAt = new Date().toISOString();
      await screenshot(`game-over-attempt-${attempt.index}`);
      if (report.attempts.length >= MAX_ATTEMPTS) {
        report.state = 'attempt-limit';
        report.failure = `Stopped at ${MAX_ATTEMPTS} natural attempts`;
        break;
      }
      const level = state.level;
      await clickAction('重试本层', 'retry');
      beginAttempt(level, true);
      continue;
    }
    if (!pauseChecked && state.buttons.includes('要牌') && state.round === 1) {
      await clickAction('暂停', 'pause');
      const paused = await readState();
      if (paused.buttons.includes('继续')) await clickAction('继续', 'resume');
      pauseChecked = true;
      report.pauseResumeChecked = true;
      continue;
    }
    if (state.buttons.includes('射向对手')) {
      if (USE_ITEMS && await playItems(state)) continue;
      await clickAction(chamberKnown === 'blank' ? '射向自己' : '射向对手', 'target');
      continue;
    }
    if (state.buttons.includes('要牌') || state.buttons.includes('停牌')) {
      if (USE_TRUMPS && await playTrump(state)) continue;
      if (state.buttons.includes('要牌') && state.total < 17) await clickAction('要牌', 'card');
      else await clickAction('停牌', 'card');
      continue;
    }
    await page.waitForTimeout(150);
  }
  if (report.state === 'playing') {
    report.state = actionCount >= MAX_ACTIONS ? 'action-limit' : 'deadline';
    report.failure = report.state === 'action-limit' ? `Stopped at ${MAX_ACTIONS} actions` : 'Stopped at overall deadline';
    if (attempt) attempt.result = report.state;
    await collectDiagnostics(report.state);
  }
}
function writeMarkdown() {
  const coveredItems = itemLabels.filter(x => report.coverage.items[x]);
  const coveredTrumps = trumpLabels.filter(x => report.coverage.trumps[x]);
  const errorLines = report.errors.length ? report.errors.map(e => `- ${e.at} **${e.kind}** ${e.url || e.text || ''} ${e.status ? `HTTP ${e.status}` : ''} ${e.failure ? JSON.stringify(e.failure) : ''}`).join('\n') : '- 无';
  const attempts = report.attempts.length ? report.attempts.map(a => `| ${a.index} | ${a.startLevel} | ${a.maxLevel} | ${a.rounds.join(', ') || '—'} | ${a.result} | ${a.endPhase || '—'} |`).join('\n') : '| — | — | — | — | 未进入牌局 | — |';
  const md = `# 原生造化预览真实 Chrome 可玩性验收\n\n- URL：${URL}\n- 结果：**${report.state}**；playable=${report.playable}；victory=${report.victory}\n- 浏览器：${report.userAgent || 'Chrome channel（启动前失败）'}\n- 操作：仅真实 DOM click / keyboard / pointer 长按；未调用引擎动作，未修改 HP、膛或随机数。\n- 策略：公开牌面 total<17 要牌，否则停牌；优先射 boss；按公开文本使用有益王牌/道具。\n- 动作数：${actionCount}；射击/execution：${report.actions.filter(a => a.success && a.kind === 'target').length}；最高层：${maxLevel || '未进入'}。\n- 暂停/继续：${report.pauseResumeChecked ? '已验证' : '未验证'}；checkpoint 刷新恢复：${report.checkpoint ? (report.checkpoint.restoredSameLevel ? '已验证同层恢复' : '已尝试但未同层恢复') : '未到达验证条件'}。\n- 失败点：${report.failure || '无'}\n\n## 每局\n\n| 局 | 起始层 | 最高层 | 回合（层:回合） | 结果 | 最后阶段 |\n|---|---:|---:|---|---|---|\n${attempts}\n\n## 覆盖\n\n- 道具 ${coveredItems.length}/8：${coveredItems.join('、') || '无'}\n- 未覆盖道具：${report.coverage.uncoveredItems.join('、') || '无'}\n- 王牌 ${coveredTrumps.length}/14：${coveredTrumps.join('、') || '无'}\n- 未覆盖王牌：${report.coverage.uncoveredTrumps.join('、') || '无'}\n\n## 错误与失败请求\n\n${errorLines}\n\n## 证据\n\n- report.json：全部动作、阶段、每局、HTTP/请求/console/page/worker 错误与诊断。\n- 截图：${report.milestones.map(m => m.file).join('、') || '无'}\n`;
  fs.writeFileSync(path.join(OUT, 'README.md'), md);
}
(async () => {
  try {
    await run();
  } catch (error) {
    if (report.state !== 'victory') report.state = report.playable ? 'failed-during-play' : 'failed-bootstrap';
    report.failure = report.failure || String(error && error.stack || error);
    if (attempt && attempt.result === 'running') attempt.result = report.state;
    logError('harness', { text: String(error), stack: error && error.stack });
    if (page && !page.isClosed()) {
      try { await collectDiagnostics('final-failure'); } catch {}
    }
  } finally {
    save();
    writeMarkdown();
    if (browser) await browser.close();
    process.stdout.write(JSON.stringify({ state: report.state, playable: report.playable, victory: report.victory, maxLevel, actions: actionCount, attempts: report.attempts.length, failure: report.failure, output: OUT }, null, 2) + '\n');
  }
})();
