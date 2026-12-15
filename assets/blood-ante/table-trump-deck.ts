import type { StackSpawner } from './card-stack.ts';
import type { EntityHandle, World } from '@forgeax/engine/ecs';
import type { AssetRegistry } from '@forgeax/engine/assets-runtime';
import { reliefPlane } from './table-voxel.ts';
import { rim } from './trump-voxel.ts';
import { playerDeckPosition } from './table-layout.ts';
import { Materials, MeshRenderer } from '@forgeax/engine/render';
import { flatRotation, intersects, paintedTexture } from './table-buttons.ts';
import { propKit } from './table-props.ts';
import { quat, ray } from '@forgeax/engine/math';
import { Visibility, VisibilityStateValue } from '@forgeax/engine/render';
import { ChildOf, Transform } from '@forgeax/engine/scene';
import type { ActorId } from './original/game/GameEngine.ts';

/**
 * 原生王牌牌堆：玩家一只，Boss 一只镜像到正对面。
 *
 * 对齐兼容层 `src/scene/SceneManager.ts`：
 * - `buildTrumpDeck` / `buildTrumpDeckStack`（5614-5660）：8 张 `CARD_W × CARD_T × CARD_H`
 *   叠成一摞，第 i 张 `y = i * (CARD_T + 0.0015)`、`rotation.y = (i - 3.5) * 0.006`；
 *   牌堆根 `baseY = TABLE_TOP + 0.02`、`scale = 0.82`、玩家 yaw `-0.12` / Boss yaw `π + 0.12`。
 * - `layoutTrumpDeck`（5704-5710）：宽屏 `x = -1.28`、`z = ±1.82`；窄屏（`aspect < 1.2`）
 *   `x = -0.55`、`z = ±1.48`。
 * - `syncTrumpDeck` / `syncBossTrumpDeck`（5662-5674）：`visible = count > 0`。
 *
 * 牌体用已导入的 `BossHole` 卡牌场景（`original-cards.glb`：包围盒正好是
 * `0.3 × 0.012 × 0.42`，上下两面都是牌背贴图），因此不需要再手搓盒体。
 *
 * 顶牌使用原版中央铭牌和下层牌背。
 * - 兼容层的 `castShadow` / `receiveShadow` 在引擎 `MeshRenderer` 上没有对应字段。
 */

type Quat = readonly [number, number, number, number];

const TABLE_TOP = 0.98;
const CARD_T = 0.012;
const CARD_GAP = 0.0015;
const STACK = 8;
const BASE_Y = TABLE_TOP + 0.02;
const SCALE = 0.82;
const YAW: Readonly<Record<ActorId, number>> = { player: -0.12, boss: Math.PI + 0.12 };

const asQuat = (value: { [index: number]: number | undefined }): Quat => [
  value[0] ?? 0, value[1] ?? 0, value[2] ?? 0, value[3] ?? 1,
];

/** 在给定父实体下实例化一张牌背模型，返回单个网格实体。 */
export type TrumpCardSpawner = (parent: EntityHandle) => EntityHandle;

interface Deck {
  readonly root: EntityHandle;
  readonly top: EntityHandle;
  readonly model: EntityHandle;
  readonly disposeStack: () => void;
}

