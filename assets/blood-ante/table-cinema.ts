import { Cutscene2D, type Playable2D } from './original/narrative/Cutscene2D.ts';
import { cutsceneFor } from './original/narrative/cutsceneScript.ts';
import { ENDINGS } from './original/narrative/endingScript.ts';
import { TYPE_CHAR_MS, TYPE_PAUSE_CHARS, TYPE_PAUSE_MS } from './original/narrative/dialogue.ts';
import type { SoundEngine } from './original/audio/SoundEngine.ts';

export function typedText(text:string,ms:number){
  let t=0,out='';
  for(const ch of text){
    if(ms<t)break;
    out+=ch;t+=TYPE_CHAR_MS+(TYPE_PAUSE_CHARS.includes(ch)?TYPE_PAUSE_MS:0);
  }
  return out;
}
export const seenKey='blood-ante.cutsceneSeen.v1';
export function cinema(root:HTMLElement,sound:SoundEngine,pause:(value:boolean)=>void,refresh:()=>void){
  const doc=root.ownerDocument,win=doc.defaultView!;
  const overlay=doc.createElement('section'),canvas=doc.createElement('canvas');
  const line=doc.createElement('div'),skip=doc.createElement('button');
  overlay.style.cssText='position:fixed;inset:0;z-index:100;place-items:center;background:black;pointer-events:auto;display:none';
  canvas.style.cssText='image-rendering:pixelated;max-width:100%;max-height:100%;object-fit:contain';
  line.style.cssText='position:absolute;max-width:min(82vw,36rem);transform:translate(-50%,-50%);font:clamp(15px,2vw,23px)/1.6 serif;color:#f4dfba;text-shadow:0 2px 4px black;background:#0d0908ce;padding:.4em .8em';
  skip.style.cssText='position:absolute;bottom:6%;right:5%;background:#160f0bba;color:#e4ca98;border:1px solid #976f48;padding:10px 18px';
  skip.textContent='跳过';overlay.append(canvas,line,skip);root.append(overlay);
  let director:Cutscene2D|undefined,raf=0,hold=0;
  const stopHold=()=>{win.clearTimeout(hold);hold=0};
  const close=()=>{
    stopHold();director?.dispose();director=undefined;
    win.cancelAnimationFrame(raf);overlay.style.display='none';
  };
  skip.onclick=()=>director?.skip();
  win.addEventListener('keyup',stopHold);win.addEventListener('blur',stopHold);
  function play(spec:Playable2D,title:string,transition:boolean){
    close();overlay.setAttribute('aria-label',title);overlay.style.display='grid';
    skip.hidden=title==='赎契';line.hidden=true;
    if(transition)pause(true);
    const instance=new Cutscene2D(canvas,spec,{sound,
      onResumeEngine:transition?()=>pause(false):undefined,
      onFinish(){close();refresh()}});
    director=instance;instance.start();refresh();
    const tick=()=>{
      const now=instance.now(),cue=Cutscene2D.lineAt(spec,now);
      line.hidden=!cue;
      if(cue){
        const anchor=cue.channel==='enemy'?spec.dialogueAnchor:undefined;
        line.style.left=anchor?Math.min(72,Math.max(28,anchor.x/3.2))+'%':'50%';
        line.style.top=anchor?anchor.y/1.8+'%':'81%';
        line.textContent=typedText(cue.text,(now-cue.at)*1000);
      }
      raf=win.requestAnimationFrame(tick);
    };
    tick();
  }
  return {
    get active(){return !!director},
    key(e:KeyboardEvent){
      if(!director)return false;
      if(e.key==='Escape'||e.code==='Space'){
        e.preventDefault();
        if(!skip.hidden)director.skip();
        else if(!hold)hold=win.setTimeout(()=>director?.skip(),3000);
      }
      return true;
    },
    chapter(index:number){
      const spec=cutsceneFor(index);
      if(!spec||director)return;
      try{
        const data=JSON.parse(win.localStorage.getItem(seenKey)??'{}');
        const seen=new Set<number>(Array.isArray(data?.seen)?data.seen:[]);
        if(seen.has(index))return;
        seen.add(index);win.localStorage.setItem(seenKey,JSON.stringify({v:1,seen:[...seen]}));
      }catch{/* Storage unavailable, play this visit. */}
      play(spec,'章节过场',true);
    },
    ending(win:boolean){play(win?ENDINGS.win:ENDINGS.lose,win?'赎契':'补针',false)},
    dispose(){close();overlay.remove();win.removeEventListener('keyup',stopHold);win.removeEventListener('blur',stopHold)}
  };
}
