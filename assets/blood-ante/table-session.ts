import type { SawCue } from './saw-motion.ts';
import type { SyringeCue } from './syringe-motion.ts';
import { DevBridge } from './original/game/DevBridge.ts';
import { createSeededRandom, GameEngine, ITEM_IDS, type ActorId, type GameEvent, type GameEventListener, type ItemGrant, type ItemId } from './original/game/GameEngine.ts';
import type { NarrativeMode, NarrativeVisual } from './table-narrative.ts';
import type { TrialShot } from './trial-camera.ts';
import type { TrialPick } from './trial-dialogue.ts';
import { trialStep } from './trial.ts';

export const tableChannel = 'blood-ante/table';
/** 场景 → 界面 的单向提示通道（不参与规则，只驱动按钮可用态） */
export const sceneChannel = 'blood-ante/scene';

export type TableAction =
  | { readonly type: 'trial' | 'finishTrial' }
  | { readonly type: 'devWinLevel' }
  | { readonly type: 'devTotal'; readonly total: number }
  | { readonly type: 'devItem'; readonly item: ItemId }
  | { readonly type: 'devChamber'; readonly chamber: 'live' | 'blank' }
  | { readonly type: 'localSeed'; readonly seed: number }
  | { readonly type: 'sync' | 'start' | 'hit' | 'stand' | 'restart' | 'retry' | 'pause' | 'resume' | 'skipExecution' }
  | { readonly type: 'target'; readonly actor: ActorId }
  | { readonly type: 'item'; readonly item: ItemId; readonly target?: ItemId }
  | { readonly type: 'confirmBossTrump'; readonly id: number }
  | { readonly type: 'trump'; readonly index: number }
  | { readonly type: 'checkpoint'; readonly levelIndex: number; readonly carryOver: readonly ItemId[]; readonly bossCarryOver?: readonly ItemId[]; readonly runRounds?: number };

export type TableMessage =
  | { readonly channel: typeof tableChannel; readonly action: TableAction }
  | { readonly channel: typeof tableChannel; readonly event: GameEvent };

export function isTableMessage(data: unknown): data is TableMessage {
  return typeof data === 'object' && data !== null && 'channel' in data && data.channel === tableChannel;
}

/**
 * 场景 → 界面：枪口选择是否已放行。
 *
 * 引擎的 `targetAwaitingGun` 不进快照（`GameEngine.ts:586-587`），界面无法自行判断；
 * 闸门在 targeting 阶段放行时由场景发一次 `ready: true`，离开该阶段发 `ready: false`。
 */
export interface ItemHover {
  readonly actor: ActorId;
  readonly item: ItemId;
  readonly index: number;
  readonly steal: boolean;
  readonly x: number;
  readonly y: number;
}

export type SceneMessage =
  | { readonly channel: typeof sceneChannel; readonly type: 'tallyLine'; readonly text: string; readonly speaker: 'player' | 'enemy' }
  | { readonly channel: typeof sceneChannel; readonly type: 'trialArrived'; readonly id: number }
  | { readonly channel: typeof sceneChannel; readonly type: 'trialPick'; readonly pick: TrialPick }
  | { readonly channel: typeof sceneChannel; readonly type: 'shotTrace'; readonly line: string }
  | { readonly channel: typeof sceneChannel; readonly type: 'dialogueAnchor'; readonly offsetX: number; readonly y: number; readonly visible: boolean }
  | { readonly channel: typeof sceneChannel; readonly type: 'recovery'; readonly elapsedMs: number }
  | { readonly channel: typeof sceneChannel; readonly type: 'openTrump' }
  | { readonly channel: typeof sceneChannel; readonly type: 'itemHover'; readonly hover: ItemHover | null }
  | { readonly channel: typeof sceneChannel; readonly type: 'targetPickReady'; readonly ready: boolean }
  | { readonly channel: typeof sceneChannel; readonly type: 'targetArmed'; readonly armed: boolean }
  | { readonly channel: typeof sceneChannel; readonly type: 'stealTargeting'; readonly active: boolean }
  | { readonly channel: typeof sceneChannel; readonly type: 'hint'; readonly text: string | null }
  | { readonly channel: typeof sceneChannel; readonly type: 'hammerFlip'; readonly time: number }
  | { readonly channel: typeof sceneChannel; readonly type: 'itemCue'; readonly item: ItemId }
  | { readonly channel: typeof sceneChannel; readonly type: 'lensEffect'; readonly shade: number; readonly focus: number }
  | { readonly channel: typeof sceneChannel; readonly type: 'sawCue'; readonly cue: SawCue }
  | { readonly channel: typeof sceneChannel; readonly type: 'syringeCue'; readonly cue: SyringeCue }
  | { readonly channel: typeof sceneChannel; readonly type: 'audioCue'; readonly cue: 'bulletTrayReveal' | 'supplyTrayRise' | 'bossBreath' | 'stitch' }
  /**
   * 叙事导演画面（黑场 / 对焦 / 遮幅 / 账页 / 字幕）。
   * `vignette` 是调色层当前暗角目标值：原生无后期通道，由界面用 DOM 遮罩近似。
   */
  | { readonly channel: typeof sceneChannel; readonly type: 'narrative'; readonly visual: NarrativeVisual; readonly vignette: number };

