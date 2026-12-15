import type { SoundEngine } from './original/audio/SoundEngine.ts';

export const recordedCues = {
  'intro-door': 'preloadIntroDoor',
  'card-place-1': 'preloadCardDeal',
  'supply-tray-slide': 'preloadSupplySlide',
  'chamber-click': 'preloadEmptyClick',
  'plate-drop': 'preloadPlateDrop',
  'rush-scare': 'preloadRushScare',
  'paper-pickup': 'preloadPaperPickup',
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

export function serveRecordedAudio(port: MessagePort, read: ReadClip) {
  let active = true;
  let loading: Promise<RecordedClip[]> | undefined;
  const receive = async ({ data }: MessageEvent<unknown>) => {
    if (data !== request) return;
    loading ??= Promise.all((Object.keys(recordedCues) as RecordedCue[]).map(read));
    try {
      const clips = await loading;
      if (active) port.postMessage({ kind: response, clips });
    } catch (error) {
      loading = undefined;
      if (active) port.postMessage({ kind: response, error: String(error) });
    }
  };
  port.addEventListener('message', receive);
  return () => {
    active = false;
    port.removeEventListener('message', receive);
  };
}

export function connectRecordedAudio(port: MessagePort, sound: SoundEngine) {
  let pending: Promise<void> | undefined;
  const controller = new AbortController();
  const prepare = () => {
    pending ??= new Promise<RecordedClip[]>((resolve, reject) => {
      const subscription = new AbortController();
      const signal = AbortSignal.any([controller.signal, subscription.signal, AbortSignal.timeout(15_000)]);
      if (signal.aborted) {
        reject(signal.reason);
        return;
      }
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      port.addEventListener('message', ({ data }) => {
        if (data?.kind !== response) return;
        if (data.error) reject(new Error(data.error));
        else resolve(data.clips);
        subscription.abort();
      }, { signal });
      port.postMessage(request);
    }).then(async (clips) => {
      const failed = await Promise.all(clips.map(async ({ cue, mime, bytes }) => {
        const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
        try {
          return (await sound[recordedCues[cue]](url)) ? null : cue;
        } finally {
          URL.revokeObjectURL(url);
        }
      }));
      if (failed.some(Boolean)) throw new Error(`音频解码失败：${failed.filter(Boolean).join('、')}`);
    }).catch((error) => {
      pending = undefined;
      throw error;
    });
    return pending;
  };
  return { prepare, dispose: () => controller.abort() };
}
