// 168 cells from sole to crown. All joints and IK landmarks are in original model space.
export const swatches=['000000','181419','2d2424','413131','493634','3d2721','58352a','6e4432','8a5539','613922','d09950','f4bc65','a06b48','71442f','79503b','80533c','86583f','9a6041','4a2a23','9e3325','ffbe64','602520','68432f','42271c','3b2c28','695047','9c7647','b77540','251c1d','543326','54372c','352626'];
const clamp=x=>Math.max(0,Math.min(1,x));
function blend(x){x=clamp(x);return x*x*(3-2*x)}
export function weights(name,x,y,z){
 const r=Math.abs(x);
 if(name==='bosshead')return [5];
 if(name.startsWith('leg'))return [name==='leg-l'?10:11];
 if(name.startsWith('arm')){
  const id=name==='arm-l'?6:8;
  return [id,id+1,blend((79-y)/13)];
 }
 // Flaps follow the corresponding thigh below the hip, the cape rolls with the shoulder.
 if(y<68)return [1,x<0?10:11,blend((68-y)/12)*blend(r/5)];
 if(y>=102 && r>22)return [3,x<0?6:8,.74*blend((r-22)/18)*blend((128-y)/17)];
 return [y<76?1:y<92?2:3];
}
export function sculpt(name,put){
 const pair=[-1,1];
 function block(x,y,z,w,h,d,c){
  for(let i=x;i<x+w;i++)for(let j=y;j<y+h;j++)for(let k=z;k<z+d;k++)put(i,j,k,c);
 }
 function disc(y,cx,cz,w,d,color,p=2){
  for(let i=Math.floor(cx-w);i<cx+w;i++)for(let k=Math.floor(cz-d);k<cz+d;k++){
   const x=i+.5-cx,z=k+.5-cz, t=Math.abs(x/w)**p+Math.abs(z/d)**p;
   if(t>1)continue;
   const c=typeof color==='function'?color(x,z,t):color;
   if(c)put(i,y,k,c);
  }
 }
 const fabric=(x,y,z,base=14)=>{
  let q=(Math.floor(Math.abs(x)/2)*119+Math.floor(y/3)*37+Math.floor(z/2)*11)%41;
  return q<2?base-1:q>37?base+1:base;
 };
 if(name==='bosshead'){
  // Shadowed mask, shallow amber eye slots and stepped folds.
  for(let y=132;y<156;y++)disc(y,0,1,Math.min(10,7+(y-132)*.6),10,y<141?2:1,2.6);
  for(let y=133;y<142;y++)disc(y,0,1,11+(y%3===0),11+(y%3===0),y%3===0?4:2,2.3);
  for(const s of pair)block(s*4-2,144,11,4,2,2,20);
  for(let y=149;y<152;y++)disc(y,0,1,17,16,y===149?1:3);
  for(const s of pair)for(let i=13;i<18;i++){
   let d=Math.round(Math.sqrt(18*18-i*i)*.84);
   block(s<0?-i-1:i,151+(i>15?1:0),1-d,1,2,d*2,3);
  }
  for(let y=151;y<168;y++){
   const w=12-.15*(y-151),d=11-.11*(y-151);
   disc(y,0,1,w,d,(x,z,t)=>{
    if(y>161 && z>1 && Math.abs(x)<(y-161)*.58 && t>.58)return 0;
    if(y>164 && (t<.43||Math.abs(x)<(y-164)*1.35||Math.abs(x)>11-(y-164)*.8))return 0;
    return y===167?4:t>.85&&Math.abs(x)>7?3:2;
   },2.3);
   if(y>152&&y<157)disc(y,0,1,w+1,d+1,y===156?8:9,2.3);
  }
  block(6,153,11,4,4,2,10);block(7,154,12,2,2,1,5);
  return;
 }
 if(name==='torso'){
  for(let y=35;y<130;y++){
   let w=y<80?25+(80-y)*.073:y<90?23:Math.min(29,23+(y-90)*.25);
   let d=y<80?19:Math.min(20,16+(y-80)*.15);
   if(y>115){w-=(y-115)*1.16;d-=(y-115)*.54}
   const belt=y>=81&&y<=86;
   if(belt){w+=2;d+=2}
   disc(y,0,1,w,d,(x,z,t)=>{
    const r=Math.abs(x);
    if(y<79){
     if(z>0&&(r<3+(79-y)*.18||z<3&&r<16))return 0;
     if(y<61&&z<0&&r<(61-y)*.12+.45)return 0;
     if(t<.73&&y<72)return 0;
     if(y<37||r<4.5+(79-y)*.18&&z>0)return 18;
     if(Math.abs(r-19-(80-y)*.06)<1.3||r<1)return 22;
    }
    if(belt)return y===86||y===81?23:5;
    if(z>0&&Math.abs(x-6)<.9&&y<104)return 18;
    if(z<0&&r<1)return 22;
    return fabric(x,y,z);
   },2.45);
  }
  block(-12,67,-6,24,12,19,24);
  // Belt, frame, pin, double row of raised studs.
  block(-5,80,19,10,8,2,10);block(-4,81,20,8,6,1,5);block(0,83,21,5,1,1,11);
  for(const s of pair){
   block(s*16-1,80,15,3,8,3,9);
   for(const y of [91,98,105]){
    let z=y===91?16:18;
    block(s*6-2,y,z,4,4,3,23);block(s*6-1,y+1,z+3,3,3,2,11);
    block(s*6-1,y+1,z+5,2,1,1,10);
   }
  }
  // Fitted shoulder mantle, scalloped edges, rear V, rolled over the upper sleeves.
  for(let y=102;y<=130;y++){
   const t=130-y,w=Math.min(47,15+t*1.54),d=Math.min(23,12+t*.69);
   disc(y,0,5,w,d,(x,z,k)=>{
    const r=Math.abs(x), edge=z>0?120-.43*r:105+Math.min(r,25)*.31-Math.max(0,r-25)*.58;
    if(y<edge||z>0&&r<12&&y<124)return 0;
    if(k<.5&&y<120)return 0;
    return y<edge+1?12:y<edge+2?5:k>.88?fabric(x,y,z,15):7;
   },2.35);
  }
  for(const s of pair)for(let y=99;y<121;y++){
   let r=121-y,cx=s*(30+r*.38),w=Math.min(12,5+r*.62);
   disc(y,cx,8,w,w+3,(x,z,t)=>{
    let edge=104+z*.22-s*x*.4;
    if(y<edge)return 0;
    return y<edge+1?12:y<edge+2?5:fabric(x,y,z,14);
   });
  }
  for(let y=109;y<=131;y++){
   const t=y-109;
   for(const sign of pair){
    const x=sign*(t*.78+1)+(sign<0?2:-2),z=Math.round(23-.011*t*t)+(sign>0?1:0);
    if(sign<0&&y<115)continue;
    block(Math.round(x)-4,y,z-6,9,1,7,7);
    block(Math.round(x)-4,y,z+1,9,1,1,8);
    block(Math.round(x)+ (sign<0?4:-4),y,z+2,1,1,1,12);
   }
  }
  for(let y=116;y<=136;y++){
   const w=Math.min(15,(y-114)*.87+2);
   disc(y,0,2,w,Math.min(20,16+(136-y)*.33)+(y%3===0), (x,z)=>{
    if(z<0&&y<124)return 0;
    return y%3===0?6:y%3===1?2:5;
   },2.5);
  }
  return;
 }
 const s=name.endsWith('-l')?-1:1;
 if(name.startsWith('leg')){
  for(let y=0;y<=77;y++){
   const boot=y<44, foot=y<14, band=y===39||y===40||y===42||y===17;
   const w=foot?8.9:boot?7+Math.min(1.1,(y-15)*.06)+(band?1:0):9.4+.65*Math.sin(y*.59);
   let d=foot?20-Math.max(0,y-7)*1.18:boot?10+Number(band):10.4;
   disc(y,s*10,foot?12:3,w,d,(x,z,t)=>{
    if(foot&&y<3&&z<0&&z>-8&&y===0)return 0;
    if(!boot)return y%8===0?31:24;
    if(y<3)return 1;
    return band?9:y%11===0||y===4?4:2;
   },2.7);
  }
  return;
 }
 // Arm centreline passes through shoulder and elbow and curls forward to the original palm IK point.
 for(let y=48;y<116;y++){
  const low=clamp((73-y)/26),upper=clamp((y-72)/39);
  const x=s*(42.5-9*upper-13*low),z=9.7+14.5*low;
  const cuff=y<=55,fold=(y+1)%5===0&&y<80&&y>55;
  let w=cuff?9.6:9.45+.9*upper+(fold?.85:0);
  if(y>111)w*=Math.sqrt(1-((y-111)/6)**2);
  disc(y,x,z,w,w+1,(a,b,t)=>{
   if(cuff)return y===48||y===55?9:5;
   if(s<0&&y>81&&y<99&&b>0&&Math.abs(a+Math.sin(y*.6)*2)<(99-y)*.44)return (y+Math.floor(a))%4===0?21:19;
   if(fold)return 8;
   return y%5===2&&y<80?18:fabric(a,y,b,13);
  },2.3);
 }
 block(s*32-2,50,30,4,4,5,10);block(s*32-1,51,35,2,2,1,11);
 for(let y=39;y<=49;y++){
  let u=(49-y)/10;
  disc(y,s*(30-3.4*u),24+4*u,7.7,5.4,y===46||y===41?4:2,2.5);
 }
 for(let i=0;i<4;i++){
  for(let y=32+(i===0||i===3?1:0);y<42;y++){
   const x=Math.round(21.5+i*3.35-(42-y)*.23),z=28+Math.round((42-y)*.4)-(y<35?1:0);
   block(s*x-1,y,z-2,3,1,5,y===37?4:i%2?2:3);
  }
 }
 for(let y=38;y<47;y++)block(s*(19+Math.floor((y-38)*.55))-2,y,26,4,1,5,y===42?4:3);
}
