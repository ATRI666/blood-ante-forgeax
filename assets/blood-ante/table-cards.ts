import { type EntityHandle, type World } from '@forgeax/engine/ecs';
import { PointLight } from '@forgeax/engine/render';
import { ChildOf, Name, Transform } from '@forgeax/engine/scene';
import type { ActorId, CardRank, GameSnapshot, TrumpId } from './original/game/GameEngine.ts';

export type CardModel = `Card${CardRank}` | `PlayerHole${CardRank}` | 'BossHole';
export type CardSpawner = (model: CardModel, parent: EntityHandle) => EntityHandle;
type Vector = readonly [number, number, number];

interface Entry {
  readonly anchor: EntityHandle;
  root: EntityHandle;
  id: string;
  model: CardModel;
  position: Vector;
  angle: number;
  pitch: number;
  move: { time: number; from: Vector; to: Vector; fromAngle: number; toAngle: number };
  dealTime: number | null;
  flipTime: number | null;
  flipStart: number;
  flipSpan: number;
  swap?: boolean;
}

export const cardModels = [
  ...Array.from({ length: 11 }, (_, rank) => `Card${rank + 1}` as CardModel),
  ...Array.from({ length: 11 }, (_, rank) => `PlayerHole${rank + 1}` as CardModel),
  'BossHole',
] as readonly CardModel[];

/**
 * 对齐兼容层 `src/scene/SceneManager.ts`：
 * - `DECK_POS`（380）、`MAX_VISIBLE_CARDS`（381）、`buildDeckPile`（5592-5612）
 * - `syncCards`（6162-6200）、`spawnCard` / `spawnHoleCard`（6218-6297）
 * - `animateDeal`（6307-6344）、`cardSlot`（6346-6358）、`layoutHand`（6360-6378）
 * - `setCardFaceUp`（6203-6215）、`updateCards`（4473-4486）
 */
export const TABLE_TOP = 0.98;
export const CARD_T = 0.012;
const CARD_REST_Y = TABLE_TOP + CARD_T / 2 + 0.006;
export const CARD_FACE_Y = CARD_REST_Y + CARD_T / 2;
export const CARD_GAP = 0.0015;
export const DECK_POS: Vector = [2.55, TABLE_TOP + 0.06, 0.16];
export const MAX_VISIBLE_CARDS = 8;
export const DECK_PILE_COUNT = 12;
const DEAL_FLIP_SECONDS = 0.3;
const STATE_FLIP_SECONDS = 0.36;

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeInOut = (t: number) => t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
const lerp = (from: number, to: number, t: number) => from + (to - from) * t;
const mix = (from: Vector, to: Vector, t: number): Vector => [
  lerp(from[0], to[0], t), lerp(from[1], to[1], t), lerp(from[2], to[2], t),
];

/** 兼容层 `syncCards:6166`：`hand.visible.slice(0, MAX_VISIBLE_CARDS)`，超出部分不上桌。 */
export function visibleCardCount(total: number) {
  return Math.max(0, Math.min(total, MAX_VISIBLE_CARDS));
}

/** 兼容层 `spawnCard:6278-6279`：牌从牌堆上方 0.12 起飞，逐张再抬高 0.004。 */
export function dealOrigin(index: number): Vector {
  return [DECK_POS[0], DECK_POS[1] + 0.12 + index * 0.004, DECK_POS[2]];
}

/** 兼容层 `cardSlot:6346-6358`：第四张起整手向左让位，避开道具格左缘 x≈0.51。 */
export function cardSlot(actor: ActorId, index: number, count: number) {
  const offset = (index - (count - 1) / 2) * 0.335;
  const handShift = Math.max(0, ((count - 1) * 0.335) / 2 + 0.15 - 0.45);
  return {
    pos: [offset - handShift, CARD_REST_Y, actor === 'player' ? 0.9 : -0.98] as const,
    angle: offset * -0.14 + (actor === 'boss' ? Math.PI : 0),
  };
}

