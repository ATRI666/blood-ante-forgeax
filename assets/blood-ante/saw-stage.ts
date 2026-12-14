import type { AssetRegistry } from '@forgeax/engine/assets-runtime';
import type { EntityHandle,World } from '@forgeax/engine/ecs';
import { meshFromInterleaved } from '@forgeax/engine/geometry';
import { Materials,MeshFilter,MeshRenderer,Visibility,VisibilityStateValue } from '@forgeax/engine/render';
import { ChildOf,Transform } from '@forgeax/engine/scene';
import type { AssetHandle } from '@forgeax/engine/types';
import type { ActorId,GameEvent,GameSnapshot } from './original/game/GameEngine.ts';
import { matrixTo,propKit } from './table-props.ts';
import { playerBlocks } from './player-hand.ts';
import { restoreAlpha,restoreSeconds,sawCues,sawFrame,sawTiming,type SawCue,type SawPose } from './saw-motion.ts';
import { splitSurface,type Surface } from './split-visual.ts';

type V=readonly [number,number,number];
type Material=AssetHandle<'material'>;
const identity:SawPose={pos:[0,0,0],quat:[0,0,0,1],scale:[1,1,1]};
export type BeginSaw=(root:EntityHandle,tool:EntityHandle,from:V,actor:ActorId)=>{
  update(t:number):void;dispose():void;
};

// The two actors share one visible prop. Restore only when the owner's boost
// is consumed. The execution snapshot itself does not identify the shooter.
export function sawDisplay(){
  let owner:ActorId='player',short=false,fade=restoreSeconds;
  return {
    get short(){return short;},
    get opacity(){return restoreAlpha(fade);},
    get restoring(){return !short && fade<restoreSeconds;},
    tick(dt:number){fade=Math.min(restoreSeconds,fade+dt);},
    sync(event:GameEvent,state:GameSnapshot){
      if(event.type==='checkpoint'){
        owner='player';short=false;fade=restoreSeconds;return;
      }
      if(event.type==='execution'||event.type==='shot')owner=event.by;
      else if(event.type==='itemUsed' && (event.stolen ?? event.item)==='saw')owner=event.actor;
      else if(state.phase==='targeting' && state.pendingShot)owner=state.pendingShot;
      if(event.type==='shot' && event.sawed && event.chamber==='live'){
        short=false;fade=0;return;
      }
      short=state[owner].sawBoost>0;
      if(short)fade=restoreSeconds;
    },
  };
}

// Bake the imported scene into its own coordinate space without mutating
// any shared asset. Each primitive keeps its material and texture coordinates.
function readScene(world:World,assets:AssetRegistry,source:EntityHandle){
  const surfaces:{vertices:number[],indices?:Uint16Array|Uint32Array,material?:Material}[]=[];
  let min=Infinity,max=-Infinity;
  for(const node of [source,...world.iterDescendants(source)]){
    const filter=world.get(node,MeshFilter);
    if(!filter.ok)continue;
    const mesh=assets.read(filter.value.assetHandle).unwrap();
    const m=matrixTo(world,node,source);
    const stream=(a:Float32Array|Uint16Array|ArrayBuffer|undefined)=>
      a instanceof ArrayBuffer?new Float32Array(a):a;
    const p=stream(mesh.attributes.position),n=stream(mesh.attributes.normal),uv=stream(mesh.attributes.uv);
    if(!p?.length)throw new Error('Missing prop vertex positions');
    const renderer=world.get(node,MeshRenderer);
    const fallback=mesh.materialSlots?.[0]?.defaultMaterial;
    const material=(renderer.ok?renderer.value.materials[0]:undefined) ??
      (typeof fallback==='number'?fallback:undefined);
    const vertices:number[]=[];
    const norm=[0,4,8].map(i=>1/Math.max(1e-12,m[i]!**2+m[i+1]!**2+m[i+2]!**2));
    for(let i=0;i<p.length/3;i++){
      const x=p[i*3]!,y=p[i*3+1]!,z=p[i*3+2]!;
      const nx=(n?.[i*3]??0)*norm[0]!,ny=(n?.[i*3+1]??1)*norm[1]!,nz=(n?.[i*3+2]??0)*norm[2]!;
      const dot=(r:number,a:number,b:number,c:number)=>m[r]!*a+m[4+r]!*b+m[8+r]!*c;
      const depth=dot(2,x,y,z)+m[14]!;
      min=Math.min(min,depth);max=Math.max(max,depth);
      const u=dot(0,nx,ny,nz),v=dot(1,nx,ny,nz),w=dot(2,nx,ny,nz),len=Math.hypot(u,v,w)||1;
      vertices.push(dot(0,x,y,z)+m[12]!,dot(1,x,y,z)+m[13]!,depth,
        u/len,v/len,w/len,uv?.[2*i]??0,uv?.[2*i+1]??0);
    }
    surfaces.push({vertices,indices:mesh.indices,material});
  }
  if(!(min<max))throw new Error('Missing prop bounds');
  const plane=min+.176*(max-min);
  return {surfaces,plane,center:(min+plane)/2};
}

