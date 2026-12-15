import type { EntityHandle, World } from '@forgeax/engine/ecs';
import { Name, Transform } from '@forgeax/engine/scene';
import type { BossPoseSample } from './BossPose.ts';
import { bossPosition } from './table-layout.ts';
import { airContact, pressArm } from './boss-chapters.ts';

type V = [number,number,number];
type Q = [number,number,number,number];
const add = (a:V,b:V,k=1):V => [a[0]+k*b[0],a[1]+k*b[1],a[2]+k*b[2]];
const dot = (a:V,b:V) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross = ([x,y,z]:V,[a,b,c]:V):V => [y*c-z*b,z*a-x*c,x*b-y*a];
const unit = (a:V):V => add([0,0,0],a,1/Math.hypot(...a));
const inv = ([x,y,z,w]:Q):Q => [-x,-y,-z,w];
const mul = ([x,y,z,w]:Q,[a,b,c,d]:Q):Q =>
  [w*a+x*d+y*c-z*b,w*b+y*d+z*a-x*c,w*c+z*d+x*b-y*a,w*d-x*a-y*b-z*c];
function rotate(q:Q,v:V):V {
  const [x,y,z] = mul(mul(q,[...v,0]),inv(q));
  return [x,y,z];
}
function aim(rest:Q,offset:V,target:V):Q {
  const a=unit(rotate(rest,offset)), b=unit(target);
  const [x,y,z]=cross(a,b), w=1+dot(a,b), n=Math.hypot(x,y,z,w);
  if(n<1e-7) return mul([...unit(cross(a,Math.abs(a[0])<.9?[1,0,0]:[0,1,0])),0],rest);
  return mul([x/n,y/n,z/n,w/n],rest);
}
function blend(a:Q,b:Q,t:number):Q {
  const d=a.reduce((sum,x,i)=>sum+x*b[i]!,0);
  const angle=Math.acos(Math.min(1,Math.abs(d)));
  if(angle<1e-6) return a;
  const k=Math.sin(angle);
  const u=Math.sin((1-t)*angle)/k, v=Math.sin(t*angle)/k*(d<0?-1:1);
  return a.map((x,i)=>x*u+b[i]!*v) as Q;
}
function offset(pitch:number,spread:number):Q {
  return mul([Math.sin(pitch/2),0,0,Math.cos(pitch/2)],[0,0,Math.sin(spread/2),Math.cos(spread/2)]);
}

