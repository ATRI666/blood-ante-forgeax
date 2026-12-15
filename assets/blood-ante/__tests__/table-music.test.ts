import { it, expect, vi } from 'vitest';
import { TableMusic } from '../table-music.ts';

const hit = {target:'player',chamber:'live',damage:1} as const;
const playing = { started: true, phase: 'playerTurn', player: { hp: 2 } } as const;
function fixture() {
  const node = () => ({
    connect: (to: AudioNode) => to, disconnect: vi.fn(),
    gain: { value: 1, setValueAtTime: vi.fn(), cancelScheduledValues: vi.fn(),
      linearRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn() },
  });
  const source = { ...node(), loop: false, start: vi.fn(), stop: vi.fn() };
  const level = node(), mix = node();
  const ctx = { currentTime: 0, createBufferSource: vi.fn(() => source),
    createGain: vi.fn().mockReturnValueOnce(level).mockReturnValueOnce(mix) };
  const music = new TableMusic(ctx as unknown as AudioContext, node() as unknown as AudioNode);
  const sync = () => music.sync(playing, false, false, false, false);
  return { ctx, music, source, level: level.gain, mix: mix.gain, sync };
}

it('开场、试局、手册不启动，正式牌局淡入且跨回合仅启动一次', () => {
  const {music,source,level,mix,sync} = fixture();
  music.load({} as AudioBuffer);
  music.sync(null,false,false,false,false);
  music.sync(playing,true,false,false,false);
  music.sync(playing,false,true,false,false);
  music.sync(playing,false,false,false,true);
  expect(source.start).not.toHaveBeenCalled();
  expect(music.needsClip).toBe(false);
  sync(); sync();
  expect(source.loop).toBe(true);
  expect(source.start).toHaveBeenCalledOnce();
  expect(level.linearRampToValueAtTime).toHaveBeenLastCalledWith(1,3);
  expect(mix.value).toBe(.11);
  music.sync(playing,false,false,true,false);
  expect(mix.setTargetAtTime).toHaveBeenLastCalledWith(.055,0,.08);
  sync();
  expect(mix.setTargetAtTime).toHaveBeenLastCalledWith(.11,0,.08);
});

it('连续受伤从当前音量重新静音，底层音轨持续播放，死亡取消恢复', () => {
  const {ctx,music,source,level,sync} = fixture();
  sync();
  music.load({} as AudioBuffer);
  for(const now of [5,12,14]) {
    ctx.currentTime = now;
    music.hit(hit,false);
    expect(level.cancelScheduledValues).toHaveBeenLastCalledWith(now);
    music.recover(1299);
    expect(level.linearRampToValueAtTime).toHaveBeenLastCalledWith(0,now+.004);
    ctx.currentTime = now + 1.3;
    music.recover(1300);
    expect(level.setValueAtTime).toHaveBeenLastCalledWith(0,now+1.3);
    const ramps=level.linearRampToValueAtTime.mock.calls.slice(-32);
    expect(ramps[0][0]).toBeLessThan(.01);
    expect(ramps[15][0]).toBeCloseTo(.5);
    expect(ramps[31][0]).toBe(1);
    expect(ramps[31][1]).toBeCloseTo(now+4.5);
    music.recover(1800);
    expect(level.linearRampToValueAtTime).toHaveBeenCalledTimes(32+33*([5,12,14].indexOf(now)+1));
  }
  expect(source.start).toHaveBeenCalledOnce();
  expect(source.stop).not.toHaveBeenCalled();
  ctx.currentTime=16;
  music.hit(hit,false);
  music.sync({...playing,player:{hp:0}},false,false,false,false);
  music.recover(1500);
  expect(source.stop).toHaveBeenCalledWith(16.01);
  expect(level.linearRampToValueAtTime).toHaveBeenLastCalledWith(0,16.01);
});

it('黑场中解码完成仍然静音，跟随暂停后的画面缓入',()=>{
  const {music,ctx,level,sync}=fixture();
  expect(music.needsClip).toBe(false);
  music.sync(playing,true,false,false,false);
  expect(music.needsClip).toBe(false);
  sync();
  expect(music.needsClip).toBe(true);
  music.hit(hit,false);
  music.load({} as AudioBuffer);
  expect(music.needsClip).toBe(false);
  ctx.currentTime=12;
  music.recover(1200);
  expect(level.setValueAtTime).toHaveBeenCalledWith(0,0);
  expect(level.linearRampToValueAtTime).not.toHaveBeenCalled();
  music.recover(1350);
  expect(level.linearRampToValueAtTime).toHaveBeenLastCalledWith(1,15.2);
});

it('对手受击和空膛不中断对局音乐，减少动态效果时也能恢复',()=>{
  const {music,ctx,level,sync}=fixture();
  sync();
  music.load({} as AudioBuffer);
  music.hit({...hit,target:'boss'},false);
  music.hit({...hit,chamber:'blank',damage:0},false);
  expect(level.cancelScheduledValues).not.toHaveBeenCalled();
  ctx.currentTime=5;
  music.hit(hit,true);
  expect(level.setValueAtTime).toHaveBeenLastCalledWith(0,6.3);
  expect(level.linearRampToValueAtTime).toHaveBeenLastCalledWith(1,9.5);
});

it('胜利只淡出一次，退出后迟到的解码不重启音乐', () => {
  const {music,source,sync} = fixture();
  sync();
  music.load({} as AudioBuffer);
  for(let i=0;i<2;i++)music.sync({...playing,phase:'victory'},false,false,false,false);
  expect(source.stop).toHaveBeenCalledExactlyOnceWith(2);
  music.load({} as AudioBuffer);
  expect(source.start).toHaveBeenCalledOnce();
});
