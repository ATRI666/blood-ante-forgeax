import type { AssetRegistry } from '@forgeax/engine/assets-runtime';
import type { EntityHandle, World } from '@forgeax/engine/ecs';
import { createBoxGeometry, createTorusGeometry } from '@forgeax/engine/geometry';
import { Materials } from '@forgeax/engine/render';
import { propKit } from './table-props.ts';
import { linearColor } from './table-layout.ts';

// SceneManager narrativeGroup. The GLB inner wall at z=7.56 occludes anything behind it.
export function rearDoor(world: World, assets: AssetRegistry, root: EntityHandle) {
  const kit = propKit(world, assets);
  const surface = (hex:number, metallic:number, roughness:number, glow=0) =>
    kit.material(Materials.standard({baseColor:[...linearColor(hex),1],metallic,roughness,
      emissive:linearColor(glow),emissiveIntensity:1}));
  const box = (mat:ReturnType<typeof surface>,w:number,h:number,d:number,x:number,y:number,z:number) =>
    kit.spawn(root,kit.mesh(createBoxGeometry(w,h,d).unwrap()),mat,{pos:[x,y,z]});
  const wall=surface(0x241b15,.05,.9,0x0a0d10);
  const frame=surface(0x382a1c,.1,.8,0x0b0906);
  for(const sign of [-1,1]){
    box(wall,1.535,3.4,.1,sign*1.4325,1.7,7.52);
    box(frame,.09,2.42,.14,sign*.62,1.21,7.46);
  }
  box(wall,1.33,.98,.1,0,2.91,7.52);
  box(frame,1.33,.12,.14,0,2.36,7.46);
  box(surface(0x2a1d14,.15,.85,0x080706),1.15,2.3,.08,0,1.15,7.49);
  const iron=surface(0x3a332c,.55,.55);
  box(iron,.26,.34,.02,-.36,1.04,7.443);
  box(iron,.2,.06,.04,-.36,1.19,7.437);
  box(surface(0x7a5c26,.65,.45),.18,.24,.07,-.36,1,7.42);
  kit.spawn(root,kit.mesh(createTorusGeometry(.07,.014,6,12).unwrap()),surface(0x5a4d38,.7,.4),{pos:[-.36,1.12,7.412]});
  const hinge=surface(0x1e1812,.5,.6);
  for(const y of [.6,1.7])box(hinge,.28,.055,.02,.3,y,7.443);
  const light=linearColor(0xbfd8e8);
  let opacity=.8;
  const slit=kit.material(Materials.unlit([...light,opacity],{blendMode:'additive'}));
  box(slit,.05,2.1,.001,.53,1.15,7.43);
  return {dispose:kit.dispose, update(chapter:number,k:number){
    const target=chapter===2?0:.8;
    if(opacity===target)return;
    opacity+=k*(target-opacity);
    if(Math.abs(target-opacity)<.001)opacity=target;
    assets.update(slit,{values:{baseColor:[...light,opacity]}}).unwrap();
  }};
}
