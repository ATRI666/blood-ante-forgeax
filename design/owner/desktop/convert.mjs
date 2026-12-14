import {MeshoptDecoder} from 'meshoptimizer';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
const dir=fileURLToPath(new URL('.',import.meta.url)),out=process.argv[2]+'/',mode=process.argv[3];
function read(path){let b=fs.readFileSync(path),len=b.readUInt32LE(12);assert.equal(b.length,b.readUInt32LE(8));return [JSON.parse(b.subarray(20,20+len)),b.subarray(28+len)]}
function word(n){let x=Buffer.alloc(4);x.writeUInt32LE(n);return x}
await MeshoptDecoder.ready;
for(let id of process.argv.slice(4)){
 let path='assets/blood-ante/models/'+id+'.glb',src=dir+id+'.glb';
 if(!fs.existsSync(src))fs.copyFileSync(path,src);
 let [g,bin]=read(src),active=g.scenes[g.scene].nodes.map(k=>g.nodes[k]).filter(n=>n.mesh!=null);
 if(mode=='decode'){
 let views=g.bufferViews.map(v=>{let e=v.extensions?.EXT_meshopt_compression;
 if(!e)return bin.subarray(v.byteOffset||0,(v.byteOffset||0)+v.byteLength);
 let d=Buffer.alloc(v.byteLength);MeshoptDecoder.decodeGltfBuffer(d,e.count,e.byteStride,bin.subarray(e.byteOffset,e.byteOffset+e.byteLength),e.mode,e.filter);return d});
 function get(k){let a=g.accessors[k],v=views[a.bufferView],size={SCALAR:1,VEC2:2,VEC3:3}[a.type],stride=g.bufferViews[a.bufferView].byteStride||2*size;
 assert([5122,5123].includes(a.componentType));
 return Array.from({length:a.count},(_,i)=>{let off=i*stride+(a.byteOffset||0);return size===1?v.readUInt16LE(off):Array.from({length:size},(_,j)=>a.componentType===5122?v.readInt16LE(off+j*2)/32767:v.readUInt16LE(off+j*2)/65535)})}
 let model=active.map(n=>{let p=g.meshes[n.mesh].primitives[0],m=g.materials[p.material],tex=m.pbrMetallicRoughness.baseColorTexture;
 if(tex)fs.writeFileSync(out+id+'.png',views[g.images[g.textures[tex.index].source].bufferView]);
 return {...n,m,v:get(p.attributes.POSITION),uv:tex?get(p.attributes.TEXCOORD_0):null,f:get(p.indices)}});
 fs.writeFileSync(out+id+'.json',JSON.stringify(model));console.log(id,active.length);continue}
 let [h,buf]=read(out+'../work/props/'+id+'-mesh.glb'),idx=g.bufferViews.length,off=g.accessors.length;
 assert.equal(h.nodes.length,active.length);
 let tris=0;
 for(let v of h.bufferViews)g.bufferViews.push({...v,buffer:0,byteOffset:(v.byteOffset||0)+bin.length});
 for(let a of h.accessors)g.accessors.push({...a,bufferView:a.bufferView+idx});
 for(let n of active){
 let o=h.nodes.find(o=>o.name===n.name);assert(o);
 let p=g.meshes[n.mesh].primitives[0],q=h.meshes[o.mesh].primitives[0],a=g.accessors[p.attributes.POSITION],b=h.accessors[q.attributes.POSITION];
 for(let k of ['min','max'])for(let i=0;i<3;i++)assert(Math.abs(a[k][i]/32767-b[k][i])*n.scale[i]<.00001,n.name+' bounds');
 let attrs={POSITION:q.attributes.POSITION+off,NORMAL:q.attributes.NORMAL+off};
 if(g.materials[p.material].pbrMetallicRoughness.baseColorTexture){assert(Number.isInteger(q.attributes.TEXCOORD_0));attrs.TEXCOORD_0=q.attributes.TEXCOORD_0+off}
 p.attributes=attrs;p.indices=q.indices+off;tris+=g.accessors[p.indices].count/3;
 }
 g.buffers[0].byteLength=bin.length+buf.length;
 let js=Buffer.from(JSON.stringify(g));js=Buffer.concat([js,Buffer.alloc((-js.length)&3,32)]);
 let data=Buffer.concat([Buffer.from('glTF'),word(2),word(28+js.length+bin.length+buf.length),word(js.length),Buffer.from('JSON'),js,word(bin.length+buf.length),Buffer.from('BIN\0'),bin,buf]);
 let dest=out+''+id+'.glb';fs.writeFileSync(dest,data);
 let [check]=read(dest),[base]=read(src);
 for(let k of ['nodes','scenes','scene','materials','images','textures'])assert.deepEqual(check[k],base[k]);
 if(mode==='apply'){
 assert(fs.readFileSync(path).equals(fs.readFileSync(src))||fs.readFileSync(path).equals(data));fs.copyFileSync(dest,path);assert(fs.readFileSync(path).equals(data))}
 console.log(id,tris,data.length)
}