export function sawStage(world:World,assets:AssetRegistry,parent:EntityHandle,source:EntityHandle,
  cue:(id:SawCue)=>void,reduced:()=>boolean){
  const display=sawDisplay();
  const kit=propKit(world,assets);
  const main=kit.group(parent,{},true), piece=kit.group(parent,{},true);
  const face=kit.group(main,{},true);
  const show=(id:EntityHandle,visible:boolean)=>{
    const data={state:visible?VisibilityStateValue.inherited:VisibilityStateValue.hidden};
    if(world.get(id,Visibility).ok)world.set(id,Visibility,data).unwrap();
    else world.addComponent(id,{component:Visibility,data}).unwrap();
  };
  const metal=kit.material(Materials.standard({baseColor:[.24,.23,.21,1],metallic:.65,roughness:.43}));
  const ghost=kit.material(Materials.standard({
    baseColor:[.46,.53,.61,0],metallic:.3,roughness:.44,
    emissive:[.12,.16,.2],emissiveIntensity:.6,queue:3000,
    renderState:{depthWriteEnabled:false,blend:{
      color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha',operation:'add'},
      alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha',operation:'add'},
    }},
  }));
  const materials:{node:EntityHandle,mat:Material}[]=[];
  let plane=0,center=0,ready=false,active=false;
  function prepare(){
    if(ready)return;
    const model=readScene(world,assets,source);
    plane=model.plane;center=model.center;
    const mesh=(s:Surface)=>kit.mesh(meshFromInterleaved(new Float32Array(s.vertices),new Uint32Array(s.indices)).unwrap());
    for(const data of model.surfaces){
      const parts=splitSurface(data.vertices,data.indices,plane);
      const mat=data.material??metal;
      if(parts.main.indices.length)kit.spawn(main,mesh(parts.main),mat,{});
      if(parts.piece.indices.length)materials.push({node:kit.spawn(piece,mesh(parts.piece),mat,{}),mat});
      if(parts.face.indices.length)kit.spawn(face,mesh(parts.face),metal,{});
    }
    ready=true;
  }
  let previous='full';
  // Give the fully opaque model a beat before the table lowers it.
  let restoredHold=0;
  const mode=(next:'full'|'short'|'ghost'|'action')=>{
    if(next===previous)return;
    show(source,next==='full');
    show(main,next!=='full');
    show(piece,next==='ghost'||next==='action');
    show(face,next==='short'||next==='ghost');
    if(previous==='ghost'||next==='ghost'){
      for(const {node,mat} of materials)world.set(node,MeshRenderer,{materials:[next==='ghost'?ghost:mat]}).unwrap();
    }
    previous=next;
  };
  const sync=()=>{
    if(active||!ready)return;
    if(display.restoring) {
      mode('ghost');
      const a=display.opacity;
      assets.update(ghost,{values:{
        baseColor:[.46-.26*a,.53-.32*a,.61-.39*a,a],
        emissiveIntensity:.6*(1-a),metallic:.3+.65*a,roughness:.44-.12*a,
      }}).unwrap();
    }else mode(display.short?'short':'full');
  };
  const attach=(p:EntityHandle)=>{
    for(const id of [main,piece]){
      world.set(id,ChildOf,{parent:p}).unwrap();
      world.set(id,Transform,identity).unwrap();
    }
  };
  const begin:BeginSaw=(root,tool,from,actor)=>{
    prepare();
    const hands=propKit(world,assets),block=playerBlocks(hands);
    const nodes:EntityHandle[]=[];
    // The inventory display has a separate normalisation group. The action
    // animates the original glTF in its authored coordinate space.
    for(const id of world.iterDescendants(tool)){
      const link=world.get(id,ChildOf);
      if(link.ok&&link.value.parent===tool)world.set(id,Transform,identity).unwrap();
    }
    active=true;
    attach(root);
    mode('action');
    let next=0;
    return {
      update(t){
        const f=sawFrame(t,from,actor,reduced(),plane,center);
        world.set(tool,Transform,f.tool).unwrap();
        world.set(main,Transform,f.main).unwrap();
        world.set(piece,Transform,f.piece).unwrap();
        show(face,t>=sawTiming.commit);
        for(const [i,b] of f.blocks.entries()){
          const id=nodes[i];
          if(id===undefined)nodes.push(block(root,b.color,[...b.pos],[...b.scale],b.quat));
          else world.set(id,Transform,{pos:b.pos,scale:b.scale,quat:b.quat}).unwrap();
        }
        while(next<sawCues.length && t>=sawCues[next]![0])cue(sawCues[next++]![1]);
      },
      dispose(){
        hands.dispose();
        attach(parent);
        active=false;
        sync();
      },
    };
  };
  return {
    begin,
    get appearance(){return {mode:previous,opacity:display.opacity};},
    get restoring(){return display.restoring || restoredHold>0;},

    event(event:GameEvent,state:GameSnapshot){
      if(event.type==='checkpoint'||event.type==='execution'||state.phase==='targeting')restoredHold=0;
      display.sync(event,state);
      sync();
    },
    update(dt:number,visible=true){
      if(!visible||dt<=0)return;
      if(!display.restoring){
        if(restoredHold>0)restoredHold=Math.max(0,restoredHold-dt);
        return;
      }
      if(display.opacity===0)cue('restore');
      display.tick(dt);
      if(!display.restoring)restoredHold=.48;
      sync();
    },
    dispose(){mode('full');kit.dispose();},
  };
}
