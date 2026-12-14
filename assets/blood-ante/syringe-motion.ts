// Table-local metres. The same clock drives the glass, the fingers and sound cues.
type V = readonly [number, number, number];
type Q = readonly [number, number, number, number];
export type SyringeBlock = { color: number; pos: V; scale: V; quat: Q };
export const syringeTiming = { start: .73, contact: 1.46, commit: 2.86, release: 3.29, end: 4 };
export const syringeFocus: V = [0, .338, .074];
export const syringeCamera = { distance: 1.18, fov: 33 };
export const syringeCues = [
  [.72, 'cap'], [1.13, 'tap'], [syringeTiming.contact, 'flinch'],
  [1.84, 'press'], [syringeTiming.commit, 'relief'], [3.68, 'clatter'],
] as const;
export type SyringeCue = typeof syringeCues[number][1];

const add = (a: V, b: V, s = 1): V => [a[0]+b[0]*s, a[1]+b[1]*s, a[2]+b[2]*s];
const sub = (a: V, b: V) => add(a,b,-1);
const mix = (a: V, b: V, k: number) => add(a,sub(b,a),k);
const unit = (a: V): V => {
  const n = Math.hypot(...a) || 1;
  return [a[0]/n,a[1]/n,a[2]/n];
};
const cross = (a: V,b: V): V => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const up: V = [0,1,0];
const linear = (t: number,a: number,b: number) => Math.max(0,Math.min(1,(t-a)/(b-a)));
function smooth(t: number,a: number,b: number) {
  const k = linear(t,a,b);
  return k*k*(3-2*k);
}
// Rotate local Z to a direction, keeping the width axis horizontal.
function aim(d: V): Q {
  const y = Math.atan2(d[0],d[2])/2;
  const x = -Math.atan2(d[1],Math.hypot(d[0],d[2]))/2;
  return [Math.sin(x)*Math.cos(y), Math.cos(x)*Math.sin(y), -Math.sin(x)*Math.sin(y), Math.cos(x)*Math.cos(y)];
}

