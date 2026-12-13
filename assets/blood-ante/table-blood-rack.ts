import {createBoxGeometry as pickBox} from '@forgeax/engine/geometry';
import type { AssetRegistry } from '@forgeax/engine/assets-runtime';
import type { EntityHandle, World } from '@forgeax/engine/ecs';
import {
  createBoxGeometry,
  createCapsuleGeometry,
  createCylinderGeometry,
  createMergedBoxesGeometry,
  createPlaneGeometry,
} from './table-voxel.ts';
import { quat } from '@forgeax/engine/math';
import { Materials, MeshFilter, MeshRenderer, Visibility, VisibilityStateValue } from '@forgeax/engine/render';
import { ChildOf, Transform } from '@forgeax/engine/scene';
import type { AssetHandle } from '@forgeax/engine/types';
import type { ActorId } from './original/game/GameEngine.ts';
import { linearColor } from './table-layout.ts';

/**
 * 原生血袋架。
 *
 * 几何与时序对齐兼容层 `src/scene/SceneManager.ts`：
 * - `BLOOD_RACK_LAYOUT`（417-456）：每格生命挂一只血袋（袋数 = maxHp）；
 *   玩家小架在桌面左前角，Boss 落地架在它左后侧，袋口露出桌沿之上。
 * - `buildBloodRack`（8482-8631）：底座 / 立杆 / 横杆 / 汇流管 + 每袋的挂片、外壳、
 *   液体、标签、短管；`syncBlood`（8444-8480）掉血从右往左排空、回血注满，maxHp 变了整架重建。
 *
 * 与兼容层的已知差异（未验证，需截图对照）：
 * - 汇流管到各自一侧的细管（`TubeGeometry` + CatmullRom）**尚未移植**；
 * - 外壳透明用引擎 `renderState.blend` + `depthWriteEnabled: false` 近似，未验证排序表现；
 * - 兼容层的 `castShadow` / `receiveShadow` 在引擎 `MeshRenderer` 上没有对应字段，未设置。
 */

type Vector = readonly [number, number, number];

const TABLE_TOP = 0.98;

interface RackLayout {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly poleH: number;
  readonly baseR: number;
  readonly spacing: number;
  readonly bagW: number;
  readonly bagH: number;
}

const BLOOD_RACK_LAYOUT: Readonly<Record<ActorId, RackLayout>> = {
  player: {
    x: -0.98, y: TABLE_TOP, z: 1.3, yaw: 0.26,
    poleH: 0.46, baseR: 0.075, spacing: 0.068, bagW: 0.058, bagH: 0.105,
  },
  boss: {
    // 哥特桌后沿伸到 z=-2.74，落地架得退到桌外，否则立杆会插进桌板
    x: -1.62, y: 0, z: -3.05, yaw: 0.42,
    poleH: 1.62, baseR: 0.16, spacing: 0.092, bagW: 0.075, bagH: 0.14,
  },
};

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** 与 three.js `transparent: true, depthWrite: false` 等价的引擎混合状态。 */
const ALPHA_BLEND = {
  color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
  alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
} as const;

interface Bag {
  readonly bx: number;
  readonly liquid: EntityHandle;
  readonly shell: EntityHandle;
  /** 逻辑填充（0/1）：与兼容层 `bag.fill` 同义 */
  fill: number;
  /** 当前可见填充：与兼容层 `bag.liquid.scale.y` 同义 */
  visual: number;
  from: number;
  target: number;
  elapsed: number;
  delay: number;
  duration: number;
  animating: boolean;
}

interface Rack {
  readonly root: EntityHandle;
  readonly entities: EntityHandle[];
  readonly meshes: AssetHandle<'mesh'>[];
  readonly materials: AssetHandle<'material'>[];
  readonly bags: Bag[];
  readonly maxHp: number;
  /** D3 枪口目标代理：整架外扩包围盒，袋间空隙也能点中。 */
  readonly pick: EntityHandle;
}

