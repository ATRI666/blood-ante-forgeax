export function effectDensity(mode:string,small:boolean){
  return mode==='low'?0:mode==='high'?108:mode==='balanced'?56:small?28:72;
}
export function tableAtmosphere(root:HTMLElement,quality:string){
  const doc=root.ownerDocument,win=doc.defaultView!;
  const reduce=win.matchMedia('(prefers-reduced-motion: reduce)');
  const layer=doc.createElement('canvas');
  layer.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none;opacity:.72';
  layer.setAttribute('aria-hidden','true');
  root.append(layer);
  const ctx=layer.getContext('2d')!;
  // A tiled grain field keeps the number of canvas operations independent of DPR.
  const tile=doc.createElement('canvas');tile.width=tile.height=128;
  const noise=tile.getContext('2d')!,pixels=noise.createImageData(128,128);
  for(let i=0;i<pixels.data.length;i+=4){
    const value=Math.random()*255;
    pixels.data.set([value,value*.9,value*.78,255],i);
  }
  noise.putImageData(pixels,0,0);
  const grain=ctx.createPattern(tile,'repeat');
  let chapter=0,paused=false,time=0,last=0,frame=0;
  const draw=(now:number)=>{
    frame=0;
    const count=effectDensity(quality,win.innerWidth<900);
    if(!count||paused||reduce.matches)return;
    frame=win.requestAnimationFrame(draw);
    if(now-last<50)return;
    time+=Math.min(100,now-last)/1000;last=now;
    const w=Math.ceil(win.innerWidth/2),h=Math.ceil(win.innerHeight/2);
    if(layer.width!==w||layer.height!==h){layer.width=w;layer.height=h}
    ctx.clearRect(0,0,w,h);
    ctx.fillStyle=chapter===2?'#f5ac88':'#ffe5ab';
    for(let i=0;i<count;i++){
      const x=w*(.5+.39*Math.sin(i*142.11)+.025*Math.sin(time*.32+i));
      const y=h*((i*.618+time*(.011+i%6*.004))%1);
      ctx.globalAlpha=.32*Math.max(0,1-Math.abs(x/w-.5)*2.5)*Math.sin(y/h*Math.PI);
      ctx.beginPath();ctx.arc(x,y,.35+i%4*.18,0,Math.PI*2);ctx.fill();
    }
    if(grain){
      ctx.save();
      ctx.translate(-Math.floor(Math.random()*128),-Math.floor(Math.random()*128));
      ctx.globalAlpha=[.04,.07,.1][chapter]??.04;
      ctx.fillStyle=grain;ctx.fillRect(0,0,w+128,h+128);ctx.restore();
    }
  };
  const refresh=()=>{
    win.cancelAnimationFrame(frame);
    ctx.clearRect(0,0,layer.width,layer.height);draw(win.performance.now());
  };
  reduce.addEventListener('change',refresh);
  refresh();
  return {apply(mode:string){quality=mode;refresh()},
    sync(level:number,stop:boolean){chapter=level;if(paused!==stop){paused=stop;refresh()}},
    dispose(){win.cancelAnimationFrame(frame);reduce.removeEventListener('change',refresh);layer.remove()}};
}
