import { CORRIDOR_TYPING_PACE, typingDurations } from './original/narrative/dialogue.ts';
import { attachHoldToSkip } from './hold-skip.ts';
import { mainMenu } from './main-menu.ts';
import { readCheckpoint, writeCheckpoint } from './checkpoint.ts';
import { blackoutSeconds, corridorChannel, type CorridorAction, type CorridorEvent } from './corridor-motion.ts';
import type { SoundEngine } from './original/audio/SoundEngine.ts';
import script from './original/data/corridor.json' with { type: 'json' };
import { isTableMessage, type TableAction } from './table-session.ts';
import { watchCorridorFrame } from './resume-frame.ts';

// Keep one indicator mounted across the contract and the walk. Releasing a
// short press drains the ring without sending a skip to the next scene.
function holdToSkip(button: HTMLButtonElement, complete: () => void) {
  return attachHoldToSkip(button, complete, {
    testId: 'corridor-hold-skip',
    ariaLabel: '长按空格或触摸跳过廊道剧情',
    position: 'absolute',
    zIndex: 10,
  }).dispose;
}

// Some hosts render in a separate worker and cannot expose the device here.
export function supportsTableSpots(backend: string | undefined, gpuApi: boolean) {
  return backend === undefined ? gpuApi : backend === 'webgpu' || backend === 'wgpu-native';
}

// A narrow desktop window or a touchscreen laptop still gets the original
// material. iPadOS in desktop mode reports Macintosh with multiple touches.
export function usesMobileTable(agent: string, touches: number) {
  return /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(agent)
    || (/Macintosh/i.test(agent) && touches > 1);
}

