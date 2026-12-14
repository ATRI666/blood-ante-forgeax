import { DEFAULT_MASTER_VOLUME, type SoundEngine } from './original/audio/SoundEngine.ts';
import type { GameSnapshot } from './original/game/GameEngine.ts';

export const settingsKey = 'blood-ante.settings.v1';

export function readSettings(win: { readonly localStorage: Pick<Storage, 'getItem'> } | null) {
  const defaults = { volume: DEFAULT_MASTER_VOLUME, muted: false, quality: 'auto' };
  try {
    const saved = JSON.parse(win?.localStorage.getItem(settingsKey) ?? '{}');
    return {
      volume: typeof saved.volume === 'number' && saved.volume >= 0 && saved.volume <= 1
        ? saved.volume : defaults.volume,
      muted: saved.muted === true,
      quality: typeof saved.quality === 'string' && ['auto', 'high', 'balanced', 'low'].includes(saved.quality)
        ? saved.quality as string : defaults.quality,
    };
  } catch { return defaults; }
}

type AudioState = Pick<GameSnapshot, 'started' | 'phase' | 'paused' | 'trial'>;

export function tableAudio(audio: Pick<SoundEngine, 'suspend' | 'resume'>, pause: () => void) {
  let awaitingPause = false;
  let suspended: boolean | undefined;
  return (state: AudioState | null, hidden: boolean, presenting: boolean) => {
    // 剧情、试局和手册自行控制流程。它们暂停引擎时仍需要播放声音。
    const playing = state?.started && !state.trial && state.phase !== 'victory' && state.phase !== 'gameOver';
    if (!playing || state?.paused) awaitingPause = false;
    if (hidden && playing && !presenting && !state.paused && !awaitingPause) {
      // 切回前台可能早于引擎回传暂停状态，在此期间保持静音。
      awaitingPause = true;
      pause();
    }
    const silent = hidden || (!presenting && (awaitingPause || !!state?.paused));
    if (suspended === silent) return;
    suspended = silent;
    if (silent) audio.suspend();
    else audio.resume();
  };
}
