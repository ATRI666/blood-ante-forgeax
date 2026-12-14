import type { ActorId } from './original/game/GameEngine.ts';
type V = readonly [number,number,number];
type Q = readonly [number,number,number,number];
export type SawPose = { pos:V; quat:Q; scale:V };
export const sawTiming={start:.7,contact:.78,commit:2.76,release:3.1,end:3.8};
export const sawFocus:V=[0,.13,.055];
export const sawView:V=[-.035,1.39,.85];
export const restoreSeconds=.76;
export const sawCues=[
  [.74,'touch'],[.86,'drag'],[1.44,'pull'],[1.97,'drag'],[2.37,'pull'],
  [sawTiming.commit,'snap'],[3.12,'land'],
] as const;
export type SawCue=typeof sawCues[number][1] | 'restore';
const add=(a:V,b:V,s=1):V=>[a[0]+b[0]*s,a[1]+b[1]*s,a[2]+b[2]*s];
const sub=(a:V,b:V)=>add(a,b,-1);
const mix=(a:V,b:V,k:number)=>add(a,sub(b,a),k);
const cross=(a:V,b:V):V=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const spin=(q:Q,p:V):V=>{
  const axis:V=[q[0],q[1],q[2]], b=cross(axis,p);
  return add(add(p,b,2*q[3]),cross(axis,b),2);
};
const axis=(i:number,a:number):Q=>{
  const s=Math.sin(a/2);
  return [i===0?s:0,i===1?s:0,i===2?s:0,Math.cos(a/2)];
};
const mul=(a:Q,b:Q):Q=>[
  a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],
  a[3]*b[1]+a[1]*b[3]+a[2]*b[0]-a[0]*b[2],
  a[3]*b[2]+a[2]*b[3]+a[0]*b[1]-a[1]*b[0],
  a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2],
];
const sat=(n:number)=>Math.max(0,Math.min(1,n));
const smooth=(x:number)=>x*x*(3-2*x);
const stroke=[[.82,.04],[1.16,-.014],[1.44,.062],[1.74,-.045],[1.98,.081],
  [2.17,-.034],[2.36,.061],[2.53,-.032],[2.74,.089],[2.82,.157],[3.06,.12]] as const;

