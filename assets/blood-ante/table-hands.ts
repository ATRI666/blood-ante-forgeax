import { ITEM_ACTION_SPECS } from './item-action-config.ts';
import type { ItemId } from './original/game/GameEngine.ts';
import type { AssetRegistry } from '@forgeax/engine/assets-runtime';
import type { EntityHandle, World } from '@forgeax/engine/ecs';
import { MeshFilter, Visibility, VisibilityStateValue } from '@forgeax/engine/render';
import { Name, Transform, worldDespawnScene } from '@forgeax/engine/scene';
import { flatRotation } from './table-buttons.ts';
import { propKit, subtreeBounds } from './table-props.ts';

type Vector = readonly [number, number, number];
type Mutable = [number, number, number];

/** 兼容层 SceneManager.ts:293 的 TABLE_TOP；移植侧牌桌顶面同高 */
const TABLE_TOP = 0.98;
/** 兼容层 buildIntroHands:3021：按整手包围盒最长边归一化到真实手长 */
const HAND_LENGTH = 0.218;
/** 兼容层 buildIntroHands:3023 / resetIntroHandsPose:3087 的静止位 */
const REST_X = 0.43;
const REST_Y = TABLE_TOP + 0.022;
const REST_Z = 2.05;
/** 兼容层 setIntroHandsGrip:3048-3052 中弹后扒住桌沿 */
const GRIP_X = 0.42;
const GRIP_Y = TABLE_TOP + 0.09;
const GRIP_Z = 2.66;
/** 兼容层 tweenIntroHandsRest:3076 跨雕花桌沿时的抬升 */
const LIFT = 0.05;

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

/** 兼容层 buildIntroHands:3023 / resetIntroHandsPose:3087 */
export function introHandRest(side: number): Vector {
  return [side < 0 ? -REST_X : REST_X, REST_Y, REST_Z];
}

/** 兼容层 setIntroHandsGrip:3048-3052 */
export function introHandGrip(side: number): Vector {
  return [side < 0 ? -GRIP_X : GRIP_X, GRIP_Y, GRIP_Z];
}

/**
 * 兼容层 tweenIntroHandsRest:3072-3076。
 * x / y / z 的插值都用 easeOutCubic(t)，y 另加 sin(t·π)·0.05 抬过桌沿。
 */
export function introHandSlide(from: Vector, to: Vector, t: number): Vector {
  const eased = easeOutCubic(t);
  return [
    from[0] + (to[0] - from[0]) * eased,
    from[1] + (to[1] - from[1]) * eased + Math.sin(t * Math.PI) * LIFT,
    from[2] + (to[2] - from[2]) * eased,
  ];
}

/**
 * 第一人称前景双手（兼容层 buildIntroHands / setIntroHandsGrip / tweenIntroHandsRest /
 * resetIntroHandsPose，以及 ItemActions 的 restHands 开关）。
 *
 * 右手用原模、左手镜像；腕部朝向玩家，指尖伸向桌面。挂载在牌桌根下，走廊阶段随整桌隐藏。
 */
