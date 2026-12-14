import { describe, expect, it, vi } from 'vitest';
import { Name, Transform } from '@forgeax/engine/scene';
import type { World, EntityHandle } from '@forgeax/engine/ecs';
import { attachCorridorMotion, corridorChannel, readyFlicker, type CorridorAction, type CorridorEvent } from '../corridor-motion.ts';

function readyFixture(reducedMotion:boolean) {
  const nodes=['DoorPivotL','DoorPivotR','DoorPlateRuntimeL','RightDoorSealRuntime',
    'ResumePlateRuntime1','ResumePlateRuntime2','ResumePlateRuntime3','SilhouetteRuntime','RushRuntime','Opal.001'];
  const camera=99 as EntityHandle;
  const cameraWrite=vi.fn();
  const world={
    iterDescendants:()=>nodes.keys(),
    get:(id:number,kind:unknown)=>({
      ok:true,value:kind===Name?{value:nodes[id]}:{},
      unwrap:()=>({pos:[0,1,0],quat:[0,0,0,1]}),
    }),
    set:(id:number,kind:unknown)=>{
      if(id===camera && kind===Transform)cameraWrite();
      return {unwrap:()=>{}};
    },
  } as unknown as World;
  const events:CorridorEvent[]=[];
  const messages=new EventTarget();
  const port=Object.assign(messages,{postMessage:({event}:{event:CorridorEvent})=>events.push(event)}) as unknown as MessagePort;
  const send=(action:CorridorAction)=>messages.dispatchEvent(new MessageEvent('message',{data:{channel:corridorChannel,action}}));
  const enter=vi.fn();
  const motion=attachCorridorMotion(world,camera,0 as EntityHandle,port,enter);
  send({type:'sync',resumeLevel:3,reducedMotion});
  const phase=()=>events.filter(e=>e.type==='phase').at(-1)?.phase;
  return {motion,send,phase,enter,cameraWrite};
}

function corridorFixture(side:'L'|'R',reducedMotion:boolean) {
  const {motion,send,phase,enter,cameraWrite}=readyFixture(reducedMotion);
  send({type:'walk',reducedMotion,showSilhouette:false});
  send({type:'skip'});
  send({type:'door',side});
  send({type:'covered'}); // A premature message must not switch the camera.
  for(let i=0;i<200 && phase()!=='black' && phase()!=='done';i++)motion.update(1/60);
  return {motion,send,phase,enter,cameraWrite};
}

describe('走廊等待时的吊灯',()=>{
  it('原版第一组三次短灭，间隙轻抖，第四个窗口跳过',()=>{
    const start=0.9475290801885421;
    expect(readyFlicker(start-.001)).toBe(1);
    for(const ms of [1,79,171,219,461,599]) expect(readyFlicker(start+ms/1000)).toBe(.06);
    for(const ms of [81,169,221,459,601,799]){
      const scale=readyFlicker(start+ms/1000);
      expect(scale).toBeGreaterThanOrEqual(.82);
      expect(scale).toBeLessThan(1);
    }
    expect(readyFlicker(start+.801)).toBe(1);
    for(let i=0;i<240;i++) expect(readyFlicker(7.2+i/100)).toBe(1);
  });
  it('短灭时出发立即恢复，步行、选门不再闪烁',()=>{
    const {motion,send}=readyFixture(false);
    motion.update(.98);
    expect(motion.lampScale).toBe(.06);
    send({type:'walk',reducedMotion:false,showSilhouette:false});
    expect(motion.lampScale).toBe(1);
    motion.update(.98);
    expect(motion.lampScale).toBe(1);
    send({type:'skip'});
    motion.update(.98);
    expect(motion.lampScale).toBe(1);
    motion.dispose();
  });
  it('减少动态效果时从等待开始保持常亮',()=>{
    const {motion}=readyFixture(true);
    motion.update(.98);
    expect(motion.lampScale).toBe(1);
    motion.dispose();
  });
});

