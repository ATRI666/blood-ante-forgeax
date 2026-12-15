export const guideStyle = `
.ba-guide.ba-book{
  --red:#842717;--ink:#331c12;--line:#68361288;--gold:#e2bb78;
  --type:Georgia,"Songti SC",SimSun,"Noto Serif CJK SC",serif;
  --pad:clamp(24px,3.4vw,47px);
  --curl:clamp(62px,10.8dvh,94px);
  --head:clamp(39px,8dvh,64px);
  --edge:clamp(6px,.85vw,12px);
  width:min(1090px,96vw,149dvh);height:min(790px,90dvh);
  max-width:none;max-height:none;overflow:visible;background:none;
  border:0;padding:0;margin:auto;isolation:isolate;color:var(--ink);
  font:clamp(14px,2.02dvh,17px)/1.58 var(--type);
}
.ba-guide.ba-book[open]{display:grid;grid-template-rows:clamp(38px,6.8dvh,58px) minmax(0,1fr)}
.ba-book::backdrop{background:radial-gradient(ellipse,#130b0899,#060304eb);backdrop-filter:blur(5px)}
.ba-book button{touch-action:manipulation}
.ba-book button:focus-visible{outline:1px solid currentColor;outline-offset:-4px}
.ba-book header,.ba-book nav{display:flex;align-items:center}
.ba-book header{justify-content:space-between;padding:0 2.2% 0 3.2%;color:#dec9a4;z-index:1}
.ba-book nav{align-self:stretch;align-items:flex-end;gap:6px}
.ba-book header>button{padding:6px 11px;font:14px/1.6 var(--type);letter-spacing:.12em;color:#d9c39f}
.ba-book header>button:hover{color:#ffe3aa;text-shadow:0 0 9px #ffb5659c}
.ba-book .ba-ribbon{
  height:81%;min-width:clamp(110px,11vw,155px);position:relative;
  padding:0 12px;font:bold clamp(13px,1.6dvh,16px) var(--type);letter-spacing:.16em;
  color:#d7b888;border:1px solid #8e633c;border-bottom:0;border-radius:6px 6px 0 0;
  background:linear-gradient(#ffffff0a,#17060080),var(--fibres),#43271c;
  box-shadow:inset 0 0 0 3px #240d0788,inset 0 0 0 4px #c394564a,0 -3px 14px #0007;
  transition:height .18s,color .18s
}
.ba-book .ba-ribbon:before{content:attr(data-volume);font:normal 12px Georgia;letter-spacing:.06em;margin-right:10px;color:#e2b981}
.ba-book .ba-ribbon:hover{color:#ffe4ae;height:90%}
.ba-book .ba-ribbon[aria-pressed=true]{height:100%;color:#ffebbc;border-color:#c68a4d;background:linear-gradient(#aa3924a8,#44050655),var(--fibres),#77180f}
.ba-book .ba-ribbon[aria-pressed=true]:after{content:"";position:absolute;bottom:-4px;left:50%;width:7px;height:7px;background:#f0c27e;transform:rotate(45deg);box-shadow:0 0 0 2px #6d2013}
.ba-book .ba-binding{
  position:relative;min-height:0;isolation:isolate;
  background:linear-gradient(90deg,#1d0a02a1,transparent 8% 46%,#100302b8 50%,transparent 54% 92%,#1d0a02a1),var(--fibres),#542219;
  border:1px solid #885032;border-radius:6px;
  box-shadow:0 3px #260d08,0 9px 14px #000b,0 25px 70px #000c,inset 0 0 0 2px #301309,inset 0 0 0 3px #986034
}
.ba-book .ba-spread{position:absolute;inset:var(--edge) var(--edge) calc(var(--edge) + 3px);background:#301809;box-shadow:0 2px #5d321b,0 3px #c9a16c,0 4px #532d18,0 5px #ab7949,0 7px 6px #150400}
.ba-book .ba-sheet{
  --dir:to right;position:absolute;top:0;left:0;height:100%;width:50%;overflow:hidden;
  display:grid;grid-template-rows:var(--head) minmax(0,1fr) calc(var(--curl)*.72);
  padding:0 var(--pad);isolation:isolate;
  background:
   linear-gradient(var(--dir),#5e2b1161,#90471312 2.5%,transparent 7% 82%,#7e4f2515 91%,#4625084f 97%,#240d059e 100%),
   linear-gradient(#995b274f,transparent 6% 90%,#8b461a38 98%,#743a185c),
   var(--fibres),radial-gradient(ellipse at 45% 42%,#f5dfb0,#ebce94 65%,#c5965e)
}
.ba-book .ba-sheet[data-side=right]{--dir:to left;left:50%;background-position:0 0,0 0,83px 91px,0 0}
.ba-book .ba-single .ba-sheet{width:100%;--dir:to left}
.ba-book .ba-sheet:before,.ba-book .ba-sheet:after{content:"";position:absolute;inset:10px 13px;border:1px solid var(--line);z-index:-1;pointer-events:none}
.ba-book .ba-sheet:after{inset:13px 16px;border-width:1px;border-color:#79452252;background:
  radial-gradient(ellipse at 0 5%,#8c521e29,transparent 23%),
  radial-gradient(ellipse at 98% 97%,#8943192b,transparent 19%),
  radial-gradient(ellipse at 25% 88%,#8b511214,transparent 21%)}
.ba-book .ba-running,.ba-book .ba-folio{display:flex;align-items:center;justify-content:center;gap:.8em;color:#70361c}
.ba-book .ba-running{padding-top:8px;letter-spacing:.35em;font:bold clamp(15px,2.2dvh,21px)/1 var(--type)}
.ba-book .ba-running:before,.ba-book .ba-running:after{content:"";flex:1;height:6px;background:linear-gradient(var(--line),var(--line)) left center/100% 1px no-repeat,linear-gradient(45deg,transparent 25%,#753618 25% 75%,transparent 75%) right center/6px 6px no-repeat}
.ba-book .ba-running:after{transform:scaleX(-1)}
.ba-book .ba-folio{font:italic 13px Georgia;letter-spacing:.15em;padding-bottom:8px}
.ba-book .ba-folio:before,.ba-book .ba-folio:after{content:"";width:29px;height:1px;background:var(--line)}
.ba-book .ba-imprint{position:absolute;right:-.84em;bottom:calc(var(--curl)*.92);width:2.36em;height:2.36em;transform:rotate(-13deg);display:grid;place-items:center;border:.09em solid;border-radius:50%;outline:.04em solid;outline-offset:-.21em;font:bold clamp(36px,6dvh,60px) var(--type);color:#9c180bc2;mix-blend-mode:multiply;opacity:.45;z-index:-1}
.ba-book .ba-sheet[data-side=left] .ba-imprint{display:none}
.ba-book .ba-single .ba-imprint{display:grid}
.ba-book .ba-writing{display:flex;flex-direction:column;gap:clamp(9px,2.15dvh,22px);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#84412387 transparent;touch-action:pan-y}
.ba-book .ba-writing>*{flex:none}
.ba-book .ba-entry+.ba-entry:before{content:"";position:absolute;height:1px;inset:clamp(-17px,-1.7dvh,-6px) 0 auto 0;background:linear-gradient(90deg,#703c1f55,transparent)}
.ba-book [data-chapter=王牌图鉴] .ba-writing{row-gap:clamp(12px,3.6dvh,34px)}
.ba-book [data-chapter=道具图鉴] .ba-writing{row-gap:clamp(14px,3.45dvh,32px)}
.ba-book .ba-rule small{float:left;margin:0 .68em 0 0;padding:0 .2em;min-width:1.75em;border:1px solid #8e2c1f;color:var(--red);text-align:center;font:bold .9em/1.55 Georgia}
.ba-book h3{font:bold 1.21em/1.34 var(--type);letter-spacing:.1em;color:#41190f}
.ba-book .ba-writing p{margin-top:.32em;text-align:justify;line-break:strict}
.ba-book .ba-entry{display:grid;grid-template-columns:3em 1fr;gap:1em;align-items:start;position:relative}
.ba-book .ba-entry>span{font:normal 1.49em/1 Georgia,"Segoe UI Symbol",serif;display:grid;place-items:center;width:2em;height:2.5em;color:var(--red);border:1px solid #853a24;outline:1px solid #853a2459;outline-offset:-4px;background:#7935170d;border-radius:2px;box-shadow:1px 2px #70442126}
.ba-book .ba-entry h3{display:inline}
.ba-book .ba-entry small{color:#83311f;display:inline-block;font:normal .81em/1.5 var(--type);letter-spacing:.1em}
.ba-book .ba-entry h3+small{margin-left:1em;text-transform:uppercase}
.ba-book .ba-entry i{display:block;font-size:.92em;line-height:1.55;margin:.35em 0;color:#754529}
.ba-book .ba-entry i+small{border:1px solid #873d2588;padding:0 .38em}
.ba-book .ba-levels table{width:100%;margin-top:.5em;table-layout:fixed;border-collapse:collapse;text-align:center;font-size:.97em}
.ba-book .ba-levels :is(th,td){border:1px solid #8f522d77;padding:.12em 0}
.ba-book .ba-levels th{font-weight:bold;color:#6a2613;background:#8634100d}
.ba-book .ba-levels thead tr:first-child th{background:#8335191f}
.ba-book .ba-entry i{font-style:italic}
.ba-book .ba-reset{align-self:flex-start;border:1px solid #863923;padding:.4em .85em;font-size:.94em;color:var(--red)}
.ba-book .ba-reset:hover{background:#80311614}
.ba-book .ba-count{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.ba-book .ba-corner{
  position:absolute;bottom:0;width:var(--curl);height:var(--curl);z-index:1;
  touch-action:pan-y;cursor:pointer;isolation:isolate;user-select:none;
  -webkit-tap-highlight-color:transparent;
}
.ba-book .ba-corner:disabled{visibility:hidden;pointer-events:none}
.ba-book .ba-next{right:0}
.ba-book .ba-prev{left:0;transform:scaleX(-1)}
.ba-book .ba-curl{
  position:absolute;inset:0;pointer-events:none;transform-origin:100% 100%;
  transition:transform .25s cubic-bezier(.2,.75,.28,1);
}
.ba-book .ba-curl:before{
  content:"";position:absolute;inset:0;
  clip-path:polygon(0 100%,100% 0,100% 100%);
  background:linear-gradient(135deg,#2d1003 47%,#7b421f 54%,transparent 73%),
    linear-gradient(to left,#56261077,transparent 9%),
    linear-gradient(to top,#713b1f8c,transparent 10%),var(--fibres),#dfb77c;
}
.ba-book .ba-fold{
  position:absolute;inset:0;filter:drop-shadow(-2px -2px 2px #48220888);
  transform-origin:100% 100%;transition:transform .25s ease;
}
.ba-book .ba-fold:before{
  content:"";position:absolute;inset:0;
  clip-path:polygon(0 100%,7% 94%,13% 86%,17% 78%,20% 69%,22% 58%,23% 47%,23% 32%,24% 27%,27% 24%,32% 23%,47% 23%,58% 22%,69% 20%,78% 17%,86% 13%,94% 7%,100% 0,90% 16%,75% 33%,58% 50%,33% 75%,16% 90%);
  background:linear-gradient(135deg,#ac6f32 18%,#ffeab2 29%,#fff2c8 34%,#efd49d 41%,#c0945e 49%,#87542d 54%,#643018 59%),var(--fibres);
  background-blend-mode:multiply;
}
.ba-book .ba-destination{
  position:absolute;right:10%;bottom:10%;display:flex;align-items:center;gap:4px;
  font:bold italic clamp(12px,1.9dvh,17px)/1 Georgia,serif;color:#612413;
  text-shadow:0 1px #ffe4ac;letter-spacing:.02em;
}
.ba-book .ba-prev .ba-destination{transform:scaleX(-1)}
.ba-book .ba-destination:after{content:"";width:.38em;height:.38em;border:solid currentColor;border-width:1.5px 1.5px 0 0;transform:rotate(45deg)}
.ba-book .ba-prev .ba-destination:after{order:-1;transform:rotate(-135deg)}
@media(hover:hover){
  .ba-book .ba-corner:enabled:hover .ba-curl{transform:scale(1.13)}
  .ba-book .ba-corner:enabled:hover .ba-fold{transform:scale(1.065);filter:drop-shadow(-3px -3px 4px #38120594)}
}
.ba-book .ba-corner:focus-visible{outline:none}
.ba-book .ba-corner:focus-visible .ba-destination{outline:1px solid #702111;outline-offset:3px}
.ba-book .ba-corner:enabled:active .ba-curl{transform:scale(1.05);transition-duration:50ms}
.ba-book .ba-turn{position:absolute;inset:0;pointer-events:none;perspective:2800px;z-index:2}
.ba-book .ba-cast{position:absolute;inset:0;background:linear-gradient(90deg,transparent 10%,#35170252 44%,#2d100299 50%,#35170252 56%,transparent 90%)}
.ba-book .ba-strip{position:absolute;left:0;top:0;height:100%;transform-origin:left center;transform-style:preserve-3d}
.ba-book .ba-face{position:absolute;inset:0;overflow:hidden;backface-visibility:hidden}
.ba-book .ba-face+.ba-face{transform:rotateY(180deg)}
@media(max-width:740px){
  .ba-guide.ba-book{width:min(96vw,550px);--curl:clamp(58px,17vw,72px);--pad:clamp(23px,6vw,36px);--edge:6px}
  .ba-book nav{gap:3px}.ba-book .ba-ribbon{min-width:0;padding:0 clamp(8px,3vw,20px);letter-spacing:.08em}
  .ba-book .ba-ribbon:before{display:none}.ba-book header>button{font-size:12px;padding:5px;letter-spacing:0}
  .ba-book .ba-entry{gap:.65em}
}
@media(max-height:585px){
  .ba-guide.ba-book{height:96dvh;--head:36px;--curl:57px;--edge:6px;--pad:24px;font-size:13px}
  .ba-book .ba-sheet:before{inset:5px 8px}.ba-book .ba-sheet:after{inset:8px 11px}
  .ba-book .ba-running{font-size:14px;padding-top:4px}.ba-book .ba-folio{padding-bottom:4px}
}
@media(max-height:540px) and (min-width:741px){.ba-guide.ba-book{width:96vw}}
@media(max-width:355px){.ba-book .ba-ribbon{padding:0 6px;letter-spacing:0}.ba-book header>button{padding:2px;font-size:11px}}
@media(pointer:coarse){.ba-book::backdrop{backdrop-filter:none;-webkit-backdrop-filter:none;background:radial-gradient(ellipse,#130b08d4,#060304f4)}}
@media(prefers-reduced-motion:reduce){.ba-book .ba-ribbon,.ba-book .ba-curl,.ba-book .ba-fold{transition:none}}
`;
