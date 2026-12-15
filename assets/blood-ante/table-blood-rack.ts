import {createBoxGeometry as pickBox} from '@forgeax/engine/geometry';
import type { AssetRegistry } from '@forgeax/engine/assets-runtime';
import type { EntityHandle, World } from '@forgeax/engine/ecs';
import {
  createBoxGeometry,
  type StaticBoxPart,
  createCylinderGeometry,
  createMergedBoxesGeometry,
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
 * 一袋一格生命。以哑光封边、暗色内衬和独立液面表现满空，
 * 不依赖透明材质的排序、镜面高光或桌灯方向。
 * 数值变化只更新液面；换层时按最大生命重建整架。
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

export const BLOOD_RACK_LAYOUT: Readonly<Record<ActorId, RackLayout>> = {
  player: {
    x: -0.98, y: TABLE_TOP, z: 1.3, yaw: 0.26,
    poleH: 0.49, baseR: 0.075, spacing: 0.116, bagW: 0.090, bagH: 0.154,
  },
  boss: {
    // 哥特桌后沿伸到 z=-2.74，落地架得退到桌外，否则立杆会插进桌板
    x: -1.62, y: 0, z: -3.05, yaw: 0.26,
    poleH: 1.74, baseR: 0.16, spacing: 0.205, bagW: 0.164, bagH: 0.280,
  },
};

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

interface Bag {
  readonly bx: number;
  readonly liquid: EntityHandle;
  readonly meniscus: EntityHandle;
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
  const { bagH: h, bagW: w } = cfg;
  const liquidH = h * 0.74;
  const bottomY = bagCenterY - liquidH / 2;
  const manifoldY = cfg.poleH - 0.02 - h - 0.032;

  let rack: Rack | null = null;

  const spawn = (
    owner: EntityHandle,
    mesh: AssetHandle<'mesh'>,
    material: AssetHandle<'material'>,
    data: { pos?: Vector; quat?: readonly [number, number, number, number]; scale?: Vector },
  ): EntityHandle => {
    const entity = world.spawn(
      { component: ChildOf, data: { parent: owner } },
      { component: Visibility, data: { state: VisibilityStateValue.inherited } },
      { component: Transform, data },
      { component: MeshFilter, data: { assetHandle: mesh } },
      { component: MeshRenderer, data: { materials: [material] } },
    ).unwrap();
    return entity;
  };

  const writeBag = (bag: Bag) => {
    const f = bag.visual;
    const y = bottomY + liquidH * f;
    world.set(bag.liquid, Transform, {
      pos: [bag.bx, (bottomY + y) / 2, w * 0.165],
      scale: [1, Math.max(0.001, f), 1],
    }).unwrap();
    // The top seam travels with the liquid. Hide both meshes when fully drained.
    world.set(bag.meniscus, Transform, {
      pos: [bag.bx, y, w * 0.214],
      scale: [1, Math.max(0.001, f), 1],
    }).unwrap();
    const state = f < 0.005 ? VisibilityStateValue.hidden : VisibilityStateValue.inherited;
    world.set(bag.liquid, Visibility, { state }).unwrap();
    world.set(bag.meniscus, Visibility, { state }).unwrap();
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
      baseColor: [...linearColor(0x454143), 1], metallic: 0.22, roughness: 0.87,
    }));
    const matte = (color: number) => material(Materials.unlit([...linearColor(color), 1]));
    const edge = matte(0x887968);
    const lining = matte(0x211d21);
    const blood = matte(0xad1822);
    const surface = matte(0xd0473c);
    const hook = matte(0x987143);
    const tube = matte(0x422129);

    const span = cfg.spacing * (maxHp - 1);
    const baseMesh = mesh(createCylinderGeometry(cfg.baseR, cfg.baseR * 1.18, 0.022, 20).unwrap());
    const poleMesh = mesh(createCylinderGeometry(0.009, 0.009, cfg.poleH, 10).unwrap());
    const barMesh = mesh(createCylinderGeometry(0.007, 0.007, span + w + 0.012, 8).unwrap());
    const manifoldMesh = mesh(createCylinderGeometry(0.005, 0.005, span + 0.02, 8).unwrap());
    // Batch the fixed parts by finish. The front sits toward local +Z.
    const shells: StaticBoxPart[] = [], windows: StaticBoxPart[] = [];
    const clips: StaticBoxPart[] = [], outlets: StaticBoxPart[] = [];
    for (let i = 0; i < maxHp; i++) {
      const x = (i - (maxHp - 1) / 2) * cfg.spacing;
      // Pressed corners, narrow sealed ends, dark window and crimped neck.
      shells.push(
        {pos: [x,bagCenterY,0], size: [w,h*.86,w*.20]},
        {pos: [x,bagCenterY,0], size: [w*.84,h*.94,w*.17]},
        {pos: [x,bagCenterY,0], size: [w*.60,h,w*.14]},
      );
      windows.push({pos: [x,bagCenterY,w*.115],size: [w*.83,h*.77,w*.042]});
      clips.push(
        {pos: [x,cfg.poleH-.013,0],size: [w*.14,.034,w*.11]},
        {pos: [x,bagCenterY+h*.448,w*.10],size: [w*.46,h*.049,w*.055]},
        {pos: [x,bagCenterY-h*.455,w*.092],size: [w*.27,h*.055,w*.05]},
      );
      outlets.push({pos: [x,manifoldY+.016,0],size: [w*.104,.034,w*.104]});
    }
    // Bridge the rear pole to the crossbar without crossing the middle bag.
    clips.push({pos:[0,cfg.poleH,-w*.11],size:[.022,.018,w*.25]});
    const liquidMesh = mesh(createBoxGeometry(w*.79,liquidH,w*.076).unwrap());
    const surfaceMesh = mesh(createMergedBoxesGeometry([
      {pos:[0,-h*.019,0],size:[w*.79,h*.038,w*.012]},
      {pos:[-w*.314,-h*.112,0],size:[w*.046,h*.148,w*.012]},
    ]).unwrap());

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
    entities.push(spawn(root, poleMesh, metal, { pos: [0, cfg.poleH / 2, -w*.22] }));
    entities.push(spawn(root, barMesh, metal, {
      pos: [0, cfg.poleH, 0],
      quat: [barQuat[0]!, barQuat[1]!, barQuat[2]!, barQuat[3]!],
    }));
    entities.push(spawn(root, manifoldMesh, tube, {
      pos: [0, manifoldY, 0],
      quat: [barQuat[0]!, barQuat[1]!, barQuat[2]!, barQuat[3]!],
    }));

    const batch = (parts: StaticBoxPart[], finish: AssetHandle<'material'>) =>
      entities.push(spawn(root, mesh(createMergedBoxesGeometry(parts).unwrap()), finish, {}));
    batch(shells, edge);
    batch(windows, lining);
    batch(clips, hook);
    batch(outlets, tube);

    const bags: Bag[] = [];
    for (let i = 0; i < maxHp; i += 1) {
      const bx = (i - (maxHp - 1) / 2) * cfg.spacing;
      const liquidEntity = spawn(root, liquidMesh, blood, {});
      const meniscus = spawn(root, surfaceMesh, surface, {});
      entities.push(liquidEntity, meniscus);

      const fill = i < hp ? 1 : 0;
      const bag: Bag = {
        bx, liquid: liquidEntity, meniscus,
        visual: fill, from: fill, target: fill,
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
        // Repeated snapshots must not restart a drain or a refill.
        if (bag.target === target) continue;
        if (Math.abs(from - target) < 0.01) {
          bag.animating = false;
          bag.visual = bag.target = target;
          writeBag(bag);
          continue;
        }
        bag.from = from;
        bag.target = target;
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
