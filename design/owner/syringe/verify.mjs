import fs from 'node:fs';import assert from 'node:assert/strict';
function read(p){let b=fs.readFileSync(p);assert.equal(b.length,b.readUInt32LE(8));return JSON.parse(b.subarray(20,20+b.readUInt32LE(12)))}
let a=read('design/owner/syringe/source.glb'),b=read(process.argv[2]),total=0;
assert.equal(a.nodes.length,b.nodes.length);assert.equal(a.materials.length,b.materials.length)
for(let n of a.nodes){
 let o=b.nodes.find(x=>x.name===n.name);assert(o);
 let p=a.meshes[n.mesh].primitives[0],q=b.meshes[o.mesh].primitives[0];
 assert.deepEqual(a.materials[p.material],b.materials[q.material]);
 let x=a.accessors[p.attributes.POSITION],y=b.accessors[q.attributes.POSITION];
 let e=Math.max(...['min','max'].flatMap(k=>n.scale.map((s,i)=>Math.abs(x[k][i]*s/32767-y[k][i])*1000)),...n.translation.map((v,i)=>Math.abs(v-o.translation[i])*1000));
 console.log(n.name,e.toFixed(5),'mm');total+=b.accessors[q.indices].count/3;assert(e<.01)
}console.log(total,'triangles')
