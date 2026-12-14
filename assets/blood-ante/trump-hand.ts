import { paintGlyph } from './trump-voxel.ts';
import { BOSS_TRUMP_INTERVAL_MS, TRUMP_CATALOG, type TrumpId } from './original/game/GameEngine.ts';

export function trumpHand(root: HTMLElement, use: (index: number, trump: TrumpId) => void,
  lesson?: { ready(): boolean; dismiss(): void }) {
  const doc=root.ownerDocument;
  const style=doc.createElement('style');
  style.textContent=`
@keyframes trump-card-in {
  from {
    opacity: 0;
    transform: translateX(110vw) rotate(16deg) scale(0.82);
  }
  to {
    opacity: 1;
    transform: rotate(var(--fan)) translateY(var(--lift)) scale(1);
  }
}

@keyframes trump-card-out {
  from {
    opacity: 1;
    transform: rotate(var(--fan)) translateY(var(--lift)) scale(1);
  }
  to {
    opacity: 0;
    transform: translateX(-110vw) rotate(-18deg) scale(0.86);
  }
}

.trump-card-in {
  animation: trump-card-in 420ms cubic-bezier(0.16, 1, 0.3, 1) both;
}

.trump-card-out {
  animation: trump-card-out 300ms cubic-bezier(0.7, 0, 0.84, 0) both;
}
  .trump-card{display:flex;flex-direction:column;align-items:center;position:relative;width:clamp(132px,15vw,178px);height:clamp(220px,36vh,330px);
    transform-origin:bottom;border:2px solid #fcd34da6;background:#1b1511;color:#e8dbc6;
    padding:14px;box-shadow:0 18px 50px #000b;text-align:center;font-family:serif;box-sizing:border-box}
  .trump-card:hover{z-index:20!important;filter:brightness(1.25)}
  .trump-card:before{content:"";position:absolute;inset:7px;border:1px solid #fde68a40}
  .trump-card span{display:block}
  @media(max-width:420px){.trump-card{width:96px;min-width:96px;height:clamp(200px,30vh,280px);padding:8px}}
  @media(prefers-reduced-motion:reduce){.trump-card{animation-duration:1ms}}
  `;
  const layer=doc.createElement('div');
  layer.setAttribute('role','dialog');
  layer.setAttribute('aria-modal','true');
  root.append(style,layer);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closing=false;
  let enemy=false, guided=false;
  const clear=()=>{
    clearTimeout(timer);
    layer.replaceChildren();
    layer.style.display='none';
    closing=false;
  };
  clear();
  const close=(index?:number,id?:TrumpId)=>{
    if (closing || !layer.childElementCount || (guided && !lesson?.ready())) return;
    closing=true;
    clearTimeout(timer);
    layer.querySelectorAll('.trump-card').forEach(card=>card.classList.replace('trump-card-in','trump-card-out'));
    layer.style.opacity='0';
    timer=setTimeout(()=>{
      clear();
      if (index!==undefined && id) use(index,id);
      else if (guided) lesson?.dismiss();
    },320);
  };
  layer.onpointerdown=e=>{e.stopPropagation();if(e.target===layer) close();};
  layer.onpointerup=e=>e.stopPropagation();
  return {
    get visible(){return layer.childElementCount>0;},
    get player(){return !enemy && layer.childElementCount>0;},
    clear, close,
    show(cards: readonly TrumpId[], boss=false, trial=false) {
      if (!cards.length || (layer.childElementCount && !boss)) return;
      clear();
      enemy=boss;
      guided=trial;
      layer.setAttribute('aria-label',boss?'敌方王牌':'王牌手牌');
      layer.style.cssText='display:flex;position:fixed;inset:0;z-index:100;pointer-events:auto;justify-content:center;overflow:hidden;color:#fde68a;transition:opacity .3s;'+
        (boss?'align-items:flex-start;padding-top:14vh;background:radial-gradient(ellipse at 50% 32%,#0406050a,#0406058c)':'align-items:flex-end;padding-bottom:12vh;background:radial-gradient(ellipse at 50% 58%,#04060520,#040605c2)');
      const heading=doc.createElement('div');
      heading.style.cssText='position:absolute;text-align:center;white-space:pre-line;letter-spacing:.22em;pointer-events:none;top:'+(boss?'5.5vh':'16vh');
      heading.textContent=(boss?'它亮出了一张王牌':'选择王牌')+'\n点击空白处收起 · ESC';
      if (!trial) {
        heading.style.font = (boss ? '14px/20px' : '20px/28px') + ' Georgia,serif';
        heading.style.letterSpacing = '.32em';
        heading.style.color = boss ? '#ffc9c9bf' : '#fee685d9';
        heading.textContent = boss ? '它亮出了一张王牌' : '选择王牌';
        const dismiss = doc.createElement('div');
        dismiss.style.cssText = 'font:10px/1.5 system-ui;letter-spacing:.24em;color:#d9cfbe73;margin-top:'+(boss?4:8)+'px';
        dismiss.textContent = '点击空白处收起 · ESC';
        heading.append(dismiss);
        layer.append(heading);
      }
      const narrow=(doc.defaultView?.innerWidth??1280)<=420;
      cards.forEach((id,i)=>{
        const card=doc.createElement(boss?'div':'button');
        const def=TRUMP_CATALOG[id];
        const offset=i-(cards.length-1)/2;
        card.className='trump-card trump-card-in';
        card.style.setProperty('--fan',(boss?-4:offset*(narrow?2.5:8))+'deg');
        card.style.setProperty('--lift',Math.abs(offset)*(narrow?4:9)+'px');
        card.style.marginLeft=i?(trial?'12px':narrow?'-62px':'-42px'):'0';
        card.style.animationDelay=i*45+'ms';
        card.style.zIndex=String(i+1);
        const line=(text:string,css:string)=>{
          const span=doc.createElement('span');
          span.textContent=text;
          span.style.cssText=css;
          card.append(span);
        };
        if (!trial) {
          card.style.cssText += ';padding:12px;font:16px/1.5 Georgia,serif;cursor:'+(boss?'default':'pointer');
          line('TRUMP','margin-top:12px;font-size:10px;letter-spacing:.28em;color:#fee6858c');
          line(def.glyph,'margin:8px 0;font-size:48px;line-height:1;color:#fee685');
          line(def.name,'font-size:18px;line-height:1.25');
          line(def.enName,'margin-top:2px;font-size:9px;letter-spacing:.16em;text-transform:uppercase;color:#d9cfbe66');
          line(def.summary,'font:11px/1.625 system-ui;margin-top:8px;color:#d9cfbea6;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden');
        } else {
          line('TRUMP','margin-top:12px;font-size:10px;letter-spacing:.28em;color:#fde68a90');
          const icon=doc.createElement('canvas');
          icon.width=256; icon.height=180;
          icon.style.cssText='width:70px;height:49px;flex:none;margin:8px 0';
          icon.setAttribute('aria-label',def.glyph);
          const ink=icon.getContext('2d')!;
          ink.translate(0,-68);
          paintGlyph(ink,def.glyph);
          card.append(icon);
          line(def.name,'font-size:18px');
          line(def.enName,'font-size:9px;letter-spacing:.16em;text-transform:uppercase;opacity:.45');
          line(def.summary,'font-size:11px;line-height:1.6;margin-top:8px;opacity:.7');
        }
        if(!boss){
          card.setAttribute('aria-label','使用'+def.name+'（'+def.enName+'）'+def.summary);
          if (trial && id !== 'go24') {
            card.setAttribute('disabled', '');
            card.style.filter='brightness(.5)';
          } else {
            if (trial) {
              card.style.boxShadow='0 0 22px #ffc45e88';
              card.style.borderColor='#ffe4a8';
              card.style.setProperty('--lift','-1.6vh');
            }
            card.onclick=()=>close(i,id);
          }
        }
        layer.append(card);
      });
      // Allow the 320 ms exit and a short clear frame before a follow-up card.
      if(boss) timer=setTimeout(()=>close(),BOSS_TRUMP_INTERVAL_MS - 500);
    },
    dispose(){clear();layer.remove();style.remove();},
  };
}
