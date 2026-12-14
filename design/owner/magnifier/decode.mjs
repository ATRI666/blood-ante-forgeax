import {MeshoptDecoder} from 'meshoptimizer';import fs from 'node:fs';
await MeshoptDecoder.ready;
let b=fs.readFileSync(process.argv[2]),len=b.readUInt32LE(12),g=JSON.parse(b.subarray(20,20+len));
let views=g.bufferViews.map(v=>{let e=v.extensions.EXT_meshopt_compression,d=new Uint8Array(v.byteLength),i=28+len+e.byteOffset;MeshoptDecoder.decodeGltfBuffer(d,e.count,e.byteStride,b.subarray(i,i+e.byteLength),e.mode,e.filter);return d});
function get(k){let a=g.accessors[k],v=views[a.bufferView],p=a.type==='VEC3';return Array.from({length:a.count},(_,i)=>p?[0,1,2].map(j=>new DataView(v.buffer).getInt16(i*8+2*j,true)/32767):new DataView(v.buffer).getUint16((a.byteOffset||0)+2*i,true))}
fs.writeFileSync(process.argv[3],JSON.stringify(g.nodes.map(n=>{let p=g.meshes[n.mesh].primitives[0];return {...n,v:get(p.attributes.POSITION),f:get(p.indices)}})))
