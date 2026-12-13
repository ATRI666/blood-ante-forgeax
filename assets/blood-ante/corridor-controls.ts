import { CORRIDOR_TYPING_PACE, typingDurations } from './original/narrative/dialogue.ts';
import { readCheckpoint, writeCheckpoint } from './checkpoint.ts';
import { corridorChannel, type CorridorAction, type CorridorEvent } from './corridor-motion.ts';
import type { SoundEngine } from './original/audio/SoundEngine.ts';
import script from './original/data/corridor.json' with { type: 'json' };
import type { TableAction } from './table-session.ts';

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
  let active = true;
  let starting = false;
  let rushCovered = false;
  let skipTimer: number | undefined;
  subtitle.textContent='正在载入走廊…';
  let hold: Animation | undefined;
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
  const resetHold = () => {
    hold?.cancel();hold=undefined;
    if (skipTimer !== undefined) window?.clearTimeout(skipTimer);
    skipTimer = undefined;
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
  const walk = async () => {
    if (starting) return;
    starting = true;
    try {
      await sound.unlock();
      await prepare();
    } catch (error) {
      subtitle.textContent = '音频准备失败：' + String(error);
    }
    if (!active) return;
    if (sound.isReady) sound.startCorridorDrone();
    send({ type: 'walk', reducedMotion: reducedMotion(), showSilhouette: silhouetteUnseen() });
  };
  const detach = () => {
    clearLoading();
    active = false;
    stopLine();
    resetHold();
    port.removeEventListener('message', receive);
    overlay.remove();
  };
  const receive = ({ data }: MessageEvent) => {
    if (data?.channel !== corridorChannel || !data.event) return;
    const event: CorridorEvent = data.event;
    if (event.type === 'line') {
      typeLine(event.text ?? '');
    }
    if (event.type === 'silhouette') {
      try { window?.sessionStorage.setItem(seenKey, '1'); } catch { /* The visual remains once per visit. */ }
    }
    if (event.type === 'audio' && sound.isReady) {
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
    resetHold();
    controls.replaceChildren();
    if (event.phase === 'ready') {
      button(script.cta, () => void walk(), 'inset:0;padding-top:70vh;text-shadow:0 2px 4px #000');
    }
    if (event.phase === 'walk') {
      const skip = button('长按跳过行走', () => {}, 'right:2rem;bottom:2rem');
      const startHold = () => {
        resetHold();
        hold=skip.animate([{boxShadow:'inset 0 -3px #edc688'},{boxShadow:'inset 0 -42px #edc68866'}],{duration:650,fill:'forwards'});
        skipTimer = window?.setTimeout(() => send({ type: 'skip' }), 650); };
      skip.addEventListener('pointerdown', startHold);
      for (const eventName of ['pointerup', 'pointerleave', 'pointercancel', 'keyup', 'blur']) {
        skip.addEventListener(eventName, resetHold);
      }
      skip.addEventListener('keydown', (event) => {
        if ((event.key === 'Enter' || event.key === ' ') && !event.repeat) startHold();
      });
    }
    if (event.phase === 'choose') {
      const half = 'top:0;bottom:0;width:50%;padding-top:62vh;text-shadow:0 2px 4px #000;';
      button(script.doorHints.hoverLeft, () => send({ type: 'door', side: 'L' }), half + 'left:0');
      const right = checkpoint
        ? script.doorHints.hoverRightResume.replace('{n}', String(checkpoint.levelIndex + 1))
        : script.doorHints.hoverRightSealed;
      button(right, () => send({ type: 'door', side: 'R' }), half + 'right:0').disabled = !checkpoint;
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
        onEnter({ type: 'checkpoint', levelIndex: checkpoint.levelIndex, carryOver: checkpoint.carryOver });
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
  send({ type: 'sync', resumeLevel: checkpoint ? checkpoint.levelIndex + 1 : null, reducedMotion: reducedMotion() });
  return detach;
}
