// Run from project root: node design/owner/desktop/walnut.mjs <preview directory> [apply]
// Original voxel table in the owner branch before the finish pass.
import {execFileSync} from 'node:child_process';
import {inflateSync,deflateSync,crc32} from 'node:zlib';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
const file='assets/blood-ante/models/table_gothic.glb';
const raw=execFileSync('git',['cat-file','blob','b999017d473bca40654747a27642caca8fe740ee'],{maxBuffer:32<<20}),len=raw.readUInt32LE(12),g=JSON.parse(raw.subarray(20,20+len)),bin=raw.subarray(28+len);
const source=Buffer.from(raw);
const n=g.nodes[0],scale=[3/.62,.98/.525,2.35/.62];
const attr=(i,t,k)=>{const a=g.accessors[i],v=g.bufferViews[a.bufferView];return new t(bin.buffer,bin.byteOffset+v.byteOffset,a.count*k)};
const vs=attr(4,Float32Array,3),ns=attr(5,Float32Array,3),uv=attr(6,Float32Array,2),idx=attr(7,Uint16Array,1);
const coord=(i,k)=> (vs[3*i+k]*n.scale[k]+n.translation[k])*scale[k];

const out=process.argv[2];
assert(out);
fs.mkdirSync(out,{recursive:true});
function word(x,be=false){const b=Buffer.alloc(4);if(be)b.writeUInt32BE(x);else b.writeUInt32LE(x);return b}
function png(w,h,data){
  function chunk(k,d){
    const b=Buffer.concat([Buffer.from(k),d]);
    return Buffer.concat([word(d.length,true),b,word(crc32(b),true)]);
  }
  const rows=Buffer.alloc((1+4*w)*h);
  for(let y=0;y<h;y++){
    const p=y*(1+4*w);
    rows[p]=2;
    for(let x=0;x<4*w;x++){
      const i=y*4*w+x;
      rows[p+x+1]=data[i]-(y?data[i-4*w]:0);
    }
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',Buffer.concat([word(w,true),word(h,true),Buffer.from([8,6,0,0,0])])),
    chunk('IDAT',deflateSync(rows,{level:7})),chunk('IEND',Buffer.alloc(0))]);
}
// Decode the source's 2K, 8-bit, non-interlaced RGBA PNGs.
function decode(v){
  const data=bin.subarray(v.byteOffset,v.byteOffset+v.byteLength);
  assert.equal(data.readUInt32BE(16),2048);assert.equal(data.readUInt32BE(20),2048);
  assert.equal(data.subarray(24,29).toString('hex'),'0806000000');
  const pieces=[];
  for(let i=8;i<data.length;){
    const l=data.readUInt32BE(i);
    if(data.toString('ascii',i+4,i+8)==='IDAT')pieces.push(data.subarray(i+8,i+8+l));
    i+=12+l;
  }
  const rows=inflateSync(Buffer.concat(pieces)),rgba=Buffer.alloc(2048*8192);
  for(let y=0;y<2048;y++){
    const filter=rows[y*8193];assert(filter<=4);
    for(let x=0;x<8192;x++){
      const i=y*8192+x,a=x<4?0:rgba[i-4],b=y?rgba[i-8192]:0,c=y&&x>=4?rgba[i-8196]:0;
      const da=Math.abs(b-c),db=Math.abs(a-c),dc=Math.abs(a+b-2*c);
      const pred=filter===4?(da<=db&&da<=dc?a:db<=dc?b:c):filter===3?(a+b)>>1:filter===2?b:filter===1?a:0;
      rgba[i]=rows[i+y+1]+pred;
    }
  }
  return rgba;
}
// World-space pixel grid, continuous over the triangulated planks. All
// ornament is flush inlay. Keep grain out of the smallest score text.
const W=2048,H=3584,top=1536,unit=.043,depth=.069;
const maps=[0,1,2].map(()=>Buffer.alloc(W*H*4));
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const hash=(x,y)=>{
  let n=Math.imul(x,374761393)^Math.imul(y,668265263);
  n=Math.imul(n^(n>>>13),1274126177);
  return ((n^(n>>>16))>>>0)/4294967296;
};
// Pixel art laid across a completely planar top. The depth pitch is larger
// to compensate for the glancing angle of the gameplay camera.
const knots=[[-1.07,-.46,1],[.95,.25,.86],[-1.84,-1.94,.9],[1.86,2.03,.95],[-.97,1.51,.7]];
const walnut=[
  [17,8,7],[24,11,9],[31,14,11],[38,16,12],[47,20,14],
  [56,25,16],[68,31,19],[80,38,22],[92,46,25]
];
function grain(x,z){
  const row=Math.floor(z/5),line=z-row*5;
  const seam=x+Math.floor(hash(row,101)*34);
  const board=Math.floor(seam/35);
  const wobble=Math.floor(1.3*Math.sin(x*.14+row*3)+.55*Math.sin(x*.32+row));
  const streak=z+wobble;
  const start=x+Math.floor(hash(z,36)*10);
  let tone=4.15+(hash(row,board)-.5)*2.15
    +(hash(Math.floor(start/10),streak)-.5)*3.8
    +(hash(Math.floor(start/4),z)-.5)*2.15+(hash(x,z)-.5)*1.1;
  if(line===0) tone-=1.85;
  if(line===1 && hash(Math.floor(x/6),row)>.57)tone+=1.15;
  if(seam%35===0)tone-=1.45;
  for(const [kx,kz,size] of knots){
    const a=(x-kx/unit)/size,b=(z-kz/depth)/size;
    const dist=Math.round(Math.hypot(a*.72,b));
    if(dist<=5)tone=[0,7,2,6,3,4][dist]+(hash(x,z)-.5)*1.5;
  }
  if(Math.abs(x*unit)<.88 && (Math.abs(z*depth-1.3)<.24 || Math.abs(z*depth+1.54)<.26))
    tone=3+(tone-4)*.45;
  return clamp(Math.round(tone),0,8);
}
function paint(x,z){
  const ix=Math.round(x/unit),iz=Math.round(z/depth),a=Math.abs(x),b=Math.abs(z);
  const side=3.005-a,end=2.355-b,d=Math.min(side,end);
  const noise=hash(ix,iz);
  const wood=(v,rough=202)=>[...walnut[clamp(v,0,8)],rough,0];
  const gold=(v=1)=>[Math.round(170*v),Math.round(105*v),Math.round(43*v),106,94];
  const ebony=[19,10,8,177,0];
  if(d<0){
    // Stepped bands on the existing raised rails.
    const p=-d, along=side<end?iz:ix;
    const bolt=Math.min(Math.abs(a-3.115)+Math.abs(b-2.47),
       Math.abs(a-1.59)+Math.abs(b-2.47),Math.abs(a-3.115)+Math.abs(b-.78));
    if(bolt<.14){
      const v=Math.floor(bolt/.028);
      return v===0||v===4?ebony:gold(v===1?1.35:.85);
    }
    if(p>.295)return wood(1);
    if(p<.018||Math.abs(p-.222)<.009)return gold(.75+noise*.24);
    if(p<.045||Math.abs(p-.19)<.012||p>.264)return ebony;
    return wood(grain(along,Math.floor(p/unit))-1,173);
  }
  const u=Math.floor(side/.023),v=Math.floor(end/.023);
  const edge=Math.min(u,v);
  const along=side<end?b:a;
  const mark=side<end?.42:1.88;
  const diamond=Math.abs(Math.round((along-mark)/.035))+Math.abs(edge-3);
  if(diamond<=3)return diamond===1?ebony:gold(diamond===0?1.35:1);
  // Square key motifs turn the corners without any raised trim.
  if(u<13 && v<13){
    const glyph=['#############','#............','#.###########','#.#..........','#.#.#######..','#.#.#.....#..','#.#.#.###.#..','#.#.#...#.#..','#.#.#####.#..','#.#.......#..','#.#########..','#.#..........','#.#..........'];
    if(glyph[v][u]==='#')return ebony;
    if(u===6&&v===6)return gold();
  }else{
    if(edge===0||edge===3)return ebony;
    if(edge===1)return gold(.74+.15*noise);
  }
  const grainValue=grain(ix,iz);
  return wood(grainValue,Math.round(217-grainValue*3));
}
// Cache discrete cells for the field; the narrow brass border has its own pitch.
const cells=new Map();
for(let j=0;j<top;j++)for(let i=0;i<W;i++){
  const x=((i+.5)/W-.5)*7.32,z=((j+.5)/top-.5)*5.65;
  const key=Math.abs(x)<2.69&&Math.abs(z)<2.02?Math.round(x/unit)+512*Math.round(z/depth):null;
  let c=key===null?null:cells.get(key);
  if(!c){c=paint(x,z);if(key!==null)cells.set(key,c)}
  const p=(j*W+i)*4;
  maps[0].writeUInt32BE(0x8080ffff,p);
  maps[1].writeUInt32BE(c[0]*16777216+c[1]*65536+c[2]*256+255,p);
  maps[2].writeUInt32BE(0xff0000ff+c[3]*65536+c[4]*256,p);
}

