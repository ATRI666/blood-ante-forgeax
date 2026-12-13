import type { AssetRegistry } from '@forgeax/engine/assets-runtime';
import type { EntityHandle, World } from '@forgeax/engine/ecs';
import { createBoxGeometry, createMergedBoxesGeometry } from './table-voxel.ts';
import { Materials, PointLight, Visibility, VisibilityStateValue } from '@forgeax/engine/render';
import { Transform } from '@forgeax/engine/scene';
import type { ActorId, GameSnapshot, ItemId, ItemGrant } from './original/game/GameEngine.ts';
import { linearColor } from './table-layout.ts';
import { propKit, spawnItemModel, type ItemModel, type ItemModelInstantiate } from './table-props.ts';

/**
 * 原生补给托盘：玩家一只（桌面左前），Boss 一只（桌面左后）。
 *
 * 对齐兼容层 `src/scene/SceneManager.ts`：
 * - `SUPPLY_TRAY`（541-556）：`centerX` -2.26、`playerZ` 0.75 / `bossZ` -0.75、
 *   `halfX` 0.62 / `halfZ` 0.66、`spacing` 0.66、`slotSize` 0.58、
 *   `rimThickness` 0.02 / `rimHeight` 0.05、`travel` 0.42、
 *   `plateLift` 0.024 / `plateThickness` 0.04。
 * - `buildSupplyTrayFor`（6771-6952）：井底板 + 固定围边（长 / 短墙 + 铜压条）+
 *   升降组（托盘板 + 4 个候选格）+ 一盏常驻补光（初始亮度 0）。
 * - `syncSupply` / `syncSupplyTray`（6955-7008）：快照驱动开合。
 * - `openSupplyTray`（7025-7080）：先沉 0.42s（延迟 0.85s，等补给机位到位）→
 *   道具放井底 → 升回 0.64s（延迟 0.1s）；补光 0.6s（延迟 1.15s）到 1.35 / 1.05。
 * - `closeSupplyTray`（7119-7165）：补光 0.4s 归零 → 沉 0.44s（延迟 0.08s）→
 *   撤道具 / 隐藏候选格 → 空盘升回 0.52s（延迟 0.06s）。
 * - `supplySlot` / `layoutSupplySlots`（7326-7348）：候选格按件数居中，两件一排、三件上二下一。
 * - `spawnSupplyItem`（7350-7381）：候选道具挂在升降组里，随盘沉浮，不做原地缩放出现。
 *
 * 已知差异（需截图确认）：
 * - 兼容层的 `supplyPick` / `bossSupplyPick` 分支（`startSupplyPick`，7083-7116）未移植：
 *   引擎侧这两个字段已废弃、恒为 null（`GameEngine.ts:189-194`）。
 * - 发放经独立时钟控制升降，落格交给 tableItemGrid；不改变引擎发放顺序。
 * - 兼容层 `supplyRevealAllowed`（叙事 / 过场层让出画面后才升起）未接线，原生侧恒为允许。
 * - 托盘板的 `EdgesGeometry` + `LineSegments` 描边未移植（引擎无线框渲染组件）。
 * - 兼容层的 `castShadow` / `receiveShadow` 在引擎 `MeshRenderer` 上没有对应字段。
 * - `reducedMotion` 分支未移植。
 */

type Vector = readonly [number, number, number];

const TABLE_TOP = 0.98;

const SUPPLY_TRAY = {
  centerX: -2.26,
  playerZ: 0.75,
  bossZ: -0.75,
  halfX: 0.62,
  halfZ: 0.66,
  spacing: 0.66,
  slotSize: 0.58,
  rimThickness: 0.02,
  rimHeight: 0.05,
  /** 升降行程：装满道具时能完全沉到桌面以下 */
  travel: 0.42,
  /** 托盘板中心相对桌面的高度 */
  plateLift: 0.024,
  plateThickness: 0.04,
} as const;

const SLOT_COUNT = 4;
const DOWN = -SUPPLY_TRAY.travel;

