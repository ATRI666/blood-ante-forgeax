import { CORRIDOR_TYPING_PACE, typingDurations } from './original/narrative/dialogue.ts';
import { mainMenu } from './main-menu.ts';
import { readCheckpoint, writeCheckpoint } from './checkpoint.ts';
import { corridorChannel, type CorridorAction, type CorridorEvent } from './corridor-motion.ts';
import type { SoundEngine } from './original/audio/SoundEngine.ts';
import script from './original/data/corridor.json' with { type: 'json' };
import { isTableMessage, type TableAction } from './table-session.ts';
import { watchCorridorFrame } from './resume-frame.ts';

// Keep one indicator mounted across the contract and the walk. Releasing a
// short press drains the ring without sending a skip to the next scene.
function holdToSkip(button: HTMLButtonElement, complete: () => void) {
  const doc=button.ownerDocument, win=doc.defaultView!;
  const circumference=40*Math.PI, holdMs=650, resetMs=220;
  button.dataset.testid='corridor-hold-skip';
  button.dataset.progress='0';
  button.setAttribute('aria-label','长按空格或触摸跳过廊道剧情');
  button.setAttribute('aria-keyshortcuts','Space Enter');
  button.style.cssText+=';right:16px;bottom:4vh;z-index:10;display:flex;align-items:center;gap:8px;padding:0;cursor:pointer;touch-action:none;user-select:none;color:rgba(217,207,190,.65);font:10px Georgia,"Times New Roman",serif;letter-spacing:.24em;white-space:nowrap';
  const ns='http://www.w3.org/2000/svg';
  const svg=doc.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 48 48');
  svg.setAttribute('aria-hidden','true');
  svg.style.cssText='width:48px;height:48px;display:block';
  const ring=(color:string,width:string)=>{
    const c=doc.createElementNS(ns,'circle');
    for(const [k,v] of Object.entries({cx:'24',cy:'24',r:'20',fill:'none',stroke:color,'stroke-width':width}))c.setAttribute(k,v);
    svg.append(c);
    return c;
  };
  ring('currentColor','2').setAttribute('opacity','.45');
  const arc=ring('#d06a45','3.5');
  arc.setAttribute('transform','rotate(-90 24 24)');
  arc.setAttribute('stroke-linecap','round');
  arc.style.strokeDasharray=arc.style.strokeDashoffset=String(circumference);
  button.prepend(svg);

  let frame=0, last=0, progress=0, source:string|undefined, done=false;
  function paint(){
    arc.style.strokeDashoffset=String(circumference*(1-progress));
    button.dataset.progress=String(Math.round(progress*100));
  }
  function tick(now:number){
    frame=0;
    const dt=Math.max(0,now-last);
    last=now;
    progress=Math.max(0,Math.min(1,progress+(source?dt/holdMs:-dt/resetMs)));
    paint();
    if(progress===1){ done=true; complete(); return; }
    if(source||progress>0)frame=win.requestAnimationFrame(tick);
  }
  function start(id:string){
    if(done||source)return;
    source=id;
    last=win.performance.now();
    if(!frame)frame=win.requestAnimationFrame(tick);
  }
  function end(id:string){
    if(source!==id)return;
    source=undefined;
    last=win.performance.now();
  }
  function cancel(){
    win.cancelAnimationFrame(frame);
    frame=progress=0;
    source=undefined;
    paint();
  }
  const key=(e:KeyboardEvent)=>{
    const space=e.code==='Space'||e.key===' ';
    if(!space&&!(e.key==='Enter'&&e.target===button))return;
    if(e.type==='keydown'&&(e.altKey||e.ctrlKey||e.metaKey))return;
    e.preventDefault();
    const id=space?'space':'enter';
    if(e.type==='keyup')end(id);
    else if(!e.repeat)start(id);
  };
  button.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    e.preventDefault();
    button.setPointerCapture(e.pointerId);
    start('pointer'+e.pointerId);
  };
  button.onpointerup=button.onpointercancel=button.onlostpointercapture=e=>end('pointer'+e.pointerId);
  button.oncontextmenu=e=>e.preventDefault();
  button.onblur=()=>end('enter');
  win.addEventListener('keydown',key);
  win.addEventListener('keyup',key);
  win.addEventListener('blur',cancel);
  doc.addEventListener('visibilitychange',cancel);
  return ()=>{
    cancel();
    win.removeEventListener('keydown',key);
    win.removeEventListener('keyup',key);
    win.removeEventListener('blur',cancel);
    doc.removeEventListener('visibilitychange',cancel);
  };
}

