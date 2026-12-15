import { budgetChannel } from './render-budget.ts';
import { stackSpawner } from './card-stack.ts';
import { sawStage } from './saw-stage.ts';
import { sawView } from './saw-motion.ts';
import { magnifierTiming } from './magnifier-motion.ts';
import { syringeCamera } from './syringe-motion.ts';
import { rearDoor } from './rear-door.ts';
import { tableStage } from './table-stage.ts';
import { Time, Update, type EntityHandle, type World } from '@forgeax/engine/ecs';
import { createBoxGeometry } from '@forgeax/engine/geometry';
import { box3, ray, quat } from '@forgeax/engine/math';
import { FRAME_START_SCAN_SYSTEM_NAME, INPUT_SNAPSHOT_RESOURCE_KEY, type InputSnapshot } from '@forgeax/engine/input';
import { definePack, definePackageId } from '@forgeax/engine/pack/source';
import { viewportToWorld } from '@forgeax/engine/picking';
import type { Plugin } from '@forgeax/engine/plugin';
import { Camera, Fog, FogModeValue, Materials, MeshFilter, MeshRenderer, PointLight, PointLightShadow, ShadowParticipation, SpotLight, Visibility, VisibilityStateValue, perspective, TONEMAP_ACES_FILMIC } from '@forgeax/engine/render';
import { ChildOf, GlobalTransform, Name, PROPAGATE_TRANSFORMS_SYSTEM, Transform, worldDespawnScene } from '@forgeax/engine/scene';
import { ok, type AssetHandle } from '@forgeax/engine/types';
import { BossPoseController, BOSS_POSE_PROFILES, shouldRespawnBossPose } from './BossPose.ts';
import sources from './probe-scenes.json' with { type: 'json' };
import { bossPosition, lightDirection, linearColor, tableScale } from './table-layout.ts';
import { tableBloodRack } from './table-blood-rack.ts';
import { tableBloodCloseup } from './table-blood-closeup.ts';
import { recoveryFill, visionEndMs } from './player-recovery.ts';
import { tableHitFeedback } from './table-hit-feedback.ts';
import { tableCamera, type CameraFocus, type CameraShot } from './table-camera.ts';
import { tableBulletTray, tableItemGrid, subtreeBounds, itemSlotPosition } from './table-props.ts';
import { trialCamera } from './trial-camera.ts';
import { tableItemActions } from './item-actions.ts';
import { itemActionCamera } from './item-action-config.ts';
import { bossArms } from './boss-arms.ts';
import { secondChapterHead, suspendedHeadClearance } from './boss-chapters.ts';
import { bossLegs } from './boss-legs.ts';
import { tableScores } from './table-scores.ts';
import { flatRotation, tableButtons, type TablePick } from './table-buttons.ts';
import { tableIntroHands } from './table-hands.ts';
import { tableTrumpDecks } from './table-trump-deck.ts';
import { tableSupplyTrays } from './table-supply-tray.ts';
import { tableDeal } from './table-deal.ts';
import { createTableSession, isTableMessage, isSceneControlMessage, sceneChannel, type ItemHover, type SceneMessage, type TableAction } from './table-session.ts';
import { trialRewardCue, trialStep } from './trial.ts';
import { tableNarrative, type NarrativeGrade, type NarrativeMode } from './table-narrative.ts';
import type { GameSnapshot, ItemId } from './original/game/GameEngine.ts';
import { ITEM_IDS } from './original/game/GameEngine.ts';
import { serveRecordedAudio, type RecordedCue } from './recorded-audio.ts';
import { corridorProps } from './corridor-props.ts';
import { attachCorridorMotion, corridorChannel, type CorridorEvent } from './corridor-motion.ts';
import { usesMobileTable } from './corridor-controls.ts';
import cards from './card-meshes.json' with { type: 'json' };
import { tableTrumps } from "./table-trumps.ts";
import { cardInk } from './table-card-ink.ts';
import { cardModels, tableCards, tableDeckPile, type CardModel } from './table-cards.ts';
import { tableWeapon, weaponLight } from './table-weapon.ts';
import { createMergedBoxesGeometry } from './table-voxel.ts';
export const probePackage = definePackageId('55ce2245-d0c5-4cc6-b210-a6d246bf5975');

const BOSS_VISUAL_LEVEL = 0;
const ACTIVE_ARM_STATES = new Set([
  'launch', 'down', 'plant', 'brace', 'push', 'rise', 'struggle', 'still', 'headTurn',
]);
const tmpOffsetQ = quat.create();
const tmpMulQ = quat.create();
const tmpRestQ = quat.create();
const tmpBodyQ = quat.create();

function headAfterInto(
  out: [number, number, number, number],
  rotation: ArrayLike<number>,
  pitch: number,
  yaw: number,
  roll: number,
) {
  quat.fromEuler(tmpOffsetQ, pitch, yaw, roll, 'XYZ');
  tmpRestQ[0] = rotation[0]!;
  tmpRestQ[1] = rotation[1]!;
  tmpRestQ[2] = rotation[2]!;
  tmpRestQ[3] = rotation[3]!;
  quat.multiply(tmpMulQ, tmpRestQ, tmpOffsetQ);
  out[0] = tmpMulQ[0]!;
  out[1] = tmpMulQ[1]!;
  out[2] = tmpMulQ[2]!;
  out[3] = tmpMulQ[3]!;
  return out;
}

interface ProbeConfig {
  readonly bossScenes: readonly string[];
  readonly weaponScene: string;
  readonly roomScene: string;
  readonly mobileRoomScene: string;
  readonly props: Record<keyof typeof sources.props,string>;
  readonly tableScene: string;
  readonly mobileTableScene: string;
  readonly corridorScene: string;
  readonly mobileCorridorScene: string;
  readonly audio: Record<RecordedCue, string>;
  readonly cards: Record<CardModel, string>;
  readonly items: Record<ItemId, string>;
}

