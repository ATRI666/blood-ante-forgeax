import { ITEM_ACTION_SPECS } from './item-action-config.ts';
import type { AssetRegistry } from '@forgeax/engine/assets-runtime';
import type { EntityHandle, World } from '@forgeax/engine/ecs';
// `table-voxel.ts` 只提供体素化的盒 / 柱 / 球 / 环面工厂，没有 `create2dRingGeometry`；
// 手套偷取提示红环仍用引擎几何（与 `item-action-geometry.ts` 同源）。
import { create2dRingGeometry } from '@forgeax/engine/geometry';
import {
  createBoxGeometry,
  createCylinderGeometry,
  createSphereGeometry,
  createTorusGeometry,
} from './table-voxel.ts';
import { box3, mat4, quat, ray } from '@forgeax/engine/math';
import {
  Materials,
  MeshFilter,
  MeshRenderer,
  PointLight,
  Visibility,
  VisibilityStateValue,
} from '@forgeax/engine/render';
import { ChildOf, GlobalTransform, Transform, worldDespawnScene } from '@forgeax/engine/scene';
import type { AssetHandle } from '@forgeax/engine/types';
import type { ActorId, Chamber, GameSnapshot, ItemId } from './original/game/GameEngine.ts';
import { linearColor } from './table-layout.ts';

/**
 * 原生桌面道具：道具栏格 + 子弹托盘（格子与托盘为程序化几何，道具本体为导入的 `item_*.glb`）。
 *
 * 对齐兼容层 `src/scene/SceneManager.ts`：
 * - `ITEM_GRID`（528-535）+ `buildItemGrid`（6566-6629）+ `itemSlot`（7414-7423）：
 *   每方 8 格（4 列 × 2 行），玩家在右前、Boss 关于横向中线镜像到右后；每格一块底板 + 四条铜边。
 * - `BULLET_TRAY`（558-566）+ `buildBulletTray`（6631-6761）+ `revealBulletTray` /
 *   `playBulletTrayReveal` / `bulletTrayHoldMs` / 收盘补间（2342-2475）：
 *   托盘下沉 → 弹壳逐个升起 → 升回桌面并打亮 → 停留 → 收盘。
 * - `ITEM_MODEL`（506-519）+ `ITEM_MODEL_SIZE`（520）+ `ITEM_SIZE_OVERRIDE`（523-527）+
 *   `normalizeItemModel`（6427-6454）+ `buildItemContent`（7426-7448）+ `applyItemPose`（7450-7461）+
 *   `spawnItem`（7463-7497）+ `syncItems`（6387-6425）：道具归一化、朝向、落格补间与快照同步。
 *
 * 已知差异（需截图确认）：
 * - 兼容层格子的 `LineSegments` 描边未移植（引擎无线框渲染组件），只保留四条铜边。
 * - 兼容层的 `castShadow` / `receiveShadow` 在引擎 `MeshRenderer` 上无对应字段。
 * - 兼容层 `applyItemStyle` / `itemMaterialKind`（6470-6560）按 `ITEM_PALETTE` 给道具重新上色，
 *   原生直接用导入材质，色调与兼容层不同。
 * - 悬停缩放与抬升对齐原版，手套选取时用提示文字，未移植材质脉冲。
 *   原生仅对道具网格及格子底板做射线与世界包围盒检测。
 * - 兼容层 `syncItems` 的 `grantHide`（发放演出期间暂不入格）未移植：原生没有发放演出。
 */

type Vector = readonly [number, number, number];

const TABLE_TOP = 0.98;

const ITEM_GRID = {
  columns: 4,
  spacing: 0.56,
  slotSize: 0.54,
  // 两栏关于桌面横向中线镜像：玩家在右前，敌方在右后（屏幕上即右上角）
  player: { originX: 0.78, originZ: 0.92, zSign: 1 },
  boss: { originX: 0.78, originZ: 0.92, zSign: -1 },
} as const;

const BULLET_TRAY = {
  centerX: 1.85,
  centerZ: 0,
  columns: 4,
  rows: 2,
  spacing: 0.19,
  slotSize: 0.16,
  travel: 0.16,
} as const;

/** 子弹托盘时间线（兼容层 `revealBulletTray` / `playBulletTrayReveal`，不含 reducedMotion 分支）。 */
const DOWN = -BULLET_TRAY.travel;
const RISE_REST = -0.24;
const LIFT_DOWN_SECONDS = 0.18;
const RISE_DELAY = 0.28;
const RISE_STAGGER = 0.06;
const RISE_SECONDS = 0.42;
const CLOSE_SECONDS = 0.32;

/**
 * 兼容层 `cueBulletTrayReveal`（7018-7023）的触发条件：
 * 首颗弹壳的升起补间已经开始、本次开仓尚未报过、且仓内不是空的（空仓不报）。
 *
 * `since` 是托盘沉到位之后经过的秒数，首颗弹壳的延迟是 `RISE_DELAY`。
 */
export function bulletTrayCueDue(since: number, total: number, cued: boolean): boolean {
  return total > 0 && !cued && since >= RISE_DELAY;
}

/** 兼容层 `ITEM_MODEL_SIZE`：归一化后最长边 0.5。 */
const ITEM_MODEL_SIZE = 0.5;
/** 兼容层 `ITEM_SIZE_OVERRIDE`：桌面机位下投影太扁、轮廓读不出来的按件放大。 */
const ITEM_SIZE_OVERRIDE: Readonly<Partial<Record<ItemId, number>>> = { handcuffs: 0.62 };
/** 兼容层 `buildItemContent`：手套单独给 0.48。 */
const ITEM_SIZE_BY_ID: Readonly<Partial<Record<ItemId, number>>> = { gloves: 0.48 };
/** 兼容层 `buildItemContent`：护心镜立起（`upright`），其余平躺。 */
const ITEM_UPRIGHT: ReadonlySet<ItemId> = new Set<ItemId>(['aegis']);
/** 兼容层 `spawnItem`：从 0.5 高处落下、0.001 → 1 放大，0.34s `easeOutCubic`。 */
const ITEM_SPAWN_SECONDS = 0.34;
const ITEM_SPAWN_DROP = 0.5;
const ITEM_SPAWN_SCALE = 0.001;
/** 兼容层 `syncItems`：槽位变化时 0.3s 补间到新槽位。 */
const ITEM_MOVE_SECONDS = 0.3;

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

