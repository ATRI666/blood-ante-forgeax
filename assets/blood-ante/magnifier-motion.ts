import type { ActorId, Chamber } from './original/game/GameEngine.ts';

type V = readonly [number,number,number];
type Q = readonly [number,number,number,number];
export const MAGNIFY_HOLD_SECONDS = .7;
const focusAt = 1.4;
export const magnifierTiming = {
  start: .74, contact: .94, commit: focusAt,
  release: focusAt + MAGNIFY_HOLD_SECONDS, end: focusAt + MAGNIFY_HOLD_SECONDS + .66,
};
const pitch = 1.04;
export const lensCenter: V = [0,.391,.04];
export const lensCamera = {
  distance: 1.03, fov: 32,
  direction: [0,Math.cos(pitch),Math.sin(pitch)] as V,
};
const add = (a:V,b:V,k=1):V => [a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k];
const diff = (a:V,b:V) => add(a,b,-1);
const mix = (a:V,b:V,k:number) => add(a,diff(b,a),k);
const smooth = (a:number,b:number,t:number) => {
  const x = Math.max(0,Math.min(1,(t-a)/(b-a)));
  return x*x*(3-2*x);
};
function face(d:V):Q {
  const y=Math.atan2(d[0],d[2])/2, x=-Math.atan2(d[1],Math.hypot(d[0],d[2]))/2;
  return [Math.sin(x)*Math.cos(y),Math.cos(x)*Math.sin(y),-Math.sin(x)*Math.sin(y),Math.cos(x)*Math.cos(y)];
}

export function privateReading(actor:ActorId, revealed:Chamber|null) {
  return actor === 'player' ? revealed : null;
}

export function magnifierFrame(t:number, from:V, reduced=false, player=true) {
  const {contact,commit,release,end} = magnifierTiming;
  const k=(a:number,b:number)=>smooth(a,b,t);
  const take=k(.21,contact), lower=k(release,end), grip=k(.02,.22)*(1-k(release+.35,end));
  const settle=take*(1-lower);
  const focus=k(contact,commit);
  const reading=t>=contact && t<release-1e-9;
  const shade=k(.87,1.13)*(1-k(release,release+.22));
  const wobble=reduced?0:.0022*Math.sin(6*t)*settle;
  const tilt=pitch*settle+(reduced?0:.11*Math.sin(take*Math.PI));
  const roll=-.75*Math.PI+.12*settle+(reduced?0:.12*Math.sin(take*Math.PI));
  const normal:V=[0,Math.cos(tilt),Math.sin(tilt)];
  const vertical:V=[0,Math.sin(tilt),-Math.cos(tilt)];
  const handle=add([ -Math.sin(roll),0,0 ],vertical,Math.cos(roll));
  // item_magnifier.glb: the lens is above the footprint centre, opposite the grip.
  const scale=1+.43*settle, unit=scale*.5/.27066;
  const offset=add(add([0,0,0],handle,.06933*unit),normal,-.017875*unit);
  const start=mix(from,[.385,.026,.245],lower);
  const aim=add(lensCenter,[.014*(1-focus)+wobble,wobble*.55,-.116*(1-focus)]);
  const tool=add(mix(start,add(aim,offset),settle),[0,.086*Math.sin(settle*Math.PI),0]);
  const center=diff(tool,offset);
  const toolQuat:Q=[Math.sin(tilt/2)*Math.cos(roll/2),Math.cos(tilt/2)*Math.sin(roll/2),
    Math.sin(tilt/2)*Math.sin(roll/2),Math.cos(tilt/2)*Math.cos(roll/2)];
  const angle=tilt-Math.PI/2;
  const lensQuat:Q=[Math.sin(angle/2),0,0,Math.cos(angle/2)];
  const blocks:{color:number;pos:V;scale:V;quat:Q}[]=[];
  const bone=(color:number,a:V,b:V,w:number,h:number)=>{
    const d=diff(b,a);
    blocks.push({color,pos:mix(a,b,.5),scale:[w,h,Math.hypot(...d)+.004],quat:face(d)});
  };

  // The support hand follows the lower rim. The thumb stays outside the clear aperture.
  if (player) for(const side of [-1,1]){
    const main=side===1;
    const out:V=main?handle:add([-.79,0,0],vertical,-.613);
    const tangent=main?add([-Math.cos(roll),0,0],vertical,-Math.sin(roll)):add([-.613,0,0],vertical,.79);
    const reach=main?grip:k(.38,.93)*(1-k(release,release+.5));
    const target=add(center,out,(main ? .144 : .067)*unit);
    const hold=mix([side*.43,.053,.93],target,reach);
    const at=(x:number,y:number,z:number)=>add(add(add(hold,out,x),tangent,y),normal,z);
    const wrist=at(.095,main?-.01:-.036,.046);
    const cuff=mix([side*.6,.115,1.11],[side*.66,.133,.48],settle);
    bone(0x302426,mix(wrist,cuff,.48),cuff,.15,.142);
    bone(0x58423b,mix(wrist,cuff,.39),mix(wrist,cuff,.51),.158,.143);
    bone(0xbc754e,wrist,mix(wrist,cuff,.42),.114,.098);
    bone(0xcf8456,wrist,at(.04,0,-.015),.106,.079);
    bone(0xbc754e,at(.065,0,-.01),at(.009,.005,-.051),.123,.068);
    for(let i=0;i<4;i++){
      const u=(i-1.5)*.028;
      const x=main?u:.019;
      const y=main?-.022:u;
      const a=at(x+.026,y,-.058);
      const b=at(x,y-(main ? .038 : 0),-.032);
      const c=at(x-(main?0:.014),y-(main ? .032 : 0),.006+.009*reach);
      bone(0xd78c5c,a,b,.028,.031);
      bone(0xf2ab75,b,c,.026,.028);
    }
    const joint=at(.031,.05,.041),pad=at(main?-.04:-.01,.008,.049);
    bone(0xe29b66,at(.079,.028,.019),joint,.048,.049);
    bone(0xf0af79,joint,pad,.041,.037);
    bone(0xf8cca2,add(mix(joint,pad,.55),normal,.018),add(pad,normal,.018),.022,.006);
  }
  return {tool,toolQuat,scale,center,lensQuat,blocks,focus,shade,reading,settle};
}
