import {expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import type {AssetRegistry} from '@forgeax/engine/assets-runtime';
import type {EntityHandle,World} from '@forgeax/engine/ecs';
import {ChildOf,Transform} from '@forgeax/engine/scene';
import {MeshFilter,MeshRenderer,Visibility,VisibilityStateValue} from '@forgeax/engine/render';
import type {GameEvent,GameSnapshot,ActorId} from '../original/game/GameEngine.ts';
import {mat4} from '@forgeax/engine/math';
import {itemSlotPosition} from '../table-props.ts';
import {tableWeapon} from '../table-weapon.ts';
import {fixture} from './item-action-fixture.ts';
import {sawStage,sawDisplay} from '../saw-stage.ts';
import {restoreSeconds,sawTiming,sawCues,sawFrame,type SawPose} from '../saw-motion.ts';

const state=(by:ActorId,player:number,boss=0)=>({
  phase:'targeting',pendingShot:by,player:{sawBoost:player},boss:{sawBoost:boss},
}) as GameSnapshot;
const change={type:'state'} as GameEvent;
const shot=(by:ActorId,chamber:'live'|'blank')=>({type:'shot',by,chamber,sawed:true}) as GameEvent;

it('空膛保留短版，切换行动方不会转移外观，实弹消耗后才淡入',()=>{
  const visual=sawDisplay();
  visual.sync(change,state('player',1));
  visual.sync(shot('player','blank'),state('player',1));
  visual.tick(30);
  expect(visual.short).toBe(true);
  expect(visual.restoring).toBe(false);
  visual.sync(change,state('boss',1));
  expect(visual.short).toBe(false);
  visual.sync(change,state('player',1));
  expect(visual.short).toBe(true);
  visual.sync(shot('player','live'),state('player',0));
  expect(visual.opacity).toBe(0);
  visual.tick(restoreSeconds/2);
  expect(visual.opacity).toBeCloseTo(.5);
  visual.tick(restoreSeconds/2);
  expect(visual.restoring).toBe(false);
  expect(visual.short).toBe(false);
  expect(visual.opacity).toBe(1);
});

it('Boss 独立结算，跨层不会残留透明材质',()=>{
  const visual=sawDisplay();
  visual.sync(change,state('boss',0,1));
  expect(visual.short).toBe(true);
  visual.sync(shot('boss','live'),state('player',0));
  visual.tick(.14);
  expect(visual.restoring).toBe(true);
  visual.sync({type:'checkpoint'} as GameEvent,state('player',0));
  expect(visual.restoring).toBe(false);
  expect(visual.short).toBe(false);
});

it('八个栏位拿取、往返和收手时，锯身与双手和袖口始终分离',()=>{
  const bytes=readFileSync(new URL('../models/item_saw.glb',import.meta.url));
  const gltf=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString('utf8'));
  const blade=gltf.nodes.find((n:{name:string})=>n.name==='SawBlade');
  expect(blade.rotation).toBeUndefined();
  const bounds=gltf.accessors[gltf.meshes[blade.mesh].primitives[0].attributes.POSITION];
  const axes=[0,1,2];
  const min=axes.map(i=>blade.translation[i]+blade.scale[i]*bounds.min[i]);
  const max=axes.map(i=>blade.translation[i]+blade.scale[i]*bounds.max[i]);
  const matrix=(p:SawPose)=>mat4.compose(mat4.create(),p.pos,p.quat,p.scale);
  let clearance=Infinity;
  for(let slot=0;slot<8;slot++){
    const [x,y,z]=itemSlotPosition('player',slot);
    // All paths coincide after pickup. Project the oriented hand boxes
    // into blade space and require at least one separating axis per box.
    const end=slot===0?sawTiming.end:.73;
    for(let frame=0;frame<=Math.ceil(end*120);frame++){
      const f=sawFrame(frame/120,[x,y-.98,z-1.12],'player',false,0,0);
      const inv=mat4.invert(mat4.create(),matrix(f.tool));
      for(const part of f.blocks.slice(0,f.handCount)){
        const m=mat4.multiply(mat4.create(),inv,matrix(part));
        const gap=Math.max(...axes.map(i=>{
          const half=(Math.abs(m[i]!)+Math.abs(m[4+i]!)+Math.abs(m[8+i]!))/2;
          return Math.max(min[i]!-m[12+i]!,m[12+i]!-max[i]!)-half;
        }));
        clearance=Math.min(clearance,gap);
      }
    }
  }
  expect(clearance).toBeGreaterThan(0);
});

