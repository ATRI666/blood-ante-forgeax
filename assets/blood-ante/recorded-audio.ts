import type { SoundEngine } from './original/audio/SoundEngine.ts';

export const recordedCues = {
  'intro-door': 'preloadIntroDoor',
  'card-place-1': 'preloadCardDeal',
  'supply-tray-slide': 'preloadSupplySlide',
  'chamber-click': 'preloadEmptyClick',
  'plate-drop': 'preloadPlateDrop',
  'rush-scare': 'preloadRushScare',
  'paper-pickup': 'preloadPaperPickup',
  'mystery-go-brrrr': 'preloadTableMusic',
  'regret': 'preloadEndingMusic',
  'rat-crossing': 'preloadRatCrossing',
} as const;

export type RecordedCue = keyof typeof recordedCues;

export interface RecordedClip {
  readonly cue: RecordedCue;
  readonly mime: string;
  readonly bytes: ArrayBuffer;
}

const request = 'blood-ante:request-recorded-audio';
const response = 'blood-ante:recorded-audio';

type ReadClip = (cue: RecordedCue) => Promise<RecordedClip>;

type Group = 'effects' | 'ending' | 'table';
const groupOf = (cue: RecordedCue): Group =>
  cue === 'regret' ? 'ending' : cue === 'mystery-go-brrrr' ? 'table' : 'effects';
const cues = Object.keys(recordedCues) as RecordedCue[];

export function serveRecordedAudio(port: MessagePort, read: ReadClip) {
  let active = true;
  const receive = async ({ data }: MessageEvent) => {
    if (data?.kind !== request || (data.group !== 'effects' && data.group !== 'ending' && data.group !== 'table')) return;
    const {group,id} = data;
    const selected = cues.filter(cue => groupOf(cue) === group);
    try {
      const clips = await Promise.all(selected.map(read));
      // read() gives us private copies. Transfer them once and release the
      // worker-side references, especially the long ending track.
      if (active) port.postMessage({kind:response, group, id, clips}, clips.map(clip => clip.bytes));
    } catch (error) {
      if (active) port.postMessage({kind:response, group, id, error:String(error)});
    }
  };
  port.addEventListener('message', receive);
  return () => {
    active = false;
    port.removeEventListener('message', receive);
  };
}

export function connectRecordedAudio(port: MessagePort, sound: SoundEngine) {
  let sequence = 0;
  const pending = new Map<Group, Promise<void>>();
  const controller = new AbortController();
  const prepareGroup = (group: Group) => {
    const current = pending.get(group);
    if (current) return current;
    const id = ++sequence;
    const task = new Promise<RecordedClip[]>((resolve, reject) => {
      const signal = controller.signal;
      if (signal.aborted) return reject(signal.reason);
      const cleanup = () => {
        clearTimeout(timeout);
        signal.removeEventListener('abort', abort);
        port.removeEventListener('message', receive);
      };
      const abort = () => { cleanup(); reject(signal.reason ?? new Error('音频准备超时')); };
      const receive = ({data}: MessageEvent) => {
        if (data?.kind !== response || data.group !== group || data.id !== id) return;
        cleanup();
        if (data.error) reject(new Error(data.error));
        else resolve(data.clips);
      };
      // Older WebViews lack AbortSignal.any and AbortSignal.timeout.
      const timeout = setTimeout(abort, 30000);
      signal.addEventListener('abort', abort);
      port.addEventListener('message', receive);
      port.postMessage({kind:request, group, id});
    }).then(async clips => {
      const decodeOne = async ({ cue, mime, bytes }: RecordedClip) => {
        // Decode the large table track directly from its transferred buffer.
        if (cue === 'mystery-go-brrrr') return (await sound.preloadTableMusic(bytes)) ? null : cue;
        const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
        try {
          return (await sound[recordedCues[cue]](url)) ? null : cue;
        } finally {
          URL.revokeObjectURL(url);
        }
      };
      const coarse = typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches ?? false);
      let failed: (RecordedCue | null)[];
      if (coarse && clips.length > 1) {
        // 移动端逐条错峰解码并让出帧空隙，避免 8 路并发 decodeAudioData 卡死走廊交互主线程。
        failed = [];
        for (const clip of clips) {
          failed.push(await decodeOne(clip));
          await new Promise<void>(r => setTimeout(r, 0));
        }
      } else {
        failed = await Promise.all(clips.map(decodeOne));
      }
      if (failed.some(Boolean)) throw new Error('音频解码失败：' + failed.filter(Boolean).join('、'));
    }).catch(error => {
      pending.delete(group);
      throw error;
    });
    pending.set(group, task);
    return task;
  };
  return {
    prepare: () => prepareGroup('effects'),
    prepareTable: () => prepareGroup('table'),
    prepareEnding: () => prepareGroup('ending'),
    dispose: () => controller.abort(),
  };
}
