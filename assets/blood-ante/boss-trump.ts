import { TRUMP_CATALOG, type BossTrumpReveal, type TrumpId } from './original/game/GameEngine.ts';

export function enemyTrumpText(id: TrumpId): string {
  switch (id) {
    case 'return': return '对手将自己的最后一张明牌退回牌堆。';
    case 'remove': return '你的最后一张明牌将被退回牌堆。';
    case 'exchange': return '你和对手各自最后一张明牌将互换。';
    case 'destroy': return '你的血注将被移除，目标恢复为 21 点。';
    case 'love': return '你将被迫再抽一张。优先取不爆牌的最大牌，否则取最小牌。';
    case 'happiness': return '你和对手各抽一张王牌。';
    case 'go24': case 'go27': return '本局目标改为 ' + id.slice(2) + ' 点，双方重新行动。';
    default: return '对手将抽取数字 ' + id.slice(4) + '。若牌堆中已无此牌，则无效。';
  }
}

const styleText = `
@keyframes ba-enemy-flip{
  0%{transform:translate(-24vh,6vh) scale(.16) rotateZ(-20deg) rotateY(-145deg);opacity:0}
  22%{opacity:1}
  75%{transform:translate(0,-1vh) scale(1.04) rotateZ(2deg) rotateY(6deg)}
  100%{transform:none}
}
@keyframes ba-enemy-shade{from{opacity:0}to{opacity:1}}
.ba-reveal[hidden]{display:none!important}
.ba-reveal{
  position:fixed;inset:0;z-index:110;width:100%;height:100%;box-sizing:border-box;
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(9px,3vh,32px);
  appearance:none;margin:0;padding:0;border:0;cursor:pointer;touch-action:manipulation;
  color:#f6dbc3;background:radial-gradient(ellipse,#28070742,#090303bb 68%,#050202db);
  pointer-events:auto;user-select:none;perspective:980px;text-align:center;
  font-family:Georgia,"Songti SC",SimSun,serif;animation:ba-enemy-shade .2s both
}
.ba-reveal:focus-visible{outline:2px solid #d89c6b;outline-offset:-5px}
.ba-reveal>span{display:flex;align-items:center;justify-content:center}
.ba-reveal .ba-enemy-title{
  color:#ffcab2;letter-spacing:.26em;font-weight:bold;font-size:clamp(15px,3vh,26px);
  text-shadow:0 2px 4px black,0 0 15px #ff412388;gap:1em
}
.ba-enemy-title:before,.ba-enemy-title:after{content:"";width:9vh;height:1px;background:linear-gradient(90deg,transparent,#dd7155)}
.ba-enemy-title:after{transform:scaleX(-1)}
.ba-reveal .ba-enemy-card{
  --unit:clamp(12px,2.2vh,18px);position:relative;box-sizing:border-box;
  flex-direction:column;gap:.48em;font-size:var(--unit);padding:1.5em 1.35em;
  width:min(80vw,15.7em);height:min(66vh,22.2em);
  background:repeating-linear-gradient(127deg,#ecb99906 0 1px,transparent 1px 4px),
    radial-gradient(ellipse at 48% 31%,#69201c,#310e10 54%,#19090afa);
  border:2px solid #cc6d52;border-radius:.32em;
  box-shadow:inset 0 0 2em #100204,0 1em 3em #000d,0 0 2.3em #c62a2366;
  animation:ba-enemy-flip .48s cubic-bezier(.22,.72,.22,1) both
}
.ba-enemy-card:before,.ba-enemy-card:after{content:"";position:absolute;inset:.36em;border:1px solid #d58a6080}
.ba-enemy-card:after{inset:.59em;border:1px solid #df7b522e}
.ba-enemy-card small{color:#e4a184;letter-spacing:.32em;font-size:.69em}
.ba-enemy-card b{font-size:1.57em;letter-spacing:.11em;line-height:1.2;color:#ffe5bd}
.ba-enemy-card i{
  font:700 4.1em/1 Georgia,serif;color:#ffc699;text-shadow:0 .05em #7c170e,0 0 .38em #e64c4290;
  display:grid;place-items:center;width:1.6em;height:1.6em;position:relative;margin:.12em 0
}
.ba-enemy-card i:before,.ba-enemy-card i:after{
  content:"";position:absolute;inset:.15em;transform:rotate(45deg);border:1px solid #dd805b88
}
.ba-enemy-card i:after{transform:rotate(45deg) scale(.91);border-color:#e6986555}
.ba-enemy-card em{
  margin-top:.45em;border-top:1px solid #e1996d66;padding-top:.72em;
  font:normal .93em/1.58 system-ui,sans-serif;color:#f1d7c2;text-wrap:balance
}
.ba-reveal .ba-enemy-continue{font:clamp(13px,2.1vh,18px)/1.4 system-ui,sans-serif;letter-spacing:.18em;color:#f5d9bc;text-shadow:0 2px 6px #000}
@media(max-height:480px){
  .ba-reveal .ba-enemy-card{font-size:12px;height:min(68vh,250px);width:202px;gap:.32em;padding:1em 1.25em}
  .ba-enemy-card i{font-size:3.1em}.ba-enemy-card em{font-size:12px;line-height:1.42}
}
@media(max-height:345px){.ba-enemy-card small{display:none}.ba-enemy-card i{font-size:2.3em}}
@media(prefers-reduced-motion:reduce){.ba-reveal,.ba-reveal .ba-enemy-card{animation:none}}
`;

