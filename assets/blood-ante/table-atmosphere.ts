export function effectDensity(mode:string,small:boolean){
  return mode==='low'?0:mode==='high'?108:mode==='balanced'?56:small?28:72;
}

const MAX_DUST=108;
const ALPHA_BUCKETS=4;
const BUCKET_ALPHAS=new Float32Array([0.08,0.16,0.24,0.32]);
const CHAPTER_GRAIN_ALPHA=new Float32Array([0.04,0.07,0.1]);

/**
 * 紧凑 SoA 尘埃粒子表：一次预计算固定相位/基准横坐标/下落速度/尺寸，
 * 运行时按 4 档透明度分桶批量绘制（每帧最多 4 次 fill，取代 108 次独立 arc+fill）。
 */
function buildDustSoA(){
  const baseX=new Float32Array(MAX_DUST);
  const baseY=new Float32Array(MAX_DUST);
  const speedY=new Float32Array(MAX_DUST);
  const size=new Float32Array(MAX_DUST);
  for(let i=0;i<MAX_DUST;i+=1){
    baseX[i]=0.5+0.39*Math.sin(i*142.11);
    baseY[i]=(i*0.618)%1;
    speedY[i]=0.011+(i%6)*0.004;
    size[i]=Math.max(1,Math.round((0.35+(i%4)*0.18)*2));
  }
  return {baseX,baseY,speedY,size};
}

export function tableAtmosphere(root:HTMLElement,quality:string){
  const doc=root.ownerDocument,win=doc.defaultView!;
  const reduce=win.matchMedia('(prefers-reduced-motion: reduce)');
  const layer=doc.createElement('canvas');
  layer.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none;opacity:.72';
  layer.setAttribute('aria-hidden','true');
  root.append(layer);
  const ctx=layer.getContext('2d')!;
  // Uint32Array + xorshift32 单次写入 128×128 噪点贴图，零临时数组分配
  const tile=doc.createElement('canvas');tile.width=tile.height=128;
  const noise=tile.getContext('2d')!,pixels=noise.createImageData(128,128);
  const u32=new Uint32Array(pixels.data.buffer);
  let rng=0x6d2b79f5;
  for(let i=0;i<u32.length;i+=1){
    rng^=rng<<13;rng^=rng>>>17;rng^=rng<<5;
    const r=rng&255;
    const g=(r*230)>>>8;
    const b=(r*199)>>>8;
    u32[i]=(255<<24)|(b<<16)|(g<<8)|r;
  }
  noise.putImageData(pixels,0,0);
  // 零 CPU 重绘胶片颗粒层：把 128×128 噪点编码成静态 CSS 背景平铺，仅用 GPU transform 轻抖，
  // 双端完整保留原版胶片颗粒质感且每帧 0 纹理上传、0 2D 覆写！
  const grainLayer=doc.createElement('div');
  grainLayer.setAttribute('aria-hidden','true');
  grainLayer.style.cssText='position:fixed;inset:-128px;pointer-events:none;opacity:.04;will-change:transform;background-repeat:repeat;background-size:128px 128px';
  try {
    grainLayer.style.backgroundImage=`url(${tile.toDataURL('image/png')})`;
  } catch { /* headless fallback without canvas toDataURL */ }
  root.append(grainLayer);
  const dust=buildDustSoA();
  // 4 个透明度桶的扁平坐标缓冲区（每桶最多 MAX_DUST 个粒子的 x,y,s）
  const bucketData=new Float32Array(ALPHA_BUCKETS*MAX_DUST*3);
  const bucketCounts=new Uint16Array(ALPHA_BUCKETS);

  let chapter=0,paused=false,time=0,last=0,frame=0,lastGrainOp=-1;
  const draw=(now:number)=>{
    frame=0;
    const count=effectDensity(quality,win.innerWidth<900);
    const active=count>0&&!paused&&!reduce.matches&&!doc.hidden;
    if(!active){
      grainLayer.style.display='none';
      return;
    }
    grainLayer.style.display='';
    const gOp=CHAPTER_GRAIN_ALPHA[chapter]??0.04;
    if(gOp!==lastGrainOp){lastGrainOp=gOp;grainLayer.style.opacity=String(gOp)}
    frame=win.requestAnimationFrame(draw);
    if(now-last<50)return;
    time+=Math.min(100,now-last)/1000;last=now;
    const w=Math.max(1,Math.ceil(win.innerWidth/2)),h=Math.max(1,Math.ceil(win.innerHeight/2));
    if(layer.width!==w||layer.height!==h){layer.width=w;layer.height=h}
    ctx.clearRect(0,0,w,h);

    bucketCounts.fill(0);
    const t32=time*0.32;
    const {baseX,baseY,speedY,size}=dust;
    for(let i=0;i<count;i+=1){
      const nx=baseX[i]!+0.025*Math.sin(t32+i);
      const ny=(baseY[i]!+time*speedY[i]!)%1;
      const edge=1-Math.abs(nx-0.5)*2.5;
      if(edge<=0)continue;
      const a=edge*Math.sin(ny*Math.PI);
      const bIdx=a>=0.75?3:a>=0.5?2:a>=0.25?1:0;
      const pos=(bIdx*MAX_DUST+bucketCounts[bIdx]!)*3;
      bucketData[pos]=nx*w;
      bucketData[pos+1]=ny*h;
      bucketData[pos+2]=size[i]!;
      bucketCounts[bIdx]=bucketCounts[bIdx]!+1;
    }

    ctx.fillStyle=chapter===2?'#f5ac88':'#ffe5ab';
    for(let b=0;b<ALPHA_BUCKETS;b+=1){
      const n=bucketCounts[b]!;
      if(n===0)continue;
      ctx.globalAlpha=BUCKET_ALPHAS[b]!;
      ctx.beginPath();
      const base=b*MAX_DUST*3;
      for(let k=0;k<n;k+=1){
        const idx=base+k*3;
        const s=bucketData[idx+2]!;
        ctx.rect(bucketData[idx]!,bucketData[idx+1]!,s,s);
      }
      ctx.fill();
    }
    ctx.globalAlpha=1;
    // GPU 合成器位移抖动胶片颗粒，0 纹理上传
    const ox=(Math.random()*128)|0;
    const oy=(Math.random()*128)|0;
    grainLayer.style.transform=`translate3d(${ox}px,${oy}px,0)`;
  };
  const refresh=()=>{
    win.cancelAnimationFrame(frame);
    frame=0;
    ctx.clearRect(0,0,layer.width,layer.height);
    if(!doc.hidden)draw(win.performance.now());
    else grainLayer.style.display='none';
  };
  const onVisibility=()=>{refresh()};
  reduce.addEventListener('change',refresh);
  doc.addEventListener('visibilitychange',onVisibility);
  refresh();
  return {apply(mode:string){quality=mode;refresh()},
    sync(level:number,stop:boolean){chapter=level;if(paused!==stop){paused=stop;refresh()}},
    dispose(){win.cancelAnimationFrame(frame);reduce.removeEventListener('change',refresh);doc.removeEventListener('visibilitychange',onVisibility);grainLayer.remove();layer.remove()}};
}
