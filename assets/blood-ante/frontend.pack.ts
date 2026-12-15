import { attachLandscapeHint } from './landscape.ts';
import { readSettings } from './scene-audio.ts';
import type {} from '@forgeax/engine/app';
import { definePack, definePackageId } from '@forgeax/engine/pack/source';
import type { Plugin } from '@forgeax/engine/plugin';
import { ok } from '@forgeax/engine/types';
import { SoundEngine } from './original/audio/SoundEngine.ts';
import { attachTableControls } from './table-controls.ts';
import { connectRecordedAudio } from './recorded-audio.ts';
import { attachCorridorControls, usesMobileTable } from './corridor-controls.ts';
import { installBudget } from './render-budget.ts';
import { tableChannel, type TableMessage } from './table-session.ts';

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
      yield attachLandscapeHint(root, host.controlMode);
      const { muted, volume, quality } = readSettings(root.ownerDocument.defaultView);
      const audio = new SoundEngine({ masterVolume: muted ? 0 : volume });
      yield () => audio.dispose();
      const doc = root.ownerDocument;
      const nav = doc.defaultView?.navigator;
      const mobile = usesMobileTable(nav?.userAgent ?? '', nav?.maxTouchPoints ?? 0);
      const execution = 'execution' in host.app ? host.app.execution : undefined;
      yield installBudget(doc, port, mobile, quality, fps => execution?.setFrameRateLimit(fps));
      const syncPlatform = () => {
        const paused = doc.documentElement.hasAttribute('data-ba-platform-paused');
        port.postMessage({ channel: 'blood-ante.platform', paused });
        if (paused) audio.suspend();
        else if (!doc.hidden && audio.isReady) audio.resume();
      };
      doc.addEventListener('ba-platform-change', syncPlatform);
      if (doc.documentElement.hasAttribute('data-ba-platform-paused')) syncPlatform();
      yield () => doc.removeEventListener('ba-platform-change', syncPlatform);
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
      const backend = host.renderer?.inspect({ fields: ['capabilities'] }).capabilities.backendKind;
      yield attachCorridorControls(root, port, audio, recordings.prepare, (action) => {
        if (!mobile) void recordings.prepareEnding().catch(() => {});
        removeTable = attachTableControls(root, port, audio, recordings.prepare, host, action.type==='start', recordings.prepareTable, mobile ? recordings.prepareEnding : undefined);
        if (audio.isReady) audio.startAmbient();
        if (action.type !== 'start') {
          // 续档：直接进对应层，不重播入场
          port.postMessage({ channel: tableChannel, action } satisfies TableMessage);
        }
      }, backend);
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