export function tableBloodRack(
  world: World,
  assets: AssetRegistry,
  parent: EntityHandle,
  actor: ActorId,
) {
  const cfg = BLOOD_RACK_LAYOUT[actor];
  const yaw = cfg.yaw;
  const cosYaw = Math.cos(yaw);
  const sinYaw = Math.sin(yaw);
  const yawQuat = quat.fromEuler(quat.create(), 0, yaw, 0, 'YXZ');
  const barQuat = quat.fromEuler(quat.create(), 0, 0, Math.PI / 2, 'YXZ');

  const bagCenterY = cfg.poleH - 0.02 - cfg.bagH / 2;
  const liquidH = cfg.bagH * 0.72;
  const bottomY = bagCenterY - cfg.bagH * 0.36;
  const manifoldY = cfg.poleH - 0.02 - cfg.bagH - 0.032;
  const shellDepth = (fill: number) => 0.5 * (0.72 + 0.28 * Math.min(1, fill * 1.4));

  let rack: Rack | null = null;

  const spawn = (
    owner: EntityHandle,
    mesh: AssetHandle<'mesh'>,
    material: AssetHandle<'material'>,
    data: { pos?: Vector; quat?: readonly [number, number, number, number]; scale?: Vector },
  ): EntityHandle => {
    const entity = world.spawn(
      { component: ChildOf, data: { parent: owner } },
      { component: Transform, data },
      { component: MeshFilter, data: { assetHandle: mesh } },
      { component: MeshRenderer, data: { materials: [material] } },
    ).unwrap();
    return entity;
  };

  const writeBag = (bag: Bag) => {
    const f = bag.visual;
    world.set(bag.liquid, Transform, {
      pos: [bag.bx, bottomY + (liquidH * f) / 2, 0],
      scale: [1, Math.max(0.001, f), 1],
    }).unwrap();
    world.set(bag.shell, Transform, {
      pos: [bag.bx, bagCenterY, 0],
      scale: [1, 1, shellDepth(f)],
    }).unwrap();
  };

  const disposeRack = () => {
    if (!rack) return;
    for (const entity of rack.entities) world.despawn(entity).unwrap();
    for (const mesh of rack.meshes) assets.release(mesh).unwrap();
    for (const material of rack.materials) assets.release(material).unwrap();
    rack = null;
  };

  const build = (maxHp: number, hp: number): Rack => {
    const entities: EntityHandle[] = [];
    const meshes: AssetHandle<'mesh'>[] = [];
    const materials: AssetHandle<'material'>[] = [];

    const mesh = (content: Parameters<AssetRegistry['create']>[0]): AssetHandle<'mesh'> => {
      const handle = assets.create(content).unwrap() as AssetHandle<'mesh'>;
      meshes.push(handle);
      return handle;
    };
    const material = (content: Parameters<AssetRegistry['create']>[0]): AssetHandle<'material'> => {
      const handle = assets.create(content).unwrap() as AssetHandle<'material'>;
      materials.push(handle);
      return handle;
    };

    const metal = material(Materials.standard({
      baseColor: [...linearColor(0x8f959b), 1], metallic: 0.82, roughness: 0.38,
    }));
    const shell = material(Materials.standard({
      baseColor: [...linearColor(0xe6dfd0), 0.16], metallic: 0, roughness: 0.12,
      renderState: { blend: ALPHA_BLEND, depthWriteEnabled: false },
    }));
    const blood = material(Materials.standard({
      baseColor: [...linearColor(0x6e0b0c), 1], metallic: 0.05, roughness: 0.32,
      emissive: linearColor(0x230303),
    }));
    const tube = material(Materials.standard({
      baseColor: [...linearColor(0x3d1114), 1], metallic: 0.1, roughness: 0.55,
    }));
    const label = material(Materials.standard({
      baseColor: [...linearColor(0xc4b8a2), 1], metallic: 0, roughness: 0.9,
    }));
    const hook = material(Materials.standard({
      baseColor: [...linearColor(0xb08a45), 1], metallic: 0.9, roughness: 0.3,
    }));

    const span = cfg.spacing * (maxHp - 1);
    const baseMesh = mesh(createCylinderGeometry(cfg.baseR, cfg.baseR * 1.18, 0.022, 20).unwrap());
    const poleMesh = mesh(createCylinderGeometry(0.009, 0.009, cfg.poleH, 10).unwrap());
    const barMesh = mesh(createCylinderGeometry(0.007, 0.007, span + 0.06, 8).unwrap());
    const manifoldMesh = mesh(createCylinderGeometry(0.005, 0.005, span + 0.02, 8).unwrap());
    const shellMesh = mesh(
      createCapsuleGeometry(cfg.bagW / 2, Math.max(0.01, cfg.bagH - cfg.bagW), 4, 10).unwrap(),
    );
    // 整架所有静态金属挂片合批为 1 个 Mesh（maxHp DC -> 1 DC）
    const tabParts = Array.from({ length: maxHp }, (_, i) => ({
      pos: [(i - (maxHp - 1) / 2) * cfg.spacing, cfg.poleH - 0.011, 0] as const,
      size: [0.008, 0.022, 0.008] as const,
    }));
    const tabsMesh = mesh(createMergedBoxesGeometry(tabParts).unwrap());
    const stubMesh = mesh(createCylinderGeometry(0.0042, 0.0042, 0.032, 6).unwrap());
    const liquidMesh = mesh(createBoxGeometry(cfg.bagW * 0.66, liquidH, cfg.bagW * 0.3).unwrap());
    const labelMesh = mesh(createPlaneGeometry(cfg.bagW * 0.44, cfg.bagH * 0.2).unwrap());

    const root = world.spawn(
      { component: ChildOf, data: { parent } },
      { component: Transform, data: {
        pos: [cfg.x, cfg.y, cfg.z],
        quat: [yawQuat[0]!, yawQuat[1]!, yawQuat[2]!, yawQuat[3]!],
      } },
    ).unwrap();
    entities.push(root);

    // 引擎 `pick()` 只看 MeshFilter 的 AABB，不看 Visibility；隐藏代理不参与画面，
    // 但给整架血袋一个连续可点区域（对齐兼容层 `shotTargetBoxes` 的 expandByScalar(0.08)）。
    const pickHeight = cfg.poleH + 0.14;
    const pickMesh = mesh(pickBox(
      Math.max(0.18, span + cfg.bagW + 0.16), pickHeight, Math.max(0.22, cfg.bagW * 2),
    ).unwrap());
    const pickMaterial = material(Materials.standard({
      baseColor: [0, 0, 0, 0], metallic: 0, roughness: 1,
    }));
    const pick = world.spawn(
      { component: ChildOf, data: { parent: root } },
      { component: Transform, data: { pos: [0, pickHeight / 2, 0] } },
      { component: MeshFilter, data: { assetHandle: pickMesh } },
      { component: MeshRenderer, data: { materials: [pickMaterial] } },
      { component: Visibility, data: { state: VisibilityStateValue.hidden } },
    ).unwrap();
    entities.push(pick);

    entities.push(spawn(root, baseMesh, metal, { pos: [0, 0.011, 0] }));
    entities.push(spawn(root, poleMesh, metal, { pos: [0, cfg.poleH / 2, 0] }));
    entities.push(spawn(root, barMesh, metal, {
      pos: [0, cfg.poleH, 0],
      quat: [barQuat[0]!, barQuat[1]!, barQuat[2]!, barQuat[3]!],
    }));
    entities.push(spawn(root, manifoldMesh, tube, {
      pos: [0, manifoldY, 0],
      quat: [barQuat[0]!, barQuat[1]!, barQuat[2]!, barQuat[3]!],
    }));

    entities.push(spawn(root, tabsMesh, hook, {}));

    const bags: Bag[] = [];
    for (let i = 0; i < maxHp; i += 1) {
      const bx = (i - (maxHp - 1) / 2) * cfg.spacing;
      entities.push(spawn(root, stubMesh, tube, { pos: [bx, manifoldY + 0.016, 0] }));
      const shellEntity = spawn(root, shellMesh, shell, { pos: [bx, bagCenterY, 0] });
      const liquidEntity = spawn(root, liquidMesh, blood, { pos: [bx, bagCenterY, 0] });
      entities.push(shellEntity, liquidEntity);
      entities.push(spawn(root, labelMesh, label, {
        pos: [bx, bagCenterY + cfg.bagH * 0.14, cfg.bagW * 0.27],
      }));

      const fill = i < hp ? 1 : 0;
      const bag: Bag = {
        bx, liquid: liquidEntity, shell: shellEntity,
        fill, visual: fill, from: fill, target: fill,
        elapsed: 0, delay: 0, duration: 0.001, animating: false,
      };
      writeBag(bag);
      bags.push(bag);
    }

    return { root, entities, meshes, materials, bags, maxHp, pick };
  };

  return {
    /**
     * 血袋 = 一格生命：掉血从右往左排空，回血重新注满；maxHp 变了整架重建。
     *
     * `drain` 对齐兼容层 `syncBlood` 的 `closeupDrain`：血袋特写放行排空期间，
     * 逻辑值已经到位的血袋不再重播，时长按 `5 / 3` 加速。
     */
    sync(hp: number, maxHp: number, drain = false) {
      const wanted = Math.max(1, Math.floor(maxHp));
      if (!rack || rack.maxHp !== wanted) {
        disposeRack();
        rack = build(wanted, hp);
        return;
      }
      for (let i = 0; i < rack.bags.length; i += 1) {
        const bag = rack.bags[i]!;
        const target = i < hp ? 1 : 0;
        const from = bag.visual;
        if (Math.abs(from - target) < 0.01) continue;
        if (drain && bag.fill === target) continue;
        bag.from = from;
        bag.target = target;
        bag.fill = target;
        bag.delay = (rack.bags.length - 1 - i) * 0.04;
        bag.duration = (0.5 + Math.abs(from - target) * 0.18) * (drain ? 5 / 3 : 1);
        bag.elapsed = 0;
        bag.animating = true;
      }
    },
    /** 兼容层 `bloodDrainSettled`：该方所有血袋的可见填充都已到位。 */
    levels: () => rack?.bags.map(bag => +bag.visual.toFixed(4)) ?? [],
    drained(hp: number) {
      if (!rack) return true;
      return rack.bags.every((bag, index) => Math.abs(bag.visual - (index < hp ? 1 : 0)) < 0.01);
    },
    update(delta: number) {
      if (!rack) return;
      for (const bag of rack.bags) {
        if (!bag.animating) continue;
        bag.elapsed += delta;
        if (bag.elapsed < bag.delay) continue;
        const t = clamp01((bag.elapsed - bag.delay) / bag.duration);
        bag.visual = bag.from + (bag.target - bag.from) * easeInOutCubic(t);
        writeBag(bag);
        if (t >= 1) bag.animating = false;
      }
    },
    /** 该方血袋的世界坐标平均值：血袋特写机位的注视点。 */
    focus(): Vector | null {
      if (!rack || rack.bags.length === 0) return null;
      let x = 0;
      let z = 0;
      for (const bag of rack.bags) {
        x += cfg.x + bag.bx * cosYaw;
        z += cfg.z - bag.bx * sinYaw;
      }
      const count = rack.bags.length;
      return [x / count, cfg.y + bagCenterY, z / count];
    },
    /** D3 拾取映射用：血架重建后代理实体会变化，调用方每次命中现取。 */
    get pickEntity(): EntityHandle | null {
      return rack?.pick ?? null;
    },
    get built() {
      return rack !== null;
    },
    dispose() {
      disposeRack();
    },
  };
}
