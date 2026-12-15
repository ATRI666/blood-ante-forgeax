import {expect, vi} from 'vitest';
import {tableItemActions, type ItemActionHost} from '../item-actions.ts';
import {ChildOf, Name, Transform} from '@forgeax/engine/scene';
import {MeshRenderer} from '@forgeax/engine/render';
import type {World, EntityHandle} from '@forgeax/engine/ecs';
import type {AssetRegistry} from '@forgeax/engine/assets-runtime';

export function fixture(){
  const parts=['GlassTube','SerumFluid','Plunger','PlungerStop','Lens','BrassRing'];
  const nodes = new Set<number>();
  let id=10;
  const ok=(value:unknown)=>({ok:true,value,unwrap:()=>value});
  const transforms=new Map<number,Record<string,unknown>>();
  const initial={pos:[0,0,0],quat:[0,0,0,1],scale:[1,1,1]};
  const world={
    spawn(){nodes.add(++id);return ok(id)},
    get(n:number,c:unknown){
      if(c===ChildOf)return ok({parent:0});
      if(c===Name && parts[n-2])return ok({value:parts[n-2]});
      if(c===Transform)return ok({...initial,...transforms.get(n)});
      if(c===MeshRenderer)return ok({});
      return {ok:false};
    },
    set:vi.fn((n:number,c:unknown,data:Record<string,unknown>)=>{
      if(c===Transform) transforms.set(n,{...transforms.get(n),...data});
      return ok(null);
    }),
    addComponent:()=>ok(null),
    iterDescendants(n:number){return n===1?[2,3,4,5,6,7]:[]},
    despawn(n:number){expect(nodes.delete(n)).toBe(true);return ok(null)},
  };
  const assets={read:()=>ok({}),update:()=>ok(null),create:vi.fn(()=>ok({})),release:vi.fn(()=>ok(null))};
  const host:ItemActionHost={
    flip:vi.fn(),bossFocus:vi.fn(),focus:vi.fn(),rest:vi.fn(),contact:vi.fn(),commit:vi.fn(),restHands:vi.fn(),
    handMotion:vi.fn(),beginSaw:vi.fn(()=>({update:vi.fn(),dispose:vi.fn()})),syringeCue:vi.fn(),actionHands:vi.fn(),lensEffect:vi.fn(),reducedMotion:()=>false,
  };
  const actions=tableItemActions(world as unknown as World,assets as unknown as AssetRegistry,0 as EntityHandle,host);
  const start=()=>actions.start('player','sedative',1 as EntityHandle,[.78,1,.92],1,0);
  return {actions,host,assets,nodes,start,world};
}