export function tableTrumpDecks(world: World, assets: AssetRegistry, parent: EntityHandle, spawnCard: TrumpCardSpawner, stack: StackSpawner) {
  const kit = propKit(world, assets);
  const labels = new Map<ActorId, EntityHandle>();
  const plane = kit.mesh(reliefPlane(.30*200/256,.42*126/358,200,126,rim(200,126,0,1.5)).unwrap());
  const materials = new Map<number, ReturnType<typeof kit.material>>();
  const textures: ReturnType<typeof paintedTexture>[] = [];
  const material = (count: number) => {
    const cached = materials.get(count);
    if (cached) return cached;
    const texture = paintedTexture(assets,200,126,ctx=>{
      ctx.translate(-28,-116);
      ctx.fillStyle='#2a1210';
      ctx.fillRect(28,116,200,126);
    ctx.fillStyle = 'rgba(8,5,4,0.76)'
    ctx.fillRect(28, 116, 200, 126)
    ctx.strokeStyle = 'rgba(211,170,92,0.9)'
    ctx.lineWidth = 3
    ctx.strokeRect(28, 116, 200, 126)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#f7d899'
    ctx.font = '700 52px "Microsoft YaHei", sans-serif'
    ctx.fillText('王牌', 128, 153)
    ctx.font = 'bold 62px Arial, sans-serif'
    ctx.fillText(String(count), 128, 209)
    });
    textures.push(texture);
    const mat = kit.material(Materials.standard({baseColor:[1,1,1,1],baseColorTexture:texture,
      metallic:.06,roughness:.74,emissive:[1,1,1],emissiveTexture:texture,emissiveIntensity:.25}));
    materials.set(count,mat);
    return mat;
  };
  let lift=0;
  let playerSize=0;
  const decks = {} as Record<ActorId, Deck>;
  /** 上一次布局用的宽高比；只有跨过 1.2 才重写位置。 */
  let laidOutAspect = Number.NaN;

  for (const actor of ['player', 'boss'] as const) {
    const root = world.spawn(
      { component: ChildOf, data: { parent } },
      { component: Transform, data: {
        pos: [-1.28, BASE_Y, actor === 'player' ? 1.82 : -1.82],
        quat: asQuat(quat.fromEuler(quat.create(), 0, YAW[actor], 0, 'YXZ')),
        scale: [SCALE, SCALE, SCALE],
      } },
      { component: Visibility, data: { state: VisibilityStateValue.hidden } },
    ).unwrap();
    const layers = Array.from({length: STACK}, (_, i) => ({
      y: i * (CARD_T + CARD_GAP), yaw: (i - 3.5) * .006,
    }));
    const last = layers.pop()!;
    const disposeStack = stack(root, layers);
    const top = world.spawn(
      { component: ChildOf, data: { parent: root } },
      { component: Transform, data: {
        pos: [0,last.y,0], quat: asQuat(quat.fromEuler(quat.create(),0,last.yaw,0,'YXZ')),
      } },
    ).unwrap();
    const model = spawnCard(top);
    labels.set(actor,kit.spawn(top,plane,material(1),{pos:[0,.0075,0],quat:flatRotation(-Math.PI/2,0)}));
    decks[actor] = { root, top, model, disposeStack };
  }

  return {
    /** 兼容层 `syncTrumpDeck` / `syncBossTrumpDeck`：count > 0 才可见。 */
    sync(playerCount: number, bossCount: number) {
      playerSize=playerCount;
      const counts: Readonly<Record<ActorId, number>> = { player: playerCount, boss: bossCount };
      for (const actor of ['player', 'boss'] as const) {
        if (counts[actor]>0) world.set(labels.get(actor)!,MeshRenderer,{materials:[material(counts[actor])]}).unwrap();
        world.set(decks[actor].root, Visibility, {
          state: counts[actor] > 0 ? VisibilityStateValue.inherited : VisibilityStateValue.hidden,
        }).unwrap();
      }
    },
    /** 兼容层 `layoutTrumpDeck`（`resize` 时调用）：宽屏 / 窄屏两套位置。 */
    layout(aspect: number) {
      if (aspect === laidOutAspect) return;
      laidOutAspect = aspect;
      const { x, z } = playerDeckPosition(aspect);
      for (const actor of ['player', 'boss'] as const) {
        world.set(decks[actor].root, Transform, {
          pos: [x, BASE_Y, actor === 'player' ? z : -z],
        }).unwrap();
      }
    },
    pick(pointer: ray.Ray) {
      return playerSize>0 && intersects(world,decks.player.root,pointer,.15,.107,.21);
    },
    hover(dt: number, over: boolean) {
      const to = over ? 1 : 0;
      if (Math.abs(to-lift)<.0001 || !Number.isFinite(laidOutAspect)) return;
      lift+=(to-lift)*Math.min(1,dt*14);
      const scale = SCALE+.04*lift, { x, z } = playerDeckPosition(laidOutAspect);
      world.set(decks.player.root,Transform,{pos:[x,BASE_Y+.035*lift,z],scale:[scale,scale,scale]}).unwrap();
    },
    dispose() {
      kit.dispose();
      for (const t of textures) assets.release(t).unwrap();
      for (const actor of ['player', 'boss'] as const) {
        const deck = decks[actor];
        world.despawn(deck.model).unwrap();
        world.despawn(deck.top).unwrap();
        deck.disposeStack();
        world.despawn(deck.root).unwrap();
      }
    },
  };
}
