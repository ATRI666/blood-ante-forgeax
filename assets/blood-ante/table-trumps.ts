import type { AssetRegistry } from '@forgeax/engine/assets-runtime';
import type { EntityHandle, World } from '@forgeax/engine/ecs';
import { cardFragment, reliefPlane } from './table-voxel.ts';
import { glyphRuns, paintGlyph, rim } from './trump-voxel.ts';
import { Materials, MeshFilter, MeshRenderer } from '@forgeax/engine/render';
import { ChildOf, Name, Transform } from '@forgeax/engine/scene';
import { TRUMP_CATALOG, type ActorId, type GameSnapshot, type TrumpId } from './original/game/GameEngine.ts';
import { flatRotation, paintedTexture } from './table-buttons.ts';
import { propKit } from './table-props.ts';

/**
 * 台面活跃王牌（血注驻场牌）：玩家或 Boss 打出目标王牌后，实体牌从原始牌堆飞到血注驻场区；
 * 被覆盖、被销毁或回合结束时立即回收（兼容层 `syncTrumps` 不播回收动画）。
 *
 * 对齐兼容层 `src/scene/SceneManager.ts`：
 * - `syncTrumps`（6020-6049）：只同步 `snapshot.tableTrumps`，键 `trump-${actor}-table-${index}`；
 *   不在目标集合里的条目当场移除。
 * - `spawnTrumpCard`（6051-6102）：起点 `DECK_POS`、0.34 秒、逐张 0.035 秒错峰、
 *   抛物线抬高 0.22、缩放 0.65 → 1.05、朝向直接取目标角。
 * - `trumpSlot`（6120-6140）：`BLOOD_ANTE_SLOT`（`itemActionConfig.ts:189`），Boss 侧 z 取反并转身。
 * - `layoutTrump`（6142-6160）：飞行中的牌不重排；其余在位置或朝向偏离时用 0.28 秒归位。
 * - `drawTrumpFace`（`TextureFactory.ts:167-230`）：256×358 牌面。
 */
type Vector = readonly [number, number, number];

export const TABLE_TOP = 0.98;
export const CARD_T = 0.012;
export const DECK_POS: Vector = [2.55, TABLE_TOP + 0.06, 0.16];
export const BLOOD_ANTE_SLOT = { x: -0.565, z: 1.34, angle: -0.14 } as const;
export const TRUMP_DEAL_SECONDS = 0.34;
export const TRUMP_DEAL_STAGGER = 0.035;
export const TRUMP_LAYOUT_SECONDS = 0.28;
export const TRUMP_START_SCALE = 0.65;
export const TRUMP_TABLE_SCALE = 1.05;
const TRUMP_ARC = 0.22;
const FACE_W = 256;
const FACE_H = 358;

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const lerp = (from: number, to: number, t: number) => from + (to - from) * t;

export function trumpKey(actor: ActorId, index: number) {
  return `trump-${actor}-table-${index}`;
}

export function trumpSlot(actor: ActorId) {
  const boss = actor !== 'player';
  return {
    pos: [BLOOD_ANTE_SLOT.x, TABLE_TOP + CARD_T / 2 + 0.02, boss ? -BLOOD_ANTE_SLOT.z : BLOOD_ANTE_SLOT.z] as Vector,
    angle: boss ? Math.PI - BLOOD_ANTE_SLOT.angle : BLOOD_ANTE_SLOT.angle,
  };
}

/** 兼容层 `spawnTrumpCard:6082-6100` 的飞行姿态；`progress` 为负时停在牌堆上等错峰。 */
export function trumpDealPose(progress: number, from: Vector, to: Vector, angle: number) {
  const eased = easeOutCubic(clamp(progress));
  return {
    pos: [lerp(from[0], to[0], eased), lerp(from[1], to[1], eased) + Math.sin(eased * Math.PI) * TRUMP_ARC, lerp(from[2], to[2], eased)] as Vector,
    scale: TRUMP_START_SCALE + (TRUMP_TABLE_SCALE - TRUMP_START_SCALE) * eased,
    angle,
  };
}

