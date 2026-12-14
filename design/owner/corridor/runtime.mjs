import fs from 'node:fs';
import assert from 'node:assert/strict';
import {crc32,deflateSync} from 'node:zlib';
function read(name){
 const data=fs.readFileSync(new URL(name,import.meta.url)), len=data.readUInt32LE(12);
 return [JSON.parse(data.subarray(20,20+len)),data.subarray(28+len)];
}
const [o,src]=read('source.glb'),[g,raw]=read('Corridor.glb');
// Keep the original importer slots, including plate, silhouette and resume materials.
const slots={0:2,1:0,2:3,3:1,6:6}, taken=new Set(), parts=[src];
let offset=src.length;
function append(buf){
 const index=o.bufferViews.push({buffer:0,byteOffset:offset,byteLength:buf.length})-1;
 const pad=Buffer.alloc((-buf.length)&3);parts.push(buf,pad);offset+=buf.length+pad.length;
 return index
}
function accessor(id){
 const a=g.accessors[id],v=g.bufferViews[a.bufferView],s=v.byteOffset||0;
 assert(!v.byteStride);
 return o.accessors.push({...a,bufferView:append(raw.subarray(s,s+v.byteLength))})-1
}
const palette=new Map();
function uv(id){
 const a=g.accessors[id],v=g.bufferViews[a.bufferView],start=(v.byteOffset||0)+(a.byteOffset||0);
 assert(a.componentType===5123 && a.normalized && !v.byteStride);
 const arr=new Float32Array(a.count*2);
 for(let i=0;i<a.count;i++){
  const rgb=[0,2,4].map(k=>{const c=raw.readUInt16LE(start+i*8+k)/65535;return Math.round(255*(c<=.0031308?12.92*c:1.055*c**(1/2.4)-.055))}).join(',');
  if(!palette.has(rgb))palette.set(rgb,palette.size);
  const n=palette.get(rgb);assert(n<256);
  arr[2*i]=(n%16+.5)/16;arr[2*i+1]=(Math.floor(n/16)+.5)/16;
 }
 return o.accessors.push({bufferView:append(Buffer.from(arr.buffer)),type:'VEC2',componentType:5126,count:a.count})-1
}
for(const [k,i] of Object.entries(slots)){
 const m=structuredClone(g.materials[k]);m.name=o.materials[i].name;
 m.pbrMetallicRoughness.baseColorTexture={index:0};o.materials[i]=m
}
o.nodes=g.nodes;o.scenes[0].nodes=g.scenes[0].nodes;
for(const n of o.nodes){
 if(n.mesh==null)continue;
 const p=g.meshes[n.mesh].primitives[0],m=slots[p.material];
 if(m==null){
  const name=g.materials[p.material].name;
  n.mesh=o.meshes.findIndex(q=>o.materials[q.primitives[0].material].name===name);
  assert(n.mesh>=115);continue
 }
 const i=o.meshes.findIndex((q,j)=>!taken.has(j)&&q.primitives[0].material===m);
 assert(i>=0);taken.add(i);n.mesh=i;
 const a=p.attributes;
 o.meshes[i].primitives=[{mode:4,material:m,indices:accessor(p.indices),attributes:{POSITION:accessor(a.POSITION),NORMAL:accessor(a.NORMAL),TEXCOORD_0:uv(a.COLOR_0)}}]
}
function word(n,be=false){const v=Buffer.alloc(4);if(be)v.writeUInt32BE(n);else v.writeUInt32LE(n);return v}
function chunk(tag,data){const body=Buffer.concat([Buffer.from(tag),data]);return Buffer.concat([word(data.length,true),body,word(crc32(body),true)])}
const scan=Buffer.alloc(128*385);
for(const [key,n] of palette){
 const c=Buffer.from(key.split(',').map(Number));
 for(let y=0;y<8;y++)for(let x=0;x<8;x++)c.copy(scan,385*(8*Math.floor(n/16)+y)+1+(8*(n%16)+x)*3);
}
const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([word(128,true),word(128,true),Buffer.from([8,2,0,0,0])])),chunk('IDAT',deflateSync(scan)),chunk('IEND',Buffer.alloc(0))]);
o.images[0].bufferView=append(png);
o.buffers[0].byteLength=offset;
let js=Buffer.from(JSON.stringify(o));js=Buffer.concat([js,Buffer.alloc((-js.length)&3,32)]);
fs.writeFileSync('assets/blood-ante/models/corridor-original-runtime.glb',Buffer.concat([Buffer.from('glTF'),word(2),word(28+js.length+offset),word(js.length),Buffer.from('JSON'),js,word(offset),Buffer.from('BIN\0'),...parts]));
console.log(taken.size,palette.size,o.nodes.length)
