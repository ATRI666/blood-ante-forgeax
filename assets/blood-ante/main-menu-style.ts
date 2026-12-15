export const menuStyle = `
.ba-title{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:safe center;align-items:flex-start;box-sizing:border-box;padding: max(12px,env(safe-area-inset-top)) 0 max(12px,env(safe-area-inset-bottom)) max(8%,env(safe-area-inset-left));color:#f4e7d4;background:radial-gradient(ellipse 42% 73% at 9% 44%,#090609ea 0%,#09060988 54%,transparent 94%);overflow:auto;pointer-events:auto;user-select:none}
.ba-title .mark{font:normal min(6.4vw,11vh)/.92 Georgia,serif;letter-spacing:-.055em;text-shadow:0 3px 24px #100506}
.ba-title .mark span{display:block;color:#d84631;letter-spacing:.02em}
.ba-title .invitation{display:flex;align-items:center;gap:1em;font:normal min(1.7vw,3vh) SimSun,serif;letter-spacing:.85em;margin:1.22em 0 1.44em}
.ba-title .invitation:after{content:"";width:5em;height:1px;background:#ae9374}
.ba-title nav{display:grid;gap:3px;justify-items:start}
.ba-title button{box-sizing:border-box;width:100%;min-width:210px;display:flex;align-items:center;height:clamp(38px,5.55vh,54px);gap:13px;padding:0;margin:0;background:none;border:0;cursor:pointer;touch-action:manipulation;white-space:nowrap;font:normal clamp(14px,1.11vw,20px) "Microsoft YaHei",sans-serif;letter-spacing:.29em;color:#cebeaa;transition:color .18s,text-shadow .22s}
.ba-title button span{transform-origin:left center;transition:transform .21s}
.ba-title button.ba-resume{box-sizing:content-box;padding-bottom:1.16em}
.ba-title .ba-resume span{position:relative;text-align:left}
.ba-title .ba-resume small{position:absolute;top:calc(100% + .18em);left:0;color:#b79a78;font:normal clamp(11px,.8vw,14px)/1.2 "Microsoft YaHei",sans-serif;letter-spacing:.14em;text-shadow:0 1px 4px #080503}
.ba-title .ba-resume[data-active] small{color:#e3bd8b}
.ba-title button:before{box-sizing:content-box;content:"";width:5px;height:5px;transform:rotate(45deg);background:#9d785544;border:1px solid #ad91755e;transition:background .19s,box-shadow .2s,border-color .19s}
.ba-title button:after{content:"";width:64px;height:1px;margin-left:.38em;background:linear-gradient(to right,#a84730,transparent);transform-origin:left;transform:scaleX(0);transition:transform .32s cubic-bezier(.22,.7,.2,1)}
.ba-title button:last-child{color:#988570;font-size:clamp(13px,.98vw,18px);margin-top:10px}
.ba-title button[data-active]{color:#ffe2bc;text-shadow:0 0 15px #b84527}
.ba-title button[data-active] span{transform:scale(1.1)}
.ba-title button[data-active]:before{background:#dc4228;border-color:#fa7145;box-shadow:0 0 11px #db4528}
.ba-title button[data-active]:after{transform:scaleX(1)}
.ba-title button:focus-visible{outline:1px solid #c8935855;outline-offset:4px}
.ba-title.inactive{pointer-events:none}
.ba-menu-dialog{margin:auto;box-sizing:border-box;width:min(420px,100vw - 32px);max-height:calc(100dvh - 32px);overflow-y:auto;padding:clamp(20px,4.2vh,36px);pointer-events:auto;overscroll-behavior:contain;border:1px solid #b4552d70;background:linear-gradient(145deg,#1c1714f7,#0d0e10fa);color:#e4d9c8;box-shadow:0 28px 100px #000d;font:14px/1.6 "Microsoft YaHei",system-ui,sans-serif;color-scheme:dark}
.ba-menu-dialog::backdrop{background:#050304aa;backdrop-filter:blur(8px)}
.ba-menu-dialog h2{font:24px/1.4 SimSun,serif;letter-spacing:.24em;margin:0 0 20px}
.ba-menu-dialog h2:before{content:'';width:7px;height:7px;background:#c1462e;display:inline-block;transform:rotate(45deg);margin-right:14px;vertical-align:middle}
.ba-menu-dialog p{font-size:13px;color:#c4b8a6;letter-spacing:.07em;margin:8px 0}
.ba-menu-dialog .line{min-height:58px;border-top:1px solid #dcc59f1a;display:flex;align-items:center;justify-content:space-between;gap:10px;letter-spacing:.12em}
.ba-menu-dialog .volume{display:flex;align-items:center;gap:10px}
.ba-menu-dialog input{width:clamp(65px,24vw,122px);margin:0;accent-color:#cb7147;cursor:pointer}
.ba-menu-dialog button,.ba-menu-dialog select{border:1px solid #af876666;color:#e0ccb5;background:#17110e;cursor:pointer;font:inherit;letter-spacing:.09em;padding:6px 12px}
.ba-menu-dialog option{background:#17110e}
.ba-menu-dialog footer{display:flex;justify-content:end;gap:12px;margin-top:20px}
.ba-menu-dialog footer button{padding:8px 18px}
.ba-menu-dialog button:hover,.ba-menu-dialog select:hover,.ba-menu-dialog button:focus-visible{border-color:#c37e51;background:#392019;color:#ffedd4}
.ba-menu-dialog .confirm{background:#531e16;border-color:#a94d37}
.ba-menu-dialog .note{font-size:12px;letter-spacing:.04em;color:#b3a38f}
.ba-menu-dialog [role=status]:empty{display:none}
@media(max-width:700px) and (orientation:portrait){
 .ba-title{padding-left:9%;background:linear-gradient(90deg,#090609e8,#09060950 80%,transparent)}
 .ba-title .mark{font-size:min(14vw,10vh)}
 .ba-title .invitation{font-size:16px}
 .ba-title button{height:46px}
}
@media(max-height:540px){
 .ba-title .invitation{margin:.5em 0 .6em;font-size:13px}
 .ba-title button{height:clamp(32px,10.6vh,44px);gap:10px}
 .ba-title nav{gap:1px}
 .ba-title button:last-child{margin-top:3px}
 .ba-menu-dialog .line{min-height:46px}
 .ba-menu-dialog h2{margin-bottom:10px}
 .ba-menu-dialog footer{margin-top:12px}
}
@media(pointer:coarse){.ba-menu-dialog::backdrop{backdrop-filter:none;-webkit-backdrop-filter:none;background:#050304d9}}
@media(prefers-reduced-motion:reduce){.ba-title button,.ba-title button:before,.ba-title button:after,.ba-title button span{transition:none}}
`;
