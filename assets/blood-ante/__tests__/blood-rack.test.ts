import { expect, it } from 'vitest';
import { Visibility, VisibilityStateValue } from '@forgeax/engine/render';
import { tableBloodRack, BLOOD_RACK_LAYOUT } from '../table-blood-rack.ts';
import { shotFraming } from '../table-camera.ts';

const ok = <T>(value:T) => ({unwrap:()=>value});
function setup(actor:'player'|'boss') {
  const handles = new Set<unknown>();
  const nodes = new Set<Map<unknown,unknown>>();
  const assets = {
    create(data:unknown) { handles.add(data); return ok(data); },
    release(h:unknown) { expect(handles.delete(h)).toBe(true); return ok(undefined); },
  };
  const world = {
    spawn(...entries:{component:unknown,data:unknown}[]) {
      const node = new Map(entries.map(({component,data})=>[component,data]));
      nodes.add(node);
      return ok(node);
    },
    set(node:Map<unknown,unknown>,key:unknown,value:unknown) {
      expect(node.has(key)).toBe(true);
      node.set(key,value);
      return ok(undefined);
    },
    despawn(node:Map<unknown,unknown>) { expect(nodes.delete(node)).toBe(true); return ok(undefined); },
  };
  const hidden = () => [...nodes].filter(n=>(n.get(Visibility) as {state:number})?.state===VisibilityStateValue.hidden).length;
  return {rack:tableBloodRack(world as never,assets as never,{} as never,actor),nodes,handles,hidden};
}

it('keeps the empty lining, completely hides drained liquid and refills even with repeated snapshots',()=>{
  const {rack,hidden,nodes,handles}=setup('boss');
  rack.sync(5,5);
  expect(hidden()).toBe(1); // invisible hit area
  for(let i=0;i<100;i++){ rack.sync(3,5,true); rack.update(1/60); }
  expect(rack.levels()).toEqual([1,1,1,0,0]);
  expect(hidden()).toBe(5); // two liquid bodies and two menisci
  for(let i=0;i<60;i++){ rack.sync(4,5); rack.update(1/60); }
  expect(rack.levels()).toEqual([1,1,1,1,0]);
  expect(hidden()).toBe(3);
  rack.sync(2,2);
  expect(hidden()).toBe(1);
  rack.dispose();
  expect(nodes.size).toBe(0);
  expect(handles.size).toBe(0);
});

it.each(['player','boss'] as const)('leaves gaps at table distance and fits the entire %s rack at 4:3 and wider',actor=>{
  const {rack}=setup(actor);
  const c=BLOOD_RACK_LAYOUT[actor];
  for (const chapterIndex of [0,1,2]) {
    const count=(actor==='boss'?[2,3,5]:[3,3,4])[chapterIndex]!;
    rack.sync(count,count);
    const focus={chapterIndex,bloodFocus:rack.focus,bossHeadFocus:()=>null};
    const shot=shotFraming(actor==='boss'?'bloodBoss':'bloodPlayer',focus)!;
    const distance=Math.hypot(...shot.position.map((v,i)=>v-shot.lookAt[i]!));
    const width=(count-1)*c.spacing+c.bagW;
    expect(width).toBeLessThan(2*(distance-c.bagW*.26)*Math.tan(shot.fov*Math.PI/360)*4/3);
    const table=shotFraming('table',focus)!;
    const depth=Math.hypot(...table.position.map((v,i)=>v-shot.lookAt[i]!));
    const scale=360/(depth*Math.tan(table.fov*Math.PI/360));
    expect((c.spacing-c.bagW)*scale).toBeGreaterThan(4);
    expect(c.bagH*scale).toBeGreaterThan(30);
  }
  rack.dispose();
});
