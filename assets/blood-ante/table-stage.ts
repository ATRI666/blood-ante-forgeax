import type { AssetRegistry } from '@forgeax/engine/assets-runtime';
import type { EntityHandle, World } from '@forgeax/engine/ecs';
import { createBoxGeometry,createPlaneGeometry,createTorusGeometry } from '@forgeax/engine/geometry';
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

export function tableStage(world:World,assets:AssetRegistry,parent:EntityHandle){
  const kit=propKit(world,assets);
  const texture=paintedTexture(assets,256,384,drawTallyList);
  const tally=kit.group(parent,{pos:[-1.55,2.45,-4.35],quat:flatRotation(0,.3)},true);
  const plane=kit.mesh(createPlaneGeometry(.5,.75).unwrap());
  const surface=kit.material(Materials.standard({baseColor:[1,1,1,1],baseColorTexture:texture,roughness:.85,metallic:.2,
    emissiveTexture:texture,emissive:[1,1,1],emissiveIntensity:.52}));
  kit.spawn(tally,plane,surface,{});
  const metal=kit.material(Materials.standard({baseColor:[...linearColor(0x3d4145),1],metallic:.85,roughness:.48,emissive:linearColor(0x746353),emissiveIntensity:.36}));
  const bar=kit.mesh(createBoxGeometry(1,1,1).unwrap());
  kit.spawn(tally,bar,metal,{pos:[0,.48,0],scale:[.72,.045,.045]});
  for(const x of [-.26,.26])kit.spawn(tally,bar,metal,{pos:[x,.82,0],scale:[.018,.7,.018]});
  const suspension=kit.group(parent,{},true);
  const ring=kit.mesh(createTorusGeometry(.036,.009,6,10).unwrap());
  const chains=[-1,1].map(side=>({side,links:Array.from({length:34},(_,i)=>
    kit.spawn(suspension,ring,metal,{quat:flatRotation(0,i%2*Math.PI/2)}))}));
  let lift=0;
  function show(entity:EntityHandle,visible:boolean){
    world.set(entity,Visibility,{state:visible?VisibilityStateValue.inherited:VisibilityStateValue.hidden}).unwrap();
  }
  return {
    update(dt:number,third:boolean,hanging:boolean,t:number,y:number,z:number){
      lift+=((hanging?1.84:0)-lift)*Math.min(1,dt*3.5);
      const weight=Math.max(0,(lift-.2)/1.64);
      show(tally,third);show(suspension,lift>.02);
      const sway=Math.sin(t*.59)*.045*weight;
      if(lift>.02)for(const {side,links} of chains)links.forEach((entity,i)=>{
        const p=(i+.5)/34;
        world.set(entity,Transform,{pos:[side*(.42-.25*p)+sway*p,5.88+(y+lift+1.97-5.88)*p,-3.24+z*p]}).unwrap();
      });
      return {weight,lift,sway};
    },
    dispose(){kit.dispose();assets.release(texture).unwrap()}
  };
}
