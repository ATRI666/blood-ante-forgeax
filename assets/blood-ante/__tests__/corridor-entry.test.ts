import { describe, expect, it, vi } from 'vitest';
import { Name, Transform } from '@forgeax/engine/scene';
import type { World, EntityHandle } from '@forgeax/engine/ecs';
import { attachCorridorMotion, corridorChannel, readyFlicker, type CorridorAction, type CorridorEvent } from '../corridor-motion.ts';
import { changedScene, watchCorridorFrame } from '../resume-frame.ts';

function readyFixture(reducedMotion:boolean, canEnter=()=>true) {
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
  const motion=attachCorridorMotion(world,camera,0 as EntityHandle,port,enter,canEnter);
  send({type:'sync',resumeLevel:3,reducedMotion});
  const phase=()=>events.filter(e=>e.type==='phase').at(-1)?.phase;
  const cues=()=>events.filter(e=>e.type==='audio');
  return {motion,send,phase,enter,cameraWrite,cues};
}

describe('走廊实录音效',()=>{
  it.each([30,60,144])('每秒 %i 帧时捏纸、老鼠露头各响一次',fps=>{
    const {motion,send,cues}=readyFixture(false);
    send({type:'walk',readPaper:true,reducedMotion:false,showSilhouette:false});
    const times:number[]=[];
    for(let i=1;i<=fps*10;i++){
      motion.update(1/fps);
      if(cues().length>times.length)times.push(i/fps);
    }
    expect(cues()).toEqual([
      {type:'audio',cue:'rustle'},
      {type:'audio',cue:'rat',direction:1,distant:true},
    ]);
    expect(times[0]).toBeCloseTo(1.69,1);
    expect(times[1]).toBeCloseTo(4.8+2.54+.52,1);
    motion.dispose();
  });

  it('待机穿行有静默间隔，反向时声像跟随，飞行期间无鼠叫',()=>{
    const {motion,send,cues}=readyFixture(false);
    send({type:'sync',resumeLevel:1,reducedMotion:false,flying:true});
    for(let i=0;i<100;i++)motion.update(.05);
    expect(cues()).toEqual([]);
    send({type:'paperLanded'});
    for(let i=0;i<640;i++)motion.update(.05);
    expect(cues()).toEqual([
      {type:'audio',cue:'rat',direction:1,distant:false},
      {type:'audio',cue:'rat',direction:-1,distant:false},
    ]);
    motion.dispose();
  });

  it('减少动态效果时仍有纸声，老鼠隐藏时无叫声',()=>{
    const {motion,send,cues}=readyFixture(true);
    send({type:'walk',readPaper:true,reducedMotion:true,showSilhouette:false});
    for(let i=0;i<200;i++)motion.update(.05);
    expect(cues()).toEqual([{type:'audio',cue:'rustle'}]);
    motion.dispose();
  });

  it('提前跳过后不补播',()=>{
    const {motion,send,cues}=readyFixture(false);
    send({type:'walk',readPaper:true,reducedMotion:false,showSilhouette:false});
    motion.update(1.3);
    send({type:'skip'});
    motion.update(9);
    expect(cues()).toEqual([]);
    motion.dispose();
  });
});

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
  it('B1 开门跟拍只穿过一次门槛，最终与原主菜单机位对齐',()=>{
    const {motion,send}=readyFixture(false);
    send({type:'sync',resumeLevel:3,reducedMotion:false,flying:true});
    let previous=6,crossings=0;
    for(let n=0;n<=195;n++){
      send({type:'approach',seconds:n/60});
      motion.update(1/60);
      const frame=motion.opening!;
      const [x,,z]=frame.eye;
      expect(frame.paper).toBeNull();
      expect(z).toBeLessThanOrEqual(previous);
      if(z<=2.4 && previous>2.4)crossings++;
      if(z>1.9 && z<2.55)expect(Math.abs(x)).toBeLessThan(.65);
      previous=z;
    }
    expect(crossings).toBe(1);
    const aligned=motion.opening!;
    expect(aligned.entryLight).toBe(0);
    send({type:'paperLanded'});
    motion.update(0);
    for(let i=0;i<3;i++){
      expect(motion.opening!.eye[i]).toBeCloseTo(aligned.eye[i]!,5);
      expect(motion.opening!.target[i]).toBeCloseTo(aligned.target[i]!,5);
    }
    expect(motion.opening!.approaching).toBe(false);
    expect(motion.opening!.paper).toBeTruthy();
    motion.dispose();
  });
  it('加载动画持有契纸时墙上不重复显示，落定后再开始老鼠待机',()=>{
    const {motion,send,phase}=readyFixture(false);
    send({type:'sync',resumeLevel:1,reducedMotion:false,flying:true});
    motion.update(2.8);
    expect(motion.opening?.paper).toBeNull();
    expect(motion.opening?.rat).toBeNull();
    send({type:'paperLanded'});
    motion.update(.01);
    expect(phase()).toBe('ready');
    expect(motion.opening?.paper).toBeTruthy();
    expect(motion.opening?.rat).toBeNull();
    motion.update(2.7);
    expect(motion.opening?.rat).toBeTruthy();
    send({type:'walk',readPaper:true,reducedMotion:false,showSilhouette:true});
    motion.update(1.2);
    expect(motion.opening?.hand).toBe(true);
    motion.dispose();
  });
  it('续档只在换景后揭幕，忽略原画面、灯光变暗和空帧',()=>{
    const corridor=new Uint8ClampedArray([30,12,6,255,200,110,52,255]);
    expect(changedScene(corridor,corridor)).toBe(false);
    expect(changedScene(corridor,new Uint8ClampedArray([15,6,3,255,100,55,26,255]))).toBe(false);
    expect(changedScene(corridor,new Uint8ClampedArray(8))).toBe(false);
    expect(changedScene(corridor,new Uint8ClampedArray([180,104,52,255,28,21,16,255]))).toBe(true);
    expect(watchCorridorFrame(null)).toBeUndefined();
  });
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
  it.each([false,true])('黑幕回执丢失也能进入房间，迟到的消息不重复开局，减少动态=%s', reduced=>{
    const {motion,send,phase,enter,cameraWrite}=corridorFixture('L',reduced);
    motion.update(3);
    expect(enter).not.toHaveBeenCalled();
    cameraWrite.mockClear();
    expect(motion.update(1)).toBe(true);
    expect(enter).toHaveBeenCalledWith('L');
    expect(motion.update(.01)).toBe(false);
    send({type:'covered'});
    send({type:'blackoutElapsed'});
    expect(motion.update(.01)).toBe(false);
    expect(phase()).toBe('done');
    expect(enter).toHaveBeenCalledOnce();
    expect(cameraWrite).not.toHaveBeenCalled();
    motion.dispose();
  });
  it('渲染时钟停顿仍让出一帧给房间，再按界面时钟揭幕',()=>{
    const {motion,send,phase,enter}=corridorFixture('L',false);
    send({type:'covered'});
    send({type:'blackoutElapsed'});
    expect(motion.update(0)).toBe(true);
    expect(enter).toHaveBeenCalledOnce();
    expect(phase()).toBe('black');
    expect(motion.update(0)).toBe(false);
    expect(phase()).toBe('done');
    motion.dispose();
  });
  it('不支持 WebGPU 的开局在黑幕重同步后仍保留兼容配置',()=>{
    const {motion,send,phase}=readyFixture(false);
    send({type:'sync',resumeLevel:null,reducedMotion:false,webGpuAvailable:false});
    send({type:'walk',reducedMotion:false,showSilhouette:false});
    send({type:'skip'});
    send({type:'door',side:'L'});
    for(let i=0;i<200 && phase()!=='black';i++)motion.update(1/60);
    send({type:'sync',resumeLevel:null,reducedMotion:false});
    expect(motion.webGpuAvailable).toBe(false);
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
    expect(phase()).toBe('resuming');
    expect(motion.update(.016)).toBe(false);
    expect(phase()).toBe('done');
    expect(enter).toHaveBeenCalledWith('R');
    expect(enter).toHaveBeenCalledOnce();
    expect(motion.update(.016)).toBe(false);
    expect(cameraWrite).not.toHaveBeenCalled();
    motion.dispose();
  });
  for(const reduced of [false,true]){
    it('续档在场景更新中切换，不再写回走廊，减少动态='+reduced,()=>{
      const {motion,send,enter,cameraWrite}=readyFixture(reduced);
      motion.update(.2);
      cameraWrite.mockClear();
      send({type:'resume'});
      expect(motion.opening).toBeNull();
      expect(enter).not.toHaveBeenCalled();
      for(let n=0;n<6;n++) expect(motion.update(.5)).toBe(false);
      expect(enter).toHaveBeenCalledOnce();
      expect(cameraWrite).not.toHaveBeenCalled();
      motion.dispose();
    });
  }
  it('右门不等左门黑场，直接续档',()=>{
    const {motion,phase,enter}=corridorFixture('R',false);
    expect(phase()).toBe('done');
    expect(enter).toHaveBeenCalledWith('R');
    expect(motion.update(.016)).toBe(false);
    expect(enter).toHaveBeenCalledOnce();
    motion.dispose();
  });
});

it('牌桌仍在后台加载时不切换镜头，就绪后仅续档一次',()=>{
  let ready=false;
  const {motion,send,phase,enter}=readyFixture(false,()=>ready);
  send({type:'resume'});
  expect(motion.update(10)).toBe(true);
  expect(enter).not.toHaveBeenCalled();
  ready=true;
  motion.update(.016);
  motion.update(.016);
  expect(phase()).toBe('done');
  expect(enter).toHaveBeenCalledOnce();
  motion.dispose();
});
