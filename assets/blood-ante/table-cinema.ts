import type { Cutscene2D, Playable2D } from './original/narrative/Cutscene2D.ts';
import { TYPE_CHAR_MS, TYPE_PAUSE_CHARS, TYPE_PAUSE_MS } from './original/narrative/dialogue.ts';
import type { SoundEngine } from './original/audio/SoundEngine.ts';
import type { PixelFilmPlayer, PixelFilmSpec } from './table-cutscene-film.ts';

export function positionEnemy(box:HTMLElement,x:number,y:number,visible:boolean,airKeys=false){
  const view=box.ownerDocument.defaultView;
  if(!view || box.hidden)return;
  box.style.visibility=visible?'visible':'hidden';
  if(!visible)return;
  // The hanging dealer reaches past the usual speech anchor. Reserve the
  // horizontal reach on wide screens and clear both caps below on narrow ones.
  const left=x+(airKeys?Math.max(84,view.innerHeight*.285):84);
  const limit=view.innerWidth-box.offsetWidth-16;
  const top=airKeys && left>limit ? y+view.innerHeight*.105 : y-box.offsetHeight/2;
  box.style.left=Math.max(16,Math.min(left,limit))+'px';
  box.style.top=Math.max(16,Math.min(top,view.innerHeight-box.offsetHeight-16))+'px';
}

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
  line.dataset.dialogue='film';
  skip.style.cssText='position:absolute;bottom:6%;right:5%;background:#160f0bba;color:#e4ca98;border:1px solid #976f48;padding:10px 18px';
  skip.textContent='跳过';overlay.append(canvas,line,skip);root.append(overlay);
  let director:Cutscene2D|PixelFilmPlayer|undefined,raf=0,hold=0,disposed=false;
  const playedInSession=new Set<number>();
  const predecodedLevels=new Set<number>();
  let filmModulePromise:Promise<typeof import('./table-cutscene-film.ts')>|undefined;
  const loadFilmModule=()=>(filmModulePromise??=import('./table-cutscene-film.ts'));
  const stopHold=()=>{win.clearTimeout(hold);hold=0};
  const close=()=>{
    stopHold();director?.dispose();director=undefined;
    win.cancelAnimationFrame(raf);overlay.style.display='none';
  };
  skip.onclick=()=>director?.skip();
  win.addEventListener('keyup',stopHold);win.addEventListener('blur',stopHold);
  const FILM_SUBTITLE_BASE='position:absolute;left:50%;bottom:4.5%;transform:translateX(-50%);max-width:78vw;text-align:center;font-size:clamp(16px,2.1vw,25px);letter-spacing:0.13em;line-height:1.5;padding:8px 22px;pointer-events:none;text-shadow:0 2px 12px rgba(0,0,0,0.96);border-bottom:1px solid transparent';
  function playFilm(PlayerCtor:typeof PixelFilmPlayer,spec:PixelFilmSpec,title:string){
    if(disposed)return;
    close();overlay.setAttribute('aria-label',title);overlay.style.display='grid';
    skip.hidden=false;line.hidden=true;
    line.style.cssText=FILM_SUBTITLE_BASE;
    let activeSpeaker='';
    pause(true);
    const instance=new PlayerCtor(canvas,spec,{sound,
      onResumeEngine:()=>pause(false),
      onSubtitle(speaker,text){
        if(!speaker){
          if(!line.hidden)line.hidden=true;
          activeSpeaker='';
          return;
        }
        if(line.hidden)line.hidden=false;
        if(activeSpeaker!==speaker){
          activeSpeaker=speaker;
          line.dataset.speaker=speaker;
          const isEnemy=speaker==='enemy';
          line.style.color=isEnemy?'#f4b88d':'#efe7da';
          line.style.borderBottomColor=isEnemy?'rgba(202,62,42,0.72)':'rgba(220,206,180,0.48)';
          line.style.background=isEnemy
            ?'linear-gradient(90deg,transparent,rgba(24,7,6,0.78),transparent)'
            :'linear-gradient(90deg,transparent,rgba(10,10,12,0.72),transparent)';
        }
        line.textContent=text;
      },
      onFinish(){close();refresh()}});
    director=instance;instance.start();refresh();
  }
  function playLegacy(CutsceneCtor:typeof Cutscene2D,spec:Playable2D,title:string,transition:boolean){
    if(disposed)return;
    close();overlay.setAttribute('aria-label',title);overlay.style.display='grid';
    canvas.style.cssText='image-rendering:pixelated;max-width:100%;max-height:100%;object-fit:contain';
    skip.hidden=title==='赎契';line.hidden=true;
    if(transition)pause(true);
    const instance=new CutsceneCtor(canvas,spec,{sound,
      onResumeEngine:transition?()=>pause(false):undefined,
      onFinish(){close();refresh()}});
    director=instance;instance.start();refresh();
    const tick=()=>{
      const now=instance.now(),cue=CutsceneCtor.lineAt(spec,now);
      line.hidden=!cue;
      if(cue){
        const anchor=cue.channel==='enemy'?spec.dialogueAnchor:undefined;
        line.textContent=typedText(cue.text,(now-cue.at)*1000);
        line.dataset.speaker=cue.channel;
        if(anchor){
          const rect=canvas.getBoundingClientRect();
          positionEnemy(line,rect.left+anchor.x*rect.width/320,rect.top+anchor.y*rect.height/180,true);
        }else{
          line.style.cssText='';
          line.hidden=cue.channel==='enemy';
        }
      }
      raf=win.requestAnimationFrame(tick);
    };
    tick();
  }
  return {
    get active(){return !!director},
    /** 空闲期异步预取并预解码下一层过场图片，消除切层瞬间的同步解码毛刺 */
    preloadChapter(index:number){
      if(disposed||(index!==1&&index!==2)||predecodedLevels.has(index))return;
      predecodedLevels.add(index);
      void loadFilmModule().then((mod)=>{
        if(disposed)return;
        const spec=mod.chapterFilmFor(index);
        if(!spec||typeof win.Image!=='function')return;
        for(const shot of spec.shots){
          const img=new win.Image();
          img.decoding='async';
          img.src=shot.src;
          if(typeof img.decode==='function')void img.decode().catch(()=>{/* ignore decode error */});
        }
      });
    },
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
      if(disposed||(index!==1&&index!==2)||director||playedInSession.has(index))return;
      playedInSession.add(index);
      try{
        const data=JSON.parse(win.localStorage.getItem(seenKey)??'{}');
        const seen=new Set<number>(Array.isArray(data?.seen)?data.seen:[]);
        seen.add(index);win.localStorage.setItem(seenKey,JSON.stringify({v:1,seen:[...seen]}));
      }catch{/* Storage unavailable, play this visit. */}
      void loadFilmModule().then((mod)=>{
        const spec=mod.chapterFilmFor(index);
        if(spec&&!director&&!disposed)playFilm(mod.PixelFilmPlayer,spec,'章节过场');
      });
    },
    ending(winGame:boolean){
      if(disposed)return;
      void Promise.all([
        import('./original/narrative/Cutscene2D.ts'),
        import('./original/narrative/endingScript.ts'),
      ]).then(([cMod,eMod])=>{
        if(disposed)return;
        playLegacy(cMod.Cutscene2D,winGame?eMod.ENDINGS.win:eMod.ENDINGS.lose,winGame?'赎契':'补针',false);
      });
    },
    dispose(){disposed=true;close();overlay.remove();win.removeEventListener('keyup',stopHold);win.removeEventListener('blur',stopHold)}
  };
}
