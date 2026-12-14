import type { EntityHandle, World } from '@forgeax/engine/ecs';
import { quat, vec3, type Quat } from '@forgeax/engine/math';
import { PointLight, Visibility, VisibilityStateValue } from '@forgeax/engine/render';
import { Transform } from '@forgeax/engine/scene';
import type { ActorId, GameEventListener, GameSnapshot } from './original/game/GameEngine.ts';
import type { CameraShot } from './table-camera.ts';
import { linearColor } from './table-layout.ts';

type Vector = readonly [number, number, number];

/**
 * 原生枪械演出。
 *
 * 层级与兼容层 `SceneManager` 一致：gunGroup（后坐）→ gunAim（抬枪/瞄准）→ gunShake（抖动）→ 枪模 + 枪口光。
 *
 * 对齐的兼容层行为：
 * - `applySnapshot`（1387-1389）：`gunWanted = phase === 'targeting' && pendingShot !== null`，
 *   满足时 `dealInGun`，否则（非 execution）`stowGunIfShown`；
 * - `playExecution`（1495-1503）：`raiseGun` + 记录 `aimTarget` + `stopGunShake` + 自射时瞄准后抖动；
 * - `playShot`（2111-2186）：停止抖动、枪口光（峰值/时长/颜色/`(1-t)^3`）、后坐、`lowerGunWhenCameraSettles`；
 * - `updateGunAim`（3808-3836）：仅 `shot === 'execute'` 时瞄准，否则未在运枪时回正待机朝向；
 * - `updateGunShake`（3888-3907）：按相机右/上轴在抖动层局部空间里偏移。
 *
 * 未移植：枪口火光精灵（原生只有点光）、`keepGunAboveTable`（需要包围盒）、`BossHitPoint` 命中标记、
 * 动作的 `reducedMotion` 降级。处决推镜由 table-camera 管理。
 */

const TABLE_TOP = 0.98;
const pivot = [0, TABLE_TOP + 0.28, 0.08] as const;
const restYaw = 1.3;
const restRoll = -1.35;
/** 平躺贴桌时 gunAim 的高度（按已导入枪模的包围盒实测） */
const holsterY = 1.0448936814923628;
/** 沉入桌底的下沉量：枪身包围盒高度 + 0.15 间隙 */
const hiddenDrop = 0.5084190134759101;
const liftClearance = 0.18;
const raiseDuration = 0.62;
const lowerDuration = 0.6;
const dealInDuration = 0.5;
const dealInOvershoot = 0.045;
const shakeDelay = 0.045;
const shakeOffsetMin = -0.006;
const shakeOffsetMax = 0.002;
const aimedEpsilon = 0.015;
/** 兼容层 `bossHitPoint` 的常量回退：BUST_BASE_Y + 2.15 * CHEST_RATIO，BOSS_Z + 0.62 */
const bossHitPoint: Vector = [0, 0.26 + 2.15 * 0.64, -3.4 + 0.62];

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const angleDelta = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

interface Tween {
  delay: number;
  duration: number;
  elapsed: number;
  onUpdate(t: number): void;
  onComplete: (() => void) | null;
}

/** 枪械需要读取的相机状态；由场景按帧提供，不缓存。 */
export interface WeaponCamera {
  /** 相机世界坐标（含漂移与抖动） */
  readonly position: Vector;
  /** 相机世界朝向 */
  readonly quat: readonly [number, number, number, number];
  readonly shot: CameraShot;
  /** 运镜是否已完成（兼容层 `cameraBlend >= 1`） */
  readonly settled: boolean;
  /** 血袋特写是否在途（兼容层 `isBloodCloseupActive()`）：特写期间不落枪 */
  readonly bloodCloseupActive: boolean;
}