type Quat = readonly [number, number, number, number];
const asQuat = (value: { [index: number]: number | undefined }): Quat => [
  value[0] ?? 0, value[1] ?? 0, value[2] ?? 0, value[3] ?? 1,
];

/** 道具类程序化几何的实体 / 资产登记簿：统一 spawn、灯光与逆序销毁。 */
export function propKit(world: World, assets: AssetRegistry) {
  const meshes: AssetHandle<'mesh'>[] = [];
  const materials: AssetHandle<'material'>[] = [];
  const entities: EntityHandle[] = [];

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
  const group = (
    parent: EntityHandle,
    data: { pos?: Vector; quat?: Quat; scale?: Vector },
    hidden = false,
  ): EntityHandle => {
    // 两分支显式分开：world.spawn 的描述符是变参，展开数组会破坏类型推断
    const entity = hidden
      ? world.spawn(
        { component: ChildOf, data: { parent } },
        { component: Transform, data },
        { component: Visibility, data: { state: VisibilityStateValue.hidden } },
      ).unwrap()
      : world.spawn(
        { component: ChildOf, data: { parent } },
        { component: Transform, data },
      ).unwrap();
    entities.push(entity);
    return entity;
  };
  const spawn = (
    parent: EntityHandle,
    asset: AssetHandle<'mesh'>,
    mat: AssetHandle<'material'>,
    data: { pos?: Vector; quat?: Quat; scale?: Vector },
  ): EntityHandle => {
    const entity = world.spawn(
      { component: ChildOf, data: { parent } },
      { component: Transform, data },
      { component: MeshFilter, data: { assetHandle: asset } },
      { component: MeshRenderer, data: { materials: [mat] } },
    ).unwrap();
    entities.push(entity);
    return entity;
  };
  const light = (
    parent: EntityHandle,
    pos: Vector,
    hex: number,
    intensity: number,
    range: number,
  ): EntityHandle => {
    const entity = world.spawn(
      { component: ChildOf, data: { parent } },
      { component: Transform, data: { pos } },
      { component: PointLight, data: { color: linearColor(hex), intensity, range } },
    ).unwrap();
    entities.push(entity);
    return entity;
  };

  return {
    mesh,
    material,
    group,
    spawn,
    light,
    /** 逆序销毁：先子后父，再释放资产。 */
    dispose() {
      for (const entity of [...entities].reverse()) world.despawn(entity).unwrap();
      for (const handle of meshes) assets.release(handle).unwrap();
      for (const handle of materials) assets.release(handle).unwrap();
      entities.length = 0;
      meshes.length = 0;
      materials.length = 0;
    },
  };
}

/** 兼容层 `itemSlot`：玩家栏在右前，敌方栏关于横向中线镜像到右后。 */
export function itemSlotPosition(actor: ActorId, index: number): Vector {
  const grid = ITEM_GRID[actor];
  const column = index % ITEM_GRID.columns;
  const row = Math.floor(index / ITEM_GRID.columns);
  return [
    grid.originX + column * ITEM_GRID.spacing,
    TABLE_TOP + 0.02,
    grid.zSign * (grid.originZ + row * ITEM_GRID.spacing),
  ];
}

/** 实体相对 `root`（含 `root` 自身的局部变换）的矩阵；不依赖 `GlobalTransform` 的传播时机。 */
function matrixTo(world: World, entity: EntityHandle, root: EntityHandle) {
  const chain: EntityHandle[] = [];
  let current: EntityHandle = entity;
  for (let depth = 0; depth < 64; depth += 1) {
    chain.push(current);
    if (current === root) break;
    const link = world.get(current, ChildOf);
    if (!link.ok || link.value.parent === null) break;
    current = link.value.parent;
  }
  const out = mat4.identity(mat4.create());
  for (let index = chain.length - 1; index >= 0; index -= 1) {
    const transform = world.get(chain[index]!, Transform);
    if (!transform.ok) continue;
    const { pos, quat: rotation, scale, shear } = transform.value;
    mat4.multiply(out, out, mat4.compose(mat4.create(), pos, rotation, scale, shear));
  }
  return out;
}

/**
 * 模型子树在 `prefix`（内容层变换）下的包围盒。
 *
 * 逐网格取本地 AABB 乘以「内容层 × 链上局部变换」再取 8 角点并集；
 * 归一化用到的旋转都是 90° 整数倍，AABB 变换在这种旋转与等比缩放下是精确的。
 */
export function subtreeBounds(
  world: World,
  assets: AssetRegistry,
  root: EntityHandle,
  prefix?: ReturnType<typeof mat4.create>,
) {
  const points: number[][] = [];
  for (const entity of [root, ...world.iterDescendants(root)]) {
    const filter = world.get(entity, MeshFilter);
    if (!filter.ok) continue;
    const content = assets.read(filter.value.assetHandle);
    if (!content.ok) continue;
    const aabb = content.value.aabb;
    // 空 / 退化包围盒（min > max）跳过：transformBox3 会把无穷大带进并集
    if (!aabb || aabb.length < 6) continue;
    if (!(aabb[0]! <= aabb[3]! && aabb[1]! <= aabb[4]! && aabb[2]! <= aabb[5]!)) continue;
    const local = matrixTo(world, entity, root);
    const matrix = prefix ? mat4.multiply(mat4.create(), prefix, local) : local;
    const box = box3.transformBox3(box3.create(), aabb, matrix);
    for (const x of [box[0]!, box[3]!]) {
      for (const y of [box[1]!, box[4]!]) {
        for (const z of [box[2]!, box[5]!]) {
          points.push([x, y, z]);
        }
      }
    }
  }
  return points.length > 0 ? box3.fromPoints(box3.create(), points) : null;
}

