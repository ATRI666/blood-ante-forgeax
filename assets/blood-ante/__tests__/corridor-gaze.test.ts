import { describe,it,expect } from 'vitest';
import { burrows,entryFrame,paperEdge,readingSeconds } from '../corridor-gaze.ts';

const f=(phase:string,t:number,reduce=false)=>{
  const progress=phase==='walk'?t/11:0;
  const z=-10.4*(1-Math.cos(Math.PI*progress))/2;
  return entryFrame(phase,t,t,reduce,[0,1.6+.006*Math.sin(2.1*t),z],[0,1.5,-14],t,0)!;
};
describe('原走廊第一人称开场',()=>{
  it('揭纸之前合拢，翻面、低头和收起时手指不离开纸边',()=>{
    const pinned=f('contract',1.85).paper!;
    expect(pinned.center).toEqual(f('ready',0).paper!.center);
    expect(pinned.grip).toEqual([paperEdge,-.066,0]);
    for(let i=111;i<262;i++){
      const p=f('contract',i/60).paper!;
      expect(p.grip).toEqual(pinned.grip);
      expect(p.close).toBe(1);
      expect(Math.hypot(...p.wrist.map((v,j)=>v-p.center[j]!))).toBeCloseTo(.202,2);
    }
  });
  it('两处洞口正对鼠道，头尾完全进入后才隐藏',()=>{
    for(const [phase,start,dir,z] of [['ready',1.6,1,burrows.menu],['ready',11,-1,burrows.menu],['walk',2.54,1,burrows.walk]] as const){
      const first=f(phase,start+.001).rat!,last=f(phase,start+2.419).rat!;
      expect(first.pos[0]*dir+.27).toBeLessThan(-burrows.back);
      expect(last.pos[0]*dir-.49).toBeGreaterThan(burrows.back);
      for(let i=1;i<=145;i++){
        const rat=f(phase,start+i/60).rat!;
        if(Math.abs(rat.pos[0])>=burrows.lip){
          expect(rat.pos[2]).toBe(z);
          expect(rat.duck).toBe(1);
        }
      }
    }
    expect(f('contract',2.65).rat).toBeNull();
  });
  it('待机在原墙上，取契后回到行走起点',()=>{
    const menu=f('ready',0), start=f('contract',0);
    expect(menu.paper?.center).toEqual(start.paper?.center);
    expect(menu.hand).toBe(false);
    expect(menu.eye).toEqual(start.eye);
    expect(f('contract',1.8).hand).toBe(true);
    expect(f('contract',3.1).paper!.center[1]).toBeLessThan(1.4);
    expect(f('contract',readingSeconds).paper).toBeNull();
    expect(f('walk',0).paper).toBeNull();
    expect(f('walk',0).eye[2]).toBeCloseTo(0);
    expect(f('walk',11).eye[2]).toBe(-10.4);
  });
  it('待机与步行都会横穿，回正后再出现原剪影',()=>{
    expect(f('ready',2.2).rat!.pos[0]).toBeLessThan(0);
    expect(f('ready',3.6).rat!.pos[0]).toBeGreaterThan(0);
    const before=f('walk',3.36),after=f('walk',4.5);
    expect(before.rat!.pos[0]).toBeLessThan(0);
    expect(after.rat!.pos[0]).toBeGreaterThan(0);
    expect(f('walk',3.99).follow).toBeCloseTo(1);
    expect(f('walk',3.99).target[1]).toBeLessThan(1.2);
    expect(f('walk',6).follow).toBe(0);
    expect(f('walk',9).rat).toBeNull();
    expect(f('walk',4,true).follow).toBe(0);
  });
  it('镜头方向连续，接入原有行走后没有突转',()=>{
    let prev=f('contract',0),maxTurn=0,maxShift=0;
    for(let i=1;i<=948;i++){
      const time=i/60;
      const frame=time<readingSeconds?f('contract',time):f('walk',time-readingSeconds);
      const dir=frame.target.map((x,j)=>x-frame.eye[j]!);
      const last=prev.target.map((x,j)=>x-prev.eye[j]!);
      maxTurn=Math.max(maxTurn,Math.acos(Math.min(1,dir.reduce((v,x,j)=>v+x*last[j]!,0)))*180/Math.PI);
      maxShift=Math.max(maxShift,Math.hypot(...frame.eye.map((x,j)=>x-prev.eye[j]!)));
      prev=frame;
    }
    expect(maxTurn).toBeLessThan(1.3);
    expect(maxShift).toBeLessThan(.027);
  });
});
