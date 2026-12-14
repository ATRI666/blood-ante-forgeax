import type { EntityHandle, World } from '@forgeax/engine/ecs';
import type { AssetRegistry } from '@forgeax/engine/assets-runtime';
import { createBoxGeometry,createCylinderGeometry,createSphereGeometry,createTorusGeometry } from '@forgeax/engine/geometry';
import { Materials, MeshRenderer, Visibility, VisibilityStateValue } from '@forgeax/engine/render';
import { Name, Transform } from '@forgeax/engine/scene';
import type { ActorId, Chamber } from './original/game/GameEngine.ts';
import { playerBlocks, rotation } from './player-hand.ts';
import { propKit } from './table-props.ts';
import { linearColor } from './table-layout.ts';
import { magnifierFrame, privateReading } from './magnifier-motion.ts';

type V=readonly [number,number,number];
export type LensEffect = (shade:number, focus:number)=>void;

export function magnifierAction(world:World,assets:AssetRegistry,root:EntityHandle,tool:EntityHandle,
  from:V,actor:ActorId,revealed:Chamber|null,effect:LensEffect,reduced:()=>boolean) {
  const kit=propKit(world,assets);
  const reading=privateReading(actor,revealed);
  const player=actor==='player';
  const surface=(color:number,light:number,metallic=.6)=>kit.material(Materials.standard({
    baseColor:[...linearColor(color),1],metallic,roughness:.34,
    emissive:linearColor(color),emissiveIntensity:light,
  }));
  const brass=surface(0xb68a49,.39);
  const glass=kit.material(Materials.standard({
    baseColor:[.32,.59,.72,.13],metallic:.1,roughness:.2,
    renderState:{depthWriteEnabled:false,blend:{
      color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha',operation:'add'},
      alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha',operation:'add'},
    }},
  }));
  for(const id of world.iterDescendants(tool)){
    const name=world.get(id,Name);
    if(!name.ok)continue;
    const lens=name.value.value==='Lens';
    if(!lens && name.value.value!=='BrassRing')continue;
    for(const node of [id,...world.iterDescendants(id)]){
      if(world.get(node,MeshRenderer).ok)world.set(node,MeshRenderer,{materials:[lens?glass:brass]}).unwrap();
    }
  }
  const optic=kit.group(root,{});
  const line=kit.mesh(createBoxGeometry(1,1,1).unwrap());
  const glint=surface(0xffe5bc,1.6,0);
  const shine=kit.spawn(optic,line,glint,{});
  const hairline=surface(0x9a9785,.35,.1);
  for(const [x,y,len,a] of [[-.094,.057,.034,.66],[-.092,.047,.015,.85],[.086,-.072,.032,.94],[.093,-.06,.013,.7]]){
    kit.spawn(optic,line,hairline,{pos:[x,y,.003],scale:[len,.00085,.0006],quat:rotation(0,0,a)});
  }

  // Keep the sample behind the moving glass, away from the hands and the rim.
  // A boss observation never instantiates a reading, even if the player has one.
  const sample=reading ? kit.group(optic,{},true) : null;
  if(sample!==null && reading){
    const metal=surface(0x171719,.38);
    const body=surface(reading==='live'?0xe03a28:0x348ddb,.88,.35);
    kit.spawn(sample,kit.mesh(createCylinderGeometry(.142,.142,.008,48).unwrap()),metal,
      {pos:[0,0,-.126],quat:rotation(Math.PI/2)});
    kit.spawn(sample,kit.mesh(createTorusGeometry(.119,.003,6,40).unwrap()),brass,{pos:[0,0,-.118]});
    const shell=kit.group(sample,{pos:[0,0,-.061],quat:rotation(.11,0,-.29)});
    kit.spawn(shell,kit.mesh(createCylinderGeometry(.04,.044,.143,12).unwrap()),body,{pos:[0,-.005,0]});
    kit.spawn(shell,kit.mesh(createSphereGeometry(.04,12,8).unwrap()),body,{pos:[0,.065,0],scale:[1,.68,1]});
    kit.spawn(shell,kit.mesh(createCylinderGeometry(.047,.047,.022,12).unwrap()),brass,{pos:[0,-.077,0]});
  }
  const block=player?playerBlocks(kit):null;
  const hands:EntityHandle[]=[];
  let lastShade=0,lastFocus=0;
  return {
    update(time:number){
      const f=magnifierFrame(time,from,reduced(),player);
      const size=player?f.scale:1;
      const center:V=player?f.center:[f.center[0],f.center[1]+.14*f.settle,f.center[2]-.16*f.settle];
      const scale=size/1.43;
      const pos:V=player?f.tool:center.map((v,i)=>v+(f.tool[i]!-f.center[i]!)/f.scale) as [number,number,number];
      world.set(tool,Transform,{pos,quat:f.toolQuat,scale:[size,size,size]}).unwrap();
      world.set(optic,Transform,{pos:center,quat:f.lensQuat,scale:[scale,scale,scale]}).unwrap();
      const sweep=Math.sin(Math.PI*f.settle);
      world.set(shine,Transform,{pos:[-.079+.10*sweep,.104,.006],scale:[.038+.051*sweep,.003+.005*sweep,.001],quat:rotation(0,0,.6-.44*sweep)}).unwrap();
      if(!block)return;
      for(const [i,b] of f.blocks.entries()){
        const id=hands[i];
        if(id===undefined)hands.push(block(root,b.color,[...b.pos],[...b.scale],b.quat));
        else world.set(id,Transform,{pos:b.pos,scale:b.scale,quat:b.quat}).unwrap();
      }
      if(sample!==null){
        const s=.8+.2*f.focus;
        world.set(sample,Transform,{scale:[s,s,1]}).unwrap();
        world.set(sample,Visibility,{state:f.reading?VisibilityStateValue.inherited:VisibilityStateValue.hidden}).unwrap();
      }
      const focus=f.shade>0?f.focus:0;
      if(lastShade!==f.shade || lastFocus!==focus)effect(f.shade,focus);
      lastShade=f.shade; lastFocus=focus;
    },
    dispose(){
      if(player)effect(0,0);
      kit.dispose();
    },
  };
}
