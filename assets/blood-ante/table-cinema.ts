import { returnToOpening } from './flight/return.ts';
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
  overlay.style.cssText='position:fixed;inset:0;z-index:100;place-items:center;background:#050406;pointer-events:auto;display:none';
  canvas.style.cssText='image-rendering:pixelated;max-width:100%;max-height:100%;object-fit:contain';
  line.dataset.dialogue='film';
  skip.style.cssText='position:absolute;bottom:6%;right:5%;background:#160f0bba;color:#e4ca98;border:1px solid #976f48;padding:10px 18px';
  skip.textContent='跳过';overlay.append(canvas,line,skip);root.append(overlay);
  let director:PixelFilmPlayer|undefined,hold=0,disposed=false,pendingPlay=false;
  const playedInSession=new Set<number>();
  const predecodedKeys=new Set<string>();
  let filmModulePromise:Promise<typeof import('./table-cutscene-film.ts')>|undefined;
  const loadFilmModule=()=>(filmModulePromise??=import('./table-cutscene-film.ts'));
  const predecodeSpec=(key:string,resolveSpec:(mod:typeof import('./table-cutscene-film.ts'))=>PixelFilmSpec|null)=>{
    if(disposed||predecodedKeys.has(key))return;
    predecodedKeys.add(key);
    void loadFilmModule().then((mod)=>{
      if(disposed)return;
      const spec=resolveSpec(mod);
      if(!spec||typeof win.Image!=='function')return;
      const urls=spec.spriteSheet?[spec.spriteSheet.src]:spec.shots.map((shot)=>shot.src);
      for(const src of urls){
        const img=new win.Image();
        img.decoding='async';
        img.src=src;
        if(typeof img.decode==='function')void img.decode().catch(()=>{/* ignore decode error */});
      }
    });
  };
  const stopHold=()=>{win.clearTimeout(hold);hold=0};
  const close=()=>{
    stopHold();pendingPlay=false;director?.dispose();director=undefined;
    overlay.style.display='none';
  };
  skip.onclick=()=>director?.skip();
  win.addEventListener('keyup',stopHold);win.addEventListener('blur',stopHold);
  const FILM_SUBTITLE_BASE='position:absolute;left:50%;bottom:4.5%;transform:translateX(-50%);max-width:78vw;text-align:center;font-size:clamp(16px,2.1vw,25px);letter-spacing:0.13em;line-height:1.5;padding:8px 22px;pointer-events:none;text-shadow:0 2px 12px rgba(0,0,0,0.96);border-bottom:1px solid transparent';
  function playFilm(PlayerCtor:typeof PixelFilmPlayer,spec:PixelFilmSpec,title:string,transition:boolean){
    if(disposed)return;
    close();overlay.setAttribute('aria-label',title);overlay.style.display='grid';
    skip.hidden=spec.skippable===false;line.hidden=true;
    line.style.cssText=FILM_SUBTITLE_BASE;
    let activeSpeaker='';
    if(transition)pause(true);
    const instance=new PlayerCtor(canvas,spec,{sound,
      onResumeEngine:transition?()=>pause(false):undefined,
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
          if(speaker==='enemy'){
            line.style.color='#f4b88d';
            line.style.borderBottomColor='rgba(202,62,42,0.72)';
            line.style.background='linear-gradient(90deg,transparent,rgba(24,7,6,0.78),transparent)';
          }else if(speaker==='sister'){
            line.style.color='#f8e7be';
            line.style.borderBottomColor='rgba(248,212,104,0.62)';
            line.style.background='linear-gradient(90deg,transparent,rgba(28,19,9,0.74),transparent)';
          }else{
            line.style.color='#efe7da';
            line.style.borderBottomColor='rgba(220,206,180,0.48)';
            line.style.background='linear-gradient(90deg,transparent,rgba(10,10,12,0.72),transparent)';
          }
        }
        line.textContent=text;
      },
      onFinish(){
        if (disposed) return;
        // Leave the final frame covering the table until navigation commits.
        if (!transition) {
          try { returnToOpening(win); return; }
          catch { /* A host that blocks reload can still use the result screen. */ }
        }
        close();
        refresh();
      }});
    director=instance;instance.start();refresh();
  }
  return {
    get active(){return pendingPlay||!!director},
    /** 空闲期异步预取并预解码下一层过场图片，消除切层瞬间的同步解码毛刺 */
    preloadChapter(index:number){
      if(index!==1&&index!==2)return;
      predecodeSpec(`ch:${index}`,(mod)=>mod.chapterFilmFor(index));
    },
    /** 空闲期异步预取并预解码结局过场图片，不拖慢首屏加载 */
    preloadEnding(winGame:boolean){
      predecodeSpec(winGame?'end:win':'end:lose',(mod)=>mod.endingFilmFor(winGame));
    },
    key(e:KeyboardEvent){
      if(!director&&!pendingPlay)return false;
      if(e.key==='Escape'||e.code==='Space'){
        e.preventDefault();
        if(!director)return true;
        if(!skip.hidden)director.skip();
        else if(!hold)hold=win.setTimeout(()=>director?.skip(),3000);
      }
      return true;
    },
    chapter(index:number){
      if(disposed||(index!==1&&index!==2)||director||pendingPlay||playedInSession.has(index))return;
      playedInSession.add(index);
      pendingPlay=true;
      overlay.setAttribute('aria-label','章节过场');
      overlay.style.display='grid';
      skip.hidden=false;line.hidden=true;
      refresh();
      try{
        const data=JSON.parse(win.localStorage.getItem(seenKey)??'{}');
        const seen=new Set<number>(Array.isArray(data?.seen)?data.seen:[]);
        seen.add(index);win.localStorage.setItem(seenKey,JSON.stringify({v:1,seen:[...seen]}));
      }catch{/* Storage unavailable, play this visit. */}
      void loadFilmModule().then((mod)=>{
        const spec=mod.chapterFilmFor(index);
        if(spec&&!director&&!disposed)playFilm(mod.PixelFilmPlayer,spec,'章节过场',true);
        else if(!director){pendingPlay=false;overlay.style.display='none';refresh();}
      });
    },
    ending(winGame:boolean){
      if(disposed||director||pendingPlay)return;
      const title=winGame?'赎契':'归档';
      pendingPlay=true;
      overlay.setAttribute('aria-label',title);
      overlay.style.display='grid';
      skip.hidden=winGame;line.hidden=true;
      refresh();
      void loadFilmModule().then((mod)=>{
        if(disposed)return;
        playFilm(mod.PixelFilmPlayer,mod.endingFilmFor(winGame),title,false);
      });
    },
    dispose(){disposed=true;close();overlay.remove();win.removeEventListener('keyup',stopHold);win.removeEventListener('blur',stopHold)}
  };
}