// 开：延迟 0.85s 沉 0.42s → 延迟 0.1s 升 0.64s；补光延迟 1.15s 亮 0.6s
const OPEN_SINK_DELAY = 0.85;
const OPEN_SINK_SECONDS = 0.42;
const OPEN_RISE_DELAY = 0.1;
const OPEN_RISE_SECONDS = 0.64;
const OPEN_LIGHT_DELAY = 1.15;
const OPEN_LIGHT_SECONDS = 0.6;
const OPEN_SINK_START = OPEN_SINK_DELAY;
const OPEN_SINK_END = OPEN_SINK_START + OPEN_SINK_SECONDS;
const OPEN_RISE_START = OPEN_SINK_END + OPEN_RISE_DELAY;
const OPEN_RISE_END = OPEN_RISE_START + OPEN_RISE_SECONDS;

// 关：补光 0.4s 归零 → 延迟 0.08s 沉 0.44s → 延迟 0.06s 空盘升回 0.52s
const CLOSE_LIGHT_SECONDS = 0.4;
const CLOSE_SINK_DELAY = 0.08;
const CLOSE_SINK_SECONDS = 0.44;
const CLOSE_RISE_DELAY = 0.06;
const CLOSE_RISE_SECONDS = 0.52;
const CLOSE_SINK_START = CLOSE_SINK_DELAY;
const CLOSE_SINK_END = CLOSE_SINK_START + CLOSE_SINK_SECONDS;
const CLOSE_RISE_START = CLOSE_SINK_END + CLOSE_RISE_DELAY;
const CLOSE_RISE_END = CLOSE_RISE_START + CLOSE_RISE_SECONDS;

const LIGHT_TARGET: Readonly<Record<ActorId, number>> = { player: 1.35, boss: 1.05 };

/**
 * 兼容层 `cueSupplyTrayRise`（7011-7015）的触发条件：
 * 整组载着道具升回桌面的补间已经开始、本轮开仓尚未报过、且是玩家托盘（Boss 托盘在镜头外，不发声）。
 */
