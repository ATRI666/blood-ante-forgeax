import type {} from '@forgeax/engine/app';
import { definePack, definePackageId } from '@forgeax/engine/pack/source';
import type { Plugin } from '@forgeax/engine/plugin';
import { ok } from '@forgeax/engine/types';
import { SoundEngine } from './original/audio/SoundEngine.ts';
import { attachTableControls } from './table-controls.ts';
import { connectRecordedAudio } from './recorded-audio.ts';
import { attachCorridorControls } from './corridor-controls.ts';
import { sceneChannel, tableChannel, type SceneControlMessage, type TableMessage } from './table-session.ts';

export const frontend: Plugin = {
  name: 'blood-ante/compatibility-frontend',
  inject: ['gameHost'],
  apply(ctx) {
    const host = ctx.gameHost;
    const root = host?.uiRoot;
    const port = host?.presentationPort ?? host?.port;
    if (!root || !port) throw new Error('Blood Ante requires the browser UI and engine message port');
    host.setPointerLockAllowed?.(false);

    ctx.effect(function* () {
      const audio = new SoundEngine();
      yield () => audio.dispose();
      try {
        const prefs=JSON.parse(localStorage.getItem('blood-ante.settings.v1')??'{}');
        audio.setMasterVolume(prefs.muted===true?0:typeof prefs.volume==='number'&&prefs.volume>=0&&prefs.volume<=1?prefs.volume:.9);
      } catch { audio.setMasterVolume(.9); }
      const recordings = connectRecordedAudio(port, audio);
      yield recordings.dispose;
      // Only the local acceptance server opts into reproducible gameplay.
      if (location.origin === 'http://127.0.0.1:4174' || location.origin === 'http://localhost:4174') {
        const values = new URLSearchParams(location.search).getAll('seed');
        const raw = values[0];
        if (values.length === 1 && raw && /^-?\d+$/.test(raw) && Number.isSafeInteger(Number(raw))) {
          port.postMessage({ channel: tableChannel, action: { type: 'localSeed', seed: Number(raw) } } satisfies TableMessage);
        }
      }
      let removeTable: (() => void) | undefined;
      yield attachCorridorControls(root, port, audio, recordings.prepare, (action) => {
        removeTable = attachTableControls(root, port, audio, recordings.prepare, host, action.type==='start');
        if (audio.isReady) audio.startAmbient();
        if (action.type === 'start') {
          // 新开一局：先播入场叙事，引擎 `start` 由导演的 startGame 分镜（34s）下发
          port.postMessage({ channel: sceneChannel, type: 'beginNarrative', mode: 'intro' } satisfies SceneControlMessage);
        } else {
          // 续档：直接进对应层，不重播入场
          port.postMessage({ channel: tableChannel, action } satisfies TableMessage);
        }
      });
      yield () => {
        removeTable?.();
      };
    });
  },
};

export default definePack({
  schemaVersion: '2.0.0',
  plugins: true,
  packageId: definePackageId('359fe1aa-ba15-44c0-a026-808558bb2acc'),
  build: () => ok({
    'plugin/frontend': {
      kind: 'plugin',
      module: { specifier: './frontend.pack.ts', export: 'frontend' },
    },
  }),
});
