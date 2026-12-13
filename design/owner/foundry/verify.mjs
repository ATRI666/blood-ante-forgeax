import fs from 'node:fs';
import assert from 'node:assert/strict';
const read=file=>{
 const b=fs.readFileSync(file);
 return JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
};
for(const id of ['room_environment','gothic_statue','marble_bust_01']){
 const src=read('design/owner/foundry/source/'+id+'.glb');
 const out=read('assets/blood-ante/models/'+id+'.glb');
 assert.deepEqual(out.nodes,src.nodes);
 assert.deepEqual(out.scenes,src.scenes);
 assert.deepEqual(out.materials.map(m=>m.name),src.materials.map(m=>m.name));
 let faces=0;
 for(const [i,m] of out.meshes.entries())for(const p of m.primitives){
   const a=out.accessors[p.attributes.POSITION];
   assert(Object.values(p.attributes).every(j=>out.accessors[j].count===a.count));
   if(id!=='room_environment'){
     const orig=src.accessors[src.meshes[i].primitives[0].attributes.POSITION];
     for(const bound of ['min','max'])assert.deepEqual(a[bound],orig[bound]);
   }
   faces+=out.accessors[p.indices].count/3;
 }
 console.log(id,faces,'triangles, transforms and slots match');
}
