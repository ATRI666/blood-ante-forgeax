// Only mounted after leaving the corridor. Keep the lesson's own layers independent.
export const tableSkin = `
#forgeax-status{display:none!important}
.ba-hud,.ba-guide,.ba-mobile,.ba-item{font:16px/1.5 system-ui,"Segoe UI",Roboto,sans-serif;color:#d9cfbe;pointer-events:auto;box-sizing:border-box;-webkit-font-smoothing:antialiased}
:is(.ba-hud,.ba-guide,.ba-mobile) *{box-sizing:border-box;margin:0;padding:0;font:inherit;color:inherit;background:none;border:0}
:is(.ba-hud,.ba-guide,.ba-mobile) :is(button,select){cursor:pointer}
:is(.ba-hud,.ba-guide,.ba-mobile) [hidden],.ba-hud[hidden]{display:none!important}
.ba-hud{position:fixed;inset:0;pointer-events:none;background:radial-gradient(ellipse at center,transparent 48%,rgba(3,2,2,var(--shade,.38)))}
.ba-hud>header{position:absolute;inset:max(16px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) auto max(16px,env(safe-area-inset-left));display:flex;justify-content:space-between;font-size:11px;letter-spacing:.4em;color:#d9cfbe8c}
.ba-hud>header span:first-child{display:flex;align-items:center;gap:12px}
.ba-hud>header span:first-child:before{content:"";height:1px;width:32px;background:#b4552d80}
.ba-hud>header span+span{letter-spacing:.28em;color:#d9cfbe73}
.ba-hud>nav{position:absolute;left:max(1rem,env(safe-area-inset-left));bottom:max(1rem,env(safe-area-inset-bottom));display:flex;flex-direction:column;align-items:start;gap:8px;pointer-events:auto}
.ba-hud .volume-slider{width:96px}
.ba-hud .ba-live,.ba-hud .ba-keys:not(:focus-within){position:absolute;clip-path:inset(50%);overflow:hidden;width:1px;height:1px;white-space:nowrap}
.ba-hud .ba-keys:focus-within{pointer-events:auto;position:absolute;bottom:16px;left:50%;transform:translateX(-50%);display:flex;flex-wrap:wrap;gap:16px;background:#07090a;padding:12px}
.ba-keys button:focus-visible{outline:1px solid #d97845}
.ba-hud .ba-notice,.ba-hud .ba-hint,.ba-hud .ba-banner{position:absolute;left:50%;transform:translateX(-50%);text-align:center;max-width:90vw;width:max-content}
.ba-notice:empty,.ba-hint:empty,.ba-banner:empty{display:none}
.ba-hud .ba-notice,.ba-hud .ba-hint{padding:6px 12px;background:#000b;border:1px solid #ffffff14;color:#d9cfbea6;font-size:10px;letter-spacing:.15em;border-radius:2px;bottom:128px}
.ba-hud .ba-hint{top:16vh;bottom:auto;border-color:#b4552d4d;color:#db956a}
.ba-hud .ba-banner{top:8%;border:1px solid #b4552d4d;background:#0d1112cc;box-shadow:0 10px 15px #0009;backdrop-filter:blur(8px);padding:12px 32px;font:18px/28px Georgia,serif}
.ba-hud .ba-banner small,.ba-rest small{font:9px/1.5 system-ui;letter-spacing:.45em;color:#d97845bf;text-transform:uppercase}
.ba-hud .ba-banner p{font-size:11px}
.ba-hud .ba-banner footer{font:9px/1.5 system-ui;letter-spacing:.22em;color:#d9cfbe4d;margin-top:6px}
.ba-hud .ba-banner[data-beat=execution]{top:18%;border:0;padding:0;background:none;box-shadow:none;backdrop-filter:none}
.ba-hud .ba-banner[data-beat=execution] small{display:block;font-size:10px;animation:ba-pulse 1.6s ease-in-out infinite}
.ba-hud .ba-banner[data-beat=loot]{top:24%;background:#0d1112e6;box-shadow:0 0 40px #b4552d2e;padding:16px 32px;animation:ba-loot 5.2s ease-out both}
.ba-hud .ba-banner b{font-size:20px;color:#d97845e6;margin-right:8px}
@keyframes ba-pulse{0%,100%{opacity:.35;letter-spacing:.44em}50%{opacity:.9;letter-spacing:.5em}}
@keyframes ba-loot{0%,100%{opacity:0}10%,85%{opacity:1}}
.ba-hud .ba-rest{position:fixed;inset:0;z-index:85;display:flex;overflow:auto;pointer-events:auto;background:#000c;backdrop-filter:blur(8px);text-align:center;padding:16px 24px}
.ba-rest>section,.ba-rest .ba-stack{display:flex;flex-direction:column;align-items:center;gap:20px;margin:auto}
.ba-rest .ba-stack{gap:8px}
.ba-rest small{letter-spacing:.5em;color:#d97845b3}
.ba-rest h2{font:30px/36px Georgia,"Times New Roman",serif;color:#d9cfbee6}
.ba-rest p{font:11px/1.625 system-ui;color:#d9cfbe66;max-width:320px}
.ba-rest label{display:flex;align-items:center;gap:8px;margin-top:4px;font-size:10px;letter-spacing:.2em;color:#d9cfbe66}
.ba-rest select{background:#0009;color:#d9cfbebf;letter-spacing:.15em;padding:4px 8px;border:1px solid #ffffff1a;color-scheme:dark}
.ba-rest option{background:#100e0d}
.ba-rest .ba-stats{gap:24px}
.ba-stats h2{font-size:36px;line-height:40px}
.ba-stats p{max-width:448px;font-size:12px;color:#d9cfbe80}
.ba-stats dl{display:grid;grid-template-columns:repeat(3,1fr);gap:24px;font:10px/1.5 system-ui}
.ba-stats dt{color:#d9cfbe40}
.ba-stats dd{font:16px/24px Georgia,serif;margin-top:4px}
.ba-stats footer{display:flex;gap:12px;margin-top:8px;justify-content:center;flex-wrap:wrap}
.ba-guide{margin:auto;pointer-events:auto;max-height:82dvh;overflow-y:auto;width:min(672px,100% - 32px);max-width:none;padding:24px;background:rgb(13 17 18/.95);border:1px solid #b4552d4d;box-shadow:0 25px 50px -12px #000c;overscroll-behavior:contain}
.ba-guide::backdrop{background:rgb(0 0 0/.78);backdrop-filter:blur(8px)}
.ba-guide header,.ba-guide nav{display:flex;align-items:flex-start;gap:12px}
.ba-guide header{justify-content:space-between}
.ba-guide header button,.ba-guide .ba-reset{color:#d9cfbe66;letter-spacing:.3em;font:12px/16px system-ui;letter-spacing:.3em}
.ba-guide nav button{padding:0 4px 4px;border-bottom:2px solid transparent;letter-spacing:.25em;color:#d9cfbe59}
.ba-guide button:hover{color:#d9cfbecc}
.ba-guide nav button[aria-pressed=true]{color:#d9cfbe;border-color:#d97845}
.ba-guide>div{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:24px;font:12px/1.625 system-ui;color:#d9cfbeb3}
.ba-guide article{display:flex;gap:12px;border:1px solid #ffffff0d;background:#0004;padding:12px}
.ba-guide article>span{font:24px/32px Georgia,serif;color:#d97845cc}
.ba-guide h3{font:14px/20px Georgia,"Times New Roman",serif;color:#d9cfbe}
.ba-guide p,.ba-guide i,.ba-guide small{display:block;margin-top:4px}
.ba-guide article p{color:#ffffffe6}
.ba-guide i{font:italic 11px/1.625 system-ui;color:#d9cfbe66}
.ba-guide small{font:10px/1.5 system-ui;letter-spacing:.2em;color:#d9cfbe4d;text-transform:uppercase}
.ba-guide[data-page=王牌图鉴] article{border-color:#b4552d1a}
.ba-guide[data-page=王牌图鉴] article>span{color:#ffd230cc}
.ba-guide[data-page=王牌图鉴] small{font-family:Georgia,serif;letter-spacing:.16em;margin-top:2px;color:#d9cfbe66}
.ba-guide[data-page=王牌图鉴] article p{color:#d9cfbeb3}
.ba-guide[data-page=规则]>div{gap:16px}
.ba-guide section{border-left:1px solid #b4552d40;padding-left:12px}
.ba-guide section small{margin-top:0;letter-spacing:.3em;color:#d97845b3}
.ba-guide section h3{margin-top:4px;font-size:16px;line-height:24px}
.ba-guide .ba-levels,.ba-guide .ba-reset{grid-column:1/-1}
.ba-guide .ba-levels>div{display:grid;grid-template-columns:repeat(3,1fr);gap:4px}
.ba-guide .ba-levels span{color:#d97845cc}
.ba-guide .ba-reset{justify-self:start;font-size:10px}
.ba-guide[data-page=战报]{width:min(576px,100% - 32px);padding:20px}
.ba-guide[data-page=战报] header{align-items:center}
.ba-guide[data-page=战报] header button{font-size:10px}
.ba-guide h2{font:18px/28px Georgia,serif}
.ba-guide[data-page=战报]>div{display:block;margin-top:16px;color:#d9cfbe8c;text-shadow:0 1px 3px #000e}
.ba-guide[data-page=战报] p{margin-top:6px}
.ba-item{position:fixed;pointer-events:none;z-index:60;max-width:224px;border:1px solid #b4552d66;border-radius:2px;background:#0d1112f2;padding:8px 12px;box-shadow:0 10px 15px #0009;backdrop-filter:blur(8px);font-size:11px;line-height:1.625}
.ba-item strong{font:14px/20px Georgia,serif}
.ba-item small{display:block;color:#d97845;font-size:10px;letter-spacing:.1em;margin-top:2px}
.ba-item i{display:block;margin-top:4px;color:#d9cfbe73}
.ba-item div{margin-top:4px;color:#d9cfbee6}
@media(max-width:639px){.ba-guide>div,.ba-guide .ba-levels>div{grid-template-columns:1fr}.ba-guide{padding:16px}.ba-guide nav{gap:4px}.ba-guide header button{letter-spacing:.08em}.ba-hud>header{letter-spacing:.1em}.ba-hud>header span+span{letter-spacing:.08em}.ba-hud>header span:first-child:before{display:none}}
@media(prefers-reduced-motion:reduce){.ba-hud .ba-banner[data-beat] small,.ba-hud .ba-banner[data-beat]{animation:none}}
:is(.ba-hud,.ba-mobile) .metal-btn {
  position: relative;
  isolation: isolate;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 10rem;
  padding: 0.78rem 1.9rem;
  font-size: 0.7rem;
  letter-spacing: 0.28em;
  text-transform: uppercase;
  color: rgb(226 214 196 / 0.92);
  text-shadow: 0 1px 0 rgb(0 0 0 / 0.8), 0 0 12px rgb(255 200 140 / 0.14);
  border: 1px solid rgb(138 108 70 / 0.62);
  border-radius: 2px;
  background:
    linear-gradient(180deg, rgb(74 64 54 / 0.98) 0%, rgb(42 35 29 / 0.99) 44%, rgb(22 18 15 / 1) 100%);
  box-shadow:
    inset 0 1px 0 rgb(240 214 172 / 0.3),
    inset 0 -2px 3px rgb(0 0 0 / 0.75),
    inset 0 0 30px rgb(0 0 0 / 0.5),
    0 2px 0 rgb(0 0 0 / 0.55),
    0 8px 18px rgb(0 0 0 / 0.6);
  transition: transform 140ms ease, color 140ms ease, border-color 140ms ease, box-shadow 140ms ease;
}

/* brushed streaks + pitted rust flecks */
:is(.ba-hud,.ba-mobile) .metal-btn::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  opacity: 0.65;
  background-image:
    repeating-linear-gradient(97deg, rgb(255 244 224 / 0.05) 0 1px, transparent 1px 3px),
    radial-gradient(circle at 14% 26%, rgb(184 90 46 / 0.3), transparent 42%),
    radial-gradient(circle at 72% 18%, rgb(150 62 30 / 0.22), transparent 32%),
    radial-gradient(circle at 86% 82%, rgb(120 122 132 / 0.16), transparent 40%),
    radial-gradient(circle at 32% 88%, rgb(255 236 200 / 0.07), transparent 36%);
  mix-blend-mode: screen;
}

/* riveted corners */
:is(.ba-hud,.ba-mobile) .metal-btn::before {
  content: '';
  position: absolute;
  inset: 4px;
  z-index: -1;
  border: 1px solid rgb(255 240 214 / 0.055);
  background-image:
    radial-gradient(circle at 2px 2px, rgb(214 186 146 / 0.5) 1.4px, transparent 1.8px),
    radial-gradient(circle at calc(100% - 2px) 2px, rgb(214 186 146 / 0.4) 1.4px, transparent 1.8px),
    radial-gradient(circle at 2px calc(100% - 2px), rgb(214 186 146 / 0.4) 1.4px, transparent 1.8px),
    radial-gradient(circle at calc(100% - 2px) calc(100% - 2px), rgb(214 186 146 / 0.36) 1.4px, transparent 1.8px);
}

:is(.ba-hud,.ba-mobile) .metal-btn:not(.is-disabled):hover {
  transform: translateY(-1px);
  color: rgb(244 232 212 / 1);
  border-color: rgb(198 142 82 / 0.85);
  box-shadow:
    inset 0 1px 0 rgb(255 226 184 / 0.4),
    inset 0 -2px 3px rgb(0 0 0 / 0.75),
    inset 0 0 34px rgb(60 26 12 / 0.5),
    0 2px 0 rgb(0 0 0 / 0.55),
    0 10px 22px rgb(0 0 0 / 0.65),
    0 0 26px rgb(180 85 45 / 0.22);
}

:is(.ba-hud,.ba-mobile) .metal-btn:not(.is-disabled):active {
  transform: translateY(1px);
  box-shadow:
    inset 0 2px 6px rgb(0 0 0 / 0.75),
    inset 0 0 22px rgb(0 0 0 / 0.6);
}

:is(.ba-hud,.ba-mobile) .metal-btn--primary {
  border-color: rgb(196 104 56 / 0.7);
  color: rgb(240 220 192 / 1);
  background:
    linear-gradient(180deg, rgb(88 70 54 / 0.98) 0%, rgb(50 38 29 / 0.99) 46%, rgb(26 19 15 / 1) 100%);
}

:is(.ba-hud,.ba-mobile) .metal-btn--ghost {
  background: rgb(16 14 13 / 0.7);
  box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.05);
}

:is(.ba-hud,.ba-mobile) .metal-btn.is-disabled {
  opacity: 0.34;
  cursor: not-allowed;
  filter: saturate(0.4);
}

:is(.ba-hud,.ba-mobile) .corner-chip {
  padding: 0.35rem 0.7rem;
  font-size: 0.6rem;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  color: rgb(217 207 190 / 0.42);
  border: 1px solid rgb(255 255 255 / 0.07);
  border-radius: 2px;
  background: rgb(8 9 10 / 0.62);
  backdrop-filter: blur(3px);
  transition: color 140ms ease, border-color 140ms ease;
}

:is(.ba-hud,.ba-mobile) .corner-chip:hover {
  color: rgb(217 207 190 / 0.82);
  border-color: rgb(180 85 45 / 0.45);
}

:is(.ba-hud,.ba-mobile) .volume-slider {
  height: 24px;
  appearance: none;
  background: linear-gradient(90deg, rgb(180 85 45 / 0.65), rgb(255 255 255 / 0.12)) center / 100% 2px no-repeat;
  cursor: pointer;
}

:is(.ba-hud,.ba-mobile) .volume-slider:focus-visible {
  outline: 1px solid rgb(180 85 45 / 0.8);
  outline-offset: 3px;
}

:is(.ba-hud,.ba-mobile) .volume-slider::-webkit-slider-thumb {
  appearance: none;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: rgb(217 207 190 / 0.8);
  box-shadow: 0 0 8px rgb(180 85 45 / 0.6);
}

:is(.ba-hud,.ba-mobile) .volume-slider::-moz-range-thumb {
  width: 9px;
  height: 9px;
  border: none;
  border-radius: 50%;
  background: rgb(217 207 190 / 0.8);
}

.ba-mobile .metal-btn{min-height:48px;min-width:0;padding:12px 20px;touch-action:none;font-size:11.52px;pointer-events:auto}
.ba-mobile .metal-btn--primary{border-color:#c45442b8}
.ba-hud.is-touch .corner-chip,.ba-hud.is-touch .volume-slider{min-height:44px}
.ba-hud.is-touch .corner-chip{padding-inline:16px;font-size:10.88px}
@media(max-height:410px){.ba-hud.is-touch>nav{gap:2px;bottom:6px;left:6px}.ba-hud .ba-stack{gap:4px}.ba-hud .ba-stack .metal-btn{padding-block:8px}.ba-hud .ba-rest>section{gap:10px}}
@media(max-width:720px){.ba-mobile .metal-btn{padding:8px 10px}.ba-hud.is-touch .corner-chip{padding-inline:7px}.ba-hud.is-touch .volume-slider{width:78px}}
@media(prefers-reduced-motion:reduce){.ba-hud .metal-btn,.ba-mobile .metal-btn{transition:none}}
`;