export function syringeFrame(t: number, from: V, reduced = false) {
  const k = (a:number,b:number) => smooth(t,a,b);
  const pulse = (a:number,b:number,c:number) => k(a,b)*(1-k(b,c));
  const lift = k(.24,.73), roll = k(.22,.69)*(1-k(3.21,3.96));
  const pinch = pulse(.53,.71,.99);
  const touch = k(1.36,1.52)*(1-k(2.88,3.11));
  const recoil = pulse(1.45,1.535,1.84);
  const tense = .16*roll + .31*pinch + .84*k(1.44,1.58)*(1-k(2.86,3.39));
  const push = .18*k(1.72,2.04) + .82*k(2.01,syringeTiming.commit);
  const tremor = reduced ? 0 : .003*Math.sin(35*t)*pulse(.91,1.25,1.47);
  const release = k(3.29,3.69);
  const catchCap = mix([-.291,.279,.054],[-.352,.288,.04],k(.68,.85));
  const wrist = add(mix([-.43,.04,.93],mix(catchCap,[.032,.235,.075],k(.87,1.28)),roll),
    [0,-.021*recoil+.012*tense,.017*recoil]);
  const forward = unit(mix([.12,0,-1],[.99,.025+.065*tense-.17*k(.9,1.31),.09+.23*k(.9,1.31)],roll));
  const arm = unit(mix([.3,-.08,-1],[.985,.15,-.17],roll));
  const site = add(add(wrist,arm,-.179),up,.057);
  const angle = .56 + .4*k(1.1,1.44) - .21*k(2.9,3.18) + .028*recoil;
  const axis = unit(mix(mix([0,0,1],[Math.cos(angle),Math.sin(angle),-.14],lift),[.89,0,-.46],release));
  // item_syringe.glb is 0.2835 long, centred at z = -0.06925 before scaling.
  const size = .5 - .191*k(.26,.74);
  const scale = size/.2835;
  const tip = add(site, [tremor,.053*(1-touch)-.009*touch+.093*k(2.9,3.27),0]);
  const hover: V = [-.16,.352+.042*pulse(.78,.986,1.26),.039];
  const picked = mix(hover,tip,k(.99,1.33));
  const held = add(picked,axis,size/2);
  const center = mix(mix(add(from,up,.01725*scale),held,lift),[.277,.022,-.037],release);
  const bounce = pulse(3.69,3.735,3.83)*.024 + pulse(3.83,3.86,3.93)*.008;
  const barrel = add(center,up,.071*Math.sin(release*Math.PI)+bounce);
  const seam = add(barrel,axis,-size/2);
  const q = aim(axis);
  const top = unit(cross(axis,unit(cross(up,axis))));
  const tool = add(barrel,top,-.01725*scale);
  const atZ = (z:number) => add(barrel,axis,(z+.06925)*scale);
  const stopZ = -.01395 - .116*push;
  const front = -.139;
  const rear = stopZ-.004;
  const shaftLength = .142;
  const piston = atZ(stopZ+.004+shaftLength);
  const grasp = atZ(.002);
  const capFall = linear(t,.82,1.13);
  const capSlip = k(.67,.83);
  const capPos = mix(add(seam,axis,.018-.076*capSlip),[-.365,.016,-.22],capFall);
  const cap = add(capPos,up,.098*Math.sin(Math.PI*capFall)+.028*pulse(1.13,1.2,1.31)+.009*pulse(1.31,1.35,1.42));
  const capDir = unit(mix(axis,[.46,0,.89],k(.84,1.31)));
  const blocks: SyringeBlock[] = [];
  const bone = (color:number,a:V,b:V,w:number,h:number) => {
    const d = sub(b,a);
    blocks.push({color,pos:mix(a,b,.5),scale:[w,h,Math.hypot(...d)+.004],quat:aim(d)});
  };

  // Corridor palette. Paired phalanges curl around a rotating, palm-up wrist.
  const side = unit(cross(up,forward));
  const normal = unit(cross(forward,side));
  const basis = (f:number,s:number,n:number) => add(add(add(wrist,forward,f),side,s),normal,n);
  const back = (dist:number) => add(wrist,arm,-dist);
  bone(0x995d42,back(.44),back(.14),.13,.119);
  bone(0xbc754e,back(.226),back(.046),.114,.11);
  bone(0x9b6042,back(.306),back(.285),.136,.125);
  bone(0xdf9965,basis(.039,-.009,.018),basis(.088,-.009,.018),.088,.026);
  bone(0xcf8456,back(.087),basis(.029,0,0),.098,.084);
  bone(0x2a2325,back(.89),back(.322),.173,.16);
  bone(0x473536,back(.363),back(.315),.181,.168);
  bone(0x735041,back(.335),back(.327),.184,.17);
  bone(0xbc754e,basis(-.02,0,-.008),basis(.105,0,-.008),.127,.064);
  bone(0xd78c5c,basis(.004,.018,.015),basis(.094,.018,.015),.094,.036);
  for (let i=0;i<4;i++) {
    const bend = .08+.18*roll+(.99+.06*i)*tense;
    const len = [.105,.114,.102,.082][i]!;
    let p = basis(.089,(1.5-i)*.031,0);
    for (let j=0;j<3;j++) {
      const a = bend*[.79,1.66,2.29][j]!;
      const end = add(p,add(add([0,0,0],forward,Math.cos(a)),normal,Math.sin(a)),len*[.45,.32,.23][j]!);
      bone([0xcf8456,0xdf9965,0xf2ab75][j]!,p,end,.028-j*.001,.032-j*.003);
      p=end;
    }
  }
  const thumb = basis(.074,.085-.04*tense,.049+.012*tense);
  bone(0xe29b66,basis(.013,.046,.008),thumb,.046,.045);
  bone(0xf0af79,thumb,basis(.117,.085-.076*tense,.064+.012*tense),.035,.039);

  // The right index and middle fingers cradle the flange. The thumb follows
  // the plunger independently while the wrist stays braced behind the glass.
  const grip = k(.205,.31)*(1-k(3.25,3.38));
  const restR:V = [.43,.046,.93];
  const hand = mix(mix(restR,grasp,k(0,.25)),[.305,.278,.10],k(3.31,3.56));
  const anchor = mix(hand,restR,k(3.61,3.98));
  const right = (x:number,y:number,z:number) => add(anchor,[x,y,z]);
  const palm = right(.124,-.008,-.046);
  const rightWrist = right(.195,-.054,.029);
  // The sleeve trails back to the near edge even when picking from the far slot.
  const elbow = mix([.77,.12,1.12],right(.613,-.177,.54),lift*(1-k(3.6,3.99)));
  bone(0x302426,mix(rightWrist,elbow,.27),elbow,.158,.15);
  bone(0x554042,mix(rightWrist,elbow,.23),mix(rightWrist,elbow,.3),.169,.16);
  bone(0xbc754e,mix(rightWrist,elbow,.26),rightWrist,.112,.103);
  bone(0xcf8456,rightWrist,palm,.114,.087);
  bone(0xd78c5c,palm,right(.036,.005,-.048),.076,.113);
  for (let i=0;i<4;i++) {
    const a = right(.064+.017*i,.051-.033*i,-.046);
    const b = right(-.027+.021*i,.027-.026*i,-.028);
    const c = right(-.024+.024*i+.037*(1-grip),.017-.027*i,.021);
    const d = right(.009+.024*i+.023*(1-grip),.005-.027*i,.027);
    bone(0xcf8456,a,b,.029,.031);
    bone(0xe29b66,b,c,.028,.031);
    bone(0xf2ab75,c,d,.026,.028);
  }
  const pad = mix(right(.04,.091,.045),add(piston,axis,.014),grip);
  const joint = add(mix(palm,pad,.52),[.019,.034,.046]);
  bone(0xe29b66,right(.136,.022,-.012),joint,.046,.047);
  bone(0xf0af79,joint,pad,.039,.041);
  bone(0xf8cca2,add(mix(joint,pad,.52),[0,.007,.019]),add(pad,[0,.008,.019]),.022,.004);
  // Fine etched scale marks sit on the side of the barrel facing the player.
  const frontEdge = unit(cross(axis,top));
  for (let i=0;i<7;i++) {
    const mark = add(atZ(-.132+i*.016),frontEdge,.01135*scale);
    bone(0x524939,add(mark,top,-.007*scale),add(mark,top,(i%3 ? -.004 : .002)*scale),.0017,.0017);
  }
  return { blocks, tool, q, axis, piston, cap, capDir, site, seam, push, stopZ,
    shaftLength, liquidZ:(front+rear)/2, liquidScale:(rear-front)/.1116, size };
}