/** 兼容层 `layoutTrump:6145`：位置平方距离 < 0.0001 且朝向差 < 0.01 时不重排。 */
export function trumpNeedsRelayout(current: Vector, currentAngle: number, target: { readonly pos: Vector; readonly angle: number }) {
  const dx = current[0] - target.pos[0];
  const dy = current[1] - target.pos[1];
  const dz = current[2] - target.pos[2];
  return dx * dx + dy * dy + dz * dz >= 0.0001 || Math.abs(currentAngle - target.angle) >= 0.01;
}

export function wantedTrumpKeys(tableTrumps: GameSnapshot['tableTrumps']) {
  const wanted = new Set<string>();
  for (const actor of ['player', 'boss'] as const) {
    tableTrumps[actor].forEach((trump, index) => {
      if (trump) wanted.add(trumpKey(actor, index));
    });
  }
  return wanted;
}

type Random = () => number;

function mulberry32(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function noise(ctx: OffscreenCanvasRenderingContext2D, w: number, h: number, rnd: Random, count: number) {
  for (let i = 0; i < count; i += 1) {
    const alpha = 0.015 + rnd() * 0.05;
    ctx.fillStyle = rnd() > 0.5 ? `rgba(255,240,215,${alpha})` : `rgba(0,0,0,${alpha * 1.6})`;
    ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 1.6, 1 + rnd() * 1.6);
  }
}

function scratches(ctx: OffscreenCanvasRenderingContext2D, rnd: Random, w: number, h: number, count: number) {
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i += 1) {
    const x = rnd() * w;
    const y = rnd() * h;
    const len = 8 + rnd() * 46;
    const angle = rnd() * Math.PI;
    ctx.strokeStyle = `rgba(226,208,180,${0.03 + rnd() * 0.07})`;
    ctx.lineWidth = 0.5 + rnd() * 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
    ctx.stroke();
  }
}

function fitFontSize(
  ctx: OffscreenCanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  baseSize: number,
  minSize: number,
  font: (size: number) => string,
) {
  for (let size = baseSize; size > minSize; size -= 1) {
    ctx.font = font(size);
    if (ctx.measureText(text).width <= maxWidth) return size;
  }
  ctx.font = font(minSize);
  return minSize;
}

/** 兼容层 `TextureFactory.ts:167-230` 的王牌牌面，保留原始排版，中央符号使用体素轮廓。 */
export function drawTrumpFace(ctx: OffscreenCanvasRenderingContext2D, trump: TrumpId) {
  const w = FACE_W;
  const h = FACE_H;
  const definition = TRUMP_CATALOG[trump];
  const base = ctx.createLinearGradient(0, 0, w, h);
  base.addColorStop(0, '#241913');
  base.addColorStop(0.5, '#3a2118');
  base.addColorStop(1, '#160e0b');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  noise(ctx, w, h, mulberry32(trump.length * 971 + trump.charCodeAt(0)), 1800);

  ctx.strokeStyle = 'rgba(211,170,92,0.9)';
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 10, w - 20, h - 20);
  ctx.strokeStyle = 'rgba(211,170,92,0.32)';
  ctx.lineWidth = 1;
  ctx.strokeRect(17, 17, w - 34, h - 34);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  paintGlyph(ctx, definition.glyph);

  const safeWidth = w - 52;
  const nameSize = fitFontSize(
    ctx,
    definition.name,
    safeWidth,
    32,
    20,
    (size) => `700 ${size}px "Microsoft YaHei", sans-serif`,
  );
  ctx.font = `700 ${nameSize}px "Microsoft YaHei", sans-serif`;
  ctx.fillStyle = '#d9c08f';
  ctx.fillText(definition.name, w / 2, h * 0.735);
  const enSize = fitFontSize(
    ctx,
    definition.enName,
    safeWidth,
    14,
    9,
    (size) => `${size}px Georgia, "Times New Roman", serif`,
  );
  ctx.font = `${enSize}px Georgia, "Times New Roman", serif`;
  ctx.fillStyle = 'rgba(205,185,143,0.58)';
  ctx.fillText(definition.enName, w / 2, h * 0.805);
  ctx.font = '700 12px Georgia, serif';
  ctx.fillStyle = 'rgba(205,185,143,0.42)';
  ctx.fillText('TRUMP', w / 2, h * 0.878);

  scratches(ctx, mulberry32(trump.length * 313), w, h, 26);
  const shade = ctx.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, h * 0.72);
  shade.addColorStop(0, 'rgba(0,0,0,0)');
  shade.addColorStop(1, 'rgba(0,0,0,0.58)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);
}