/** 道具模型实例化工厂：调用方负责 `assets.load` 与 `assets.instantiate`。 */
export type ItemModelInstantiate = (item: ItemId, parent: EntityHandle) => EntityHandle;

export interface ItemModel {
  /** 姿态层（兼容层 `group`）：只负责槽位位置、朝向与落格缩放。 */
  readonly group: EntityHandle;
  /** 把姿态层从父节点摘下，交给别处接管（道具演出）；调用方负责最终销毁。 */
  detach(): void;
  dispose(): void;
}

/**
 * 兼容层 `buildItemContent` + `normalizeItemModel` + `applyItemPose` 的原生等价物。
 *
 * 结构与兼容层一致：姿态层 group → 内容层 content（归一化）→ 导入模型。
 * 归一化只改内容层，模型自身的导入变换保持原样。
 */
export function spawnItemModel(
  world: World,
  assets: AssetRegistry,
  instantiate: ItemModelInstantiate,
  item: ItemId,
  actor: ActorId,
  parent: EntityHandle,
): ItemModel {
  const group = world.spawn(
    { component: ChildOf, data: { parent } },
    { component: Transform, data: {} },
  ).unwrap();
  const content = world.spawn(
    { component: ChildOf, data: { parent: group } },
    { component: Transform, data: {} },
  ).unwrap();
  const model = instantiate(item, content);

  const upright = ITEM_UPRIGHT.has(item);
  const targetSize = ITEM_SIZE_BY_ID[item] ?? ITEM_SIZE_OVERRIDE[item] ?? ITEM_MODEL_SIZE;
  const base = subtreeBounds(world, assets, model);
  if (base) {
    const sizeX = base[3]! - base[0]!;
    const sizeY = base[4]! - base[1]!;
    const sizeZ = base[5]! - base[2]!;
    // 兼容层 `normalizeItemModel`：平躺时最薄一轴朝上；立起时最薄一轴转向镜头（+Z）。
    // 分支顺序与兼容层一致（先比 x，再 else if），平局时只取前一档。
    const half = Math.PI / 2;
    let rotation: Quat;
    if (upright) {
      if (sizeX <= sizeY && sizeX <= sizeZ) rotation = asQuat(quat.fromEuler(quat.create(), 0, half, 0, 'XYZ'));
      else if (sizeY <= sizeX && sizeY <= sizeZ) rotation = asQuat(quat.fromEuler(quat.create(), -half, 0, 0, 'XYZ'));
      else rotation = asQuat(quat.fromEuler(quat.create(), 0, 0, 0, 'XYZ'));
    } else if (sizeX <= sizeY && sizeX <= sizeZ) {
      rotation = asQuat(quat.fromEuler(quat.create(), 0, 0, half, 'XYZ'));
    } else if (sizeZ <= sizeX && sizeZ <= sizeY) {
      rotation = asQuat(quat.fromEuler(quat.create(), half, 0, 0, 'XYZ'));
    } else {
      rotation = asQuat(quat.fromEuler(quat.create(), 0, 0, 0, 'XYZ'));
    }
    const rotated = subtreeBounds(world, assets, model, mat4.compose(mat4.create(), [0, 0, 0], rotation, [1, 1, 1]));
    const longest = rotated
      ? Math.max(rotated[3]! - rotated[0]!, rotated[4]! - rotated[1]!, rotated[5]! - rotated[2]!)
      : 0;
    if (rotated && longest > 1e-6) {
      const k = targetSize / longest;
      const scaled = box3.transformBox3(
        box3.create(),
        rotated,
        mat4.compose(mat4.create(), [0, 0, 0], [0, 0, 0, 1], [k, k, k]),
      );
      world.set(content, Transform, {
        pos: [-(scaled[0]! + scaled[3]!) / 2, -scaled[1]!, -(scaled[2]! + scaled[5]!) / 2],
        quat: rotation,
        scale: [k, k, k],
      }).unwrap();
    }
  }

  // 兼容层 `applyItemPose`：放大镜 / 锤子 / 手锯斜放；人机与玩家对坐，所有道具多转 180°
  let yaw = 0;
  if (item === 'magnifier' || item === 'hammer') yaw = -Math.PI * 0.75;
  else if (item === 'saw') yaw = Math.PI * 0.25;
  if (actor !== 'player') yaw += Math.PI;
  world.set(group, Transform, { quat: asQuat(quat.fromEuler(quat.create(), 0, yaw, 0, 'XYZ')) }).unwrap();

  return {
    group,
    detach() {
      world.set(group, ChildOf, { parent: null }).unwrap();
    },
    dispose() {
      worldDespawnScene(world, model).unwrap();
      world.despawn(content).unwrap();
      world.despawn(group).unwrap();
    },
  };
}

export function removedItem(before:readonly ItemId[],after:readonly ItemId[]){
  const pool=[...after];
  return before.find(id=>{
    const i=pool.indexOf(id);
    if(i<0) return true;
    pool.splice(i,1);
    return false;
  });
}

export function actionPose(item:ItemId,actor:ActorId,from:Vector,t:number,target?:Vector){
  const side=actor==='player'?1:-1;
  const approach=easeInOutCubic(clamp01(t/.5));
  const contact=clamp01((t-.5)/.32);
  const pulse=Math.sin(contact*Math.PI);
  const swing=Math.sin(contact*Math.PI*2);
  const end:Vector=target ?? (item==='handcuffs'?[.15,1.2,-side*1.36]:
    item==='magnifier'?[.18,1.42,side*.38]:
    item==='sedative'||item==='aegis' ? [-.27,1.36,side*1.58]:
    item==='iou'?[-.48,1.26,side*.64]:[.16,1.29,side*.16]);
  const pos:Vector=[
    from[0]+(end[0]-from[0])*approach+(item==='saw'?.16*swing:0),
    from[1]+(end[1]-from[1])*approach+.34*Math.sin(approach*Math.PI)
      +(item==='hammer'?-.18*pulse:item==='aegis'?.13*pulse:.04*pulse),
    from[2]+(end[2]-from[2])*approach];
  const tilt=item==='hammer'?-1.1*pulse:item==='sedative'?-.95*pulse:item==='iou'?.65*pulse:.2*swing;
  return {pos,tilt:tilt*side,scale:Math.max(.001,1-clamp01((t-.82)/.18))};
}

