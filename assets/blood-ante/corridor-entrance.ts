import type { AssetRegistry } from '@forgeax/engine/assets-runtime';
import { Materials } from '@forgeax/engine/render';
import { createPlaneGeometry } from '@forgeax/engine/geometry';
import { paintedTexture } from './table-buttons.ts';
import type { propKit } from './table-props.ts';
import type { EntityHandle } from '@forgeax/engine/ecs';
import { createMergedBoxesGeometry, type StaticBoxPart } from './table-voxel.ts';
import { linearColor } from './table-layout.ts';

type V=[number,number,number];
type Box=(parent:EntityHandle,color:number,pos:V,scale:V)=>EntityHandle;

// The existing walnut floor ends at z=2. Keep the entire added set outside it.
export function entrance(kit:ReturnType<typeof propKit>,assets:AssetRegistry,root:EntityHandle,_box:Box) {
  const stone=0x443335,iron=0x231c20,rust=0x57291e,edge=0x946247;
  // 按颜色合批所有静态入口与门体方块（~115 DC -> ~16 DC），零视觉损失。
  const rootGroups = new Map<number, StaticBoxPart[]>();
  const doorGroups = new Map<number, StaticBoxPart[]>();
  const pushPart = (map: Map<number, StaticBoxPart[]>, color: number, pos: V, size: V) => {
    let list = map.get(color);
    if (!list) { list = []; map.set(color, list); }
    list.push({ pos, size });
  };
  const part=(color:number,x:number,y:number,z:number,w:number,h:number,d:number)=>{
    pushPart(rootGroups,color,[x,y,z],[w,h,d]);
  };
  const doorPart=(color:number,pos:V,size:V)=>pushPart(doorGroups,color,pos,size);
  const bricks=paintedTexture(assets,512,512,c=>{
    let r=371;
    const random=()=> (r=r*16807%2147483647)/2147483647;
    c.fillStyle='#30272a';c.fillRect(0,0,512,512);
    for(let j=0;j<24;j++)for(let i=-1;i<12;i++){
      const x=(i+j%2*.5)*43,y=Math.floor(j*512/24);
      c.fillStyle=['#694038','#533633','#834a3c','#502e29','#6b3a30','#543834'][Math.floor(random()*6)]!;
      c.fillRect(x,y,41,19);c.fillStyle='#c58e6b55';c.fillRect(x,y,40,1);
      c.fillStyle='#25181b95';c.fillRect(x,y+17,41,2);
      for(let n=0;n<13;n++){
        c.fillStyle=random()<.7?'#1b13242b':'#ffb08324';
        c.fillRect(x+random()*38,y+random()*17,random()*6,random()*3);
      }
    }
    for(let i=0;i<70;i++){
      c.fillStyle='#090e191a';c.fillRect(random()*508,0,random()*14,random()*350);
    }
    const g=c.createLinearGradient(0,0,0,512);g.addColorStop(0,'#11090a55');g.addColorStop(.48,'#20111b00');g.addColorStop(1,'#130e18bd');
    c.fillStyle=g;c.fillRect(0,0,512,512);
  });
  const face=kit.mesh(createPlaneGeometry(4.6,4.6).unwrap());
  const brickMat=kit.material(Materials.standard({baseColor:[1,1,1,1],baseColorTexture:bricks,
    emissive:[.62,.7,1],emissiveTexture:bricks,emissiveIntensity:.32,roughness:1,metallic:0}));
  // Two deep jambs, recessed trim and an unobstructed opening into the live hall.
  for(const s of [-1,1]){
    part(iron,s*3.22,2.2,2.13,4.6,4.6,.34);
    kit.spawn(root,face,brickMat,{pos:[s*3.22,2.2,2.305]});
    part(iron,s*.917,1.29,2.17,.16,2.62,.52);
    part(rust,s*1.004,1.27,2.385,.165,2.55,.16);
    part(edge,s*.948,1.27,2.47,.031,2.52,.035);
    part(0x754534,s*.849,1.24,2.397,.043,2.5,.068);
    part(0x231719,s*.95,.2,2.43,.26,.4,.21);
    for(const y of [.36,1.3,2.22]){
      part(iron,s*.916,y,2.49,.123,.16,.042);
      part(edge,s*.916,y,2.518,.044,.044,.023);
    }
    part(iron,s*3.28,.16,2.35,4.42,.32,.105);
    part(stone,s*3.28,.33,2.404,4.42,.045,.08);
  }
  part(0x291d1d,0,3.61,2.15,2,2.28,.48);
  part(rust,0,2.57,2.38,2.28,.17,.23);
  part(edge,0,2.5,2.505,2.28,.03,.026);
  part(iron,0,2.695,2.401,2.4,.09,.34);
  // The heavy door is already open, folded back against the outer brickwork.
  const door=kit.group(root,{pos:[.92,0,2.55],quat:[0,-Math.sin(.2),0,Math.cos(.2)]});
  doorPart(0x3d2823,[.74,1.219,0],[1.47,2.417,.085]);
  for(const y of [.635,1.8]){
    doorPart(iron,[.74,y,.052],[1.22,1.04,.034]);
    doorPart(0x512d22,[.74,y,.075],[1.135,.953,.04]);
    for(let i=0;i<7;i++)doorPart(0x40261f,[.28+i*.153,y,.098],[.013,.92,.012]);
  }
  doorPart(edge,[1.33,1.135,.145],[.09,.125,.125]);
  for(const x of [-2.44,-2.23,3.45]){
    part(iron,x,2.1,2.405,.126,4.2,.15);
    part(0x6d392d,x+.019,2.1,2.487,.069,4.2,.025);
    for(const y of [.42,1.33,2.35,3.32])part(0x362528,x,y,2.428,.18,.095,.22);
  }
  // Low slate doorstep, worn copper nosing, paving stones outside.
  part(0x18161d,0,-.208,4.71,12,.11,5.52);
  for(let j=0;j<5;j++)for(let i=-5;i<5;i++)
    part([0x403637,0x332d34,0x343439][(i+j*4+8)%3]!,i*1.1+(j%2)*.55,-.134,3.16+j*.78,1.087,.09,.767);
  part(stone,0,-.06,2.41,2.23,.118,.82);
  part(edge,0,.004,2.38,1.74,.016,.09);
  part(0x191016,0,-.028,2.809,2.19,.055,.04);
  const plate=paintedTexture(assets,160,192,c=>{
    c.fillStyle='#271917';c.fillRect(0,0,160,192);
    c.strokeStyle='#af8056';c.lineWidth=5;c.strokeRect(5,5,150,182);
    c.fillStyle='#e9ba79';c.font='bold 99px Georgia,serif';c.fillText('B1',16,113);
    c.beginPath();c.moveTo(51,138);c.lineTo(109,138);c.lineTo(80,168);c.fill();
    for(const x of [12,143])for(const y of [12,175])c.fillRect(x,y,6,6);
  });
  part(iron,-1.53,1.565,2.346,.624,.747,.08);
  kit.spawn(root,kit.mesh(createPlaneGeometry(.584,.7).unwrap()),kit.material(Materials.standard({
    baseColor:[1,.96,.87,1],baseColorTexture:plate,emissive:[1,.86,.66],emissiveTexture:plate,emissiveIntensity:.86,roughness:1,metallic:0,
  })),{pos:[-1.53,1.565,2.391]});
  part(iron,0,2.76,2.61,.083,.2,.43);
  part(iron,0,2.685,2.784,.581,.091,.253);
  part(0xffc683,0,2.617,2.778,.478,.058,.174);
  const matCache = new Map<number, ReturnType<typeof kit.material>>();
  const finishFor = (color: number) => {
    let mat = matCache.get(color);
    if (!mat) {
      mat = kit.material(Materials.standard({ baseColor: [...linearColor(color), 1], metallic: 0, roughness: 1 }));
      matCache.set(color, mat);
    }
    return mat;
  };
  for (const [color, parts] of rootGroups) {
    kit.spawn(root, kit.mesh(createMergedBoxesGeometry(parts).unwrap()), finishFor(color), {});
  }
  for (const [color, parts] of doorGroups) {
    kit.spawn(door, kit.mesh(createMergedBoxesGeometry(parts).unwrap()), finishFor(color), {});
  }
  return ()=>{assets.release(plate).unwrap();assets.release(bricks).unwrap()};
}
