import { landscapeHint, landscapeStyle } from '../landscape.ts';
import { paintContract } from '../contract-paper.ts';
import { promptStyle } from '../prompt-line.ts';
import { consumeReturn, returnKey } from './return.ts';
import { art } from './art.ts';
import { districts } from './districts.ts';
import { paper } from './paper.ts';
import { director } from './director.ts';
import { startOpeningMusic } from './music.ts';
import { settingsKey } from '../scene-audio.ts';
import { DEFAULT_MASTER_VOLUME } from '../original/audio/SoundEngine.ts';
import { renderer } from './renderer.ts';
import type { StartupUiTemplate } from '@forgeax/engine/devkit/plugin-build';

export const flight: StartupUiTemplate = {
  html: `<div id="ba-flight"><canvas aria-hidden="true"></canvas>
    ${landscapeHint}
    <div data-prompt-line data-return-prompt role="status" hidden>点击屏幕进入游戏</div>
    <div class="flight-meter" hidden role="progressbar" aria-label="正在赴约" aria-valuemin="0" aria-valuemax="100">
      <div class="inscription">血契正在生效<span>···</span><output>0%</output></div>
      <div class="thread"><i></i></div>
    </div>
    <button hidden type="button">重新加载</button>
  </div>`,
  css: `
    ${landscapeStyle}
    ${promptStyle}
    #ba-flight [hidden]{display:none!important}
    html[data-ba-return] #ba-flight,#ba-flight[data-audio-prompt]{cursor:pointer}
    #ba-flight[data-audio-prompt] [data-return-prompt]{
      top:24%;padding:.4em 1em;color:#ffe1b0;letter-spacing:.12em;font-size:clamp(15px,2.7vh,25px);
      background:linear-gradient(90deg,transparent,#120909b8 16%,#120909b8 84%,transparent);
      transition-delay:.25s;transition-duration:.45s
    }
    @media(pointer:coarse) and (orientation:portrait){
      #ba-flight[data-audio-prompt] [data-return-prompt]{top:74%}
    }
    @media(prefers-reduced-motion:reduce){#ba-flight[data-audio-prompt] [data-return-prompt]{transition:none}}
    #ba-flight [data-return-prompt]{z-index:1}
    #forgeax-loading.forgeax-startup-custom {background:transparent;opacity:1!important;overflow:hidden;padding:0;transition:none}
    html[data-ba-flight] #game-ui .ba-title{visibility:hidden}
    #ba-flight{position:fixed;inset:0;overflow:hidden;z-index:2147483646;pointer-events:auto;isolation:isolate;user-select:none;background:#0e0c10;color:#f9d9ac}
    #ba-flight canvas{display:block;width:100%;height:100%;image-rendering:pixelated}
    .flight-meter{position:absolute;width:clamp(184px,17vw,308px);bottom:max(7%,28px);left:50%;transform:translateX(-50%);text-shadow:0 2px 4px #000;transition:opacity .42s}
    .flight-meter .inscription{text-align:left;letter-spacing:.22em;font:clamp(12px,1vw,17px)/2.5 SimSun,serif}
    .flight-meter output{float:right;color:#edbd91;font:normal 1em/2.5 Georgia,serif;letter-spacing:.09em}
    .flight-meter span{animation:ba-ink 1.8s ease-in-out infinite}
    @keyframes ba-ink{50%{opacity:.25}}
    .flight-meter .thread{height:1px;background:#ae805954}
    .flight-meter i{position:relative;height:100%;background:linear-gradient(90deg,#781814,#e75b35,#ffc990);width:0;display:block;transition:width .36s ease-out}
    .flight-meter i:after{position:absolute;content:"";width:6px;height:6px;background:#ffb67b;transform:rotate(45deg);right:-3px;top:-2px;box-shadow:0 0 8px 2px #e53a16}
    #ba-flight button{position:absolute;bottom:2%;right:2%;background:#140c0bdd;border:1px solid #ae805962;letter-spacing:.18em;color:#c4a382;cursor:pointer;font:12px SimSun,serif;padding:10px 14px}
    @media(prefers-reduced-motion:reduce){.flight-meter span{animation:none}.flight-meter i{transition:none}}
  `,
  script: [
    "const doc=screen.document, win=doc.defaultView, shell=screen.root.querySelector('#ba-flight');",
    'const returning=('+consumeReturn.toString()+')(win,'+JSON.stringify(returnKey)+');',
    'let music;try { music=('+startOpeningMusic.toString()+')(doc,'+JSON.stringify(settingsKey)+','+DEFAULT_MASTER_VOLUME+'); } catch(e) { console.warn("开场音乐不可用",e); }',
    "function paintFlight(canvas,aspect,reduced,emit){",
    'const paintContract = '+paintContract.toString()+';',
    art,districts,paper,renderer,"}",director,
  ].join('\n'),
};