export type CardSyncAction = 'spawn' | 'keep' | 'swap' | 'flip';

/**
 * 兼容层 `syncCards:6171-6191`：只有新下标才发牌；同下标换了牌只换牌面，
 * 牌面朝向变了才补一次 `setCardFaceUp` 翻转（0.36 秒），不重新从牌堆飞入。
 */
export function cardSyncAction(
  previous: { readonly id: string; readonly model: CardModel } | null,
  next: { readonly id: string; readonly model: CardModel },
): CardSyncAction {
  if (!previous) return 'spawn';
  if (previous.model === next.model) return 'keep';
  return previous.model.startsWith('Card') === next.model.startsWith('Card') ? 'swap' : 'flip';
}

/** 兼容层 `buildDeckPile:5606`：第 i 张叠高 `i * (CARD_T + 0.0015)`。 */
export function deckPileHeight(index: number) {
  return index * (CARD_T + CARD_GAP);
}

/** 兼容层 `updateCards:4482-4485`：牌堆顶牌随场景时钟做 ±0.02 的慢摆。 */
export function deckTopYaw(elapsed: number) {
  return Math.sin(elapsed * 0.6) * 0.02;
}

function rotation(yaw: number, pitch: number) {
  const sy = Math.sin(yaw / 2);
  const cy = Math.cos(yaw / 2);
  const sx = Math.sin(pitch / 2);
  const cx = Math.cos(pitch / 2);
  return [cy * sx, sy * cx, -sy * sx, cy * cx] as const;
}

/**
 * 原始牌堆：12 张牌背叠在 `DECK_POS`，发牌与桌面王牌都从这里起飞。
 * 牌体复用已导入的 `BossHole`（包围盒 `0.3 × 0.012 × 0.42`，上下两面都是牌背）。
 * 兼容层的 `castShadow` / `receiveShadow` 在引擎 `MeshRenderer` 上没有对应字段。
 */
export function tableDeckPile(world: World, parent: EntityHandle, spawnModel: CardSpawner) {
  const root = world.spawn(
    { component: Name, data: { value: 'DeckPile' } },
    { component: ChildOf, data: { parent } },
    { component: Transform, data: { pos: DECK_POS } },
  ).unwrap();
  const anchors: EntityHandle[] = [];
  const models: EntityHandle[] = [];
  for (let index = 0; index < DECK_PILE_COUNT; index += 1) {
    // 兼容层用 `Math.random()` 给每张一个 ±0.06 的随机偏角，纯外观，不进牌序。
    const anchor = world.spawn(
      { component: ChildOf, data: { parent: root } },
      {
        component: Transform,
        data: { pos: [0, deckPileHeight(index), 0], quat: rotation((Math.random() - 0.5) * 0.12, 0) },
      },
    ).unwrap();
    anchors.push(anchor);
    models.push(spawnModel('BossHole', anchor));
  }
  const top = anchors[anchors.length - 1]!;
  let clock = 0;
  return {
    update(delta: number) {
      clock += delta;
      world.set(top, Transform, { quat: rotation(deckTopYaw(clock), 0) }).unwrap();
    },
    dispose() {
      for (const model of models) world.despawn(model).unwrap();
      for (const anchor of anchors) world.despawn(anchor).unwrap();
      world.despawn(root).unwrap();
    },
  };
}