// Append the untouched atlas for the sidewalls, apron and legs.
g.samplers[0].minFilter=9729; // Direct bilinear sampling keeps stepped borders distinct.
const original=JSON.parse(raw.subarray(20,20+len));
const parts=[bin.subarray(0,g.bufferViews[7].byteOffset)];
let offset=parts[0].length;
for(let k=0;k<3;k++){
  const v=g.bufferViews[k+7];
  decode(v).copy(maps[k],W*top*4);
  const data=png(W,H,maps[k]),pad=Buffer.alloc((-data.length)&3);
  v.byteOffset=offset;v.byteLength=data.length;
  parts.push(data,pad);
  offset+=data.length+pad.length;
}
fs.writeFileSync(path.join(out,'walnut.png'),png(W,top,maps[1]));
const topFace=i=>ns[3*i+1]>.99 && coord(i,1)>.98;
for(let t=0;t<idx.length;t+=3){
  assert.equal(topFace(idx[t]),topFace(idx[t+1]));
  assert.equal(topFace(idx[t]),topFace(idx[t+2]));
}
for(let i=0;i<vs.length/3;i++){
  if(topFace(i)){
    uv[i*2]=.5+coord(i,0)/7.32;
    uv[i*2+1]=(.5+coord(i,2)/5.65)*top/H;
  }else uv[i*2+1]=(top+2048*uv[i*2+1])/H;
}
const tail=original.bufferViews[10].byteOffset;
parts.push(bin.subarray(tail));
for(const v of g.bufferViews.slice(10))v.byteOffset+=offset-tail;
const packed=Buffer.concat(parts);
g.buffers[0].byteLength=packed.length;
const desc=Buffer.from(JSON.stringify(g));
const js=Buffer.concat([desc,Buffer.alloc((-desc.length)&3,32)]);
const result=Buffer.concat([raw.subarray(0,8),word(28+js.length+packed.length),word(js.length),Buffer.from('JSON'),js,word(packed.length),Buffer.from('BIN\0'),packed]);
for(const key of ['nodes','meshes','scenes','accessors','materials','textures','images'])assert.deepEqual(g[key],original[key]);
for(const id of [10,11,13]){
  const a=original.bufferViews[id],b=g.bufferViews[id];
  assert(bin.subarray(a.byteOffset,a.byteOffset+a.byteLength).equals(packed.subarray(b.byteOffset,b.byteOffset+b.byteLength)));
}
console.log('Verified original vertices, normals, indices and transforms:',vs.length/3,idx.length/3);
fs.writeFileSync(path.join(out,'walnut.glb'),result);
if(process.argv[3]==='apply'){
  const current=fs.readFileSync(file);
  assert(current.equals(result) || current.equals(source) || createHash("sha256").update(current).digest("hex")==="3e851215a1b639564892a10989094d0fe107224c687cbea3bf9141864cce7b83");
  fs.writeFileSync(file,result);
}
