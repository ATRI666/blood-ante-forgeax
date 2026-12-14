import type { EntityHandle } from '@forgeax/engine/ecs';
import { createBoxGeometry } from '@forgeax/engine/geometry';
import { quat } from '@forgeax/engine/math';
import { Materials } from '@forgeax/engine/render';
import { linearColor } from './table-layout.ts';
import type { propKit } from './table-props.ts';

type Kit = ReturnType<typeof propKit>;
type V = [number, number, number];
export function rotation(pitch=0,yaw=0,roll=0) {
  const q = quat.fromEuler(quat.create(),pitch,yaw,roll,'YXZ');
  return [q[0]!,q[1]!,q[2]!,q[3]!] as const;
}

export function playerBlocks(kit: Kit) {
  const cube=kit.mesh(createBoxGeometry(1,1,1).unwrap());
  const colors=new Map<number,ReturnType<typeof kit.material>>();
  function block(root:EntityHandle, color:number, pos:V, scale:V, q=rotation()){
    let m=colors.get(color);
    if(!m){
      m=kit.material(Materials.standard({baseColor:[...linearColor(color),1],metallic:0,roughness:.89,
        emissive:linearColor(color),emissiveIntensity:.31}));
      colors.set(color,m);
    }
    return kit.spawn(root,cube,m,{pos,scale,quat:q});
  }
  return block;
}

export function playerHand(kit: Kit, block: ReturnType<typeof playerBlocks>, hand: EntityHandle) {
  // The left edge of the paper splits the grip. The four fingers sit
  // behind the sheet, the thumb pad rests on the ink (+1 mm).
  block(hand,0xbc754e,[-.039,-.035,.001],[.064,.088,.043],rotation(0,0,-.17));
  block(hand,0xd78c5c,[-.025,-.019,.011],[.04,.064,.029]);
  for(let i=0;i<4;i++){
    const y=.025-.019*i,tip=[.044,.05,.038,.019][i]!;
    block(hand,0xcf8456,[-.031,y-.005,-.014],[.054,.018,.022],rotation(0,0,.21));
    block(hand,0xdf9965,[(tip-.012)/2,y,-.014],[tip+.012,.018,.021]);
    block(hand,0xf2ab75,[tip,y,-.013],[.017,.016,.019]);
  }
  const thumb=kit.group(hand,{pos:[-.024,-.027,.014]});
  block(thumb,0xe29b66,[.016,.016,.003],[.029,.056,.028],rotation(0,0,-.78));
  block(thumb,0xf0af79,[.044,.039,0],[.043,.027,.026],rotation(0,0,.51));
  block(thumb,0xf8cca2,[.052,.043,.013],[.018,.016,.003],rotation(0,0,.51));
  return thumb;
}

// In the paper grip the fingertips point along +X, with the thumbnail facing +Z.
// Turn the same mesh palm down and flatten the grip against the tabletop.
// The parent mirrors the right hand and controls the pose for each animation.
export function tablePlayerHand(kit: Kit) {
  const block = playerBlocks(kit);
  return (parent: EntityHandle) => {
    const palm = kit.group(parent, {
      pos: [-.019, 0, -.015],
      quat: rotation(-Math.PI / 2, Math.PI / 2),
      scale: [1.55, 1.55, .9],
    });
    playerHand(kit, block, palm);
  };
}
