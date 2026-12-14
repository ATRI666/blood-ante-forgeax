import type { BossPoseState } from './BossPose.ts';
import type { ActorId, GameSnapshot } from './original/game/GameEngine.ts';
import type { CameraShot } from './table-camera.ts';
import { downMs, sitUpMs, sitUpSeconds } from './player-recovery.ts';

/**
 * 原生血袋特写时序。
 *
 * 对齐兼容层 `src/scene/SceneManager.ts`：
 * - `playShot`（2176-2182）：`playBloodCloseup` 返回 false 时才 `resetShot(1.1)`；
 * - `playBloodCloseup`（2043-2050）：`damage <= 0` 不播，先 `cancelBloodCloseup()` 再起序列；
 * - `runBloodCloseup`（1976-2041）：等待 → 切特写 → 750ms → 放行排空 → 等排空完成 → 250ms →
 *   L3 悬吊 / L1-L2 撑桌分支 → 兑现挂起的结算机位 → 否则回桌面；
 * - `cancelBloodCloseup`（1912-1933）：取消在途序列、释放姿态保持、清挂起结算机位，并补一次同步；
 * - `setResolutionShot`（1904-1910）：特写期间把 `death` / `victory` 挂起，结束后再兑现；
 * - `setShot`（1419-1422）：非特写机位会取消在途特写（`bossPoseCameraHold` 期间除外）；
 * - `syncBlood`（8444-8480）：特写方在排空放行前整方跳过同步，排空期间时长 ×5/3 且跳过逻辑值已到位的血袋；
 * - `waitBossCollapsed`（1946-1966）：等 Boss 塌倒趴稳（`brace` / `plant` / `still` / `deadProne` / `idle`，
 *   或 `prone` 满 1 秒），8 秒兜底。
 *
 * 与兼容层的已知差异：
 * - 兼容层用 `setTimeout` 轮询（墙钟），原生改为 Update 逐帧推进；标签页挂起时序列随之冻结；
 * - 镜头和排空直接检查渲染状态，暂停时不消耗等待时间。
 */

export interface BloodCloseupCamera {
  readonly shot: CameraShot;
  /** 运镜是否已完成（兼容层 `cameraBlend >= 1`） */
  readonly settled: boolean;
  setShot(shot: CameraShot, seconds?: number): boolean;
}

export interface BloodCloseupPose {
  state(): BossPoseState;
  holdBeforePlant(): void;
  releasePlantHold(): void;
  holdBeforeStill(): void;
  releaseStillHold(): void;
}

export interface BloodCloseupRack {
  /** `drain`：特写排空期间（兼容层 `closeupDrain`） */
  sync(hp: number, maxHp: number, drain?: boolean): void;
  /** 该方血袋是否已全部到位（兼容层 `bloodDrainSettled`） */
  drained(hp: number): boolean;
}

export interface BloodCloseupHost {
  readonly camera: BloodCloseupCamera;
  readonly pose: BloodCloseupPose;
  readonly racks: Readonly<Record<ActorId, BloodCloseupRack>>;
  recovery?(step:'impact'|'grip'|'rise'|'reset'):void;
  snapshot(): GameSnapshot | null;
  /** 当前关卡序号（兼容层 `currentLevelIndex`，0 起） */
  levelIndex(): number;
}

type Wait =
  | { readonly kind: 'ms'; readonly ms: number }
  | { readonly kind: 'until'; readonly test: () => boolean; readonly timeoutMs?: number };

const CLOSEUP_SHOTS: readonly CameraShot[] = ['bloodPlayer', 'bloodBoss', 'bossHead'];
/** 兼容层 `waitBossCollapsed` 的 8 秒兜底 */
const SAFETY_TIMEOUT_MS = 8000;
/** 兼容层 `runBloodCloseup` 等 Boss 回到 `idle` 的 5 秒上限 */
const IDLE_TIMEOUT_MS = 5000;
/** 兼容层 `proneEnough`：`prone` 状态持续满 1 秒 */
const PRONE_ENOUGH_MS = 1000;

