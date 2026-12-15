import type { AssetRegistry } from '@forgeax/engine/assets-runtime';
import type { EntityHandle, World } from '@forgeax/engine/ecs';
import { meshFromInterleaved } from '@forgeax/engine/geometry';
import type { AssetHandle, MeshAsset } from '@forgeax/engine/types';
import { propKit } from './table-props.ts';

export type Layer = { y: number; yaw: number };
export type StackSpawner = (root: EntityHandle, layers: Layer[]) => () => void;

// Bake the static lower cards once per stack. Keep each original surface,
// including its UVs and bevels, and group indices by material, not by card.
export function stackSurfaces(mesh: MeshAsset, layers: Layer[]) {
  const floats = (v: Float32Array | Uint16Array | ArrayBuffer | undefined) =>
    v instanceof ArrayBuffer ? new Float32Array(v) : v;
  const pos = floats(mesh.attributes.position);
  const normal = floats(mesh.attributes.normal);
  const uv = floats(mesh.attributes.uv);
  if (!pos || !normal || !uv) throw new Error('Incomplete card mesh');
  const count = pos.length / 3;
  const vertices = new Float32Array(count * layers.length * 8);
  let offset = 0;
  for (const { y, yaw } of layers) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (let i = 0; i < count; i++) {
      const j = i * 3;
      vertices[offset++] = c * pos[j]! + s * pos[j+2]!;
      vertices[offset++] = pos[j+1]! + y;
      vertices[offset++] = c * pos[j+2]! - s * pos[j]!;
      vertices[offset++] = c * normal[j]! + s * normal[j+2]!;
      vertices[offset++] = normal[j+1]!;
      vertices[offset++] = c * normal[j+2]! - s * normal[j]!;
      vertices[offset++] = uv[i*2]!;
      vertices[offset++] = uv[i*2+1]!;
    }
  }
  const slots = new Map<number, number[]>();
  for (const part of mesh.submeshes) {
    const indices = slots.get(part.materialSlot) ?? [];
    slots.set(part.materialSlot, indices);
    for (let i = 0; i < layers.length; i++) {
      for (let k = 0; k < part.indexCount; k++) {
        const j = part.indexOffset + k;
        indices.push(i * count + (mesh.indices?.[j] ?? j));
      }
    }
  }
  return Array.from(slots, ([slot, indices]) => ({
    slot, mesh: meshFromInterleaved(vertices, new Uint32Array(indices)).unwrap(),
  }));
}

export function stackSpawner(world: World, assets: AssetRegistry, back: AssetHandle<'mesh'>,
  materials: readonly AssetHandle<'material'>[]): StackSpawner {
  return (root, layers) => {
    const kit = propKit(world, assets);
    for (const surface of stackSurfaces(assets.read(back).unwrap(), layers)) {
      kit.spawn(root, kit.mesh(surface.mesh), materials[surface.slot]!, {});
    }
    return kit.dispose;
  };
}