it('对局暂停会冻结手锯，取消与收尾释放镜头和手模',()=>{
  const {actions,host,nodes}=fixture();
  const update=vi.fn(),dispose=vi.fn();
  vi.mocked(host.beginSaw).mockReturnValue({update,dispose});
  actions.start('player','saw',1 as EntityHandle,[.78,1,.92],1,0);
  actions.update(1);
  actions.sync(true,1,0,()=>false);
  actions.update(12);
  expect(update).toHaveBeenLastCalledWith(1);
  actions.sync(false,1,0,()=>false);
  actions.update(3);
  expect(update).toHaveBeenLastCalledWith(sawTiming.end);
  expect(host.actionHands).toHaveBeenLastCalledWith(false);
  expect(dispose).toHaveBeenCalledOnce();
  actions.start('boss','saw',1 as EntityHandle,[.78,1,-.92],1,0);
  actions.cancel();
  expect(dispose).toHaveBeenCalledTimes(2);
  expect(host.focus).toHaveBeenCalledOnce();
  actions.dispose();
  expect(nodes.size).toBe(0);
});

it('结算特写和恢复期间保留模型，淡入完成后再收回',()=>{
  const world={set:()=>({unwrap:()=>{}})} as unknown as World;
  const id=1 as EntityHandle;
  let hold=false;
  const motion=tableWeapon(world,id,id,id,id,()=>({
    position:[0,1,1],quat:[0,0,0,1],shot:'table',settled:true,bloodCloseupActive:false,
  }),()=>hold);
  const target=state('player',1);
  const end={...state('player',0),phase:'roundEnd' as const,pendingShot:null};
  motion.onEvent({type:'state',snapshot:target},target);
  motion.update(1);
  hold=true;
  motion.onEvent(shot('player','live'),end);
  motion.onEvent({type:'state',snapshot:end},end);
  motion.update(2);
  expect(motion.holstered).toBe(false);
  hold=false;
  motion.update(.016);
  expect(motion.holstered).toBe(true);
});