const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function tableBloodCloseup(host: BloodCloseupHost) {
  let actor: ActorId | null = null;
  let drain = false;
  let bossPoseHold = false;
  let bossPoseCameraHold = false;
  let pendingResolution: { readonly shot: 'death' | 'victory'; readonly seconds: number } | null = null;
  let run: Generator<Wait, void, void> | null = null;
  let wait: Wait | null = null;
  let waitStartedAt = 0;
  let impactAt: number | null = null;
  let lastPoseState: BossPoseState = host.pose.state();
  let poseStateStartedAt = 0;

  /** 兼容层 `syncBlood`：特写方在放行前整方跳过（连 maxHp 重建一起推迟）。 */
  const syncBlood = (state: GameSnapshot) => {
    for (const id of ['player', 'boss'] as const) {
      if (actor === id && !drain) continue;
      const view = state[id];
      host.racks[id].sync(view.hp, view.maxHp, actor === id && drain);
    }
  };

  const drainSettled = (id: ActorId) => {
    const state = host.snapshot();
    if (!state) return true;
    return host.racks[id].drained(state[id].hp);
  };

  let hitStarted = false;
  const bossCollapsed = () => {
    const state = host.pose.state();
    if (state === 'brace' || state === 'plant' || state === 'still' || state === 'deadProne' || (hitStarted && state === 'idle')) {
      return true;
    }
    return state === 'prone' && clock - poseStateStartedAt >= PRONE_ENOUGH_MS;
  };

  const cancel = () => {
    impactAt = null;
    if(actor==='player')host.recovery?.('reset');
    const shouldSync = actor !== null;
    run = null;
    wait = null;
    actor = null;
    drain = false;
    bossPoseHold = false;
    bossPoseCameraHold = false;
    host.pose.releasePlantHold();
    host.pose.releaseStillHold();
    pendingResolution = null;
    if (!shouldSync) return;
    const state = host.snapshot();
    if (state) syncBlood(state);
  };

  function* sequence(target: ActorId, hpAfter: number): Generator<Wait, void, void> {
    const shot: CameraShot = target === 'player' ? 'bloodPlayer' : 'bloodBoss';
    const levelIndex = host.levelIndex();
    const suspendedHit = target === 'boss' && hpAfter > 0 && levelIndex === 2;
    const holdPlantForCamera = target === 'boss' && hpAfter > 0 && levelIndex <= 1;
    if (target === 'boss') {
      if (suspendedHit) {
        host.pose.holdBeforeStill();
        bossPoseCameraHold = true;
        host.camera.setShot('table', 0.35);
      } else if (holdPlantForCamera) {
        host.pose.holdBeforePlant();
      }
      yield { kind: 'until', test: bossCollapsed, timeoutMs: SAFETY_TIMEOUT_MS };
      bossPoseHold = true;
    } else {
      const riseAt = clock + sitUpMs;
      impactAt = clock;
      host.recovery?.('impact');
      yield {kind:'ms',ms:downMs};
      host.recovery?.('grip');
      host.camera.setShot('playerDown',.35);
      // Measure from impact so a slow frame at the first cut does not delay the rise.
      yield {kind:'until',test:()=>clock >= riseAt};
      host.camera.setShot('playerSitUp',sitUpSeconds);
      host.recovery?.('rise');
      yield {kind:'ms',ms:1800};
      host.camera.setShot('table',1.5);
      yield {kind:'ms',ms:1700};
      impactAt = null;
      host.recovery?.('reset');
    }
    if (!host.camera.setShot(shot, 0.55)) {
      cancel();
      host.camera.setShot('table', 1.1);
      return;
    }
    yield { kind: 'ms', ms: 750 };
    drain = true;
    const state = host.snapshot();
    if (state) syncBlood(state);
    yield { kind: 'until', test: () => drainSettled(target) };
    yield { kind: 'ms', ms: 250 };
    if (suspendedHit) {
      host.camera.setShot('table', 0.7);
      yield {
        kind: 'until',
        test: () => host.camera.shot === 'table' && host.camera.settled,
      };
      host.camera.setShot('bossHead', 0.55);
      yield { kind: 'until', test: () => host.camera.settled };
      yield { kind: 'ms', ms: 220 };
      host.pose.releaseStillHold();
      bossPoseHold = false;
      yield { kind: 'until', test: () => host.pose.state() === 'idle', timeoutMs: IDLE_TIMEOUT_MS };
      host.camera.setShot('table', 0.7);
      yield { kind: 'until', test: () => host.camera.settled };
      bossPoseCameraHold = false;
    } else if (holdPlantForCamera) {
      bossPoseCameraHold = true;
      host.camera.setShot('table', 0.7);
      yield {
        kind: 'until',
        test: () => host.camera.shot === 'table' && host.camera.settled,
      };
      bossPoseCameraHold = false;
      bossPoseHold = false;
      host.pose.releasePlantHold();
    }
    const resolution = pendingResolution;
    pendingResolution = null;
    actor = null;
    drain = false;
    bossPoseHold = false;
    if (resolution) {
      host.camera.setShot(resolution.shot, resolution.seconds);
      return;
    }
    if (hpAfter > 0 && !holdPlantForCamera && !suspendedHit) host.camera.setShot('table', 0.7);
  }

  let clock=0;

  const update = (delta?:number) => {
    const now = delta===undefined?(clock=nowMs()):(clock+=delta*1000);
    const poseState = host.pose.state();
    if (poseState !== lastPoseState) {
      lastPoseState = poseState;
      poseStateStartedAt = now;
    }
    if (!run) return;
    if (actor === 'boss' && poseState !== 'idle') hitStarted = true;
    if (wait) {
      const pending = wait;
      if (pending.kind === 'ms') {
        if (now - waitStartedAt < pending.ms) return;
      } else if (!pending.test() && (pending.timeoutMs === undefined || now - waitStartedAt < pending.timeoutMs)) {
        return;
      }
      wait = null;
    }
    for (let guard = 0; guard < 32; guard += 1) {
      const next = run.next();
      if (next.done) {
        run = null;
        return;
      }
      // `until` 与兼容层 `poll()` 一样先就地判一次；`ms` 一律等下一帧
      if (next.value.kind === 'ms') {
        wait = next.value;
        waitStartedAt = now;
        return;
      }
      if (next.value.test()) continue;
      wait = next.value;
      waitStartedAt = now;
      return;
    }
  };

  return {
    /** 兼容层 `isBloodCloseupActive()` */
    get active() {
      return actor !== null;
    },
    get bossPoseHold() { return bossPoseHold; },
    get playerElapsedMs() { return impactAt === null ? null : clock - impactAt; },
    get draining() { return drain; },
    cancel,
    syncBlood,
    /**
     * 兼容层 `playBloodCloseup`：返回 false 表示不播特写，调用方按兼容层走 `resetShot(1.1)`。
     */
    play(target: ActorId, hpAfter: number, damage: number, reducedMotion = false): boolean {
      if (damage <= 0 || reducedMotion) return false;
      cancel();
      hitStarted = target === 'boss' && host.pose.state() !== 'idle';
      actor = target;
      run = sequence(target, hpAfter);
      wait = null;
      return true;
    },
    /** 兼容层 `setShot` 的取消规则：非特写机位会打断在途特写。 */
    beforeShot(shot: CameraShot) {
      // Only the recovery sequence owns the camera until the blood close-up ends.
      if (actor === 'player' && shot !== 'death' && shot !== 'victory') return false;
      if (CLOSEUP_SHOTS.includes(shot) || bossPoseCameraHold) return true;
      cancel();
      return true;
    },
    /** 兼容层 `setResolutionShot`：特写期间挂起，序列结束后兑现。 */
    setResolutionShot(shot: 'death' | 'victory', seconds: number) {
      if (actor !== null) {
        pendingResolution = { shot, seconds };
        return;
      }
      host.camera.setShot(shot, seconds);
    },
    update,
    /** 场景销毁：只清状态，不再补同步（兼容层 `dispose` 2702-2707）。 */
    dispose() {
      impactAt = null;
      run = null;
      wait = null;
      actor = null;
      drain = false;
      bossPoseHold = false;
      bossPoseCameraHold = false;
      pendingResolution = null;
    },
  };
}
