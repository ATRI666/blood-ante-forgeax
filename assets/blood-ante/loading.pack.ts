import type {} from '@forgeax/engine/devkit/plugin-build';
import { music } from './flight/piano.ts';
import type { Plugin } from '@forgeax/engine/plugin';
import { definePack, definePackageId } from '@forgeax/engine/pack/source';
import { ok } from '@forgeax/engine/types';
import { flight } from './flight/screen.ts';

// The build host inlines the cover before the renderer or asset packs start.
export const loading: Plugin = {
  name: 'blood-ante/flight',
  apply(ctx) {
    // StartupUi is inline and precedes the engine's asset catalog.
    const html = flight.html + '<audio hidden loop id="ba-opening-music" data-src="data:audio/mpeg;base64,' + music + '"></audio>';
    // Avoid pulling late-game music with a corridor sound or scene.
    ctx.provide('devkitDelivery', {bundles:{
      desktop: ['assets/blood-ante/models/table_gothic.glb'],
      mobile: ['assets/blood-ante/models/table_mobile.glb'],
      corridor: ['assets/blood-ante/models/corridor-original-runtime.glb'],
      tableMusic: ['assets/blood-ante/audio/mystery-go-brrrr.mp3'],
      ending: ['assets/blood-ante/audio/regret.mp3'],
    }});
    ctx.provide('devkitAppOptions', {
      loadingLabels: {lang:'zh-CN'},
      startupUi: {loading:{...flight,html}},
    });
  },
};

export default definePack({
  schemaVersion:'2.0.0', plugins:true,
  packageId:definePackageId('368867f7-b83f-4d6c-b9aa-b3b0bf86abe9'),
  build:()=>ok({
    'plugin/loading':{
      kind:'plugin', module:{specifier:'./loading.pack.ts',export:'loading'},
    },
  }),
});