export const probe: Plugin.Object<ProbeConfig> = {
  name: 'blood-ante/compatibility',
  inject: ['world', 'assets', 'gameHost'],
  async apply(ctx, config) {
    const { world, assets, gameHost } = ctx;
    if (!assets || !gameHost) throw new Error('Compatibility scene requires the Engine asset registry and game host');
    const port = gameHost.port;
    if (!port) throw new Error('Blood Ante requires a presentation message port');
    const pose = new BossPoseController();
    pose.setProfile(BOSS_VISUAL_LEVEL);
    let reducedMotion = false;
    let traceEnabled = false;

    await ctx.effect(async function* () {
      const corridorColor = linearColor(0x030504);
      const tableColor = linearColor(0x070a0e);
      const camera = world.spawn(
        { component: Name, data: { value: 'Blood Ante camera' } },
        { component: Transform, data: { pos: [0, 1.6, 0] } },
        { component: Camera, data: {
          ...perspective({ fov: 58 * Math.PI / 180, aspect: 16 / 9, near: 0.05, far: 40 }),
          clearColor: [...corridorColor, 1], exposure: 0.48,
          tonemap: TONEMAP_ACES_FILMIC,
        } },
      ).unwrap();
      yield () => world.despawn(camera).unwrap();
      // 机位系统：取景表与过渡语义对齐兼容层；Boss 头骨焦点在实体就位后接入。
      const cameraFocus: CameraFocus = {
        chapterIndex: 0,
        bloodFocus: () => null,
        bossHeadFocus: () => null,
      };
      const cameraRig = tableCamera(world, camera, cameraFocus);
      const guideCamera = trialCamera(cameraRig, itemSlotPosition('player', 0));
      /**
       * D8：真实视口宽高比。
       *
       * 渲染路径在 `autoAspect !== false` 时用渲染范围覆盖 aspect（engine-render `cameraForView`），
       * 而本相机用的就是 schema 默认 `autoAspect: true`；但 `Camera.aspect` 的**存储值**只有
       * canvas-aspect sidecar 才会逐帧改写，场景自己的布局判定不能依赖它，一律读真实视口。
       */
      const viewportAspect = () => {
        const size = gameHost.drawingBufferSize?.();
        if (size && size.width > 0 && size.height > 0) return size.width / size.height;
        const surface = gameHost.canvas;
        if (surface && 'clientWidth' in surface && surface.clientWidth > 0 && surface.clientHeight > 0) {
          return surface.clientWidth / surface.clientHeight;
        }
        return 16 / 9;
      };

      const fog = world.spawn({ component: Fog, data: {
        mode: FogModeValue.exp2, color: corridorColor, density: 0.108,
      } }).unwrap();
      yield () => world.despawn(fog).unwrap();

      const tableRoot = world.spawn(
        { component: Transform, data: {} },
        { component: Visibility, data: { state: VisibilityStateValue.hidden } },
      ).unwrap();
      yield () => world.despawn(tableRoot).unwrap();
      const tableParent = { component: ChildOf, data: { parent: tableRoot } } as const;
      const nav = typeof globalThis !== 'undefined'
        ? (globalThis as { navigator?: { userAgent?: string; maxTouchPoints?: number } }).navigator
        : undefined;
      let tableReady = false;
      let mobileTable = usesMobileTable(nav?.userAgent ?? '', nav?.maxTouchPoints ?? 0);
      const corridorRoot = world.spawn(
        { component: Transform, data: {} },
        { component: Visibility, data: { state: VisibilityStateValue.inherited } },
      ).unwrap();
      yield () => world.despawn(corridorRoot).unwrap();
      const corridorAsset = (await assets.load(mobileTable ? config.mobileCorridorScene : config.corridorScene, 'scene')).unwrap();
      let released = false;
      yield () => { if (!released) assets.release(corridorAsset).unwrap(); };
      const corridorScene = assets.instantiate(corridorAsset, world, corridorRoot).unwrap();
      yield () => { if (!released) worldDespawnScene(world, corridorScene).unwrap(); };
      // The outer floor and plaster receive the moving silhouettes, but
      // projecting the shell back onto itself costs six cube-map passes.
      for (const entity of world.iterDescendants(corridorScene)) {
        const name = world.get(entity, Name);
        if (!name.ok || !/^(Floor • staggered walnut|Spalled plaster • -?1)$/.test(name.value.value)) continue;
        if (world.get(entity, ShadowParticipation).ok) world.set(entity, ShadowParticipation, {cast:false}).unwrap();
        else world.addComponent(entity,{component:ShadowParticipation,data:{cast:false,receive:true}}).unwrap();
      }
      // The palette-baked corridor has higher diffuse reflectance than the source walls.
      // Table exposure, fog and lights are restored separately by the entrance callback.
      const corridorLights = [
        { pos: [0, 2.45, -12], hex: 0xff9e52, intensity: 20, range: 14 },
        { pos: [0, 2.4, -1], hex: 0x5a728f, intensity: 0.8, range: 12 },
        { pos: [-1.1, 2, -3.2], hex: 0xffa45c, intensity: 3.4, range: 5.5 },
        { pos: [1, 2.02, -6.8], hex: 0x86b6c4, intensity: 2.6, range: 4.5 },
        { pos: [0, 2.3, -13.5], hex: 0xffb066, intensity: 2, range: 3.6 },
      ] as const;
      const chapterLights: { entity: EntityHandle; intensity: number; mobileIntensity: number; alive: boolean }[] = [];
      const introLights = corridorLights.map(({ pos, hex, ...light }) => ({
        entity: world.spawn(
          { component: Transform, data: { pos } },
          { component: PointLight, data: { ...light, color: linearColor(hex) } },
        ).unwrap(),
        alive: true,
      }));
      const chandelier = introLights[0]!.entity;
      // 保持 PC 一致的 512px 走廊动态阴影（corridor_mobile 已将走廊从 131 DC 压至 24 DC，阴影渲染开销直降 5 倍）
      world.addComponent(chandelier, { component: PointLightShadow, data: { mapSize: 512, depthBias: 0.002 } }).unwrap();
      for (const light of introLights) yield () => { if (light.alive) { light.alive = false; world.despawn(light.entity).unwrap(); } };
      const corridor = attachCorridorMotion(world, camera, corridorScene, port, (side) => {
        world.set(corridorRoot, Visibility, { state: VisibilityStateValue.hidden }).unwrap();
        world.set(tableRoot, Visibility, { state: VisibilityStateValue.inherited }).unwrap();
        // Keep chandelier at intensity 0 (read by projection/tests), despawn remaining 4 corridor lights cleanly.
        world.set(chandelier, PointLight, { intensity: 0 }).unwrap();
        for (let i = 1; i < introLights.length; i += 1) {
          const light = introLights[i]!;
          if (light.alive) {
            light.alive = false;
            world.despawn(light.entity).unwrap();
          }
        }
        if (world.get(chandelier, PointLightShadow).ok) world.removeComponent(chandelier, PointLightShadow).unwrap();
        // 完整保留 PC 全部 9 盏章节氛围光，零光照削减
        for (const item of chapterLights) {
          if (item.alive) world.set(item.entity, PointLight, { intensity: item.intensity }).unwrap();
        }
        // WebGPU 手机与 PC 同样开启真实聚光灯与阴影（仅 WebGL2 因 PBR 过曝走等价局部点光补光）
        const backend = gameHost.renderer?.inspect({ fields: ['capabilities'] }).capabilities.backendKind;
        const useSpots = backend === undefined ? corridor.webGpuAvailable : backend !== 'wgpu-webgl2';
        enableRoomLights(useSpots);
        world.set(camera, Camera, { near: 0.1, far: 80, exposure: 1.28, clearColor: [...tableColor, 1] }).unwrap();
        // A new run wakes in the chair. A checkpoint resumes at gameplay framing.
        cameraRig.snap(side==='L'?'introTable':'table');
        world.set(fog, Fog, { color: tableColor, density: 0.042 }).unwrap();
      }, () => tableReady);
      yield corridor.dispose;
      const openingProps=corridorProps(world,assets,corridorRoot);
      yield () => { if (!released) openingProps.dispose(); };

      // The voxel pendant (Opal.001) shares its imported material with the wall sconce (Opal).
      // Imported GLB materials live in another asset scope, so create a plugin-owned material instead of assets.copy().
      const sharedBulb = world.get(corridor.bulb, MeshRenderer).unwrap().materials[0];
      const sharedRead = sharedBulb ? assets.read(sharedBulb) : undefined;
      const baseValues = (sharedRead && sharedRead.ok ? sharedRead.value.values : undefined) as Record<string, unknown> | undefined;
      const emission = Number(baseValues?.emissiveIntensity ?? 1.8);
      const bulb = assets.create(Materials.standard({
        baseColor: Array.isArray(baseValues?.baseColor) ? baseValues.baseColor as [number, number, number, number] : [0.95, 0.86, 0.72, 1],
        emissive: Array.isArray(baseValues?.emissive) ? baseValues.emissive as [number, number, number] : [1, 0.76, 0.44],
        emissiveIntensity: emission,
        roughness: typeof baseValues?.roughness === 'number' ? baseValues.roughness : 0.35,
        metallic: typeof baseValues?.metallic === 'number' ? baseValues.metallic : 0,
      })).unwrap();
      yield () => assets.release(bulb).unwrap();
      world.set(corridor.bulb, MeshRenderer, { materials: [bulb] }).unwrap();
      let lampScale = 1;
      const updateCorridorLamp = (scale: number) => {
        if (scale === lampScale) return;
        lampScale = scale;
        world.set(chandelier, PointLight, { intensity: corridorLights[0].intensity * scale }).unwrap();
        assets.update(bulb, { values: { emissiveIntensity: emission * (0.12 + 0.88 * scale) } }).unwrap();
      };

      const lights = [
        { pos: [-2.6, 2.75, -1.25], hex: 0xffc492, intensity: 13, mobileIntensity: 16, range: 7.5 },
        { pos: [2.55, 2.35, .7], hex: 0xf5ba89, intensity: 7.5, mobileIntensity: 0, range: 5 },
        { pos: [0.3, 3.15, -4.35], hex: 0x6a9be0, intensity: 9, mobileIntensity: 12, range: 7.5 },
        { pos: [-1.7, 2.5, -4.55], hex: 0x4a7cb8, intensity: 8, mobileIntensity: 0, range: 6.5 },
        { pos: [-3.6, 2.2, 1.2], hex: 0x33506e, intensity: 3.2, mobileIntensity: 0, range: 11 },
        { pos: [3.4, 1.3, -4.9], hex: 0x7a2416, intensity: 10, mobileIntensity: 11, range: 8.5 },
        { pos: [-0.9, 1.25, 1], hex: 0x8fb0d0, intensity: 2.5, mobileIntensity: 0, range: 3.6 },
        { pos: [-5.4, 2.4, 3], hex: 0x345f8c, intensity: 5, mobileIntensity: 0, range: 10 },
        { pos: [0, 2.5, 5.4], hex: 0xbfd8e8, intensity: 40, mobileIntensity: 0, range: 10 },
      ] as const;
      for (const { pos, hex, mobileIntensity, ...data } of lights) {
        const entry = {
          entity: world.spawn(
            { component: Transform, data: { pos } },
            { component: PointLight, data: { ...data, intensity: 0, color: linearColor(hex) } },
          ).unwrap(),
          intensity: data.intensity,
          mobileIntensity,
          alive: true,
        };
        chapterLights.push(entry);
        yield () => { if (entry.alive) { entry.alive = false; world.despawn(entry.entity).unwrap(); } };
      }

      const spots = [
        { pos: [0, 3.97, -0.05], target: [0, 1.08, -0.25], hex: 0xffb066, intensity: 82, range: 18, angle: 0.88, penumbra: 0.78, castShadow: true },
        { pos: [-1.85, 1.15, -2.05], target: [0, 2.05, -3.4], hex: 0xffb98a, intensity: 30, range: 8, angle: 0.4, penumbra: 0.55, castShadow: false },
        { pos: [0, 4.8, -0.9], target: [0, 2.2, -5.6], hex: 0xc98f65, intensity: 20, range: 16, angle: 1.25, penumbra: 1, castShadow: false },
      ] as const;
      // WebGL2 spot lighting saturates imported PBR surfaces even with shadows off.
      // Keep the original textures and aim the local fill at the same three areas.
      const fills = [
        { pos: [0, 3.23, -0.05], intensity: 55, range: 4.1 },
        { pos: [-1.24, 2.12, -2.08], intensity: 17, range: 2.75 },
        { pos: [0, 3.52, -4.2], intensity: 4, range: 3.3 },
      ] as const;
      const roomLights = spots.map(() => world.spawn({ component: Transform, data: {} }).unwrap());
      for (const entity of roomLights) yield () => world.despawn(entity).unwrap();
      const lamp = roomLights[0]!;
      let lampBase: { readonly pos: readonly number[]; readonly intensity: number } = spots[0];
      let spotLighting = false;
      const enableRoomLights = (useSpots: boolean) => {
        spotLighting = useSpots;
        lampBase = useSpots ? spots[0] : fills[0];
        spots.forEach(({ pos, target, hex, angle, penumbra, ...data }, i) => {
          const entity = roomLights[i]!;
          const fill = fills[i]!;
          const color = linearColor(hex);
          world.set(entity, Transform, { pos: useSpots ? pos : fill.pos }).unwrap();
          if (useSpots) {
            world.addComponent(entity, { component: SpotLight, data: {
              ...data, color, direction: lightDirection(pos, target),
              outerConeDeg: angle * 180 / Math.PI,
              innerConeDeg: angle * (1 - penumbra) * 180 / Math.PI,
            } }).unwrap();
          } else {
            world.addComponent(entity, { component: PointLight, data: {
              color, intensity: fill.intensity, range: fill.range,
            } }).unwrap();
          }
        });
      };
      const setLamp = (change: { color?: ReturnType<typeof linearColor>; intensity?: number }) => {
        if (spotLighting) world.set(lamp, SpotLight, change).unwrap();
        else world.set(lamp, PointLight, change).unwrap();
      };

      yield serveRecordedAudio(port, async (cue) => {
        const clip = (await assets.load(config.audio[cue], 'audio')).unwrap();
        try {
          const source = assets.read(clip).unwrap();
          if (!source.bytes) throw new Error('Missing buffered audio for ' + cue);
          return { cue, mime: source.mediaType, bytes: new Uint8Array(source.bytes).buffer };
        } finally {
          assets.release(clip).unwrap();
        }
      });

      // The scheduler and read projection must exist before the first frame.
      // Scene creation stays in a separate, disposable effect. The corridor
      // owns the camera until every table callback has been installed.
      let corridorActive = true, platformPaused = false;
      // Hidden packs do not compile their WebGL programs. Draw the intro
      // under the opaque flight without starting a session, then restore
      // the corridor and let it render before releasing the cover.
      // Simulation ticks can outpace the render worker during startup.
      // Hold each view across a real time window, not just two ticks.
      let preview: 'table' | 'restore' | undefined;
      let previewUntil = 0;
      let previewFrames = 0;
      let coveredByFlight = false;
      let sampleSeconds = 0, sampleFrames = 0;
      let updateTable: ((delta: number) => void) | undefined;
      let pickTable: (() => void) | undefined;
      let readTable: (() => object) | undefined;
      let earlySeed: TableAction | undefined;
      world.addSystem(Update, {
        name: 'blood-ante-compatibility-pose',
        before: [PROPAGATE_TRANSFORMS_SYSTEM],
        queries: [],
        fn: () => {
          if (platformPaused) return;
          if (preview) {
            const now = performance.now();
            if (preview === 'table') {
              if (!previewFrames) {
                world.set(corridorRoot, Visibility, { state: VisibilityStateValue.hidden }).unwrap();
                world.set(tableRoot, Visibility, { state: VisibilityStateValue.inherited }).unwrap();
                cameraRig.snap('introTable');
                previewUntil = now + 450;
              }
              if (++previewFrames < 8 || now < previewUntil) return;
              preview = 'restore';
            }
            if (previewFrames) {
              world.set(tableRoot, Visibility, { state: VisibilityStateValue.hidden }).unwrap();
              world.set(corridorRoot, Visibility, { state: VisibilityStateValue.inherited }).unwrap();
              previewFrames = 0;
              previewUntil = now + 200;
            } else if (now >= previewUntil) {
              preview = undefined;
              reportRoom('ready');
            }
          }
          const delta = world.getResource(Time).delta;
          if (delta > 0 && delta < .5) {
            sampleSeconds += delta;
            sampleFrames++;
            if (sampleSeconds >= 1) {
              port.postMessage({ channel: budgetChannel, corridorActive, fps: sampleFrames / sampleSeconds });
              sampleSeconds = sampleFrames = 0;
            }
          }
          if (corridor.update(delta)) {
            openingProps.update(corridor.opening,corridor.doorwayGlow);
            updateCorridorLamp(corridor.lampScale);
            corridorActive = true;
            return;
          }
          // Once the door animation is over there is no route back without reloading.
          if (mobileTable && !released) {
            openingProps.dispose();
            worldDespawnScene(world, corridorScene).unwrap();
            assets.release(corridorAsset).unwrap();
            released = true;
          }
          corridorActive = false;
          updateTable?.(delta);
        },
      }).unwrap();
      yield () => world.removeSystem(Update, 'blood-ante-compatibility-pose').unwrap();
      world.addSystem(Update, {
        name: 'blood-ante-scene-picking',
        after: [PROPAGATE_TRANSFORMS_SYSTEM, FRAME_START_SCAN_SYSTEM_NAME],
        queries: [],
        fn: () => {
          if (tableReady && !corridorActive) pickTable?.();
        },
      }).unwrap();
      yield () => world.removeSystem(Update, 'blood-ante-scene-picking').unwrap();
      const unregister = gameHost.gameProjection?.registerRead({
        id: 'blood-ante.compatibility',
        title: 'Blood Ante import check',
        description: 'Original rig pieces and input-triggered original character pose',
        read: () => ({
          tableReady, corridorActive, mobileTable,
          contractVisible: !!corridor.opening?.paper, ratVisible: !!corridor.opening?.rat, ratFollow: corridor.opening?.follow??0,
          gripClosed: corridor.opening?.paper?.close===1,
          ratAtHole: corridor.opening?.rat?.duck===1,
          corridorShadow: corridor.shadow, spotLighting,
          corridorLight: world.get(chandelier, PointLight).unwrap().intensity,
          ...(readTable?.() ?? { phase: 'idle', locked: true, trial: null }),
        }),
      });
      if (unregister) yield unregister;

      let loading = false, disposed = false, syncReceived = false, loadFailed = false;
      const reportRoom = (state: 'ready' | 'failed') => {
        if (!disposed) port.postMessage({channel: corridorChannel, event: {type:'room', state} satisfies CorridorEvent});
      };
      const startTableWarmup = () => {
        if (loading || tableReady || disposed) return;
        loading = true;
        loadFailed = false;
        void Promise.resolve(ctx.effect(setupTable)).then(() => {
          if (disposed || !syncReceived) return;
          if (coveredByFlight) preview = 'table';
          else reportRoom('ready');
        }, error => {
          loading = false;
          loadFailed = true;
          console.error('Blood Ante table', error);
          if (syncReceived) reportRoom('failed');
        });
      };
      const warmTable = ({ data }: MessageEvent) => {
        if (!tableReady && isTableMessage(data) && 'action' in data && data.action.type === 'localSeed') earlySeed = data.action;
        if (!tableReady && data?.channel === 'blood-ante.platform') platformPaused = data.paused;
        if (data?.channel !== corridorChannel) return;
        if (data.action?.type === 'approach' || data.action?.type === 'paperLanded'
          || data.action?.type === 'walk' || data.action?.type === 'resume') {
          coveredByFlight = false;
          if (preview === 'table') preview = 'restore';
        }
        if (data.action?.type === 'sync') {
          syncReceived = true;
          mobileTable = data.action.mobileTable ?? mobileTable;
          if (mobileTable) {
            // 仅在 WebGL2 兼容回落后端移除 6 面体阴影通道，WebGPU 手机完整保留阴影精度
            const backend = gameHost.renderer?.inspect({ fields: ['capabilities'] }).capabilities.backendKind;
            if (backend === 'wgpu-webgl2' || (backend === undefined && data.action.webGpuAvailable === false)) {
              if (world.get(chandelier, PointLightShadow).ok) world.removeComponent(chandelier, PointLightShadow).unwrap();
              if (!preview) coveredByFlight = !!data.action.flying;
            }
            // Prepare under the loading film, before the first walking frame.
            if (corridorActive) world.set(camera, Camera, { exposure: .63 }).unwrap();
          }
        } else return;
        if (tableReady) {
          if (coveredByFlight && !preview && !disposed) {
            preview = 'table';
            return;
          }
          return preview ? undefined : reportRoom('ready');
        }
        startTableWarmup();
      };
      // Opening the port after setupTable is defined also handles queued sync.
      yield () => { disposed = true; port.removeEventListener('message', warmTable); };

      const setupTable = async function* () {
      // 并行预加载关键路径资产（房间、牌桌、武器、6 个首领部件、23 张牌面），消除串行 await 瀑布。
      // 手机端将静态背景双雕像（2.9 MB）与非试局 7 件道具从进门屏障拆入后台并行流式挂载（进门黑屏掀开前已落位，100% 零画质妥协）。
      const roomSpec = mobileTable ? config.mobileRoomScene : config.roomScene;
      const tableSpec = mobileTable ? config.mobileTableScene : config.tableScene;
      const propSpecs = [
        ['gothic_statue',1.74,[-3.35,0,-4.35],.55],
        ['marble_bust_01',.51,[2.15,1.48,-5.05],.5],
      ] as const;
      const eagerProps = mobileTable ? [] : propSpecs;
      const deferredProps = mobileTable ? propSpecs : [];
      const eagerItems: readonly ItemId[] = mobileTable ? ['sedative'] : ITEM_IDS;
      const deferredItems: readonly ItemId[] = mobileTable ? ITEM_IDS.filter(id => id !== 'sedative') : [];

      const [roomAsset, tableAsset, propAssets, weaponAsset, bossAssets, loadedCards, loadedEagerItems] = await Promise.all([
        assets.load(roomSpec, 'scene').then(r => r.unwrap()),
        assets.load(tableSpec, 'scene').then(r => r.unwrap()),
        Promise.all(eagerProps.map(([key]) => assets.load(config.props[key], 'scene').then(r => r.unwrap()))),
        assets.load(config.weaponScene, 'scene').then(r => r.unwrap()),
        Promise.all(config.bossScenes.map(scene => assets.load(scene, 'scene').then(r => r.unwrap()))),
        Promise.all(cardModels.map(async model => [model, (await assets.load(config.cards[model], 'mesh')).unwrap()] as const)),
        Promise.all(eagerItems.map(async item => [item, (await assets.load(config.items[item], 'scene')).unwrap()] as const)),
      ]);
      yield () => assets.release(roomAsset).unwrap();
      yield () => assets.release(tableAsset).unwrap();
      for (const asset of propAssets) yield () => assets.release(asset).unwrap();
      yield () => assets.release(weaponAsset).unwrap();
      for (const asset of bossAssets) yield () => assets.release(asset).unwrap();
      for (const [, handle] of loadedCards) yield () => assets.release(handle).unwrap();

      for (const { asset, scale } of [
        { asset: roomAsset, scale: [1, 1, 1] as const },
        { asset: tableAsset, scale: tableScale },
      ]) {
        const anchor = world.spawn({ component: Transform, data: { scale } }, tableParent).unwrap();
        yield () => world.despawn(anchor).unwrap();
        const roomRoot = assets.instantiate(asset, world, anchor).unwrap();
        yield () => worldDespawnScene(world, roomRoot).unwrap();
      }

      const mountProp = (
        spec: (typeof propSpecs)[number],
        asset: AssetHandle<'scene'>,
        cleanup: (() => void)[],
      ) => {
        const [key, height, pos, yaw] = spec;
        const anchor = world.spawn({component:Transform,data:{pos,quat:flatRotation(0,yaw)}},tableParent).unwrap();
        const fit = world.spawn({component:ChildOf,data:{parent:anchor}},{component:Transform,data:{}}).unwrap();
        const model = assets.instantiate(asset,world,fit).unwrap();
        const b = subtreeBounds(world,assets,model);
        if (!b || b[4]!<=b[1]!) {
          worldDespawnScene(world, model).unwrap();
          world.despawn(fit).unwrap();
          world.despawn(anchor).unwrap();
          throw new Error('Missing prop bounds: '+key);
        }
        const k=height/(b[4]!-b[1]!);
        world.set(fit,Transform,{scale:[k,k,k],pos:[-(b[0]!+b[3]!)*k/2,-b[1]!*k,-(b[2]!+b[5]!)*k/2]}).unwrap();
        cleanup.push(() => {
          worldDespawnScene(world, model).unwrap();
          world.despawn(fit).unwrap();
          world.despawn(anchor).unwrap();
        });
      };
      let tableDisposed = false;
      yield () => { tableDisposed = true; };
      const propCleanups: (() => void)[] = [];
      const deferredPropAssets: AssetHandle<'scene'>[] = [];
      yield () => {
        for (let i = propCleanups.length - 1; i >= 0; i -= 1) propCleanups[i]!();
        propCleanups.length = 0;
        for (const handle of deferredPropAssets) assets.release(handle).unwrap();
        deferredPropAssets.length = 0;
      };
      // SceneManager.refreshProps: place on the floor and the shelf using local mesh bounds.
      for (let pi = 0; pi < eagerProps.length; pi += 1) {
        mountProp(eagerProps[pi]!, propAssets[pi]!, propCleanups);
      }
      const startDeferredProps = () => {
        if (deferredProps.length === 0) return;
        void Promise.all(deferredProps.map(async (spec) => {
          const res = await assets.load(config.props[spec[0]], 'scene');
          if (!res.ok) return;
          const handle = res.value;
          if (tableDisposed) {
            assets.release(handle).unwrap();
            return;
          }
          deferredPropAssets.push(handle);
          mountProp(spec, handle, propCleanups);
        }));
      };

      const boss = world.spawn(
        { component: Name, data: { value: 'Blood Ante Boss' } },
        { component: Transform, data: { pos: bossPosition } },
        tableParent,
      ).unwrap();
      yield () => world.despawn(boss).unwrap();

      // 枪械层级对齐兼容层：gunGroup（后坐）→ gunAim（抬枪/瞄准）→ gunShake（抖动 + 显隐）→ 枪模 / 枪口光。
      const gunGroup = world.spawn(
        { component: Transform, data: {} },
        tableParent,
      ).unwrap();
      yield () => world.despawn(gunGroup).unwrap();
      const weapon = world.spawn(
        { component: Name, data: { value: 'Blood Ante prop' } },
        { component: Transform, data: { pos: [0, 1.0448936814923628 - 0.5084190134759101, 0.08] } },
        { component: ChildOf, data: { parent: gunGroup } },
      ).unwrap();
      yield () => world.despawn(weapon).unwrap();
      const gunShake = world.spawn(
        { component: Transform, data: {} },
        { component: Visibility, data: { state: VisibilityStateValue.hidden } },
        { component: ChildOf, data: { parent: weapon } },
      ).unwrap();
      yield () => world.despawn(gunShake).unwrap();
      const weaponModel = world.spawn(
        { component: ChildOf, data: { parent: gunShake } },
        { component: Transform, data: {
          pos: [0.016947545820479373, 0.2089900759498396, 0.5793457565962029],
          scale: [1.9822187595538405, 1.9822187595538405, 1.9822187595538405],
        } },
      ).unwrap();
      yield () => world.despawn(weaponModel).unwrap();
      const muzzle = world.spawn(
        { component: ChildOf, data: { parent: gunShake } },
        { component: Transform, data: { pos: [0.01694754582047933, 0.3180121071345535, -1.5019838464157742] } },
        { component: PointLight, data: weaponLight },
      ).unwrap();
      yield () => world.despawn(muzzle).unwrap();
      // D3 第一段命中体：枪模本体的 AABB 代理。引擎 `pick()` 不检查 Visibility，
      // 隐藏代理不参与画面，但给斜放的枪一个连续可点区域（兼容层用真实模型 raycast）。
      const gunPickMesh = assets.create(createBoxGeometry(0.44, 0.38, 1.35).unwrap()).unwrap() as AssetHandle<'mesh'>;
      const gunPickMat = assets.create(Materials.standard({
        baseColor: [0, 0, 0, 0], metallic: 0, roughness: 1,
      })).unwrap() as AssetHandle<'material'>;
      yield () => {
        assets.release(gunPickMat).unwrap();
        assets.release(gunPickMesh).unwrap();
      };
      const gunPick = world.spawn(
        { component: ChildOf, data: { parent: gunShake } },
        { component: Transform, data: { pos: [0.017, 0.22, 0.58] } },
        { component: MeshFilter, data: { assetHandle: gunPickMesh } },
        { component: MeshRenderer, data: { materials: [gunPickMat] } },
        { component: Visibility, data: { state: VisibilityStateValue.hidden } },
      ).unwrap();
      yield () => world.despawn(gunPick).unwrap();
      const gunMotion = tableWeapon(world, weapon, muzzle, gunGroup, gunShake, () => {
        const rotation = world.get(camera, Transform).unwrap().quat;
        return {
          position: cameraRig.view,
          quat: [rotation[0] ?? 0, rotation[1] ?? 0, rotation[2] ?? 0, rotation[3] ?? 1] as const,
          shot: cameraRig.shot,
          settled: cameraRig.settled,
          bloodCloseupActive: closeup.active,
        };
      }, () => saw.restoring);

      const weaponRoot = assets.instantiate(weaponAsset, world, weaponModel).unwrap();
      yield () => worldDespawnScene(world, weaponRoot).unwrap();
      /**
       * 定向射线测试：子树里任一网格的世界 AABB 被射线穿过即命中（与 `table-props` 的 `pickSlot` 同法）。
       * 引擎 `pick()` 取全场最近 AABB，并对「射线起点在包围盒内」返回 `tmin: 0`，包住相机的房间网格每次都赢，
       * 所以两段式选择（点枪 / 点血袋架）不能走 `pick()`。
       */
      const hitsSubtree = (pointerRay: ray.Ray, root: EntityHandle | null): boolean => {
        if (root === null) return false;
        const bounds = box3.create();
        for (const entity of [root, ...world.iterDescendants(root)]) {
          const filter = world.get(entity, MeshFilter);
          if (!filter.ok) continue;
          const mesh = assets.read(filter.value.assetHandle);
          const local = mesh.ok ? mesh.value.aabb : undefined;
          if (!local || local[0]! > local[3]!) continue;
          const transform = world.get(entity, GlobalTransform);
          if (!transform.ok) continue;
          box3.transformBox3(bounds, local, transform.value.world);
          if (ray.rayAabbIntersects(pointerRay, bounds).hit) return true;
        }
        return false;
      };

      const arms = bossArms(world);
      const legs = bossLegs(world);
      const affliction=secondChapterHead();
      const heads: { entity: EntityHandle; rest: readonly number[]; origin: [number,number,number] }[] = [];
      const bossModel = world.spawn(
        { component: Transform, data: {
          pos: [0, 0, -0.10645660030911872],
          scale: [0.8269231072544345, 0.8269231072544345, 0.8269231072544345],
        } },
        { component: ChildOf, data: { parent: boss } },
      ).unwrap();
      yield () => world.despawn(bossModel).unwrap();
      for (const asset of bossAssets) {
        const root = assets.instantiate(asset, world, bossModel).unwrap();
        yield () => worldDespawnScene(world, root).unwrap();
        const head = Array.from(world.iterDescendants(root)).find((entity) => {
          const name = world.get(entity, Name);
          return name.ok && name.value.value === 'Head';
        });
        if (head === undefined) throw new Error('Original head joint is missing from the imported scene');
        arms.bind(root);
        legs.bind(root);
        const restHead=world.get(head, Transform).unwrap();
        heads.push({entity:head,rest:Array.from(restHead.quat),origin:[restHead.pos[0]!,restHead.pos[1]!,restHead.pos[2]!]});
      }

      // 实弹命中反馈：Boss 整身闪白 + 血珠飞溅 + 血雾 + 命中红光（兼容层 playShot 2148-2151）。
      const door=rearDoor(world,assets,tableRoot);
      yield door.dispose;
      // 双端统一保留完整 34 节铁链（已通过体素环无损减面 5 倍）
      const stage=tableStage(world,assets,tableRoot,false);
      yield stage.dispose;
      // 链条末端逐脚绑定：左链跟 Thigh.L，右链跟 Thigh.R（兼容层 updateSuspensionRig 的 legs[side] 配对）。
      stage.bindFeet((side)=>legs.footWorld(side<0?'L':'R'));
      cameraFocus.bossHeadFocus=()=>{
        const result=world.get(heads[0]!.entity,GlobalTransform);
        if(!result.ok)return null;
        const m=result.value.world;
        if (cameraFocus.chapterIndex !== 2) return [m[12]!,m[13]!,m[14]!];
        // SceneManager.bossHead: transform the local face focus with the inverted head bone.
        return [
          m[12]! + .11*m[4]! + .13*m[8]!,
          m[13]! + .11*m[5]! + .13*m[9]!,
          m[14]! + .11*m[6]! + .13*m[10]!,
        ];
      };
      const seam=world.spawn({component:Transform,data:{pos:[0,1.87,-2.96]}},
        {component:PointLight,data:{color:linearColor(0xffbf77),range:2.4,intensity:0}},tableParent).unwrap();
      yield ()=>world.despawn(seam).unwrap();
      // 3D 结局 B 体素风发光缝线：9 枚交错暖金体素针脚 + 裂隙光带，合批为单 Mesh（0 额外常态开销）。
      const seamBase = [...linearColor(0xffe0a3), 1] as const;
      const seamEmissive = linearColor(0xffb85c);
      const seamMesh = assets.create(createMergedBoxesGeometry([
        { size: [0.42, 0.018, 0.014], pos: [0, 0, 0] },
        { size: [0.022, 0.064, 0.022], pos: [-0.18, 0.006, 0.008] },
        { size: [0.022, 0.056, 0.022], pos: [-0.135, -0.008, 0.01] },
        { size: [0.024, 0.072, 0.024], pos: [-0.09, 0.009, 0.012] },
        { size: [0.022, 0.06, 0.022], pos: [-0.045, -0.006, 0.01] },
        { size: [0.026, 0.078, 0.026], pos: [0, 0.004, 0.014] },
        { size: [0.022, 0.062, 0.022], pos: [0.045, -0.007, 0.01] },
        { size: [0.024, 0.07, 0.024], pos: [0.09, 0.008, 0.012] },
        { size: [0.022, 0.056, 0.022], pos: [0.135, -0.006, 0.01] },
        { size: [0.022, 0.062, 0.022], pos: [0.18, 0.005, 0.008] },
      ]).unwrap()).unwrap();
      const seamMat = assets.create(Materials.standard({
        baseColor: seamBase,
        emissive: seamEmissive,
        emissiveIntensity: 0,
        roughness: 0.4,
        metallic: 0.05,
      })).unwrap();
      const seamVoxels = world.spawn(
        { component: Transform, data: { pos: [0, 1.87, -2.93] } },
        { component: MeshFilter, data: { assetHandle: seamMesh } },
        { component: MeshRenderer, data: { materials: [seamMat] } },
        { component: Visibility, data: { state: VisibilityStateValue.hidden } },
        tableParent,
      ).unwrap();
      yield () => {
        world.despawn(seamVoxels).unwrap();
        assets.release(seamMat);
        assets.release(seamMesh);
      };
      let glow=0,snap=0;
      const floorLight = world.spawn(
        { component: Transform, data: { pos: [-1.35, 0.48, 3.05] } },
        { component: PointLight, data: { color: linearColor(0xffa860), intensity: 0, range: 3.2 } },
        tableParent,
      ).unwrap();
      yield () => world.despawn(floorLight).unwrap();
      let lastVisionMs = visionEndMs;
      let lastFill = 0;
      const showRecovery = (ms: number) => {
        const elapsedMs = Math.min(ms, visionEndMs);
        if (elapsedMs !== lastVisionMs) {
          postScene({ channel: sceneChannel, type: 'recovery', elapsedMs });
          lastVisionMs = elapsedMs;
        }
        const intensity = recoveryFill(ms);
        if (intensity !== lastFill) {
          world.set(floorLight, PointLight, { intensity }).unwrap();
          lastFill = intensity;
        }
      };
      const hitFeedback = tableHitFeedback(world, assets, tableRoot, boss, cameraRig.billboard);
      yield hitFeedback.dispose;

      // The SDK serializes every scene of the multi-scene GLB with node-0.
      // Use its distinct mesh subassets and their original default material slots.
      const cardAssets = new Map<CardModel, AssetHandle<'mesh'>>(loadedCards);
      const ink = cardInk(world, assets);
      yield ink.dispose;
      const spawnCard = (model: CardModel, parent: EntityHandle) => {
        const handle = cardAssets.get(model);
        if (!handle) throw new Error('Missing original card mesh ' + model);
        return world.spawn(
          { component: Name, data: { value: model } },
          { component: ChildOf, data: { parent } },
          { component: Transform, data: {} },
          { component: MeshFilter, data: { assetHandle: handle } },
          { component: MeshRenderer, data: { materials: ink.materials(model) } },
        ).unwrap();
      };
      const renderedCards = tableCards(world, tableRoot, spawnCard);
      yield renderedCards.dispose;
      const stack = stackSpawner(world, assets, cardAssets.get('BossHole')!, ink.materials('BossHole'));
      const deckPile = tableDeckPile(world, tableRoot, spawnCard, stack);
      yield deckPile.dispose;
      const activeTrumps = tableTrumps(world, assets, tableRoot, parent => spawnCard('BossHole', parent));
      yield activeTrumps.dispose;
      const scores = tableScores(world, assets, tableRoot);
      yield scores.dispose;

      // 血袋架：挂在牌桌根下（走廊阶段整桌隐藏），逐帧驱动排空 / 注满动画。
      const bloodRacks = {
        player: tableBloodRack(world, assets, tableRoot, 'player'),
        boss: tableBloodRack(world, assets, tableRoot, 'boss'),
      };
      yield () => {
        bloodRacks.player.dispose();
        bloodRacks.boss.dispose();
      };
      cameraFocus.bloodFocus = (actor) => bloodRacks[actor].focus();

      // 血袋特写时序：冻结 / 排空血架、挂起结算机位、驱动 Boss 姿态保持。
      const closeup = tableBloodCloseup({
        camera: cameraRig,
        pose,
        racks: bloodRacks,
        recovery(step){
          if(step==='impact')showRecovery(0);
          if(step==='grip')introHands.grip();
          if(step==='rise')introHands.rest(1.9);
          if(step==='reset'){
            introHands.reset();
            showRecovery(Infinity);
          }
        },
        snapshot: () => latestState,
        levelIndex: () => latestState?.levelIndex ?? 0,
      });
      yield closeup.dispose;
      /** 兼容层 `setShot`：非特写机位会打断在途的血袋特写。 */
      const setShot = (shot: CameraShot, seconds?: number) => {
        if (!closeup.beforeShot(shot)) return false;
        return cameraRig.setShot(shot, seconds);
      };

      // 道具模型：桌面端已全量并行加载；手机端先持镇定剂，其余 7 件在 tableReady 后后台并行流式加载。
      const itemAssets = new Map<ItemId, AssetHandle<'scene'>>(loadedEagerItems);
      yield () => {
        for (const handle of itemAssets.values()) assets.release(handle).unwrap();
        itemAssets.clear();
      };
      let deferredItemsPromise: Promise<void> | null = null;
      const startDeferredItems = () => {
        if (deferredItemsPromise || deferredItems.length === 0) return deferredItemsPromise;
        deferredItemsPromise = Promise.all(deferredItems.map(async (item) => {
          const res = await assets.load(config.items[item], 'scene');
          if (!res.ok) return;
          const handle = res.value;
          if (tableDisposed) {
            assets.release(handle).unwrap();
            return;
          }
          itemAssets.set(item, handle);
          if (latestState) {
            itemGrid.sync(latestState);
            supplyTrays.sync(latestState);
          }
        })).then(() => {});
        return deferredItemsPromise;
      };
      const instantiateItem = (item: ItemId, parent: EntityHandle) => {
        const handle = itemAssets.get(item) ?? itemAssets.get('sedative');
        if (!handle) throw new Error('Missing item scene ' + item);
        return assets.instantiate(handle, world, parent).unwrap();
      };

      const buttons = tableButtons(world, assets, tableRoot);
      yield buttons.dispose;
      // 第一人称前景双手（兼容层 buildIntroHands）：挂在牌桌根下，走廊阶段随整桌隐藏。
      const introHands = tableIntroHands(world, assets, tableRoot);
      yield introHands.dispose;

      // 道具使用演出（兼容层 ItemActions）：分项部件、手势、特写机位与残留物。
      const saw=sawStage(world,assets,weaponModel,weaponRoot,cue=>{
        if(cue==='snap'&&!reducedMotion)cameraRig.shake(.011,.16);
        postScene({channel:sceneChannel,type:'sawCue',cue});
      },()=>reducedMotion);
      yield saw.dispose;
      const itemActions = tableItemActions(world, assets, tableRoot, {
        focus: (point, _actor, item) => {
          // 兼容层 `focusItemAction`：沿固定方向退 `distance`，用该件的 fov
          if(item==='gloves'){
            cameraRig.frame({position:[1.15,3.8,3.45],lookAt:[1.15,1.08,0],fov:46},.46);
            return;
          }
          if(item==='saw'){
            cameraRig.frame({position:[point[0]+sawView[0],point[1]+sawView[1],point[2]+sawView[2]],lookAt:point,fov:34},.7);
            return;
          }
          if (item==='magnifier') { setShot('magnify', magnifierTiming.contact); return; }
          const framing = item === 'sedative' ? syringeCamera : itemActionCamera(item);
          const length = Math.hypot(0.06, 0.5, 0.86);
          const direction = [0.06 / length, 0.5 / length, 0.86 / length] as const;
          cameraRig.frame({
            position: [
              point[0] + direction[0] * framing.distance,
              point[1] + direction[1] * framing.distance,
              point[2] + direction[2] * framing.distance,
            ],
            lookAt: point,
            fov: framing.fov,
          }, item === 'sedative' ? .76 : .55);
        },
        rest: () => { setShot('table', 0.8); },
        contact(item) {
          if (item==='hammer' && !reducedMotion) cameraRig.shake(.021,.15);
          if (item!=='saw' && item!=='sedative' && item!=='magnifier')
            postScene({channel:sceneChannel,type:'itemCue',item});
        },
        flip: time=>postScene({channel:sceneChannel,type:'hammerFlip',time}),
        commit(item) {
          if (latestState && (item==='iou'||item==='sedative')) closeup.syncBlood(latestState);
        },
        bossFocus(point,item,landing) {
          if(item==='handcuffs' && landing){
            // Follow the throw to the player's resting wrist.
            cameraRig.frame({position:[.28,2.14,3.26],lookAt:point,fov:36},.58);
            return;
          }
          const low=item==='iou'||item==='saw';
          const high=item==='gloves';
          cameraRig.frame({
            position:high?[.72,3.8,3.45]:[point[0]+.16,low?2.54:1.93,point[2]+(low?1.49:2.08)],
            lookAt:high?[.95,1.08,0]:[point[0],low?1.15:1.48,point[2]],
            fov:high?46:low?36:39,
          },.57);
        },
        // 原生没有独立 ActionHand：直接复用前景双手，所以演出期间保持可见
        restHands: () => {},
        handMotion: (item, grip, support, reach) => introHands.handleItem(item, grip, support, reach),
        beginSaw: saw.begin,
        reducedMotion: () => reducedMotion,
        actionHands: active => introHands.setVisible(!active),
        lensEffect: (shade,focus) => postScene({channel:sceneChannel,type:'lensEffect',shade,focus}),
        syringeCue(cue) {
          if (cue === 'flinch' && !reducedMotion) cameraRig.shake(.009,.17);
          if (cue === 'relief' && latestState) closeup.syncBlood(latestState);
          postScene({channel:sceneChannel,type:'syringeCue',cue});
        },
      });
      yield itemActions.dispose;

      // 道具栏格 + 子弹托盘：同样挂在牌桌根下（完整保留双方栏灯与合并底板，零光照削减）。
      const itemGrid = tableItemGrid(world, assets, tableRoot, instantiateItem,
        (actor, item, model, from, round, level, reading, outcome) => itemActions.start(actor, item, model, from, round, level, reading, outcome),
        false,
        item => itemAssets.has(item));
      itemGrid.setExternalIdle(() => !itemActions.busy);
      const bulletTray = tableBulletTray(world, assets, tableRoot);
      yield () => {
        bulletTray.dispose();
        itemGrid.dispose();
      };
      /** 弹盘特写剩余停留秒数；到点后按兼容层 `scheduleBulletTrayCloseup` 回位。 */
      let trayHoldLeft: number | null = null;
      /** 兼容层 `waitFree`：血袋特写期间到达的 `reload` 先挂起，特写结束后再开镜。 */
      let pendingReload: { readonly live: number; readonly blank: number } | null = null;
      const trumpDecks = tableTrumpDecks(world, assets, tableRoot, parent => spawnCard('BossHole', parent), stack);
      yield trumpDecks.dispose;

      // 补给托盘：桌面左侧两只（玩家左前 / Boss 左后），快照驱动开合。
      const supplyTrays = tableSupplyTrays(world, assets, tableRoot, instantiateItem);
      yield supplyTrays.dispose;

      // 发牌闸门（对齐兼容层 `whenReadyForDeal` 3613-3638）：枪放平、镜头回到桌面机位并落定、
      // 无特写、Boss 姿态归位；兜底 8 秒，任何异常都不能把发牌锁死。
      // 注册后引擎才会走 `queuePlayerAction(150 / 220)`（D12）并在枪弹出到位前挂起枪口选择（D3 前置）。
      interface ReadyWaiter {
        resolve: () => void;
        remaining: number;
      }
      const readyWaiters: ReadyWaiter[] = [];
      /** D3/D13 共用最新快照：拾取命中后按槽位解析道具，不缓存过期语义。 */
      let latestState: GameSnapshot | null = null;

      let targetPickActive = false;
      let targetArmed = false;
      let stealTargeting = false;
      const TARGET_HINT = '点击任一方的血袋架扣下扳机。';
      const STEAL_HINT = '窃贼手套：点击它台面上的一件道具，立即偷走并使用。';
      const postScene = (message: SceneMessage) => port?.postMessage(message);
      // GlobalTransform matrices are column-major. Both transforms are from the
      // same propagation pass. Send X in viewport heights to avoid a stale aspect on resize.
      let lastAnchor: {offsetX:number; y:number; visible:boolean} | undefined;
      const projectDialogue = () => {
        const head=world.get(heads[0]!.entity,GlobalTransform);
        const eye=world.get(camera,GlobalTransform);
        const lens=world.get(camera,Camera);
        if(!head.ok || !eye.ok || !lens.ok) return;
        const h=head.value.world, m=eye.value.world;
        const dx=h[12]!-m[12]!, dy=h[13]!-m[13]!, dz=h[14]!-m[14]!;
        const depth=-(dx*m[8]!+dy*m[9]!+dz*m[10]!);
        const visible=depth>lens.value.near && depth<lens.value.far;
        const scale=visible ? .5/(depth*Math.tan(lens.value.fov/2)) : 0;
        const offsetX=(dx*m[0]!+dy*m[1]!+dz*m[2]!)*scale;
        const y=.5-(dx*m[4]!+dy*m[5]!+dz*m[6]!)*scale;
        if(lastAnchor && lastAnchor.visible===visible && Math.abs(offsetX-lastAnchor.offsetX)<.0005 && Math.abs(y-lastAnchor.y)<.0005)return;
        lastAnchor={offsetX,y,visible};
        postScene({channel:sceneChannel,type:'dialogueAnchor',offsetX,y,visible} satisfies SceneMessage);
      };
      const postHint = (text: string | null) => postScene({ channel: sceneChannel, type: 'hint', text } satisfies SceneMessage);
      type Grant = import('./original/game/GameEngine.ts').ItemGrant;
      let reloadGrant: Grant | undefined;
      let grantGeneration=0;
      let rewardCue: ReturnType<typeof trialRewardCue> | undefined;
      let trialFlicker = 0;
      const presentGrant = async (grant:Grant) => {
        const token=++grantGeneration;
        if (deferredItemsPromise) {
          await deferredItemsPromise;
          if (token !== grantGeneration) return;
        }
        if(grant.reason!=='reload') for(const g of grant.grants) itemGrid.hideGrant(g.actor,g.items);
        const focus=grant.reason==='perfect'?grant.grants[0]?.actor:undefined;
        if (focus && latestState?.trial) {
          // The dealer finishes announcing the score before the reward tray moves.
          await rewardCue?.ready;
          if (token !== grantGeneration) return;
        }
        if(focus) setShot(focus==='player'?'supply':'supplyBoss',.65);
        await supplyTrays.grant(grant,itemGrid.landGrant);
        if(token===grantGeneration && focus && (cameraRig.shot==='supply'||cameraRig.shot==='supplyBoss')) setShot('table',.65);
      };
      const sceneSettled = () =>
        !pendingReload && trayHoldLeft === null && !bulletTray.active &&
        !reloadGrant && !supplyTrays.granting &&
        !gunMotion.motionActive && !saw.restoring &&
        cameraRig.shot === 'table' &&
        cameraRig.settled &&
        !cameraRig.isCloseupShot() &&
        !closeup.active &&
        pose.state() === 'idle';
      const disarmTarget = () => {
        if (!targetArmed) return;
        targetArmed = false;
        postScene({ channel: sceneChannel, type: 'targetArmed', armed: false } satisfies SceneMessage);
        if (latestState?.phase === 'targeting') postHint(null);
      };
      const setSteal = (active: boolean) => {
        if (stealTargeting === active) return;
        if (active) disarmTarget();
        stealTargeting = active;
        itemGrid.setStealHint(active);
        postScene({ channel: sceneChannel, type: 'stealTargeting', active } satisfies SceneMessage);
        postHint(active ? STEAL_HINT : null);
      };
      const refreshPickState = () => {
        const state = latestState;
        const active = !!state && (!state.trial || trialStep(state) === 'result') && state.phase === 'targeting' && state.pendingShot === 'player'
          && !state.paused && !state.inputLocked && sceneSettled();
        if (!active) {
          disarmTarget();
          setSteal(false);
        }
        if (active !== targetPickActive) {
          targetPickActive = active;
          postScene({ channel: sceneChannel, type: 'targetPickReady', ready: active } satisfies SceneMessage);
          postHint(active ? '点击枪 · 决定枪口朝向（对手 / 自己）。' : null);
        }
      };
      const armTarget = () => {
        if (!targetPickActive || targetArmed || stealTargeting) return;
        targetArmed = true;
        // 兼容层 `armTargetPick` → `liftGunForTargeting`：点枪回应的轻抬（运枪途中不叠加）。
        gunMotion.liftForTargeting();
        postScene({ channel: sceneChannel, type: 'targetArmed', armed: true } satisfies SceneMessage);
        postHint(TARGET_HINT);
      };
      const canSteal = () => {
        const state = latestState;
        return !!state && state.phase === 'targeting' && state.pendingShot === 'player'
          && !state.paused && !state.inputLocked && state.unlockedItems.includes('gloves')
          && state.boss.items.some((item) => item !== 'gloves');
      };
      const releaseWaiter = (entry: ReadyWaiter) => {
        const index = readyWaiters.indexOf(entry);
        if (index < 0) return;
        readyWaiters.splice(index, 1);

        entry.resolve();
        refreshPickState();
      };
      const whenReadyForDeal = () => new Promise<void>((resolve) => {
        const entry: ReadyWaiter = {
          resolve,
          remaining: closeup.active?16:8,
        };
        readyWaiters.push(entry);
      });

      // ── 叙事调色层（兼容层 setNarrativeGrade / updateNarrativeGrade / updateLighting）──
      // 雾密度、灯强度与抖动、头部失衡走引擎真实组件；暗角 / 噪点原生没有后期通道，
      // 暗角由界面 DOM 遮罩近似（见 table-controls.ts），噪点由界面画质档位控制。
      const CHAPTER_MOOD = [
        { fog: 0.042, vignette: 0.85, grain: 0.04, flicker: 1, lampDrop: 0 },
        { fog: 0.05, vignette: 0.95, grain: 0.07, flicker: 1.3, lampDrop: 0.3 },
        { fog: 0.06, vignette: 1.05, grain: 0.1, flicker: 1.6, lampDrop: 0.6 },
      ] as const;
      let moodIndex = 0;
      let gradeFog = 0.042;
      let gradeFogTarget = 0.042;
      let gradeVignetteTarget = 0.85;
      let gradeLamp = 1;
      let gradeLampTarget = 1;
      let gradeFlicker = 1;
      let gradeFlickerTarget = 1;
      let gradeSway = 0;
      let gradeSwayTarget = 0;
      let lampDrop = 0;
      let lampDropTarget = 0;
      let lampClock = 0;
      const setGrade = (grade: NarrativeGrade) => {
        if (grade.fog !== undefined) gradeFogTarget = grade.fog;
        if (grade.vignette !== undefined) gradeVignetteTarget = grade.vignette;
        if (grade.lamp !== undefined) gradeLampTarget = grade.lamp;
        if (grade.flicker !== undefined) gradeFlickerTarget = grade.flicker;
        if (grade.sway !== undefined) gradeSwayTarget = grade.sway;
      };
      /** 兼容层 `resetNarrativeGrade`：回到当前章节的常态压力值 */
      const resetGrade = () => {
        const mood = CHAPTER_MOOD[moodIndex]!;
        setGrade({ fog: mood.fog, vignette: mood.vignette, lamp: 1, flicker: mood.flicker, sway: 0 });
      };
      /** 兼容层 `setChapterMood`：换章节压力档位（雾 / 暗角 / 抖幅 / 灯下沉 + 牌桌 fov） */
      const setMood = (levelIndex: number) => {
        const index=Math.min(CHAPTER_MOOD.length-1,Math.max(0,levelIndex));
        if(index!==moodIndex){
          setLamp({color:linearColor([0xffb066,0xff965a,0xff7951][index]!)});
        }
        moodIndex=index;
        cameraFocus.chapterIndex = moodIndex;
        resetGrade();
        lampDropTarget = CHAPTER_MOOD[moodIndex]!.lampDrop;
      };
      const lampPosBuf: [number, number, number] = [0, 0, 0];
      const updateGrade = (delta: number) => {
        lampClock += delta;
        const k = Math.min(1, delta * 2.2);
        door.update(moodIndex,k);
        if (gradeFog !== gradeFogTarget) {
          gradeFog += (gradeFogTarget - gradeFog) * k;
          if (Math.abs(gradeFogTarget - gradeFog) < 1e-6) gradeFog = gradeFogTarget;
          world.set(fog, Fog, { density: gradeFog }).unwrap();
        }
        gradeLamp += (gradeLampTarget - gradeLamp) * k;
        gradeFlicker += (gradeFlickerTarget - gradeFlicker) * k;
        gradeSway += (gradeSwayTarget - gradeSway) * k;
        lampDrop += (lampDropTarget - lampDrop) * k;
        cameraRig.setSway(gradeSway);
        {
          // 兼容层 updateLighting：钨丝灯双频抖动 + 极小幅摆动（复用缓冲数组零 GC）
          const flicker = Math.sin(lampClock * 7.1) * 0.028 + Math.sin(lampClock * 17.3) * 0.018;
          const fade = 0.94 + flicker * gradeFlicker;
          trialFlicker = Math.max(0, trialFlicker - delta);
          setLamp({ intensity: lampBase.intensity * fade * gradeLamp * (trialFlicker > 0 ? .25 : 1) });
          lampPosBuf[0] = Math.sin(lampClock * 0.42) * 0.035;
          lampPosBuf[1] = (lampBase.pos[1] ?? 0) - lampDrop;
          lampPosBuf[2] = -0.05 + Math.cos(lampClock * 0.33) * 0.025;
          world.set(lamp, Transform, { pos: lampPosBuf }).unwrap();
        }
      };

      // ── 叙事导演（兼容层 NarrativeDirector）：分镜 / 调色 / 黑场 / 字幕 ──
      let sessionRef: ReturnType<typeof createTableSession> | null = null;
      /** 导演自己为 t2 / t3 挂起了引擎（兼容层 `narrativePauseRef`） */
      let narrativePausedEngine = false;
      let offerTrial = false;


      const narrative = tableNarrative({
        setShot: (shot, seconds) => {
          if(shot==='introWake')introHands.grip();
          if(shot==='introTable')introHands.rest(1.9);
          setShot(shot, seconds);
        },
        setGrade,
        resetGrade,
        setMood,
        onVisual: (visual) => postScene({
          channel: sceneChannel, type: 'narrative', visual, vignette: gradeVignetteTarget,
        } satisfies SceneMessage),
        onGameStart: (mode) => {
          if (mode === 'intro' && offerTrial) return;
          sessionRef?.dispatch({ type: mode === 'intro' ? 'start' : 'restart' });
        },
        onFinish: () => {
          glow=0;snap=0;introHands.reset();
          world.set(seam,PointLight,{intensity:0}).unwrap();
          world.set(seamVoxels, Visibility, { state: VisibilityStateValue.hidden }).unwrap();
          assets.update(seamMat, Materials.standard({
            baseColor: seamBase,
            emissive: seamEmissive,
            emissiveIntensity: 0,
            roughness: 0.4,
            metallic: 0.05,
          }));
          if (!narrativePausedEngine) return;
          narrativePausedEngine = false;
          sessionRef?.dispatch({ type: 'resume' });
        },
        onAction(action){
          if(action==='headSnap')snap=.38;
          if(action==='sutureGlow'){
            glow=.001;
            world.set(seamVoxels, Visibility, { state: VisibilityStateValue.inherited }).unwrap();
          }
          if(action==='reachHand')introHands.reach();
        },
        onSfx(sfx) {
          postScene({ channel: sceneChannel, type: 'audioCue', cue: sfx } satisfies SceneMessage);
        },
      });
      let queuedNarrative: NarrativeMode | null = null;
      const beginNarrative = (mode: NarrativeMode) => {
        if (narrative.active) return;
        if (narrativePausedEngine) {
          narrativePausedEngine = false;
          sessionRef?.dispatch({ type: 'resume' });
        }
        if (mode === 't2' || mode === 't3') {
          // 兼容层 beginNarrative：章节过渡骑在清层窗口上，先挂起引擎，播完再放行自动补给
          sessionRef?.dispatch({ type: 'pause' });
          narrativePausedEngine = true;
        }
        if (closeup.active) queuedNarrative = mode;
        else narrative.start(mode);
      };
      const deal = tableDeal({
        ready: () => !narrative.active && !queuedNarrative && sceneSettled(),
        cardsBusy: () => renderedCards.busy,
        frame: setShot,
        atTally: () => cameraRig.shot === 'tally' && cameraRig.settled,
        say: (speaker, text) => postScene({ channel:sceneChannel, type:'tallyLine', speaker, text } satisfies SceneMessage),
      });

      let sceneMs = 0, lastTrace = -Infinity;
      let tracing = false, lastKey = '';
      let traceTarget: 'boss' | 'player' = 'boss';
      const trace = (event: string) => {
        if (!tracing || !latestState) return;
        const shot = cameraRig.shot, poseState = pose.state(), hold = closeup.bossPoseHold;
        const key = [shot, cameraRig.settled, poseState, hold, closeup.draining, latestState.phase].join('/');
        if (event === 'frame' && lastKey === key && sceneMs - lastTrace < 50) return;
        lastTrace = sceneMs;
        lastKey = key;
        postScene({channel:sceneChannel, type:'shotTrace', line:JSON.stringify({
          event, ms: Math.round(sceneMs), wall: Date.now(), level:latestState.levelIndex+1,
          phase:latestState.phase, target:traceTarget, hp:latestState[traceTarget].hp,
          shot, cameraBlend:cameraRig.cameraBlend, push:cameraRig.pushDistance,
          pose:poseState, progress:pose.stateProgress(), hold, drain:closeup.draining,
          bags:bloodRacks[traceTarget].levels(),
        })});
        if (event === 'roundStart' || event === 'checkpoint') tracing = false;
      };
      let finishTrump: (() => void) | undefined;
      const releaseTrump = () => {
        finishTrump?.();
        finishTrump = undefined;
      };
      const session = port && createTableSession(port, (event, state) => {
        // beginLevel 重建双方角色后发出 checkpoint。上一层的 deadProne 不会自行回到 idle。
        if (event.type === 'roundStart' || event.type === 'checkpoint') trace(event.type);
        if (event.type === 'checkpoint') {
          releaseTrump();
          deal.reset();
          pendingReload = null;
          trayHoldLeft = null;
          queuedNarrative = null;
          closeup.cancel();
          cameraRig.cancelExecution(0);
          introHands.reset();pose.reset(); arms.reset();
          affliction.reset();
          grantGeneration++;
          rewardCue?.release();
          rewardCue = state.trial ? trialRewardCue() : undefined;
          guideCamera.reset();
          if (!state.trial && latestState?.trial) cameraRig.resetShot(.65);
          reloadGrant=undefined;
          supplyTrays.resetGrant();
          itemGrid.reset();
          itemActions.cancel();
        }
        saw.event(event,state);
        if(event.type==='itemUsed'){
          itemGrid.use(event.actor,event.item,state,event);
          // 兼容层 App.tsx:1141：偷取成功才退出手套选择态（失败时保持可重选）
          if(event.actor==='player'&&event.item==='gloves') setSteal(false);
        }
        if(event.type==='itemsGranted'){
          reloadGrant=event.grant;
          // The engine dispatches this before its next state notification.
          itemGrid.sync(state);
          for(const g of event.grant.grants) itemGrid.hideGrant(g.actor,g.items);
        }
        // 兼容层 playPlayerTableAction:4917 / playBossTableAction:5000：
        // 离开桌面机位或血袋特写期间不触发键帽与按键手（道具演出原生没有对应物）。
        if (event.type === 'playerTableAction' && cameraRig.shot === 'table' && !closeup.active) {
          buttons.press('player', event.action);
        }
        if (event.type === 'bossBark' && cameraRig.shot === 'table' && !closeup.active) {
          if (event.hand && (state.levelIndex === 0 || state.levelIndex === 2)) {
            arms.press(event.action,state.levelIndex===2);
          }
          buttons.press('boss',event.action,event.hand && state.levelIndex===1);
        }
        if (!closeup.active && shouldRespawnBossPose(latestState, state)) pose.spawn(BOSS_VISUAL_LEVEL);
        latestState = state;
        refreshPickState();
        gunMotion.onEvent(event, state);
        if (event.type === 'trumpPlayed') {
          renderedCards.trump(event.actor, event.trump);
          activeTrumps.play(event.actor, event.trump, viewportAspect());
        }
        if (event.type === 'checkpoint') activeTrumps.reset();
        if (event.type === 'state') {
          renderedCards.sync(state);
          activeTrumps.sync(state, viewportAspect());
          scores.sync(state);
          itemGrid.sync(state);
          itemActions.sync(state.paused, state.round, state.levelIndex,
            actor => state[actor === 'player' ? 'boss' : 'player'].gunCuffed);
          cameraFocus.chapterIndex = state.levelIndex;
          // 章节压力档位跟随引擎层号（导演在播时不覆盖，避免打断 t2 / t3 的 mood 分镜）
          if (!narrative.active) setMood(state.levelIndex);
          // 血架同步走特写闸门：特写方在放行排空前整方跳过（兼容层 `syncBlood` 8444-8480）。
          if (!itemActions.pendingRecovery) closeup.syncBlood(state);
          trumpDecks.sync(state.player.trumps.length, state.boss.trumps.length);
          supplyTrays.sync(state);
        }
        // 机位触发映射对齐兼容层 GameCanvas / SceneManager；取景主体尚未就位的机位先不接。
        if (event.type === 'execution') {
          closeup.cancel();
          cameraRig.playExecution(event.lethal && event.target === 'player', reducedMotion);
          traceTarget = event.target;
          tracing = traceEnabled;
          trace('execution');
        }
        if (event.type === 'reload') {
          // 兼容层 `scheduleBulletTrayCloseup` 的 `waitFree`：血袋特写期间挂起，特写结束后再开镜。
          pendingReload = { live: event.live, blank: event.blank };
        }
        if (event.type === 'levelClear') {
          closeup.setResolutionShot('victory', 1.4);
          // 兼容层 handleEventNarrative：清层窗口播章节过渡（t2 / t3），期间挂起引擎
          if (event.level === 1) beginNarrative('t2');
          else if (event.level === 2) beginNarrative('t3');
        }
        // 补给在桌面左侧托盘里进行：切到托盘机位，候选道具由快照驱动升起。
        if (event.type === 'supplyOffer') setShot('supply', 1.2);
        if (event.type === 'bossSupply') setShot('supplyBoss', 1.0);
        if (event.type === 'gameOver') {
          closeup.setResolutionShot(event.winner === 'boss' ? 'death' : 'victory', 1.6);
          // 兼容层 handleEventNarrative：胜利先播 3D 结局 B，结束后由前端接续赎契
          if (event.winner === 'player') beginNarrative('endingB');
        }
        if (event.type === 'shot') {
          // 兼容层 playShot（2111-2186）：先让 Boss 倒地，再决定播血袋特写还是直接回位，最后才是镜头抖动。
          const live = event.chamber === 'live';
          if (live && event.target === 'boss') {
            const bossHpAfter = state.boss.hp;
            // 兼容层 playShot 2148-2151：实弹打 Boss 时先整身闪白 + 血雾，再触发姿态。
            hitFeedback.hit();
            pose.triggerHit({
              level: BOSS_VISUAL_LEVEL, damage: event.damage,
              hpAfter: bossHpAfter, maxHp: state.boss.maxHp,
              // 兼容层 playShot 2157-2158：L2 受控踉跄 / L3 悬吊挣扎；
              // 特写的撑桌（`holdBeforePlant`）与悬吊（`holdBeforeStill`）分支依赖这两个标志。
              controlled: state.levelIndex === 1 && bossHpAfter > 0,
              suspended: state.levelIndex === 2 && bossHpAfter > 0,
            });
          }
          const hpAfter = event.target === 'player' ? state.player.hp : state.boss.hp;
          // `damage <= 0`（空包）不播特写，按兼容层 `resetShot(1.1)` 回桌面机位（同样会打断在途特写）。
          if (!closeup.play(event.target, hpAfter, event.damage, reducedMotion)) setShot('table', 1.1);
          else closeup.update(0);
          trace('shot');
          cameraRig.shake(live ? 0.11 : 0.018, live ? 0.6 : 0.3);
        }
      }, {
        onSkip: () => { cameraRig.cancelExecution(0.85); trace('skip'); },
        presentation: whenReadyForDeal,
        dealPresentation: deal.wait,
        itemPresentation: itemGrid.waitForAction,
        bossTrumpPresentation: () => new Promise<void>(resolve => { finishTrump = resolve; }),
        grantPresentation: presentGrant,
      });
      sessionRef = session;
      // 先放行所有挂起的闸门再销毁会话：引擎 `await gate()` 不会吊住已销毁的实例。
      yield () => {
        grantGeneration++;
        rewardCue?.release();
        rewardCue = undefined;
        releaseTrump();
        deal.reset();
        for (const entry of [...readyWaiters]) releaseWaiter(entry);
      };
      if (session) yield () => session.dispose();
      // 场景销毁前清掉叙事画面，避免界面残留黑场 / 字幕
      yield () => narrative.reset();
      // 界面在 port 另一端：点枪 / 手套按钮先到这里切换场景私有态，不直接改引擎状态。
      let mouseInside = false;
      let lastHover: ItemHover | null = null;
      const showHover = (hover: ItemHover | null) => {
        if (lastHover === hover) return;
        if (lastHover && hover && lastHover.actor === hover.actor && lastHover.index === hover.index &&
            lastHover.item === hover.item && lastHover.steal === hover.steal && lastHover.x === hover.x && lastHover.y === hover.y) return;
        lastHover = hover;
        itemGrid.setHover(hover);
        postScene({ channel: sceneChannel, type: 'itemHover', hover });
      };

      let resumeTable = false;
      const onSceneControl = ({ data }: MessageEvent<unknown>) => {
        if (data && typeof data === 'object' && 'channel' in data && data.channel === 'blood-ante.platform'
            && 'paused' in data && typeof data.paused === 'boolean') {
          if (platformPaused === data.paused) return;
          platformPaused = data.paused;
          if (platformPaused) {
            resumeTable = !!latestState && !latestState.paused && latestState.phase !== 'idle';
            if (resumeTable) sessionRef?.dispatch({ type: 'pause' });
          } else if (resumeTable) {
            resumeTable = false;
            sessionRef?.dispatch({ type: 'resume' });
          }
          return;
        }
        if (!isSceneControlMessage(data)) return;
        if (data.type === 'trialMove') {
          guideCamera.move(data.shot, data.id, viewportAspect(), reducedMotion);
        } else if (data.type === 'trialSnap') {
          guideCamera.finish(data.id);
        } else if (data.type === 'trialReward') {
          if (latestState?.trial && latestState.phase === 'resolving') rewardCue?.release();
        } else if (data.type === 'trialFlicker') {
          if (!reducedMotion) trialFlicker = .15;
        } else if (data.type === 'motionSettings') {
          reducedMotion = data.reduced;
          traceEnabled = data.trace;
          if (reducedMotion) cameraRig.cancelExecution(0);
        } else if (data.type === 'hoverBoundary') {
          mouseInside = data.inside;
          hoverSample = undefined;
          if (!mouseInside) showHover(null);
        } else if (data.type === 'armTarget') armTarget();
        else if (data.type === 'enterSteal') {
          if (canSteal()) setSteal(true);
        } else if (data.type === 'cancelSteal') setSteal(false);
        else if (data.type === 'beginNarrative' && !narrative.active) {
          offerTrial = data.mode === 'intro' && data.offerTrial === true;
          beginNarrative(data.mode);
        }
        else if (data.type === 'skipNarrative') narrative.skip();
      };
      port?.addEventListener('message', onSceneControl);
      port?.start();
      yield () => port?.removeEventListener('message', onSceneControl);
      const bossPosBuf: [number, number, number] = [0, 0, 0];
      const bossQuatBuf: [number, number, number, number] = [0, 0, 0, 1];
      const headPosBuf: [number, number, number] = [0, 0, 0];
      const headQuatBuf: [number, number, number, number] = [0, 0, 0, 1];
      const bossCapHeight = (action: 'hit' | 'stand') => buttons.capHeight('boss', action);
      const armCtxBuf = { poseIdle: true, atTable: true, closeup: false };
      const armPoseBuf = {
        state: 'idle' as ReturnType<BossPoseController['state']>,
        progress: 0,
        pos: bossPosBuf,
        rotation: bossQuatBuf,
        airWeight: 0,
      };
      updateTable = (delta) => {
          if(latestState?.paused&&!narrativePausedEngine)return;
          if(glow){
            glow=Math.min(1,glow+delta/2);
            const pulse = 0.85 + 0.15 * Math.sin(sceneMs * 0.009);
            world.set(seam,PointLight,{intensity:glow*3.8*pulse}).unwrap();
            assets.update(seamMat, Materials.standard({
              baseColor: seamBase,
              emissive: seamEmissive,
              emissiveIntensity: glow * 5.6 * pulse,
              roughness: 0.4,
              metallic: 0.05,
            }));
          }
          renderedCards.update(delta);
          deckPile.update(delta);
          activeTrumps.update(delta);
          scores.update(delta);
          if (finishTrump && !renderedCards.busy && !activeTrumps.busy && !scores.busy) releaseTrump();
          itemGrid.update(latestState?.paused ? 0 : delta);
          itemActions.update(latestState?.paused ? 0 : delta);
          bloodRacks.player.update(delta);
          bloodRacks.boss.update(delta);
          // 兼容层 `waitFree`：血袋特写期间弹盘不收盘。
          bulletTray.holdClose(closeup.active);
          bulletTray.update(delta);
          // 兼容层 `cueBulletTrayReveal`：滑轨声在首颗弹壳开始升起的那一帧发，空仓不报。
          if (bulletTray.takeRevealCue()) {
            postScene({ channel: sceneChannel, type: 'audioCue', cue: 'bulletTrayReveal' } satisfies SceneMessage);
          }
          // 实弹命中反馈逐帧推进（闪白衰减 / 血珠重力 / 血雾扩散 / 命中红光）。
          hitFeedback.update(delta);
          if(reloadGrant && !pendingReload && trayHoldLeft===null && !bulletTray.active &&
            !closeup.active && cameraRig.shot==='table' && cameraRig.settled){
            const grant=reloadGrant;
            reloadGrant=undefined;
            void presentGrant(grant);
          }
          supplyTrays.update(latestState?.paused && !narrativePausedEngine ? 0 : delta);
          // 兼容层 `cueSupplyTrayRise`：托盘音在玩家托盘载着道具升回桌面那一帧发。
          if (supplyTrays.takeRiseCue()) {
            postScene({ channel: sceneChannel, type: 'audioCue', cue: 'supplyTrayRise' } satisfies SceneMessage);
          }
          const aspect = viewportAspect();
          trumpDecks.layout(aspect);
          if (pendingReload && !closeup.active) {
            const { live, blank } = pendingReload;
            pendingReload = null;
            trayHoldLeft = bulletTray.holdSeconds(bulletTray.reveal(live, blank));
            // A reload and execution can be dispatched in the same frame.
            if (cameraRig.shot !== 'execute') setShot('bulletTray', 0.45);
          }
          if (trayHoldLeft !== null) {
            trayHoldLeft -= delta;
            if (trayHoldLeft <= 0 && !closeup.active) {
              trayHoldLeft = null;
              if (cameraRig.shot === 'bulletTray') setShot('table', 0.55);
            }
          }
          // 叙事调色与导演：用户按 Esc 暂停时导演冻结；导演自己为 t2 / t3 挂起引擎时照常推进。
          updateGrade(delta);
          if (queuedNarrative && !closeup.active && cameraRig.settled) {
            narrative.start(queuedNarrative);
            queuedNarrative = null;
          }
          narrative.update(delta);
          // 特写序列逐帧推进（兼容层用 `setTimeout` 轮询）；放在相机更新之前，本帧即可生效。
          closeup.update(delta);
          if (closeup.playerElapsedMs !== null) showRecovery(closeup.playerElapsedMs);
          cameraRig.focusTrump(!!latestState?.bossTrump && !reducedMotion, delta);
          cameraRig.update(delta);
          const arrived = guideCamera.update(aspect, reducedMotion);
          if (arrived !== undefined) postScene({channel:sceneChannel, type:'trialArrived', id:arrived});
          projectDialogue();
          // Wait for the cutaway to finish so the restoration is visible.
          saw.update(latestState?.paused ? 0 : delta, !closeup.active && cameraRig.settled && cameraRig.shot !== 'execute');
          gunMotion.update(delta);
          refreshPickState();
          deal.update(delta);
          if (readyWaiters.length > 0) {
            const settled = sceneSettled();
            for (let i = readyWaiters.length - 1; i >= 0; i -= 1) {
              const entry = readyWaiters[i];
              if (entry && (settled || (!closeup.active && pose.state() === 'idle' && (entry.remaining-=delta)<=0))) releaseWaiter(entry);
            }
          }
          if (!closeup.bossPoseHold) pose.update(delta);
          sceneMs += delta * 1000;
          trace('frame');
          const sample = pose.sample();
          const { y, z, pitch, headPitch } = sample;
          // 前景双手跟正常 Update / 导演时钟推进，不受场景拾取系统叙事提前返回影响
          introHands.update(delta);
          snap=Math.max(0,snap-delta);
          const third=latestState?.levelIndex===2;
          const alive=!!latestState && (latestState.boss.hp>0||latestState.phase==='reloading');
          const rig=stage.prepare(delta,third,third&&alive,lampClock,y,z);
          buttons.setSuspension(third?rig.weight:0);
          const angle=rig.weight*Math.PI;
          const breath=.009*Math.sin(lampClock*1.7);
          const gesture=itemActions.bossPose;
          const tilt=pitch+angle;
          const pivot = BOSS_POSE_PROFILES[BOSS_VISUAL_LEVEL]!.pivotY;
          quat.fromEuler(tmpBodyQ, tilt, angle + sample.yaw, sample.roll, 'XYZ');
          const x = tmpBodyQ[0]!, qy = tmpBodyQ[1]!, qz = tmpBodyQ[2]!, w = tmpBodyQ[3]!;
          bossPosBuf[0] = rig.sway;
          bossPosBuf[1] = bossPosition[1]+y+breath+rig.lift+2*pivot*(x*x+qz*qz);
          bossPosBuf[2] = bossPosition[2]+z+(gesture?.lean??0)-2*pivot*(qy*qz+w*x);
          bossQuatBuf[0] = x; bossQuatBuf[1] = qy; bossQuatBuf[2] = qz; bossQuatBuf[3] = w;
          world.set(boss, Transform, { pos: bossPosBuf, quat: bossQuatBuf }).unwrap();
          const curPoseState = pose.state();
          armCtxBuf.poseIdle = curPoseState === 'idle';
          armCtxBuf.atTable = cameraRig.shot === 'table';
          armCtxBuf.closeup = closeup.active;
          armPoseBuf.state = curPoseState;
          armPoseBuf.progress = pose.stateProgress();
          armPoseBuf.airWeight = third&&alive?rig.weight:0;
          arms.update(latestState?.paused ? 0 : delta, sample,
            ACTIVE_ARM_STATES.has(curPoseState),
            latestState?.levelIndex === 0,
            bossCapHeight,
            armCtxBuf,
            armPoseBuf,gesture);
          const second=latestState?.levelIndex===1 && alive;
          const idle=curPoseState==='idle';
          const tiltRoll=affliction.update(delta,second,idle&&!reducedMotion&&!closeup.active);
          const t=lampClock;
          const sweep=Math.sin(t*.37)*.55+Math.sin(t*.19+2.3)*.45;
          const glance=Math.max(0,Math.sin(t*.165-.6))**6;
          const scan=second&&!reducedMotion&&!gesture;
          const gazeYaw=scan?sweep*(1-glance)*.20+Math.sin(t*.83)*.012:0;
          const gazePitch=third&&alive&&idle?-.025:scan?Math.cos(t*.29)*.045-glance*.05:0;
          const snapOffset = snap > 0 ? .27*Math.sin(Math.PI*snap/.38) : 0;
          for (let hi = 0; hi < heads.length; hi += 1) {
            const head = heads[hi]!;
            // The original shifts Head along parent-local +Z before counter-rotating it.
            // Rebuild from the bind position every frame, including when the rig lowers.
            headPosBuf[0] = head.origin[0];
            headPosBuf[1] = head.origin[1];
            headPosBuf[2] = head.origin[2]+suspendedHeadClearance*rig.weight;
            world.set(head.entity, Transform, {
              pos: headPosBuf,
              quat: headAfterInto(headQuatBuf, head.rest,
                headPitch-snapOffset+(gesture?.reach??0)*.13+(gazePitch-angle)*sample.lookWeight,
                sample.headYaw+(gazeYaw-angle)*sample.lookWeight,sample.headRoll+tiltRoll),
            }).unwrap();
          }
          // 腿部骨骼与链环要等 Boss 整体姿态写完再算，链条末端才不会拖后一帧。
          legs.update(sample, rig.weight);
          stage.updateChains();
      };

      // D3 / D13 场景拾取：输入坐标已是 drawing-buffer 像素、左上原点 y-down；
      // 道具只检测栏格与模型，其他场景交互沿用全场拾取。
      const isDescendantOf = (world: World, entity: EntityHandle, ancestor: EntityHandle) => {
        let current = entity;
        for (let depth = 0; depth < 64; depth += 1) {
          if (current === ancestor) return true;
          const parent = world.get(current, ChildOf);
          if (!parent.ok || parent.value.parent === null) return false;
          current = parent.value.parent;
        }
        return false;
      };
      let hoverSample: { state: GameSnapshot; x: number; y: number; steal: boolean; w: number; h: number } | undefined;
      const pointerDowns = new Map<number, { readonly x: number; readonly y: number; readonly pointerType: string; readonly pick: TablePick | undefined }>();
      pickTable = () => {
          // 兼容层 updatePlayerButtonPress / updateBossButtonPress 在场景循环里逐帧推进，
          // 只按机位 / 特写 / 道具演出收起；叙事期间同样要跑完在途按压并按机位隐藏。
          if (platformPaused) return;
          const dt = latestState?.paused ? 0 : world.getResource(Time).delta;
          // 兼容层 updatePlayerButtonPress:4971-4975 只判机位 / 特写；updateBoss:3962-3966 额外判姿态
          const atTable = cameraRig.shot === 'table' && !closeup.active;
          const bossAtTable = atTable && pose.state() === 'idle';
          // 叙事期间不响应场景点击（兼容层：叙事激活时桌面动作全部让位）
          if (corridorActive || !session || !latestState || narrative.active) {
            showHover(null);
            pointerDowns.clear();
            buttons.animateHands(dt, atTable, bossAtTable);
            buttons.update(dt, false, false);
            return;
          }
          // 机位 / 特写 / 道具演出收起在尺寸检查之前推进，避免缓冲尺寸异常时按键手冻结。
          buttons.animateHands(dt, atTable, bossAtTable);
          const size = gameHost.drawingBufferSize?.();
          if (!size || size.width <= 0 || size.height <= 0) return;
          const input = world.getResource<InputSnapshot>(INPUT_SNAPSHOT_RESOURCE_KEY);
          const canPlay = latestState.phase==='playerTurn' && !latestState.paused && !latestState.inputLocked &&
            !targetArmed && !stealTargeting && cameraRig.shot==='table' &&
            cameraRig.settled && !closeup.active;
          const busted=latestState.player.hand.busted;
          const lesson = trialStep(latestState);
          const suggested = lesson === 'trump' ? 'deck' : lesson === 'hit' ? 'hit'
            : lesson === 'stand' || lesson === 'confirm' ? 'stand' : undefined;
          const pickKey=(x:number,y:number): TablePick | undefined => {
            if (!canPlay) return;
            const pointer=viewportToWorld(world,camera,x,y,size.width,size.height);
            if (!pointer) return;
            if (trumpDecks.pick(pointer)) return !lesson || suggested === 'deck' ? 'deck' : undefined;
            const action=buttons.pick(pointer);
            if (lesson && action !== suggested && !(lesson === 'hit' && action === 'stand')) return;
            return busted && action==='hit' ? undefined : action;
          };
          let click: { readonly x: number; readonly y: number; readonly pick: TablePick | undefined } | null = null;
          for (const event of input.pointerEvents) {
            if (event.phase === 'down') {
              // 同帧按下又松开时，帧末已不再按住。保留左键按下沿，抬起仍须通过 justReleased。
              if (event.pointerType === 'mouse' && !input.mouse.button(0) && !input.mouse.justPressed(0)) continue;
              pointerDowns.set(event.pointerId, { x: event.x, y: event.y, pointerType: event.pointerType, pick:pickKey(event.x,event.y) });
            } else if (event.phase === 'up') {
              const down = pointerDowns.get(event.pointerId);
              pointerDowns.delete(event.pointerId);
              if (!down || down.pointerType !== event.pointerType) continue;
              if (event.pointerType === 'mouse' && !input.mouse.justReleased(0)) continue;
              // Touch drift scales with the render buffer (floor 28 buffer px on high-DPR thumbs).
              // Both ends of a table tap still have to hit the same mesh, even at high DPR.
              const slop = event.pointerType === 'touch' ? Math.max(28, size.height * .03) : 6;
              if (Math.hypot(event.x - down.x, event.y - down.y) > slop) continue;
              if (!click) click = { x: event.x, y: event.y, pick:down.pick };
            } else if (event.phase === 'cancel') {
              pointerDowns.delete(event.pointerId);
            }
          }
          const state = latestState;
          // 无按键的鼠标移动不进 pointerEvents，位置由引擎快照提供。静止时只在快照或机位切换后重新拾取。
          const mouse = input.mouse.position;
          const over = mouseInside && mouse ? pickKey(mouse.x,mouse.y) : undefined;
          buttons.update(dt,canPlay,busted,over ?? suggested,pointerDowns.values().next().value?.pick);
          trumpDecks.hover(dt,over==='deck' || suggested==='deck');
          if (lesson === 'heal') itemGrid.setHover({ actor: 'player', index: 0 });
          if (click?.pick && click.pick===pickKey(click.x,click.y)) {
            if (lesson) postScene({channel:sceneChannel,type:'trialPick',pick:{type:click.pick}});
            else if (click.pick==='deck') postScene({channel:sceneChannel,type:'openTrump'});
            else session.dispatch({type:click.pick});
            return;
          }
          if (!mouseInside || !mouse || targetArmed || state.paused || state.inputLocked || !state.started ||
              state.phase === 'execution' || state.phase === 'gameOver' || state.phase === 'victory' ||
              cameraRig.shot !== 'table' || !cameraRig.settled) {
            hoverSample = undefined;
            showHover(null);
          } else if (!hoverSample || hoverSample.state !== state || hoverSample.x !== mouse.x || hoverSample.y !== mouse.y ||
              hoverSample.steal !== stealTargeting || hoverSample.w !== size.width || hoverSample.h !== size.height) {
            hoverSample = { state, x: mouse.x, y: mouse.y, steal: stealTargeting, w: size.width, h: size.height };
            const ray = viewportToWorld(world, camera, mouse.x, mouse.y, size.width, size.height);
            const at = ray && itemGrid.pickSlot(ray);
            const item = at && state[at.actor].items[at.index];
            const allowed = at && item && (!stealTargeting || (at.actor === 'boss' ? item !== 'gloves' : item === 'gloves'));
            showHover(allowed ? { actor: at.actor, index: at.index, item, steal: stealTargeting,
              x: mouse.x / size.width, y: mouse.y / size.height } : null);
          }
          if (!click) return;
          const canUseItem = !targetArmed && state.phase === 'targeting' && state.pendingShot === 'player' && !state.paused && !state.inputLocked;
          const pointerRay = canUseItem ? viewportToWorld(world, camera, click.x, click.y, size.width, size.height) : undefined;
          const slot = pointerRay ? itemGrid.pickSlot(pointerRay) : null;
          const itemAt = (entry: NonNullable<typeof slot>) =>
            entry.actor === 'boss' ? state.boss.items[entry.index] : state.player.items[entry.index];

          if (stealTargeting) {
            if (!slot) return;
            const item = itemAt(slot);
            if (slot.actor === 'boss' && item !== undefined && item !== 'gloves') {
              const action: TableAction = { type: 'item', item: 'gloves', target: item };
              // 兼容层 App.tsx:1141：只有偷取成功才退出选择态；偷到的道具当前无法使用（引擎放回道具、不消耗手套）时
              // 保持可重选。成功由引擎的 `itemUsed` 事件确认。
              session.dispatch(action);
            } else if (slot.actor === 'player' && item === 'gloves') {
              setSteal(false);
            } else {
              postHint('点击它台面上的一件道具，或点回自己的手套取消。');
            }
            return;
          }

          if (!slot && targetPickActive) {
            // 两段式选择走定向射线测试（兼容层 SceneManager.ts:8104-8115）：
            // 点过枪之后只认血袋架；没点枪时只认枪。都不命中就继续走下面的台面点击。
            const targetRay = viewportToWorld(world, camera, click.x, click.y, size.width, size.height);
            if (!targetRay) return;
            if (targetArmed) {
              const rackActor = hitsSubtree(targetRay, bloodRacks.player.pickEntity) ? 'player'
                : hitsSubtree(targetRay, bloodRacks.boss.pickEntity) ? 'boss' : null;
              if (rackActor) {
                const action: TableAction = { type: 'target', actor: rackActor };
                if (lesson) postScene({channel:sceneChannel,type:'trialPick',pick:action});
                else {
                  session.dispatch(action);
                  disarmTarget();
                }
              }
              return;
            }
            if (!stealTargeting && (hitsSubtree(targetRay, gunPick) || hitsSubtree(targetRay, weaponRoot))) {
              if (lesson) postScene({channel:sceneChannel,type:'trialPick',pick:{type:'arm'}});
              else armTarget();
              return;
            }
          }

          // 道具在选枪口前仍可用（兼容层 `handlePointerUp` 8114）；点玩家手套进入 D13。
          if (!slot) return;
          const item: ItemId | undefined = itemAt(slot);
          if (item === undefined || !state.unlockedItems.includes(item)) return;
          if (slot.actor === 'player' && item === 'gloves') {
            if (canSteal()) setSteal(true);
            else postHint('它身上没有可以偷取的道具。');
          } else if (slot.actor === 'player') {
            if (lesson) postScene({channel:sceneChannel,type:'trialPick',pick:{type:'item'}});
            else session.dispatch({ type: 'item', item });
          }
      };
      yield () => pointerDowns.clear();
      readTable = () => ({
          heads: heads.length, headPitch: pose.sample().headPitch,
          cameraSettled: cameraRig.settled, cardsBusy: renderedCards.busy,
          reloadBusy: !!pendingReload || trayHoldLeft !== null || bulletTray.active,
          grantBusy: !!reloadGrant || supplyTrays.granting, dealPending: deal.active,
          bossPose: pose.state(), bossProgress: pose.stateProgress(), levelIndex: latestState?.levelIndex,
          trial: latestState?.trial ?? null, phase: latestState?.phase ?? 'idle',
          lesson: latestState ? trialStep(latestState) : null, targetPickActive, targetArmed,
          items: latestState?.player.items.slice() ?? [], itemAction: itemActions.presentation,
          locked: latestState?.inputLocked ?? true, revealed: latestState?.cylinder.revealed ?? null,
          sawAppearance: saw.appearance, sawBoost: latestState?.player.sawBoost ?? 0,
          playerHp: latestState?.player.hp ?? 0, total: latestState?.player.hand.total ?? 0,
          goal: latestState?.roundTarget ?? 21, round: latestState?.round ?? 0,
          bossTrump: latestState?.bossTrump?.trump ?? null, resolvingTrump: !!finishTrump,
          shot: cameraRig.shot, cameraY: cameraRig.position[1], recoveryMs: closeup.playerElapsedMs,
      });
      if (earlySeed) session?.dispatch(earlySeed);
      tableReady = true;
      startDeferredProps();
      void startDeferredItems();
      };
      port.addEventListener('message', warmTable);
      port.start();
      // 走廊场景实例化完成后，确定平台（手机 UA 或非 Mac 桌面）立刻并行起跑牌桌预备，
      // 消除等待 UI 挂载与 sync 消息往返的 3–5 秒空窗期（Mac 因可能为 iPadOS 等 sync 确认触控点）。
      const ua = nav?.userAgent ?? '';
      if (mobileTable || (ua.length > 0 && !/Macintosh/i.test(ua))) {
        startTableWarmup();
      }

    });
  },
};

export default definePack({
  schemaVersion: '2.0.0',
  plugins: true,
  packageId: probePackage,
  build: () => ok({
    'plugin/compatibility': {
      kind: 'plugin',
      module: { specifier: './probe.pack.ts', export: 'probe' },
      config: {
        bossScenes: sources.boss.map((guid) => ({ $asset: guid })),
        weaponScene: { $asset: sources.shotgun },
        roomScene: { $asset: sources.room },
        mobileRoomScene: { $asset: sources.mobileRoom },
        props: Object.fromEntries(Object.entries(sources.props).map(([key, guid]) => [key, { $asset: guid }])),
        tableScene: { $asset: sources.table },
        mobileTableScene: { $asset: sources.mobileTable },
        corridorScene: { $asset: sources.corridor },
        mobileCorridorScene: { $asset: sources.mobileCorridor },
        audio: Object.fromEntries(Object.entries(sources.audio).map(([cue, guid]) => [cue, { $asset: guid }])),
        cards: Object.fromEntries(Object.entries(cards).map(([card, guid]) => [card, { $asset: guid }])),
        items: Object.fromEntries(Object.entries(sources.items).map(([item, guid]) => [item, { $asset: guid }])),
      },
    },
  }),
});
