// Bind-space cubic lattice. Axis order follows the source glTF (+Y up, +Z forward).
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {deflateSync,crc32} from 'node:zlib';
import {MeshoptDecoder} from 'meshoptimizer';
import {sculpt,swatches,weights} from './tailor.mjs';
const step=2.6/168, pitch=128, layer=128*80;
const key=(x,y,z)=>y*layer+(z+36)*pitch+x+64;
function geometry(part,prims) {
 const grid=new Uint8Array(layer*170), ids=[], groups=prims.map(()=>[]);
 function stamp(x,y,z,color){
   assert(Math.abs(x)<63&&y>=0&&y<168&&z>-36&&z<43);
   const index=key(x,y,z);
   if(!grid[index]) ids.push(index);
   grid[index]=color;
 }
 sculpt(part,stamp);
 // Cull shared faces, then merge coplanar runs. Bound spans around moving joints.
 for(let ax=0;ax<3;ax++)for(const sign of [-1,1]){
  const u=(ax+1)%3,v=(ax+2)%3, stride=[1,layer,pitch],du=stride[u],dv=stride[v];
  let exposed=new Uint8Array(grid.length);
  for(const i of ids)if(!grid[i+stride[ax]*sign]) exposed[i]=grid[i];
  for(const i of ids.sort((a,b)=>a-b)){
   const c=exposed[i]; if(!c)continue;
   let a=1,b=1;
   const limit=part.startsWith('arm')?3:part==='torso'?5:48;
   while(a<limit && exposed[i+a*du]===c)a++;
   next:while(b<limit){
    for(let t=0;t<a;t++)if(exposed[i+t*du+b*dv]!==c)break next;
    b++;
   }
   for(let s=0;s<b;s++)for(let t=0;t<a;t++)exposed[i+t*du+s*dv]=0;
   const pt=[i%128-64, Math.floor(i/layer),Math.floor(i%layer/pitch)-36];
   if(sign>0)pt[ax]++;
   const face=[];
   for(const [s,t] of [[0,0],[a,0],[a,b],[0,b]]){
     let q=[...pt];q[u]+=s;q[v]+=t;face.push(q);
   }
   const normal=[0,0,0];normal[ax]=sign;
   const slot=part==='bosshead'?(c===20?4:c===10?3:c===9?2:c<6?1:0):
     part==='torso'?(c===10?1:c===11?2:[5,6,7,8,9,12].includes(c)?3:0):
     part.startsWith('arm')?(c===10?2:c<=4||c===9?1:0):c<=4||c===9?1:0;
   groups[slot].push([sign<0?face.reverse():face,normal,c]);
  }
 }
 return groups;
}
function word(n,be=false){const b=Buffer.alloc(4);if(be)b.writeUInt32BE(n);else b.writeUInt32LE(n);return b}
function palette(){
 const chunk=(name,d)=>{const data=Buffer.concat([Buffer.from(name),d]);return Buffer.concat([word(d.length,true),data,word(crc32(data),true)])};
 const row=Buffer.concat([Buffer.of(0),...Array.from({length:512},(_,i)=>Buffer.from(swatches[i>>4]||'000000','hex'))]);
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([word(512,true),word(16,true),Buffer.of(8,2,0,0,0)])),chunk('IDAT',deflateSync(Buffer.concat(Array(16).fill(row)))),chunk('IEND',Buffer.alloc(0))]);
}
await MeshoptDecoder.ready;
const path='assets/blood-ante/models/boss_1-skins/';
const output=process.argv[2]==='--apply'?path:'design/owner/keeper/temp/';
fs.mkdirSync(output,{recursive:true});
const files=[];
for(const name of ['bosshead','torso','arm-l','arm-r','leg-l','leg-r']){
 const file=name+'.glb';
 const src=execFileSync('git',['show','ae4f681:'+path+file],{maxBuffer:3000000});
 const n=src.readUInt32LE(12),g=JSON.parse(src.subarray(20,20+n)),bin=src.subarray(n+28);
 const skin=g.skins[0], acc=g.accessors[skin.inverseBindMatrices],view=g.bufferViews[acc.bufferView];
 const opt=view.extensions?.EXT_meshopt_compression;
 let ibm=bin.subarray(view.byteOffset||0,(view.byteOffset||0)+view.byteLength);
 if(opt){ibm=Buffer.alloc(view.byteLength);MeshoptDecoder.decodeGltfBuffer(ibm,opt.count,opt.byteStride,bin.subarray(opt.byteOffset,opt.byteOffset+opt.byteLength),opt.mode,opt.filter)}
 ibm=Buffer.from(ibm.subarray(acc.byteOffset||0,(acc.byteOffset||0)+64*acc.count));
 assert.equal(ibm.length,12*64);
 const mat=new Float32Array(ibm.buffer,ibm.byteOffset,192);
 assert.deepEqual(skin.joints.map(j=>g.nodes[j].name),['Root','Hips','Spine','Chest','Neck','Head','UpperArm.L','Forearm.L','UpperArm.R','Forearm.R','Thigh.L','Thigh.R']);
 const chunks=[];let size=0;
 function append(buf,target){
   const b=Buffer.from(buf.buffer,buf.byteOffset,buf.byteLength);
   const idx=g.bufferViews.push({buffer:0,byteOffset:size,byteLength:b.length,target})-1;
   const pad=Buffer.alloc((-b.length)&3);chunks.push(b,pad);size+=b.length+pad.length;return idx;
 }
 function put(arr,type,len,componentType=5126,extras={}){
   const a=componentType===5121?Uint8Array.from(arr):componentType===5125?Uint32Array.from(arr):Float32Array.from(arr);
   return g.accessors.push({bufferView:append(a,len===1?34963:34962),componentType,type,count:arr.length/len,...extras})-1;
 }
 g.bufferViews=[];g.accessors=[];
 for(const k of ['extensionsUsed','extensionsRequired']){
  g[k]=(g[k]||[]).filter(x=>!['KHR_mesh_quantization','EXT_meshopt_compression'].includes(x));
  if(!g[k].length)delete g[k];
 }
 skin.inverseBindMatrices=g.accessors.push({bufferView:append(ibm),componentType:5126,count:12,type:'MAT4'})-1;
 const pixels=append(palette());
 for(let image of g.images)image.bufferView=pixels;
 g.samplers=[{magFilter:9728,minFilter:9728,wrapS:33071,wrapT:33071}];
 let triangles=0;
 const primitives=g.meshes[0].primitives;
 for(const [i,faces] of geometry(name,primitives).entries()){
  const p=primitives[i],m=g.materials[p.material],rgb=m.pbrMetallicRoughness;
  assert(faces.length>0,name+' '+i);
  if(m.name==='boss_eye'){
   m.emissiveFactor=[1,.395,.075];rgb.baseColorFactor=[1,.53,.16,1];
  }else{
   rgb.baseColorTexture??={index:0};delete rgb.baseColorFactor;
   rgb.roughnessFactor=.79;rgb.metallicFactor=0;
  }
  const pos=[],nor=[],uv=[],joints=[],w=[],idx=[],min=[Infinity,Infinity,Infinity],max=min.map(x=>-x);
  for(const [quad,normal,c] of faces){
   const k=pos.length/3;idx.push(k,k+1,k+2,k,k+2,k+3);
   for(const q of quad){
    for(let h=0;h<3;h++){
     let value=Math.fround((q[h]*step-mat[12+h])/mat[0]);
     pos.push(value);min[h]=Math.min(min[h],value);max[h]=Math.max(max[h],value);
    }
    nor.push(...normal);uv.push((c+.5)/32,.5);
    let [j,k=j,t=0]=weights(name,...q);const w2=Math.round(255*t);
    assert(w2>=0&&w2<=255);joints.push(j,k,0,0);w.push(255-w2,w2,0,0);
   }
  }
  p.attributes={POSITION:put(pos,'VEC3',3,5126,{min,max}),NORMAL:put(nor,'VEC3',3),TEXCOORD_0:put(uv,'VEC2',2),JOINTS_0:put(joints,'VEC4',4,5121),WEIGHTS_0:put(w,'VEC4',4,5121,{normalized:true})};
  p.indices=put(idx,'SCALAR',1,5125);triangles+=idx.length/3;
 }
 g.buffers=[{byteLength:size}];
 let json=Buffer.from(JSON.stringify(g));json=Buffer.concat([json,Buffer.alloc((-json.length)&3,32)]);
 const data=Buffer.concat([Buffer.from('glTF'),word(2),word(28+json.length+size),word(json.length),Buffer.from('JSON'),json,word(size),Buffer.from('BIN\0'),...chunks]);
 files.push([file,data]);console.log(file,triangles,'tris',size);
}
for(const [name,data] of files)fs.writeFileSync(output+name,data);