interface GridEntry {
  key: string;
  readonly actor: ActorId;
  readonly item: ItemId;
  readonly model: ItemModel;
  index: number;
  /** 不含落格下落的当前位置（补间结果）。 */
  base: [number, number, number];
  from: [number, number, number];
  to: [number, number, number];
  moveElapsed: number;
  moveDuration: number;
  spawnElapsed: number;
  spawning: boolean;
  settled: boolean;
  hoverScale: number;
}

/** 道具栏格：每方 8 格 + 一盏栏灯；传入实例化工厂时按快照把道具模型放进槽位。 */
export function tableItemGrid(
  world: World,
  assets: AssetRegistry,
  parent: EntityHandle,
  instantiate?: ItemModelInstantiate,
  handMotion?:(item:ItemId,pos:Vector,t:number,tilt:number)=>void,
  onUse?:(actor:ActorId,item:ItemId,model:EntityHandle,from:Vector,round:number,level:number)=>void,
) {
  const kit = propKit(world, assets);
  type Slot = { readonly actor: ActorId; readonly index: number };
  const bases = new Map<EntityHandle, Slot>();
  const baseMesh = kit.mesh(createBoxGeometry(ITEM_GRID.slotSize, 0.006, ITEM_GRID.slotSize).unwrap());
  const horizontalMesh = kit.mesh(createBoxGeometry(ITEM_GRID.slotSize, 0.004, 0.006).unwrap());
  const verticalMesh = kit.mesh(createBoxGeometry(0.006, 0.004, ITEM_GRID.slotSize).unwrap());
  const baseMat = kit.material(Materials.standard({
    baseColor: [...linearColor(0x1c1714), 1], metallic: 0.35, roughness: 0.9,
    emissive: linearColor(0x050403), emissiveIntensity: 0.14,
  }));
  const barMat = kit.material(Materials.standard({
    baseColor: [...linearColor(0x8c652f), 1], metallic: 0.78, roughness: 0.4,
    emissive: linearColor(0x2a1908), emissiveIntensity: 0.25,
  }));
  const edge = ITEM_GRID.slotSize / 2 - 0.003;
  for (const actor of ['player', 'boss'] as const) {
    const grid = ITEM_GRID[actor];
    for (let index = 0; index < ITEM_GRID.columns * 2; index += 1) {
      const slot = kit.group(parent, { pos: itemSlotPosition(actor, index) });
      const base = kit.spawn(slot, baseMesh, baseMat, { pos: [0, -0.003, 0] });
      bases.set(base, { actor, index });
      for (const z of [-edge, edge]) kit.spawn(slot, horizontalMesh, barMat, { pos: [0, 0.002, z] });
      for (const x of [-edge, edge]) kit.spawn(slot, verticalMesh, barMat, { pos: [x, 0.002, 0] });
    }
    kit.light(
      parent,
      [
        grid.originX + ((ITEM_GRID.columns - 1) * ITEM_GRID.spacing) / 2,
        TABLE_TOP + 0.72,
        grid.zSign * (grid.originZ + ITEM_GRID.spacing / 2),
      ],
      0xffc083,
      actor === 'player' ? 1.3 : 1.1,
      2.3,
    );
  }

  /** 兼容层 `itemRoot`：道具实例的父节点（与格子同级，位置由槽位直接给出）。 */
  const itemRoot = kit.group(parent, {});
  const entries = new Map<string, GridEntry>();
  let hovered: GridEntry | undefined;
  const actions:{entry:GridEntry;actor:ActorId;time:number;target?:Vector}[]=[];
  const waiters:(()=>void)[]=[];
  const held=new Set<GridEntry>();
  /** 外部动作模块的空闲判定（道具演出进行中返回 false） */
  let externalIdle: (() => boolean) | null = null;
  /**
   * 手套选目标脉冲（兼容层 SceneManager.ts:4461-4470）：对手可偷的道具发红光。
   * 兼容层是逐实例给道具材质加红色自发光；原生导入材质全实例共享，不能逐实例改，
   * 所以改在可偷道具脚下铺一圈加色红环，节奏与兼容层一致（5 rad/s）。
   */
  let stealHint = false;
  let hintClock = 0;
  const hintRings = new Map<string, EntityHandle>();
  const hintMesh = kit.mesh(create2dRingGeometry({ kind: 'circle', radius: 0.17 }, 0.028, 40).unwrap());
  const hintMaterial = kit.material(Materials.unlit([...linearColor(0x6f2010), 1], { blendMode: 'additive' }));
  const hintQuat = asQuat(quat.fromEuler(quat.create(), -Math.PI / 2, 0, 0, 'XYZ'));
  function clearActions(){
    for(const action of actions.splice(0)) action.entry.model.dispose();
    for(const done of waiters.splice(0)) done();
    for(const entry of held) entry.settled=false;
    held.clear();
  }
  const write = (entry: GridEntry) => {
    const spawnT = entry.spawning ? clamp01(entry.spawnElapsed / ITEM_SPAWN_SECONDS) : 1;
    const eased = easeOutCubic(spawnT);
    const drop = entry.spawning ? (1 - eased) * ITEM_SPAWN_DROP : 0;
    const scale = entry.hoverScale * (entry.spawning ? ITEM_SPAWN_SCALE + eased * (1 - ITEM_SPAWN_SCALE) : 1);
    world.set(entry.model.group, Transform, {
      pos: [entry.base[0], entry.base[1] + drop + (entry === hovered ? 0.04 : 0), entry.base[2]],
      scale: [scale, scale, scale],
    }).unwrap();
  };

  return {
    setHover(slot: Slot | null) {
      hovered = slot ? [...entries.values()].find(e => e.actor === slot.actor && e.index === slot.index) : undefined;
    },
    /** 手套选目标：对手可偷道具脚下的脉冲红环开关 */
    setStealHint(active: boolean) {
      stealHint = active;
    },
    /**
     * 兼容层 `playItemUse`（SceneManager.ts:2475-2499）：把槽位里的道具交出去播特写。
     * 动作本体在 `item-actions.ts`（兼容层 `ItemActions`），这里只负责腾出槽位。
     */
    use(actor: ActorId, item: ItemId, state:GameSnapshot) {
      const take=(owner:ActorId,id:ItemId)=>{
        const entry=[...entries.values()].find(e=>e.actor===owner && e.item===id);
        if(entry){
          entries.delete(entry.key);
          if(hovered===entry) hovered=undefined;
        }
        return entry;
      };
      const source=take(actor,item);
      const other=actor==='player'?'boss':'player';
      const stolen=item==='gloves' ? removedItem([...entries.values()].filter(e=>e.actor===other).map(e=>e.item),state[other].items) : undefined;
      const victim=stolen ? take(other,stolen) : undefined;
      // 手套偷走的那件跟着飞向使用方（兼容层 `ItemActions` 只演手套本体）
      if(victim) actions.push({entry:victim,actor,time:-ITEM_ACTION_SPECS.gloves.timings.contact});
      if(source){
        const from=source.base;
        source.model.detach();
        onUse?.(actor,item,source.model.group,from,state.round,state.levelIndex);
      }
    },
    /** 道具演出闸门：等被偷道具飞完，再等外部动作模块（`item-actions.ts`）收尾。 */
    /** 道具演出闸门：等被偷道具飞完，再等外部动作模块（`item-actions.ts`）收尾。 */
    waitForAction() {
      const pending = !actions.length
        ? new Promise<void>(resolve=>setTimeout(resolve,460))
        : new Promise<void>(resolve=>waiters.push(resolve));
      if(!externalIdle) return pending;
      // 兼容层 `whenReady()`：动作播完才放行，轮询到空闲为止
      return pending.then(()=>new Promise<void>(resolve=>{
        const poll=()=>{ if(externalIdle?.()) resolve(); else setTimeout(poll,16); };
        poll();
      }));
    },
    /** 外部动作模块的空闲判定；未接时闸门只等被偷道具。 */
    setExternalIdle(check: (() => boolean) | null) {
      externalIdle = check;
    },
    hideGrant(actor:ActorId,ids:readonly ItemId[]) {
      const group=[...entries.values()].filter(e=>e.actor===actor);
      for(const id of ids){
        const entry=[...group].reverse().find(e=>e.item===id && !held.has(e));
        if(entry){
          held.add(entry);
          world.set(entry.model.group,Transform,{scale:[.001,.001,.001]}).unwrap();
        }
      }
    },
    landGrant(actor:ActorId,origins:Vector[]) {
      let index=0;
      for(const entry of held){
        if(entry.actor!==actor)continue;
        held.delete(entry);
        const from=origins[index++];
        if(!from)continue;
        entry.base=[...from];
        entry.from=[...from];
        entry.moveDuration=.5;
        entry.moveElapsed=0;
        entry.spawnElapsed=0;
        entry.spawning=false;
        entry.settled=false;
        write(entry);
      }
    },
    reset: clearActions,
    sync(snapshot: GameSnapshot) {
      if (!instantiate) return;
      // Match surviving instances by owner and item, consuming each duplicate once.
      const spare=[...entries.values()];
      entries.clear();
      for (const actor of ['player','boss'] as const) {
        snapshot[actor].items.forEach((item,index)=>{
          const key=actor+'-'+item+'-'+index;
          const slot=itemSlotPosition(actor,index);
          const i=spare.findIndex(e=>e.actor===actor && e.item===item);
          if(i>=0){
            const entry=spare.splice(i,1)[0]!;
            if(entry.index!==index){
              entry.index=index;
              entry.key=key;
              entry.from=[...entry.base];
              entry.to=[...slot];
              entry.moveElapsed=0;
              entry.moveDuration=ITEM_MOVE_SECONDS;
              entry.settled=false;
            }
            entries.set(key,entry);
            return;
          }
          const entry:GridEntry={key,actor,item,index,
            model:spawnItemModel(world,assets,instantiate,item,actor,itemRoot),
            base:[...slot],from:[...slot],to:[...slot],moveElapsed:0,moveDuration:ITEM_MOVE_SECONDS,
            spawnElapsed:0,spawning:true,settled:false,hoverScale:1};
          entries.set(key,entry);
          write(entry);
        });
      }
      for(const entry of spare){
        if(hovered===entry) hovered=undefined;
        held.delete(entry);
        entry.model.dispose();
      }
    },
    /** 落格补间（0.34s 落下 + 放大）与槽位补间（0.3s）。 */
    update(delta: number) {
      for(let i=actions.length-1;i>=0;i--){
        const action=actions[i]!;
        action.time+=delta;
        if(action.time<0) continue;
        const {entry,actor,time,target}=action;
        const timing=ITEM_ACTION_SPECS[entry.item].timings;
        const t=time/timing.end;
        if(t>=1){
          if(actor==='player')handMotion?.(entry.item,entry.base,1,0);
          entry.model.dispose();
          actions.splice(i,1);
          continue;
        }
        const span=(start:number,end:number)=>clamp01((time-start)/(end-start));
        const phase=time<timing.contact?.5*span(0,timing.contact):
          time<timing.release?.5+.32*span(timing.contact,timing.release):.82+.18*span(timing.release,timing.end);
        const pose=actionPose(entry.item,actor,entry.base,phase,target);
        const {scale}=pose;
        let {pos,tilt}=pose;
        if(entry.item==='hammer'){
          const k=span(0,.7)*(1-span(1.05,1.35));
          pos=[pos[0],pos[1]+.52*k+.14*Math.sin(Math.PI*span(1.35,1.8)),pos[2]];
          tilt=-.55*k;
        }
        if(entry.item==='handcuffs')tilt=Math.PI/2*span(.7,1.4);
        if(entry.item==='saw'&&time>.7&&time<2.6)pos=[pos[0]+.1*Math.sin((time-.7)*Math.PI*3.2),pos[1],pos[2]];
        if(actor==='player'&&i===actions.length-1)handMotion?.(entry.item,pos,t,tilt);
        const yaw=(entry.actor==='player'?0:Math.PI)+(entry.item==='saw'?Math.PI*.25:
          entry.item==='hammer'||entry.item==='magnifier'?-Math.PI*.75:0);
        world.set(entry.model.group,Transform,{pos,scale:[scale,scale,scale],
          quat:asQuat(quat.fromEuler(quat.create(),tilt,yaw,0,'YXZ'))}).unwrap();
      }
      if(!actions.length) for(const done of waiters.splice(0)) done();
      for (const entry of entries.values()) {
        if(held.has(entry)) continue;
        const target = entry === hovered ? 1.18 : 1;
        if (entry.settled && entry.hoverScale === target) continue;
        entry.hoverScale += (target - entry.hoverScale) * Math.min(1, delta * 12);
        if (Math.abs(entry.hoverScale - target) < 0.0001) entry.hoverScale = target;
        if (entry.settled) {
          write(entry);
          continue;
        }
        entry.moveElapsed += delta;
        entry.spawnElapsed += delta;
        const moveT = easeOutCubic(clamp01(entry.moveElapsed / entry.moveDuration));
        entry.base = [
          entry.from[0] + (entry.to[0] - entry.from[0]) * moveT,
          entry.from[1] + (entry.to[1] - entry.from[1]) * moveT + (entry.moveDuration===.5 ? .36*Math.sin(Math.PI*moveT) : 0),
          entry.from[2] + (entry.to[2] - entry.from[2]) * moveT,
        ];
        if (entry.spawning && entry.spawnElapsed >= ITEM_SPAWN_SECONDS) entry.spawning = false;
        write(entry);
        if (!entry.spawning && moveT >= 1) entry.settled = true;
      }
      // 手套选目标脉冲：按当前条目对齐红环（对手的非手套道具），并按兼容层的节奏脉动
      hintClock += delta;
      if (stealHint || hintRings.size) {
        const wanted = new Set<string>();
        if (stealHint) {
          for (const entry of entries.values()) {
            if (entry.actor !== 'boss' || entry.item === 'gloves' || held.has(entry)) continue;
            wanted.add(entry.key);
            let ring = hintRings.get(entry.key);
            if (ring === undefined) {
              ring = world.spawn(
                { component: ChildOf, data: { parent: itemRoot } },
                { component: Transform, data: { pos: [entry.base[0], entry.base[1] + 0.008, entry.base[2]], quat: hintQuat } },
                { component: MeshFilter, data: { assetHandle: hintMesh } },
                { component: MeshRenderer, data: { materials: [hintMaterial] } },
              ).unwrap();
              hintRings.set(entry.key, ring);
            }
            world.set(ring, Transform, { pos: [entry.base[0], entry.base[1] + 0.008, entry.base[2]] }).unwrap();
          }
        }
        for (const [key, ring] of [...hintRings]) {
          if (!wanted.has(key)) {
            world.despawn(ring).unwrap();
            hintRings.delete(key);
          }
        }
        assets.update(hintMaterial, {
          values: { baseColor: [...linearColor(0x6f2010), 0.5 + Math.sin(hintClock * 5) * 0.22] },
        }).unwrap();
      }
    },
    /** 全场 pick 可能首先命中包住相机的房间网格。只比较道具子网格和槽底的距离。 */
    pickSlot(pointerRay: ray.Ray): Slot | null {
      const bounds = box3.create();
      let nearest = Infinity;
      let slot: Slot | null = null;
      const test = (entity: EntityHandle, candidate: Slot) => {
        const filter = world.get(entity, MeshFilter);
        if (!filter.ok) return;
        const mesh = assets.read(filter.value.assetHandle);
        const local = mesh.ok ? mesh.value.aabb : undefined;
        if (!local || local[0]! > local[3]!) return;
        const transform = world.get(entity, GlobalTransform);
        if (!transform.ok) return;
        box3.transformBox3(bounds, local, transform.value.world);
        const hit = ray.rayAabbIntersects(pointerRay, bounds);
        if (hit.hit && hit.tmin < nearest) {
          nearest = hit.tmin;
          slot = candidate;
        }
      };
      for (const entry of entries.values()) {
        if(held.has(entry)) continue;
        for (const entity of world.iterDescendants(entry.model.group)) test(entity, entry);
      }
      for (const [base, candidate] of bases) test(base, candidate);
      return slot;
    },
    dispose() {
      for (const entry of entries.values()) {
        entry.model.dispose();
      }
      clearActions();
      for (const ring of hintRings.values()) world.despawn(ring).unwrap();
      hintRings.clear();
      hovered = undefined;
      bases.clear();
      entries.clear();
      kit.dispose();
    },
  };
}

