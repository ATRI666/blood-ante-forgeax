import fs from 'node:fs';
import assert from 'node:assert/strict';
const dest='assets/blood-ante/models/original-cards.glb',src=new URL('./cards-source.glb',import.meta.url);
if(!fs.existsSync(src))fs.copyFileSync(dest,src);
let b=fs.readFileSync(src),len=b.readUInt32LE(12),g=JSON.parse(b.subarray(20,20+len)),bin=b.subarray(28+len);
const bytes=[bin];
let offset=bin.length;
function acc(a,type,k){
 const ar=k===1?new Uint16Array(a):new Float32Array(a);
 const view=g.bufferViews.push({buffer:0,byteOffset:offset,byteLength:ar.byteLength,target:k===1?34963:34962})-1;
 bytes.push(Buffer.from(ar.buffer));offset+=ar.byteLength;
 let meta={bufferView:view,type,count:a.length/k,componentType:k===1?5123:5126};
 if(type==='VEC3'){
  const cols=[0,1,2].map(i=>ar.filter((_,j)=>j%3===i));
  meta.min=cols.map(c=>Math.min(...c));meta.max=cols.map(c=>Math.max(...c))
 }
 return g.accessors.push(meta)-1
}
function word(k){let w=Buffer.alloc(4);w.writeUInt32LE(k);return w}
for(let mesh of g.meshes){
 for(let i of [0,1,4,5]){
  const p=mesh.primitives[i],pos=[],norm=[],uv=[],idx=[];
  const nx=[1,-1,0,0,0,0][i],nz=[0,0,0,0,1,-1][i];
  const X=nx*.15,Z=nz*.21;
  const profile=[[0,.006],[0,.003],[-.002,.003],[-.002,-.003],[0,-.003],[0,-.006]];
  for(let j=1;j<profile.length;j++){
   let [l,y]=profile[j-1],[r,z]=profile[j],k=pos.length/3;
   for(let [t,d,h] of [[-1,l,y],[1,l,y],[-1,r,z],[1,r,z]]){
    pos.push(X+nx*d+t*nz*(.15+d),h,Z+nz*d-t*nx*(.21+d));
    norm.push(y===z?0:nx,y===z?Math.sign(r-l):0,y===z?0:nz);uv.push((t+1)/2,(h+.006)/.012)
   }
   idx.push(k,k+2,k+1,k+2,k+3,k+1)
  }
  p.attributes={POSITION:acc(pos,'VEC3',3),NORMAL:acc(norm,'VEC3',3),TEXCOORD_0:acc(uv,'VEC2',2)};
  p.indices=acc(idx,'SCALAR',1)
 }
}
g.buffers[0].byteLength=offset;
let js=Buffer.from(JSON.stringify(g));js=Buffer.concat([js,Buffer.alloc((-js.length)&3,32)]);
let data=Buffer.concat([b.subarray(0,8),word(28+js.length+offset),word(js.length),Buffer.from('JSON'),js,word(offset),Buffer.from('BIN\0'),...bytes]);
assert(fs.readFileSync(dest).equals(b)||fs.readFileSync(dest).equals(data));fs.writeFileSync(dest,data);
console.log(g.meshes.length,data.length)
