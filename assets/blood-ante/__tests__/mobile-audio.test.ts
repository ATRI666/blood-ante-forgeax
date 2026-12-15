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
    expect(read).not.toHaveBeenCalledWith('mystery-go-brrrr');
    expect(sound.preloadEndingMusic).not.toHaveBeenCalled();
    expect(sound.preloadPaperPickup).toHaveBeenCalledOnce();
    await Promise.all([audio.prepareEnding(), audio.prepareEnding(), audio.prepare()]);
    expect(sound.preloadEndingMusic).toHaveBeenCalledOnce();
    expect(sound.preloadTableMusic).not.toHaveBeenCalled();
    await Promise.all([audio.prepareTable(),audio.prepareTable()]);
    expect(sound.preloadTableMusic).toHaveBeenCalledOnce();
    expect(sound.preloadTableMusic).toHaveBeenCalledWith(expect.any(ArrayBuffer));
    expect(read).toHaveBeenCalledTimes(Object.keys(recordedCues).length);
  } finally {
    audio.dispose();
    stop();
    port1.close();
    port2.close();
  }
});

it('对局音频解码失败可重试，不干扰音效和结局音乐',async()=>{
  const {port1,port2}=new MessageChannel();
  const read=vi.fn(async (cue:keyof typeof recordedCues)=>({cue,mime:'audio/mpeg',bytes:new ArrayBuffer(16)}));
  const sound=Object.fromEntries(Object.values(recordedCues).map(k=>[k,vi.fn(async()=>true)]));
  sound.preloadTableMusic.mockResolvedValueOnce(false);
  const stop=serveRecordedAudio(port1,read);
  const client=connectRecordedAudio(port2,sound as unknown as SoundEngine);
  port1.start();
  port2.start();
  try{
    await expect(client.prepareTable()).rejects.toThrow('mystery-go-brrrr');
    await Promise.all([client.prepare(),client.prepareEnding(),client.prepareTable()]);
    expect(sound.preloadTableMusic).toHaveBeenCalledTimes(2);
    expect(sound.preloadEndingMusic).toHaveBeenCalledOnce();
    expect(sound.preloadCardDeal).toHaveBeenCalledOnce();
  }finally{
    client.dispose();
    stop();
    port1.close();
    port2.close();
  }
});

it('触屏对局只在 32 kHz 离线解码一次，桌面沿用输出采样率', async()=>{
  const {SoundEngine: Engine}=await import('../original/audio/SoundEngine.ts');
  for(const coarse of [true,false]){
    const compact=vi.fn(async()=>({duration:150}));
    const full=vi.fn(async()=>({duration:150}));
    const sound=new Engine();
    const context={sampleRate:48000,decodeAudioData:full};
    Object.assign(sound,{ctx:context,tableMusic:{load:vi.fn()}});
    vi.stubGlobal('window',{matchMedia:()=>({matches:coarse})});
    vi.stubGlobal('OfflineAudioContext',class {
      constructor(channels:number,length:number,rate:number){
        expect([channels,length,rate]).toEqual([2,1,32000]);
      }
      decodeAudioData=compact;
    });
    try{
      expect(await sound.preloadTableMusic(new ArrayBuffer(32))).toBe(true);
      expect(compact).toHaveBeenCalledTimes(coarse?1:0);
      expect(full).toHaveBeenCalledTimes(coarse?0:1);
      expect(sound.tableMusic?.load).toHaveBeenCalledOnce();
    }finally{
      vi.unstubAllGlobals();
    }
  }
});