export function tableCards(world: World, parent: EntityHandle, spawnModel: CardSpawner) {
  const cards: Record<ActorId, Map<number, Entry>> = { player: new Map(), boss: new Map() };
  let paused = false;
  const returning = new Map<Entry, {from:Vector; time:number; pitch:number; glow?:EntityHandle}>();
  let recalled: ActorId | undefined;
  const remove = (entry: Entry) => {
    world.despawn(entry.root).unwrap();
    world.despawn(entry.anchor).unwrap();
  };
  const write = (entry: Entry, scale = 1) => {
    world.set(entry.anchor, Transform, { pos: entry.position, quat: rotation(entry.angle, entry.pitch), scale: [scale, scale, scale] }).unwrap();
  };
  return {
    get busy() {
      if (returning.size) return true;
      for (const hand of [cards.player, cards.boss]) for (const e of hand.values()) {
        if (e.dealTime !== null || e.flipTime !== null || e.move.time < .35) return true;
      }
      return false;
    },
    trump(actor: ActorId, trump: TrumpId) {
      if (trump === 'return') recalled = actor;
      if (trump === 'remove') recalled = actor === 'player' ? 'boss' : 'player';
    },
    sync(state: GameSnapshot) {
      paused = state.paused;
      // Snapshot both sides before replacing either mesh. A returned card can
      // occupy the same slot as an exchanged card on the opposite side.
      const origins=new Map([...cards.player.values(),...cards.boss.values()].map(e=>[e.id,{pos:e.position,angle:e.angle}]));
      for (const who of ['player', 'boss'] as const) {
        const { hand, visibleHand } = state[who];
        const entries = cards[who];
        const count = visibleCardCount(hand.cards.length);
        if (who === recalled) {
          recalled = undefined;
          // With only two cards the last visible card is the first one. Reindex
          // the survivor instead of incorrectly flying the hidden card away.
          for (const [index, entry] of [...entries]) {
            if (hand.cards.some(card => card.id === entry.id)) continue;
            const glow = world.spawn(
              {component:ChildOf,data:{parent:entry.anchor}},
              {component:Transform,data:{pos:[0,.17,0]}},
              {component:PointLight,data:{color:[1,.32,.12],intensity:0,range:.46}},
            ).unwrap();
            returning.set(entry,{from:entry.position,time:-.24,pitch:entry.pitch,glow});
            entries.delete(index);
            for (let i = index + 1; entries.has(i); i++) {
              entries.set(i-1,entries.get(i)!);
              entries.delete(i);
            }
            break;
          }
        }
        // 立即腾出逻辑槽位，旧实体单独收回，不能覆盖下一手。
        for (const [index, entry] of entries) {
          if (index < count) continue;
          returning.set(entry, {from:entry.position,time:-.025 * index,pitch:entry.pitch});
          entries.delete(index);
        }
        for (let index = 0; index < count; index += 1) {
          const card = hand.cards[index];
          if (!card) continue;
          const hidden = visibleHand.visible[index] === null;
          const model: CardModel = hidden ? (who === 'player' ? `PlayerHole${card.rank}` : 'BossHole') : `Card${card.rank}`;
          const { pos, angle } = cardSlot(who, index, count);
          const existing = entries.get(index);
          const action = cardSyncAction(
            existing ? { id: existing.id, model: existing.model } : null,
            { id: card.id, model },
          );
          if (action === 'spawn' || !existing) {
            const origin = dealOrigin(index);
            const fromAngle = (index - (count - 1) / 2) * -0.047;
            const anchor = world.spawn(
              { component: Name, data: { value: `${who} card ${index + 1}` } },
              { component: ChildOf, data: { parent } },
              { component: Transform, data: { pos: origin, quat: rotation(fromAngle, Math.PI), scale: [0.65, 0.65, 0.65] } },
            ).unwrap();
            try {
              entries.set(index, {
                anchor, root: spawnModel(model, anchor), id: card.id, model,
                position: origin, pitch: Math.PI, angle: fromAngle,
                move: { time: 0, from: origin, to: pos, fromAngle, toAngle: angle },
                dealTime: -index * 0.04, flipTime: null, flipStart: Math.PI, flipSpan: DEAL_FLIP_SECONDS,
              });
            } catch (error) {
              world.despawn(anchor).unwrap();
              throw error;
            }
            continue;
          }
          existing.id = card.id;
          if (action !== 'keep') {
            // 换牌 / 暗牌翻转：原地换牌面，不重新发牌。
            const oldRoot = existing.root;
            existing.root = spawnModel(model, existing.anchor);
            existing.model = model;
            world.despawn(oldRoot).unwrap();
            if (action === 'swap' && existing.dealTime === null) {
              const source=origins.get(card.id);
              existing.move = {time:0,from:source?.pos??existing.position,to:pos,fromAngle:source?.angle??existing.angle,toAngle:angle};
              existing.swap = true;
            }
            if (action === 'flip') {
              existing.flipStart = existing.pitch;
              existing.flipTime = 0;
              existing.flipSpan = STATE_FLIP_SECONDS;
            }
          }
          if (existing.move.to[0] !== pos[0] || existing.move.toAngle !== angle) {
            if (existing.dealTime === null) {
              existing.move = { time: 0, from: existing.position, to: pos, fromAngle: existing.angle, toAngle: angle };
            } else {
              existing.move.to = pos;
              existing.move.toAngle = angle;
            }
          }
        }
      }
    },
    update(delta: number) {
      if (paused) return;
      for (const [entry,flight] of returning) {
        flight.time += delta;
        if (flight.glow) {
          if (flight.time < 0) {
            const pulse = Math.sin(Math.PI * (1 + flight.time / .24));
            world.set(flight.glow,PointLight,{intensity:.22*pulse}).unwrap();
            write(entry,1+.12*pulse);
            continue;
          }
          world.despawn(flight.glow).unwrap();
          flight.glow = undefined;
        }
        const t = easeInOut(clamp(flight.time/.34));
        if (t >= 1) {
          remove(entry);
          returning.delete(entry);
          continue;
        }
        const [x,y,z] = mix(flight.from,dealOrigin(0),t);
        entry.position = [x,y+.26*Math.sin(Math.PI*t),z];
        entry.pitch = lerp(flight.pitch,Math.PI,t);
        write(entry,lerp(1,.65,t));
      }
      for (const entries of Object.values(cards)) {
        for (const entry of entries.values()) {
          const { move } = entry;
          if (entry.dealTime !== null) {
            entry.dealTime += delta;
            const t = easeOut(clamp(entry.dealTime / 0.52));
            const [x, y, z] = mix(move.from, move.to, t);
            entry.position = [x, y + Math.sin(t * Math.PI) * 0.5, z];
            if (t === 1) {
              entry.angle = move.toAngle;
              entry.dealTime = null;
              move.time = 0.35;
              // 兼容层 `animateDeal:6331`：底牌从发牌起保持背面朝上，不参与翻开。
              if (entry.model.startsWith('Card')) {
                entry.flipStart = entry.pitch;
                entry.flipTime = -0.06;
                entry.flipSpan = DEAL_FLIP_SECONDS;
              }
            }
            write(entry, lerp(0.65, 1, t));
            continue;
          }
          const moving = move.time < 0.35;
          const flipping = entry.flipTime !== null;
          if (moving) {
            move.time += delta;
            const t = easeOut(clamp(move.time / 0.35));
            entry.position = mix(move.from, move.to, t);
            if (entry.swap) {
              const [x,y,z] = entry.position;
              entry.position = [x,y+(move.to[2]>0?.24:.095)*Math.sin(Math.PI*t),z];
              if (t===1) entry.swap=false;
            }
            entry.angle = lerp(move.fromAngle, move.toAngle, t);
          }
          if (entry.flipTime !== null) {
            entry.flipTime += delta;
            const t = easeInOut(clamp(entry.flipTime / entry.flipSpan));
            entry.pitch = lerp(entry.flipStart, entry.model.startsWith('Card') ? 0 : Math.PI, t);
            if (t === 1) entry.flipTime = null;
          }
          if (moving || flipping) write(entry);
        }
      }
    },
    dispose() {
      for (const [entry,flight] of returning) {
        if (flight.glow) world.despawn(flight.glow).unwrap();
        remove(entry);
      }
      returning.clear();
      for (const entries of Object.values(cards)) {
        for (const entry of entries.values()) remove(entry);
        entries.clear();
      }
    },
  };
}