const sceneMessageTypes = new Set(['tallyLine','trialArrived','trialPick','shotTrace','dialogueAnchor','recovery','openTrump', 'itemHover', 'targetPickReady', 'targetArmed', 'stealTargeting', 'hint', 'hammerFlip', 'itemCue', 'lensEffect', 'sawCue', 'syringeCue', 'audioCue', 'narrative']);

export function isSceneMessage(data: unknown): data is SceneMessage {
  return typeof data === 'object' && data !== null && 'channel' in data
    && data.channel === sceneChannel && 'type' in data
    && typeof data.type === 'string' && sceneMessageTypes.has(data.type);
}

/** 界面 → 场景：D3 点枪进入选靶态、D13 手套窃取进入 / 取消、叙事导演开播 / 跳过。 */
export type SceneControlMessage =
  | { readonly channel: typeof sceneChannel; readonly type: 'trialMove'; readonly shot: TrialShot; readonly id: number }
  | { readonly channel: typeof sceneChannel; readonly type: 'trialSnap'; readonly id: number }
  | { readonly channel: typeof sceneChannel; readonly type: 'trialReward' | 'trialFlicker' }
  | { readonly channel: typeof sceneChannel; readonly type: 'motionSettings'; readonly reduced: boolean; readonly trace: boolean }
  | { readonly channel: typeof sceneChannel; readonly type: 'hoverBoundary'; readonly inside: boolean }
  | { readonly channel: typeof sceneChannel; readonly type: 'armTarget' }
  | { readonly channel: typeof sceneChannel; readonly type: 'enterSteal' }
  | { readonly channel: typeof sceneChannel; readonly type: 'cancelSteal' }
  | { readonly channel: typeof sceneChannel; readonly type: 'beginNarrative'; readonly mode: NarrativeMode; readonly offerTrial?: boolean }
  | { readonly channel: typeof sceneChannel; readonly type: 'skipNarrative' };

const sceneControlTypes = new Set(['trialMove','trialSnap','trialReward','trialFlicker','motionSettings', 'hoverBoundary', 'armTarget', 'enterSteal', 'cancelSteal', 'beginNarrative', 'skipNarrative']);

export function isSceneControlMessage(data: unknown): data is SceneControlMessage {
  return typeof data === 'object' && data !== null && 'channel' in data
    && data.channel === sceneChannel && 'type' in data
    && typeof data.type === 'string' && sceneControlTypes.has(data.type);
}

/**
 * 发牌前后、道具与回合衔接的场景确认。
 *
 * - `presentation`：发牌闸门。注册后 `hit()` / `stand()` 才会走 `queuePlayerAction(150 / 220)`
 *   并置 `inputLocked`（D12），`enterTargeting` 才会挂起枪口选择直到枪弹出到位（D3 前置）。
 * - `itemPresentation` / `grantPresentation`：分别等待道具使用与托盘发放动画结束。
 */
export interface TableGates {
  readonly dealPresentation?: import('./original/game/GameEngine.ts').GameEngineOptions['dealPresentation'];
  readonly onSkip?: () => void;
  readonly presentation?: () => Promise<void>;
  readonly itemPresentation?: () => Promise<void>;
  readonly bossTrumpPresentation?: () => Promise<void>;
  readonly grantPresentation?: (grant: ItemGrant) => Promise<void>;
}