// Exercise the real imported geometry and ForgeAX mesh factories without a browser.
it('项目模型离线分段，动画结束后回挂原层级，透明度恢复并清理临时实体',()=>{
  const bytes=readFileSync(new URL('../models/shotgun.glb',import.meta.url));
  const stop=20+bytes.readUInt32LE(12);
  const gltf=JSON.parse(bytes.subarray(20,stop).toString('utf8'));
  const stream=(i:number)=>{
    const a=gltf.accessors[i],v=gltf.bufferViews[a.bufferView];
    const start=bytes.byteOffset+stop+8+(v.byteOffset??0)+(a.byteOffset??0);
    const length=a.count*({SCALAR:1,VEC2:2,VEC3:3}[a.type as string]??1);
    const Type=a.componentType===5126?Float32Array:a.componentType===5123?Uint16Array:Uint32Array;
    return new Type(bytes.buffer,start,length);
  };
  const nodes=new Map<number,Map<unknown,any>>(),bank=new Map<number,any>();
  const ok=(value:unknown)=>({ok:true,value,unwrap:()=>value});
  let next=10;
  const spawn=(...entries:{component:unknown,data:unknown}[])=>{
    nodes.set(++next,new Map(entries.map(e=>[e.component,e.data])));
    return ok(next);
  };
  const put=(id:number,c:unknown,d:unknown)=>{
    nodes.get(id)!.set(c,d);
    return ok(null);
  };
  const world={
    spawn, set:put,addComponent(id:number,e:any){return put(id,e.component,e.data)},
    get(id:number,c:unknown){return nodes.get(id)?.has(c)?ok(nodes.get(id)!.get(c)):{ok:false}},
    iterDescendants(id:number){return [...nodes.keys()].filter(k=>nodes.get(k)!.get(ChildOf)?.parent===id)},
    despawn(id:number){expect(nodes.delete(id)).toBe(true);return ok(null)},
  };
  const updates:number[]=[];
  const assets={
    create(data:unknown){bank.set(++next,data);return ok(next)},
    read(id:number){return ok(bank.get(id))},
    update(id:number,data:any){updates.push(data.values.baseColor[3]);return ok(null)},
    release(id:number){expect(bank.delete(id)).toBe(true);return ok(null)},
  };
  const source=1 as EntityHandle,parent=2 as EntityHandle;
  nodes.set(source,new Map());
  for(const node of gltf.nodes){
    if(node.mesh===undefined)continue;
    // Use the uncompressed primary primitive of each node. The secondary
    // trim uses meshopt and is decoded by the engine in the game.
    const p=gltf.meshes[node.mesh].primitives[0];
    expect(gltf.bufferViews[gltf.accessors[p.attributes.POSITION].bufferView].buffer).toBe(0);
    const id=++next;
    bank.set(id,{attributes:{position:stream(p.attributes.POSITION),normal:stream(p.attributes.NORMAL),
      uv:p.attributes.TEXCOORD_0===undefined?undefined:stream(p.attributes.TEXCOORD_0)},
      indices:stream(p.indices),materialSlots:[{}]});
    spawn({component:ChildOf,data:{parent:source}},{component:MeshFilter,data:{assetHandle:id}},
      {component:MeshRenderer,data:{materials:[p.material+1]}},
      {component:Transform,data:{pos:node.translation??[0,0,0],scale:node.scale??[1,1,1],quat:node.rotation??[0,0,0,1]}});
  }
  const before=[nodes.size,bank.size];
  const cue=vi.fn();
  const stage=sawStage(world as unknown as World,assets as unknown as AssetRegistry,parent,source,cue,()=>false);
  stage.event(change,state('player',1));
  const root=3 as EntityHandle,tool=4 as EntityHandle;
  nodes.set(tool,new Map());
  const action=stage.begin(root,tool,[.78,.02,-.2],'player');
  const [main,piece]=world.iterDescendants(root);
  expect(world.iterDescendants(main!).length).toBeGreaterThan(1);
  expect(world.iterDescendants(piece!).length).toBeGreaterThan(0);
  action.update(2);
  expect(nodes.get(main!)!.get(Transform).pos[0]).toBeCloseTo(nodes.get(piece!)!.get(Transform).pos[0],6);
  action.update(3.5);
  expect(nodes.get(main!)!.get(Transform).pos).not.toEqual(nodes.get(piece!)!.get(Transform).pos);
  action.dispose();
  expect(world.iterDescendants(root)).toHaveLength(0);
  expect(nodes.get(piece!)!.get(Visibility).state).toBe(VisibilityStateValue.hidden);
  expect(nodes.get(source)!.get(Visibility).state).toBe(VisibilityStateValue.hidden);
  stage.event(shot('player','live'),state('player',0));
  stage.update(4,false);
  stage.update(0);
  expect(stage.restoring).toBe(true);
  expect(updates.at(-1)).toBe(0);
  expect(cue).not.toHaveBeenCalledWith('restore');
  stage.update(restoreSeconds/2);
  expect(updates.at(-1)).toBeCloseTo(.5);
  stage.update(1);
  expect(nodes.get(source)!.get(Visibility).state).toBe(VisibilityStateValue.inherited);
  expect(stage.appearance.mode).toBe('full');
  expect(stage.restoring).toBe(true);
  stage.update(.5);
  expect(stage.restoring).toBe(false);
  expect(cue.mock.calls.flat()).toEqual([...sawCues.map(c=>c[1]),'restore']);
  stage.dispose();
  nodes.delete(tool);
  expect([nodes.size,bank.size]).toEqual(before);
});
