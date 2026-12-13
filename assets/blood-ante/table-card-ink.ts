import type { AssetRegistry } from '@forgeax/engine/assets-runtime';
import type { EntityHandle, World } from '@forgeax/engine/ecs';
import { Materials } from '@forgeax/engine/render';
import { CARD_SUITS } from './original/game/GameEngine.ts';
import { paintedTexture } from './table-buttons.ts';
import type { CardModel } from './table-cards.ts';
import { propKit } from './table-props.ts';

type Ink = OffscreenCanvasRenderingContext2D;

// UVs on original-cards.glb run from v=1 at the far edge to v=0 at the near edge.
// Pre-filter along the receding axis only. Isotropic mip reduction at table angles
// also softens horizontal detail, especially the counters of 6, 8 and 9.
function paint(ctx: Ink, rank: number | null, back: boolean) {
  ctx.translate(0,128);
  ctx.scale(1,-128/358);
  const paper=ctx.createRadialGradient(128,165,15,128,179,210);
  paper.addColorStop(0,back?'#522518':'#30231d');
  paper.addColorStop(1,back?'#1b0b08':'#100b09');
  ctx.fillStyle=paper;
  ctx.fillRect(0,0,256,358);
  if(back){
    ctx.strokeStyle='#92603855';
    ctx.lineWidth=2;
    ctx.beginPath();
    for(let x=-360;x<630;x+=36){
      ctx.moveTo(x,0);ctx.lineTo(x+358,358);
      ctx.moveTo(x,0);ctx.lineTo(x-358,358);
    }
    ctx.stroke();
    const cy=rank===null?179:149;
    const circle=(r:number)=>{
      ctx.beginPath();ctx.arc(128,cy,r,0,Math.PI*2);
    };
    ctx.strokeStyle='#b68042';
    ctx.lineWidth=6;
    circle(85);ctx.stroke();
    ctx.lineWidth=4;
    circle(67);ctx.stroke();
    ctx.fillStyle='#150b08';
    ctx.beginPath();ctx.ellipse(128,cy,58,35,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#edb85c';circle(27);ctx.fill();
    ctx.fillStyle='#1b0c07';circle(12);ctx.fill();
  }
  ctx.lineWidth=5;
  ctx.strokeStyle='#946c38';
  ctx.strokeRect(8,9,240,340);
  if(rank===null)return;

  const suit=CARD_SUITS[(rank-1)%CARD_SUITS.length];
  const text=String(rank);
  ctx.font='700 180px Arial,sans-serif';
  const box=ctx.measureText(text);
  const height=box.actualBoundingBoxAscent+box.actualBoundingBoxDescent;
  const sy=(back?78:200)/height;
  const sx=Math.min((back?125:212)/box.width,sy*.72);
  ctx.translate(128,back?291:179);
  ctx.scale(sx,sy);
  ctx.lineJoin='round';
  ctx.lineWidth=back?19:12;
  ctx.strokeStyle='#0b0503';
  ctx.fillStyle=back?'#ffe5ab':suit==='heart'||suit==='diamond'?'#ed6049':'#eddaaa';
  const y=(box.actualBoundingBoxAscent-box.actualBoundingBoxDescent)/2;
  ctx.strokeText(text,-box.width/2,y);
  ctx.fillText(text,-box.width/2,y);
}

export function cardInk(world:World, assets:AssetRegistry) {
  const kit=propKit(world,assets);
  const textures:ReturnType<typeof paintedTexture>[]=[];
  const edge=kit.material(Materials.standard({baseColor:[.017,.011,.008,1],roughness:.88}));
  const face=(rank:number|null,back:boolean)=>{
    const texture=paintedTexture(assets,256,128,ctx=>paint(ctx,rank,back));
    textures.push(texture);
    return kit.material(Materials.standard({
      baseColor:back?[.75,.75,.75,1]:[.49,.44,.39,1],baseColorTexture:texture,
      metallic:0,roughness:.88,emissive:[1,1,1],emissiveTexture:texture,emissiveIntensity:.12,
    }));
  };
  const plain=face(null,true);
  const cache=new Map<CardModel,typeof edge[]>();
  return {
    materials(model:CardModel){
      const cached=cache.get(model);
      if(cached)return cached;
      const hole=model.startsWith('PlayerHole');
      const front=model==='BossHole'?plain:face(Number(model.slice(hole?10:4)),hole);
      // ForgeAX merges primitives by material (see original-cards.glb.meta.json).
      // Concealed models share a single face material on both sides.
      const slots=hole || model==='BossHole' ? [edge,front] : [edge,front,plain];
      cache.set(model,slots);
      return slots;
    },
    dispose(){
      kit.dispose();
      for(const texture of textures)assets.release(texture).unwrap();
    },
  };
}
