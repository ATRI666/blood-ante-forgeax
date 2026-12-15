import { lensCamera, lensCenter } from './magnifier-motion.ts';
import type { EntityHandle, World } from '@forgeax/engine/ecs';
import { quat } from '@forgeax/engine/math';
import { Camera } from '@forgeax/engine/render';
import { Transform } from '@forgeax/engine/scene';
import type { ActorId } from './original/game/GameEngine.ts';

/**
 * 原生机位系统。
 *
 * 取景表与过渡语义对齐兼容层 `src/scene/SceneManager.ts`：
 * - `shotFraming`（1721-1878）：每个机位只有 position / lookAt / fov，没有 up / roll；
 * - `setShot`（1393-1423）：默认 0.9s，无 delay，打断时从当前混合基座重新起步；
 * - `updateCamera`（3539-3592）：easeInOutCubic，position / lookAt / fov 同权重线性插值；
 * - 切镜和推镜共用可暂停的场景帧 delta。
 *
 * fov 在表里是「度」（与 three.js 一致），写回引擎时换算成弧度。
 */

type Vector = readonly [number, number, number];

export type CameraShot =
  | 'table'
  | 'bloodPlayer'
  | 'bloodBoss'
  | 'bossHead'
  | 'bulletTray'
  | 'magnify'
  | 'execute'
  | 'playerDown'
  | 'playerSitUp'
  | 'death'
  | 'victory'
  | 'introWake'
  | 'introStain'
  | 'introPaper'
  | 'introDoor'
  | 'introTowel'
  | 'introTable'
  | 'introBoss'
  | 'tally'
  | 'endingReach'
  | 'supply'
  | 'supplyBoss';

export interface ShotFraming {
  readonly position: Vector;
  readonly lookAt: Vector;
  /** 垂直视角，单位：度 */
  readonly fov: number;
}

/** 取景依赖的实时量；缺省时相关机位不可用（返回 null），不伪造取景。 */
export interface CameraFocus {
  /** 当前章节序号，决定 table 机位的 fov（42 / 41 / 40）；由场景随状态实时更新 */
  chapterIndex: number;
  /** 该方血架血袋的世界坐标平均值；血架实体就位后由场景提供 */
  bloodFocus(actor: ActorId): Vector | null;
  /** Boss 头骨世界坐标；缺省时回退到兼容层的常量取景点 */
  bossHeadFocus(): Vector | null;
}

const TABLE_TOP = 0.98;
const BOSS_Z = -3.4;
const CHAPTER_FOV = [42, 41, 40] as const;
const SUPPLY_TRAY_CENTER_X = -2.26;
const BULLET_TRAY_LOOK: Vector = [1.85, TABLE_TOP + 0.06, 0];
const BOSS_HEAD_FALLBACK: Vector = [0, 2.2, BOSS_Z + 0.2];
const CLOSEUP_SHOTS: readonly CameraShot[] = ['bloodPlayer', 'bloodBoss', 'bossHead'];

const offset = (base: Vector, delta: Vector): Vector => [
  base[0] + delta[0], base[1] + delta[1], base[2] + delta[2],
];

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const lerp = (from: number, to: number, t: number) => from + (to - from) * t;
const mix = (from: Vector, to: Vector, t: number): Vector => [
  lerp(from[0], to[0], t), lerp(from[1], to[1], t), lerp(from[2], to[2], t),
];