export function supplyRiseCueDue(elapsed: number, actor: ActorId, cued: boolean): boolean {
  return actor === 'player' && !cued && elapsed >= OPEN_RISE_START;
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** 兼容层 `supplySlot`：候选格按件数居中，两件一排、三件上二下一。 */
function slotOffset(index: number, count: number): readonly [number, number] {
  const rows = Math.ceil(count / 2);
  const row = Math.floor(index / 2);
  const column = index % 2;
  const inRow = Math.min(2, count - row * 2);
  const columnOffset = inRow === 1 ? 0 : (column === 0 ? -0.5 : 0.5) * SUPPLY_TRAY.spacing;
  const rowOffset = (row - (rows - 1) / 2) * SUPPLY_TRAY.spacing;
  return [columnOffset, rowOffset];
}

export function grantPose(t:number) {
  const rise=easeOutCubic(clamp01((t-.36)/.55));
  const sink=easeInOutCubic(clamp01((t-1.81)/.5));
  const settle=easeOutCubic(clamp01((t-2.31)/.4));
  return {y:DOWN*(easeInOutCubic(clamp01(t/.3))-rise+sink-settle),light:rise*(1-sink),
    loaded:t>=.3 && t<1.81, transfer:t>=1.81, done:t>=2.71};
}

type Mode = 'closed' | 'opening' | 'open' | 'closing';

interface Tray {
  readonly actor: ActorId;
  readonly lift: EntityHandle;
  readonly slots: EntityHandle;
  readonly slotGroups: EntityHandle[];
  readonly light: EntityHandle;
  mode: Mode;
  elapsed: number;
  fromY: number;
  fromLight: number;
  liftY: number;
  lightIntensity: number;
  order: readonly ItemId[];
  /** 兼容层 `tray.items`：挂在候选格上的道具实例。 */
  items: ItemModel[];
  /** 本轮开仓的候选道具是否已经放进井底。 */
  itemsSpawned: boolean;
  /** 兼容层 `tray.riseCued`：每个开合周期只报一次「载着道具升起」。 */
  riseCued: boolean;
}

export function tableSupplyTrays(
  world: World,
  assets: AssetRegistry,
  parent: EntityHandle,
  instantiate?: ItemModelInstantiate,
) {
  const kit = propKit(world, assets);

  const panelMat = kit.material(Materials.standard({
    baseColor: [...linearColor(0x050302), 1], metallic: 0.18, roughness: 0.97,
    emissive: linearColor(0x020101), emissiveIntensity: 0.3,
  }));
  const wallMat = kit.material(Materials.standard({
    baseColor: [...linearColor(0x14100c), 1], metallic: 0.52, roughness: 0.62,
    emissive: linearColor(0x040302), emissiveIntensity: 0.2,
  }));
  const capMat = kit.material(Materials.standard({
    baseColor: [...linearColor(0x8c652f), 1], metallic: 0.78, roughness: 0.4,
    emissive: linearColor(0x2a1908), emissiveIntensity: 0.25,
  }));
  const slabMat = kit.material(Materials.standard({
    baseColor: [...linearColor(0x18110c), 1], metallic: 0.42, roughness: 0.68,
    emissive: linearColor(0x050302), emissiveIntensity: 0.18,
  }));
  const slotBaseMat = kit.material(Materials.standard({
    baseColor: [...linearColor(0x0d0a08), 1], metallic: 0.3, roughness: 0.9,
    emissive: linearColor(0x030202), emissiveIntensity: 0.2,
  }));
  const slotBarMat = kit.material(Materials.standard({
    baseColor: [...linearColor(0x8c652f), 1], metallic: 0.78, roughness: 0.4,
    emissive: linearColor(0x2a1908), emissiveIntensity: 0.25,
  }));

  const fullX = SUPPLY_TRAY.halfX * 2;
  const fullZ = SUPPLY_TRAY.halfZ * 2;
  const rimX = fullX + SUPPLY_TRAY.rimThickness * 2;
  const rimHalfX = SUPPLY_TRAY.halfX + SUPPLY_TRAY.rimThickness / 2;
  const rimHalfZ = SUPPLY_TRAY.halfZ + SUPPLY_TRAY.rimThickness / 2;
  const slotEdge = SUPPLY_TRAY.slotSize / 2 - 0.006;

  const panelMesh = kit.mesh(createBoxGeometry(fullX - 0.008, 0.004, fullZ - 0.008).unwrap());
  // 静态围边与铜压条各自 4 面合批为 1 个 Mesh（单侧 8 DC -> 2 DC，双侧直减 12 DC）
  const wallRimMesh = kit.mesh(createMergedBoxesGeometry([
    { pos: [0, SUPPLY_TRAY.rimHeight / 2, -rimHalfZ], size: [rimX, SUPPLY_TRAY.rimHeight, SUPPLY_TRAY.rimThickness] },
    { pos: [0, SUPPLY_TRAY.rimHeight / 2, rimHalfZ], size: [rimX, SUPPLY_TRAY.rimHeight, SUPPLY_TRAY.rimThickness] },
    { pos: [-rimHalfX, SUPPLY_TRAY.rimHeight / 2, 0], size: [SUPPLY_TRAY.rimThickness, SUPPLY_TRAY.rimHeight, fullZ] },
    { pos: [rimHalfX, SUPPLY_TRAY.rimHeight / 2, 0], size: [SUPPLY_TRAY.rimThickness, SUPPLY_TRAY.rimHeight, fullZ] },
  ]).unwrap());
  const capRimMesh = kit.mesh(createMergedBoxesGeometry([
    { pos: [0, SUPPLY_TRAY.rimHeight + 0.004, -rimHalfZ], size: [rimX, 0.012, SUPPLY_TRAY.rimThickness + 0.008] },
    { pos: [0, SUPPLY_TRAY.rimHeight + 0.004, rimHalfZ], size: [rimX, 0.012, SUPPLY_TRAY.rimThickness + 0.008] },
    { pos: [-rimHalfX, SUPPLY_TRAY.rimHeight + 0.004, 0], size: [SUPPLY_TRAY.rimThickness + 0.008, 0.012, fullZ] },
    { pos: [rimHalfX, SUPPLY_TRAY.rimHeight + 0.004, 0], size: [SUPPLY_TRAY.rimThickness + 0.008, 0.012, fullZ] },
  ]).unwrap());
  const slabMesh = kit.mesh(
    createBoxGeometry(fullX, SUPPLY_TRAY.plateThickness, fullZ).unwrap(),
  );
  const slotBaseMesh = kit.mesh(
    createBoxGeometry(SUPPLY_TRAY.slotSize, 0.004, SUPPLY_TRAY.slotSize).unwrap(),
  );
  // 候选格 4 条铜边合批为 1 个 Mesh（8 格共 32 DC -> 8 DC，直减 24 DC）
  const slotFrameMesh = kit.mesh(createMergedBoxesGeometry([
    { pos: [0, 0.006, -slotEdge], size: [SUPPLY_TRAY.slotSize, 0.008, 0.012] },
    { pos: [0, 0.006, slotEdge], size: [SUPPLY_TRAY.slotSize, 0.008, 0.012] },
    { pos: [-slotEdge, 0.006, 0], size: [0.012, 0.008, SUPPLY_TRAY.slotSize] },
    { pos: [slotEdge, 0.006, 0], size: [0.012, 0.008, SUPPLY_TRAY.slotSize] },
  ]).unwrap());

  const build = (actor: ActorId): Tray => {
    const centerZ = actor === 'player' ? SUPPLY_TRAY.playerZ : SUPPLY_TRAY.bossZ;
    const root = kit.group(parent, { pos: [SUPPLY_TRAY.centerX, TABLE_TOP, centerZ] });

    // 井底：格子沉下去后露出的暗色底板
    kit.spawn(root, panelMesh, panelMat, { pos: [0, 0.002, 0] });

    // 固定围边：不随格子升降，给凹陷一个明确的井口（已合批）
    kit.spawn(root, wallRimMesh, wallMat, {});
    kit.spawn(root, capRimMesh, capMat, {});

    // 升降组：托盘板 + 四个候选格一起沉浮
    const lift = kit.group(root, {});
    kit.spawn(lift, slabMesh, slabMat, { pos: [0, SUPPLY_TRAY.plateLift, 0] });

    const slots = kit.group(lift, { pos: [0, SUPPLY_TRAY.plateLift + SUPPLY_TRAY.plateThickness / 2, 0] }, true);
    const slotGroups: EntityHandle[] = [];
    for (let index = 0; index < SLOT_COUNT; index += 1) {
      const slot = kit.group(slots, {}, true);
      kit.spawn(slot, slotBaseMesh, slotBaseMat, { pos: [0, 0.002, 0] });
      kit.spawn(slot, slotFrameMesh, slotBarMat, {});
      slotGroups.push(slot);
    }

    // 运行期不增删灯光：两块托盘各一盏补光，初始化建好，只在补给期间调亮度
    const light = kit.light(parent, [SUPPLY_TRAY.centerX, TABLE_TOP + 0.78, centerZ], 0xffc083, 0, 2.6);

    return {
      actor, lift, slots, slotGroups, light,
      mode: 'closed', elapsed: 0, fromY: 0, fromLight: 0,
      liftY: 0, lightIntensity: 0, order: [],
      items: [], itemsSpawned: false, riseCued: false,
    };
  };

  const trays: Readonly<Record<ActorId, Tray>> = { player: build('player'), boss: build('boss') };
  /** 玩家托盘开始升起的那一帧置位，由场景取走并发托盘音 */
  let riseCuePending = false;

  /** 兼容层 `clearTrayItems`：道具已经沉到桌面以下才撤掉，不会凭空消失。 */
  const clearItems = (tray: Tray) => {
    for (const item of tray.items) item.dispose();
    tray.items = [];
    tray.itemsSpawned = false;
  };

  /** 兼容层 `spawnSupplyItem`：道具放进井底候选格，随升降组一起沉浮。 */
  const spawnItems = (tray: Tray) => {
    tray.itemsSpawned = true;
    if (!instantiate) return;
    tray.order.forEach((item, index) => {
      const slot = tray.slotGroups[index];
      if (!slot) return;
      const model = spawnItemModel(world, assets, instantiate, item, tray.actor, slot);
      // 候选格已经坐在托盘板面上，道具只需再抬 0.006（兼容层 `supplySlot` 的 y）
      world.set(model.group, Transform, { pos: [0, 0.006, 0] }).unwrap();
      tray.items.push(model);
    });
  };

  const setVisibility = (entity: EntityHandle, visible: boolean) => {
    world.set(entity, Visibility, {
      state: visible ? VisibilityStateValue.inherited : VisibilityStateValue.hidden,
    }).unwrap();
  };

  /** 兼容层 `layoutSupplySlots`：只显示前 count 格，并按件数居中。 */
  const layoutSlots = (tray: Tray, count: number) => {
    setVisibility(tray.slots, true);
    tray.slotGroups.forEach((slot, index) => {
      const shown = index < count;
      setVisibility(slot, shown);
      if (!shown) return;
      const [x, z] = slotOffset(index, count);
      world.set(slot, Transform, { pos: [x, 0, z] as Vector }).unwrap();
    });
  };

  const write = (tray: Tray, y: number, light: number) => {
    tray.liftY = y;
    tray.lightIntensity = light;
    world.set(tray.lift, Transform, { pos: [0, y, 0] }).unwrap();
    world.set(tray.light, PointLight, { intensity: light }).unwrap();
  };

  const apply = (tray: Tray) => {
    const t = tray.elapsed;
    if (tray.mode === 'opening') {
      let y: number;
      if (t < OPEN_SINK_START) y = tray.fromY;
      else if (t < OPEN_SINK_END) {
        y = tray.fromY + (DOWN - tray.fromY) * easeInOutCubic((t - OPEN_SINK_START) / OPEN_SINK_SECONDS);
      } else if (t < OPEN_RISE_START) y = DOWN;
      else if (t < OPEN_RISE_END) {
        y = DOWN + (0 - DOWN) * easeOutCubic((t - OPEN_RISE_START) / OPEN_RISE_SECONDS);
      } else {
        y = 0;
        tray.mode = 'open';
      }
      // 兼容层 `openSupplyTray`：沉到位后把道具放进井底，再整组载着道具升回桌面
      if (t >= OPEN_SINK_END && !tray.itemsSpawned) spawnItems(tray);
      // 兼容层 `cueSupplyTrayRise`：升回桌面的第一帧报一次；Boss 托盘在镜头外，不发声
      if (supplyRiseCueDue(t, tray.actor, tray.riseCued)) {
        tray.riseCued = true;
        riseCuePending = true;
      }
      const light = t < OPEN_LIGHT_DELAY
        ? tray.fromLight
        : tray.fromLight
          + (LIGHT_TARGET[tray.actor] - tray.fromLight)
            * easeOutCubic(clamp01((t - OPEN_LIGHT_DELAY) / OPEN_LIGHT_SECONDS));
      write(tray, y, light);
      return;
    }
    if (tray.mode === 'closing') {
      const light = tray.fromLight * (1 - easeOutCubic(clamp01(t / CLOSE_LIGHT_SECONDS)));
      let y: number;
      if (t < CLOSE_SINK_START) {
        y = tray.fromY;
      } else if (t < CLOSE_SINK_END) {
        y = tray.fromY + (DOWN - tray.fromY) * easeInOutCubic((t - CLOSE_SINK_START) / CLOSE_SINK_SECONDS);
      } else if (t < CLOSE_RISE_START) {
        y = DOWN;
        // 道具已经沉到桌面以下才撤掉：不会在台面上凭空消失
        setVisibility(tray.slots, false);
      } else if (t < CLOSE_RISE_END) {
        y = DOWN + (0 - DOWN) * easeOutCubic((t - CLOSE_RISE_START) / CLOSE_RISE_SECONDS);
        setVisibility(tray.slots, false);
      } else {
        y = 0;
        setVisibility(tray.slots, false);
        tray.mode = 'closed';
        tray.order = [];
      }
      // 兼容层 `closeSupplyTray`：道具已经沉到桌面以下才撤掉：不会在台面上凭空消失
      if (t >= CLOSE_SINK_END && tray.items.length > 0) clearItems(tray);
      write(tray, y, light);
    }
  };

  const open = (tray: Tray, options: readonly ItemId[]) => {
    clearItems(tray);
    tray.mode = 'opening';
    tray.order = [...options];
    tray.elapsed = 0;
    tray.fromY = tray.liftY;
    tray.fromLight = tray.lightIntensity;
    // 兼容层 `openSupplyTray`：每个开合周期重新计一次「载着道具升起」
    tray.riseCued = false;
    layoutSlots(tray, options.length);
    apply(tray);
  };

  const close = (tray: Tray) => {
    if (tray.mode === 'closed' || tray.mode === 'closing') return;
    tray.mode = 'closing';
    tray.elapsed = 0;
    tray.fromY = tray.liftY;
    tray.fromLight = tray.lightIntensity;
    apply(tray);
  };

  /** 兼容层 `syncSupplyTray`：无候选就收，有候选且不在升起中就开。 */
  const syncTray = (tray: Tray, options: readonly ItemId[]) => {
    if (grant?.grants.some(g=>g.actor===tray.actor)) return;
    if (options.length === 0) {
      close(tray);
      return;
    }
    if (tray.mode === 'open') {
      const same = options.length === tray.order.length
        && options.every((item, index) => item === tray.order[index]);
      if (same) return;
    }
    if (tray.mode === 'opening') return;
    open(tray, options);
  };

  let grant: ItemGrant | undefined;
  let finish: (()=>void) | undefined;
  let elapsed=0;
  let landing: ((actor:ActorId,origins:Vector[])=>void) | undefined;
  function resetGrant(){
    if(grant) for(const g of grant.grants){
      const tray=trays[g.actor];
      clearItems(tray);
      tray.order=[];
      tray.mode='closed';
      setVisibility(tray.slots,false);
      write(tray,0,0);
    }
    grant=undefined;
    landing=undefined;
    finish?.();
    finish=undefined;
  }
  function advanceGrant(delta:number){
    if(!grant) return;
    const previous=elapsed;
    elapsed+=delta;
    const pose=grantPose(elapsed);
    for(const g of grant.grants){
      const tray=trays[g.actor];
      if(!tray.itemsSpawned && pose.loaded) spawnItems(tray);
      if(!tray.riseCued && elapsed>=.36){
        tray.riseCued=true;
        if(g.actor==='player') riseCuePending=true;
      }
      if(previous<1.81 && pose.transfer){
        const origins=g.items.map((_,i):Vector=>{
          const [x,z]=slotOffset(i,g.items.length);
          return [SUPPLY_TRAY.centerX+x,TABLE_TOP+.05,(g.actor==='player'?SUPPLY_TRAY.playerZ:SUPPLY_TRAY.bossZ)+z];
        });
        clearItems(tray);
        landing?.(g.actor,origins);
      }
      write(tray,pose.y,pose.light*LIGHT_TARGET[g.actor]);
    }
    if(pose.done) resetGrant();
  }
  return {
    resetGrant,
    get granting(){return !!grant;},
    grant(next:ItemGrant,land:(actor:ActorId,origins:Vector[])=>void){
      resetGrant();
      grant=next;
      landing=land;
      elapsed=0;
      for(const g of next.grants){
        const tray=trays[g.actor];
        clearItems(tray);
        tray.mode='closed';
        tray.order=[...g.items];
        tray.riseCued=false;
        layoutSlots(tray,g.items.length);
      }
      return new Promise<void>(resolve=>{finish=resolve;});
    },
    /** 兼容层 `syncSupply`：玩家看 `supply` 阶段，Boss 看 `supply` / `bossSupply` 阶段。 */
    sync(snapshot: GameSnapshot) {
      syncTray(trays.player, snapshot.phase === 'supply' ? snapshot.supplyOptions : []);
      syncTray(
        trays.boss,
        snapshot.phase === 'supply' || snapshot.phase === 'bossSupply'
          ? snapshot.bossSupplyOptions
          : [],
      );
    },
    update(delta: number) {
      advanceGrant(delta);
      for (const actor of ['player', 'boss'] as const) {
        const tray = trays[actor];
        if (tray.mode !== 'opening' && tray.mode !== 'closing') continue;
        tray.elapsed += delta;
        apply(tray);
      }
    },
    /** 兼容层 `cueSupplyTrayRise`：玩家托盘载着道具开始升起时返回一次 true。 */
    takeRiseCue() {
      if (!riseCuePending) return false;
      riseCuePending = false;
      return true;
    },
    dispose() {
      resetGrant();
      for (const actor of ['player', 'boss'] as const) clearItems(trays[actor]);
      kit.dispose();
    },
  };
}