export function tableWeapon(
  world: World,
  /** gunAim：抬枪 / 瞄准 / 落枪 */
  entity: EntityHandle,
  /** 枪口点光 */
  flash: EntityHandle,
  /** gunGroup：只承担后坐位移与俯仰 */
  recoil: EntityHandle,
  /** gunShake：自射前的抖动偏移，同时承担显隐 */
  shake: EntityHandle,
  camera: () => WeaponCamera,
  holdForRestore: () => boolean = () => false,
) {
  const tweens: Tween[] = [];
  let holstered = true;
  let raised = false;
  let motionActive = false;
  let generation = 0;
  let positionY = holsterY - hiddenDrop;
  let yaw = restYaw;
  let roll = restRoll;
  let pitch = 0;
  let visible = false;
  let aimTarget: ActorId = 'boss';
  let shakeAfterAim = false;
  let shakeActive = false;
  let shakeAccum = 0;
  let shakeLastPhase = -1;
  let shakePos: Vector = [0, 0, 0];
  let recoilZ = 0;
  let recoilPitch = 0;
  let settleGeneration: number | null = null;

  const tween = (spec: { duration: number; delay?: number; onUpdate(t: number): void; onComplete?: () => void }) => {
    tweens.push({
      delay: spec.delay ?? 0,
      duration: Math.max(0.001, spec.duration),
      elapsed: 0,
      onUpdate: spec.onUpdate,
      onComplete: spec.onComplete ?? null,
    });
  };

  const setVisible = (next: boolean) => {
    if (visible === next) return;
    visible = next;
    world.set(shake, Visibility, {
      state: next ? VisibilityStateValue.inherited : VisibilityStateValue.hidden,
    }).unwrap();
  };

  const stopShake = () => {
    shakeActive = false;
    shakePos = [0, 0, 0];
  };

  const startShake = () => {
    shakePos = [0, 0, 0];
    shakeAccum = 0;
    shakeLastPhase = -1;
    shakeActive = true;
  };

  /** 兼容层 `holsterGun`：立即回到桌底隐藏位，不做过渡。 */
  const holsterGun = () => {
    holstered = true;
    raised = false;
    motionActive = false;
    generation += 1;
    positionY = holsterY - hiddenDrop;
    yaw = restYaw;
    roll = restRoll;
    pitch = 0;
    setVisible(false);
  };

  /** 兼容层 `dealInGun`：执枪回合开始，从桌底弹到桌面平躺展示位。 */
  const dealInGun = () => {
    if (!holstered) return;
    holstered = false;
    raised = false;
    motionActive = true;
    const mine = ++generation;
    positionY = holsterY - hiddenDrop;
    yaw = restYaw;
    roll = restRoll;
    pitch = 0;
    setVisible(true);
    const fromY = positionY;
    tween({
      duration: dealInDuration,
      onUpdate: (t) => {
        if (mine !== generation) return;
        positionY = fromY + (holsterY - fromY) * easeOutCubic(t) + Math.sin(Math.PI * t) * dealInOvershoot;
      },
      onComplete: () => {
        if (mine !== generation) return;
        positionY = holsterY;
        motionActive = false;
      },
    });
  };

  /** 兼容层 `raiseGun`：处决开始，抬升与翻正同步完成。 */
  const raiseGun = () => {
    if (raised) return;
    raised = true;
    holstered = false;
    setVisible(true);
    motionActive = true;
    const mine = ++generation;
    const fromY = positionY;
    const fromRoll = roll;
    tween({
      duration: raiseDuration,
      onUpdate: (t) => {
        if (mine !== generation) return;
        positionY = fromY + (pivot[1] - fromY) * easeOutCubic(t) + liftClearance * Math.sin(Math.PI * t);
        roll = fromRoll * (1 - easeInOutCubic(clamp((t - 0.08) / 0.8)));
      },
      onComplete: () => {
        if (mine !== generation) return;
        positionY = pivot[1];
        roll = 0;
        motionActive = false;
      },
    });
  };

  /** 兼容层 `lowerGun`：翻回侧躺与下落同步完成，最后沉入桌底并隐藏。 */
  const lowerGun = (delay: number) => {
    if (holstered) return;
    holstered = true;
    raised = false;
    motionActive = true;
    const mine = ++generation;
    const fromY = positionY;
    const fromRoll = roll;
    const fromYaw = yaw;
    const fromPitch = pitch;
    const yawToRest = angleDelta(fromYaw, restYaw);
    const targetY = holsterY - hiddenDrop;
    tween({
      delay,
      duration: lowerDuration,
      onUpdate: (t) => {
        if (mine !== generation) return;
        const eased = easeInOutCubic(t);
        positionY = fromY + (targetY - fromY) * eased + liftClearance * Math.sin(Math.PI * t);
        roll = fromRoll + (restRoll - fromRoll) * easeInOutCubic(clamp((t - 0.08) / 0.8));
        yaw = fromYaw + yawToRest * eased;
        pitch = fromPitch * (1 - eased);
      },
      onComplete: () => {
        if (mine !== generation) return;
        positionY = targetY;
        yaw = restYaw;
        roll = restRoll;
        pitch = 0;
        motionActive = false;
        setVisible(false);
      },
    });
  };

  /** 兼容层 `stowGunIfShown`：离开 targeting 的兜底。 */
  const stowGunIfShown = () => {
    if (!holstered && !holdForRestore()) lowerGun(0.1);
  };

  const applySnapshot = (snapshot: GameSnapshot) => {
    const wanted = snapshot.phase === 'targeting' && snapshot.pendingShot !== null;
    if (wanted && holstered) dealInGun();
    else if (!wanted && !holstered && snapshot.phase !== 'execution') stowGunIfShown();
  };

  const playShot = (target: ActorId, live: boolean) => {
    shakeAfterAim = false;
    stopShake();
    // 射向 Boss 时枪口背对镜头，原尺寸爆闪会被吞掉：只对这种「远处枪口」延长亮灯
    const distant = live && target === 'boss';
    const lightPeak = distant ? 54 : live ? 60 : 4;
    world.set(flash, PointLight, {
      color: linearColor(live ? 0xffb060 : 0x8fb4c8),
      intensity: lightPeak,
    }).unwrap();
    tween({
      duration: distant ? 0.2 : live ? 0.16 : 0.12,
      onUpdate: (t) => {
        world.set(flash, PointLight, { intensity: lightPeak * (1 - t) ** 3 }).unwrap();
      },
    });
    const kick = live ? 0.19 : 0.05;
    tween({
      duration: live ? 0.55 : 0.3,
      onUpdate: (t) => {
        const amount = Math.sin(t * Math.PI) * kick;
        recoilZ = amount;
        recoilPitch = -amount * 0.7;
      },
      onComplete: () => {
        recoilZ = 0;
        recoilPitch = 0;
      },
    });
    // 镜头回到桌面 / 结算机位并运镜完成后再落枪（兼容层 `lowerGunWhenCameraSettles` 的轮询改为逐帧判定）
    settleGeneration = generation;
  };

  const onEvent: GameEventListener = (event, snapshot) => {
    if (event.type === 'state') {
      applySnapshot(event.snapshot);
      return;
    }
    if (event.type === 'roundStart') {
      // 兼容层 GameCanvas：新一局 / 首层第一回合先把枪平躺回桌底
      if (event.level === 1 && event.round === 1) holsterGun();
      return;
    }
    if (event.type === 'execution') {
      raiseGun();
      aimTarget = event.target;
      stopShake();
      shakeAfterAim = event.by === 'player' && event.target === 'player';
      return;
    }
    if (event.type === 'shot') {
      playShot(event.target, event.chamber === 'live');
      return;
    }
    // 非 state 事件也带着最新快照：兼容层的 applySnapshot 会在每次快照变化时重新评估持枪需求
    applySnapshot(snapshot);
  };

  const turnGun = (toYaw: number, toPitch: number, delta: number, strength = 1) => {
    const k = Math.min(1, delta * 5.5) * strength;
    yaw += angleDelta(yaw, toYaw) * k;
    pitch += angleDelta(pitch, toPitch) * k;
  };

  const updateAim = (delta: number, view: WeaponCamera, groupRotation: Quat) => {
    if (view.shot !== 'execute') {
      // 归位动画自己会转回待机朝向，动画期间不再叠加一次转动
      if (!motionActive) turnGun(restYaw, 0, delta);
      return;
    }
    // 枪口回指镜头下方一点，画面上看起来才是顶着自己的下颚
    const target: Vector = aimTarget === 'player'
      ? [view.position[0], view.position[1] - 0.24, view.position[2]]
      : bossHitPoint;
    // gunAim 的世界坐标 = gunGroup 位移 + gunGroup 朝向作用于 gunAim 局部位移
    const origin = quat.transformVec3(vec3.create(), groupRotation, [0, positionY, pivot[2]]);
    const x = target[0] - (origin[0] ?? 0);
    const y = target[1] - (origin[1] ?? 0);
    const z = target[2] - (origin[2] ?? 0) - recoilZ;
    const horizontal = Math.hypot(x, z);
    const toYaw = Math.atan2(-x, -z);
    const toPitch = Math.atan2(y, Math.max(0.0001, horizontal));
    // 枪还侧躺着的时候不甩向目标，翻正过程中再逐渐咬合
    const upright = clamp(1 - Math.abs(roll) / Math.abs(restRoll));
    turnGun(toYaw, toPitch, delta, upright * upright);
    if (shakeAfterAim) {
      const yawError = Math.abs(angleDelta(yaw, toYaw));
      const pitchError = Math.abs(angleDelta(pitch, toPitch));
      if (yawError < aimedEpsilon && pitchError < aimedEpsilon) {
        shakeAfterAim = false;
        startShake();
      }
    }
  };

  const updateShake = (delta: number, view: WeaponCamera, groupRotation: Quat, aimRotation: Quat) => {
    if (!shakeActive) return;
    shakeAccum += delta;
    const period = shakeDelay * 2;
    const phase = shakeAccum % period;
    if (phase < shakeDelay) {
      if (shakeLastPhase < 0 || phase < shakeLastPhase) {
        const offset = shakeOffsetMin + Math.random() * (shakeOffsetMax - shakeOffsetMin);
        const world = quat.multiply(quat.create(), groupRotation, aimRotation);
        const inverse = quat.invert(quat.create(), world);
        const right = quat.transformVec3(
          vec3.create(), inverse, quat.transformVec3(vec3.create(), view.quat, [1, 0, 0]),
        );
        const up = quat.transformVec3(
          vec3.create(), inverse, quat.transformVec3(vec3.create(), view.quat, [0, 1, 0]),
        );
        shakePos = [
          (right[0] ?? 0) * offset + (up[0] ?? 0) * offset,
          (right[1] ?? 0) * offset + (up[1] ?? 0) * offset,
          (right[2] ?? 0) * offset + (up[2] ?? 0) * offset,
        ];
      }
    } else {
      shakePos = [0, 0, 0];
    }
    shakeLastPhase = phase;
  };

  return {
    onEvent,
    /** 抬 / 落 / 发枪补间是否仍在进行（兼容层 `gunMotionActive`） */
    get motionActive() {
      return motionActive;
    },
    /** 枪是否沉在桌底隐藏位（兼容层 `gunHolstered`） */
    get holstered() {
      return holstered;
    },
    /**
     * 兼容层 `liftGunForTargeting`（SceneManager 7984-8000）：点枪回应的轻抬，
     * 落回原位后不改变 holster 高度；运枪途中不叠加。
     * `reducedMotion` 的 0.18s 降级未移植。
     */
    liftForTargeting() {
      if (motionActive) return;
      const baseY = positionY;
      const mine = generation;
      tween({
        duration: 0.55,
        onUpdate: (t) => {
          if (mine !== generation) return;
          positionY = baseY + Math.sin(Math.PI * t) * 0.05;
        },
        onComplete: () => {
          if (mine !== generation) return;
          positionY = baseY;
        },
      });
    },
    update(delta: number) {
      for (let i = tweens.length - 1; i >= 0; i -= 1) {
        const current = tweens[i];
        if (!current) continue;
        if (current.delay > 0) {
          current.delay -= delta;
          continue;
        }
        current.elapsed += delta;
        const raw = clamp(current.elapsed / current.duration);
        current.onUpdate(raw);
        if (raw >= 1) {
          tweens.splice(i, 1);
          current.onComplete?.();
        }
      }

      const view = camera();
      // 兼容层 `setShot`：离开 execute 机位即取消「瞄准后抖动」
      if (view.shot !== 'execute') {
        shakeAfterAim = false;
        if (shakeActive) stopShake();
      }

      // 帧内顺序对齐兼容层 tick：updateGunAim → （keepGunAboveTable）→ updateGunShake
      const groupRotation = quat.fromEuler(quat.create(), recoilPitch, 0, 0, 'XYZ');
      updateAim(delta, view, groupRotation);
      const aimRotation = quat.fromEuler(quat.create(), pitch, yaw, roll, 'YXZ');
      updateShake(delta, view, groupRotation, aimRotation);

      if (settleGeneration !== null && settleGeneration === generation && !holstered) {
        const settledShot = view.shot === 'table' || view.shot === 'death' || view.shot === 'victory';
        // 兼容层 `lowerGunWhenCameraSettles`（3745-3758）：血袋特写期间机位可能回到桌面，必须等特写结束
        if (settledShot && view.settled && !view.bloodCloseupActive && !holdForRestore()) {
          settleGeneration = null;
          lowerGun(0.12);
        }
      }

      world.set(entity, Transform, {
        pos: [pivot[0], positionY, pivot[2]],
        quat: [aimRotation[0]!, aimRotation[1]!, aimRotation[2]!, aimRotation[3]!],
      }).unwrap();
      world.set(recoil, Transform, {
        pos: [0, 0, recoilZ],
        quat: [groupRotation[0]!, groupRotation[1]!, groupRotation[2]!, groupRotation[3]!],
      }).unwrap();
      world.set(shake, Transform, { pos: [shakePos[0], shakePos[1], shakePos[2]] }).unwrap();
    },
  };
}

export const weaponLight = { color: linearColor(0xffb060), range: 4.5, intensity: 0 };