export function createTableSession(port: MessagePort, onEvent: GameEventListener, gates: TableGates = {}) {
  // Construction stores the random source without drawing. Retry and restart continue the stream.
  let random = Math.random;
  let canSeed = true;
  const createGame = (trial: boolean) => {
    const engine = new GameEngine({ dealDelayMs: 340, thinkDelayMs: 800, trial,
      dealPresentation: gates.dealPresentation,
      bossTrumpPresentation: gates.bossTrumpPresentation,
      rng: trial ? createSeededRandom(24) : () => random() });
    engine.setPresentationGate(gates.presentation ?? null);
    engine.setItemPresentationGate(gates.itemPresentation ?? null);
    engine.setGrantPresentationGate(gates.grantPresentation ?? null);
    return engine;
  };
  const game = createGame(false);
  let trial: GameEngine | undefined;
  const clearTrial = () => {
    trial?.destroy();
    trial = undefined;
  };
  const publish = (event: GameEvent) => {
    port.postMessage({ channel: tableChannel, event } satisfies TableMessage);
  };
  const dev = new DevBridge(game);
  const dispatch = (action: TableAction) => {
    if (trial) {
      // The first stand opts out. Practice events never advance the real run.
      const state = trial.getSnapshot();
      const step = trialStep(state);
      switch (action.type) {
        case 'sync': publish({ type: 'state', snapshot: state }); break;
        case 'finishTrial':
          clearTrial();
          canSeed = false;
          game.start();
          break;
        case 'hit': if (step === 'hit') trial.hit(); break;
        case 'stand':
          if (step === 'hit') dispatch({ type: 'finishTrial' });
          else if (step === 'stand' || step === 'confirm') trial.stand();
          break;
        case 'target': if (step === 'result') trial.chooseTarget(action.actor); break;
        case 'trump':
          if (step === 'trump' && state.player.trumps[action.index] === 'go24') trial.useTrump(action.index);
          break;
        case 'item': if (step === 'heal' && action.item === 'sedative') trial.useItem(action.item); break;
      }
      return;
    }
    if (action.type === 'trial') {
      if (game.getSnapshot().started) return;
      trial = createGame(true);
      trial.subscribe((event, state) => {
        // The scene still needs its reset signal. Never save a practice checkpoint.
        if (event.type !== 'checkpoint') publish(event);
        onEvent(event, state);
      });
      trial.start();
      return;
    }
    if (action.type === 'localSeed') {
      if (canSeed && Number.isSafeInteger(action.seed)) {
        random = createSeededRandom(action.seed);
        canSeed = false;
      }
      return;
    }
    if (action.type === 'start' || action.type === 'checkpoint' || action.type === 'restart') canSeed = false;
    switch (action.type) {
      case 'devWinLevel': dev.winLevel(); break;
      case 'devTotal':
        if (Number.isFinite(action.total)) dev.setPlayerTotal(action.total);
        break;
      case 'devItem':
        if (ITEM_IDS.includes(action.item)) dev.grantItem(action.item);
        break;
      case 'devChamber':
        if (action.chamber === 'live' || action.chamber === 'blank') dev.forceChamber(action.chamber);
        break;
      case 'sync': publish({ type: 'state', snapshot: game.getSnapshot() }); break;
      case 'start': game.start(); break;
      case 'hit': game.hit(); break;
      case 'stand': game.stand(); break;
      case 'restart': game.restart(); break;
      case 'retry': game.retryLevel(); break;
      case 'pause': game.pause(); break;
      case 'resume': game.resume(); break;
      case 'skipExecution': if (game.skipExecution()) gates.onSkip?.(); break;
      case 'target':
        if (action.actor === 'player' || action.actor === 'boss') game.chooseTarget(action.actor);
        break;
      case 'item':
        if (ITEM_IDS.includes(action.item) && (!action.target || ITEM_IDS.includes(action.target))) {
          game.useItem(action.item, action.target);
        }
        break;
      case 'confirmBossTrump': game.confirmBossTrump(action.id); break;
      case 'trump':
        if (Number.isSafeInteger(action.index)) game.useTrump(action.index);
        break;
      case 'checkpoint':
        if (Number.isSafeInteger(action.levelIndex) && Array.isArray(action.carryOver)) {
          game.startAtLevel(action.levelIndex, action.carryOver.filter((item) => ITEM_IDS.includes(item)), action.runRounds ?? 0,
            Array.isArray(action.bossCarryOver) ? action.bossCarryOver.filter(item => ITEM_IDS.includes(item)) : []);
        }
        break;
    }
  };
  const receive = ({ data }: MessageEvent<unknown>) => {
    if (!isTableMessage(data) || !('action' in data)) return;
    dispatch(data.action);
  };
  port.addEventListener('message', receive);
  port.start();
  const unsubscribe = game.subscribe((event, snapshot) => {
    publish(event);
    onEvent(event, snapshot);
  });
  return {
    /**
     * 场景侧直接下发动作（两段式拾取命中后调用）。
     *
     * 与界面按钮 / 键盘走同一条校验路径：场景不绕过引擎的 paused / phase / `targetAwaitingGun` 判定。
     */
    dispatch,
    dispose() {
      clearTrial();
      port.removeEventListener('message', receive);
      unsubscribe();
      // 先摘闸门再销毁：挂起中的 `await gate()` 不会把已销毁的引擎吊住。
      game.setGrantPresentationGate(null);
      game.setItemPresentationGate(null);
      game.setPresentationGate(null);
      game.destroy();
    },
  };
}
