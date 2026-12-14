import { sawFocus } from './saw-motion.ts';
import type { BeginSaw } from './saw-stage.ts';
import { magnifierAction, type LensEffect } from './magnifier-action.ts';
import { lensCenter } from './magnifier-motion.ts';
import { syringeAction } from './syringe-action.ts';
import { syringeTiming, syringeFocus, type SyringeCue } from './syringe-motion.ts';
import { ITEM_ACTION_SPECS, itemActionCamera } from './item-action-config.ts';
import { ITEM_PART_GEOMETRY } from './item-action-geometry.ts';
import type { AssetRegistry } from '@forgeax/engine/assets-runtime';
import type { EntityHandle, World } from '@forgeax/engine/ecs';
import { createPlaneGeometry } from '@forgeax/engine/geometry';
import { quat, vec3 } from '@forgeax/engine/math';
import {
  Materials,
  MeshFilter,
  MeshRenderer,
  Visibility,
  VisibilityStateValue,
} from '@forgeax/engine/render';
import { ChildOf, Name, Transform } from '@forgeax/engine/scene';
import type { AssetHandle } from '@forgeax/engine/types';
import type { ActorId, ItemId, Chamber } from './original/game/GameEngine.ts';
import { linearColor } from './table-layout.ts';
import { paintedTexture } from './table-buttons.ts';
import { propKit } from './table-props.ts';

/**
 * 道具使用演出：对齐兼容层 `src/scene/ItemActions.ts`。
 *
 * 兼容层把每次使用做成一段独立特写：动作根抬到桌面、道具按 `ITEM_ACTION_SPECS` 归一化后
 * 落到 `target`、双手按 `grip` / `support` 跟随、按 `timings` 触发接触与结算。
 * 原生此前只有 `actionPose` 的通用轨迹（靠近 → 脉冲 → 收回），八件道具的分项部件与效果时点缺失。
 *
 * 本模块补齐兼容层 `setup`（474-532）的分项部件与 `pose`（636-855）的分项手势：
 * - `saw`：场景模型分段、双手和落桌，消耗加成后由 sawStage 恢复
 * - `hammer`：枪管工件 + 冲击环（`impact`）闪光
 * - `magnifier`：独立镜片、对焦读数与收镜共用道具时钟
 * - `sedative`：针帽 + 针孔，推药时活塞与药液同步后退
 * - `handcuffs`：被铐手腕（`targetWrist`）+ 袖筒，`CuffB` 扣合
 * - `aegis`：护盾脉冲环（`shieldPulse`）举起后外扩
 * - `iou`：借据纸 + 签名 + 钢笔 / 印章两段
 * - `gloves`：纯轨迹，无分项部件
 *
 * 已知差异：
 * - 兼容层 `ActionHand` 会按 `grip()` 逐顶点弯指，原生复用前景双手做位置 / 朝向跟随（见 table-hands.ts）。
 * - 兼容层的 `magnet` / `cutter` / `seal` / `hourglass` 是 `LegacyAnimationId`，正常游玩不可达
 *   （`ItemActions.start` 的 `waiting` 从不置 true，只有开发预览桥能触发），原生同样不接。
 * - 兼容层 `tameProp` 的材质压暗在引擎里没有对应通道，道具沿用导入材质。
 */

type Vector = readonly [number, number, number];
type Mutable = [number, number, number];
type Quat = readonly [number, number, number, number];

/** 兼容层 SceneManager.ts:293 的 TABLE_TOP；动作根抬到桌面高度 */
const TABLE_TOP = 0.98;
/** 兼容层 ItemActions.ts:215：动作根在玩家 / Boss 一侧各 1.12 */
const ROOT_Z = 1.12;
/** 兼容层 ItemActions.ts:550：静止位（动作根本地坐标） */
const REST_R: Vector = [0.43, 0.1, 0.25];
const REST_L: Vector = [-0.43, 0.1, 0.25];

/** 与 three.js `transparent: true, depthWrite: false` 等价的引擎混合状态（table-blood-rack.ts:63） */
const ALPHA_BLEND = {
  color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
  alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
} as const;

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
/** 兼容层 ItemActions.ts:31：`smoothstep` */
const smooth = (value: number) => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};
/** 兼容层 ItemActions.ts:31：`span(t, a, b)` */
const span = (t: number, a: number, b: number) => smooth((t - a) / (b - a));
const lerp = (from: number, to: number, t: number) => from + (to - from) * t;
const mix = (from: Vector, to: Vector, t: number): Mutable => [
  lerp(from[0], to[0], t), lerp(from[1], to[1], t), lerp(from[2], to[2], t),
];
const offset = (a: Vector, b: Vector): Mutable => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const asQuat = (value: { [index: number]: number | undefined }): Quat => [
  value[0] ?? 0, value[1] ?? 0, value[2] ?? 0, value[3] ?? 1,
];
const euler = (x: number, y: number, z: number, order: 'XYZ' | 'YXZ' = 'XYZ'): Quat =>
  asQuat(quat.fromEuler(quat.create(), x, y, z, order));