export function attachCorridorControls(root: HTMLElement, port: MessagePort, sound: SoundEngine, prepare: () => Promise<void>, onEnter: (action: TableAction) => void, backend?: string) {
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
  const finishPreview = () => doc.documentElement.removeAttribute?.('data-ba-preview');
  const approach = (event: Event) => send({type:'approach',seconds:(event as CustomEvent<number>).detail});
  const landed = () => {
    doc.removeEventListener('ba-flight-approach',approach);
    finishPreview();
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
  let cancelBlackout: (() => void) | undefined;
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
  const button = (label: string, action: (event: MouseEvent) => void, styling: string) => {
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
  // Warm menu sounds after Web Audio unlocks. walk() retries if loading fails.
  const warmMenu = () => {
    if (menu && !starting && sound.isReady) void prepare().catch(() => {});
  };
  let room: 'loading' | 'ready' | 'failed' = 'loading';
  let pendingEntry: CorridorAction | undefined;
  let retryTimer: number | undefined;
  let retryButton: HTMLButtonElement | undefined;
  const showRetry = () => {
    if (!active || !pendingEntry || retryButton) return;
    subtitle.textContent = room === 'failed' ? '牌桌加载失败，请重新加载' : '牌桌加载较慢，可继续等待或重新加载';
    retryButton = button('重新加载', () => window?.location.reload(),
      'left:50%;top:50%;transform:translate(-50%,-50%);padding:1rem;border:1px solid #906842;z-index:2');
  };
  const enterWhenReady = (action: CorridorAction) => {
    if (pendingEntry) return;
    if (room === 'ready') { send(action); return; }
    pendingEntry = action;
    controls.replaceChildren();
    subtitle.textContent = '正在布置牌桌…';
    if (room === 'failed') showRetry();
    else retryTimer = window?.setTimeout(showRetry, 15000);
  };
  let directResume = false;
  let revealFrame = 0;
  let sceneChanged: (() => boolean) | undefined;
  const onVisibility = () => {
    if (menu || !sound.isReady) return; // The menu manages its own exit dialog.
    if (doc.hidden) sound.suspend();
    else sound.resume();
  };
  const walk = async (resume: boolean) => {
    if (starting) return;
    starting = true;
    directResume = resume && !!checkpoint;
    const fade = menu?.fade(directResume);
    // Both resume() and clip decoding may never settle on a mobile WebView.
    // Start them in the gesture, but only the visual fade gates movement.
    void sound.unlock().then(() => {
      if (!active) return;
      if (sound.isReady) {
        if (!directResume) sound.startAmbient();
        sound.startCorridorDrone();
        if (doc.hidden) sound.suspend();
      }
      return prepare();
    }).catch(() => {});
    await fade;
    if (!active) return;
    if (directResume) {
      sceneChanged = watchCorridorFrame(doc.querySelector('canvas'));
      enterWhenReady({type:'resume'});
      return;
    }
    send({ type: 'walk', readPaper:true, reducedMotion: reducedMotion(), showSilhouette: silhouetteUnseen() });
  };
  const detach = () => {
    finishPreview();
    window?.removeEventListener('pointerdown', warmMenu);
    window?.removeEventListener('keydown', warmMenu);
    doc.removeEventListener('visibilitychange', onVisibility);
    doc.removeEventListener('ba-flight-approach',approach);
    doc.removeEventListener('ba-paper-landed', landed);
    window?.cancelAnimationFrame(revealFrame);
    clearLoading();
    cancelBlackout?.();
    window?.clearTimeout(retryTimer);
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
    if (event.type === 'room') {
      finishPreview();
      room = event.state;
      if (pendingEntry) {
        window?.clearTimeout(retryTimer);
        if (room === 'failed') return showRetry();
        retryButton?.remove();
        subtitle.textContent = '';
        const action = pendingEntry;
        pendingEntry = undefined;
        send(action);
      }
      return;
    }
    if (event.type === 'line') {
      typeLine(event.text ?? '');
    }
    if (event.type === 'silhouette') {
      try { window?.sessionStorage.setItem(seenKey, '1'); } catch { /* The visual remains once per visit. */ }
    }
    if (event.type === 'audio' && sound.isReady) {
      if (event.cue === 'rustle') sound.playPaperPickup();
      if (event.cue === 'rat' && !doc.hidden) sound.playRatCrossing(event.direction, event.distant);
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
    if (event.phase === 'black' && cancelBlackout) return;
    cancelBlackout?.();
    cancelBlackout = undefined;
    if(!overlay.dataset.phase){clearLoading();subtitle.textContent="";}
    if(event.phase!=='walk') stopLine();
    overlay.dataset.phase = event.phase;
    const skippable=event.phase==='walk'||event.phase==='contract';
    if(skippable&&removeSkip)return;
    if (!skippable && removeSkip) sound.stopCorridorClips();
    if(event.phase==='ready' && menu)return;
    menu?.dispose();
    menu = undefined;
    removeSkip?.();
    removeSkip=undefined;
    controls.replaceChildren();
    if (event.phase === 'ready') {
      menu = mainMenu(controls, sound, checkpoint ? checkpoint.levelIndex + 1 : null, resume => void walk(resume));
      window?.addEventListener('pointerdown', warmMenu, {once:true});
      window?.addEventListener('keydown', warmMenu, {once:true});
    }
    if (skippable) {
      removeSkip=holdToSkip(button('长按跳过',()=>{},''),()=>send({type:'skip'}));
    }
    if (event.phase === 'choose') {
      const door=(side:'L'|'R',label:string,enabled=true)=>{
        // A release from the skip control must not select a newly mounted door.
        // Keyboard and assistive activation have no pointer press (detail 0).
        let pressedHere = false;
        const zone=button('',event=>{
          if (event.detail > 0 && !pressedHere) return;
          pressedHere = false;
          enterWhenReady({type:'door',side});
        },
          'top:0;bottom:0;width:50%;'+(side==='L'?'left':'right')+':0;cursor:'+(enabled?'pointer':'default'));
        zone.onpointerdown = event => { pressedHere = event.isPrimary && event.button === 0; };
        zone.onpointercancel = () => { pressedHere = false; };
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
      // A hidden tab can suspend Web Animations, and a slow renderer can
      // stall the simulation clock. Bound both waits without starting a second game.
      const timers: number[] = [];
      let fading: Animation | undefined;
      let confirmed = false;
      const later = (ms: number, fn: () => void) => {
        if (window) timers.push(window.setTimeout(fn, ms));
      };
      const covered = () => {
        if (confirmed || !active || overlay.dataset.phase !== 'black') return;
        confirmed = true;
        overlay.style.backgroundColor = '#000';
        fading?.cancel();
        send({type:'covered'});
      };
      cancelBlackout = () => {
        confirmed = true;
        fading?.cancel();
        for (const timer of timers) window?.clearTimeout(timer);
      };
      if (rushCovered || !window) covered();
      else {
        later(650, covered);
        fading = overlay.animate([{ backgroundColor: overlay.style.backgroundColor || '#0000' }, { backgroundColor: '#000' }], { duration: 500, fill: 'forwards' });
        void fading.finished.then(covered, covered);
      }
      later(blackoutSeconds(reducedMotion()) * 1000, () => {
        covered();
        send({type:'blackoutElapsed'});
      });
      // Keep feedback on the UI thread while first-room shaders are compiled.
      if (mobileTable) later(1250, () => {
        subtitle.textContent = '正在进入牌局…';
      });
      later(4500, () => {
        subtitle.textContent = '正在布置牌桌…';
        // Re-request the current phase in case 'done' was lost in transit.
        send({type:'sync',resumeLevel:null,reducedMotion:reducedMotion()});
      });
      later(18000, () => {
        subtitle.textContent = '牌桌加载较慢，可继续等待或重新加载';
        button('重新加载', () => window?.location.reload(),
          'left:50%;top:50%;transform:translate(-50%,-50%);padding:1rem;border:1px solid #906842');
      });
    }
    if (event.phase === 'done') {
      doc.removeEventListener('visibilitychange', onVisibility);
      if (sound.isReady) {
        sound.stopCorridorDrone(0.4);
        if (mobileTable) sound.releaseCorridorBuffers();
      }
      if (event.side === 'R' && checkpoint) {
        if (directResume) {
          overlay.style.cssText = 'position:absolute;inset:0;pointer-events:auto;z-index:120;background:#000';
          if (mobileTable) subtitle.textContent = '正在恢复牌局…';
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
  doc.addEventListener('visibilitychange', onVisibility);
  port.addEventListener('message', receive);
  root.append(overlay);
  port.start();
  const mobileTable = usesMobileTable(window?.navigator?.userAgent ?? '', window?.navigator?.maxTouchPoints ?? 0);
  if (mobileTable && flying && !supportsTableSpots(backend, !!window?.navigator?.gpu)) {
    doc.documentElement.setAttribute('data-ba-preview', '');
  }
  send({ type: 'sync', mobileTable, resumeLevel: checkpoint ? checkpoint.levelIndex + 1 : null, reducedMotion: reducedMotion(), flying, webGpuAvailable: supportsTableSpots(backend, !!window?.navigator?.gpu) });
  return detach;
}
