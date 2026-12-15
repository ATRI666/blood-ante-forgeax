import { recordedCues } from '../recorded-audio.ts';
import scenes from '../probe-scenes.json' with { type: 'json' };
import { expect, it, vi } from 'vitest';
import { SoundEngine } from '../original/audio/SoundEngine.ts';
import { readSettings, tableAudio } from '../scene-audio.ts';
import { attachCorridorControls, supportsTableSpots, usesMobileTable } from '../corridor-controls.ts';
import { corridorChannel } from '../corridor-motion.ts';
import { mainMenu } from '../main-menu.ts';

vi.mock('../hold-skip.ts', () => ({ attachHoldToSkip: () => ({ dispose() {} }) }));
vi.mock('../main-menu.ts', () => ({ mainMenu: vi.fn(() => ({ fade: async () => {}, dispose() {} })) }));

it('只对没有有效音量记录的玩家使用 85%，保留零音量、静音和画质', () => {
  const read = (raw: string | null) => readSettings({ localStorage: { getItem: () => raw } });
  expect(new SoundEngine().masterVolume).toBe(.85);
  for (const raw of [null, 'null', 'bad', '{}', '{"volume":2}', '{"volume":"0"}']) {
    expect(read(raw).volume).toBe(.85);
  }
  expect(read('{"volume":0}').volume).toBe(0);
  expect(read('{"volume":0.9,"muted":true,"quality":"low"}')).toEqual({ volume: .9, muted: true, quality: 'low' });
});

const playing = { started: true, phase: 'bossTurn', paused: false } as const;
const paused = { ...playing, paused: true };
function fixture() {
  const sound = { suspend: vi.fn(), resume: vi.fn() };
  const pause = vi.fn();
  return { sound, pause, sync: tableAudio(sound, pause) };
}

it('快速切回时等引擎确认暂停，直到玩家继续才恢复，重复状态不会重复请求', () => {
  const { sound, pause, sync } = fixture();
  sync(playing, true, false);
  sync(playing, true, false);
  sync(playing, false, false);
  sync(paused, false, false);
  expect(pause).toHaveBeenCalledTimes(1);
  expect(sound.suspend).toHaveBeenCalledTimes(1);
  expect(sound.resume).not.toHaveBeenCalled();
  sync(playing, false, false);
  expect(sound.resume).toHaveBeenCalledTimes(1);
});

it('手动暂停时切回仍然无声，打开手册能翻页，关掉后保持暂停', () => {
  const { sound, pause, sync } = fixture();
  sync(paused, false, false);
  sync(paused, true, false);
  sync(paused, false, false);
  expect(sound.resume).not.toHaveBeenCalled();
  sync(paused, false, true);
  expect(sound.resume).toHaveBeenCalledTimes(1);
  sync(paused, false, false);
  expect(sound.suspend).toHaveBeenCalledTimes(2);
  expect(pause).not.toHaveBeenCalled();
});

it('剧情暂停引擎不影响前台声音，后台仍然挂起，试局和终局不发送正式局暂停', () => {
  const { sound, pause, sync } = fixture();
  sync(paused, false, true);
  expect(sound.suspend).not.toHaveBeenCalled();
  sync(paused, true, true);
  sync(paused, false, true);
  expect(sound.suspend).toHaveBeenCalledTimes(1);
  expect(sound.resume).toHaveBeenCalledTimes(2);
  sync(playing, true, true);
  sync({ ...playing, trial: 'lesson' }, true, false);
  sync({ ...playing, phase: 'victory' }, true, false);
  sync({ ...playing, phase: 'gameOver' }, true, false);
  sync({ ...playing, started: false }, true, false);
  expect(pause).not.toHaveBeenCalled();
});

