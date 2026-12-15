import { meshFromInterleaved, createBoxGeometry as box } from '@forgeax/engine/geometry';

// One mesh per original primitive, with merged axis-aligned surface strips.
class Surface {
  vertices:number[]=[];
  indices:number[]=[];
  quad(axis:number, sign:number, plane:number, x:number,y:number,w:number,h:number,
       u=0,v=0,du=1,dv=1) {
    const start=this.vertices.length/8;
    for (const [i,j] of [[0,0],[1,0],[1,1],[0,1]] as const) {
      const p=[0,0,0],n=[0,0,0];
      p[axis]=plane; n[axis]=sign;
      p[(axis+1)%3]=x+i*w; p[(axis+2)%3]=y+j*h;
      this.vertices.push(...p,...n,u+i*du,v+(1-j)*dv);
    }
    for(const k of sign>0?[0,1,2,0,2,3]:[0,2,1,0,3,2]) this.indices.push(start+k);
  }
  finish(){return meshFromInterleaved(new Float32Array(this.vertices),new Uint32Array(this.indices));}
}

// The contract uses the front and ink-through reverse of a single atlas. Its
// relief follows the same row spans as the airborne sheet, including the seal.
export function contractMesh(edges:readonly (readonly [number,number])[]){
  const s=new Surface(),width=.196,height=.286,thickness=.0018;
  const front=.001,back=front-thickness;
  const x=(u:number)=>width*(u/256-.5);
  for(let i=0;i<edges.length;i++){
    const [l,r]=edges[i]!,a=x(l),b=x(r),w=b-a;
    const v=i/edges.length,dv=1/edges.length,h=dv*height,y=height*(.5-v)-h;
    const u=l/512,du=(r-l)/512;
    s.quad(2,1,front,a,y,w,h,u,v,du,dv);
    s.quad(2,-1,back,a,y,w,h,.5+u,v,du,dv);
    s.quad(0,-1,a,y,back,h,thickness,u,v,0,dv);
    s.quad(0,1,b,y,back,h,thickness,u+du,v,0,dv);
    // Close only exposed steps along the torn edges.
    for(const side of [-1,1]){
      const other=edges[i-side],top=side>0?y+h:y;
      if(!other)s.quad(1,side,top,back,a,thickness,w,u,v,0,0);
      else{
        if(other[0]>l)s.quad(1,side,top,back,a,thickness,x(other[0])-a,u,v,0,0);
        if(other[1]<r)s.quad(1,side,top,back,x(other[1]),thickness,b-x(other[1]),u+du,v,0,0);
      }
    }
  }
  return s.finish();
}

// Subdivide a textured face without rescaling its artwork on each fragment.
export function cardFragment(column:number,row:number) {
  const s = new Surface();
  s.quad(2,1,0,-.05,-.0525,.10,.105,column/3,row/4,1/3,1/4);
  return s.finish();
}

export function reliefPlane(width:number,height:number,px:number,py:number,
  runs:readonly (readonly [number,number,number,number,number])[]) {
  const s=new Surface();
  s.quad(2,1,0,-width/2,-height/2,width,height);
  for(const [a,b,c,d,z] of runs){
    const x=width*(a/px-.5), y=height*(.5-(b+d)/py),w=width*c/px,h=height*d/py;
    const u=(a+.4)/px,v=(b+.4)/py,du=(c-.8)/px,dv=(d-.8)/py;
    s.quad(2,1,z,x,y,w,h,u,v,du,dv);
    for(const k of [0,1]){
      s.quad(0,k?1:-1,x+k*w,y,0,h,z,u+k*du,v,.1/px,dv);
      s.quad(1,k?1:-1,y+k*h,0,x,z,w,u,v+(1-k)*dv,du,.1/py);
    }
  }
  return s.finish();
}

function solid(size:number[], grid:number[], inside:(x:number,y:number,z:number)=>boolean){
  const s=new Surface(), step=size.map((a,i)=>a/grid[i]!);
  const [nx,ny,nz]=grid as [number,number,number];
  const cells=new Uint8Array(nx*ny*nz),stride=[1,nx,nx*ny];
  for(let k=0;k<nz;k++)for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
    if(inside((i+.5-nx/2)*step[0]!, (j+.5-ny/2)*step[1]!, (k+.5-nz/2)*step[2]!))
      cells[i+nx*(j+ny*k)]=1;
  }
  for(let a=0;a<3;a++){
    const b=(a+1)%3,c=(a+2)%3;
    // Merge identical runs in adjacent rows as well. These untextured
    // solids need only the exterior, with the original face normals.
    const width=grid[b]!, height=grid[c]!;
    const mask=new Int8Array(width*height);
    for(let k=0;k<=grid[a]!;k++){
      for(let j=0;j<height;j++)for(let i=0;i<width;i++){
        const t=k*stride[a]!+j*stride[c]!+i*stride[b]!;
        mask[j*width+i]=(k?cells[t-stride[a]!]!:0)-(k===grid[a]?0:cells[t]!);
      }
      for(let j=0;j<height;j++)for(let i=0;i<width;){
        const offset=j*width+i,sign=mask[offset]!;
        if(!sign){i++;continue}
        let w=1,h=1;
        while(i+w<width&&mask[offset+w]===sign)w++;
        rows: while(j+h<height){
          for(let dx=0;dx<w;dx++)if(mask[offset+h*width+dx]!==sign)break rows;
          h++;
        }
        for(let y=1;y<h;y++)mask.fill(0,offset+y*width,offset+y*width+w);
        s.quad(a,sign,k*step[a]!-size[a]!/2,i*step[b]!-size[b]!/2,
          j*step[c]!-size[c]!/2,w*step[b]!,h*step[c]!);
        i+=w;
      }
    }
  }
  return s.finish();
}
export function createCylinderGeometry(top:number,bottom:number,h:number,_segments?:number){
  const r=Math.max(top,bottom),n=r>.025?12:8;
  return solid([2*r,h,2*r],[n,top===bottom?1:4,n],(x,y,z)=>Math.hypot(x,z)<=(top+bottom)/2+(top-bottom)*y/h);
}
export function createSphereGeometry(r:number,_w?:number,_h?:number){
  return solid([2*r,2*r,2*r],[8,8,8],(x,y,z)=>Math.hypot(x,y,z)<=r);
}
export function createCapsuleGeometry(r:number,h:number,_a?:number,_b?:number){
  return solid([2*r,2*r+h,2*r],[8,12,8],(x,y,z)=>Math.hypot(x,Math.max(0,Math.abs(y)-h/2),z)<=r);
}
export function createTorusGeometry(r:number,t:number,_a?:number,_b?:number){
  const d=2*(r+t);
  return solid([d,d,2*t],[14,14,4],(x,y,z)=>Math.hypot(Math.hypot(x,y)-r,z)<=t);
}
export function createBoxGeometry(w:number,h:number,d:number){
  if(Math.min(w,d)<.08)return box(w,h,d);
  return solid([w,h,d],[40,1,40],(x,_,z)=>Math.abs(x)/w+Math.abs(z)/d<.97);
}
export interface StaticBoxPart {
  readonly pos: readonly [number, number, number];
  readonly size: readonly [number, number, number];
}