export function attachCorridorControls(root: HTMLElement, port: MessagePort, sound: SoundEngine, prepare: () => Promise<void>, onEnter: (action: TableAction) => void) {
  const doc = root.ownerDocument;
  const window = doc.defaultView;
  const checkpoint = readCheckpoint(window);
  const overlay = doc.createElement('section');
  overlay.setAttribute('aria-label', '走廊');
  overlay.style.cssText = 'position:absolute;inset:0;pointer-events:none;color:#eadccd';
  const controls = doc.createElement('div');
  controls.style.cssText = 'position:absolute;inset:0';
  const subtitle = doc.createElement('div');
  const live = doc.createElement('span');
  live.setAttribute('aria-live','polite');
  live.style.cssText='position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden';
  subtitle.setAttribute('aria-hidden','true');
  subtitle.dataset.corridorLine='';
  let frame=0;
  const stopLine=()=>{
    if(frame) window?.cancelAnimationFrame(frame);
    frame=0;
    live.textContent=subtitle.textContent='';
  };
  const typeLine=(text:string)=>{
    stopLine();
    if(!window || !text)return;
    live.textContent=text;
    const chars=[...text], durations=typingDurations(text,CORRIDOR_TYPING_PACE);
    const start=window.performance.now();
    let due=0, count=0;
    const tick=(now:number)=>{
      const before=count;
      while(count<chars.length && now-start>=due) due+=durations[count++]!;
      if(count>before){
        subtitle.textContent=chars.slice(0,count).join('');
        if(before>0 && sound.isReady && CORRIDOR_TYPING_PACE.pauseMs(chars[count-1]!)===null) sound.playTypeTick();
      }
      frame=count<chars.length?window.requestAnimationFrame(tick):0;
    };
    frame=window.requestAnimationFrame(tick);
  };
  subtitle.style.cssText = 'position:absolute;z-index:1;bottom:24vh;inset-inline:0;margin:auto;width:min(36rem,100% - 3rem);font:16px/1.5 "Songti SC",SimSun,serif;letter-spacing:.18em;text-align:center;color:#e8dccbe6;text-shadow:0 2px 4px #000,0 0 12px #000';
  const shade=doc.createElement('div');
  shade.style.cssText='position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at center,transparent 22%,rgba(3,5,4,.18) 60%,rgba(0,0,0,.64) 100%)';
  overlay.append(shade,controls, subtitle, live);
  const send = (action: CorridorAction) => port.postMessage({ channel: corridorChannel, action });
  const approach = (event: Event) => send({type:'approach',seconds:(event as CustomEvent<number>).detail});
  const landed = () => {
    doc.removeEventListener('ba-flight-approach',approach);
    send({type:'paperLanded'});
  };
  const flying = doc.documentElement.hasAttribute('data-ba-flight');
  if (flying) {
    doc.addEventListener('ba-flight-approach',approach);
    doc.addEventListener('ba-paper-landed',landed,{once:true});
  }
  let active = true;
  let starting = false;
  let rushCovered = false;
  let removeSkip: (()=>void) | undefined;
  subtitle.textContent='正在载入走廊…';
  const retry=()=>{
    if(!active||overlay.dataset.phase) return;
    controls.replaceChildren();
    subtitle.textContent='场景尚未就绪，可继续等待或重新加载';
    button('重新加载',()=>window?.location.reload(),'left:50%;top:50%;transform:translate(-50%,-50%);padding:1rem;border:1px solid #906842');
  };
  const timeout=window?.setTimeout(retry,45000);
  window?.addEventListener('error',retry);
  window?.addEventListener('unhandledrejection',retry);
  const clearLoading=()=>{
    window?.clearTimeout(timeout);
    window?.removeEventListener('error',retry);
    window?.removeEventListener('unhandledrejection',retry);
  };
  const button = (label: string, action: () => void, styling: string) => {
    const element = doc.createElement('button');
    element.type = 'button';
    element.textContent = label;
    element.style.cssText = 'position:absolute;border:0;background:transparent;color:inherit;pointer-events:auto;' + styling;
    element.addEventListener('click', action);
    controls.append(element);
    return element;
  };
  const seenKey = 'blood-ante.corridorSilhouetteSeen';
  const silhouetteUnseen = () => {
    try { return window?.sessionStorage.getItem(seenKey) !== '1'; } catch { return false; }
  };
  const reducedMotion = () => window?.matchMedia('(prefers-reduced-motion: reduce)').matches ?? false;
  let menu: ReturnType<typeof mainMenu> | undefined;
  let directResume = false;
  let revealFrame = 0;
  let sceneChanged: (() => boolean) | undefined;
  const walk = async (resume: boolean) => {
    if (starting) return;
    starting = true;
    directResume = resume && !!checkpoint;
    const fade = menu?.fade(directResume);
    try {
      await sound.unlock();
      if (active && sound.isReady) sound.startCorridorDrone();
      await prepare();
    } catch (error) {
      subtitle.textContent = '音频准备失败：' + String(error);
    }
    await fade;
    if (!active) return;
    if (directResume) {
      sceneChanged = watchCorridorFrame(doc.querySelector('canvas'));
      send({type:'resume'});
      return;
    }
    send({ type: 'walk', readPaper:true, reducedMotion: reducedMotion(), showSilhouette: silhouetteUnseen() });
  };
  const detach = () => {
    doc.removeEventListener('ba-flight-approach',approach);
    doc.removeEventListener('ba-paper-landed', landed);
    window?.cancelAnimationFrame(revealFrame);
    clearLoading();
    active = false;
    menu?.dispose();
    menu = undefined;
    stopLine();
    removeSkip?.();
    port.removeEventListener('message', receive);
    overlay.remove();
  };
  const revealTable = () => {
    revealFrame = 0;
    sceneChanged = undefined;
    if (!window || reducedMotion()) return detach();
    const reveal = overlay.animate([{opacity:1},{opacity:0}],{duration:420,easing:'ease-in-out',fill:'forwards'});
    void reveal.finished.then(detach,detach);
  };
  const receive = ({ data }: MessageEvent) => {
    if (directResume && overlay.dataset.phase === 'done' && isTableMessage(data) && 'event' in data) {
      if (!window || !active) return;
      const event = data.event;
      if (event.type === 'checkpoint' && event.resumed && !revealFrame) {
        const start = window.performance.now();
        let next = start;
        const check = (now: number) => {
          // Keep the opaque layer up until the browser actually replaces the
          // corridor. A suspended or unreadable canvas must not trap the player.
          if (now >= next) {
            if (sceneChanged?.() || now - start >= 5000) return revealTable();
            next = now + 80;
          }
          revealFrame = window.requestAnimationFrame(check);
        };
        revealFrame = window.requestAnimationFrame(check);
      }
      if (event.type === 'state' && event.snapshot.phase === 'playerTurn' && revealFrame) {
        window.cancelAnimationFrame(revealFrame);
        revealTable();
      }
      return;
    }
    if (data?.channel !== corridorChannel || !data.event) return;
    const event: CorridorEvent = data.event;
    if (event.type === 'line') {
      typeLine(event.text ?? '');
    }
    if (event.type === 'silhouette') {
      try { window?.sessionStorage.setItem(seenKey, '1'); } catch { /* The visual remains once per visit. */ }
    }
    if (event.type === 'audio' && sound.isReady) {
      if (event.cue === 'rustle') sound.playCardSlide();
      if (event.cue === 'plate') sound.playPlateDrop();
      if (event.cue === 'door') {
        sound.playIntroDoor();
        sound.playTinnitus();
        sound.setCorridorDroneLevel(3.2, 0.6);
      }
      if (event.cue === 'rush') sound.playRushScare();
    }
    if (event.type === 'rushCover') {
      rushCovered = event.opacity>=1;
      overlay.style.backgroundColor = `rgba(0,0,0,${event.opacity})`;
      return;
    }
    if (event.type !== 'phase') return;
    if(!overlay.dataset.phase){clearLoading();subtitle.textContent="";}
    if(event.phase!=='walk') stopLine();
    overlay.dataset.phase = event.phase;
    const skippable=event.phase==='walk'||event.phase==='contract';
    if(skippable&&removeSkip)return;
    if(event.phase==='ready' && menu)return;
    menu?.dispose();
    menu = undefined;
    removeSkip?.();
    removeSkip=undefined;
    controls.replaceChildren();
    if (event.phase === 'ready') {
      menu = mainMenu(controls, sound, checkpoint ? checkpoint.levelIndex + 1 : null, resume => void walk(resume));
    }
    if (skippable) {
      removeSkip=holdToSkip(button('长按跳过',()=>{},''),()=>send({type:'skip'}));
    }
    if (event.phase === 'choose') {
      const door=(side:'L'|'R',label:string,enabled=true)=>{
        const zone=button('',()=>send({type:'door',side}),
          'top:0;bottom:0;width:50%;'+(side==='L'?'left':'right')+':0;cursor:'+(enabled?'pointer':'default'));
        zone.setAttribute('aria-label',label);
        zone.disabled=!enabled;
      };
      door('L',script.doorHints.hoverLeft);
      const right = checkpoint
        ? script.doorHints.hoverRightResume.replace('{n}', String(checkpoint.levelIndex + 1))
        : script.doorHints.hoverRightSealed;
      door('R',right,!!checkpoint);
      const hint=doc.createElement('div');
      hint.dataset.doorPrompt='';
      hint.textContent='点击门进入';
      hint.style.cssText='position:absolute;top:18%;inset-inline:0;text-align:center;pointer-events:none;color:#f1dfbf;font:clamp(16px,2.4vh,28px)/1.6 "Songti SC",SimSun,serif;letter-spacing:.34em;text-indent:.34em;text-shadow:0 1px 5px #0e0704,0 0 14px #120604,0 0 24px #421501';
      controls.append(hint);
      if(!reducedMotion())hint.animate([
        {opacity:0,offset:0},{opacity:1,offset:.21},{opacity:1,offset:.59},
        {opacity:0,offset:.87},{opacity:0,offset:1}
      ],{duration:4800,iterations:Infinity,easing:'ease-in-out'});
    }
    if (event.phase === 'black') {
      const covered=()=>{
        if (!active || overlay.dataset.phase!=='black') return;
        overlay.style.backgroundColor='#000';
        send({type:'covered'});
      };
      if(rushCovered) covered();
      else {
        const fade=overlay.animate([{ backgroundColor: overlay.style.backgroundColor || '#0000' }, { backgroundColor: '#000' }], { duration: 500, fill: 'forwards' });
        void fade.finished.then(covered,covered);
      }
    }
    if (event.phase === 'done') {
      if (sound.isReady) sound.stopCorridorDrone();
      if (event.side === 'R' && checkpoint) {
        if (directResume) {
          overlay.style.cssText = 'position:absolute;inset:0;pointer-events:auto;z-index:120;background:#000';
        }
        onEnter({ type: 'checkpoint', ...checkpoint });
        if (directResume) return;
      } else {
        writeCheckpoint(window, null);
        onEnter({ type: 'start' });
      }
      // The next overlay is mounted synchronously before this one is removed.
      detach();
    }
  };
  port.addEventListener('message', receive);
  root.append(overlay);
  port.start();
  send({ type: 'sync', resumeLevel: checkpoint ? checkpoint.levelIndex + 1 : null, reducedMotion: reducedMotion(), flying });
  return detach;
}
