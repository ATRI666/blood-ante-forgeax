
import {MeshoptDecoder} from 'meshoptimizer';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
const dir=fileURLToPath(new URL('./source/',import.meta.url)),work=dir+'../temp/';
const ids=['room_environment','gothic_statue','marble_bust_01'];
assert(['decode','preview','apply'].includes(process.argv[2]),'Expected decode, preview or apply');
fs.mkdirSync(work,{recursive:true});

await MeshoptDecoder.ready;
const word=n=>{let a=Buffer.alloc(4);a.writeUInt32LE(n);return a};
for(const id of ids){
 const key=id.split('/').at(-1),path='assets/blood-ante/models/'+id+'.glb',src=dir+key+'.glb';
 assert(fs.existsSync(src),'Missing original '+src);
 const file=fs.readFileSync(process.argv[2]==='preview'?path:src),n=file.readUInt32LE(12),g=JSON.parse(file.subarray(20,20+n)),bin=file.subarray(n+28);
 const chunks=[];let offset=0;
 function add(data){let pad=Buffer.alloc((-data.length)&3);chunks.push(data,pad);let at=offset;offset+=data.length+pad.length;return at}
 function save(where){
 g.buffers=[{byteLength:offset}];let j=Buffer.from(JSON.stringify(g));j=Buffer.concat([j,Buffer.alloc((-j.length)&3,32)]);
 fs.writeFileSync(where,Buffer.concat([Buffer.from('glTF'),word(2),word(28+j.length+offset),word(j.length),Buffer.from('JSON'),j,word(offset),Buffer.from('BIN\0'),...chunks]))
 }
 if(process.argv[2]!=='apply'){
 for(const v of g.bufferViews){
 let e=v.extensions?.EXT_meshopt_compression,d;
 if(e){d=Buffer.alloc(v.byteLength);MeshoptDecoder.decodeGltfBuffer(d,e.count,e.byteStride,bin.subarray(e.byteOffset,e.byteOffset+e.byteLength),e.mode,e.filter);delete v.extensions}
 else d=bin.subarray(v.byteOffset||0,(v.byteOffset||0)+v.byteLength);
 v.byteOffset=add(d);v.buffer=0;
 }
 for(const k of ['extensionsUsed','extensionsRequired'])g[k]=g[k].filter(e=>e!=='EXT_meshopt_compression');
 save(work+key+(process.argv[2]==='preview'?'-preview':'')+'.glb');continue}
 add(bin);
 const info=JSON.parse(fs.readFileSync(work+key+'.json')),buffer=fs.readFileSync(work+key+'.bin');
 let count=0;
 for(const [idx,p] of g.meshes.flatMap(m=>m.primitives).entries()){
 const row=info[idx];
 for(let [attr,ref] of Object.entries({...p.attributes,indices:p.indices})){
 let q=row[attr];assert(q,attr);
 const a=g.accessors[ref];assert.equal(a.type,q.type);
 if(attr==='POSITION'&&q.componentType!==5126)for(let k of ['min','max'])for(let j=0;j<3;j++)assert(Math.abs(q[k][j]-a[k][j])<=1);
 if(attr==='indices')count+=q.count/3;
 const view={buffer:0,byteOffset:bin.length+q.offset,byteLength:q.length,target:attr==='indices'?34963:34962};
 if(q.stride)view.byteStride=q.stride;
 delete q.offset;delete q.length;delete q.stride;
 let index=g.accessors.push({...q,bufferView:g.bufferViews.push(view)-1})-1;
 if(attr==='indices')p.indices=index;else p.attributes[attr]=index
 }
 }
 add(buffer);
 if(key==='room_environment')for(let i of [10,11])g.materials[i].pbrMetallicRoughness.metallicFactor=.04;
 if(key==='room_environment'){for(const i of [10,11])g.materials[i].pbrMetallicRoughness.roughnessFactor=.81;}
 if(process.argv[2]==='apply'){save(path);console.log(key,count)}
}
