import { expect, it, vi } from 'vitest';
import { connectRecordedAudio, recordedCues, serveRecordedAudio } from '../recorded-audio.ts';
import type { SoundEngine } from '../original/audio/SoundEngine.ts';

it('走廊仅预热音效，牌局再取结局音乐，重复请求不重复加载', async () => {
  const { port1, port2 } = new MessageChannel();
  const read = vi.fn(async (cue: keyof typeof recordedCues) => ({
    cue, mime: 'audio/wav', bytes: new ArrayBuffer(16),
  }));
  const sound = Object.fromEntries(Object.values(recordedCues).map(k => [k, vi.fn(async () => true)]));
  const stop = serveRecordedAudio(port1, read);
  const audio = connectRecordedAudio(port2, sound as unknown as SoundEngine);
  port1.start();
  port2.start();
  try {
    await Promise.all([audio.prepare(), audio.prepare()]);
    expect(read).not.toHaveBeenCalledWith('regret');
    expect(sound.preloadEndingMusic).not.toHaveBeenCalled();
    expect(sound.preloadPaperPickup).toHaveBeenCalledOnce();
    await Promise.all([audio.prepareEnding(), audio.prepareEnding(), audio.prepare()]);
    expect(sound.preloadEndingMusic).toHaveBeenCalledOnce();
    expect(read).toHaveBeenCalledTimes(Object.keys(recordedCues).length);
  } finally {
    audio.dispose();
    stop();
    port1.close();
    port2.close();
  }
});
