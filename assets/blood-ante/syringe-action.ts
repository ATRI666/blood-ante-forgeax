import type { World, EntityHandle } from '@forgeax/engine/ecs';
import type { AssetRegistry } from '@forgeax/engine/assets-runtime';
import { createCylinderGeometry } from '@forgeax/engine/geometry';
import { Materials, MeshRenderer } from '@forgeax/engine/render';
import { Name, Transform } from '@forgeax/engine/scene';
import { playerBlocks } from './player-hand.ts';
import { propKit } from './table-props.ts';
import { linearColor } from './table-layout.ts';
import { syringeFrame, syringeCues, type SyringeCue } from './syringe-motion.ts';

type V = readonly [number,number,number];
function cylinderRotation([x,y,z]: V) {
  const n = Math.sqrt(2+2*y);
  return [z/n,0,-x/n,(1+y)/n] as const;
}

// Own the moving parts for one close-up. Do not modify the shared glTF materials.
export function syringeAction(world: World, assets: AssetRegistry, root: EntityHandle, tool: EntityHandle,
  from: V, cue: (id:SyringeCue)=>void, reduced: ()=>boolean) {
  const kit = propKit(world,assets);
  const block = playerBlocks(kit);
  const hands: EntityHandle[] = [];
  const steel = kit.material(Materials.standard({baseColor:[...linearColor(0xb1aa94),1],metallic:.48,roughness:.34}));
  const cap = kit.spawn(root,kit.mesh(createCylinderGeometry(.014,.016,.067,12).unwrap()),steel,{});
  const pad = kit.spawn(root,kit.mesh(createCylinderGeometry(.019,.019,.006,12).unwrap()),steel,{});
  const serum = kit.material(Materials.standard({
    baseColor:[...linearColor(0xa81524),1],metallic:0,roughness:.27,
    emissive:linearColor(0xde192a),emissiveIntensity:.46,
  }));
  // The source glTF provides alpha but no BLEND mode. Make the contents
  // legible without changing the inventory or other scene instances.
  const glass = kit.material(Materials.standard({
    baseColor:[.76,.84,.9,.18], metallic:.1, roughness:.19,
    renderState: { depthWriteEnabled:false, blend:{
      color:{srcFactor:'src-alpha', dstFactor:'one-minus-src-alpha', operation:'add'},
      alpha:{srcFactor:'one', dstFactor:'one-minus-src-alpha', operation:'add'},
    } },
  }));
  const parts = new Map<string, EntityHandle>();
  for (const id of world.iterDescendants(tool)) {
    const name = world.get(id,Name);
    if (!name.ok) continue;
    parts.set(name.value.value,id);
    const mat = name.value.value === 'SerumFluid' ? serum : name.value.value === 'GlassTube' ? glass : null;
    if (mat) {
      for (const node of [id,...world.iterDescendants(id)]) {
        if (world.get(node,MeshRenderer).ok) world.set(node,MeshRenderer,{materials:[mat]}).unwrap();
      }
    }
  }

  let next = 0;
  return {
    dispose: kit.dispose,
    update(time:number) {
      const f = syringeFrame(time,from,reduced());
      const s = f.size/.5;
      world.set(tool,Transform,{pos:f.tool,quat:f.q,scale:[s,s,s]}).unwrap();
      world.set(cap,Transform,{pos:f.cap,quat:cylinderRotation(f.capDir)}).unwrap();
      world.set(pad,Transform,{pos:f.piston,quat:cylinderRotation(f.axis)}).unwrap();
      const move = (name:string,z:number,depth=1) => {
        const id = parts.get(name);
        if (id !== undefined) world.set(id,Transform,{pos:[0,.01725,z],scale:[1,1,depth]}).unwrap();
      };
      move('PlungerStop',f.stopZ);
      move('Plunger',f.stopZ+.004+f.shaftLength/2,f.shaftLength/.085);
      move('SerumFluid',f.liquidZ,f.liquidScale);
      for (const [i,b] of f.blocks.entries()) {
        const id = hands[i];
        if (id === undefined) hands.push(block(root,b.color,[...b.pos],[...b.scale],b.quat));
        else world.set(id,Transform,{pos:b.pos,scale:b.scale,quat:b.quat}).unwrap();
      }
      while (next < syringeCues.length && syringeCues[next]![0] <= time) cue(syringeCues[next++]![1]);
    },
  };
}
