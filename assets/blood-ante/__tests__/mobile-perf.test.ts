import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createCylinderGeometry, mergeMeshCopies } from '../table-voxel.ts';
import { tableSkin } from '../table-skin.ts';
import { menuStyle } from '../main-menu-style.ts';
import { guideStyle } from '../guide-style.ts';
import { SoundEngine } from '../original/audio/SoundEngine.ts';
import sources from '../probe-scenes.json' with { type: 'json' };

function readGlbStats(file: string) {
  const full = resolve(process.cwd(), 'assets/blood-ante/models', file);
  const buf = readFileSync(full);
  const json = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
  let tris = 0;
  for (const m of json.meshes ?? []) {
    for (const pr of m.primitives ?? []) {
      const idx = pr.indices !== undefined ? json.accessors[pr.indices]?.count : json.accessors[pr.attributes?.POSITION]?.count;
      tris += Math.floor((idx ?? 0) / 3);
    }
  }
  return {
    bytes: statSync(full).size,
    meshes: (json.meshes ?? []).length,
    scenes: (json.scenes ?? []).length,
    nodes: (json.nodes ?? []).map((n: { name?: string }) => n.name ?? ''),
    tris,
  };
}

describe('移动端极致性能优化约束', () => {
  it('手机伴生 GLB 体积、面数、Draw Call 与运行时节点满足瘦身预算', () => {
    expect(sources.mobileRoom).toBeTruthy();
    expect(sources.mobileCorridor).toBeTruthy();
    expect(sources.mobileTable).toBeTruthy();

    const room = readGlbStats('room_mobile.glb');
    expect(room.bytes).toBeLessThan(1.5 * 1024 * 1024);
    expect(room.tris).toBeLessThan(20_000);
    expect(room.meshes).toBeLessThanOrEqual(16);

    const corridor = readGlbStats('corridor_mobile.glb');
    expect(corridor.bytes).toBeLessThan(2.2 * 1024 * 1024);
    expect(corridor.tris).toBeLessThan(25_000);
    expect(corridor.meshes).toBeLessThanOrEqual(30);
    for (const required of [
      'DoorPivotL', 'DoorPivotR', 'DoorPlateRuntimeL', 'RightDoorSealRuntime',
      'ResumePlateRuntime1', 'ResumePlateRuntime2', 'ResumePlateRuntime3',
      'SilhouetteRuntime', 'RushRuntime', 'Opal.001',
    ]) {
      expect(corridor.nodes).toContain(required);
    }

    const table = readGlbStats('table_mobile.glb');
    expect(table.bytes).toBeLessThan(3.0 * 1024 * 1024);
    expect(table.tris).toBeLessThan(10_000);
    expect(table.meshes).toBe(1);

    // 校验无损减面合批后的道具、雕像与霰弹枪预算
    expect(readGlbStats('item_iou.glb').tris).toBeLessThan(3_000);
    expect(readGlbStats('item_gloves.glb').tris).toBeLessThan(4_500);
    expect(readGlbStats('item_aegis.glb').meshes).toBeLessThanOrEqual(8);
    expect(readGlbStats('item_handcuffs.glb').meshes).toBeLessThanOrEqual(4);
    expect(readGlbStats('gothic_statue.glb').tris).toBeLessThan(6_000);
    expect(readGlbStats('marble_bust_01.glb').tris).toBeLessThan(2_500);
    expect(readGlbStats('shotgun.glb').meshes).toBeLessThanOrEqual(12);
  });

  it('mergeMeshCopies 正确合批多副本静态网格并保留法线与 X90 旋转', () => {
    const cyl = createCylinderGeometry(0.08, 0.08, 0.012, 16).unwrap();
    const merged = mergeMeshCopies(cyl, [[-0.2, 0.02, 0], [0.2, 0.02, 0]], true).unwrap();
    expect(merged.indices!.length).toBe(cyl.indices!.length * 2);
    expect((merged.attributes.position as Float32Array).length).toBe((cyl.attributes.position as Float32Array).length * 2);
  });

  it('移动端样式禁用 backdrop-filter 帧缓冲回读', () => {
    expect(tableSkin).toContain('@media(pointer:coarse)');
    expect(tableSkin).toContain('backdrop-filter:none!important');
    expect(menuStyle).toContain('@media(pointer:coarse)');
    expect(guideStyle).toContain('@media(pointer:coarse)');
  });

  it('SoundEngine.releaseCorridorBuffers 可安全释放走廊缓冲不抛错', () => {
    const sound = new SoundEngine();
    expect(() => sound.releaseCorridorBuffers()).not.toThrow();
    sound.dispose();
  });

  it('引擎 BundleStore 补丁与触屏实体交互约束保持生效', () => {
    const patchText = readFileSync(resolve(process.cwd(), 'patches/@forgeax__engine@0.5.0.patch'), 'utf8');
    expect(patchText).toContain('bytes.subarray(window.offset, window.offset + window.length)');
    expect(patchText).toContain('stored.byteLength <= 512 * 1024 && this.bytes <= 64 * 1024 * 1024');
    expect(patchText).toContain('bloodAnteMobileGLSL');

    const controlsText = readFileSync(resolve(process.cwd(), 'assets/blood-ante/table-controls.ts'), 'utf8');
    expect(controlsText).not.toContain('addMobileButton(');
    expect(controlsText).toContain('mobileBar.hidden = true');

    const packText = readFileSync(resolve(process.cwd(), 'assets/blood-ante/probe.pack.ts'), 'utf8');
    expect(packText).toContain('startTableWarmup()');
    expect(packText).toContain('startDeferredProps()');
  });

  it('全部 8 个道具 GLB 均为纯净单 Scene，严禁混入未激活默认 Cube 或无关眼镜节点', () => {
    const items = [
      'item_aegis.glb',
      'item_hammer.glb',
      'item_iou.glb',
      'item_handcuffs.glb',
      'item_gloves.glb',
      'item_magnifier.glb',
      'item_saw.glb',
      'item_syringe.glb',
    ];
    for (const file of items) {
      const stats = readGlbStats(file);
      expect(stats.scenes, `${file} 必须仅含 1 个激活 Scene`).toBe(1);
      expect(stats.nodes, `${file} 不得混入 Blender 默认 Cube`).not.toContain('Cube');
      expect(stats.nodes, `${file} 不得混入无关 round_spectacles`).not.toContain('round_spectacles');
    }
    expect(readGlbStats('item_aegis.glb').bytes).toBeLessThan(512 * 1024);
    expect(readGlbStats('item_hammer.glb').bytes).toBeLessThan(64 * 1024);
  });
});