describe('走廊向房间移交镜头',()=>{
  it('黑影经过时吊灯缓暗，门开后才出现背光，切回房间后关闭',()=>{
    const {motion,send,phase}=readyFixture(false);
    send({type:'walk',reducedMotion:false,showSilhouette:true});
    motion.update(8.99);
    expect(motion.shadow).toBe('walk');
    expect(motion.lampScale).toBeCloseTo(.53);
    expect(motion.doorwayGlow).toBe(0);
    motion.update(.52);
    expect(motion.shadow).toBe('walk');
    motion.update(1.51);
    expect(phase()).toBe('choose');
    expect(motion.lampScale).toBe(1);
    send({type:'door',side:'L'});
    motion.update(.73);
    expect(motion.doorwayGlow).toBe(0);
    motion.update(1.42);
    expect(motion.shadow).toBe('door');
    expect(motion.doorwayGlow).toBeGreaterThan(.6);
    expect(motion.lampScale).toBeLessThan(.25);
    motion.update(.8);
    expect(phase()).toBe('black');
    expect(motion.doorwayGlow).toBe(0);
    motion.dispose();
  });
  for(const reduced of [false,true]){
    it('完全遮住后预渲染，移交后不再写走廊镜头，减少动态='+reduced,()=>{
      const {motion,send,phase,enter,cameraWrite}=corridorFixture('L',reduced);
      expect(phase()).toBe('black');
      expect(enter).not.toHaveBeenCalled();
      motion.update(.5);
      expect(enter).not.toHaveBeenCalled();
      send({type:'covered'});
      cameraWrite.mockClear();
      expect(motion.update(.01)).toBe(true);
      expect(enter).toHaveBeenCalledWith('L');
      send({type:'covered'});
      expect(motion.update((reduced?2.2:2.9)-.52)).toBe(true);
      expect(motion.update(.02)).toBe(false);
      expect(phase()).toBe('done');
      expect(motion.update(.1)).toBe(false);
      expect(enter).toHaveBeenCalledTimes(1);
      expect(cameraWrite).not.toHaveBeenCalled();
      motion.dispose();
    });
  }
  it('黑幕确认迟到时仍先切机位，再交出前端控制权',()=>{
    const {motion,send,phase,enter}=corridorFixture('L',true);
    motion.update(3);
    expect(phase()).toBe('black');
    expect(enter).not.toHaveBeenCalled();
    send({type:'covered'});
    expect(motion.update(.01)).toBe(true);
    expect(motion.update(.01)).toBe(false);
    expect(enter).toHaveBeenCalledOnce();
    motion.dispose();
  });
  it('主菜单续档只接管一次，且必须先有有效层首存档',()=>{
    const {motion,send,phase,enter,cameraWrite}=readyFixture(false);
    send({type:'sync',resumeLevel:null,reducedMotion:false});
    send({type:'resume'});
    expect(phase()).toBe('ready');
    expect(enter).not.toHaveBeenCalled();
    send({type:'sync',resumeLevel:2,reducedMotion:false});
    send({type:'resume'});
    send({type:'resume'});
    send({type:'walk',readPaper:true,reducedMotion:false,showSilhouette:true});
    expect(phase()).toBe('done');
    expect(enter).toHaveBeenCalledWith('R');
    expect(enter).toHaveBeenCalledOnce();
    expect(motion.update(.016)).toBe(false);
    expect(cameraWrite).not.toHaveBeenCalled();
    motion.dispose();
  });
  it('右门不等左门黑场，直接续档',()=>{
    const {motion,phase,enter}=corridorFixture('R',false);
    expect(phase()).toBe('done');
    expect(enter).toHaveBeenCalledWith('R');
    expect(motion.update(.016)).toBe(false);
    expect(enter).toHaveBeenCalledOnce();
    motion.dispose();
  });
});
