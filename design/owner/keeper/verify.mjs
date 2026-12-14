import fs from 'node:fs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {MeshoptDecoder} from 'meshoptimizer';
import {sculpt} from './tailor.mjs';

function read(raw) {
 const n=raw.readUInt32LE(12),g=JSON.parse(raw.subarray(20,20+n)),bin=raw.subarray(n+28);
 function values(index) {
  const a=g.accessors[index],view=g.bufferViews[a.bufferView],opt=view.extensions?.EXT_meshopt_compression;
  let b=bin.subarray(view.byteOffset||0,(view.byteOffset||0)+view.byteLength);
  if(opt){
   b=Buffer.alloc(view.byteLength);
   MeshoptDecoder.decodeGltfBuffer(b,opt.count,opt.byteStride,bin.subarray(opt.byteOffset,opt.byteOffset+opt.byteLength),opt.mode,opt.filter);
  }
  const C={5126:Float32Array,5121:Uint8Array,5125:Uint32Array}[a.componentType];
  const count=a.count*({SCALAR:1,VEC3:3,VEC4:4,MAT4:16}[a.type]);
  return new C(b.buffer,b.byteOffset+(a.byteOffset||0),count);
 }
 return {g,values,mat:values(g.skins[0].inverseBindMatrices)};
}
await MeshoptDecoder.ready;
let low=Infinity,high=-Infinity;
for(const name of ['torso','bosshead','arm-l','arm-r','leg-l','leg-r']){
 const path='assets/blood-ante/models/boss_1-skins/'+name+'.glb';
 const orig=read(execFileSync('git',['show','ae4f681:'+path],{maxBuffer:3000000}));
 const {g,mat,values}=read(fs.readFileSync(path));
 assert.deepEqual(g.nodes,orig.g.nodes);
 assert.deepEqual(g.skins[0].joints,orig.g.skins[0].joints);
 assert.deepEqual(mat,orig.mat);
 assert.deepEqual(g.meshes[0].primitives.map(p=>p.material),orig.g.meshes[0].primitives.map(p=>p.material));
 const cells=new Map();
 sculpt(name,(x,y,z)=>cells.set([x,y,z].join(),[x,y,z]));
 for(const p of g.meshes[0].primitives){
  const {POSITION,JOINTS_0,WEIGHTS_0}=p.attributes;
  const pos=values(POSITION),j=values(JOINTS_0),w=values(WEIGHTS_0);
  for(const i of values(p.indices))assert(i<pos.length/3);
  for(let i=0;i<pos.length/3;i++){
   const y=pos[3*i+1]*mat[0]+mat[13];
   low=Math.min(low,y);high=Math.max(high,y);
   assert.equal(w[4*i]+w[4*i+1]+w[4*i+2]+w[4*i+3],255);
   assert(j[4*i]<12&&j[4*i+1]<12);
  }
 }
 const left=name.endsWith('-l'),arm=name.startsWith('arm');
 if(arm||name.startsWith('leg')){
  const joint=arm?(left?7:9):(left?10:11);
  const t=arm?(left?[.332532,.564470,-.385082]:[-.326608,.567394,-.387647]):[left?.009493:-.009493,.902255,.220841];
  const m=mat.slice(joint*16,joint*16+16);
  const point=[0,1,2].map(i=>mat[12+i]+t.reduce((sum,v,h)=>sum+(v-m[12+h])*m[4*i+h]/mat[0],0));
  let dist=Infinity;
  for(const c of cells.values()){
   dist=Math.min(dist,Math.hypot(...c.map((v,i)=>Math.max(0,Math.abs(point[i]-(v+.5)*2.6/168)-1.3/168))));
  }
  console.log(name,'anchor',point.map(v=>+v.toFixed(4)),'gap',dist);
  assert(dist<.016);
 }
}
console.log('height',low,high);
assert(Math.abs(low)<1e-6&&Math.abs(high-2.6)<1e-6);