/**
 * 将多个同材质轴对齐静态盒体无损合并为单个 Mesh（1 次 Draw Call），
 * 顶点/法线/UV 与标准盒体完全一致，不损失任何几何与光照精度。
 */
export function createMergedBoxesGeometry(parts: readonly StaticBoxPart[]) {
  const s = new Surface();
  for (let i = 0; i < parts.length; i += 1) {
    const { pos: [cx, cy, cz], size: [w, h, d] } = parts[i]!;
    const x0 = cx - w * 0.5, y0 = cy - h * 0.5, z0 = cz - d * 0.5;
    // +X / -X
    s.quad(0, 1, x0 + w, y0, z0, h, d);
    s.quad(0, -1, x0, y0, z0, h, d);
    // +Y / -Y
    s.quad(1, 1, y0 + h, z0, x0, d, w);
    s.quad(1, -1, y0, z0, x0, d, w);
    // +Z / -Z
    s.quad(2, 1, z0 + d, x0, y0, w, h);
    s.quad(2, -1, z0, x0, y0, w, h);
  }
  return s.finish();
}

/**
 * 将同一份 Mesh 数据按平移 + 绕 X 轴旋转（0 或 90°）复制合批为单个 Mesh，
 * 用于把多颗相同静态圆柱/圆环合并为 1 次 Draw Call。
 */
export function mergeMeshCopies(
  source: { readonly attributes: { readonly position?: unknown; readonly normal?: unknown; readonly uv?: unknown }; readonly indices?: Uint32Array | Uint16Array },
  offsets: readonly (readonly [number, number, number])[],
  rotateX90 = false,
) {
  const pos = source.attributes.position as Float32Array;
  const nor = source.attributes.normal as Float32Array | undefined;
  const uv = source.attributes.uv as Float32Array | undefined;
  const srcIdx = source.indices;
  const vertCount = pos.length / 3;
  const idxCount = srcIdx ? srcIdx.length : vertCount;
  const outVerts = new Float32Array(vertCount * offsets.length * 8);
  const outIndices = new Uint32Array(idxCount * offsets.length);
  for (let o = 0; o < offsets.length; o += 1) {
    const [ox, oy, oz] = offsets[o]!;
    const vBase = o * vertCount;
    for (let v = 0; v < vertCount; v += 1) {
      const px = pos[v * 3]!, py = pos[v * 3 + 1]!, pz = pos[v * 3 + 2]!;
      const nx = nor ? nor[v * 3]! : 0, ny = nor ? nor[v * 3 + 1]! : 1, nz = nor ? nor[v * 3 + 2]! : 0;
      const d = (vBase + v) * 8;
      if (rotateX90) {
        outVerts[d] = px + ox;
        outVerts[d + 1] = -pz + oy;
        outVerts[d + 2] = py + oz;
        outVerts[d + 3] = nx;
        outVerts[d + 4] = -nz;
        outVerts[d + 5] = ny;
      } else {
        outVerts[d] = px + ox;
        outVerts[d + 1] = py + oy;
        outVerts[d + 2] = pz + oz;
        outVerts[d + 3] = nx;
        outVerts[d + 4] = ny;
        outVerts[d + 5] = nz;
      }
      outVerts[d + 6] = uv ? uv[v * 2]! : 0;
      outVerts[d + 7] = uv ? uv[v * 2 + 1]! : 0;
    }
    const iBase = o * idxCount;
    if (srcIdx) {
      for (let i = 0; i < idxCount; i += 1) outIndices[iBase + i] = srcIdx[i]! + vBase;
    } else {
      for (let i = 0; i < idxCount; i += 1) outIndices[iBase + i] = vBase + i;
    }
  }
  return meshFromInterleaved(outVerts, outIndices);
}

export function createPlaneGeometry(w:number,h:number){
  const t=Math.min(w,h)*.008;
  return reliefPlane(w,h,128,128,[[1,1,126,2,t],[1,125,126,2,t],[1,3,2,122,t],[125,3,2,122,t]]);
}
