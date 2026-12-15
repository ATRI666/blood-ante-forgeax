type V=[number,number,number];
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;
const ease=(t:number,a:number,b:number)=>{
  const u=Math.min(1,Math.max(0,(t-a)/(b-a)));
  return u*u*u*(10+u*(6*u-15));
};
const blend=(a:V,b:V,t:number):V=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)];
export const readingSeconds=4.8;
export const burrows={menu:-3,walk:-5.4,lip:1.14,back:1.31};
export const paperEdge=-.098;

// Coordinates in the sheet's local frame. The hand slides onto the edge
// before the thumb closes. Only the sleeve needs the world-space wrist.
function paperWrist(center:V,grip:V,pitch:number,yaw:number,roll:number):V{
  const x=grip[0]-.049,y=grip[1]-.072,z=grip[2]+.012;
  const u=x*Math.cos(roll)-y*Math.sin(roll),v=x*Math.sin(roll)+y*Math.cos(roll);
  const depth=v*Math.sin(pitch)+z*Math.cos(pitch);
  return [center[0]+u*Math.cos(yaw)+depth*Math.sin(yaw),
    center[1]+v*Math.cos(pitch)-z*Math.sin(pitch),
    center[2]+depth*Math.cos(yaw)-u*Math.sin(yaw)];
}

function crossing(t:number,walk:boolean,dir:number){
  if(t<0||t>2.42)return null;
  const emerge=ease(t,0,.62),dash=ease(t,.78,2.42);
  const x=dir*lerp(lerp(-1.62,-.84,emerge),1.84,dash);
  const duck=ease(Math.abs(x),.76,burrows.lip);
  const cycle=t*19, move=Math.sin(Math.PI*emerge)+Math.sin(Math.PI*dash);
  const pos:V=[x,.006,(walk?burrows.walk:burrows.menu)+.05*Math.sin(cycle*.26)*(1-duck)];
  return {pos,cycle,move,dir,duck,age:t};
}

// The opening and the original walk share a camera. Blend view directions
// instead of changing the target depth abruptly when the gaze leaves the page.
export function entryFrame(phase:string,t:number,elapsed:number,reduce:boolean,
    original:V,aim:V,idleClock:number,originalRoll:number,arrival?:number){
  if(!['ready','contract','walk'].includes(phase))return null;
  const walk=phase==='walk',time=phase==='ready'?0:walk?readingSeconds:t;
  const ramp=(a:number,b:number)=>ease(time,a,b);
  const lean=ramp(.22,1.66),pinch=ramp(.41,1.69),close=ramp(1.56,1.85);
  const draw=ramp(1.86,2.99),release=ramp(3.43,4.52),lift=ramp(3.25,4.8);
  const idle=idleClock%9.4-1.6;
  const pass=Math.floor(idleClock/9.4);
  // Finish any visible crossing on Start, but don't spawn a new rat mid-read.
  const rat=reduce||phase==='contract'&&idle<time?null:walk?crossing(t-2.54,true,1):crossing(idle,false,pass%2?-1:1);
  const follow=walk&&!reduce?ease(t,2.47,3.8)*(1-ease(t,4.2,5.94)):0;
  const strength=reduce?.25:1;
  const settle=phase==='ready'?(arrival===undefined?ease(idleClock,0,.8):0):1;
  const breath=reduce?0:Math.sin(elapsed*2.1)*.006*settle;
  const eye:V=walk?original:[
    (.655+.226*lean-.129*draw)*(1-lift),
    1.6+breath-.038*lean+.038*draw-.028*draw*(1-lift),
    (-.204*lean+.036*draw)*(1-lift)
  ];
  const wall:V=[1.257,1.5,-.711];
  const center=blend(wall,[.852,1.334+breath,-.586],draw);
  center[1]-=.41*release;
  center[0]-=.36*release;
  center[2]+=.28*release;
  const yaw=lerp(-Math.PI/2,-.25,draw),pitch=-.54*draw+.26*release;
  const roll=.022+.049*draw+.15*release+(1-close)*.015*Math.sin(elapsed*3)*settle;
  const grip:V=[paperEdge-.37*(1-pinch),-.066-.57*(1-pinch)+.047*Math.sin(Math.PI*pinch),
    .68*(1-ramp(.41,1.38))];
  const wrist=paperWrist(center,grip,pitch,yaw,roll);
  const paper=walk||time>=4.37?null:{center,pitch,yaw,roll,grip,wrist,close};
  const hand=time>.4&&!!paper;
  const focus=ramp(1.72,3.13);
  let azimuth=(.496+.188*lean-.46*focus)*(1-lift);
  let down=(.158+.047*lean+.326*focus*strength)*(1-lift)+.007*lift;
  const approaching=phase==='ready' && arrival!==undefined;
  let entryLight=0;
  if(approaching){
    // One lens from the street at +Z through the sill at 2.4 to the menu at 0.
    const p=Math.min(1,Math.max(0,(arrival+.10)/2.97));
    const slide=.5-.5*Math.cos(Math.PI*p), through=ease(arrival,1.72,2.94);
    eye[0]=lerp(-1.45,.655,slide)+.27*Math.sin(slide*Math.PI);
    eye[1]=lerp(1.44,1.6+breath,slide)+.037*Math.sin(2*Math.PI*slide);
    eye[2]=5.52*(1-slide);
    azimuth=lerp(.30-.238*ease(arrival,.34,1.64),.496,through);
    down=lerp(.052+.04*Math.sin(Math.PI*slide),.158,through);
    entryLight=2.58*(1-ease(arrival,1.72,2.67));
  }
  if(walk){
    const sway=reduce?0:ease(t,0,1.61)*(1-follow*.95);
    azimuth=Math.atan2(aim[0]-eye[0],eye[2]-aim[2])*sway+follow*(-.168+.334*ease(t,3.25,4.88));
    down=lerp(.007,Math.atan2(eye[1]-aim[1],eye[2]-aim[2]),sway)+.497*follow;
  }
  const target:V=[eye[0]+Math.sin(azimuth)*Math.cos(down),eye[1]-Math.sin(down),eye[2]-Math.cos(azimuth)*Math.cos(down)];
  return {eye,target,approaching,entryLight,roll:walk?originalRoll*(1-.82*follow)*strength:0,rat,hand,paper,
    audiblePass:walk||pass%3===0,
    warmth:1-ease(time,3.62,4.8),follow};
}
export type EntryFrame=NonNullable<ReturnType<typeof entryFrame>>;