export function sawFrame(t:number,from:V,actor:ActorId,reduced:boolean,plane:number,depthCenter:number) {
  const norm=(a:number,b:number)=>sat((t-a)/(b-a));
  const k=(a:number,b:number)=>smooth(norm(a,b));
  const arc=(a:number,b:number)=>4*norm(a,b)*(1-norm(a,b));
  const take=k(.16,.72),progress=k(.85,2.75),release=k(2.76,3.14),away=k(3.09,3.77);
  const shift=1-(1-norm(2.76,3.45))**2;
  const jump=(reduced ? .35 : 1)*(.055*arc(2.76,3.12)+.014*arc(3.12,3.285)+.004*arc(3.285,3.4));
  const turn=mul(axis(1,2.32),axis(2,-Math.PI/2));
  const pivot:V=[-.165,.092,.118];
  const size=.75,scale:V=[size,size,size];
  const base=add(pivot,spin(turn,[0,0,plane]),-size);
  const main:SawPose={pos:add(base,[.012*release,.006*arc(2.76,2.93)-.064*k(2.85,3.16),-.012*release]),quat:turn,scale};
  const partTurn=mul(axis(1,-.57*shift),mul(axis(0,-jump*7),turn));
  const local:V=[0,0,depthCenter*size];
  const origin=add(add(base,spin(turn,local)),[-.182*shift,jump-.07*norm(2.76,3.12),.095*shift]);
  const piece:SawPose={pos:sub(origin,spin(partTurn,local)),quat:partTurn,scale};

  let dx:number=stroke[0][1];
  for(let i=1;i<stroke.length;i++){
    const [a,x]=stroke[i-1]!,[b,y]=stroke[i]!;
    dx+=(y-x)*k(a,b);
  }
  const angle=.28*(1-take)+.019*Math.sin(13*t)*progress*(1-release)-.34*release;
  const q=mul(axis(2,angle),axis(1,Math.PI/2-.27*(1-take)+.47*away));
  const pos=mix(from,[.006+dx+.97*away,.134-.077*progress+.192*release+.07*away,.118+.31*away],take);
  const center=add(pos,[0,.151*Math.sin(Math.PI*take),.145*Math.sin(Math.PI*take)]);
  const tool:SawPose={pos:center,quat:q,scale:[2.42,2.42,2.42]};
  const blocks:(SawPose & {color:number})[]=[];
  const bone=(a:V,b:V,w:number,h:number,color:number)=>{
    const d=sub(b,a);
    const quat=mul(axis(1,Math.atan2(d[0],d[2])),axis(0,-Math.atan2(d[1],Math.hypot(d[0],d[2]))));
    blocks.push({pos:mix(a,b,.5),quat,scale:[w,h,Math.hypot(...d)+.003],color});
  };
  if(actor==='player'){
    const reach=k(0,.2);
    const hand=add(center,[.27,.075,.59],1-reach);
    const at=(x:number,y:number,z:number)=>add(hand,spin(q,[-z,y,x]));
    const wrist=at(.248,.129,-.036),end:V=[Math.max(1.04+.6*away,wrist[0]+.46),.132,Math.max(.61,wrist[2]+.42)];
    bone(mix(wrist,end,.31),mix(wrist,end,2.55),.164,.155,0x302528);
    bone(mix(wrist,end,.23),mix(wrist,end,.32),.176,.172,0x554238);
    bone(wrist,mix(wrist,end,.27),.122,.103,0xb66c46);
    bone(at(.253,.141,-.052),at(.115,.142,-.053),.082,.064,0xc17b50);
    for(let i=0;i<4;i++){
      const x=.09+i*.033;
      bone(at(x,.166,-.053),at(x,.167,.025),.032,.034,0xd8915d);
      bone(at(x,.167,.025),at(x,.119,.045),.031,.032,0xcf8052);
      bone(at(x,.119,.045),at(x,.091,.038),.029,.031,0xe59c67);
    }
    bone(at(.235,.161,-.018),at(.217,.134,.042),.05,.047,0xe59b69);
    bone(at(.217,.134,.042),at(.149,.109,.065),.039,.041,0xf2a976);
    bone(at(.172,.118,.079),at(.15,.111,.083),.022,.005,0xf6c294);
    const support=k(.22,.73)*(1-k(2.84,3.53));
    const left=(x:number,y:number,z:number):V=>[x+.19-1.16*(1-support)-2.42*(1-k(.12,.51)),y+.008+.055*(1-support)+.115*arc(.22,.73)+.098*arc(2.84,3.45),z-.143-.12*(1-support)+Math.min(0,x+.18)*.16];
    bone(left(-1.54,.104,.095),left(-.322,.104,.03),.167,.149,0x2a2021);
    bone(left(-.36,.104,.036),left(-.311,.104,.027),.182,.154,0x513c36);
    bone(left(-.33,.104,.027),left(-.185,.109,-.026),.115,.091,0xb26a44);
    bone(left(-.204,.113,-.017),left(-.105,.124,-.057),.117,.078,0xc67e51);
    for(let i=0;i<4;i++){
      const z=-.109+.029*i;
      bone(left(-.124,.132,z),left(-.054,.146,z),.029,.034,0xd58a57);
      bone(left(-.054,.146,z),left(-.028,.108,z+.008),.027,.031,0xea9f6b);
    }
    bone(left(-.173,.131,.014),left(-.128,.144,.034),.046,.041,0xdf905c);
    bone(left(-.128,.144,.034),left(-.08,.117,.026),.037,.034,0xf2a774);
  }
  const handCount=blocks.length;
  // A fixed pool of flecks keeps the same entity ordering through a pause.
  for(let i=0;i<26;i++){
    const age=t-(i<14?1.04+i*.117:2.76+.003*(i-14));
    const a=i*2.419,dt=Math.min(.43,Math.max(0,age));
    const s=age<0 || (reduced && i>=4) ? .00001 : (.003+(i%5)*.0012)*(1-.999*k(3.55,3.8));
    const pos:V=[pivot[0]+Math.sin(a)*dt*.68,Math.max(.004,.12+dt*(.26+(i%9)*.09)-4.8*dt*dt),pivot[2]+.52*dt*Math.cos(a)];
    blocks.push({pos,scale:[s,s*.56,s*1.8],quat:mul(axis(1,a),axis(0,dt*24)),color:i%3?0xe7a350:0xb13e27});
  }
  return {tool,main,piece,blocks,handCount};
}

export function restoreAlpha(seconds:number) {
  return smooth(sat(seconds/restoreSeconds));
}
