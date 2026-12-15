import type { AssetRegistry } from '@forgeax/engine/assets-runtime';
import type { EntityHandle, World } from '@forgeax/engine/ecs';
import { createMergedBoxesGeometry,createPlaneGeometry,createTorusGeometry } from './table-voxel.ts';
import { Materials, Visibility, VisibilityStateValue } from '@forgeax/engine/render';
import { Transform } from '@forgeax/engine/scene';
import { flatRotation, paintedTexture } from './table-buttons.ts';
import { propKit } from './table-props.ts';
import { linearColor } from './table-layout.ts';

function mulberry32(seed: number): (()=>number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function noise(ctx: OffscreenCanvasRenderingContext2D, w: number, h: number, rnd: (()=>number), count: number): void {
  for (let i = 0; i < count; i += 1) {
    const alpha = 0.015 + rnd() * 0.05
    ctx.fillStyle = rnd() > 0.5 ? `rgba(255,240,215,${alpha})` : `rgba(0,0,0,${alpha * 1.6})`
    ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 1.6, 1 + rnd() * 1.6)
  }
}
function drawTallyList(ctx: OffscreenCanvasRenderingContext2D): void {
  const canvas=ctx.canvas
  const w = canvas.width
  const h = canvas.height
  const rnd = mulberry32(913)
  ctx.fillStyle = '#241f1a'
  ctx.fillRect(0, 0, w, h)
  noise(ctx, w, h, rnd, 700)
  // 四角铆钉
  ctx.fillStyle = 'rgba(120,110,96,0.6)'
  for (const [x, y] of [
    [0.08, 0.05],
    [0.92, 0.05],
    [0.08, 0.95],
    [0.92, 0.95],
  ] as const) {
    ctx.beginPath()
    ctx.arc(w * x, h * y, 4, 0, Math.PI * 2)
    ctx.fill()
  }
  // 前几行：划花的名字（不可读）+ 正字计数，整行再斜划一道勾销
  for (let row = 0; row < 5; row += 1) {
    const y = h * (0.16 + row * 0.1)
    ctx.strokeStyle = 'rgba(160,150,130,0.3)'
    ctx.lineWidth = 1.6
    for (let i = 0; i < 6; i += 1) {
      const x = w * (0.14 + i * 0.055)
      ctx.beginPath()
      ctx.moveTo(x, y - 6 + rnd() * 4)
      ctx.lineTo(x + 3 + rnd() * 5, y + 5 - rnd() * 4)
      ctx.stroke()
    }
    for (let i = 0; i < 4; i += 1) {
      const x = w * (0.62 + i * 0.05)
      ctx.beginPath()
      ctx.moveTo(x, y - 7)
      ctx.lineTo(x + 2, y + 6)
      ctx.stroke()
    }
    ctx.strokeStyle = 'rgba(150,138,120,0.4)'
    ctx.beginPath()
    ctx.moveTo(w * 0.1, y + 4)
    ctx.lineTo(w * 0.86, y - 6)
    ctx.stroke()
  }
  // 末位：小棠——唯一清晰可读的名字
  ctx.fillStyle = 'rgba(217,207,190,0.92)'
  ctx.font = `${Math.floor(h * 0.085)}px Georgia, serif`
  ctx.textBaseline = 'middle'
  ctx.fillText('小棠', w * 0.14, h * 0.7)
  // 下一行：空白新刻痕——只有一道新鲜亮刻，名字的位置空着
  ctx.strokeStyle = 'rgba(236,226,205,0.85)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(w * 0.16, h * 0.79)
  ctx.lineTo(w * 0.19, h * 0.86)
  ctx.stroke()
  ctx.strokeStyle = 'rgba(160,150,130,0.25)'
  ctx.lineWidth = 1
  ctx.strokeRect(w * 0.12, h * 0.76, w * 0.5, h * 0.13)
}

type V = readonly [number, number, number];
type Q = readonly [number, number, number, number];
type MutableV = [number, number, number];
type MutableQ = [number, number, number, number];

const SQRT1_2 = Math.SQRT1_2;
const DESKTOP_LINK_COUNT = 34;
const MOBILE_LINK_COUNT = 20;

/** 兼容层 `setFromUnitVectors(suspensionUp, direction)`，from 固定为 +Y，原地写入 out 零分配。 */
function alignUpInto(out: MutableQ, dx: number, dy: number, dz: number): void {
  const r = dy + 1;
  if (r < 1e-6) {
    out[0] = 0; out[1] = 0; out[2] = 1; out[3] = 0;
    return;
  }
  const invN = 1 / Math.hypot(dz, dx, r);
  out[0] = dz * invN;
  out[1] = 0;
  out[2] = -dx * invN;
  out[3] = r * invN;
}

/** 固定乘以绕 Y 轴 90° 四元数 [0, SQRT1_2, 0, SQRT1_2]，原地写入 out 零分配。 */
function twistY90Into(out: MutableQ, q: Q): void {
  const x = q[0], y = q[1], z = q[2], w = q[3];
  out[0] = (x - z) * SQRT1_2;
  out[1] = (w + y) * SQRT1_2;
  out[2] = (z + x) * SQRT1_2;
  out[3] = (w - y) * SQRT1_2;
}

