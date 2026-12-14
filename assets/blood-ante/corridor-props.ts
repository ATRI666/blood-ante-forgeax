import type { AssetRegistry } from '@forgeax/engine/assets-runtime';
import type { EntityHandle, World } from '@forgeax/engine/ecs';
import { quat } from '@forgeax/engine/math';
import { Materials, PointLight, Visibility, VisibilityStateValue } from '@forgeax/engine/render';
import { Transform } from '@forgeax/engine/scene';
import { createBoxGeometry, createPlaneGeometry } from '@forgeax/engine/geometry';
import { paintedTexture } from './table-buttons.ts';
import { propKit } from './table-props.ts';
import { linearColor } from './table-layout.ts';
import { burrows, type EntryFrame } from './corridor-gaze.ts';

type V = [number, number, number];
function rotation(pitch=0,yaw=0,roll=0) {
  const q = quat.fromEuler(quat.create(),pitch,yaw,roll,'YXZ');
  return [q[0]!,q[1]!,q[2]!,q[3]!] as const;
}

export function corridorProps(world:World,assets:AssetRegistry,parent:EntityHandle){
  const kit=propKit(world,assets);
  const cube=kit.mesh(createBoxGeometry(1,1,1).unwrap());
  const colors=new Map<number,ReturnType<typeof kit.material>>();
  function block(root:EntityHandle, color:number, pos:V, scale:V, q=rotation()){
    let m=colors.get(color);
    if(!m){
      m=kit.material(Materials.standard({baseColor:[...linearColor(color),1],metallic:0,roughness:.89,
        emissive:linearColor(color),emissiveIntensity:.31}));
      colors.set(color,m);
    }
    return kit.spawn(root,cube,m,{pos,scale,quat:q});
  }
  function show(h:EntityHandle,on:boolean){
    world.set(h,Visibility,{state:on?VisibilityStateValue.inherited:VisibilityStateValue.hidden}).unwrap();
  }
  const sheet=kit.group(parent,{},true);
  const hand=kit.group(sheet,{},true);
  const arm=kit.group(parent,{},true);
  const light=kit.light(parent,[.68,1.93,-.62],0xffcc92,1.08,1.86);
  const floorPool=kit.light(parent,[.39,.97,-3.22],0xffb875,1.35,2.1);
  const map=paintedTexture(assets,384,576,c=>{
    let seed=73;
    const random=()=> (seed=seed*16807%2147483647)/2147483647;
    const g=c.createLinearGradient(0,0,320,576);
    g.addColorStop(0,'#e3bd7e');g.addColorStop(.58,'#f4d39a');g.addColorStop(1,'#c19862');
    c.fillStyle=g;c.fillRect(0,0,384,576);
    for(let i=0;i<4200;i++){
      c.fillStyle='rgba(75,35,10,'+random()*.23+')';
      c.fillRect(random()*384,random()*576,random()*8,random()*4);
    }
    c.strokeStyle='#7d4928';c.lineWidth=3;c.strokeRect(16,16,387,544);c.strokeRect(24,24,380,528);
    c.fillStyle='#421c11';c.font='bold 66px SimSun, serif';c.fillText('血 契',103,111);c.fillRect(46,132,338,4);
    for(let row=0;row<12;row++)for(let col=0;col<11;col++){
      if(random()<.12)continue;
      for(let j=0;j<6;j++)c.fillRect(52+col*29+random()*11,160+row*24+random()*12,3+random()*9,2+random()*3);
    }
    c.fillStyle=c.strokeStyle='#af1d12';
    for(const radius of [97,84]){c.beginPath();c.lineWidth=radius===97?10:4;c.arc(377,437,radius,0,Math.PI*2);c.stroke()}
    c.font='bold 78px SimSun,serif';c.fillText('印',312,464);
    for(let i=0;i<64;i++)c.fillRect(249+random()*134,340+random()*177,random()*6,random()*7);
  });
  const ink=kit.material(Materials.standard({baseColor:[.78,.74,.66,1],baseColorTexture:map,
    metallic:0,roughness:1,emissive:[1,.9,.76],emissiveTexture:map,emissiveIntensity:.53}));
  kit.spawn(sheet,kit.mesh(createPlaneGeometry(.196,.286).unwrap()),ink,{pos:[0,0,.001]});
  block(sheet,0x956039,[0,0,-.002],[.195,.285,.003]);
  for(let i=0;i<26;i++){
    const w=.003+.005*Math.sin(i*9.24)**2;
    block(sheet,0xd5ab71,[.097+w/2,.1375-i*.011,0],[w,.011,.002]);
  }
  // The left edge of the paper splits the grip. The four fingers sit
  // behind its backing (-3.5 mm), the thumb pad rests on the ink (+1 mm).
  block(hand,0xbc754e,[-.039,-.035,.001],[.064,.088,.043],rotation(0,0,-.17));
  block(hand,0xd78c5c,[-.025,-.019,.011],[.04,.064,.029]);
  for(let i=0;i<4;i++){
    const y=.025-.019*i,tip=[.044,.05,.038,.019][i]!;
    block(hand,0xcf8456,[-.031,y-.005,-.014],[.054,.018,.022],rotation(0,0,.21));
    block(hand,0xdf9965,[(tip-.012)/2,y,-.014],[tip+.012,.018,.021]);
    block(hand,0xf2ab75,[tip,y,-.013],[.017,.016,.019]);
  }
  const thumb=kit.group(hand,{pos:[-.024,-.027,.014]});
  block(thumb,0xe29b66,[.016,.016,.003],[.029,.056,.028],rotation(0,0,-.78));
  block(thumb,0xf0af79,[.044,.039,0],[.043,.027,.026],rotation(0,0,.51));
  block(thumb,0xf8cca2,[.052,.043,.013],[.018,.016,.003],rotation(0,0,.51));
  block(arm,0x573021,[0,0,.5],[.126,.129,1]);
  block(arm,0x80472b,[0,.05,.52],[.115,.034,.93]);
  block(arm,0x3c2119,[0,0,.068],[.14,.137,.14]);
  block(arm,0x996243,[0,.058,.103],[.126,.028,.034]);
  // The missing pieces are cut directly out of both Dado meshes in the GLB.
  // Keep the occluder behind the board; only splinters lie on the floor.
  for(const z of [burrows.menu,burrows.walk])for(const side of [-1,1]){
    const sign=z===burrows.menu?side:-side;
    block(parent,0x040201,[side*(burrows.back+.021),.118,z],[.042,.236,.48]);
    block(parent,0x0b0603,[side*1.257,.003,z],[.14,.005,.318]);
    block(parent,0x915c35,[side*1.166,.011,z-.15*sign],[.071,.013,.017],rotation(0,sign*.55));
    block(parent,0x724324,[side*1.108,.008,z+.117*sign],[.041,.009,.022],rotation(0,-sign*.42));
    block(parent,0x774627,[side*1.215,.127,z+.14*sign],[.032,.037,.011],rotation(.24*sign));
  }
  // A soft pool of dusty light just inside the open doorway, behind the figure.
  const haze=paintedTexture(assets,192,384,c=>{
    const g=c.createRadialGradient(94,149,9,94,149,224);
    g.addColorStop(0,'#e2b78a');g.addColorStop(.38,'#a57754');
    g.addColorStop(.74,'#4e3428');g.addColorStop(1,'#0c0907');
    c.fillStyle=g;c.fillRect(0,0,192,384);
    for(let i=0;i<24;i++){
      c.fillStyle='rgba(22,12,9,'+(.03+.09*Math.sin(i*4.77)**2)+')';
      c.fillRect(i*8,0,8,384);
    }
  });
  const afterglow=kit.material(Materials.standard({baseColor:[.33,.29,.26,1],baseColorTexture:haze,
    metallic:0,roughness:1,emissive:[1,.94,.87],emissiveTexture:haze,emissiveIntensity:.48}));
  const doorway=kit.group(parent,{pos:[-.85,1.08,-13.81]},true);
  kit.spawn(doorway,kit.mesh(createPlaneGeometry(.94,2.16).unwrap()),afterglow,{});
  let lastGlow=0;
  const rat=kit.group(parent,{},true);
  const fur=0x917463, ear=0xc28272;
  const torso=kit.group(rat,{});
  block(torso,fur,[0,.081,0],[.215,.105,.112]);
  block(torso,0xae9076,[-.025,.138,0],[.139,.035,.096]);
  block(torso,0x705543,[-.108,.066,0],[.058,.064,.082]);
  const head=kit.group(torso,{pos:[.117,.089,0]});
  block(head,0xa88973,[0,0,0],[.093,.082,.086]);
  block(head,0xae8674,[.065,-.013,0],[.058,.048,.057]);
  block(head,0x241e1b,[.101,-.008,0],[.019,.02,.021]);
  const legs:EntityHandle[]=[];
  for(const s of [-1,1]){
    block(head,ear,[-.014,.042,.036*s],[.041,.051,.022]);
    block(head,0x0d0a08,[.033,.011,s*.044],[.019,.019,.012]);
    block(head,0xffdca2,[.038,.016,s*.051],[.007,.007,.004]);
    for(const k of [-1,1]){
      const foot=kit.group(rat,{pos:[k*.08,.05,s*.041]});legs.push(foot);
      block(foot,fur,[0,-.021,0],[.024,.047,.022]);
      block(foot,ear,[.013,-.04,0],[.055,.016,.02]);
    }
  }
  const tail:EntityHandle[]=[];
  for(let j=0;j<10;j++){
    const seg=kit.group(tail.at(-1)??rat,{pos:j?[-.03,0,0]:[-.118,.038,0]});tail.push(seg);
    block(seg,ear,[-.015,0,0],[.032,.018-j*.0013,.018-j*.0013]);
  }
  block(rat,0x100b08,[0,.004,0],[.283,.003,.121]);
  let asleep=false;
  return {
    update(f:EntryFrame|null,glow:number){
      if(glow!==lastGlow){
        show(doorway,glow>0);
        assets.update(afterglow,{values:{emissiveIntensity:.05+glow*.78}}).unwrap();
        lastGlow=glow;
      }
      if(!f&&asleep)return;
      asleep=!f;
      show(sheet,!!f?.paper);show(hand,!!f?.hand);show(arm,!!f?.hand);show(rat,!!f?.rat);
      world.set(floorPool,PointLight,{intensity:1.35*(f?.warmth??0)}).unwrap();
      world.set(light,PointLight,{intensity:1.08*(f?.warmth??0)}).unwrap();
      if(!f)return;
      if(f.paper){
        const {center,pitch,yaw,roll,grip,wrist,close}=f.paper;
        world.set(sheet,Transform,{pos:center,quat:rotation(pitch,yaw,roll)}).unwrap();
        if(f.hand){
          world.set(hand,Transform,{pos:grip}).unwrap();
          world.set(thumb,Transform,{quat:rotation(.32*(1-close),-.44*(1-close),.16*(1-close))}).unwrap();
          const elbow:V=[f.eye[0]-.21,f.eye[1]-.54,f.eye[2]+.041];
          const dx=elbow[0]-wrist[0],dy=elbow[1]-wrist[1],dz=elbow[2]-wrist[2];
          const length=Math.hypot(dx,dy,dz);
          world.set(arm,Transform,{pos:wrist,scale:[1,1,length],quat:rotation(-Math.asin(dy/length),Math.atan2(dx,dz))}).unwrap();
        }
      }
      if(f.rat){
        const {pos,cycle,move,dir,duck}=f.rat;
        world.set(rat,Transform,{pos,quat:rotation(0,dir>0?0:Math.PI),scale:[1.15,1.15-.25*duck,1.15]}).unwrap();
        world.set(torso,Transform,{pos:[0,.015*move*Math.abs(Math.sin(cycle)),0],quat:rotation(0,0,.09*move*Math.cos(cycle))}).unwrap();
        world.set(head,Transform,{quat:rotation(0,.27*Math.sin(cycle*.61)*(1-duck),.09*Math.sin(cycle)-.17*duck)}).unwrap();
        legs.forEach((leg,i)=>world.set(leg,Transform,{quat:rotation(0,0,(i===1||i===2?1:-1)*.84*move*Math.sin(cycle))}).unwrap());
        tail.forEach((seg,i)=>world.set(seg,Transform,{quat:rotation(0,(.18*Math.sin(cycle*.34-i*.53)+.045)*(1-duck),i===0?.37:i<=4?-.092:0)}).unwrap());
      }
    },
    dispose(){kit.dispose();assets.release(map).unwrap();assets.release(haze).unwrap()}
  };
}
