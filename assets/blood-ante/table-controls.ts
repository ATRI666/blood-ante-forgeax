import { readSettings, settingsKey, tableAudio } from './scene-audio.ts';
import type { developerPanel } from './dev-panel.ts';
import { attachHoldToSkip } from './hold-skip.ts';
import { tableAtmosphere } from './table-atmosphere.ts';
import { cinema, seenKey, positionEnemy } from './table-cinema.ts';
import { tableSkin } from './table-skin.ts';
import { tableOverlays } from './table-overlays.ts';
import { itemFlavor } from './table-copy.ts';
import { guide, type GuidePage } from './table-guide.ts';
import { playerVision } from './player-recovery.ts';
import { trialDialogue } from './trial-dialogue.ts';
import { trialRule } from './trial-rule.ts';
import { trialStep } from './trial.ts';
import { tableNotice, tutorialHistory } from './table-tips.ts';
import { bossTrumpOverlay } from './boss-trump.ts';
import { trumpHand } from './trump-hand.ts';
import { formatCard, ITEM_CATALOG, TRUMP_CATALOG, type GameSnapshot, type ItemId, type Phase } from './original/game/GameEngine.ts';
import type { SoundEngine } from './original/audio/SoundEngine.ts';
import { readCheckpoint, writeCheckpoint } from './checkpoint.ts';
import { isSceneControlMessage, isSceneMessage, isTableMessage, sceneChannel, tableChannel, type ItemHover, type SceneControlMessage, type TableAction, type TableMessage } from './table-session.ts';
import type { NarrativeMode, NarrativeVisual } from './table-narrative.ts';

/** 只用宿主真实暴露的能力，不臆造画质 DPR / Bloom 写入接口。 */
export interface TableControlHost {
  readonly controlMode?: {
    read(): 'pointer' | 'pointer-locked' | 'touch';
    subscribe(listener: () => void): () => void;
  };
  readonly drawingBufferSize?: () => { readonly width: number; readonly height: number };
  readonly canvas?: HTMLCanvasElement | OffscreenCanvas;
}