interface Entry {
  readonly key: string;
  readonly actor: ActorId;
  readonly index: number;
  readonly anchor: EntityHandle;
  readonly body: EntityHandle;
  readonly face: EntityHandle;
  trump: TrumpId;
  position: Vector;
  angle: number;
  scale: number;
  /** 飞行中（含错峰等待）；兼容层 `dealingTrumps` */
  dealing: boolean;
  time: number;
  move: { time: number; from: Vector; to: Vector; fromAngle: number; toAngle: number } | null;
}

// Multiset difference preserves duplicate cards and ignores hand reordering.
export function gainedTrumps(before: readonly TrumpId[], after: readonly TrumpId[]) {
  const pool = [...before];
  return after.filter(id => {
    const index = pool.indexOf(id);
    if (index < 0) return true;
    pool.splice(index,1);
    return false;
  });
}

export function trumpDeckPoint(actor:ActorId, aspect:number):Vector {
  const narrow = aspect < 1.2;
  return [narrow ? -.55 : -1.28,1.1,(actor==='player'?1:-1)*(narrow?1.48:1.82)];
}

export type TrumpCardSpawner = (parent: EntityHandle) => EntityHandle;

export function tableTrumps(world: World, assets: AssetRegistry, parent: EntityHandle, spawnCard: TrumpCardSpawner) {
  const kit = propKit(world, assets);
  const planes = new Map<TrumpId, ReturnType<typeof kit.mesh>>();
  const faceMesh = (id:TrumpId) => {
    let handle=planes.get(id);
    if(!handle){
      handle=kit.mesh(reliefPlane(.30,.42,FACE_W,FACE_H,[
        ...rim(FACE_W,FACE_H,9,2),...glyphRuns(TRUMP_CATALOG[id].glyph)
      ]).unwrap());
      planes.set(id,handle);
    }
    return handle;
  };
  const materials = new Map<TrumpId, ReturnType<typeof kit.material>>();
  const textures: ReturnType<typeof paintedTexture>[] = [];
  const entries = new Map<string, Entry>();

  const material = (trump: TrumpId) => {
    const cached = materials.get(trump);
    if (cached) return cached;
    const texture = paintedTexture(assets, FACE_W, FACE_H, (ctx) => drawTrumpFace(ctx, trump));
    textures.push(texture);
    // 兼容层牌面材质：roughness 0.66、metalness 0.04，不加自发光。
    const mat = kit.material(Materials.standard({
      baseColor: [1, 1, 1, 1], baseColorTexture: texture, metallic: 0.04, roughness: 0.66,
    }));
    materials.set(trump, mat);
    return mat;
  };

  const write = (entry: Entry) => {
    world.set(entry.anchor, Transform, {
      pos: entry.position,
      quat: flatRotation(0, entry.angle),
      scale: [entry.scale, entry.scale, entry.scale],
    }).unwrap();
  };

  const spawn = (actor: ActorId, index: number, trump: TrumpId): Entry => {
    const anchor = world.spawn(
      { component: Name, data: { value: trumpKey(actor, index) } },
      { component: ChildOf, data: { parent } },
      { component: Transform, data: { pos: DECK_POS, quat: flatRotation(0, trumpSlot(actor).angle), scale: [TRUMP_START_SCALE, TRUMP_START_SCALE, TRUMP_START_SCALE] } },
    ).unwrap();
    const body = spawnCard(anchor);
    // Dynamic faces must not also be registered for propKit.dispose().
    const face = world.spawn(
      {component:ChildOf,data:{parent:anchor}},
      {component:Transform,data:{pos:[0,.0075,0],quat:flatRotation(-Math.PI/2,0)}},
      {component:MeshFilter,data:{assetHandle:faceMesh(trump)}},
      {component:MeshRenderer,data:{materials:[material(trump)]}},
    ).unwrap();
    return {
      key: trumpKey(actor, index), actor, index, anchor, body, face, trump,
      position: DECK_POS, angle: trumpSlot(actor).angle, scale: TRUMP_START_SCALE,
      dealing: true, time: -index * TRUMP_DEAL_STAGGER, move: null,
    };
  };

  const despawn = (entry: Entry) => {
    world.despawn(entry.face).unwrap();
    world.despawn(entry.body).unwrap();
    world.despawn(entry.anchor).unwrap();
  };

  type Flight = {anchor:EntityHandle; remove:()=>void; from:Vector; to:Vector; time:number; yaw:number; shrink:boolean; fragment?:number};
  const flights = new Set<Flight>();
  const hands: Record<ActorId,readonly TrumpId[]> = {player:[],boss:[]};
  const pieces: ReturnType<typeof kit.mesh>[] = [];
  function shatter(entry: Entry) {
    const [x,y,z] = entry.position;
    const mat = material(entry.trump);
    for (let i=0; i<12; i++) {
      const col=i%3, row=Math.floor(i/3);
      const mesh=pieces[i] ??= kit.mesh(cardFragment(col,row).unwrap());
      const dx=(col-1)*.1, dz=(row-1.5)*.105;
      const c=Math.cos(entry.angle), s=Math.sin(entry.angle);
      const u=c*dx+s*dz, v=-s*dx+c*dz;
      const anchor = world.spawn(
        {component:ChildOf,data:{parent}},
        {component:Transform,data:{pos:[x+u,y+.01,z+v],quat:flatRotation(-Math.PI/2,entry.angle)}},
        {component:MeshFilter,data:{assetHandle:mesh}},
        {component:MeshRenderer,data:{materials:[mat]}},
      ).unwrap();
      flights.add({anchor,remove:()=>world.despawn(anchor).unwrap(),
        from:[x+u,y+.01,z+v],to:[x+u*3.4,y+.01,z+v*3.4],
        time:0,yaw:entry.angle,shrink:true,fragment:i});
    }
    despawn(entry);
  }
  function retire(entry:Entry) {
    flights.add({anchor:entry.anchor,remove:()=>despawn(entry),from:entry.position,to:DECK_POS,
      time:0,yaw:entry.angle,shrink:true});
  }
  function reset() {
    for (const flight of flights) flight.remove();
    flights.clear();
    for (const entry of entries.values()) despawn(entry);
    entries.clear();
    hands.player = hands.boss = [];
  }
  return {
    reset,
    get busy() {
      if (flights.size) return true;
      for (const entry of entries.values()) if (entry.dealing || entry.move) return true;
      return false;
    },
    play(actor:ActorId, trump:TrumpId, aspect:number) {
      if (trump === 'destroy') {
        const victim = actor === 'boss' ? 'player' : 'boss';
        for (const [key, entry] of entries) if (entry.actor === victim) {
          entries.delete(key);
          shatter(entry);
        }
      }
      // Target cards are already rendered by sync; never spawn a duplicate.
      if (trump==='go24' || trump==='go27') return;
      const entry=spawn(actor,0,trump);
      const from=trumpDeckPoint(actor,aspect);
      entry.position=from;
      write(entry);
      flights.add({anchor:entry.anchor,remove:()=>despawn(entry),from,
        to:[0,1.32,actor==='player'?.24:-.24],time:0,yaw:entry.angle,shrink:true});
    },
    sync(state: GameSnapshot, aspect:number) {
      for (const actor of ['player','boss'] as const) {
        gainedTrumps(hands[actor],state[actor].trumps).forEach((_,index)=>{
          // Only backs travel into a hand, including the opponent's private hand.
          const anchor=world.spawn({component:ChildOf,data:{parent}},
            {component:Transform,data:{pos:DECK_POS,scale:[.65,.65,.65]}}).unwrap();
          const body=spawnCard(anchor);
          flights.add({anchor,remove:()=>{world.despawn(body).unwrap();world.despawn(anchor).unwrap();},
            from:DECK_POS,to:trumpDeckPoint(actor,aspect),time:-index*TRUMP_DEAL_STAGGER,
            yaw:actor==='player'?-.12:Math.PI+.12,shrink:false});
        });
        hands[actor]=[...state[actor].trumps];
      }
      const wanted = wantedTrumpKeys(state.tableTrumps);
      for (const actor of ['player', 'boss'] as const) {
        const table = state.tableTrumps[actor];
        for (let index = 0; index < table.length; index += 1) {
          const trump = table[index];
          if (!trump) continue;
          const key = trumpKey(actor, index);
          let entry = entries.get(key);
          if (!entry) {
            entry = spawn(actor, index, trump);
            entries.set(key, entry);
          } else if (entry.trump !== trump) {
            retire(entry);
            entry = spawn(actor,index,trump);
            entries.set(key,entry);
          }
          if (entry.dealing || entry.move) continue;
          const target = trumpSlot(actor);
          if (trumpNeedsRelayout(entry.position, entry.angle, target)) {
            entry.move = { time: 0, from: entry.position, to: target.pos, fromAngle: entry.angle, toAngle: target.angle };
          }
        }
      }
      for (const [key, entry] of entries) {
        if (wanted.has(key)) continue;
        entries.delete(key);
        retire(entry);
      }
    },
    update(delta: number) {
      for(const flight of flights) {
        flight.time += delta;
        const t = clamp(flight.time/(flight.shrink?.5:TRUMP_DEAL_SECONDS));
        if(t===1) {
          flight.remove();
          flights.delete(flight);
          continue;
        }
        if (flight.fragment !== undefined) {
          const i = flight.fragment, a = flight.from, b = flight.to;
          const height = (.65 + (i*7%5)*.11)*t - 1.1*t*t;
          const scale = clamp((1-t)*2.1);
          world.set(flight.anchor,Transform,{
            pos:[lerp(a[0],b[0],t),a[1]+Math.max(0,height),lerp(a[2],b[2],t)],
            quat:flatRotation(-Math.PI/2 + (i%2?1:-1)*t,flight.yaw+(i%5-2)*t),
            scale:[scale,scale,scale],
          }).unwrap();
          continue;
        }
        const pose=trumpDealPose(t,flight.from,flight.to,flight.yaw);
        const scale=flight.shrink?pose.scale*clamp((1-t)*4):lerp(.65,.82,t);
        world.set(flight.anchor,Transform,{pos:pose.pos,quat:flatRotation(0,pose.angle),scale:[scale,scale,scale]}).unwrap();
      }
      for (const entry of entries.values()) {
        const target = trumpSlot(entry.actor);
        if (entry.dealing) {
          entry.time += delta;
          const progress = entry.time / TRUMP_DEAL_SECONDS;
          const pose = trumpDealPose(progress, DECK_POS, target.pos, target.angle);
          entry.position = pose.pos;
          entry.angle = pose.angle;
          entry.scale = pose.scale;
          write(entry);
          if (progress >= 1) {
            entry.dealing = false;
            entry.position = target.pos;
            entry.angle = target.angle;
            entry.scale = TRUMP_TABLE_SCALE;
            write(entry);
          }
          continue;
        }
        if (!entry.move) continue;
        entry.move.time += delta;
        const t = easeOutCubic(clamp(entry.move.time / TRUMP_LAYOUT_SECONDS));
        entry.position = [
          lerp(entry.move.from[0], entry.move.to[0], t),
          lerp(entry.move.from[1], entry.move.to[1], t),
          lerp(entry.move.from[2], entry.move.to[2], t),
        ];
        entry.angle = lerp(entry.move.fromAngle, entry.move.toAngle, t);
        write(entry);
        if (t === 1) entry.move = null;
      }
    },
    dispose() {
      reset();
      kit.dispose();
      for (const texture of textures) assets.release(texture).unwrap();
    },
  };
}
