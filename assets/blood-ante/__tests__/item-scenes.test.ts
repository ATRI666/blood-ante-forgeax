import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import scenes from '../probe-scenes.json' with { type: 'json' };

it.each(['handcuffs', 'aegis', 'hammer', 'iou', 'gloves'] as const)(
  '%s uses a populated item scene without export helpers',
  (id) => {
    const file = new URL('../models/item_' + id + '.glb', import.meta.url);
    const data = readFileSync(file);
    const glb = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)));
    const meta = JSON.parse(readFileSync(new URL(file.href + '.meta.json'), 'utf8'));
    const scene = meta.subAssets.find((asset: { guid: string }) => asset.guid === scenes.items[id]);
    expect(scene).toMatchObject({ kind: 'scene', sourceIndex: glb.scene });
    const keys = new Set(meta.subAssets.map((asset: { sourceKey: string }) => asset.sourceKey));
    for (const key of Object.keys(meta.sourceOverrides ?? {})) expect(keys.has(key)).toBe(true);
    const roots = glb.scenes[scene.sourceIndex].nodes;
    expect(roots.length).toBeGreaterThan(0);
    for (const index of roots) {
      const node = glb.nodes[index];
      expect(node.name).not.toMatch(/^(Cube|round_spectacles)$/);
      expect(glb.meshes[node.mesh].primitives.length).toBeGreaterThan(0);
    }
  },
);
