import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {BossPoseController} from '../BossPose.ts';
import {bossArms} from '../boss-arms.ts';
import {Name} from '@forgeax/engine/scene';

function hit(reducedMotion=false) {
  const pose=new BossPoseController({reducedMotion});
  pose.triggerHit({level:0,damage:1,hpAfter:2,maxHp:5,suspended:true});
  for(let i=0;i<20 && pose.state()==='impact';i++) pose.update(.01);
  expect(pose.state()).toBe('struggle');
  return pose;
}
function sampleAt(seconds:number,reduced=false){
  const pose=hit(reduced);
  for(let i=0;i<Math.round(seconds*100);i++)pose.update(reduced?.0045:.01);
  return pose.sample();
}
describe('third floor suspended reaction',()=>{
  it('folds once, keeps contact through one reach, holds, then cramps and releases in sequence',()=>{
    const first=sampleAt(.42).strain!;
    expect(first.curl).toBeCloseTo(.57);
    expect(first.guard).toBe(1);
    expect(sampleAt(.55).strain!.grasp).toBe(1);
    const hold=sampleAt(.85);
    expect(hold).toEqual(sampleAt(.95));
    expect(hold.strain!.grasp).toBe(0);
    const cramp=sampleAt(1.09).strain!;
    expect(cramp.guard).toBe(1);
    expect(cramp.curl).toBeGreaterThan(hold.strain!.curl);
    expect(cramp.curl-first.curl).toBeLessThan(.05);
    const drop=sampleAt(1.39).strain!;
    expect(drop.guard).toBeGreaterThan(drop.reach);
    expect(sampleAt(1.54).strain!.guard).toBe(0);
    expect(sampleAt(.42,true).strain!.curl).toBeCloseTo(.57*.28);
  });
  it.each([false,true])('enters the original still pose with the head turned away, reduced=%s',reduced=>{
    const pose=hit(reduced);
    pose.holdBeforeStill();
    let yaw=0,steps=0;
    while(pose.state()==='struggle' && ++steps<200){
      pose.update(.01);
      const p=pose.sample();
      expect(p.headYaw).toBeGreaterThanOrEqual(yaw);
      expect(Math.abs(p.roll)).toBeLessThanOrEqual(.081);
      yaw=p.headYaw;
    }
    expect(steps).toBe(Math.ceil(155*(reduced?.45:1)));
    expect(pose.state()).toBe('still');
    const still=pose.sample();
    expect(still).toEqual({pitch:.03,yaw:0,roll:0,y:-.025,z:0,headPitch:-.1,headYaw:Math.PI,
      headRoll:0,armL:.12,armR:.1,forearmL:.04,forearmR:.04,legL:.08,legR:.08,lookWeight:0});
    pose.update(.2);
    expect(pose.sample()).toEqual(still);
    pose.releaseStillHold();
    const seen=new Set<string>();
    for(let i=0;i<130;i++){
      pose.update(.01);
      seen.add(pose.state());
      expect(pose.sample().strain).toBeUndefined();
    }
    expect([...seen]).toEqual(['still','headTurn','recover','idle']);
  });
  it('keeps the guard planted and both arms continuous with the actual bind rotations',()=>{
    const skin=readFileSync(new URL('../models/boss_1-skins/arm-l.glb',import.meta.url));
    const {nodes}=JSON.parse(skin.subarray(20,20+skin.readUInt32LE(12)).toString()) as {
      nodes:{name:string;rotation?:number[]}[]
    };
    const rotations=new Map<string,number[]>();
    const rig=bossArms({
      iterDescendants:()=>nodes.keys(),
      get:(i:number,key:unknown)=>key===Name?{ok:true,value:{value:nodes[i].name}}:
        {unwrap:()=>({quat:nodes[i].rotation??[0,0,0,1]})},
      set:(i:number,_:unknown,{quat}:{quat:number[]})=>{
        rotations.set(nodes[i].name,quat);
        return {unwrap(){}};
      },
    } as never);
    rig.bind(0 as never);
    const pose=hit();
    let prev=new Map<string,number[]>(), maxStep=0;
    for(let i=0;i<158;i++){
      rig.update(.01,pose.sample(),true,false);
      for(const [name,q] of rotations){
        expect(Math.hypot(...q)).toBeCloseTo(1,5);
        const old=prev.get(name);
        if(!old)continue;
        const dot=Math.abs(q.reduce((sum,n,k)=>sum+n*old[k],0));
        maxStep=Math.max(maxStep,2*Math.acos(Math.min(1,dot)));
        if(name.endsWith('.L')&&i>40&&i<128)expect(dot).toBeCloseTo(1,5);
      }
      prev=new Map(rotations);
      pose.update(.01);
    }
    expect(rotations.size).toBe(6);
    expect(maxStep).toBeLessThan(.35);
  });
  it('restores every skin to bind rotations after an interruption',()=>{
    const names=['Spine','Chest','Spine','Chest'];
    const bind=[0,0,0,1];
    const rotations:number[][]=[];
    const rig=bossArms({
      iterDescendants:()=>names.keys(),
      get:(i:number,key:unknown)=>key===Name?{ok:true,value:{value:names[i]}}:{unwrap:()=>({quat:bind})},
      set:(i:number,_:unknown,{quat}:{quat:number[]})=>{rotations[i]=quat;return {unwrap(){}};},
    } as never);
    rig.bind(0 as never);
    rig.update(.01,sampleAt(.51),true,false);
    expect(rotations.length).toBe(4);
    for(const q of rotations)expect(q).not.toEqual(bind);
    rig.update(.01,new BossPoseController().sample(),false,false);
    for(const q of rotations)expect(q).toEqual(bind);
  });
});
