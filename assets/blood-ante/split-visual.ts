// Render-only separation of a prop along its local depth. Game data, collision
// and the source scene remain unchanged. Run once and reuse the two surfaces.
type Vertex = number[];
export type Surface = { vertices:number[]; indices:number[] };
export const surface = ():Surface=>({vertices:[],indices:[]});

function polygon(dst:Surface,points:Vertex[]) {
  if(points.length<3)return;
  const start=dst.vertices.length/8;
  // The imported solid-colour meshes have no UVs. The engine's tangent
  // generator still needs a valid UV triangle, even without textures.
  const untextured=points.every(p=>p[6]===0 && p[7]===0);
  for(const [i,v] of points.entries()){
    if(untextured)dst.vertices.push(...v.slice(0,6),i===1||i===2?1:0,i>1?1:0);
    else dst.vertices.push(...v);
  }
  for(let i=2;i<points.length;i++)dst.indices.push(start,start+i-1,start+i);
}

export function splitSurface(vertices:ArrayLike<number>,indices:ArrayLike<number>|undefined,plane:number){
  const main=surface(),piece=surface(),face=surface();
  const segments:Vertex[][]=[];
  const count=indices?.length || vertices.length/8;
  for(let i=0;i<count;i+=3){
    const triangle:Vertex[]=[];
    for(let j=i;j<i+3;j++){
      const base=(indices?.[j]??j)*8;
      triangle.push(Array.from({length:8},(_,k)=>vertices[base+k]!));
    }
    const a:Vertex[]=[],b:Vertex[]=[],edge:Vertex[]=[];
    for(let j=0;j<3;j++){
      const v=triangle[j]!,w=triangle[(j+1)%3]!;
      const front=v[2]!>=plane;
      (front?a:b).push(v);
      if(front===(w[2]!>=plane))continue;
      const t=(plane-v[2]!)/(w[2]!-v[2]!);
      const hit=v.map((x,k)=>x+t*(w[k]!-x));
      hit[2]=plane;
      a.push(hit); b.push(hit); edge.push(hit);
    }
    polygon(main,a); polygon(piece,b);
    if(edge.length===2)segments.push(edge);
  }
  // A separate flat end face per mesh stops light leaking through the silhouette.
  if(segments.length){
    let x=0,y=0;
    for(const edge of segments)for(const p of edge){x+=p[0]!;y+=p[1]!;}
    x/=2*segments.length;y/=2*segments.length;
    const cap=(u:number,v:number)=>[u,v,plane,0,0,-1,u,v];
    for(const [u,v] of segments){
      const p=cap(u![0]!,u![1]!),q=cap(v![0]!,v![1]!);
      const area=(p[0]!-x)*(q[1]!-y)-(q[0]!-x)*(p[1]!-y);
      if(Math.abs(area)>1e-12)polygon(face,area<0?[cap(x,y),p,q]:[cap(x,y),q,p]);
    }
  }
  return {main,piece,face};
}
