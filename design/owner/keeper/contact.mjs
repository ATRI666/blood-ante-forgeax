// Offline rig check: run the same pose + two-bone solver against bind-space glove vertices.
// This does not run the game, mutate a save or alter a scene.
import {BossPoseController} from '../../../assets/blood-ante/BossPose.ts';
import {bossArms} from '../../../assets/blood-ante/boss-arms.ts';
import {Name} from '@forgeax/engine/scene';
import {quat} from '@forgeax/engine/math';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const scale=.826923107;
function rot(q,[a,b,c]){
 const [x,y,z,w]=q;
 let i=2*(y*c-z*b),j=2*(z*a-x*c),k=2*(x*b-y*a);
 return [a+w*i+y*k-z*j,b+w*j+z*i-x*k,c+w*k+x*j-y*i];
}
const add=(a,b)=>a.map((v,i)=>v+b[i]);
const joints={}, points={};
for(const side of ['L','R']){
 const buf=fs.readFileSync('assets/blood-ante/models/boss_1-skins/arm-'+side.toLowerCase()+'.glb');
 const len=buf.readUInt32LE(12),g=JSON.parse(buf.subarray(20,20+len));
 function data(i){
  const a=g.accessors[i],v=g.bufferViews[a.bufferView];
  return new Float32Array(buf.buffer,buf.byteOffset+28+len+v.byteOffset,v.byteLength/4);
 }
 const skin=g.skins[0],mat=data(skin.inverseBindMatrices),m=mat.slice(side==='L'?112:144);
 for(const n of g.nodes)if(n.name.endsWith('.'+side)&&n.rotation)joints[n.name]={quat:n.rotation,offset:n.name.startsWith("UpperArm")?add([0,1.35,0],n.translation):n.translation};
 const pts=new Map();
 for(const p of g.meshes[0].primitives){
  const a=data(p.attributes.POSITION);
  for(let i=0;i<a.length;i+=3){
   if(a[i+1]*mat[0]+mat[13]>.78)continue;
   const v=[0,1,2].map(k=>a[i]*m[k]+a[i+1]*m[k+4]+a[i+2]*m[k+8]+m[k+12]);
   pts.set(v.join(),v);
  }
 }
 points[side]=[...pts.values()];
}
const rest=structuredClone(joints);
function sweep(reduced,breath,fps){
Object.assign(joints,structuredClone(rest));
const arms=bossArms({
 iterDescendants:()=>Object.keys(joints),
 get:(key,type)=>type===Name?{ok:true,value:{value:key}}:{unwrap:()=>joints[key]},
 set:(key,type,change)=>({unwrap:()=>Object.assign(joints[key],change)})
});
arms.bind(0);
const pose=new BossPoseController();pose.setProfile(0);pose.setReducedMotion(reduced);
pose.triggerHit({level:0,damage:1,hpAfter:1,maxHp:2});
const stats={};
for(let f=0;f<fps*5;f++){
 pose.update(1/fps);
 const p=pose.sample(),state=pose.state(),progress=pose.stateProgress();
 const rotation=Array.from(quat.fromEuler(quat.create(),p.pitch,p.yaw,p.roll,'XYZ'));
 const [x,y,z,w]=rotation;
 const pos=[0,.26+breath+p.y+1.7*(x*x+z*z),-3.4+p.z-1.7*(y*z+w*x)];
 arms.update(1/fps,p,['launch','down','plant','brace','push','rise'].includes(state),true,undefined,{}, {state,progress,pos,rotation});
 for(const side of ['L','R']){
  const up=joints['UpperArm.'+side],fore=joints['Forearm.'+side];
  let min=Infinity;
  for(const pt of points[side]){
   const hand=add(up.offset,rot(up.quat,add(fore.offset,rot(fore.quat,pt))));
   const world=add(pos,rot(rotation,add([0,0,-.1064566],hand.map(v=>v*scale))));
   if(world[2]>=-2.35)min=Math.min(min,world[1]-.98);
  }
  const key=state+' '+side;
  if(isFinite(min)){
   let s=stats[key]??={min:1,max:-1,frames:0};
   s.min=Math.min(s.min,min);s.max=Math.max(s.max,min);s.frames++;
  }
 }
}
const samples=Object.entries(stats);
const min=Math.min(...samples.map(([,s])=>s.min));
console.log({reduced,breath,fps,min,stages:samples.length});
if(min<0)console.log(samples.filter(([,s])=>s.min<0));
assert(stats['brace L'] && stats['brace R'] && stats['push L'] && stats['push R']);
return min;
}
const minima=[];
for(const reduced of [false,true])for(const breath of [-.009,0,.009])for(const fps of [30,60,120])
 minima.push(sweep(reduced,breath,fps));
console.log('minimum glove clearance',Math.min(...minima));
