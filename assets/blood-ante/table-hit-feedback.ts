import type { AssetRegistry } from '@forgeax/engine/assets-runtime';
import type { EntityHandle, World } from '@forgeax/engine/ecs';
import { packInterleavedVertexAttributes } from '@forgeax/engine/geometry';
import {
  Materials,
  MeshFilter,
  MeshRenderer,
  PointLight,
  Visibility,
  VisibilityStateValue,
} from '@forgeax/engine/render';
import { ChildOf, GlobalTransform, Name, Transform } from '@forgeax/engine/scene';
import type { AssetHandle } from '@forgeax/engine/types';
import { paintedTexture } from './table-buttons.ts';
import { linearColor } from './table-layout.ts';

/**
 * 原生实弹命中反馈：Boss 整身闪白 + 血珠飞溅 + 血雾 + 命中红光。
 *
 * 对齐兼容层 `src/scene/SceneManager.ts`：
 * - `playShot` 2148-2151：实弹打 Boss 时依次 `bossHitPoint` → `flashBoss()` → `spawnBlood(origin)`；
 * - `flashBoss` / `restoreBossFlash`（2188-2215）+ 逐帧衰减（4002-4009）：
 *   `BOSS_FLASH_LIFE = 0.16`、`BOSS_FLASH_COLOR = 0xffffff`、`BOSS_FLASH_PEAK = 0.09`，
 *   自发光按 `原值.lerp(白, k² · 0.09)` 衰减（`k = 剩余寿命 / 0.16`）；再次命中前先把原值还回去；
 * - `bossHitPoint`（5474-5487）：优先取随动画移动的 `BossHitPoint` 标记，否则按胸高常量换算；
 * - `buildBloodBurst`（5450-5472）：80 颗血珠，`PointsMaterial` 加色、关深度写入、`size 0.16` 世界衰减；
 * - `spawnBlood` / `updateBlood`（5519-5595）：初速 `x = (rand - 0.5) · 1.6` / `y = rand · 1.2 - 0.15` /
 *   `z = 0.6 + rand · 2.6`（z 朝镜头喷），重力 `-3.2 · dt`，寿命 0.95s，
 *   不透明度 `0.95 · (life / 0.95)^0.7`；血雾 `dust` 精灵加色，尺寸 `0.55 → 0.55 + t · 1.3`，
 *   不透明度 `0.8 · (1 - t)^1.4`，寿命 0.7s；命中瞬间 `pulseImpactLight(0xff2a14, 16, 4.5, origin, 0.15, 0.3)`；
 * - `pulseImpactLight`（5489-5517）：复用同一盏预建点光，强度 `intensity · (1 - t)²`，结束归零。
 *
 * 已知差异（需截图确认）：
 * - 血珠和雾使用两个面向镜头的三角形批次，复用 TextureFactory.drawDust 渐变；
 * - 兼容层 `toneMapped: false` 在引擎 unlit 材质上没有对应开关，曝光 / 色调映射仍按相机设置生效；
 * - 兼容层只遍历 `bossGroup` 里的 `MeshStandardMaterial`；原生按 Boss 子树的 `MeshRenderer` 材质句柄打补丁，
 *   导入材质未声明 `emissive` 值的不参与闪白（保持原样）。
 */

type Vector = readonly [number, number, number];

/** 兼容层 `BLOOD_PARTICLE_COUNT`（671） */
const BLOOD_PARTICLE_COUNT = 80;
/** 兼容层 `BOSS_FLASH_LIFE`（674） */
const BOSS_FLASH_LIFE = 0.16;
/** 兼容层 `BOSS_FLASH_PEAK`（680） */
const BOSS_FLASH_PEAK = 0.09;
/** 兼容层 `buildBloodBurst` 的 `size: 0.16`（5459） */
const BLOOD_POINT_SIZE = 0.16;
/** 兼容层 `spawnBlood` 的 `this.bloodLife = 0.95`（5520） */
const BLOOD_LIFE = 0.95;
/** 兼容层 `spawnBlood` 的 `this.bloodMistLife = 0.7`（5559） */
const MIST_LIFE = 0.7;
/** 兼容层 `buildBloodBurst` 的 `color: 0xff2414`（5458） */
const BLOOD_COLOR = 0xff2414;
/** 兼容层血雾 `color: 0xa31208`（5541） */
const MIST_COLOR = 0xa31208;
/** 兼容层 `pulseImpactLight(0xff2a14, 16, 4.5, origin, 0.15, 0.3)`（5562） */
const IMPACT_COLOR = 0xff2a14;
const IMPACT_INTENSITY = 16;
const IMPACT_RANGE = 4.5;
const IMPACT_Z_OFFSET = 0.15;
const IMPACT_DURATION = 0.3;
/** 兼容层 `updateBlood` 的重力 `3.2`（5573） */
const BLOOD_GRAVITY = 3.2;