// Distal 12% of vertices with forearm weight >= .35, in joint space.
// Reproduce with artifacts/visual-baseline/tools/armMeasure.mjs.
const palms:Record<'L'|'R',V>={L:[.332532,.564470,-.385082],R:[-.326608,.567394,-.387647]};
export type BossItemPose = {
  grip: V
  support: V
  reach: number
  brace: number
  lean: number
}
export function bossPressCleared(time:number, poseIdle:boolean, atTable:boolean, closeup:boolean):boolean {
  return time>.46 || !poseIdle || !atTable || closeup;
}
type Joint={entity:EntityHandle;rest:Q};
export function bossArms(world:World) {
  const arms:{side:'L'|'R';upper:Joint;lower:Joint}[]=[];
  let press:{side:'L'|'R';action:'hit'|'stand';hanging:boolean;time:number}|undefined;
  // Each imported skin has its own copy of the skeleton. Bend them together,
  // leaving the hips and the leg chains outside the upper-body transform.
  const torso:(Joint & {chest:boolean})[]=[];
  let bent=false;
  let dirty=false;
  function bind(root:EntityHandle) {
    const joints=new Map<string,Joint>();
    for(const entity of world.iterDescendants(root)){
      const name=world.get(entity,Name);
      if(!name.ok) continue;
      const key=name.value.value.replace(/[._]/g,'');
      if(key==='Spine'||key==='Chest'){
        torso.push({entity,chest:key==='Chest',rest:Array.from(world.get(entity,Transform).unwrap().quat) as Q});
        continue;
      }
      if(!/^(UpperArm|Forearm)[LR]$/.test(key)) continue;
      joints.set(key,{entity,rest:Array.from(world.get(entity,Transform).unwrap().quat) as Q});
    }
    for(const side of ['L','R'] as const){
      const upper=joints.get('UpperArm'+side),lower=joints.get('Forearm'+side);
      if(upper && lower) arms.push({side,upper,lower});
    }
  }
  function update(
    dt:number,
    p:BossPoseSample,
    knock:boolean,
    active:boolean,
    capY?:(action:'hit'|'stand')=>number,
    guards:{poseIdle?:boolean;atTable?:boolean;closeup?:boolean}={},
    contact?: {state:string; progress:number; pos:V; rotation:Q; airWeight?:number},
    item?: BossItemPose,
  ){
    if(press){
      press.time+=dt;
      const cleared=bossPressCleared(press.time,guards.poseIdle??true,guards.atTable??true,guards.closeup??false);
      if(cleared || (press.hanging ? !contact?.airWeight : !active)) press=undefined;
    }
    const strain=p.strain;
    if(strain||bent){
      for(const {entity,rest,chest} of torso){
        let q=rest;
        if(strain){
          const {curl,lean,twist}=strain;
          const bend=offset(curl*(chest ? .38 : .62),lean*(chest ? .7 : .3));
          q=mul(chest?mul(bend,[0,Math.sin(twist/2),0,Math.cos(twist/2)]):bend,rest);
        }
        world.set(entity,Transform,{quat:q}).unwrap();
      }
      bent=!!strain;
    }
    const moving=!!(strain||item||press||p.armL||p.armR||p.forearmL||p.forearmR);
    if(!dirty && !moving) return;
    dirty=moving;
    for(const {side,upper,lower} of arms){
      const left=side==='L', sign=left?-1:1;
      const a=left?p.armL:p.armR, f=left?p.forearmL:p.forearmR;
      let up=mul(offset(-a*(knock?.9:.3),sign*a*(knock?.42:.28)),upper.rest);
      let low=mul(offset(-f*1.05,sign*f*.12),lower.rest);
      let weight=0, local:V=[0,0,0];
      if(active && contact){
        const clamp=(v:number)=>Math.max(0,Math.min(1,v));
        switch(contact.state){
          case 'plant': weight=left?1-(1-clamp(contact.progress/.32))**3:0; break;
          case 'brace': weight=left?1:1-(1-clamp(contact.progress/.42))**3; break;
          case 'push': weight=1; break;
          case 'rise': weight=clamp((p.pitch+.03)/.3); break;
        }
        if(weight){
          // The contact marker sits near the fingertips. Leave room for the
          // voxel knuckles and bring each glove over the lip before planting.
          const reach=left && contact.state==='plant' ? clamp((contact.progress-.28)/.43)
            : !left && contact.state==='brace' ? clamp(contact.progress/.58) : 1;
          const arc=reach*reach*(3-2*reach);
          const lift=contact.state==='plant' ? .048*(1-contact.progress) : 0;
          const unload=contact.state==='push'||contact.state==='rise' ? clamp((.5-p.pitch)/.2) : 0;
          const height=.131+lift+.11*(1-arc)-.057*unload;
          local=rotate(inv(contact.rotation),add([sign*1.16,.98+height,-2.28-(1-arc)*.64],contact.pos,-1));
        }
      }
      if(press?.side===side){
        const t=Math.min(1,press.time/.44), q=(t-.52)/.48;
        weight=t<.3?1-(1-t/.3)**3:t<.52?1:q<.5?1-4*q**3:4*(1-q)**3;
        const cap=capY?.(press.action)??.026;
        if(press.hanging && contact){
          const target=airContact(press.action,contact.airWeight??0,cap);
          local=rotate(inv(contact.rotation),add(target,contact.pos,-1));
        }else{
          const y=1.0605+.82*(cap*Math.cos(.2)-.18*Math.sin(.2));
          const z=-2.12-.82*(cap*Math.sin(.2)+.18*Math.cos(.2));
          local=rotate(offset(-p.pitch,0),[sign*.54*.82,y-bossPosition[1]-p.y,z-bossPosition[2]-p.z]);
        }
      }
      if(item && contact){
        // The root turns through 180 degrees during suspension. Swap hands
        // in screen space, then solve in the animated shoulder's local frame.
        const primary=left!==((contact.airWeight??0)>.5);
        weight=primary?item.reach:item.brace;
        const goal=primary?item.grip:item.support;
        local=rotate(inv(contact.rotation),add(goal,contact.pos,-1));
      }
      if(strain) weight=left?strain.guard:strain.reach;
      if(weight>0){
        const w=weight;
        // The impact targets move with the chest. Work directly in shoulder
        // space so the guard stays planted through the turn and the second cramp.
        let delta:V;
        if(strain){
          delta=left ? [.53,-.075,.38] : add([-.40,-.385,.37],[1.41,.635,.30],strain.grasp);
        }else{
          const target=add([0,0,0],add(local,[0,0,.1064566]),1/.826923107);
          delta=add(target,[sign*.52,1.72,.15],-1);
        }
        if(Math.hypot(...delta)<1e-6) delta[2]=.001;
        const dir=unit(delta), palm=palms[side], l=.616117,r=Math.hypot(...palm);
        const d=Math.max(Math.abs(l-r)+.001,Math.min(l+r-.001,Math.hypot(...delta)));
        const along=(l*l-r*r+d*d)/(2*d);
        const pole:V=strain ? [sign*.85,-1,.22] :
          press?.hanging ? [sign*1.4,-.9,-.18] : [sign*1.4,-.65,-.45];
        const projected=add(pole,dir,-dot(dir,pole));
        const bend=unit(Math.hypot(...projected)<1e-6?cross(dir,[0,1,0]):projected);
        const elbow=add(add([0,0,0],dir,along),bend,Math.sqrt(Math.max(0,l*l-along*along)));
        const solved=aim(upper.rest,[0,1,0],elbow);
        const fore=rotate(inv(solved),add(add([0,0,0],dir,d),elbow,-1));
        up=blend(up,solved,w);
        low=blend(low,aim(lower.rest,palm,fore),w);
      }
      world.set(upper.entity,Transform,{quat:up}).unwrap();
      world.set(lower.entity,Transform,{quat:low}).unwrap();
    }
  }
  return {bind,update,reset(){press=undefined;},press(action:'hit'|'stand',hanging=false){
    press={side:pressArm(action,hanging),action,hanging,time:0};
  }};
}