const phases: Record<Phase, string> = {
  idle: '待机', reloading: '装弹', dealing: '发牌', playerTurn: '你的行动',
  bossTurn: '它在行动', resolving: '结算', targeting: '选择枪口',
  execution: '处决', roundEnd: '回合结束', levelClear: '层已净空',
  supply: '门前补给', bossSupply: '它在收补给', gameOver: '血契已收', victory: '赎契成功',
};
export function attachTableControls(
  root: HTMLElement,
  port: MessagePort,
  audio: SoundEngine,
  prepareAudio: () => Promise<void>,
  host: TableControlHost = {},
  introPending = false,
) {
  const doc = root.ownerDocument;
  const style=doc.createElement('style');
  style.textContent=tableSkin;
  doc.head.append(style);
  const panel = doc.createElement('section');
  panel.setAttribute('aria-label','牌局');
  panel.className='ba-hud';
  const heading = doc.createElement('div');
  const player = doc.createElement('div');
  const dealer = doc.createElement('div');
  const header = doc.createElement('header');
  const title = doc.createElement('span'), round = doc.createElement('span');
  header.append(title, round);
  for (const el of [heading, player, dealer]) el.className = 'ba-live';
  const hint = doc.createElement('div');
  hint.setAttribute('aria-live', 'polite');
  hint.className='ba-hint';
  const notice = doc.createElement('div');
  notice.className='ba-notice';
  notice.setAttribute('aria-live', 'polite');
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  const showNotice = (message: string) => {
    clearTimeout(noticeTimer);
    notice.textContent = message;
    if (message) noticeTimer = setTimeout(() => { notice.textContent = ''; }, 3800);
  };

  const flash=doc.createElement('div');
  flash.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:61;opacity:0';
  root.append(flash);
  const vision = playerVision(root);
  // The real glass is centred for the duration of the optical effect.
  const flip = doc.createElement('div');
  flip.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:53;background:radial-gradient(circle,#202027,#060609 45%)';
  const shadow=doc.createElement('div');
  shadow.style.cssText='position:absolute;width:14vh;height:33vh;left:50%;top:50%;background:#07070a;border:.46vh solid #c0bdb4;border-radius:48% 48% 8% 8% / 25% 25% 3% 3%;box-shadow:0 0 2vh #f0ede426,inset 0 0 3vh #eeeeed17';
  const rim=doc.createElement('div');
  rim.style.cssText='position:absolute;bottom:2%;left:-7%;width:114%;height:8%;background:#09090d;border:.4vh solid #c0bdb4;border-radius:10%';
  shadow.append(rim);
  flip.append(shadow);
  flip.hidden=true;
  root.append(flip);
  const lensShade = doc.createElement('div');
  lensShade.style.cssText = 'position:fixed;inset:0;z-index:52;pointer-events:none;background:radial-gradient(circle,transparent 21vh,#100d0a38 25vh,#09060488 40vh,#040302cd 78vh)';
  const lensBlur = doc.createElement('div');
  lensBlur.style.cssText = 'position:absolute;left:50%;top:50%;width:49vh;height:49vh;transform:translate(-50%,-50%);border-radius:50%;box-shadow:inset 0 0 3vh #06070a99,inset 1.2vh 1.2vh 2vh #d1e9ff1a';
  lensShade.hidden = true;
  lensShade.append(lensBlur);
  root.append(lensShade);
  let focused = false;
  const lensEffect = (shade:number,focus:number) => {
    const visible = shade > 0;
    if (lensShade.hidden === visible) {
      lensShade.hidden = !visible;
      audio.setLensFocus(visible);
    }
    lensShade.style.opacity=String(shade);
    lensBlur.style.backdropFilter=focus<1 ? 'blur('+((1-focus)*10)+'px)' : 'none';
    if (!focused && focus===1 && !doc.hidden) audio.playLensFocus();
    focused = focus===1;
  };
  const tooltip = doc.createElement('aside');
  tooltip.hidden = true;
  tooltip.setAttribute('role', 'tooltip');
  tooltip.setAttribute('aria-label', '道具说明');
  tooltip.className = 'ba-item';
  const itemTitle = doc.createElement('strong');
  const ownerLine = doc.createElement('small');
  const description = doc.createElement('div');
  const flavor = doc.createElement('i');
  const usage = doc.createElement('small');
  tooltip.append(itemTitle, ownerLine, description, flavor, usage);
  const showItem = (hover: ItemHover | null) => {
    tooltip.hidden = true;
    if (!hover || trial.active || film.active || book?.visible || !inside || directorActive || portrait || latest?.paused) return;
    const info = ITEM_CATALOG[hover.item];
    itemTitle.textContent = info.name;
    ownerLine.textContent = hover.actor === 'player' ? '你的道具' : hover.steal ? '对手的道具 · 手套选中' : '对手的道具';
    flavor.textContent = itemFlavor(hover.item) ?? '';
    usage.textContent = hover.steal ? (hover.actor === 'boss' ? '点击偷走这一件，并立即使用' : '取消窃取') : hover.actor === 'boss' ? '无法动用对手的道具' : '';
    description.textContent = info.summary;
    const rect = surface?.getBoundingClientRect();
    const w = doc.documentElement.clientWidth, h = doc.documentElement.clientHeight;
    const x = (rect?.left ?? 0) + hover.x * (rect?.width ?? w);
    const y = (rect?.top ?? 0) + hover.y * (rect?.height ?? h);
    tooltip.hidden = false;
    const left = Math.min(x + 18, w - tooltip.offsetWidth - 12);
    const above = y - tooltip.offsetHeight - 22;
    tooltip.style.left = Math.max(12, left) + 'px';
    tooltip.style.top = Math.max(12, above >= 12 ? above : Math.min(y + 22, h - tooltip.offsetHeight - 12)) + 'px';
  };
  const actions = doc.createElement('div');
  const tools=doc.createElement('nav');
  tools.setAttribute('aria-label','牌局工具');
  actions.className='ba-keys';
  panel.append(header, heading, player, dealer, hint, notice, tools, actions);

  const mobileBar = doc.createElement('div');
  mobileBar.className='ba-mobile';
  mobileBar.setAttribute('aria-label', '触屏操作');
  mobileBar.hidden = true;
  mobileBar.style.cssText = 'position:fixed;inset-inline:0;bottom:0;z-index:30;display:flex;justify-content:center;gap:.5rem;flex-wrap:wrap;padding:.75rem;padding-bottom:max(.75rem,env(safe-area-inset-bottom,0px));pointer-events:none';
  const narration = doc.createElement('div');
  narration.setAttribute('aria-live', 'polite');
  narration.dataset.dialogue='clue';
  const dialogueStyle=doc.createElement('style');
  dialogueStyle.textContent=`
    [data-dialogue]{position:absolute;pointer-events:none;z-index:60;box-sizing:border-box;font:16px/1.5 "Songti SC",SimSun,serif;color:#e8dccbe6;letter-spacing:.18em;text-shadow:0 2px 4px black,0 0 12px black}
    [data-dialogue]:not([data-speaker=enemy]){inset-inline:0;margin-inline:auto;width:min(36rem,100% - 3rem);text-align:center;bottom:12vh}
    [data-dialogue=clue]:not([data-speaker=enemy]){position:fixed;bottom:16vh}
    [data-dialogue=film]:not([data-speaker=enemy]){bottom:5vh;min-height:4.5rem;max-width:32rem;padding:6px 16px}
    [data-dialogue][data-speaker=sister]{color:#fde8c3}
    [data-dialogue][data-speaker=enemy]{width:min(22rem,34vw);padding:12px 16px;border:1px solid #7f1d1d99;background:#000d;color:#fef2f2e6;box-shadow:0 10px 30px #0009;font-size:14px;line-height:1.625;letter-spacing:.12em}
    [data-dialogue][data-speaker=enemy]::before{content:"";position:absolute;top:50%;left:-7px;width:12px;height:12px;transform:translateY(-50%) rotate(45deg);background:#070505;border-left:1px solid #7f1d1d99;border-bottom:1px solid #7f1d1d99}
  `;
  root.append(dialogueStyle);
  narration.hidden = true;

  // 叙事导演覆盖层（对齐兼容层 `NarrativeOverlay`）：黑场 / 对焦 / 遮幅 / 账页 / 字幕 / 跳过。
  // 导演暗角随分镜更新，常态颗粒由 tableAtmosphere 管理。
  const narrativeLayer = doc.createElement('section');
  narrativeLayer.setAttribute('aria-label', '叙事');
  narrativeLayer.hidden = !introPending;
  narrativeLayer.style.cssText = 'position:fixed;inset:0;z-index:65;pointer-events:none;overflow:hidden';
  const nBlack = doc.createElement('div');
  nBlack.style.cssText = 'position:absolute;inset:0;background:#000;opacity:0;transition:opacity .7s';
  if (introPending) nBlack.style.opacity='1';
  const nVignette = doc.createElement('div');
  nVignette.style.cssText = 'position:absolute;inset:0;opacity:0;transition:opacity .8s;background:radial-gradient(ellipse 78% 70% at 50% 50%, rgba(0,0,0,0) 38%, rgba(0,0,0,.55) 72%, rgba(0,0,0,.9) 100%)';
  const nFocus = doc.createElement('div');
  nFocus.style.cssText = 'position:absolute;inset:0;backdrop-filter:blur(0px);-webkit-backdrop-filter:blur(0px);transition:backdrop-filter 1.6s ease-out,-webkit-backdrop-filter 1.6s ease-out';
  const nBarTop = doc.createElement('div');
  const nBarBottom = doc.createElement('div');
  nBarTop.style.cssText = 'position:absolute;inset-inline:0;top:0;background:#000;height:0;transition:height .7s';
  nBarBottom.style.cssText = 'position:absolute;inset-inline:0;bottom:0;background:#000;height:0;transition:height .7s';
  const nLedger = doc.createElement('div');
  nLedger.style.cssText = 'position:absolute;top:50%;right:7vw;width:14rem;padding:1.25rem;font-size:.8rem;line-height:1.6;color:#2c2016;background:linear-gradient(160deg,#c9b998,#b3a184);box-shadow:0 25px 50px -12px rgba(0,0,0,.6);transition:transform .7s;transform:translateY(-50%) rotate(2deg) translateX(150%)';
  const ledgerTitle = doc.createElement('p');
  ledgerTitle.textContent = '账房 · 血债转记';
  ledgerTitle.style.cssText = 'margin:0;font-size:.6rem;letter-spacing:.3em;opacity:.6';
  const ledgerRows = doc.createElement('dl');
  ledgerRows.style.cssText = 'margin:.75rem 0 0;padding-top:.75rem;border-top:1px solid rgba(90,70,50,.4);display:grid;grid-template-columns:auto 1fr;gap:.35rem .5rem';
  for (const [label, value] of [['原担保人', '小棠'], ['欠血', '已付七袋'], ['去向', '转三楼补针 · 已收']] as const) {
    const term = doc.createElement('dt');
    term.textContent = label;
    term.style.cssText = 'opacity:.55';
    const detail = doc.createElement('dd');
    detail.textContent = value;
    detail.style.cssText = 'margin:0;text-align:right';
    ledgerRows.append(term, detail);
  }
  nLedger.append(ledgerTitle, ledgerRows);
  const nSubtitle = doc.createElement('div');
  nSubtitle.setAttribute('aria-live', 'polite');
  nSubtitle.hidden = true;
  nSubtitle.dataset.dialogue='director';
  const nEnemy = doc.createElement('div');
  nEnemy.setAttribute('aria-live', 'polite');
  nEnemy.hidden = true;
  nEnemy.dataset.dialogue='director';
  nEnemy.dataset.speaker='enemy';
  let anchor={offsetX:0,y:.35,visible:false};
  const placeEnemy=()=>{
    const view=doc.defaultView;
    if(!view || (nEnemy.hidden && (narration.hidden || narration.dataset.speaker!=='enemy')))return;
    const x=.5+anchor.offsetX*view.innerHeight/view.innerWidth;
    const visible=anchor.visible && x>.04 && x<.94 && anchor.y>.06 && anchor.y<.9;
    const box=nEnemy.hidden?narration:nEnemy;
    // Keep the same bubble beside the close-up while the speaker is off camera.
    if (box === narration && trial.active && !visible) {
      positionEnemy(box, view.innerWidth - box.offsetWidth - 104, view.innerHeight * .42, true);
      return;
    }
    positionEnemy(box,x*view.innerWidth,anchor.y*view.innerHeight,visible,latest?.levelIndex===2);
  };
  const nSkip = doc.createElement('button');
  nSkip.type = 'button';
  nSkip.textContent = '长按空格跳过';
  nSkip.hidden = true;
  narrativeLayer.append(nBlack, nVignette, nFocus, nBarTop, nBarBottom, nLedger, nSubtitle, nEnemy, nSkip);
  const tSkip = doc.createElement('button');
  tSkip.type = 'button';
  tSkip.textContent = '长按空格跳过教程';
  tSkip.hidden = true;

  const writeSettings = (settings: { muted: boolean; volume: number }) => {
    try { doc.defaultView?.localStorage.setItem(settingsKey, JSON.stringify({ v: 1, quality, ...settings })); }
    catch { /* 隐私模式下本次会话仍然生效。 */ }
  };
  let { muted, volume, quality } = readSettings(doc.defaultView);
  audio.setMasterVolume(muted ? 0 : volume);

  const atmosphere=tableAtmosphere(root,quality);
  const tutorial = tutorialHistory(doc.defaultView);
  type GuideHandle = ReturnType<typeof guide>;
  let book: GuideHandle | undefined;
  let openingBook = false;
  let guidePause = false;
  const showGuide = (page: GuidePage) => {
    if (!active || !latest || openingBook || book?.visible) return;
    openingBook = true;
    syncAudio();
    const snap = latest;
    guidePause = !snap.paused && snap.started && !['victory','gameOver'].includes(snap.phase);
    if (guidePause) send({type:'pause'});
    showItem(null);
    const done = () => {
      openingBook = false;
      if (active && guidePause) send({type:'resume'});
      guidePause = false;
      if (active) syncAudio();
    };
    try {
      book ??= guide(root, tutorial.reset, () => audio.playPageTurn());
      book.open(snap, page, done);
    } catch (error) {
      done();
      console.error('打开牌桌手册失败', error);
      showNotice('手册加载失败，请重试。');
    }
  };
  const send = (action: TableAction) => {
    port.postMessage({ channel: tableChannel, action } satisfies TableMessage);
  };
  type DevHandle = ReturnType<typeof developerPanel>;
  let devInst: DevHandle | undefined;
  let devLoading: Promise<DevHandle> | undefined;
  const devPresses: number[] = [];
  const dev = {
    sync(state: GameSnapshot) { devInst?.sync(state); },
    press(state: GameSnapshot, at: number) {
      if (devInst) { devInst.press(state, at); return; }
      if (state.paused) { devPresses.length = 0; return; }
      devPresses.push(at);
      while (devPresses.length > 0 && at - devPresses[0]! > 1600) devPresses.shift();
      if (devPresses.length < 4) return;
      devPresses.length = 0;
      void (devLoading ??= import('./dev-panel.ts').then((mod) => {
        const inst = mod.developerPanel(root, send);
        if (!active) { inst.dispose(); return inst; }
        devInst = inst;
        if (latest) inst.sync(latest);
        return inst;
      })).then((inst) => {
        if (!active) return;
        const s = latest ?? state;
        for (let i = 0; i < 4; i += 1) inst.press(s, at + i);
      });
    },
    dispose() { devInst?.dispose(); },
  };
  const addButton = (label: string, action: () => void) => {
    const button = doc.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', action);
    actions.append(button);
  };
  for (const page of ['道具图鉴','战报'] as const) {
    const b = doc.createElement('button');
    b.className = 'corner-chip';
    b.type = 'button';
    b.textContent = page === '战报' ? page : '规则 / 图鉴';
    b.onclick = () => showGuide(page);
    tools.append(b);
  }
  const mute=doc.createElement('button');
  const slider=doc.createElement('input');
  mute.className='corner-chip';
  slider.className='volume-slider';
  slider.type='range';slider.min='0';slider.max='100';slider.step='5';slider.setAttribute('aria-label','主音量');
  function reflectSound(){
    mute.textContent=muted?'音量 关':'音量 开';
    mute.setAttribute('aria-pressed',String(muted));
    slider.value=String(Math.round(volume*100));
    audio.setMasterVolume(muted?0:volume);
  }
  mute.onclick=()=>{muted=!muted;reflectSound();writeSettings({muted,volume})};
  slider.oninput=()=>{muted=false;volume=Number(slider.value)/100;reflectSound();writeSettings({muted,volume})};
  tools.append(mute,slider);reflectSound();
  let starting = false;
  let active = true;
  /** 最近一次快照：键盘快捷键按它判定阶段与锁状态（对齐兼容层 `snapshotRef`） */
  let latest: GameSnapshot | null = null;
  const hand = trumpHand(root,(index,id)=>{
    if (latest?.phase==='playerTurn' && !latest.paused && !latest.inputLocked &&
        latest.player.trumps[index]===id && !directorActive) {
      if (latest.trial) trial.pick({type:'trump',index});
      else send({type:'trump',index});
    }
  }, { ready: () => trial.input === 'trump', dismiss: () => trial.dismissHand() });
  const enemyCard = bossTrumpOverlay(root,
    id => send({type:'confirmBossTrump',id}),
    () => { if (audio.isReady) audio.playBossTrump(); });
  const openHand=()=>{
    if (latest?.trial && trialStep(latest) !== 'trump') return;
    if (!book?.visible && !film.active && latest?.phase==='playerTurn' && !latest.paused && !latest.inputLocked && !directorActive) hand.show(latest.player.trumps, !!latest.trial);
  };
  const rules = trialRule(root);
  const trial = trialDialogue({
    send, rule: rules.show, onAdvance: rules.onAdvance,
    snap: id => postScene({ channel:sceneChannel, type:'trialSnap', id }),
    say(channel, text) {
      if (text && audio.isReady) audio.playTypeTick();
      showLine(channel, text);
      if (text && hand.visible) narration.style.zIndex = '102';
    },
    move: (shot, id) => postScene({ channel:sceneChannel, type:'trialMove', shot, id }),
    effect(name) {
      switch (name) {
        case 'hand': openHand(); break;
        case 'arm': postScene({channel:sceneChannel, type:'armTarget'}); break;
        case 'reward': postScene({channel:sceneChannel, type:'trialReward'}); break;
        case 'flicker': postScene({channel:sceneChannel, type:'trialFlicker'}); break;
        case 'black': rules.black(true); break;
        case 'clear': rules.black(false); break;
      }
    },
  });
  /** 场景闸门是否已放行枪口选择（引擎 `targetAwaitingGun` 不进快照） */
  let pickReady = false;
  /** 场景私有态：点枪后才允许点血袋；手套窃取独占拾取。 */
  let targetArmed = false;
  let stealTargeting = false;
  let sceneHint: string | null = null;
  let touchMode = false;
  let portrait = false;
  interface NarrationLine { readonly text: string; readonly ms: number; readonly channel: 'player' | 'enemy' | 'sister' }
  const openingClue: NarrationLine[] = [
    { text: '想知道你妹妹的下落，就得坐下来玩完这场游戏', ms: 1735, channel: 'enemy' },
    { text: '她还活着？', ms: 855, channel: 'player' },
    { text: '当然，她的账可还没还清。', ms: 1420, channel: 'enemy' },
  ];
  let openingCluePlayed = false;
  let narrativeActive = false;
  let narrationQueue: readonly NarrationLine[] = [];
  let narrationTimer: ReturnType<typeof setTimeout> | undefined;
  let heartbeatTimer: ReturnType<typeof setInterval> | undefined;
  let heartbeatBpm = 0;
  const postScene = (message: SceneControlMessage) => port.postMessage(message);
  let offerTrial = false;
  const startNarrative = (mode: NarrativeMode) => {
    offerTrial = mode === 'intro' && !tutorial.has('trial');
    postScene({ channel: sceneChannel, type: 'beginNarrative', mode, offerTrial });
  };

  // ── 叙事导演画面（兼容层 NarrativeDirector + NarrativeOverlay）──
  const narrativeSeenKey = (mode: NarrativeMode) => `blood-ante.narrativeSeen.${mode}`;
  const hasSeenNarrative = (mode: NarrativeMode) => {
    try { return doc.defaultView?.localStorage.getItem(narrativeSeenKey(mode)) === '1'; }
    catch { return false; }
  };
  const markNarrativeSeen = (mode: NarrativeMode) => {
    try { doc.defaultView?.localStorage.setItem(narrativeSeenKey(mode), '1'); }
    catch { /* 写不进去就下次再看一遍，不阻塞流程 */ }
  };
  let narrativeVisual: NarrativeVisual | null = null;
  /** 导演是否在播（兼容层 `narrative !== null`）：期间桌面动作、键盘与移动条全部让位 */
  let directorActive = introPending;
  /** 叙事期间到达的线索对白（兼容层 `pendingClueRef`） */
  let pendingClue: readonly NarrationLine[] | null = null;
  /** 兜底放行：table 事件先于场景 `narrative` 消息到达时，导演画面还没开，不能让对白一直卡着 */
  let pendingClueTimer: ReturnType<typeof setTimeout> | undefined;
  /** ch3 线索句延半拍（兼容层 `App.tsx:1024` 的 3000ms） */
  let delayedClueTimer: ReturnType<typeof setTimeout> | undefined;
  let typeRaf = 0;
  let typedLast = -1;
  let subtitleReceivedAt = 0;
  // 兼容层 `narrative/dialogue.ts` 的逐字节奏
  const TYPE_CHAR_MS = 55;
  const TYPE_PAUSE_MS = 180;
  const TYPE_PAUSE_CHARS = '，。、！？…—';
  const stopTyping = () => {
    if (typeRaf !== 0) doc.defaultView?.cancelAnimationFrame(typeRaf);
    typeRaf = 0;
  };
  let typedTimesMs: Uint16Array = new Uint16Array(0);
  let typedSliceEnds: Uint16Array = new Uint16Array(0);
  const compileSubtitle = (text: string) => {
    const times: number[] = [];
    const ends: number[] = [];
    let acc = 0;
    let utf16 = 0;
    for (const ch of text) {
      times.push(acc);
      utf16 += ch.length;
      ends.push(utf16);
      acc += TYPE_CHAR_MS + (TYPE_PAUSE_CHARS.includes(ch) ? TYPE_PAUSE_MS : 0);
    }
    typedTimesMs = Uint16Array.from(times);
    typedSliceEnds = Uint16Array.from(ends);
  };
  const paintSubtitle = () => {
    const subtitle = narrativeVisual?.subtitle ?? null;
    const sliceEnd = subtitle && typedLast > 0 ? (typedSliceEnds[typedLast - 1] ?? 0) : 0;
    const shown = subtitle ? subtitle.text.slice(0, sliceEnd) : '';
    const enemy = subtitle?.channel === 'enemy';
    nSubtitle.hidden = !subtitle || enemy;
    nEnemy.hidden = !subtitle || !enemy;
    nSubtitle.textContent = subtitle && !enemy ? shown : '';
    nEnemy.textContent = subtitle && enemy ? shown : '';
    nSubtitle.dataset.speaker=subtitle?.channel ?? 'player';
    placeEnemy();
  };
  const tickTyping = () => {
    const view = doc.defaultView;
    const subtitle = narrativeVisual?.subtitle;
    if (!view || !subtitle) {
      typeRaf = 0;
      return;
    }
    const elapsed = Math.max(
      ((narrativeVisual?.now ?? 0) - subtitle.at) * 1000,
      view.performance.now() - subtitleReceivedAt,
    );
    let count = typedLast < 0 ? 0 : typedLast;
    const total = typedTimesMs.length;
    while (count < total && elapsed >= typedTimesMs[count]!) {
      count += 1;
    }
    if (count !== typedLast) {
      if (count > typedLast && typedLast >= 0 && audio.isReady) audio.playTypeTick();
      typedLast = count;
      paintSubtitle();
    }
    // 整句已完整打出后立即停止空转 rAF
    if (count < total) {
      typeRaf = view.requestAnimationFrame(tickTyping);
    } else {
      typeRaf = 0;
    }
  };
  const flushPendingClue = () => {
    if (pendingClueTimer !== undefined) clearTimeout(pendingClueTimer);
    pendingClueTimer = undefined;
    if (!pendingClue) return;
    const lines = pendingClue;
    pendingClue = null;
    narrate(lines);
  };
  /**
   * 强制排队（兼容层 `pendingClueRef.current = lines`）：
   * `fallbackMs > 0` 时若导演画面迟迟没开（消息竞态或未触发），到点自行放行。
   */
  const holdClue = (lines: readonly NarrationLine[], fallbackMs = 0) => {
    pendingClue = lines;
    if (pendingClueTimer !== undefined) clearTimeout(pendingClueTimer);
    pendingClueTimer = undefined;
    if (fallbackMs > 0) {
      pendingClueTimer = setTimeout(() => {
        pendingClueTimer = undefined;
        if (!directorActive) flushPendingClue();
      }, fallbackMs);
    }
  };
  const queueClue = (lines: readonly NarrationLine[]) => {
    if (film.active || directorActive || narrativeActive) {
      holdClue(lines);
      return;
    }
    narrate(lines);
  };
  const film=cinema(root,audio,pause=>send({type:pause?'pause':'resume'}),()=>{
    if(latest)render(latest);
    if(!film.active)flushPendingClue();
  });
  let lastNBlack = -1;
  let lastNVignette = -1;
  let lastNFocus = -1;
  let lastNLetterbox: boolean | null = null;
  let lastNLedger: boolean | null = null;
  const renderNarrative = (visual: NarrativeVisual, vignette: number) => {
    const previous = narrativeVisual;
    const activeChanged = !previous || previous.active !== visual.active;
    narrativeVisual = visual;
    directorActive = visual.active;
    if (narrativeLayer.hidden === visual.active) narrativeLayer.hidden = !visual.active;
    if (visual.black !== lastNBlack) {
      lastNBlack = visual.black;
      nBlack.style.opacity = String(visual.black);
    }
    const vigOp = Math.max(0, Math.min(1, vignette / 1.2)) * 0.85;
    if (vigOp !== lastNVignette) {
      lastNVignette = vigOp;
      nVignette.style.opacity = String(vigOp);
    }
    const effFocus = visual.active && visual.focus > 0 ? visual.focus : 0;
    if (effFocus !== lastNFocus) {
      lastNFocus = effFocus;
      const blur = effFocus > 0 ? `blur(${effFocus}px)` : 'none';
      nFocus.style.backdropFilter = blur;
      nFocus.style.setProperty('-webkit-backdrop-filter', blur);
    }
    if (visual.letterbox !== lastNLetterbox) {
      lastNLetterbox = visual.letterbox;
      const bar = visual.letterbox ? '9vh' : '0vh';
      nBarTop.style.height = bar;
      nBarBottom.style.height = bar;
    }
    if (visual.ledger !== lastNLedger) {
      lastNLedger = visual.ledger;
      nLedger.style.transform = `translateY(-50%) rotate(2deg) translateX(${visual.ledger ? '0%' : '150%'})`;
    }
    const subtitle = visual.subtitle;
    if (!subtitle) {
      if (previous?.subtitle) {
        stopTyping();
        typedLast = -1;
        paintSubtitle();
      }
    } else if (!previous?.subtitle || previous.subtitle.text !== subtitle.text || previous.subtitle.at !== subtitle.at) {
      typedLast = -1;
      compileSubtitle(subtitle.text);
      subtitleReceivedAt = doc.defaultView?.performance.now() ?? 0;
      paintSubtitle();
      if (typeRaf === 0) typeRaf = doc.defaultView?.requestAnimationFrame(tickTyping) ?? 0;
    }
    const showNarrativeSkip = visual.active && visual.mode !== 'endingB' && !portrait;
    narrativeHoldSkip.setVisible(showNarrativeSkip);
    if (visual.active) {
      // 导演画面已开：兜底定时器作废，改由播完时统一放行
      if (pendingClueTimer !== undefined) clearTimeout(pendingClueTimer);
      pendingClueTimer = undefined;
    } else if (activeChanged) {
      // 播完或跳过：记已读，并放行排队中的线索对白
      markNarrativeSeen(visual.mode);
      if (visual.mode === 'intro' && previous?.active && offerTrial) {
        offerTrial = false;
        openingCluePlayed = true;
        trial.beginClue();
        narrate(openingClue);
        syncTrialSkip();
      }
      if(visual.mode==='endingB'&&previous?.active)film.ending(true);
      flushPendingClue();
    }
    if (activeChanged && latest) render(latest);
  };
  const narrativeHoldSkip = attachHoldToSkip(
    nSkip,
    () => {
      if (!directorActive || !narrativeVisual || narrativeVisual.mode === 'endingB') return;
      markNarrativeSeen(narrativeVisual.mode);
      postScene({ channel: sceneChannel, type: 'skipNarrative' });
    },
    {
      testId: 'narrative-hold-skip',
      ariaLabel: '长按空格或触摸跳过开场运镜',
      position: 'absolute',
      zIndex: 66,
      isEnabled: () => !nSkip.hidden && directorActive && narrativeVisual?.mode !== 'endingB' && !portrait && !openingBook && !book?.visible,
    },
  );
  const canSkipTrial = () =>
    trial.active && !directorActive && !film.active && !portrait && !openingBook && !book?.visible && latest?.phase !== 'execution';
  const trialHoldSkip = attachHoldToSkip(
    tSkip,
    () => {
      if (!canSkipTrial()) return;
      if (narrationTimer !== undefined) {
        clearTimeout(narrationTimer);
        narrationTimer = undefined;
      }
      narrationQueue = [];
      narrativeActive = false;
      narration.hidden = true;
      narration.replaceChildren();
      if (hand.visible) hand.clear();
      trial.skip(true);
      syncTrialSkip();
    },
    {
      testId: 'trial-hold-skip',
      ariaLabel: '长按空格或触摸跳过新手教程',
      position: 'fixed',
      zIndex: 106,
      isEnabled: () => !tSkip.hidden && canSkipTrial(),
    },
  );
  const syncTrialSkip = () => {
    trialHoldSkip.setVisible(canSkipTrial());
  };

  const clearNarration = () => {
    if (narrationTimer !== undefined) clearTimeout(narrationTimer);
    narrationTimer = undefined;
    narrationQueue = [];
    narrativeActive = false;
    narration.hidden = true;
    narration.replaceChildren();
    trial.start();
    if (latest) render(latest);
  };
  const showLine = (channel: NarrationLine['channel'], text: string) => {
    narration.hidden = !text;
    narration.style.cssText='';
    narration.dataset.speaker=channel;
    narration.textContent=text;
    placeEnemy();
  };
  const advanceNarration = () => {
    const next = narrationQueue[0];
    if (!next) {
      clearNarration();
      return;
    }
    narrativeActive = true;
    showLine(next.channel, next.text);
    narrationQueue = narrationQueue.slice(1);
    if (trial.active) rules.onAdvance(() => {
      clearTimeout(narrationTimer);
      advanceNarration();
    });
    narrationTimer = setTimeout(advanceNarration, next.ms);
  };
  const narrate = (lines: readonly NarrationLine[]) => {
    if (narrationTimer !== undefined) clearTimeout(narrationTimer);
    narrationTimer = undefined;
    narrationQueue = lines;
    if (lines.length === 0) {
      clearNarration();
      return;
    }
    narrativeActive = true;
    if (latest) render(latest);
    advanceNarration();
  };
  const syncHeartbeat = (state: GameSnapshot) => {
    const ratio = state.player.maxHp > 0 ? state.player.hp / state.player.maxHp : 0;
    const wanted = state.started && !state.paused && state.phase !== 'gameOver' && state.phase !== 'victory'
      ? Math.round(64 + (1 - Math.max(0, Math.min(1, ratio))) * 66) : 0;
    if (wanted === heartbeatBpm) return;
    if (heartbeatTimer !== undefined) clearInterval(heartbeatTimer);
    heartbeatTimer = undefined;
    heartbeatBpm = wanted;
    if (wanted > 0 && audio.isReady) {
      heartbeatTimer = setInterval(() => {
        if (doc.defaultView?.document.hidden !== true && audio.isReady) audio.playHeartbeat(heartbeatBpm);
      }, 60000 / wanted);
    }
  };

  const addMobileButton = (label: string, action: () => void, disabled = false) => {
    const button = doc.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.disabled = disabled;
    button.className = 'metal-btn' + (label.startsWith('王牌') ? ' metal-btn--ghost' : label.startsWith('射向') ? ' metal-btn--primary' : '') + (disabled ? ' is-disabled' : '');
    button.addEventListener('click', action);
    mobileBar.append(button);
  };
  const renderMobile = (state: GameSnapshot | null) => {
    if (!touchMode || portrait || !state || trial.active) {
      mobileBar.hidden = true;
      mobileBar.style.display = 'none';
      return;
    }
    const targeting = state.phase === 'targeting' && state.pendingShot === 'player';
    // 兼容层 `mobileControlsVisible`（App.tsx:1185）只让位导演 / 2D 过场，不含线索对白
    if ((state.phase !== 'playerTurn' && !targeting) || !state.started || state.paused || directorActive || film.active || stealTargeting) {
      mobileBar.hidden = true;
      mobileBar.style.display = 'none';
      return;
    }
    mobileBar.hidden = false;
    mobileBar.style.display = 'flex';
    mobileBar.replaceChildren();
    // 兼容层 `tableActionsAllowed`（App.tsx:1184）同理：线索对白期间不锁桌面动作
    const allowed = !state.inputLocked && !state.paused && !directorActive;
    if (targeting) {
      if (!pickReady || !targetArmed) {
        addMobileButton('点枪选目标', () => postScene({ channel: sceneChannel, type: 'armTarget' }), !pickReady);
      } else {
        addMobileButton('射向它', () => send({ type: 'target', actor: 'boss' }));
        addMobileButton('射向自己', () => send({ type: 'target', actor: 'player' }));
      }
      return;
    }
    addMobileButton('要牌', () => send({ type: 'hit' }), !allowed || state.player.hand.busted);
    addMobileButton('停牌', () => send({ type: 'stand' }), !allowed);
    if (state.player.trumps.length > 0) {
      addMobileButton(`王牌 ${state.player.trumps.length}`, openHand, !allowed);
    }
  };
  // Input mode changes on interaction. Media queries also cover rotation before the first tap.
  const coarse = doc.defaultView?.matchMedia('(pointer: coarse)');
  const vertical = doc.defaultView?.matchMedia('(orientation: portrait)');
  const syncLayout = () => {
    touchMode = coarse?.matches === true || host.controlMode?.read() === 'touch';
    panel.classList.toggle('is-touch', touchMode);
    const size = host.drawingBufferSize?.();
    portrait = touchMode && (vertical?.matches ?? (!!size && size.height > size.width));
    placeEnemy();
    if (portrait && hand.visible) {
      hand.clear();
      trial.dismissHand();
    }
    enemyCard.sync(latest?.bossTrump, portrait || !!latest?.paused || directorActive || film.active);
    renderMobile(latest);
    panel.hidden = portrait || directorActive || film.active || trial.active;
    narrativeHoldSkip.setVisible(!!narrativeVisual?.active && narrativeVisual.mode !== 'endingB' && !portrait);
    syncTrialSkip();
  };

  const begin = async (action: TableAction) => {
    if (starting) return;
    starting = true;
    try {
      await audio.unlock();
      await prepareAudio();
    } catch (error) {
      notice.textContent = '音频准备失败：' + String(error);
    } finally {
      starting = false;
      if (active) {
        send(action);
        if (audio.isReady) audio.startAmbient();
      }
    }
  };
  /**
   * 开播叙事段落（入场 / 重开）：先解锁音频，再让场景导演接管。
   * 入场结束后由界面接管试局选择，重开仍走导演原有流程。
   */
  const beginScene = async (mode: NarrativeMode) => {
    if (starting) return;
    starting = true;
    try {
      await audio.unlock();
      await prepareAudio();
    } catch (error) {
      notice.textContent = '音频准备失败：' + String(error);
    } finally {
      starting = false;
      if (active) {
        startNarrative(mode);
        if (audio.isReady) audio.startAmbient();
      }
    }
  };
  const overlays = tableOverlays(panel, {
    resume: () => send({ type: 'resume' }),
    restart: () => {
      if (starting) return;
      if (latest?.paused) send({ type: 'resume' });
      void beginScene('restart');
    },
    rules: () => showGuide('规则'),
    retry: () => send({ type: 'retry' }),
    quality: () => quality,
    setQuality(mode) {
      quality = mode;
      writeSettings({ muted, volume });
      atmosphere.apply(quality);
    },
  });
  let lastShadeLevel = -1;
  let lastTitle = '';
  let lastRound = '';
  let lastHeading = '';
  let lastPlayerText = '';
  let lastDealerText = '';
  let lastHintText = '';
  const render = (state: GameSnapshot) => {
    latest = state;
    flip.style.visibility=state.paused ? 'hidden' : 'visible';
    lensShade.style.visibility=state.paused ? 'hidden' : 'visible';
    if (trial.sync(state, targetArmed)) {
      tutorial.mark('trial');
      showNotice('');
      showItem(null);
    }
    dev.sync(state);
    if (hand.visible && (state.phase!=='playerTurn'||state.paused||state.inputLocked)) hand.clear();
    syncAudio();
    syncHeartbeat(state);
    if (state.started) {
      if (state.levelIndex === 0 || state.levelIndex === 1) film.preloadChapter(state.levelIndex + 1);
      if (state.levelIndex === 2) film.preloadEnding(true);
      if (state.player.hp <= 2) film.preloadEnding(false);
    }
    atmosphere.sync(state.levelIndex,state.paused||directorActive);
    if (state.levelIndex !== lastShadeLevel) {
      lastShadeLevel = state.levelIndex;
      panel.style.setProperty("--shade",String(.31+.06*state.levelIndex));
    }
    syncLayout();
    const nextHint = sceneHint ?? '';
    if (nextHint !== lastHintText) { lastHintText = nextHint; hint.textContent = nextHint; }
    const nextTitle = 'BLOOD ANTE  ·  第 '+(state.levelIndex+1)+' 层';
    if (nextTitle !== lastTitle) { lastTitle = nextTitle; title.textContent = nextTitle; }
    const nextRound = '回合 '+(state.round||1)+'  ·  '+phases[state.phase]+'  ·  牌堆 1–11';
    if (nextRound !== lastRound) { lastRound = nextRound; round.textContent = nextRound; }
    const nextHeading = state.level.name + ' · 回合 ' + state.round + ' · ' + phases[state.phase];
    if (nextHeading !== lastHeading) { lastHeading = nextHeading; heading.textContent = nextHeading; }
    const nextPlayer = '你的牌 ' + state.player.hand.cards.map(formatCard).join(' ')
      + ' · ' + state.player.hand.total + '/' + state.roundTarget + ' · 血袋 ' + state.player.hp;
    if (nextPlayer !== lastPlayerText) { lastPlayerText = nextPlayer; player.textContent = nextPlayer; }
    const nextDealer = '对手的牌 ' + state.boss.visibleHand.visible.map((card) => card ? formatCard(card) : '暗牌').join(' ')
      + ' · 血袋 ' + state.boss.hp;
    if (nextDealer !== lastDealerText) { lastDealerText = nextDealer; dealer.textContent = nextDealer; }
    const rest = state.paused || state.phase === 'victory' || state.phase === 'gameOver';
    header.hidden = !state.started;
    if (!trial.active && !directorActive && !film.active) overlays.sync(state, guidePause);
    if (rest) showItem(null);
    actions.className = state.started ? 'ba-keys' : 'ba-start';
    actions.setAttribute('aria-label', phases[state.phase]);
    actions.replaceChildren();
    // 导演画面占满期间不挂任何桌面动作（兼容层 `tableActionsAllowed` / `mobileControlsVisible` 都含 `!narrativeActive`）
    tools.hidden=directorActive||film.active||!state.started;
    if (directorActive || film.active || trial.active) return;
    if (!state.started) {
      addButton('开始对局', () => void beginScene('intro'));
      const checkpoint = readCheckpoint(doc.defaultView);
      if (checkpoint) addButton('继续第 ' + (checkpoint.levelIndex + 1) + ' 层', () => begin({
        type: 'checkpoint', ...checkpoint,
      }));
      return;
    }

    if (rest) return;
    // Desktop interaction stays on the table. Keyboard users can tab into the same actions.
    if (state.phase === 'playerTurn' && !state.inputLocked) {
      if (!state.player.hand.busted) addButton('要牌', () => send({ type: 'hit' }));
      addButton('停牌', () => send({ type: 'stand' }));
      state.player.trumps.forEach((id, index) => {
        addButton(TRUMP_CATALOG[id].name, () => send({ type: 'trump', index }));
      });
    }
    // 处决悬念停顿可跳过（兼容层只有 Space 键；原生补一个按钮入口，D5）
    if (state.phase === 'execution' && !state.paused) {
      addButton('跳过处决', () => send({ type: 'skipExecution' }));
    }
    // 枪口选择：引擎在枪弹出到位前会拒收 `chooseTarget`（`targetAwaitingGun`，不进快照）。
    // D3 与兼容层一致：先点枪（按钮 / 场景）进入 armed，再点血袋架提交；F/R 快捷键仍可直接选。
    if (state.phase === 'targeting' && state.pendingShot === 'player' && !state.inputLocked && !state.paused) {
      if (stealTargeting) {
        addButton('取消窃取', () => postScene({ channel: sceneChannel, type: 'cancelSteal' }));
      } else if (pickReady) {
        if (!targetArmed) {
          addButton('点枪选目标', () => postScene({ channel: sceneChannel, type: 'armTarget' }));
        } else {
          addButton('射向对手', () => send({ type: 'target', actor: 'boss' }));
          addButton('射向自己', () => send({ type: 'target', actor: 'player' }));
        }
      }
      if (!targetArmed) for (const id of new Set(state.player.items)) {
        // D11：引擎 `applyItemEffect` 只校验持有，不校验解锁；界面按 `unlockedItems` 前置拦截
        //（对齐兼容层 `App.tsx:1163-1166`）。
        const unlocked = () => {
          if (state.unlockedItems.includes(id)) return true;
          showNotice(`【${ITEM_CATALOG[id].name}】尚未解锁。`);
          return false;
        };
        if (id === 'gloves') {
          if (!stealTargeting) {
            addButton(ITEM_CATALOG[id].name, () => {
              if (!unlocked()) return;
              if (!state.boss.items.some((item) => item !== 'gloves')) {
                showNotice('它身上没有可以偷取的道具。');
                return;
              }
              postScene({ channel: sceneChannel, type: 'enterSteal' });
            });
          }
        } else {
          addButton(ITEM_CATALOG[id].name, () => {
            if (!unlocked()) return;
            send({ type: 'item', item: id });
          });
        }
      }
    }
    addButton('暂停', () => send({ type: 'pause' }));
    renderMobile(state);
  };

  const receive = ({ data }: MessageEvent<unknown>) => {
    if (isSceneControlMessage(data)) return;
    if (isSceneMessage(data)) {
      let changed = false;
      switch (data.type) {
        case 'shotTrace': console.info('BA_TRACE ' + data.line); return;
        case 'trialArrived': trial.arrived(data.id); return;
        case 'trialPick': trial.pick(data.pick); return;
        case 'dialogueAnchor':
          anchor=data;
          placeEnemy();
          return;
        case 'recovery':
          if (!motion?.matches) vision.seek(data.elapsedMs);
          break;
        case 'targetPickReady':
          changed = pickReady !== data.ready;
          pickReady = data.ready;
          break;
        case 'targetArmed':
          changed = targetArmed !== data.armed;
          targetArmed = data.armed;
          break;
        case 'stealTargeting':
          changed = stealTargeting !== data.active;
          stealTargeting = data.active;
          break;
        case 'openTrump': openHand(); break;
        case 'itemHover':
          showItem(data.hover);
          break;
        case 'hint':
          changed = sceneHint !== data.text;
          sceneHint = data.text;
          break;
        case 'hammerFlip': {
          const t=data.time;
          flip.hidden=t<1.6 || t>=2.3;
          if (!flip.hidden) {
            const k=Math.max(0,Math.min(1,(t-1.75)/.367));
            flip.style.opacity=String(Math.min(1,(t-1.6)/.07,(2.3-t)/.08));
            shadow.style.opacity=String(Math.max(0,Math.min(1,(t-1.68)/.066,(2.219-t)/.083)));
            shadow.style.transform='translate(-50%,-50%) rotate('+180*k*k*(3-2*k)+'deg)';
          }
          return;
        }
        case 'itemCue':
          if(!doc.hidden && audio.isReady) audio.playItemContact(data.item);
          return;
        case 'lensEffect':
          lensEffect(data.shade,data.focus);
          return;
        case 'sawCue':
          if (!doc.hidden && audio.isReady) audio.playSaw(data.cue);
          return;
        case 'syringeCue':
          if (!doc.hidden && audio.isReady) audio.playSyringe(data.cue);
          break;
        case 'audioCue':
          // 两条滑轨 / 托盘音都由场景在动画真正开始的那一帧发出（兼容层 cueBulletTrayReveal /
          // cueSupplyTrayRise），不在引擎事件当帧抢跑。
          if (audio.isReady && data.cue === 'bulletTrayReveal') audio.playBulletTrayReveal();
          else if (audio.isReady && data.cue === 'supplyTrayRise') audio.playSupplyTrayRise();
          else if (audio.isReady && data.cue === 'bossBreath') audio.playHeartbeat(54);
          else if (audio.isReady && data.cue === 'stitch') audio.playClickEmpty();
          break;
        // 叙事导演画面：覆盖层 / 字幕 / 跳过按钮都跟着场景时钟走（renderNarrative 内部自行重绘面板）
        case 'narrative':
          renderNarrative(data.visual, data.vignette);
          break;
      }
      if (changed && latest) render(latest);
      return;
    }
    if (!isTableMessage(data) || !('event' in data)) return;
    const event = data.event;
    const message = tableNotice(event);
    if (event.type === 'itemUsed') showNotice('');
    else if (message !== undefined) showNotice(message);
    switch (event.type) {
      case 'state': render(event.snapshot); break;
      case 'cardDealt': if (audio.isReady) audio.playCardDealRecorded(); break;
      // D10：兼容层 `playSpin` 由王牌亮牌触发；装弹改由场景 audioCue 播滑轨音。
      case 'trumpPlayed':
        if (event.actor === 'player' && audio.isReady) audio.playSpin();
        break;
      case 'reload': break;
      // 兼容层 cueSupplyTrayRise:7012-7014：托盘音在玩家托盘载着道具升回桌面那一帧由场景发 `audioCue`，
      // Boss 托盘在镜头外不发声；引擎事件当帧不再抢跑。
      case 'lootUnlocked': if (!trial.active) overlays.unlock(event.level, event.items); break;
      case 'supplyOffer': break;
      case 'bossSupply': break;
      case 'shot':
        if(event.chamber==='live'){
          flash.style.background=event.target==='player' && !motion?.matches
            ?'radial-gradient(circle 30vmin at 24% 20%,#680000ee,transparent 72%),radial-gradient(circle 24vmin at 76% 68%,#4e0000dd,transparent 76%),radial-gradient(ellipse,transparent 35%,#470000e0)'
            :'radial-gradient(ellipse 78% 70%,transparent 38%,#7a08086b 72%,#3a0000db)';
          if (motion?.matches) flash.animate([{opacity:.42},{opacity:.42}], {duration:900});
          else flash.animate([{opacity:1},{opacity:0}],{duration:850,easing:'ease-out'});
        }
        if (!audio.isReady) break;
        if (event.chamber === 'live') audio.playGunshot({ selfShot: event.target === 'player' });
        else audio.playEmptyClickRecorded();
        break;
      case 'roundStart':
        showNotice('');
        // 兼容层 `App.tsx:1014-1017`：ch1 首回合线索句，入场没播完就排队
        if (event.level === 1 && event.round === 1 && !trial.active) {
          if (!openingCluePlayed) queueClue(openingClue);
          openingCluePlayed = false;
        }
        // 兼容层 `App.tsx:1024`：ch3 首回合线索句延 3000ms，让场景的刻痕扫镜先落
        if (event.level === 3 && event.round === 1) {
          if (delayedClueTimer !== undefined) clearTimeout(delayedClueTimer);
          delayedClueTimer = setTimeout(() => {
            delayedClueTimer = undefined;
            queueClue([
              { text: '看到最下面的名字了吗？你再熟悉不过', ms: 1515, channel: 'enemy' },
              { text: '接下来的招数，你会很熟悉的', ms: 1295, channel: 'player' },
              { text: '现在，我就是她', ms: 965, channel: 'enemy' },
            ]);
          }, 3000);
        }
        break;
      case 'bossBark':
        // 兼容层 `App.tsx:992`：叙事占用期间不插话
        if (!directorActive && !narrativeActive && !trial.active) {
          narrate([{ text: event.action === 'hit' ? '再来一张' : '我不要了', ms: event.action === 'hit' ? 1100 : 1400, channel: 'enemy' }]);
        }
        break;
      case 'checkpoint':
        if (!event.resumed) {
          if (event.levelIndex === 0) {
            try { doc.defaultView?.localStorage.removeItem(seenKey); } catch { /* optional */ }
          } else film.chapter(event.levelIndex);
        }
        writeCheckpoint(doc.defaultView, { levelIndex: event.levelIndex, carryOver: event.carryOver, runRounds: event.runRounds });
        break;
      case 'gameOver':
        writeCheckpoint(doc.defaultView, null);
        clearNarration();
        if(event.winner==='boss')film.ending(false);
        break;
    }
  };

  /**
   * 键盘快捷键（对齐兼容层 `App.tsx:640-721`，D4）：
   * Esc 暂停 / 继续、Space 跳过处决、F/1 射向对手、R/2 射向自己、H 要牌、S 停牌。
   * 未暂停时 1.6 秒内连按 4 次 E 打开原版开发者面板。
   */
  const onKeyDown = (event: KeyboardEvent) => {
    if (portrait || openingBook || book?.visible || event.repeat || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    if (enemyCard.visible) {
      if (event.key === 'Enter' || event.code === 'Space') enemyCard.confirm();
      event.preventDefault();
      return;
    }
    if (film.key(event)) return;
    if(event.target===slider&&event.key==='Escape')slider.blur();
    if (hand.visible) {
      if (event.key==='Escape') { event.preventDefault(); hand.close(); }
      return;
    }
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable || (target.tagName === 'INPUT' && event.key!=='Escape') || target.tagName === 'TEXTAREA' || (target.tagName === 'SELECT' && event.key !== 'Escape'))
    ) {
      return;
    }
    const state = latest;
    if (trial.active) {
      if (state?.trial) {
        const step = trialStep(state);
        const key = event.key.toLowerCase();
        if (key === 'h' && step === 'hit') trial.pick({ type: 'hit' });
        if (key === 's' && (step === 'hit' || step === 'stand' || step === 'confirm')) trial.pick({ type: 'stand' });
      }
      if (event.key === 'Escape' && state?.phase !== 'execution') trial.skip();
      return;
    }
    // 兼容层 Esc（App.tsx:671）与其它键（:689）都只让位导演 / 2D 过场，线索对白期间照常响应
    if (state && event.key.toLowerCase() === 'e') {
      dev.press(state, event.timeStamp);
      return;
    }
    if (!state || !state.started || directorActive) return;
    const finished = state.phase === 'gameOver' || state.phase === 'victory';
    if (event.key === 'Escape') {
      if (stealTargeting) {
        event.preventDefault();
        postScene({ channel: sceneChannel, type: 'cancelSteal' });
        return;
      }
      if (finished) return;
      event.preventDefault();
      send({ type: state.paused ? 'resume' : 'pause' });
      return;
    }
    if (state.paused) return;
    if (state.phase === 'execution') {
      if (event.code === 'Space' || event.key === ' ') {
        event.preventDefault();
        send({ type: 'skipExecution' });
      }
      return;
    }
    if (state.phase === 'targeting') {
      if (stealTargeting || state.pendingShot !== 'player' || state.inputLocked || !pickReady) return;
      const key = event.key.toLowerCase();
      if (key === 'f' || key === '1') {
        event.preventDefault();
        send({ type: 'target', actor: 'boss' });
      } else if (key === 'r' || key === '2') {
        event.preventDefault();
        send({ type: 'target', actor: 'player' });
      }
      return;
    }
    if (state.phase !== 'playerTurn' || state.inputLocked) return;
    const key = event.key.toLowerCase();
    if (key === 'h') {
      event.preventDefault();
      if (!event.repeat && !state.player.hand.busted) send({ type: 'hit' });
    } else if (key === 's') {
      event.preventDefault();
      if (!event.repeat) send({ type: 'stand' });
    }
  };

  const updateAudio = tableAudio(audio, () => send({ type: 'pause' }));
  const syncAudio = () => updateAudio(latest, doc.hidden, directorActive || film.active || trial.active || openingBook);
  const onResize = () => syncLayout();
  coarse?.addEventListener('change', onResize);
  vertical?.addEventListener('change', onResize);
  const releaseControl = host.controlMode?.subscribe(syncLayout);
  // 界面只报告指针是否还在画布内。拾取坐标和点击仍由 Engine 的 InputSnapshot 提供。
  const surface = doc.querySelector('canvas');
  let inside = false;
  const boundary = (value: boolean) => {
    if (value === inside) return;
    inside = value;
    if (!inside) showItem(null);
    postScene({ channel: sceneChannel, type: 'hoverBoundary', inside });
  };
  const onSurface = (e: PointerEvent) => boundary(e.pointerType === 'mouse' && e.target === surface);
  const leave = () => boundary(false);
  doc.addEventListener('pointermove', onSurface, true);
  surface?.addEventListener('pointerleave', leave);
  doc.defaultView?.addEventListener('blur', leave);
  root.append(panel, mobileBar, narration, narrativeLayer, tSkip, tooltip);
  port.addEventListener('message', receive);
  port.start();
  doc.defaultView?.addEventListener('keydown', onKeyDown);
  doc.defaultView?.addEventListener('resize', onResize);
  doc.defaultView?.addEventListener('orientationchange', onResize);
  doc.addEventListener('visibilitychange', syncAudio);
  syncAudio();
  syncLayout();
  const motion = doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)');
  const location = doc.defaultView?.location;
  const trace = location?.origin === 'http://127.0.0.1:4174' && new URLSearchParams(location.search).has('shotTrace');
  const syncMotion = () => {
    if (motion?.matches) vision.clear();
    postScene({ channel: sceneChannel, type: 'motionSettings', reduced: !!motion?.matches, trace });
  };
  motion?.addEventListener('change', syncMotion);
  syncMotion();
  send({ type: 'sync' });
  if (introPending) startNarrative('intro');
  return () => {
    motion?.removeEventListener('change', syncMotion);
    active = false;
    film.dispose();
    dev.dispose();
    overlays.dispose();
    book?.dispose();
    trial.dispose();
    rules.dispose();
    atmosphere.dispose();
    enemyCard.dispose();
    hand.dispose();
    if (narrationTimer !== undefined) clearTimeout(narrationTimer);
    if (heartbeatTimer !== undefined) clearInterval(heartbeatTimer);
    if (pendingClueTimer !== undefined) clearTimeout(pendingClueTimer);
    if (delayedClueTimer !== undefined) clearTimeout(delayedClueTimer);
    stopTyping();
    coarse?.removeEventListener('change', onResize);
    vertical?.removeEventListener('change', onResize);
    releaseControl?.();
    port.removeEventListener('message', receive);
    doc.defaultView?.removeEventListener('keydown', onKeyDown);
    doc.defaultView?.removeEventListener('resize', onResize);
    doc.defaultView?.removeEventListener('orientationchange', onResize);
    doc.removeEventListener('visibilitychange', syncAudio);
    clearTimeout(noticeTimer);
    doc.removeEventListener('pointermove', onSurface, true);
    surface?.removeEventListener('pointerleave', leave);
    doc.defaultView?.removeEventListener('blur', leave);
    lensEffect(0,0);
    flip.remove();
    lensShade.remove();
    flash.remove();vision.clear();
    tooltip.remove();
    panel.remove();
    style.remove();
    mobileBar.remove();
    narration.remove();
    dialogueStyle.remove();
    narrativeHoldSkip.dispose();
    trialHoldSkip.dispose();
    tSkip.remove();
    narrativeLayer.remove();
  };
}