export function tableStage(world:World,assets:AssetRegistry,parent:EntityHandle,mobile=false){
  const kit=propKit(world,assets);
  const linkCount=mobile?MOBILE_LINK_COUNT:DESKTOP_LINK_COUNT;
  const invLinkCount=1/linkCount;
  const texture=paintedTexture(assets,256,384,drawTallyList);
  const tally=kit.group(parent,{pos:[-1.55,2.45,-4.35],quat:flatRotation(0,.3)},true);
  const plane=kit.mesh(createPlaneGeometry(.5,.75).unwrap());
  const surface=kit.material(Materials.standard({baseColor:[1,1,1,1],baseColorTexture:texture,roughness:.85,metallic:.2,
    emissiveTexture:texture,emissive:[1,1,1],emissiveIntensity:.52}));
  kit.spawn(tally,plane,surface,{});
  const metal=kit.material(Materials.standard({baseColor:[...linearColor(0x3d4145),1],metallic:.85,roughness:.48,emissive:linearColor(0x746353),emissiveIntensity:.36}));
  // 铭牌 3 根静态金属框杆合批为 1 个 Mesh（3 DC -> 1 DC）
  const tallyFrame=kit.mesh(createMergedBoxesGeometry([
    {pos:[0,.48,0],size:[.72,.045,.045]},
    {pos:[-.26,.82,0],size:[.018,.7,.018]},
    {pos:[.26,.82,0],size:[.018,.7,.018]},
  ]).unwrap());
  kit.spawn(tally,tallyFrame,metal,{});
  const suspension=kit.group(parent,{},true);
  const ring=kit.mesh(createTorusGeometry(mobile?.042:.036,mobile?.011:.009,6,10).unwrap());
  const chains=[-1,1].map(side=>({side,links:Array.from({length:linkCount},(_,i)=>
    kit.spawn(suspension,ring,metal,{quat:flatRotation(0,i%2*Math.PI/2)}))}));
  let lift=0,weight=0,sway=0,poseY=0,poseZ=0;
  let tallyVisible=false,suspensionVisible=false;
  let footOf:((side:number)=>V|null)|null=null;
  const rigResult={weight:0,lift:0,sway:0};
  const quatEven:MutableQ=[0,0,0,1];
  const quatOdd:MutableQ=[0,0,0,1];
  const posBuf:MutableV=[0,0,0];
  function show(entity:EntityHandle,visible:boolean){
    world.set(entity,Visibility,{state:visible?VisibilityStateValue.inherited:VisibilityStateValue.hidden}).unwrap();
  }
  return {
    /** 注入脚部世界坐标（大腿骨骼 × 关节空间脚部点）；未注入时回退到旧的近似末端。 */
    bindFeet(provider:(side:number)=>V|null){footOf=provider},
    /** 只推进吊升与摆动，不动链环：链环要等 Boss 姿态与腿部骨骼写完再算，否则末端拖后一帧。 */
    prepare(dt:number,third:boolean,hanging:boolean,t:number,y:number,z:number){
      lift+=((hanging?1.84:0)-lift)*Math.min(1,dt*3.5);
      weight=Math.max(0,(lift-.2)/1.64);
      if(third!==tallyVisible){tallyVisible=third;show(tally,third);}
      const showSusp=lift>.02;
      if(showSusp!==suspensionVisible){suspensionVisible=showSusp;show(suspension,showSusp);}
      sway=Math.sin(t*.59)*.045*weight;
      poseY=y;poseZ=z;
      rigResult.weight=weight;rigResult.lift=lift;rigResult.sway=sway;
      return rigResult;
    },
    /** 兼容层 updateSuspensionRig:5431-5447：锚点与脚部之间增量插值，每条链仅算奇偶 2 个朝向四元数。 */
    updateChains(){
      if(lift<=.02)return;
      for(let c=0;c<chains.length;c+=1){
        const chain=chains[c]!;
        const side=chain.side,links=chain.links;
        const ax=side*.42,ay=5.88,az=-3.24;
        const foot=footOf?.(side);
        const fx=foot?foot[0]:side*.17+sway;
        const fy=foot?foot[1]:poseY+lift+1.97;
        const fz=foot?foot[2]:-3.24+poseZ;
        const dx=fx-ax,dy=fy-ay,dz=fz-az;
        const len=Math.hypot(dx,dy,dz);
        if(len>1e-6){
          const invLen=1/len;
          alignUpInto(quatEven,dx*invLen,dy*invLen,dz*invLen);
        }else{
          alignUpInto(quatEven,0,-1,0);
        }
        twistY90Into(quatOdd,quatEven);
        const stepX=dx*invLinkCount,stepY=dy*invLinkCount,stepZ=dz*invLinkCount;
        let px=ax+stepX*.5,py=ay+stepY*.5,pz=az+stepZ*.5;
        for(let i=0;i<linkCount;i+=1){
          posBuf[0]=px;posBuf[1]=py;posBuf[2]=pz;
          world.set(links[i]!,Transform,{
            pos:posBuf,
            quat:(i&1)===0?quatEven:quatOdd,
          }).unwrap();
          px+=stepX;py+=stepY;pz+=stepZ;
        }
      }
    },
    dispose(){kit.dispose();assets.release(texture).unwrap()}
  };
}