/** 22 个机位的取景表；血袋特写缺焦点时返回 null。 */
export function shotFraming(shot: CameraShot, focus: CameraFocus): ShotFraming | null {
  switch (shot) {
    case 'table':
      return {
        position: [0, 2.62, 5.02],
        lookAt: [0, 1.18, -3.3],
        fov: CHAPTER_FOV[Math.max(0, Math.min(CHAPTER_FOV.length - 1, focus.chapterIndex))]!,
      };
    case 'bloodPlayer': {
      const lookAt = focus.bloodFocus('player');
      return lookAt === null ? null : { position: offset(lookAt, [0.19, 0.096, 0.64]), lookAt, fov: 34 };
    }
    case 'bloodBoss': {
      const lookAt = focus.bloodFocus('boss');
      // Keep the five-bag rack inside the frame without pulling back on shorter racks.
      const distance = focus.chapterIndex >= 2 ? 1.34 : focus.chapterIndex === 1 ? 0.94 : 0.77;
      return lookAt === null ? null : { position: offset(lookAt, [distance * 0.27, 0.045, distance]), lookAt, fov: 34 };
    }
    case 'bossHead': {
      const lookAt = focus.bossHeadFocus() ?? BOSS_HEAD_FALLBACK;
      return { position: offset(lookAt, [0.04, 0.02, 1.35]), lookAt, fov: 38 };
    }
    case 'bulletTray':
      return { position: offset(BULLET_TRAY_LOOK, [0.18, 0.95, 1.3]), lookAt: BULLET_TRAY_LOOK, fov: 34 };
    case 'magnify':
      {
        const lookAt=offset(lensCenter,[0,TABLE_TOP,1.12]);
        const [x,y,z]=lensCamera.direction, d=lensCamera.distance;
        return { position:offset(lookAt,[x*d,y*d,z*d]),lookAt,fov:lensCamera.fov };
      }
    case 'execute':
      return { position: [0.32, 2.32, 1.86], lookAt: [0, 1.32, -1.02], fov: 38 };
    case 'playerDown':
      return { position: [0.18, 0.52, 3.62], lookAt: [-0.15, 4.6, -0.3], fov: 62 };
    case 'playerSitUp':
      return { position: [0.1, 1.34, 3.3], lookAt: [0, 0.98, 0.35], fov: 50 };
    case 'death':
      return { position: [0, 1.28, 2.35], lookAt: [0, 1.24, -2.1], fov: 52 };
    case 'victory':
      return { position: [0, 2.35, 3.5], lookAt: [0, 1.5, -2.2], fov: 44 };
    case 'introWake':
      return { position: [0.12, 1.32, 2.2], lookAt: [-0.15, 4.6, -0.3], fov: 58 };
    case 'introStain':
      return { position: [0.08, 1.45, 2.18], lookAt: [0.35, TABLE_TOP, 0.75], fov: 46 };
    case 'introPaper':
      return { position: [-0.05, 1.44, 2.16], lookAt: [-1.35, TABLE_TOP, 1.15], fov: 42 };
    case 'introDoor':
      return { position: [0, 1.5, 2.16], lookAt: [0, 1.3, 9.9], fov: 58 };
    case 'introTowel':
      return { position: [-0.1, 1.44, 2.18], lookAt: [-1.28, 1.1, 1.3], fov: 40 };
    case 'introTable':
      return { position: [0, 1.52, 2.2], lookAt: [0, 1.0, -0.2], fov: 52 };
    case 'introBoss':
      return { position: [0, 1.55, 2.25], lookAt: [0, 1.6, -3], fov: 46 };
    case 'endingReach':
      return { position: [0, 1.55, 2.3], lookAt: [0, 1.9, -3], fov: 50 };
    case 'tally':
      return { position: [-0.8, 2.2, -2.2], lookAt: [-1.55, 2.45, -4.35], fov: 40 };
    case 'supply':
      return { position: [-0.62, 2.55, 2.95], lookAt: [SUPPLY_TRAY_CENTER_X, TABLE_TOP + 0.05, 0.35], fov: 40 };
    case 'supplyBoss':
      return { position: [-0.45, 2.42, 1.62], lookAt: [SUPPLY_TRAY_CENTER_X, TABLE_TOP + 0.06, -0.85], fov: 40 };
  }
}

const EXECUTION_PUSH = { delay: 0.7, duration: 2.1, distance: 0.24 };

