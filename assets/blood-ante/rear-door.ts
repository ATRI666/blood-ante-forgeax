import type { AssetRegistry } from '@forgeax/engine/assets-runtime';
import type { EntityHandle, World } from '@forgeax/engine/ecs';
import { createBoxGeometry } from '@forgeax/engine/geometry';
import { createCylinderGeometry } from './table-voxel.ts';
import { Materials, ShadowParticipation } from '@forgeax/engine/render';
import { propKit } from './table-props.ts';
import { linearColor } from './table-layout.ts';
// The static door, frame and padlock are baked into the room mesh.
// Keep chapter-dependent slit opacity independent of the room palette.
export function rearDoor(world: World, assets: AssetRegistry, root: EntityHandle) {
  const kit = propKit(world, assets);
  // Nested luminous steps inside the existing shade. No extra scene lights.
  for(const [radius,y,color] of [[.62,3.54,0xa44d1e],[.52,3.51,0xef9037],[.38,3.48,0xffcc74],[.23,3.45,0xffe4aa]] as const){
    const mesh=kit.mesh(createCylinderGeometry(radius,radius,.036).unwrap());
    const diffuser=kit.spawn(root,mesh,kit.material(Materials.unlit([...linearColor(color),1])),{pos:[0,y,0]});
    world.addComponent(diffuser,{component:ShadowParticipation,data:{cast:false,receive:false}}).unwrap();
  }
  const light=linearColor(0xbfd8e8);
  let opacity=.8;
  const slit=kit.material(Materials.unlit([...light,opacity],{blendMode:'additive'}));
  kit.spawn(root,kit.mesh(createBoxGeometry(.05,2.1,.001).unwrap()),slit,{pos:[.53,1.15,7.424]});
  return {dispose:kit.dispose, update(chapter:number,k:number){
    const target=chapter===2?0:.8;
    if(opacity===target)return;
    opacity+=k*(target-opacity);
    if(Math.abs(target-opacity)<.001)opacity=target;
    assets.update(slit,{values:{baseColor:[...light,opacity]}}).unwrap();
  }};
}