interface Bullet {
  readonly group: EntityHandle;
  readonly shell: EntityHandle;
  readonly tip: EntityHandle;
  readonly x: number;
  readonly z: number;
}

/** 子弹托盘：重装时下沉、弹壳逐颗升起、升回桌面打亮、停留后收盘。 */
export function tableBulletTray(world: World, assets: AssetRegistry, parent: EntityHandle, camera: EntityHandle) {
  const kit = propKit(world, assets);
  const root = kit.group(parent, {
    pos: [BULLET_TRAY.centerX, TABLE_TOP + 0.002, BULLET_TRAY.centerZ],
    quat: asQuat(quat.fromEuler(quat.create(), 0, -0.06, 0, 'YXZ')),
  });

  const width = BULLET_TRAY.columns * BULLET_TRAY.spacing + 0.08;
  const depth = BULLET_TRAY.rows * BULLET_TRAY.spacing + 0.08;

  const panelMat = kit.material(Materials.standard({
    baseColor: [...linearColor(0x030202), 1], metallic: 0.2, roughness: 0.96,
    emissive: linearColor(0x020101), emissiveIntensity: 0.25,
  }));
  const rimMat = kit.material(Materials.standard({
    baseColor: [...linearColor(0x8c652f), 1], metallic: 0.78, roughness: 0.4,
    emissive: linearColor(0x2a1908), emissiveIntensity: 0.25,
  }));
  const plateMat = kit.material(Materials.standard({
    baseColor: [...linearColor(0x14100c), 1], metallic: 0.52, roughness: 0.62,
    emissive: linearColor(0x040302), emissiveIntensity: 0.2,
  }));
  const slotMat = kit.material(Materials.standard({
    baseColor: [...linearColor(0x020202), 1], metallic: 0.35, roughness: 0.9,
  }));
  const liveMat = kit.material(Materials.standard({
    baseColor: [...linearColor(0xb52b24), 1], metallic: 0.55, roughness: 0.32,
    emissive: linearColor(0x5a0805), emissiveIntensity: 0.45,
  }));
  const blankMat = kit.material(Materials.standard({
    baseColor: [...linearColor(0x2f6f9e), 1], metallic: 0.55, roughness: 0.32,
    emissive: linearColor(0x071f33), emissiveIntensity: 0.45,
  }));

  const panelMesh = kit.mesh(createBoxGeometry(width, 0.004, depth).unwrap());
  const longWallMesh = kit.mesh(createBoxGeometry(width + 0.04, 0.05, 0.02).unwrap());
  const shortWallMesh = kit.mesh(createBoxGeometry(0.02, 0.05, depth).unwrap());
  const plateMesh = kit.mesh(createBoxGeometry(width - 0.04, 0.016, depth - 0.04).unwrap());
  const slotMesh = kit.mesh(
    createCylinderGeometry(BULLET_TRAY.slotSize / 2, BULLET_TRAY.slotSize / 2, 0.012, 16).unwrap(),
  );
  const ringMesh = kit.mesh(createTorusGeometry(BULLET_TRAY.slotSize * 0.43, 0.008, 6, 16).unwrap());
  const bodyMesh = kit.mesh(createCylinderGeometry(0.038, 0.042, 0.13, 10).unwrap());
  const tipMesh = kit.mesh(createSphereGeometry(0.04, 10, 6).unwrap());
  const baseMesh = kit.mesh(createCylinderGeometry(0.044, 0.044, 0.018, 10).unwrap());

  kit.spawn(root, panelMesh, panelMat, { pos: [0, 0.001, 0] });
  for (const z of [-depth / 2 - 0.01, depth / 2 + 0.01]) {
    kit.spawn(root, longWallMesh, rimMat, { pos: [0, 0.025, z] });
  }
  for (const x of [-width / 2 - 0.01, width / 2 + 0.01]) {
    kit.spawn(root, shortWallMesh, rimMat, { pos: [x, 0.025, 0] });
  }
  const lamp = kit.light(root, [0, 0.38, 0.08], 0xffd2a0, 0, 2.2);

  const lift = kit.group(root, {});
  kit.spawn(lift, plateMesh, plateMat, { pos: [0, 0.012, 0] });

  const ringQuat = asQuat(quat.fromEuler(quat.create(), Math.PI / 2, 0, 0, 'YXZ'));
  // Mount the reading in front of the camera so the table cannot occlude it.
  // The lens and tray share the same shell geometry and red/blue convention.
  const lens = kit.group(camera, { pos: [0, 0, -.86] }, true);
  kit.spawn(lens, kit.mesh(createCylinderGeometry(.139, .139, .012, 32).unwrap()),
    panelMat, { quat: ringQuat });
  kit.spawn(lens, kit.mesh(createTorusGeometry(.138, .007, 8, 32).unwrap()), rimMat, {});
  const sample = kit.group(lens, { pos: [-.022, -.084, .061],
    quat: asQuat(quat.fromEuler(quat.create(), .12, 0, -.26, 'YXZ')) });
  const reading = (color: number) => kit.material(Materials.standard({
    baseColor: [...linearColor(color), 1], metallic: .35, roughness: .42,
    emissive: linearColor(color), emissiveIntensity: .85,
  }));
  const red = reading(0xe03a28), blue = reading(0x348ddb);
  const sampleShell = kit.spawn(sample, bodyMesh, red, { pos: [0, .075, 0] });
  const sampleTip = kit.spawn(sample, tipMesh, red, { pos: [0, .147, 0], scale: [1, .65, 1] });
  kit.spawn(sample, baseMesh, rimMat, { pos: [0, .012, 0] });
  let displayed: Chamber | null = null;
  const bullets: Bullet[] = [];
  for (let index = 0; index < BULLET_TRAY.columns * BULLET_TRAY.rows; index += 1) {
    const column = index % BULLET_TRAY.columns;
    const row = Math.floor(index / BULLET_TRAY.columns);
    const x = (column - (BULLET_TRAY.columns - 1) / 2) * BULLET_TRAY.spacing;
    const z = (row - (BULLET_TRAY.rows - 1) / 2) * BULLET_TRAY.spacing;

    kit.spawn(lift, slotMesh, slotMat, { pos: [x, 0.024, z] });
    kit.spawn(lift, ringMesh, rimMat, { pos: [x, 0.031, z], quat: ringQuat });

    const group = kit.group(lift, { pos: [x, -0.24, z] }, true);
    const shell = kit.spawn(group, bodyMesh, liveMat, { pos: [0, 0.075, 0] });
    const tip = kit.spawn(group, tipMesh, liveMat, { pos: [0, 0.147, 0], scale: [1, 0.65, 1] });
    kit.spawn(group, baseMesh, rimMat, { pos: [0, 0.012, 0] });
    bullets.push({ group, shell, tip, x, z });
  }

  let elapsed = 0;
  let active = false;
  let total = 0;
  let liveCount = 0;
  let closeAt = Number.POSITIVE_INFINITY;
  /** 兼容层 `waitFree`：闸门期间时间线停在收盘点，弹壳与灯保持现状 */
  let closeHeld = false;
  /** 兼容层 `tray.revealCued`：每次开仓只报一次「子弹开始升起」 */
  let revealCued = false;
  /** 首颗弹壳开始升起的那一帧置位，由场景取走并发滑轨声 */
  let revealCuePending = false;

  const setLift = (y: number) => world.set(lift, Transform, { pos: [0, y, 0] }).unwrap();
  const setBullet = (bullet: Bullet, y: number, visible: boolean) => {
    world.set(bullet.group, Transform, { pos: [bullet.x, y, bullet.z] }).unwrap();
    world.set(bullet.group, Visibility, {
      state: visible ? VisibilityStateValue.inherited : VisibilityStateValue.hidden,
    }).unwrap();
  };

  /** 特写停留时长（兼容层 `bulletTrayHoldMs`，不含 reducedMotion 分支）。 */
  const holdSeconds = (count: number) => {
    const rise = count > 0 ? RISE_DELAY + (count - 1) * RISE_STAGGER + RISE_SECONDS : 0;
    return LIFT_DOWN_SECONDS + rise + 0.4;
  };

  return {
    holdSeconds,
    showReading(chamber: Chamber | null) {
      if (displayed === chamber) return;
      displayed = chamber;
      if (chamber) {
        const mat = chamber === 'live' ? red : blue;
        world.set(sampleShell, MeshRenderer, { materials: [mat] }).unwrap();
        world.set(sampleTip, MeshRenderer, { materials: [mat] }).unwrap();
      }
      world.set(lens, Visibility, { state: chamber ? VisibilityStateValue.inherited : VisibilityStateValue.hidden }).unwrap();
    },
    get active() {
      return active;
    },
    /** 收盘闸门：兼容层在血袋特写 / 覆盖层期间用 `waitFree` 推迟收盘，这里由场景逐帧设置。 */
    holdClose(hold: boolean) {
      closeHeld = hold;
    },
    /** 兼容层 `cueBulletTrayReveal`：首颗弹壳开始升起时返回一次 true；空仓恒为 false。 */
    takeRevealCue() {
      if (!revealCuePending) return false;
      revealCuePending = false;
      return true;
    },
    /** 重装：托盘下沉 → 弹壳逐颗升起 → 升回桌面并打亮。返回夹取后的弹壳总数。 */
    reveal(live: number, blank: number): number {
      total = Math.max(0, Math.min(8, Math.round(live + blank)));
      liveCount = Math.max(0, Math.min(total, Math.round(live)));
      elapsed = 0;
      active = true;
      closeAt = holdSeconds(total);
      revealCued = false;
      revealCuePending = false;
      world.set(lamp, PointLight, { intensity: 0 }).unwrap();
      for (const bullet of bullets) setBullet(bullet, RISE_REST, false);
      for (let index = 0; index < bullets.length; index += 1) {
        const bullet = bullets[index]!;
        const mat = index < liveCount ? liveMat : blankMat;
        world.set(bullet.shell, MeshRenderer, { materials: [mat] }).unwrap();
        world.set(bullet.tip, MeshRenderer, { materials: [mat] }).unwrap();
      }
      setLift(0);
      return total;
    },
    update(delta: number) {
      if (!active) return;
      elapsed += delta;
      if (closeHeld && elapsed > closeAt) elapsed = closeAt;
      // 1) 托盘下沉
      if (elapsed < LIFT_DOWN_SECONDS) {
        setLift(DOWN * easeInOutCubic(clamp01(elapsed / LIFT_DOWN_SECONDS)));
        return;
      }
      const since = elapsed - LIFT_DOWN_SECONDS;
      // 兼容层 `cueBulletTrayReveal`：首颗弹壳开始升起的那一帧报一次滑轨声
      if (bulletTrayCueDue(since, total, revealCued)) {
        revealCued = true;
        revealCuePending = true;
      }
      // 2) 弹壳逐颗升起
      for (let index = 0; index < bullets.length; index += 1) {
        const bullet = bullets[index]!;
        if (index >= total) {
          setBullet(bullet, RISE_REST, false);
          continue;
        }
        const t = clamp01((since - (RISE_DELAY + index * RISE_STAGGER)) / RISE_SECONDS);
        const eased = easeOutCubic(t) + Math.sin(t * Math.PI) * 0.12;
        setBullet(bullet, RISE_REST + (0.03 - RISE_REST) * eased, true);
      }
      // 3) 升回桌面 + 打亮 / 熄灯
      if (elapsed < closeAt) {
        const up = easeOutCubic(clamp01((since - 0.38) / 0.34));
        setLift(DOWN + (0 - DOWN) * up);
        const on = easeOutCubic(clamp01((since - 0.3) / 0.35));
        const off = easeOutCubic(clamp01((since - 1.75) / 0.3));
        world.set(lamp, PointLight, { intensity: 1.15 * on * (1 - off) }).unwrap();
        return;
      }
      // 4) 收盘：托盘再沉一次，收完隐藏弹壳并归位
      const closing = clamp01((elapsed - closeAt) / CLOSE_SECONDS);
      setLift(DOWN * easeInOutCubic(closing));
      world.set(lamp, PointLight, { intensity: 0 }).unwrap();
      if (closing >= 1) {
        for (const bullet of bullets) setBullet(bullet, RISE_REST, false);
        setLift(0);
        active = false;
      }
    },
    dispose: kit.dispose,
  };
}