export function tableCamera(world: World, camera: EntityHandle, focus: CameraFocus) {
  const isCloseup = (shot: CameraShot) => CLOSEUP_SHOTS.includes(shot);
  const fallback = shotFraming('table', focus)!;
  let shot: CameraShot = 'table';
  let from: ShotFraming = fallback;
  let to: ShotFraming = fallback;
  /** 当前混合基座：未叠加任何漂移或抖动 */
  let base: ShotFraming = fallback;
  let blend = 1;
  let duration = 0.001;
  let push = 0;
  let zoomTime: number | null = null;
  let travel: { from: number; to: number; time: number; seconds: number } | null = null;
  const cancelExecution = (seconds: number) => {
    zoomTime = null;
    travel = push && seconds > 0 ? { from: push, to: 0, time: 0, seconds } : null;
    if (!travel) push = 0;
  };
  let revealPush = 0;
  let writtenFov = Number.NaN;
  /** 场景时钟：呼吸 / 漂移 / 视线摆动都用它（兼容层 `this.elapsed`） */
  let clock = 0;
  let shakeStrength = 0;
  let shakeDuration = 0.001;
  let shakeTime = 0;
  /** 上一次实际写入相机的位置（含漂移与抖动） */
  let written: Vector = fallback.position;
  const billboard = { right: [1,0,0], up: [0,1,0], tanHalfFov: 1 };
  /** 叙事头部失衡幅度（兼容层 `narrativeSway`，由场景调色层逐帧平滑后写入） */
  let sway = 0;

  const write = (delta: number) => {
    clock += delta;
    const closeup = isCloseup(shot) || shot === 'magnify';
    const breathe = Math.sin(clock * 0.62) * 0.012;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - delta);
      const decay = shakeTime / Math.max(0.001, shakeDuration);
      const amp = shakeStrength * decay * decay;
      if (!closeup) {
        sx = (Math.random() - 0.5) * amp * 2;
        sy = (Math.random() - 0.5) * amp * 2;
        sz = (Math.random() - 0.5) * amp;
      }
      if (shakeTime === 0) shakeStrength = 0;
    }
    // 特写机位不漂移：血液读数期间构图必须钉死
    const drift = closeup ? 0 : (shot === 'table' ? 1 : 0.22) + sway;
    const position: Vector = [
      base.position[0] + Math.sin(clock * 0.21) * 0.035 * drift + sx,
      base.position[1] + breathe * drift + sy,
      base.position[2] + Math.cos(clock * 0.17) * 0.02 * drift + sz,
    ];
    // 兼容层 spaceLook：非特写时视线带一点慢摆；叙事失衡（sway）会放大摆幅并叠加滚转
    const look: Vector = closeup
      ? base.lookAt
      : [
        base.lookAt[0] + Math.sin(clock * 0.27) * (0.02 + sway * 0.08),
        base.lookAt[1] + Math.sin(clock * 0.33) * (0.012 + sway * 0.055),
        base.lookAt[2],
      ];
    const dx = look[0] - position[0], dy = look[1] - position[1], dz = look[2] - position[2];
    const scale = (push + revealPush * .18) / (Math.hypot(dx, dy, dz) || 1);
    written = [position[0] + dx * scale, position[1] + dy * scale, position[2] + dz * scale];
    const view = quat.fromLookAt(quat.create(), position, look, [0, 1, 0]);
    const x = view[0] ?? 0;
    const y = view[1] ?? 0;
    const z = view[2] ?? 0;
    const w = view[3] ?? 1;
    billboard.right = [1-2*(y*y+z*z), 2*(x*y+z*w), 2*(x*z-y*w)];
    billboard.up = [2*(x*y-z*w), 1-2*(x*x+z*z), 2*(y*z+x*w)];
    billboard.tanHalfFov = Math.tan(base.fov * Math.PI / 360);
    let rotation: readonly number[] = [x, y, z, w];
    if (!closeup && sway > 0.001) {
      // 兼容层 `camera.rotateZ(...)`：绕相机自身 Z 轴滚转（后乘 z 轴四元数）
      const half = Math.sin(clock * 0.74) * 0.012 * sway / 2;
      const bz = Math.sin(half);
      const bw = Math.cos(half);
      rotation = [x * bw + y * bz, y * bw - x * bz, w * bz + z * bw, w * bw - z * bz];
    }
    world.set(camera, Transform, {
      pos: [written[0], written[1], written[2]],
      quat: [rotation[0] ?? 0, rotation[1] ?? 0, rotation[2] ?? 0, rotation[3] ?? 1],
    }).unwrap();
    if (!(Math.abs(writtenFov - base.fov) <= 0.01)) {
      writtenFov = base.fov;
      world.set(camera, Camera, { fov: base.fov * Math.PI / 180 }).unwrap();
    }
  };

  const begin = (next: CameraShot, seconds: number): boolean => {
    const framing = shotFraming(next, focus);
    if (framing === null) return false;
    cancelExecution(seconds);
    shot = next;
    from = base;
    to = framing;
    duration = Math.max(0.001, seconds);
    blend = 0;
    return true;
  };

  return {
    billboard,
    focusTrump(active: boolean, delta: number) {
      const target = active && shot === 'table' ? 1 : 0;
      revealPush += (target - revealPush) * Math.min(1, delta * 9);
      if (Math.abs(revealPush - target) < .001) revealPush = target;
    },
    get cameraBlend() { return blend; },
    get pushDistance() { return push; },
    cancelExecution,
    playExecution(playerHit: boolean, reduced: boolean) {
      begin('execute', 0.85);
      if (playerHit || reduced) cancelExecution(0);
      else travel = { from: push, to: EXECUTION_PUSH.distance, time: -EXECUTION_PUSH.delay, seconds: EXECUTION_PUSH.duration };
      if (playerHit) zoomTime = -0.9;
    },
    get shot() {
      return shot;
    },
    /** 混合是否已完成（兼容层 `cameraBlend >= 1`） */
    get settled() {
      return blend >= 1;
    },
    /** 当前基座相机位置：枪械自射瞄准等需要跟随机位的地方用 */
    get position(): Vector {
      return base.position;
    },
    /** 上一次实际写入的相机位置（含漂移与抖动） */
    get view(): Vector {
      return written;
    },
    isCloseupShot: () => isCloseup(shot),
    /** 叙事头部失衡幅度（兼容层 `narrativeSway`）：由调色层平滑后逐帧写入 */
    setSway(value: number) {
      sway = value;
    },
    /** 兼容层 `shake`：取各次调用的最大值，衰减按平方收尾。 */
    shake(strength: number, seconds: number) {
      shakeStrength = Math.max(shakeStrength, strength);
      shakeDuration = Math.max(shakeDuration, seconds);
      shakeTime = Math.max(shakeTime, seconds);
    },
    /** 切机位；取景不可用（例如血架尚未就位）时返回 false，不改当前机位。 */
    setShot(next: CameraShot, seconds = 0.9): boolean {
      return begin(next, seconds);
    },
    resetShot(seconds = 0.9): boolean {
      return begin('table', seconds);
    },
    /**
     * 兼容层 `setCameraFraming`（SceneManager.ts:2519-2530）：绕过机位表直接落一段一次性取景，
     * 收尾由 `setShot('table')` 回位。道具特写用。
     */
    frame(target: { readonly position: Vector; readonly lookAt: Vector; readonly fov: number }, seconds: number) {
      from = base;
      to = target;
      duration = Math.max(0.001, seconds);
      blend = 0;
      cancelExecution(seconds);
    },
    // Resolve the current target verbatim, including an ad hoc table framing.
    finishBlend() {
      base = to;
      blend = 1;
      write(0);
    },
    /** 立即落位，不做混合：走廊进牌桌这类硬切用。 */
    snap(next: CameraShot): boolean {
      const framing = shotFraming(next, focus);
      if (framing === null) return false;
      shot = next;
      from = framing;
      to = framing;
      base = framing;
      blend = 1;
      cancelExecution(0);
      write(0);
      return true;
    },
    update(delta: number) {
      if (blend < 1) {
        blend = Math.min(1, blend + delta / duration);
        const eased = easeInOutCubic(clamp01(blend));
        base = {
          position: mix(from.position, to.position, eased),
          lookAt: mix(from.lookAt, to.lookAt, eased),
          fov: lerp(from.fov, to.fov, eased),
        };
      }
      if (travel) {
        travel.time += delta;
        const t = clamp01(travel.time / travel.seconds);
        push = lerp(travel.from, travel.to, easeInOutCubic(t));
        if (t >= 1) travel = null;
      }
      if (zoomTime !== null) {
        zoomTime += delta;
        if (zoomTime >= 0) base = { ...base, fov: 42 - 6 * easeInOutCubic(clamp01(zoomTime / 0.9)) };
        if (zoomTime >= 0.9) zoomTime = null;
      }
      write(delta);
    },
  };
}
