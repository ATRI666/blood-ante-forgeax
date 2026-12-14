// The card face and hand share a 4-pixel grid. Text remains at full resolution.
export type Relief = readonly [x:number,y:number,width:number,height:number,depth:number];
const cache = new Map<string, Relief[]>();

export function glyphRuns(glyph: string): readonly Relief[] {
  const hit = cache.get(glyph);
  if (hit) return hit;
  const ctx = new OffscreenCanvas(64, 64).getContext('2d')!;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${glyph.length > 2 ? 23 : 35.5}px Georgia, "Times New Roman", serif`;
  ctx.fillText(glyph, 32, 39.38);
  const pixels = ctx.getImageData(0,0,64,64).data;
  const runs: Relief[] = [];
  for (let y=0; y<64; y++) {
    let start = -1;
    for (let x=0; x<=64; x++) {
      if (x<64 && pixels[(y*64+x)*4+3]! >= 110) {
        if (start<0) start=x;
      } else if (start>=0) {
        runs.push([start*4,y*4,(x-start)*4,4,.003]);
        start=-1;
      }
    }
  }
  cache.set(glyph,runs);
  return runs;
}

export function paintGlyph(ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D, glyph: string) {
  const runs=glyphRuns(glyph);
  ctx.save();
  ctx.fillStyle='#100906';
  for (const [x,y,w,h] of runs) ctx.fillRect(x-4,y-4,w+8,h+12);
  ctx.fillStyle='#815426';
  for (const [x,y,w,h] of runs) ctx.fillRect(x,y+4,w,h);
  for (const [x,y,w,h] of runs) {
    ctx.fillStyle='#e2c27d';
    ctx.fillRect(x,y,w,h);
    ctx.fillStyle='#f5da9a';
    ctx.fillRect(x,y,1,h);
    ctx.fillStyle='#b88d4d';
    ctx.fillRect(x+w-1,y,1,h);
  }
  ctx.restore();
}

export function rim(w:number,h:number,inset:number,thickness:number):Relief[] {
  const length=w-inset*2, side=h-2*(inset+thickness);
  return [[inset,inset,length,thickness,.0018],
    [inset,h-inset-thickness,length,thickness,.0018],
    [inset,inset+thickness,thickness,side,.0018],
    [w-inset-thickness,inset+thickness,thickness,side,.0018]];
}
