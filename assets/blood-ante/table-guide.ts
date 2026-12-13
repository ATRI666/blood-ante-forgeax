import { RULES } from './rules.ts';
import { ITEM_CATALOG, TRUMP_CATALOG } from './original/game/GameEngine.ts';

export function guide(root: HTMLElement, save: (volume:number, quality:string)=>void) {
  const doc=root.ownerDocument;
  const style=doc.createElement('style');
  style.textContent=`
  .ba-hud{position:fixed;inset:0;pointer-events:none;color:#efdfc3;font:14px/1.65 "Songti SC",SimSun,serif;text-shadow:0 1px 4px black;padding:max(16px,env(safe-area-inset-top)) max(22px,env(safe-area-inset-left));background:radial-gradient(ellipse at center,transparent 48%,rgba(3,2,2,var(--shade,.38)))}
  .ba-hud>div:not(:last-child):not(:empty){width:fit-content;max-width:62vw;padding:2px 10px;background:linear-gradient(90deg,#0b0807d9,#130f0b63);border-left:2px solid #946c42}
  .ba-hud>div:first-child{font-size:17px;letter-spacing:.11em;color:#efc686}
  .ba-hud>div:nth-child(6){color:#ffd490}
  .ba-hud>div:last-child{position:absolute;right:max(18px,env(safe-area-inset-right));top:max(16px,env(safe-area-inset-top));display:flex;flex-wrap:wrap;justify-content:end;gap:6px;max-width:35vw;max-height:65vh;overflow:auto;pointer-events:auto}
  .ba-hud button,.ba-guide button,.ba-guide select{cursor:pointer;font:inherit;color:#e7d6ba;background:#120f0dec;border:1px solid #86623f;padding:6px 12px;letter-spacing:.08em}
  .ba-hud button:hover,.ba-guide button:hover,.ba-guide [aria-pressed=true],.ba-hud button:focus-visible,.ba-guide button:focus-visible{background:#50251e;color:#ffe0a4;border-color:#dcaf75}
  .ba-hud[data-rest=true]{background:#090705a8;pointer-events:auto}
  .ba-hud[data-rest=true]>div:last-child{inset:50% auto auto 50%;transform:translate(-50%,-50%);width:min(420px,82vw);max-width:none;justify-content:center;background:#110d0afa;padding:26px;border-block:1px solid #99724c}
  .ba-hud[data-rest=true]>div:last-child:before{content:attr(aria-label);width:100%;text-align:center;font-size:22px;letter-spacing:.25em;margin-bottom:14px}
  .ba-hud>nav[hidden]{display:none}
  .ba-hud>nav{position:absolute;left:max(16px,env(safe-area-inset-left));bottom:max(26px,env(safe-area-inset-bottom));display:grid;gap:5px;pointer-events:auto}
  .ba-hud>nav button,.ba-hud[data-rest=false]>div:last-child button{font:12px/1.6 system-ui;color:#c9bda7;padding:5px 10px;border-color:#74543899;background:#110e0bd9}
  .ba-hud>nav input{width:88px;accent-color:#bd9566}
  .ba-hud>nav button:hover,.ba-hud[data-rest=false]>div:last-child button:hover{color:#ffddac;border-color:#cca068;background:#4a251a}
  .ba-hud[data-rest=false]::before,.ba-hud[data-rest=false]::after{font:11px system-ui;letter-spacing:.26em;color:#c9bca8;position:absolute;top:max(15px,env(safe-area-inset-top))}
  .ba-hud[data-rest=false]::before{content:attr(data-title);border-left:26px solid #986643;padding-left:10px;line-height:1px;margin-top:8px}
  .ba-hud[data-rest=false]::after{content:attr(data-round);right:max(18px,env(safe-area-inset-right))}
  .ba-hud[data-rest=false]>div:first-child{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
  .ba-hud[data-rest=false]>div:nth-child(2){margin-top:26px}
  .ba-hud[data-rest=false]>div:nth-child(2),.ba-hud[data-rest=false]>div:nth-child(3){font:12px/1.65 system-ui;color:#b7a995;background:none;border:none;padding-left:0}
  .ba-hud[data-rest=false]>div:last-child{top:max(44px,calc(env(safe-area-inset-top) + 32px));max-width:44vw}
  .ba-guide{color-scheme:dark;scrollbar-color:#73553a #18110d;pointer-events:auto;width:min(620px,84vw);max-height:82dvh;overflow:auto;box-sizing:border-box;padding:clamp(12px,3vw,30px);border:1px solid #976f48;color:#eadcc6;background:#130f0cfb;font:16px/1.65 serif;overscroll-behavior:contain}
  .ba-guide::backdrop{background:#050404bf}
  .ba-guide nav{display:flex;flex-wrap:wrap;gap:6px;position:sticky;top:0;background:#130f0c;padding-bottom:10px}
  .ba-guide strong{color:#edc180;display:block;margin-top:14px}
  .ba-guide p{margin:4px 0 10px}
  .ba-guide label{display:flex;align-items:center;gap:20px;margin-block:18px}
  @media(max-height:520px){.ba-hud{font-size:12px;padding-top:6px}.ba-hud>div:first-child{font-size:14px}.ba-hud button,.ba-guide button{padding:6px}.ba-hud>div:last-child{max-width:39vw;top:6px}.ba-guide{font-size:14px}}
  /* 矮屏仍要让开宿主状态行（#forgeax-status：bottom 8px + 行高 14px），否则主音量滑杆被压住。 */
  @media(max-height:520px){.ba-hud>nav{bottom:max(26px,env(safe-area-inset-bottom));gap:3px;grid-template-columns:repeat(2,auto)}.ba-hud>nav input{grid-column:span 2}.ba-hud[data-rest=false]>div:nth-child(2){margin-top:32px}.ba-hud[data-rest=false]>div:not(:last-child){max-width:48vw}}
  `;
  const dialog=doc.createElement('dialog');
  dialog.className='ba-guide';
  dialog.setAttribute('aria-label','血契手册');
  const nav=doc.createElement('nav'), body=doc.createElement('article');
  dialog.append(nav,body);
  root.append(style,dialog);
  const open=(log:readonly string[],volume:number,quality:string,tab:string,done:()=>void)=>{
    nav.replaceChildren();
    dialog.onclose=done;
    const draw=(page:string)=>{
      body.replaceChildren();
      dialog.scrollTop=0;
      for(const b of nav.querySelectorAll('button')) b.setAttribute('aria-pressed',String(b.textContent===page));
      const row=(title:string,text:string)=>{
        const h=doc.createElement('strong'),p=doc.createElement('p');
        h.textContent=title;p.textContent=text;body.append(h,p);
      };
      if(page==='规则') for(const rule of RULES) row(rule.title,rule.body);
      if(page==='王牌'||page==='道具') for(const entry of Object.values(page==='王牌'?TRUMP_CATALOG:ITEM_CATALOG)) row(entry.name,entry.summary);
      if(page==='记录') row('牌局记录',[...log].reverse().join('\n')||'暂无记录');
      body.style.whiteSpace='pre-line';
      if(page==='设置'){
        const range=doc.createElement('input'),select=doc.createElement('select');
        range.type='range';range.min='0';range.max='100';range.value=String(Math.round(volume*100));
        const label=doc.createElement('label'), q=doc.createElement('label'), value=doc.createElement('output');
        label.append('音量',range,value);value.textContent=range.value+'%';
        for(const [id,title] of Object.entries({auto:'自动',high:'高',balanced:'均衡',low:'低'})) select.add(new Option(title,id));
        select.value=quality;q.append('画质',select);body.append(label,q);
        range.oninput=()=>{value.textContent=range.value+'%';save(volume=Number(range.value)/100,quality)};
        select.onchange=()=>save(volume,quality=select.value);
        row('画面效果','画质控制浮尘与颗粒密度。系统开启减弱动态效果时关闭漂浮动画。');
      }
    };
    for(const title of ['规则','王牌','道具','记录','设置','返回']){
      const b=doc.createElement('button');b.textContent=title;
      b.onclick=()=>title==='返回'?dialog.close():draw(title);nav.append(b);
    }
    draw(tab);dialog.showModal();nav.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus();
  };
  dialog.onkeydown=e=>{
    if(e.key!=='Tab')return;
    const nodes=Array.from(dialog.querySelectorAll<HTMLElement>('button,input,select'));
    const first=nodes[0]!,last=nodes[nodes.length-1]!;
    if(e.target===(e.shiftKey?first:last)){e.preventDefault();(e.shiftKey?last:first).focus()}
  };
  return {open,get visible(){return dialog.open},dispose(){dialog.onclose=null;dialog.remove();style.remove()}};
}