export interface ItemActionHost {
  /** 动作特写机位：兼容层 `focusItemAction`（玩家侧专用，Boss 保持桌面机位） */
  focus(point: Vector, actor: ActorId, item: ItemId): void;
  /** 动作收尾回桌面机位（兼容层 `rest` → `setShot('table', 0.8)`） */
  rest(): void;
  /** 接触 / 结算时点（兼容层 `cue` / `commit`） */
  contact(item: ItemId): void;
  commit(item: ItemId): void;
  /** 兼容层 `restHands(visible)`：演出期间收起前景双手 */
  restHands(visible: boolean): void;
  /** 兼容层 `handMotion`：双手跟随动作根下的道具 / 支撑点（世界坐标） */
  handMotion(item: ItemId, tool: Vector, support: Vector, reach: number): void;
  beginSaw: BeginSaw;
  syringeCue(id: SyringeCue): void;
  actionHands(active: boolean): void;
  lensEffect: LensEffect;
  reducedMotion(): boolean;
}

interface Action {
  saw?: ReturnType<BeginSaw>;
  injection?: ReturnType<typeof syringeAction>;
  magnifier?: ReturnType<typeof magnifierAction>;
  readonly item: ItemId;
  readonly actor: ActorId;
  readonly root: EntityHandle;
  readonly tool: EntityHandle;
  readonly from: Vector;
  readonly target: Vector;
  time: number;
  contact: boolean;
  committed: boolean;
  round: number;
  level: number;
  /** 兼容层 `a.parts`：分项部件按名索引 */
  readonly parts: Map<string, EntityHandle>;
  /** 兼容层 `a.moving`：被动作带走的牌（磁铁用，正常游玩不可达） */
  readonly moving: { entity: EntityHandle; from: Vector; to: Vector }[];
}

/** 兼容层 `paper()`（ItemActions.ts:545-560）：Canvas 画纸面，平面朝上。 */
function paper(
  kit: ReturnType<typeof propKit>,
  assets: AssetRegistry,
  parent: EntityHandle,
  text: string,
  width: number,
  height: number,
  red = false,
) {
  const landscape = width > height;
  const canvasW = landscape ? 512 : 256;
  const canvasH = landscape ? 192 : 384;
  const texture = paintedTexture(assets, canvasW, canvasH, ctx => {
    ctx.fillStyle = red ? '#731d16' : '#b4a079';
    ctx.fillRect(0, 0, canvasW, canvasH);
    ctx.strokeStyle = red ? '#c6a87b' : '#5b4630';
    ctx.lineWidth = 4;
    ctx.strokeRect(12, 12, canvasW - 24, canvasH - 24);
    ctx.fillStyle = red ? '#d2b78f' : '#332b22';
    ctx.font = landscape ? '54px serif' : '30px serif';
    text.split('\n').forEach((line, index) => {
      ctx.fillText(line, landscape ? 150 : 28, landscape ? 116 : 62 + index * 45);
    });
    for (let i = 0; i < 60; i += 1) {
      ctx.fillStyle = `rgba(50,25,12,${0.015 + (i % 5) * 0.01})`;
      ctx.fillRect((i * 73) % canvasW, (i * 97) % canvasH, 8, 20);
    }
  });
  // 兼容层 ItemActions.ts:556：纸面压掉两档白，避免过 bloom 阈值吃掉字迹
  const material = kit.material(Materials.standard({
    baseColor: [...linearColor(0xa89c86), 1],
    baseColorTexture: texture,
    metallic: 0,
    roughness: 1,
  }));
  const mesh = kit.mesh(createPlaneGeometry(width, height).unwrap());
  const entity = kit.spawn(parent, mesh, material, { quat: euler(-Math.PI / 2, 0, 0) });
  return { entity, texture, material, mesh };
}

/**
 * 道具使用演出：兼容层 `ItemActions` 的原生等价物。
 *
 * `start` 收到的是栏格里的道具模型（由 `tableItemGrid.use` 交出），本模块把它挂到动作根下
 * 并按 `ITEM_ACTION_SPECS` 的 `propScale` 重新缩放；原模型不再随槽位移动。
 */
