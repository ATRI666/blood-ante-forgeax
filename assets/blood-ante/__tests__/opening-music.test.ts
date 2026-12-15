import { expect, it, vi } from 'vitest';
import { startOpeningMusic } from '../flight/music.ts';

function setup(settings = {}, blocked = false) {
  let unlocked = !blocked;
  const ctx = Object.assign(new EventTarget(), {
    state: 'suspended',
    createGain: () => ({ gain: {setTargetAtTime() {}} }),
    createMediaElementSource: () => ({connect: () => ({connect() {}})}),
    resume: vi.fn(async () => { if (unlocked) ctx.state = 'running'; }),
    close: vi.fn(async () => {}),
  });
  const win = Object.assign(new EventTarget(), {
    AbortController, localStorage: {getItem: () => JSON.stringify(settings)},
    AudioContext: class { constructor() { return ctx; } },
  });
  const track = Object.assign(new EventTarget(), {
    paused:true, dataset:{src:'song'}, removeAttribute(){}, remove(){}, load(){},
    play: vi.fn(async () => {
      if (!unlocked) throw new DOMException('blocked','NotAllowedError');
      track.paused = false;
      track.dispatchEvent(new Event('playing'));
    }),
    pause: () => { track.paused = true; },
  });
  const doc = Object.assign(new EventTarget(), {
    defaultView:win, hidden:false, body:{append(){}}, querySelector:()=>track,
  });
  const music = startOpeningMusic(doc as unknown as Document, 'settings', .85)!;
  const done = vi.fn();
  void music.ready.then(done);
  return {music, track, win, ctx, done, unlock:()=>{unlocked=true;}};
}

it('允许自动播放时无需输入即可开启音乐',async()=>{
  const {music,track,ctx}=setup();
  await music.ready;
  expect(ctx.state).toBe('running');
  expect(track.play).toHaveBeenCalledOnce();
  music.dispose();
});

it.each([{muted:true},{volume:0}])('不覆盖已保存的静音或零音量 %j', async settings=>{
  const {music,track,win}=setup(settings);
  await music.ready;
  win.dispatchEvent(new Event('click'));
  expect(track.play).not.toHaveBeenCalled();
  music.dispose();
});

it('拒绝自动播放时只在用户交互后重试，销毁后不再播放',async()=>{
  const {music,track,win,unlock,done}=setup({},true);
  await Promise.resolve();
  expect(done).not.toHaveBeenCalled();
  unlock();
  win.dispatchEvent(new Event('touchend'));
  await music.ready;
  expect(track.paused).toBe(false);
  music.dispose();
  win.dispatchEvent(new Event('click'));
  expect(track.play).toHaveBeenCalledTimes(2);
});

it('媒体在走但音频上下文尚未运行时继续等待',async()=>{
  const {music,track,ctx,done}=setup({},true);
  track.paused=false;
  track.dispatchEvent(new Event('playing'));
  await Promise.resolve();
  expect(done).not.toHaveBeenCalled();
  ctx.state='running';
  ctx.dispatchEvent(new Event('statechange'));
  await music.ready;
  expect(done).toHaveBeenCalledOnce();
  music.dispose();
});

it('媒体解码失败时释放等待',async()=>{
  const {music,track,ctx}=setup({},true);
  track.dispatchEvent(new Event('error'));
  await music.ready;
  expect(ctx.close).toHaveBeenCalledOnce();
});
