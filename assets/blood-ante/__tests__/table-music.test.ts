import { it, expect, vi } from 'vitest';
import { TableMusic } from '../table-music.ts';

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
  sync(); sync();
  expect(source.loop).toBe(true);
  expect(source.start).toHaveBeenCalledOnce();
  expect(level.linearRampToValueAtTime).toHaveBeenLastCalledWith(1,3);
  expect(mix.value).toBe(.7);
  music.sync(playing,false,false,true,false);
  expect(mix.setTargetAtTime).toHaveBeenLastCalledWith(.35,0,.08);
  sync();
  expect(mix.setTargetAtTime).toHaveBeenLastCalledWith(.7,0,.08);
});

it('连续受伤从当前音量重新静音，底层音轨持续播放，死亡取消恢复', () => {
  const {ctx,music,source,level,sync} = fixture();
  sync();
  music.load({} as AudioBuffer);
  for(const now of [5,12,14]) {
    ctx.currentTime = now;
    music.hit();
    expect(level.cancelScheduledValues).toHaveBeenLastCalledWith(now);
    expect(level.linearRampToValueAtTime).toHaveBeenCalledWith(0,now+.01);
    expect(level.setValueAtTime).toHaveBeenLastCalledWith(0,now+.8);
    expect(level.linearRampToValueAtTime).toHaveBeenLastCalledWith(1,now+4);
  }
  expect(source.start).toHaveBeenCalledOnce();
  expect(source.stop).not.toHaveBeenCalled();
  music.sync({...playing,player:{hp:0}},false,false,false,false);
  expect(source.stop).toHaveBeenCalledWith(14.01);
  expect(level.linearRampToValueAtTime).toHaveBeenLastCalledWith(0,14.01);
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
