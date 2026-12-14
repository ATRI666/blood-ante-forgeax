// Offline rig check for inverted, two-bone button presses against the tilted key caps.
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
import {airContact,pressArm,bossKeyFrame} from '../../../assets/blood-ante/boss-chapters.ts';
function sweep(action,sway,breath) {
  Object.assign(joints,structuredClone(rest));
  const arms=bossArms({
    iterDescendants:()=>Object.keys(joints),
    get:(key,type)=>type===Name?{ok:true,value:{value:key}}:{unwrap:()=>joints[key]},
    set:(key,type,change)=>({unwrap:()=>Object.assign(joints[key],change)})
  });
  arms.bind(0);
  const pose=new BossPoseController();pose.setProfile(0);
  const side=pressArm(action,true);
  const opposite=side==='L'?'R':'L';
  const up=joints['UpperArm.'+side],fore=joints['Forearm.'+side];
  const palm=side==='L'?[.332532,.564470,-.385082]:[-.326608,.567394,-.387647];
  const pos=[sway,3.8+breath,-3.4],rotation=[0,0,1,0];
  const contact={pos,rotation,state:'idle',progress:1,airWeight:1};
  const {pos:center,pitch}=bossKeyFrame(action,1);
  const worldPoint=(pt)=>{
    const hand=add(up.offset,rot(up.quat,add(fore.offset,rot(fore.quat,pt))));
    return add(pos,rot(rotation,add([0,0,-.1064566],hand.map(v=>v*scale))));
  };
  arms.press(action,true);
  let nearest=Infinity,pressDistance=Infinity;
  for(let frame=1;frame<=32;frame++){
    const cap=frame<=17?.026:.044;
    arms.update(1/60,pose.sample(),false,false,()=>cap,{},contact);
    assert.deepEqual(joints['UpperArm.'+opposite].quat,rest['UpperArm.'+opposite].quat);
    const w=worldPoint(palm);
    if(frame===10){
      const target=airContact(action,1,cap);
      const error=Math.hypot(...w.map((value,i)=>value-target[i]));
      assert(error<.00001);
    }
    for(const pt of points[side]){
      const [x,y,z]=worldPoint(pt).map((v,i)=>(v-center[i])/.82);
      const h=y*Math.cos(pitch)+z*Math.sin(pitch);
      const d=z*Math.cos(pitch)-y*Math.sin(pitch);
      if(Math.abs(x)>.265||Math.abs(d)>.165)continue;
      const gap=(h-cap-.015)*.82;
      nearest=Math.min(nearest,gap);
      if(frame===10)pressDistance=Math.min(pressDistance,gap);
    }
  }
  assert.deepEqual(up.quat,rest['UpperArm.'+side].quat);
  assert.deepEqual(fore.quat,rest['Forearm.'+side].quat);
  assert(nearest>=0 && pressDistance<2.6/168*scale);
  console.log(action,side,sway,breath,'cap gap',pressDistance.toFixed(4),'min',nearest.toFixed(4));
}
for(const action of ['hit','stand'])for(const sway of [-.045,0,.045])for(const breath of [-.009,.009])sweep(action,sway,breath);
