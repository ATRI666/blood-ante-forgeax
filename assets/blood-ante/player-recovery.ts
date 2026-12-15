// The camera, fill light and UI all sample the same pausable scene clock.
const flashMs = 100;
const blackoutMs = 1500;
// Begin bringing the table beat back in the last 300 ms of the blackout.
export const musicReturnMs = flashMs + blackoutMs - 300;
const wakeMs = 2000;
export const visionEndMs = flashMs + wakeMs;
export const downMs = 200;
export const sitUpMs = 2250;
export const sitUpSeconds = 1.6;

export function recoveryFill(ms: number) {
  return 3.8 * Math.max(0, Math.min(1, ms / 500, 1 - (ms - sitUpMs) / (sitUpSeconds * 1000)));
}

/** App.tsx and index.css use separate layers so the flash stays sharp and focus
 * keeps returning after the blackout is gone. Seek instead of running DOM timers. */
export function playerVision(root: HTMLElement) {
  const layers: HTMLElement[] = [];
  const tracks: Animation[] = [];
  function layer(name: string, style: string, frames: Keyframe[], duration: number, delay = 0) {
    const el = root.ownerDocument.createElement('div');
    el.dataset.recovery = name;
    el.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:62;' + style;
    root.append(el);
    const animation = el.animate(frames, { duration, delay });
    animation.pause();
    tracks.push(animation);
    layers.push(el);
  }
  function start() {
    layer('burst', 'opacity:0;mix-blend-mode:screen;background:' +
      'radial-gradient(circle 16vmin at 34% -1%,#fffff8 0%,#ffe8aaf2 35%,#ffaa4680 65%,#ff781e00 85%),' +
      'radial-gradient(circle 56vmin at 34% -8%,#ffd08cbf 0%,#ffa04059 42%,#ff781e00 72%)', [
      { opacity: 1, easing: 'ease-out' }, { offset: .45, opacity: .62, easing: 'ease-out' }, { opacity: 0 },
    ], flashMs);
    layer('blackout', 'background:black;opacity:0', [
      { opacity: 1 }, { offset: .58, opacity: 1, easing: 'ease-out' }, { opacity: 0 },
    ], blackoutMs, flashMs);
    const coarse = root.ownerDocument.defaultView?.matchMedia?.('(pointer: coarse)').matches ?? false;
    if (coarse) {
      // 移动端禁用双层全屏高斯模糊回读，改用零回读暗红晕眩遮罩保持 60fps。
      layer('dazed', 'background:radial-gradient(ellipse at center,rgba(18,8,8,.35) 18%,rgba(6,2,2,.88) 100%);opacity:0', [
        { opacity: 1 }, { offset: .58, opacity: .9, easing: 'ease-out' }, { opacity: 0 },
      ], blackoutMs, flashMs);
      layer('wake', 'background:radial-gradient(ellipse at center,rgba(12,10,9,.22) 25%,rgba(4,3,3,.72) 100%);opacity:0', [
        { opacity: .88 }, { offset: .55, opacity: .6, easing: 'ease-in-out' }, { opacity: 0 },
      ], wakeMs, flashMs);
    } else {
      const dazed = 'blur(22px) saturate(.35) brightness(.5)';
      layer('dazed', '', [
        { backdropFilter: dazed }, { offset: .58, backdropFilter: dazed, easing: 'ease-out' },
        { backdropFilter: 'blur(0.01px) saturate(1) brightness(1)' },
      ], blackoutMs, flashMs);
      layer('wake', '', [
        { backdropFilter: 'blur(16px)' }, { offset: .55, backdropFilter: 'blur(16px)', easing: 'ease-in-out' },
        { backdropFilter: 'blur(0.01px)' },
      ], wakeMs, flashMs);
    }
  }
  function clear() {
    for (const track of tracks) track.cancel();
    for (const el of layers) el.remove();
    tracks.length = layers.length = 0;
  }
  return {
    seek(ms: number) {
      if (ms >= visionEndMs) return clear();
      if (!tracks.length) start();
      for (const track of tracks) track.currentTime = ms;
    },
    clear,
  };
}
