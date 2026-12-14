import type { EntityHandle, World } from '@forgeax/engine/ecs';
import { ChildOf, Name, Transform } from '@forgeax/engine/scene';
import type { BossPoseSample } from './BossPose.ts';

type V = readonly [number, number, number];
type Q = [number, number, number, number];
/** 列主序 4x4，与 `GlobalTransform.world` 同构 */
type M = number[];

const mulQ = ([x, y, z, w]: Q, [a, b, c, d]: Q): Q =>
  [w * a + x * d + y * c - z * b, w * b + y * d + z * a - x * c, w * c + z * d + x * b - y * a, w * d - x * a - y * b - z * c];

/** 与 boss-arms.ts 的 `offset` 相同：关节空间 Rx(pitch) · Rz(spread) */
const offset = (pitch: number, spread: number): Q =>
  mulQ([Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2)], [0, 0, Math.sin(spread / 2), Math.cos(spread / 2)]);

/**
 * 大腿骨骼关节空间下的脚部点。
 * 兼容层 `measureBossHandEffector`：取该关节权重 >= .35 顶点的远端 12% 平均。
 * 由 artifacts/visual-baseline/native/footMeasure.mjs 实测（与 armMeasure.mjs 同法）。
 */
export const feet: Record<'L' | 'R', V> = {
  L: [0.009493, 0.902255, 0.220841],
  R: [-0.009493, 0.902255, 0.220841],
};

const IDENTITY: M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function trs(pos: ArrayLike<number>, quat: ArrayLike<number>, scale: ArrayLike<number>): M {
  const x = quat[0]!, y = quat[1]!, z = quat[2]!, w = quat[3]!;
  const sx = scale[0]!, sy = scale[1]!, sz = scale[2]!;
  const xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
  return [
    (1 - 2 * (yy + zz)) * sx, 2 * (xy + wz) * sx, 2 * (xz - wy) * sx, 0,
    2 * (xy - wz) * sy, (1 - 2 * (xx + zz)) * sy, 2 * (yz + wx) * sy, 0,
    2 * (xz + wy) * sz, 2 * (yz - wx) * sz, (1 - 2 * (xx + yy)) * sz, 0,
    pos[0]!, pos[1]!, pos[2]!, 1,
  ];
}

function mulM(a: M, b: M): M {
  const c = new Array<number>(16).fill(0);
  for (let col = 0; col < 4; col += 1) {
    for (let row = 0; row < 4; row += 1) {
      let sum = 0;
      for (let k = 0; k < 4; k += 1) sum += a[k * 4 + row]! * b[col * 4 + k]!;
      c[col * 4 + row] = sum;
    }
  }
  return c;
}

/**
 * 沿 `ChildOf` 父链累乘 TRS，得到实体的世界矩阵。
 * 不读 `GlobalTransform`：它在传播系统里更新，姿态系统内读取会滞后一帧，链条末端会拖在脚后面。
 * 缺 `Transform` 的节点按单位矩阵处理。
 */
function parentOf(world: World, entity: EntityHandle): EntityHandle | null {
  const link = world.get(entity, ChildOf);
  return link.ok ? link.value.parent : null;
}

export function worldMatrix(world: World, entity: EntityHandle): M {
  const chain: EntityHandle[] = [];
  let current: EntityHandle | null = entity;
  for (let depth = 0; depth < 64 && current !== null; depth += 1) {
    chain.push(current);
    current = parentOf(world, current);
  }
  let m = IDENTITY;
  for (let i = chain.length - 1; i >= 0; i -= 1) {
    const t = world.get(chain[i]!, Transform);
    if (!t.ok) continue;
    m = mulM(m, trs(t.value.pos, t.value.quat, t.value.scale));
  }
  return m;
}

export function bossLegs(world: World) {
  const legs: { side: 'L' | 'R'; entity: EntityHandle; rest: Q }[] = [];
  const first = new Map<'L' | 'R', EntityHandle>();

  function bind(root: EntityHandle) {
    for (const entity of world.iterDescendants(root)) {
      const name = world.get(entity, Name);
      if (!name.ok) continue;
      const key = name.value.value.replace(/[._]/g, '');
      if (!/^Thigh[LR]$/.test(key)) continue;
      const side = key.endsWith('L') ? 'L' : 'R';
      legs.push({ side, entity, rest: Array.from(world.get(entity, Transform).unwrap().quat) as Q });
      if (!first.has(side)) first.set(side, entity);
    }
  }

  /**
   * 兼容层 SceneManager.ts:4113-4130：摆动幅度乘以悬吊权重，只有第三层倒吊时腿才动。
   * L 腿绕 Z 取负、R 腿取正，与原版 `bossBoneOffset.set(-leg*0.5*w, 0, ∓leg*0.24*w)` 一致。
   */
  function update(p: BossPoseSample, suspensionWeight: number) {
    for (const { side, entity, rest } of legs) {
      const leg = side === 'L' ? p.legL : p.legR;
      const sign = side === 'L' ? -1 : 1;
      world.set(entity, Transform, { quat: mulQ(offset(-leg * 0.5 * suspensionWeight, sign * leg * 0.24 * suspensionWeight), rest) }).unwrap();
    }
  }

  /** 该侧脚部的世界坐标；未绑定骨骼时返回 null，由调用方回退到近似位置。 */
  function footWorld(side: 'L' | 'R'): V | null {
    const entity = first.get(side);
    if (entity === undefined) return null;
    const m = worldMatrix(world, entity);
    const f = feet[side];
    return [
      m[0]! * f[0] + m[4]! * f[1] + m[8]! * f[2] + m[12]!,
      m[1]! * f[0] + m[5]! * f[1] + m[9]! * f[2] + m[13]!,
      m[2]! * f[0] + m[6]! * f[1] + m[10]! * f[2] + m[14]!,
    ];
  }

  return { bind, update, footWorld };
}