/**
 * 兼容层 `bossHitPoint` 的常量回退（5478-5486）：
 * `BOSS_BUST_BASE_Y = 0.26`、`BOSS_BUST_HEIGHTS[0] = 2.15`、`BOSS_CHEST_RATIO = 0.64`、`BOSS_Z = -3.4`。
 */
const BOSS_HIT_FALLBACK: Vector = [0, 0.26 + 2.15 * 0.64, -3.4 + 0.62];

interface FlashEntry {
  readonly handle: AssetHandle<'material'>;
  /** 导入材质的原自发光（线性 RGB）；缺失时该材质不参与闪白 */
  readonly emissive: readonly number[];
}

const asVector3 = (value: unknown): Vector | null => {
  if (!Array.isArray(value) && !ArrayBuffer.isView(value)) return null;
  const list = Array.from(value as ArrayLike<number>);
  if (list.length < 3 || list.some((entry) => typeof entry !== 'number' || !Number.isFinite(entry))) return null;
  return [list[0]!, list[1]!, list[2]!];
};

export function tableHitFeedback(
  world: World,
  assets: AssetRegistry,
  parent: EntityHandle,
  bossRoot: EntityHandle,
  view: {right: number[]; up: number[]; tanHalfFov: number},
) {
  const meshes: AssetHandle<'mesh'>[] = [];
  const materials: AssetHandle<'material'>[] = [];
  const entities: EntityHandle[] = [];

  /** 命中反馈自有的实体：D3 拾取必须忽略（引擎 `pick()` 不看 Visibility）。 */
  const owned = new Set<EntityHandle>();

  const spawn = (
    mesh: AssetHandle<'mesh'>,
    material: AssetHandle<'material'>,
  ): EntityHandle => {
    const entity = world.spawn(
      { component: ChildOf, data: { parent } },
      { component: Transform, data: { pos: BOSS_HIT_FALLBACK } },
      { component: MeshFilter, data: { assetHandle: mesh } },
      { component: MeshRenderer, data: { materials: [material] } },
      { component: Visibility, data: { state: VisibilityStateValue.hidden } },
    ).unwrap();
    entities.push(entity);
    owned.add(entity);
    return entity;
  };

  const dust = paintedTexture(assets, 64, 64, ctx => {
    const gradient = ctx.createRadialGradient(32,32,0,32,32,32);
    gradient.addColorStop(0,'rgba(255,238,204,0.95)');
    gradient.addColorStop(.35,'rgba(255,226,176,0.45)');
    gradient.addColorStop(1,'rgba(255,220,160,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0,0,64,64);
  });
  const corners = [0,0, 1,0, 1,1, 0,0, 1,1, 0,1];
  const sprites = (points: number) => {
    const count = points * 6;
    const position = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);
    for(let i=0;i<points;i++) uv.set(corners,i*12);
    // The unlit forward pass still uses the common triangle vertex layout.
    // Only positions change as the sprites billboard toward the camera.
    const normal = new Float32Array(count * 3);
    const tangent = new Float32Array(count * 4);
    for (let i=0;i<count;i++) {
      normal[i*3+2]=1;
      tangent[i*4]=1;
      tangent[i*4+3]=1;
    }
    const attributes = { position, uv, normal, tangent };
    const packed = packInterleavedVertexAttributes(attributes, count);
    if (!packed.ok) throw new Error('Blood burst vertices are rejected: ' + packed.error.message);
    const handle = assets.create({
      kind: 'mesh',
      vertices: packed.value.vertices,
      attributes,
      submeshes: [{
        indexOffset: 0,
        indexCount: 0,
        vertexCount: count,
        topology: 'triangle-list',
        materialSlot: 0,
      }],
      materialSlots: [{ slotName: 'Default' }],
      aabb: new Float32Array([0, 0, 0, 0, 0, 0]),
    }).unwrap() as AssetHandle<'mesh'>;
    meshes.push(handle);
    function write(centres: Float32Array, size: number) {
      for (let i=0;i<count;i++) {
        const x = (uv[i*2]!-.5)*size, y = (uv[i*2+1]!-.5)*size;
        const offset = Math.floor(i/6)*3;
        for(let k=0;k<3;k++) position[i*3+k] = centres[offset+k]! + view.right[k]!*x + view.up[k]!*y;
      }
      assets.writeRange(handle, { attribute:'position', first:0, values:position }).unwrap();
    }
    return {handle,write};
  };

  const additive = (hex: number, opacity: number): AssetHandle<'material'> => {
    const handle = assets.create(Materials.unlit(
      [...linearColor(hex), opacity],
      { blendMode: 'additive', baseColorTexture: dust },
    )).unwrap() as AssetHandle<'material'>;
    materials.push(handle);
    return handle;
  };

  const burstMesh = sprites(BLOOD_PARTICLE_COUNT);
  const burstMaterial = additive(BLOOD_COLOR, 0);
  const burst = spawn(burstMesh.handle, burstMaterial);
  const mistMesh = sprites(1);
  const mistMaterial = additive(MIST_COLOR, 0);
  const mist = spawn(mistMesh.handle, mistMaterial);

  // 命中红光：兼容层预建一盏点光（1178-1179），运行中不增删光源。
  const impactLight = world.spawn(
    { component: ChildOf, data: { parent } },
    { component: Transform, data: { pos: BOSS_HIT_FALLBACK } },
    { component: PointLight, data: {
      color: linearColor(IMPACT_COLOR), intensity: 0, range: IMPACT_RANGE, decay: 2,
    } },
  ).unwrap();
  entities.push(impactLight);
  owned.add(impactLight);

  const positions = new Float32Array(BLOOD_PARTICLE_COUNT * 3);
  const velocity = new Float32Array(BLOOD_PARTICLE_COUNT * 3);
  const mistPosition = new Float32Array(3);
  let bloodLife = 0;
  let mistLife = 0;
  let lightLife = 0;
  /** 兼容层 `impactGeneration`：新一次命中作废在途补间 */
  let generation = 0;

  /** 兼容层 `bossHitPoint`：优先随动画移动的 `BossHitPoint` 标记，否则用胸高常量。 */
  let hitMarker: EntityHandle | null | undefined;
  const hitPoint = (): Vector => {
    if (hitMarker === undefined) {
      hitMarker = Array.from(world.iterDescendants(bossRoot)).find((entity) => {
        const name = world.get(entity, Name);
        return name.ok && name.value.value === 'BossHitPoint';
      }) ?? null;
    }
    if (hitMarker !== null) {
      const global = world.get(hitMarker, GlobalTransform);
      if (global.ok) {
        const m = global.value.world;
        return [m[12] ?? 0, m[13] ?? 0, m[14] ?? 0];
      }
    }
    return BOSS_HIT_FALLBACK;
  };

  // Boss 整身闪白：兼容层遍历 `bossGroup` 的 `MeshStandardMaterial`，原生按材质句柄打值补丁。
  let flashEntries: FlashEntry[] = [];
  let flashLife = 0;

  const restoreBossFlash = () => {
    for (const entry of flashEntries) {
      assets.update(entry.handle, { values: { emissive: [...entry.emissive] } }).unwrap();
    }
    flashEntries = [];
    flashLife = 0;
  };

  const flashBoss = () => {
    // 上一次闪白没衰减完就再次命中：先把原值还回去，否则会把泛白的自发光当成「原值」记下来。
    restoreBossFlash();
    const seen = new Set<AssetHandle<'material'>>();
    for (const entity of world.iterDescendants(bossRoot)) {
      const renderer = world.get(entity, MeshRenderer);
      if (!renderer.ok) continue;
      for (const handle of renderer.value.materials) {
        if (seen.has(handle)) continue;
        seen.add(handle);
        const content = assets.read(handle);
        if (!content.ok) continue;
        const emissive = asVector3(content.value.values?.emissive);
        // 导入材质没有声明自发光时不参与闪白：打一个 schema 里不存在的值只会失败或改变原材质语义。
        if (emissive === null) continue;
        flashEntries.push({ handle, emissive });
      }
    }
    flashLife = BOSS_FLASH_LIFE;
  };

  const writeBurst = () => {
    // THREE.Points attenuates by half the viewport height, sprites by focal length.
    burstMesh.write(positions, BLOOD_POINT_SIZE * view.tanHalfFov);
  };

  /** `writeRange` 只保守扩张 aabb；每次喷发前收回到喷溅原点，避免包围盒逐次长大后吞掉桌面点击。 */
  const resetBounds = (mesh: AssetHandle<'mesh'>) => {
    assets.update(mesh, { aabb: new Float32Array([0, 0, 0, 0, 0, 0]) }).unwrap();
  };

  const spawnBlood = (origin: Vector) => {
    bloodLife = BLOOD_LIFE;
    for (let i = 0; i < BLOOD_PARTICLE_COUNT; i += 1) {
      const base = i * 3;
      // 顶点存相对命中点的偏移：实体 Transform 钉在命中点，aabb 只覆盖喷溅范围，不会盖住桌面可点区域。
      positions[base] = 0;
      positions[base + 1] = 0;
      positions[base + 2] = 0;
      // z 朝向镜头，喷得够开才会在画面上形成扇形血雾
      velocity[base] = (Math.random() - 0.5) * 1.6;
      velocity[base + 1] = Math.random() * 1.2 - 0.15;
      velocity[base + 2] = 0.6 + Math.random() * 2.6;
    }
    resetBounds(burstMesh.handle);
    writeBurst();
    world.set(burst, Transform, { pos: origin }).unwrap();
    world.set(burst, Visibility, { state: VisibilityStateValue.inherited }).unwrap();
    assets.update(burstMaterial, {
      values: { baseColor: [...linearColor(BLOOD_COLOR), 0.95] },
    }).unwrap();

    mistLife = MIST_LIFE;
    mistPosition.fill(0);
    resetBounds(mistMesh.handle);
    mistMesh.write(mistPosition, .55);
    world.set(mist, Transform, { pos: origin }).unwrap();
    world.set(mist, Visibility, { state: VisibilityStateValue.inherited }).unwrap();
    assets.update(mistMaterial, {
      values: { baseColor: [...linearColor(MIST_COLOR), 0.8] },
    }).unwrap();

    // 命中瞬间的红光，让血在曝光里「炸」一下
    generation += 1;
    lightLife = IMPACT_DURATION;
    world.set(impactLight, Transform, {
      pos: [origin[0], origin[1], origin[2] + IMPACT_Z_OFFSET],
    }).unwrap();
    world.set(impactLight, PointLight, { intensity: IMPACT_INTENSITY }).unwrap();
  };

  return {
    /** 兼容层 `playShot` 2148-2151：实弹打 Boss 时的整段命中反馈。 */
    hit() {
      const origin = hitPoint();
      flashBoss();
      spawnBlood(origin);
    },
    update(delta: number) {
      if (flashLife > 0) {
        flashLife = Math.max(0, flashLife - delta);
        const k = flashLife / BOSS_FLASH_LIFE;
        const amount = k * k * BOSS_FLASH_PEAK;
        for (const entry of flashEntries) {
          const next = entry.emissive.map((value, index) => value + (1 - value) * amount);
          assets.update(entry.handle, { values: { emissive: next } }).unwrap();
        }
        if (flashLife === 0) restoreBossFlash();
      }

      if (bloodLife > 0) {
        bloodLife = Math.max(0, bloodLife - delta);
        for (let i = 0; i < BLOOD_PARTICLE_COUNT; i += 1) {
          const base = i * 3;
          velocity[base + 1] -= BLOOD_GRAVITY * delta;
          positions[base] += velocity[base] * delta;
          positions[base + 1] += velocity[base + 1] * delta;
          positions[base + 2] += velocity[base + 2] * delta;
        }
        writeBurst();
        const opacity = 0.95 * (bloodLife / BLOOD_LIFE) ** 0.7;
        assets.update(burstMaterial, {
          values: { baseColor: [...linearColor(BLOOD_COLOR), opacity] },
        }).unwrap();
        if (bloodLife === 0) {
          world.set(burst, Visibility, { state: VisibilityStateValue.hidden }).unwrap();
        }
      }

      if (mistLife > 0) {
        mistLife = Math.max(0, mistLife - delta);
        const t = 1 - mistLife / MIST_LIFE;
        mistMesh.write(mistPosition, .55 + t*1.3);
        assets.update(mistMaterial, {
          values: { baseColor: [...linearColor(MIST_COLOR), 0.8 * (1 - t) ** 1.4] },
        }).unwrap();
        if (mistLife === 0) {
          world.set(mist, Visibility, { state: VisibilityStateValue.hidden }).unwrap();
        }
      }

      if (lightLife > 0) {
        lightLife = Math.max(0, lightLife - delta);
        const t = 1 - lightLife / IMPACT_DURATION;
        world.set(impactLight, PointLight, {
          intensity: lightLife === 0 ? 0 : IMPACT_INTENSITY * (1 - t) ** 2,
        }).unwrap();
      }
    },
    /** 命中反馈实体：D3 / D13 拾取必须跳过（`pick()` 只看 AABB，不看 Visibility）。 */
    owns(entity: EntityHandle) {
      return owned.has(entity);
    },
    dispose() {
      restoreBossFlash();
      for (const entity of entities) world.despawn(entity).unwrap();
      for (const mesh of meshes) assets.release(mesh).unwrap();
      for (const material of materials) assets.release(material).unwrap();
      assets.release(dust).unwrap();
      owned.clear();
      entities.length = 0;
      meshes.length = 0;
      materials.length = 0;
    },
  };
}