export function tableItemActions(
  world: World,
  assets: AssetRegistry,
  parent: EntityHandle,
  host: ItemActionHost,
) {
  const kit = propKit(world, assets);
  let active: Action | null = null;
  /** 兼容层 `remnants`：只有手铐要留在被铐住的腕上 */
  const remnants: { root: EntityHandle; actor: ActorId; round: number; level: number }[] = [];
  const textures: ReturnType<typeof paintedTexture>[] = [];
  let paused = false;

  const hide = (entity: EntityHandle, hidden: boolean) => {
    const state = hidden ? VisibilityStateValue.hidden : VisibilityStateValue.inherited;
    if (!world.get(entity, Visibility).ok) {
      world.addComponent(entity, { component: Visibility, data: { state } }).unwrap();
      return;
    }
    world.set(entity, Visibility, { state }).unwrap();
  };
  const setPos = (entity: EntityHandle, pos: Vector) => {
    world.set(entity, Transform, { pos: [pos[0], pos[1], pos[2]] }).unwrap();
  };
  const setQuat = (entity: EntityHandle, rotation: Quat) => {
    world.set(entity, Transform, { quat: [rotation[0], rotation[1], rotation[2], rotation[3]] }).unwrap();
  };
  const setScale = (entity: EntityHandle, scale: number) => {
    world.set(entity, Transform, { scale: [scale, scale, scale] }).unwrap();
  };
  /** 读实体的局部位置；`Transform.pos` 在引擎里是 `Float32Array` */
  const posOf = (entity: EntityHandle): Vector | null => {
    const transform = world.get(entity, Transform);
    if (!transform.ok) return null;
    const pos = transform.value.pos;
    return [pos[0] ?? 0, pos[1] ?? 0, pos[2] ?? 0];
  };
  const quatOf = (entity: EntityHandle): Quat | null => {
    const transform = world.get(entity, Transform);
    if (!transform.ok) return null;
    const rotation = transform.value.quat;
    return [rotation[0] ?? 0, rotation[1] ?? 0, rotation[2] ?? 0, rotation[3] ?? 1];
  };
  /** 特效部件的材质句柄：透明度按 `values.baseColor` 的 alpha 逐帧改写（兼容层 `mat.opacity`） */
  const effectMaterials = new Map<EntityHandle, AssetHandle<'material'>>();
  /** 针筒活塞 / 药液的基准位置（兼容层 `userData.actionBasePosition`） */
  const plungerBase = new Map<EntityHandle, Vector>();
  /** 药液节点的基准缩放：推药只按比例压 z，x / y 必须保持模型自带值 */
  const plungerScale = new Map<EntityHandle, Vector>();
  const scaleOf = (entity: EntityHandle): Vector | null => {
    const transform = world.get(entity, Transform);
    if (!transform.ok) return null;
    const scale = transform.value.scale;
    return [scale[0] ?? 1, scale[1] ?? 1, scale[2] ?? 1];
  };
  const setOpacity = (entity: EntityHandle, alpha: number) => {
    const handle = effectMaterials.get(entity);
    if (!handle) return;
    const material = assets.read(handle);
    const base = material.ok ? material.value.values?.baseColor : undefined;
    const rgb: readonly number[] = Array.isArray(base) ? base : [1, 1, 1, 1];
    assets.update(handle, {
      values: { baseColor: [rgb[0] ?? 1, rgb[1] ?? 1, rgb[2] ?? 1, alpha] },
    }).unwrap();
  };
  /** 动作根本地坐标 → 世界坐标（根只有平移 + 绕 Y 的 180° 转身） */
  const toWorld = (action: Action, local: Vector): Mutable => {
    const sign = action.actor === 'player' ? 1 : -1;
    return [local[0] * sign, local[1] + TABLE_TOP, local[2] * sign + sign * ROOT_Z];
  };

  const disposeRoot = (root: EntityHandle) => {
    for (const entity of [...world.iterDescendants(root)].reverse()) world.despawn(entity).unwrap();
    world.despawn(root).unwrap();
  };

  /** 兼容层 `setup`（474-532）：按道具补分项部件。 */
  const setup = (action: Action) => {
    const { item, root, parts, target } = action;
    const add = (name: string, entity: EntityHandle) => {
      parts.set(name, entity);
      return entity;
    };
    const metal = (hex: number, metallic: number, roughness: number) => kit.material(Materials.standard({
      baseColor: [...linearColor(hex), 1], metallic, roughness,
    }));
    if (item === 'hammer') {
      add('workpiece',kit.spawn(root,kit.mesh(ITEM_PART_GEOMETRY.barrelWorkpiece().unwrap()),
        metal(0x58564f,0.4,0.9),{pos:offset(target,[0,-0.09,0]),quat:euler(0,0,Math.PI/2)}));
    }
    if (item === 'sedative') {
      // 兼容层 ItemActions.ts:298-306：针帽 + 针孔
      // 活塞 / 药液的基准按次重记：实体句柄会复用，跨次沿用会把上一次的基准带到这一次
      plungerBase.clear();
      plungerScale.clear();
      const cap = kit.spawn(root, kit.mesh(ITEM_PART_GEOMETRY.sedativeCap().unwrap()),
        metal(0x969c8d, 0, 1), { quat: euler(Math.PI / 2, 0, 0) });
      add('cap', cap);
      const puncture = kit.spawn(root, kit.mesh(ITEM_PART_GEOMETRY.puncture().unwrap()),
        metal(0x53100d, 0, 1), { quat: euler(-Math.PI / 2, 0, 0) });
      hide(puncture, true);
      add('puncture', puncture);
    }
    if (item === 'aegis') {
      // 兼容层 ItemActions.ts:307-314：护盾脉冲环
      const pulseMaterial = kit.material(Materials.standard({
        baseColor: [...linearColor(0xffc15a), 0.8], metallic: 0, roughness: 1,
        emissive: linearColor(0xffc15a), emissiveIntensity: 1,
        renderState: { blend: ALPHA_BLEND, depthWriteEnabled: false },
      }));
      const pulse = kit.spawn(root, kit.mesh(ITEM_PART_GEOMETRY.shieldPulse().unwrap()),
        pulseMaterial, {});
      hide(pulse, true);
      effectMaterials.set(pulse, pulseMaterial);
      add('shieldPulse', pulse);
    }
    if (item === 'hammer') {
      // 兼容层 ItemActions.ts:345-353：冲击环
      const impactMaterial = kit.material(Materials.standard({
        baseColor: [...linearColor(0xffc06a), 0.8], metallic: 0, roughness: 1,
        emissive: linearColor(0xffc06a), emissiveIntensity: 1,
        renderState: { blend: ALPHA_BLEND, depthWriteEnabled: false },
      }));
      const impact = kit.spawn(root, kit.mesh(ITEM_PART_GEOMETRY.impact().unwrap()),
        impactMaterial, { quat: euler(-Math.PI / 2, 0, 0) });
      hide(impact, true);
      effectMaterials.set(impact, impactMaterial);
      add('impact', impact);
    }
    if (item === 'handcuffs') {
      // 兼容层 ItemActions.ts:354-363：被铐住的手腕（对手的肤色）+ 袖筒
      const wrist = kit.group(root, { pos: offset(target, [0, 0, -0.12]), quat: euler(0, Math.PI, 0) });
      kit.spawn(wrist, kit.mesh(ITEM_PART_GEOMETRY.wristSleeve().unwrap()),
        // 兼容层按层换袖筒颜色：第二层的对手穿更深的一档
        metal(action.level === 1 ? 0x2c2522 : 0x34302b, 0, 1), { pos: [0, 0, 0.25], quat: euler(Math.PI / 2, 0, 0) });
      add('targetWrist', wrist);
    }
    if (item === 'iou') {
      // 兼容层 ItemActions.ts:364-394：借据纸 + 印章 + 签名 + 钢笔 / 印章工具
      hide(action.tool, true);
      const sheet = paper(kit, assets, root, '借 据\n\n血债记于此局\n\n立据人：', 0.42, 0.55);
      textures.push(sheet.texture);
      const sheetRoot = kit.group(root, {});
      world.set(sheet.entity, ChildOf, { parent: sheetRoot }).unwrap();
      add('paper', sheetRoot);
      const stamp = kit.spawn(root, kit.mesh(ITEM_PART_GEOMETRY.iouStamp().unwrap()),
        metal(0x771c18, 0, 1), { quat: euler(-Math.PI / 2, 0, 0), scale: [0.65, 1, 1] });
      hide(stamp, true);
      add('stamp', stamp);
      const signature = kit.group(sheetRoot, { pos: [-0.055, 0.002, 0.13], scale: [0.01, 1, 1] });
      const ink = kit.material(Materials.standard({
        baseColor: [...linearColor(0x531b17), 1], metallic: 0, roughness: 1,
      }));
      const stroke = (make: () => ReturnType<typeof ITEM_PART_GEOMETRY.signatureStrokeLong>, pos: Vector, roll: number) => kit.spawn(signature,
        kit.mesh(make().unwrap()), ink,
        { pos, quat: euler(0, 0, roll) });
      stroke(ITEM_PART_GEOMETRY.signatureStrokeLong, [0.025, 0, 0], 0);
      stroke(ITEM_PART_GEOMETRY.signatureStrokeMid, [0.018, 0, 0.012], -0.18);
      stroke(ITEM_PART_GEOMETRY.signatureStrokeShort, [0.01, 0, 0.023], 0.22);
      parts.set('signature', signature);
      const pen = kit.group(root, {});
      kit.spawn(pen, kit.mesh(ITEM_PART_GEOMETRY.penBody().unwrap()),
        metal(0x322a26, 0, 1), { pos: [0, 0.07, 0] });
      kit.spawn(pen, kit.mesh(ITEM_PART_GEOMETRY.penNib().unwrap()),
        metal(0xb89a5c, 0.6, 0.4), { pos: [0, 0.008, 0], quat: euler(0, 0, Math.PI) });
      add('pen', pen);
      const stampTool = kit.group(root, {});
      kit.spawn(stampTool, kit.mesh(ITEM_PART_GEOMETRY.stampHead().unwrap()),
        metal(0x771c18, 0, 1), { pos: [0, 0.006, 0] });
      kit.spawn(stampTool, kit.mesh(ITEM_PART_GEOMETRY.stampKnob().unwrap()),
        metal(0x5b3b25, 0, 1), { pos: [0, 0.036, 0] });
      hide(stampTool, true);
      add('stampTool', stampTool);
    }
  };

  /** 兼容层 `pose`（636-855）：按道具摆道具、部件与双手。 */
  const pose = (action: Action) => {
    const { item, tool, time: t, target, parts } = action;
    const spec = ITEM_ACTION_SPECS[item];
    const { timings } = spec;
    const take = span(t, 0, timings.start);
    const out = span(t, timings.release, timings.end);
    /** 兼容层 ItemActions.ts:649：`tool` 在等待 / 取消时才换成独立几何 */
    const toolEntity = tool;
    setPos(toolEntity, mix(action.from, target, take));
    setQuat(toolEntity, euler(0, 0, 0));
    let support: Vector = target;
    const gripOffset: Mutable = [...spec.grip.offset];

    if (item === 'sedative') {
      // 兼容层 ItemActions.ts:557-574：针筒横在左前臂上方，推药时只有活塞后退
      setQuat(toolEntity, euler(0.08, Math.PI / 2, Math.PI / 2));
      const insert = span(t, 0.85, 1.25);
      const parked: Vector = [-0.23, 0.53, -0.02];
      const inserted: Vector = [-0.23, 0.47, -0.02];
      const held = mix(parked, inserted, insert * (1 - span(t, 2.8, 3.1)));
      setPos(toolEntity, t < timings.start ? mix(action.from, parked, take) : held);
      const pushed = span(t, 1.4, 2.8);
      for (const entity of world.iterDescendants(toolEntity)) {
        const name = world.get(entity, Name);
        if (!name.ok) continue;
        const label = name.value.value;
        if (label !== 'Plunger' && label !== 'PlungerStop' && label !== 'SerumFluid') continue;
        // 兼容层 ItemActions.ts:565-569：基准位置只记一次，推药量按基准算，不能逐帧累加
        let base = plungerBase.get(entity);
        if (!base) {
          const current = posOf(entity);
          if (!current) continue;
          base = current;
          plungerBase.set(entity, base);
        }
        if (label === 'SerumFluid') {
          let scale = plungerScale.get(entity);
          if (!scale) {
            const current = scaleOf(entity);
            if (!current) continue;
            scale = current;
            plungerScale.set(entity, scale);
          }
          // 兼容层 ItemActions.ts:569 只改 `scale.z`，x / y 保持模型自带缩放。
          // 这里若写绝对值 [1, 1, z]，归一化过的导入模型会被放大几十倍（药液变成盖住半个画面的白块）。
          world.set(entity, Transform, {
            pos: [base[0], base[1], base[2] - pushed * 0.035],
            scale: [scale[0], scale[1], scale[2] * Math.max(0.015, 1 - pushed)],
          }).unwrap();
        } else {
          setPos(entity, [base[0], base[1], base[2] - pushed * 0.065]);
        }
      }
      const cap = parts.get('cap');
      if (cap) setPos(cap, [-0.3, 0.03 + (1 - span(t, 0.3, 0.8)) * 0.3, -0.08]);
      const dot = parts.get('puncture');
      if (dot) {
        hide(dot, !(t > 2.95));
        setPos(dot, [-0.23, 0.415, -0.02]);
      }
    } else if (item === 'hammer') {
      // 兼容层 ItemActions.ts:587-599：举起 → 砸下 → 冲击环闪光
      const impact = span(t, 1.05, 1.35);
      const base = posOf(toolEntity);
      if (base) {
        setPos(toolEntity, [base[0],
          base[1] + 0.52 * take * (1 - impact) + Math.sin(span(t, 1.35, 1.8) * Math.PI) * 0.14,
          base[2]]);
      }
      setQuat(toolEntity, euler(-0.55 * (1 - impact), Math.PI, 0));
      const flash = parts.get('impact');
      if (flash) {
        const burst = span(t, 1.3, 1.42) * (1 - span(t, 1.55, 1.75));
        hide(flash, !(burst > 0.01));
        setPos(flash, offset(target, [0, -0.065, 0.02]));
        setScale(flash, 0.7 + span(t, 1.3, 1.75) * 1.8);
        setOpacity(flash, burst * 0.75);
      }
    } else if (item === 'handcuffs') {
      // 兼容层 ItemActions.ts:600-605：翻腕扣合，CuffB 收拢
      const base = posOf(toolEntity);
      if (base) setPos(toolEntity, [base[0], base[1] + (1 - span(t, 0.6, 1.5)) * 0.1, base[2]]);
      setQuat(toolEntity, euler(Math.PI / 2 * span(t, 0.7, 1.4),
        0, Math.sin((t - 1.65) * 9) * 0.025 * span(t, 1.65, 1.9) * (1 - span(t, 2.2, 2.6))));
      const cuff = findByName(world, toolEntity, 'CuffB');
      if (cuff) setQuat(cuff, euler(0, 0, (1 - span(t, 1.3, 1.65)) * 1.2));
    } else if (item === 'aegis') {
      // 兼容层 ItemActions.ts:606-620：举起 → 绷紧 → 脉冲环外扩 → 收到桌角
      const raise = span(t, 0.55, 1.35);
      const brace = Math.sin(span(t, 1.35, 1.75) * Math.PI) * 0.035;
      const raised: Mutable = [0, 0.08 + raise * 0.38 + brace, 0.3 - raise * 0.08];
      setPos(toolEntity, t < timings.start ? mix(action.from, [0, 0.08, 0.3], take) : raised);
      setQuat(toolEntity, euler(-0.12 * raise, 0, Math.sin(t * 2.2) * 0.025 * raise));
      const pos: Vector = posOf(toolEntity) ?? raised;
      setPos(toolEntity, mix(pos, [-0.78, 0.02, -0.2], out));
      const pulse = parts.get('shieldPulse');
      if (pulse) {
        const glow = span(t, 1.5, 1.65) * (1 - span(t, 1.95, 2.2));
        hide(pulse, !(glow > 0.01));
        setPos(pulse, offset(pos, [0, 0.08, 0.015]));
        setQuat(pulse, euler(-0.12 * raise, 0, Math.sin(t * 2.2) * 0.025 * raise));
        setScale(pulse, 0.85 + span(t, 1.5, 2.2) * 0.65);
        setOpacity(pulse, glow * 0.72);
      }
    } else if (item === 'iou') {
      // 兼容层 ItemActions.ts:670-700：落纸 → 签名 → 提笔 → 盖章
      const sheet = parts.get('paper');
      const pen = parts.get('pen');
      const stampTool = parts.get('stampTool');
      const signature = parts.get('signature');
      if (!sheet || !pen || !stampTool || !signature) return;
      const sheetPos = offset(target, [0, 0, -span(t, 2.1, 2.6) * 0.12]);
      setPos(sheet, sheetPos);
      const sign = span(t, 1.05, 1.55);
      const signed = span(t, 1.15, 1.7);
      const lift = span(t, 1.8, 2.15);
      const press = span(t, 1.9, 2.08) * (1 - span(t, 2.2, 2.45));
      hide(signature, !(signed > 0.01));
      world.set(signature, Transform, { scale: [Math.max(0.01, signed), 1, 1] }).unwrap();
      if (t < 1.82) {
        const penPos = offset(sheetPos, [-0.055 + sign * 0.12, 0.025 + (1 - sign) * 0.12 + lift * 0.14, 0.07]);
        setPos(toolEntity, penPos);
        hide(pen, out >= 0.8);
        setPos(pen, penPos);
        setQuat(pen, euler(0.35, 0, -0.5 + Math.sin(t * 18) * 0.06 * sign * (1 - lift)));
        hide(stampTool, true);
      } else {
        const stampPos = offset(sheetPos, [0.04, 0.012 + (1 - press) * 0.15, 0.12]);
        hide(pen, true);
        hide(stampTool, out >= 0.8);
        setPos(toolEntity, stampPos);
        setPos(stampTool, stampPos);
        setQuat(stampTool, euler(0, 0, Math.sin(t * 10) * 0.025 * (1 - press)));
      }
      const stamp = parts.get('stamp');
      if (stamp) {
        hide(stamp, !(t > 1.98));
        setPos(stamp, offset(sheetPos, [0.04, 0.004, 0.12]));
        const pop = Math.max(0.01, span(t, 1.98, 2.12));
        world.set(stamp, Transform, { scale: [0.65 * pop, pop, 1] }).unwrap();
      }
    }

    // 兼容层 ItemActions.ts:730-739：多数道具用完收到桌角
    const used: Vector = [-0.75, 0.035, -0.13];
    if (!['aegis', 'handcuffs', 'iou'].includes(item)) {
      const current = posOf(toolEntity);
      if (current) setPos(toolEntity, mix(current, used, out));
    }
    if (item === 'handcuffs' || item === 'aegis') {
      const current = posOf(toolEntity);
      if (current) setPos(toolEntity, [current[0], current[1] - out * 0.02, current[2]]);
    }
    if (spec.grip.local) {
      const rotation = quatOf(toolEntity);
      if (rotation) {
        const rotated = quat.transformVec3(vec3.create(), rotation, gripOffset);
        gripOffset[0] = rotated[0] ?? 0;
        gripOffset[1] = rotated[1] ?? 0;
        gripOffset[2] = rotated[2] ?? 0;
      }
    }
    // 兼容层 ItemActions.ts:743-749：左手支撑点
    const supportNode = spec.support.from === 'tool' ? toolEntity
      : spec.support.from === 'paper' ? parts.get('paper') ?? toolEntity
      : null;
    const supportBase: Vector = supportNode ? posOf(supportNode) ?? target : target;
    support = offset(supportBase, spec.support.offset);

    const toolLocal = posOf(toolEntity) ?? target;
    const gripWorld = toWorld(action, offset(toolLocal, gripOffset));
    const supportWorld = toWorld(action, support);
    /** 兼容层：右手先于左手到位，收尾时一起收回静止位 */
    host.handMotion(item, gripWorld, supportWorld, take * (1 - out));
  };

  const releaseCloseup = (action: Action) => {
    if (!action.injection && !action.magnifier && !action.saw) return;
    action.saw?.dispose();
    action.injection?.dispose();
    action.magnifier?.dispose();
    if (action.actor === 'player') host.actionHands(false);
  };

  return {
    get presentation() {
      if (!active) return null;
      const {actor,item,time,committed}=active;
      return {actor,item,time,committed};
    },
    get pendingRecovery() { return !!active?.injection && !active.committed; },
    get busy() {
      return active !== null;
    },
    /** 兼容层 `start`：接管栏格交出的道具模型，播一段特写。 */
    start(
      actor: ActorId,
      item: ItemId,
      model: EntityHandle,
      fromWorld: Vector,
      round: number,
      level: number,
      reading: Chamber | null = null,
    ) {
      this.cancel();
      const root = world.spawn(
        { component: ChildOf, data: { parent } },
        {
          component: Transform,
          data: {
            pos: [0, TABLE_TOP, actor === 'player' ? ROOT_Z : -ROOT_Z],
            quat: euler(0, actor === 'player' ? 0 : Math.PI, 0),
          },
        },
      ).unwrap();
      const spec = ITEM_ACTION_SPECS[item];
      // 栏格模型改挂到动作根下，按 propScale 重新缩放（兼容层 ItemActions.ts:220-222）
      // 交给本模块的是姿态层 group：内容层的归一化变换保持原样，只在姿态层上叠加缩放
      const link = world.get(model, ChildOf);
      if (link.ok) world.set(model, ChildOf, { parent: root }).unwrap();
      else world.addComponent(model, { component: ChildOf, data: { parent: root } }).unwrap();
      world.set(model, Transform, { pos: [0, 0, 0], quat: [0, 0, 0, 1], scale: [1, 1, 1] }).unwrap();
      setScale(model, spec.propScale);
      const sign = actor === 'player' ? 1 : -1;
      const from: Vector = [fromWorld[0] * sign, fromWorld[1] - TABLE_TOP, (fromWorld[2] - sign * ROOT_Z) * sign];
      const action: Action = {
        item, actor, root, tool: model, from, target: spec.target,
        time: 0, contact: false, committed: false, round, level,
        parts: new Map(), moving: [],
      };
      active = action;
      if (item === 'saw') {
        action.saw=host.beginSaw(root,model,from,actor);
        if (actor==='player') {
          host.actionHands(true);
          host.focus(toWorld(action,sawFocus),actor,item);
        }
        action.saw.update(0);
        return;
      }
      if (item === 'magnifier') {
        action.magnifier=magnifierAction(world,assets,root,model,from,actor,reading,host.lensEffect,host.reducedMotion);
        if (actor==='player') {
          host.actionHands(true);
          host.focus(toWorld(action,lensCenter),actor,item);
        }
        action.magnifier.update(0);
        return;
      }
      if (item === 'sedative' && actor === 'player') {
        action.injection = syringeAction(world,assets,root,model,from,host.syringeCue,host.reducedMotion);
        host.actionHands(true);
        action.injection.update(0);
        host.focus(toWorld(action,syringeFocus),actor,item);
        return;
      }
      setup(action);
      host.restHands(false);
      // 兼容层 `peakFocus`：机位锚点取结算帧的道具位置（磁铁与切牌刀除外）
      const saved = action.time;
      action.time = spec.timings.commit;
      pose(action);
      const node = spec.hero ? action.parts.get(spec.hero) ?? action.tool : action.tool;
      const anchor = offset(posOf(node) ?? spec.target, spec.focusOffset);
      action.time = saved;
      pose(action);
      // 兼容层 `focusItemAction`（SceneManager.ts:2509-2516）：玩家侧才推特写，Boss 保持桌面机位
      if (actor === 'player') host.focus(toWorld(action, anchor), actor, item);
      action.round = round;
      action.level = level;
    },
    cancel() {
      const action = active;
      if (!action) return;
      active = null;
      releaseCloseup(action);
      host.restHands(true);
      disposeRoot(action.root);
      host.rest();
    },
    /** 兼容层 `removeStaleRemnants`（515-524）：换层、换回合或手铐加成失效时清残留 */
    sync(pausedNext: boolean, round: number, level: number, cuffed: (actor: ActorId) => boolean) {
      paused = pausedNext;
      for (let i = remnants.length - 1; i >= 0; i -= 1) {
        const remnant = remnants[i]!;
        if (remnant.level !== level || remnant.round !== round || !cuffed(remnant.actor)) {
          disposeRoot(remnant.root);
          remnants.splice(i, 1);
        }
      }
    },
    update(delta: number) {
      const action = active;
      if (!action || paused) return;
      const timings = action.injection ? syringeTiming : ITEM_ACTION_SPECS[action.item].timings;
      // Start the full reading interval on the first sharp frame, even after a slow frame.
      const nextTime = action.time + delta;
      action.time = action.magnifier && action.actor === 'player' && !action.committed && nextTime >= timings.commit - 1e-9
        ? timings.commit : Math.min(timings.end,nextTime);
      if (action.saw) action.saw.update(action.time);
      else if (action.magnifier) action.magnifier.update(action.time);
      else if (action.injection) action.injection.update(action.time);
      else pose(action);
      if (!action.contact && action.time >= timings.contact) {
        action.contact = true;
        host.contact(action.item);
      }
      if (!action.committed && action.time >= timings.commit) {
        action.committed = true;
        host.commit(action.item);
      }
      if (action.time >= timings.end) this.finish(action);
    },
    finish(action: Action) {
      active = null;
      releaseCloseup(action);
      // 兼容层 `finish`（757-784）：只有手铐要留在被铐住的腕上
      if (ITEM_ACTION_SPECS[action.item].remnant === 'cuffs') {
        remnants.push({ root: action.root, actor: action.actor, round: action.round, level: action.level });
      } else {
        disposeRoot(action.root);
      }
      host.commit(action.item);
      host.rest();
      host.restHands(true);
    },
    dispose() {
      this.cancel();
      for (const remnant of remnants.splice(0)) disposeRoot(remnant.root);
      for (const texture of textures.splice(0)) assets.release(texture).unwrap();
      kit.dispose();
    },
  };
}

/** 按节点名在子树里找实体（兼容层 `prop.getObjectByName`）。 */
function findByName(world: World, root: EntityHandle, name: string): EntityHandle | null {
  for (const entity of world.iterDescendants(root)) {
    const label = world.get(entity, Name);
    if (label.ok && label.value.value === name) return entity;
  }
  return null;
}

export { TABLE_TOP as ACTION_TABLE_TOP };