export function tableIntroHands(
  world: World,
  assets: AssetRegistry,
  parent: EntityHandle,
  spawnHand: (parent: EntityHandle) => EntityHandle,
) {
  const kit = propKit(world, assets);
  const models: EntityHandle[] = [];
  const hands: {
    entity: EntityHandle;
    side: number;
    pos: Mutable;
    quat: ReturnType<typeof flatRotation>;
    scale: Mutable;
  }[] = [];
  let generation = 0;
  let slide: { generation: number; elapsed: number; duration: number; from: Vector[] } | null = null;
  let visible = true;
  let reach=0;

  /**
   * 引擎 `set` 不会新增组件：导入的 GLB 节点与未隐藏的 group 都没有 `Visibility`，
   * 缺组件时先补上再写状态（与 corridor-motion.ts 同一做法）。
   */
  const setHidden = (entity: EntityHandle, hidden: boolean) => {
    const state = hidden ? VisibilityStateValue.hidden : VisibilityStateValue.inherited;
    if (!world.get(entity, Visibility).ok) {
      world.addComponent(entity, { component: Visibility, data: { state } }).unwrap();
      return;
    }
    world.set(entity, Visibility, { state }).unwrap();
  };

  const write = () => {
    for (const hand of hands) {
      world.set(hand.entity, Transform, { pos: hand.pos, quat: hand.quat, scale: hand.scale }).unwrap();
    }
  };

  for (const side of [-1, 1] as const) {
    const entity = kit.group(parent, {});
    const model = spawnHand(entity);
    models.push(model);
    const bounds = subtreeBounds(world, assets, model);
    if (!bounds) throw new Error('Missing intro hand bounds');
    const longest = Math.max(1e-6, bounds[3]! - bounds[0]!, bounds[4]! - bounds[1]!, bounds[5]! - bounds[2]!);
    const fit = HAND_LENGTH / longest;
    // 兼容层 buildIntroHands:3029：桌沿远景不需要掌纹 / 静脉曲线，只保留皮肤与 5 枚指甲
    for (const child of world.iterDescendants(model)) {
      const name = world.get(child, Name);
      if (!name.ok || !/^SM_PlayerHand_(Crease|PalmLine|Vein)/.test(name.value.value)) continue;
      // 兼容层只隐藏网格节点（`child instanceof THREE.Mesh`），这里同样只认带 MeshFilter 的节点
      if (!world.get(child, MeshFilter).ok) continue;
      setHidden(child, true);
    }
    const rest = introHandRest(side);
    hands.push({
      entity,
      side,
      pos: [rest[0], rest[1], rest[2]],
      // 兼容层 buildIntroHands:3024
      quat: flatRotation(0, side * 0.08),
      scale: [fit * side, fit, fit],
    });
  }
  write();

  return {
    /** 兼容层 setIntroHandsGrip：作废在途滑回，双手扒住桌沿 */
    grip() {
      generation += 1;
      slide = null;
      for (const hand of hands) {
        const grip = introHandGrip(hand.side);
        hand.pos = [grip[0], grip[1], grip[2]];
      }
      write();
    },
    /** 兼容层 tweenIntroHandsRest(duration)：坐起过程中双手从桌沿滑回桌面原位 */
    rest(duration: number) {
      generation += 1;
      slide = {
        generation,
        elapsed: 0,
        duration,
        from: hands.map((hand) => [hand.pos[0], hand.pos[1], hand.pos[2]] as Vector),
      };
    },
    /**
     * 兼容层 `ItemActions.pose` 的双手跟随：右手握在道具的 `grip.offset` 上，
     * 左手托在 `support.offset` 上；`reach` 是 0→1 的到位进度（起手 × 未收尾）。
     * 位置是世界坐标（动作根已抬到桌面），双手仍挂在牌桌根下。
     */
    handleItem(item:ItemId,grip:Vector,support:Vector,reach:number){
      const spec=ITEM_ACTION_SPECS[item];
      if(reach<=0){
        // 动作未起手或已收尾：双手回到静止位，不打断在途滑回
        for(const hand of hands){
          const rest=introHandRest(hand.side);
          hand.pos=[rest[0],rest[1],rest[2]];
          hand.quat=flatRotation(0,hand.side*.08);
          world.set(hand.entity,Transform,{pos:hand.pos,quat:hand.quat,scale:hand.scale}).unwrap();
        }
        return;
      }
      for(const hand of hands){
        const right=hand.side>0;
        const point=right?grip:support;
        const rot=right?spec.rightRotation:spec.leftRotation;
        const rest=introHandRest(hand.side);
        const at=rest.map((v,i)=>v+(point[i]!-v)*reach) as Mutable;
        world.set(hand.entity,Transform,{pos:at,
          quat:flatRotation(rot[0]*reach,hand.side*.08*(1-reach)+rot[1]*reach)}).unwrap();
      }
    },
    reach(){reach=.001},
    reset() {
      reach=0;
      generation += 1;
      slide = null;
      for (const hand of hands) {
        const rest = introHandRest(hand.side);
        hand.pos = [rest[0], rest[1], rest[2]];
      }
      write();
    },
    /** 兼容层 ItemActions restHands(visible)：道具演出期间收起前景双手 */
    setVisible(next: boolean) {
      if (next === visible) return;
      visible = next;
      for (const hand of hands) setHidden(hand.entity, !next);
    },
    update(dt: number) {
      if(reach){
        reach=Math.min(1,reach+dt/2.1);
        const k=easeOutCubic(reach);
        const hand=hands[1]!;
        world.set(hand.entity,Transform,{pos:[.43-.32*k,REST_Y+.67*k,REST_Z-.83*k],quat:flatRotation(-.95*k,.08+.34*k)}).unwrap();
        return;
      }
      const active = slide;
      if (!active || active.generation !== generation) return;
      active.elapsed += dt;
      const t = active.duration > 0 ? Math.min(1, active.elapsed / active.duration) : 1;
      for (let i = 0; i < hands.length; i += 1) {
        const hand = hands[i]!;
        const moved = introHandSlide(active.from[i]!, introHandRest(hand.side), t);
        hand.pos = [moved[0], moved[1], moved[2]];
      }
      write();
      if (t >= 1) slide = null;
    },
    dispose() {
      for (const model of models) worldDespawnScene(world, model).unwrap();
      kit.dispose();
    },
  };
}