export function bossTrumpOverlay(root: HTMLElement, acknowledge: (id: number) => void, flip: () => void) {
  const doc = root.ownerDocument;
  const style = doc.createElement('style');
  style.textContent = styleText;
  // One button covers the whole viewport, including every nested part of the card.
  const layer = doc.createElement('button');
  layer.type = 'button';
  layer.className = 'ba-reveal';
  layer.hidden = true;
  const add = (parent: HTMLElement, tag: string, text = '', cls = '') => {
    const node = doc.createElement(tag);
    node.className = cls;
    node.textContent = text;
    parent.append(node);
    return node;
  };
  add(layer, 'span', '对手使用了王牌', 'ba-enemy-title');
  const card = add(layer, 'span', '', 'ba-enemy-card');
  add(card, 'small', 'TRUMP');
  const glyph = add(card, 'i');
  glyph.setAttribute('aria-hidden', 'true');
  const title = add(card, 'b');
  const subtitle = add(card, 'small');
  const description = add(card, 'em');
  add(layer, 'span', '点击屏幕任意处继续', 'ba-enemy-continue');
  root.append(style, layer);
  let current: number | undefined;
  let exit: Animation | undefined;
  const clear = () => {
    current = undefined;
    exit?.cancel();
    exit = undefined;
    layer.hidden = true;
  };
  const confirm = () => {
    if (layer.hidden || current === undefined || exit) return;
    const id = current;
    const reduced = doc.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches;
    exit = layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: reduced ? 0 : 180, fill: 'forwards' });
    exit.onfinish = () => {
      if (current === id) acknowledge(id);
    };
  };
  layer.onpointerdown = layer.onpointerup = event => event.stopPropagation();
  layer.onclick = event => { event.stopPropagation(); confirm(); };
  return {
    get visible() { return !layer.hidden; },
    confirm,
    sync(reveal: BossTrumpReveal | undefined, blocked: boolean) {
      if (!reveal) {
        if (current !== undefined) clear();
        return;
      }
      if (current !== reveal.id) {
        clear();
        const def = TRUMP_CATALOG[reveal.trump];
        title.textContent = def.name;
        subtitle.textContent = def.enName.toUpperCase();
        description.textContent = enemyTrumpText(reveal.trump);
        glyph.textContent = def.glyph;
        current = reveal.id;
        flip();
      }
      if (blocked && exit) { exit.cancel(); exit = undefined; }
      layer.hidden = blocked;
      if (!blocked && doc.activeElement !== layer) layer.focus({preventScroll:true});
    },
    dispose() { clear(); layer.remove(); style.remove(); },
  };
}
