import type { BossItemPose } from './boss-arms.ts';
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

// Inventory models and the dealer rig share a single, pausable presentation clock.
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

export type ItemOutcome = {
  next?: {item:ItemId; model:EntityHandle; from:Vector};
  discarded?: Chamber;
  debt?: 'gain' | 'loss';
};

const originZ=(actor:ActorId)=>actor==='player'?ROOT_Z:-2.24;
function localPoint(actor:ActorId,point:Vector):Mutable {
  const sign=actor==='player'?1:-1;
  return [point[0]*sign,point[1]-TABLE_TOP,(point[2]-originZ(actor))*sign];
}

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
  flip?(time:number):void;
  bossFocus?(point:Vector,item:ItemId,landing?:boolean):void;
  beginSaw: BeginSaw;
  syringeCue(id: SyringeCue): void;
  actionHands(active: boolean): void;
  lensEffect: LensEffect;
  reducedMotion(): boolean;
}

interface Action {
  outcome: ItemOutcome;
  reading: Chamber|null;
  kit: ReturnType<typeof propKit>;
  texture?: ReturnType<typeof paintedTexture>;
  pose?: BossItemPose;
  unlock?: number;
  followed?:boolean;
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
  let active: Action | null = null;
  const remnants:Action[]=[];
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
    return [local[0] * sign, local[1] + TABLE_TOP, local[2] * sign + originZ(action.actor)];
  };

  const disposeRoot = (root: EntityHandle) => {
    for (const entity of [...world.iterDescendants(root)].reverse()) world.despawn(entity).unwrap();
    world.despawn(root).unwrap();
  };

  const release = (action:Action) => {
    for(const entity of action.parts.values()) effectMaterials.delete(entity);
    action.kit.dispose();
    if(action.texture) assets.release(action.texture).unwrap();
    disposeRoot(action.root);
  };

  function dealer(action:Action,grip:Vector,support:Vector) {
    const {item,time:t}=action;
    const {start,end,release}=ITEM_ACTION_SPECS[item].timings;
    const reach=span(t,.04,start)*(1-span(t,release,end));
    const brace=span(t,.22,start+.15)*(1-span(t,release-.14,end-.12));
    action.pose={grip:toWorld(action,grip),support:toWorld(action,support),
      reach,brace,lean:(action.level===2?.18:.36)*span(t,0,start)*(1-span(t,release,end))};
  }
  function followSpecial(action:Action){
    if(action.actor!=='boss') return;
    const p=posOf(action.tool)??action.from;
    if(action.item==='magnifier'){
      dealer(action,offset(p,[.07,-.04,.075]),offset(p,[-.19,-.035,-.035]));
    }else{
      dealer(action,offset(p,[.16,.135,.03]),[-.23,.145,.12]);
    }
  }

  /** 兼容层 `setup`（474-532）：按道具补分项部件。 */
  const setup = (action: Action) => {
    const { item, root, parts, target, kit } = action;
    const add = (name: string, entity: EntityHandle) => {
      parts.set(name, entity);
      return entity;
    };
    const metal = (hex: number, metallic: number, roughness: number) => kit.material(Materials.standard({
      baseColor: [...linearColor(hex), 1], metallic, roughness,
    }));
    if(item==='gloves' && action.outcome.next){
      const {model,from}=action.outcome.next;
      world.set(model,ChildOf,{parent:root}).unwrap();
      setPos(model,localPoint(action.actor,from));
      add('catch',model);
      const strand=kit.mesh(ITEM_PART_GEOMETRY.shadow().unwrap());
      const shade=metal(0x190f17,.12,.87);
      for(let i=0;i<5;i++) add('strand'+i,kit.spawn(root,strand,shade,{}));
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
      const echo=add('ejected',kit.group(root,{}));
      const color=action.outcome.discarded==='live'?0xcb3826:0x5987c3;
      kit.spawn(echo,kit.mesh(ITEM_PART_GEOMETRY.echo().unwrap()),metal(color,.2,.4),{});
      kit.spawn(echo,kit.mesh(ITEM_PART_GEOMETRY.rim().unwrap()),metal(0xc69b59,.4,.4),{pos:[0,-.071,0]});
      // 兼容层 ItemActions.ts:307-314：护盾脉冲环
      const pulseMaterial = kit.material(Materials.standard({
        baseColor: [...linearColor(color), 0.8], metallic: 0, roughness: 1,
        emissive: linearColor(color), emissiveIntensity: 1,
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
    if (item === 'handcuffs' && action.actor==='player') {
      // 兼容层 ItemActions.ts:354-363：被铐住的手腕（对手的肤色）+ 袖筒
      const wrist = kit.group(root, { pos: offset(target, [0, 0, .13]), quat: euler(0, Math.PI, 0) });
      kit.spawn(wrist, kit.mesh(ITEM_PART_GEOMETRY.wristSleeve().unwrap()),
        // 兼容层按层换袖筒颜色：第二层的对手穿更深的一档
        metal(action.level===1?0x2c2522:0x34302b, 0, 1), { pos: [0, 0, 0.25], quat: euler(Math.PI / 2, 0, 0) });
      add('targetWrist', wrist);
    }
    if (item === 'iou') {
      // 兼容层 ItemActions.ts:364-394：借据纸 + 印章 + 签名 + 钢笔 / 印章工具
      hide(action.tool, true);
      const sheet = paper(kit, assets, root, '借 据\n\n血债记于此局\n\n立据人：', 0.42, 0.55);
      action.texture=sheet.texture;
      const sheetRoot = kit.group(root, {});
      world.set(sheet.entity, ChildOf, { parent: sheetRoot }).unwrap();
      add('paper', sheetRoot);
      const sealColor=action.outcome.debt==='gain'?0xd3a653:0x98211b;
      const stamp = kit.spawn(root, kit.mesh(ITEM_PART_GEOMETRY.iouStamp().unwrap()),
        metal(sealColor, 0, 1), { quat: euler(-Math.PI / 2, 0, 0), scale: [0.65, 1, 1] });
      hide(stamp, true);
      add('sealWave',kit.spawn(root,kit.mesh(ITEM_PART_GEOMETRY.shieldPulse().unwrap()),
        kit.material(Materials.unlit([...linearColor(sealColor),1])),{quat:euler(-Math.PI/2,0,0)}));
      add('stamp', stamp);
      const signature = kit.group(sheetRoot, { pos: [-0.055, 0.002, 0.13], scale: [0.01, 1, 1] });
      const ink = kit.material(Materials.standard({
        baseColor: [...linearColor(0x531b17), 1], metallic: 0, roughness: 1,
      }));
      const stroke = (make: () => ReturnType<typeof ITEM_PART_GEOMETRY.signatureStrokeLong>, pos: Vector, roll: number) => kit.spawn(signature,
        kit.mesh(make().unwrap()), ink,
        { pos, quat: euler(-Math.PI / 2, 0, roll) });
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
      const load=span(t,.36,1.08)*(1-Math.pow(clamp01((t-1.255)/.225),2.72));
      const recoil=span(t,1.49,1.61)*(1-span(t,1.61,1.83));
      const center=mix(action.from,target,take);
      center[0]+=.116*load+.024*recoil;
      center[1]+=.385*load+.082*recoil;
      center[2]+=.085*load;
      setPos(tool,center);
      setQuat(tool,euler(Math.PI+.86*load+.09*recoil,-.23,-Math.PI/2,'YXZ'));
      gripOffset[2]=-.139;
      const flash = parts.get('impact');
      if (flash) {
        const burst = span(t, 1.474, 1.503) * (1 - span(t, 1.54, 1.68));
        hide(flash, !(burst > 0.01));
        setPos(flash, offset(target, [.04, -.082, -.17]));
        setScale(flash, 0.7 + span(t, 1.48, 1.68) * 4.8);
        setOpacity(flash, burst * 0.75);
      }
    } else if(item==='gloves' && action.outcome.next){
      const point=localPoint(action.actor,action.outcome.next.from);
      const hand=mix(action.from,target,take);
      const cast=span(t,.48,1.05), pull=span(t,1.1,1.84);
      const tip=mix(hand,offset(point,[0,.09,0]),cast*(1-pull));
      tip[1]+=.31*Math.sin(Math.PI*cast*(1-pull));
      setPos(tool,tip);
      setQuat(tool,euler(.25*cast,-.45*cast,.29*pull));
      setScale(tool,Math.max(.001,.84*(1-out)));
      const caught=parts.get('catch')!;
      setPos(caught,mix(point,offset(tip,[0,-.09,0]),span(t,1.02,1.12)));
      setScale(caught,1-.23*pull);
      let prev=hand;
      for(let i=0;i<5;i++){
        const end=(i+1)/5, next=mix(hand,tip,end);
        next[1]+=.115*Math.sin(end*Math.PI)*cast*(1-pull);
        const [x,y,z]=mix(prev,next,.5),dx=next[0]-prev[0],dy=next[1]-prev[1],dz=next[2]-prev[2];
        const node=parts.get('strand'+i)!;
        const len=Math.hypot(dx,dy,dz);
        hide(node,len<.004);
        world.set(node,Transform,{pos:[x,y,z],quat:euler(Math.atan2(Math.hypot(dx,dz),dy),Math.atan2(dx,dz),0,'YXZ'),
          scale:[1.4-i*.16,Math.max(.001,len+.01),1.4-i*.16]}).unwrap();
        prev=next;
      }
    } else if (item === 'handcuffs') {
      // 兼容层 ItemActions.ts:600-605：翻腕扣合，CuffB 收拢
      const base = posOf(toolEntity);
      setQuat(toolEntity, euler(Math.PI / 2 * span(t, 0.7, 1.4),
        0, Math.sin((t - 1.65) * 9) * 0.025 * span(t, 1.65, 1.9) * (1 - span(t, 2.2, 2.6))));
      const cuff = findByName(world, toolEntity, 'CuffB');
      if (cuff) setQuat(cuff, euler(0, 0, (1 - span(t, 1.3, 1.53)) * 1.2
        + .09*Math.sin(44*(t-1.53))*span(t,1.53,1.55)*(1-span(t,1.55,1.86))));
      const tug=.074*span(t,1.64,1.8)*(1-span(t,1.8,2.1));
      if(action.actor==='boss'){
        const cast=span(t,.7,1.45);
        const p=mix(base??target,localPoint('boss',[.34,1.054,2.13]),cast);
        p[1]+=.44*Math.sin(cast*Math.PI)+.26*take*(1-cast)+tug;
        setPos(tool,p);
      }else{
        const wrist=parts.get('targetWrist')!;
        setPos(wrist,offset(target,[0,tug,.13-.36*(1-span(t,.13,.8))]));
        if(base) setPos(tool,offset(base,[0,tug+.1*(1-span(t,.6,1.5)),0]));
      }
    } else if (item === 'aegis') {
      // 兼容层 ItemActions.ts:606-620：举起 → 绷紧 → 脉冲环外扩 → 收到桌角
      const raise = span(t, 0.55, 1.35);
      const brace = Math.sin(span(t, 1.35, 1.75) * Math.PI) * 0.035;
      const raised: Mutable = [0, 0.08 + raise * 0.38 + brace, 0.3 - raise * 0.08];
      setPos(toolEntity, t < timings.start ? mix(action.from, [0, 0.08, 0.3], take) : raised);
      setQuat(toolEntity, euler(-0.12 * raise, 0, Math.sin(t * 2.2) * 0.025 * raise));
      const pos: Vector = posOf(toolEntity) ?? raised;
      setPos(toolEntity, mix(pos, [-0.78, 0.02, -0.2], out));
      const echo=parts.get('ejected')!;
      const arc=clamp01((t-1.7)/.63), bounce=clamp01((t-2.33)/.24);
      hide(echo,t<1.7);
      setPos(echo,[-.02-.4*arc-.09*bounce,.66*(1-arc)+.045+.91*arc*(1-arc)+.25*bounce*(1-bounce),
        .22-.27*arc-.052*bounce]);
      setQuat(echo,euler(0,.35*arc,Math.PI*(2.5*arc+.045*Math.sin(bounce*Math.PI))));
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
      const sheetPos=mix(action.from,target,take);
      sheetPos[1]=Math.max(sheetPos[1],target[1])+.17*Math.sin(Math.PI*take);
      sheetPos[2]-=span(t,2.47,2.94)*.09;
      const wave=parts.get('sealWave')!;
      const pulse=span(t,2.1,2.82);
      hide(wave,t<2.1 || t>=2.82);
      setPos(wave,offset(sheetPos,[.04,.008,.12]));
      setScale(wave,action.outcome.debt==='gain'?.36+1.37*pulse:1.72-1.37*pulse);
      setPos(sheet, sheetPos);
      const sign = span(t, 1.05, 1.55);
      const signed = span(t, 1.15, 1.7);
      const lift = span(t, 1.8, 2.15);
      const press = span(t, 1.9, 2.08) * (1 - span(t, 2.2, 2.45));
      hide(signature, !(signed > 0.01));
      world.set(signature, Transform, { scale: [Math.max(0.01, signed), 1, 1] }).unwrap();
      if (t < 1.82) {
        const penPos = offset(sheetPos, [-.055+sign*.104,.004+.12*(1-span(t,.74,1.05))+.11*lift,.13+.013*Math.sin(sign*Math.PI*4)]);
        setPos(toolEntity, penPos);
        hide(pen, out >= 0.8);
        setPos(pen, penPos);
        setQuat(pen, euler(0.35, 0, -0.5 + Math.sin(t * 18) * 0.06 * sign * (1 - lift)));
        hide(stampTool, true);
      } else {
        const stampPos = offset(sheetPos, [0.04, 0.002 + (1 - press) * 0.15, 0.12]);
        hide(pen, true);
        hide(stampTool, out >= 0.8);
        setPos(toolEntity, stampPos);
        setPos(stampTool, stampPos);
        setQuat(stampTool, euler(0, 0, Math.sin(t * 10) * 0.025 * (1 - press)));
      }
      const stamp = parts.get('stamp');
      if (stamp) {
        hide(stamp, !(t >= 2.08));
        setPos(stamp, offset(sheetPos, [0.04, 0.004, 0.12]));
        const pop = Math.max(0.01, span(t, 2.08, 2.19));
        world.set(stamp, Transform, { scale: [0.65 * pop, pop, 1] }).unwrap();
      }
    }

    // 兼容层 ItemActions.ts:730-739：多数道具用完收到桌角
    const used: Vector = [-0.75, 0.035, -0.13];
    if (!['aegis', 'handcuffs', 'iou', 'gloves'].includes(item)) {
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
    let grip=offset(toolLocal,gripOffset);
    switch(item){
      case 'gloves':
        grip=mix(action.from,target,take);
        support=offset(grip,[-.22,-.04,.06]);
        break;
      case 'sedative':
        support=[-.23,.36,-.02];
        grip=offset(toolLocal,[.12,.032,.01]);
        break;
      case 'hammer':
        support=offset(target,[-.3,.018,.14]);
        break;
      case 'iou':
        grip=offset(toolLocal,[.035,.068,.011]);
        break;
      case 'handcuffs':
        if(action.actor==='boss'){
          const cast=span(t,.54,.79)*(1-span(t,.84,1.55));
          grip=offset(target,[.135,.24+.11*cast,-.17*cast]);
          support=offset(target,[-.145,.2,.08]);
        }else{
          grip=offset(toolLocal,[.129,.048,.036]);
          support=offset(target,[-.135,.045,.02]);
        }
        break;
      case 'aegis':
        grip=offset(toolLocal,[.046,.058,.024]);
        support=offset(toolLocal,[-.128,.221,.024]);
        break;
    }
    if(action.actor==='boss') dealer(action,grip,support);
    else host.handMotion(item,toWorld(action,grip),toWorld(action,support),take*(1-out));
  };

  const releaseCloseup = (action: Action) => {
    if(action.item==='hammer') host.flip?.(0);
    if(action.actor==='player' && !action.saw && !action.injection && !action.magnifier)
      host.handMotion(action.item,REST_R,REST_L,0);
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
    get bossPose(){return active?.pose;},
    get pendingRecovery() {
      const id=active?.outcome.next?.item??active?.item;
      return (id==='sedative'||id==='iou') && (!!active?.outcome.next || !active?.committed);
    },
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
      outcome:ItemOutcome={},
    ) {
      this.cancel();
      const root = world.spawn(
        { component: ChildOf, data: { parent } },
        {
          component: Transform,
          data: {
            pos: [0, TABLE_TOP, originZ(actor)],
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
      const from=localPoint(actor,fromWorld);
      const target:Vector=item==='handcuffs' && actor==='boss' ? [.16,.16,-.17]
        :item==='iou' && actor==='boss' ? [0,spec.target[1],.06] : spec.target;
      const action: Action = {
        item, actor, root, tool:model, from, target, outcome, reading, kit:propKit(world,assets),
        time: 0, contact: false, committed: false, round, level,
        parts: new Map(), moving: [],
      };
      active = action;
      if(actor==='boss') host.bossFocus?.(toWorld(action,[0,.41,0]),item);
      if (item === 'saw') {
        action.saw=host.beginSaw(root,model,from,actor);
        if (actor==='player') {
          host.actionHands(true);
          host.focus(toWorld(action,sawFocus),actor,item);
        }
        action.saw.update(0);
        followSpecial(action);
        return;
      }
      if (item === 'magnifier') {
        action.magnifier=magnifierAction(world,assets,root,model,from,actor,reading,host.lensEffect,host.reducedMotion);
        if (actor==='player') {
          host.actionHands(true);
          host.focus(toWorld(action,lensCenter),actor,item);
        }
        action.magnifier.update(0);
        followSpecial(action);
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
      if(actor==='player') host.restHands(false);
      pose(action);
      if(actor==='player'){
        const point:Vector=item==='hammer'?[.04,.29,-.075]
          :item==='aegis'?[-.105,.43,.12]
          :item==='gloves'&&outcome.next?mix(target,localPoint(actor,outcome.next.from),.5)
          :target;
        host.focus(toWorld(action,point),actor,item);
      }
    },
    cancel() {
      const action = active;
      if (!action) return;
      active = null;
      releaseCloseup(action);
      if(action.actor==='player') host.restHands(true);
      release(action);
      host.rest();
    },
    /** 兼容层 `removeStaleRemnants`（515-524）：换层、换回合或手铐加成失效时清残留 */
    sync(pausedNext: boolean, round: number, level: number, cuffed: (actor: ActorId) => boolean) {
      paused = pausedNext;
      for (let i = remnants.length - 1; i >= 0; i -= 1) {
        const remnant = remnants[i]!;
        if(remnant.level === level && remnant.round === round){
          if(!cuffed(remnant.actor)) remnant.unlock??=0;
        }else{
          release(remnant);
          remnants.splice(i, 1);
        }
      }
    },
    update(delta: number) {
      const action = active;
      if(paused) return;
      for(let i=remnants.length-1;i>=0;i--){
        const r=remnants[i]!;
        if(r.unlock===undefined) continue;
        r.unlock+=delta;
        const open=span(r.unlock,0,.24);
        const cuff=findByName(world,r.tool,'CuffB');
        if(cuff) setQuat(cuff,euler(0,0,1.17*open));
        const fade=span(r.unlock,.19,.52);
        setScale(r.root,Math.max(.001,1-fade));
        const anchor=r.actor==='boss'?[.34,1.054,2.13] as const:toWorld(r,r.target);
        setPos(r.root,mix([0,TABLE_TOP,originZ(r.actor)],anchor,fade));
        if(fade>=1){
          release(r);
          remnants.splice(i,1);
        }
      }
      if(!action) return;
      const timings = action.injection ? syringeTiming : ITEM_ACTION_SPECS[action.item].timings;
      // Start the full reading interval on the first sharp frame, even after a slow frame.
      const nextTime = action.time + delta;
      action.time = action.magnifier && action.actor === 'player' && !action.committed && nextTime >= timings.commit - 1e-9
        ? timings.commit : Math.min(timings.end,nextTime);
      if (action.saw) action.saw.update(action.time);
      else if (action.magnifier) action.magnifier.update(action.time);
      else if (action.injection) action.injection.update(action.time);
      else pose(action);
      if(action.saw||action.magnifier) followSpecial(action);
      if(action.item==='hammer' && action.time>=1.6) host.flip?.(action.time);
      if(action.item==='handcuffs' && action.actor==='boss' && !action.contact && action.time>=.74 && !action.followed){
        action.followed=true;
        host.bossFocus?.([.34,1.055,2.13],action.item,true);
      }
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
        remnants.push(action);
      } else {
        const next=action.outcome.next;
        if(next){
          const from=toWorld(action,posOf(next.model)??action.target);
          world.set(next.model,ChildOf,{parent}).unwrap();
          release(action);
          this.start(action.actor,next.item,next.model,from,action.round,action.level,action.reading,
            {discarded:action.outcome.discarded,debt:action.outcome.debt});
          return;
        }
        release(action);
      }
      host.rest();
      if(action.actor==='player') host.restHands(true);
    },
    dispose() {
      this.cancel();
      for (const remnant of remnants.splice(0)) release(remnant);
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