it('从菜单出发才叠加环境声，选门阶段响应后台切换，入桌只淡出走廊低鸣', async () => {
  const doc = Object.assign(new EventTarget(), {
    defaultView: null, hidden: false, documentElement: { hasAttribute: () => false },
    createElement: () => ({
      style: {}, dataset: {}, setAttribute() {}, append() {}, replaceChildren() {}, remove() {},
      addEventListener() {}, animate() {},
    }),
  });
  const root = { ownerDocument: doc, append() {} } as unknown as HTMLElement;
  const port = Object.assign(new EventTarget(), { postMessage() {}, start() {} });
  const phase = (name: string) => port.dispatchEvent(new MessageEvent('message', {
    data: { channel: corridorChannel, event: { type: 'phase', phase: name, side: 'L' } },
  }));
  const sound = {
    isReady: true, unlock: async () => {}, startAmbient: vi.fn(), startCorridorDrone: vi.fn(),
    playPaperPickup: vi.fn(), playRatCrossing: vi.fn(), stopCorridorClips: vi.fn(),
    stopCorridorDrone: vi.fn(), suspend: vi.fn(), resume: vi.fn(),
  };
  const prepare = vi.fn(async () => {});
  const enter = vi.fn();
  attachCorridorControls(root, port as unknown as MessagePort, sound as unknown as SoundEngine, prepare, enter);
  phase('ready');
  expect(sound.startAmbient).not.toHaveBeenCalled();
  vi.mocked(mainMenu).mock.calls.at(-1)![3](false);
  await vi.waitFor(() => expect(prepare).toHaveBeenCalledOnce());
  expect(sound.startAmbient).toHaveBeenCalledOnce();
  expect(sound.startCorridorDrone).toHaveBeenCalledOnce();
  phase('contract');
  const cue = (event: object) => port.dispatchEvent(new MessageEvent('message', {
    data: { channel: corridorChannel, event: { type: 'audio', ...event } },
  }));
  cue({cue:'rustle'});
  expect(sound.playPaperPickup).toHaveBeenCalledOnce();
  phase('walk');
  cue({cue:'rat',direction:1,distant:true});
  expect(sound.playRatCrossing).toHaveBeenCalledWith(1,true);
  expect(sound.stopCorridorClips).not.toHaveBeenCalled();
  phase('choose');
  expect(sound.stopCorridorClips).toHaveBeenCalledOnce();
  const hide = (value: boolean) => { doc.hidden = value; doc.dispatchEvent(new Event('visibilitychange')); };
  hide(true);
  hide(false);
  phase('done');
  expect(sound.stopCorridorDrone).toHaveBeenCalledWith(.4);
  expect(enter).toHaveBeenCalledWith({ type: 'start' });
  hide(true);
  expect(sound.suspend).toHaveBeenCalledOnce();
  expect(sound.resume).toHaveBeenCalledOnce();
});

it('牌局音乐独立注册，仍保留走廊和牌桌音效', () => {
  expect(Object.keys(recordedCues).sort()).toEqual(Object.keys(scenes.audio).sort());
  expect(recordedCues).not.toHaveProperty('roulette-loop');
  expect(recordedCues['mystery-go-brrrr']).toBe('preloadTableMusic');
  expect(recordedCues).toMatchObject({ 'intro-door':'preloadIntroDoor', 'card-place-1':'preloadCardDeal' });
});

it('优先按实际渲染后端选灯，网页无法获取设备时才参考浏览器能力', () => {
  expect(supportsTableSpots('wgpu-webgl2', true)).toBe(false);
  expect(supportsTableSpots('webgpu', true)).toBe(true);
  expect(supportsTableSpots(undefined, false)).toBe(false);
  expect(supportsTableSpots(undefined, true)).toBe(true);
});

it('手机与 iPad 只选轻量贴图，触控电脑与普通浏览器保留原画质', () => {
  expect(usesMobileTable('Mozilla/5.0 (Linux; Android 14; wv)', 0)).toBe(true);
  expect(usesMobileTable('Mozilla/5.0 (iPhone; CPU iPhone OS)', 5)).toBe(true);
  expect(usesMobileTable('Mozilla/5.0 (Macintosh; Intel Mac OS X)', 5)).toBe(true);
  expect(usesMobileTable('Mozilla/5.0 (Windows NT 10.0; Win64)', 10)).toBe(false);
  expect(usesMobileTable('Mozilla/5.0 (Macintosh; Intel Mac OS X)', 0)).toBe(false);
  expect(usesMobileTable('', 0)).toBe(false);
});
