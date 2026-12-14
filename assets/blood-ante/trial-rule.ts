import { ruleFadeIn, ruleFadeOut } from './trial-dialogue.ts';

// A single, non-interactive line. Leave the canvas and the normal hand clickable.
export function trialRule(root: HTMLElement) {
  const doc = root.ownerDocument;
  const text = doc.createElement('div'), veil = doc.createElement('div'), style = doc.createElement('style');
  // Only passive cues own this transparent hit surface. A physical click
  // cannot also start on the canvas or a card behind the current cue.
  const surface = doc.createElement('div');
  surface.setAttribute('aria-hidden', 'true');
  surface.style.cssText = 'position:fixed;inset:0;z-index:105;touch-action:manipulation;pointer-events:none';
  let advance: (() => void) | undefined, pressed: typeof advance;
  surface.onpointerdown = e => {
    e.stopPropagation();
    if (e.isPrimary && e.button === 0) {
      pressed = advance;
      surface.setPointerCapture?.(e.pointerId);
    }
  };
  surface.onpointerup = e => e.stopPropagation();
  surface.onpointercancel = () => { pressed = undefined; };
  surface.onclick = e => {
    e.stopPropagation();
    e.preventDefault();
    const action = pressed;
    pressed = undefined;
    if (action && action === advance && e.button === 0) action();
  };
  text.dataset.trialRule = '';
  text.setAttribute('role','status');
  text.setAttribute('aria-atomic','true');
  veil.dataset.trialBlack = '';
  veil.setAttribute('aria-hidden','true');
  style.textContent = `
    [data-trial-rule],[data-trial-black]{position:fixed;pointer-events:none;opacity:0}
    [data-trial-rule]{z-index:102;left:50%;top:23%;transform:translate(-50%,-50%);white-space:nowrap;
      font:clamp(12px,min(2.55vh,3.1vw),26px)/1.6 "Songti SC",SimSun,serif;letter-spacing:.1em;
      color:#e4d8bf;text-shadow:0 1px 3px #000,0 1px 8px #000,0 0 16px #000;filter:blur(4px);
      transition:opacity ${ruleFadeOut}ms ease,filter ${ruleFadeOut}ms ease}
    [data-trial-rule].visible{opacity:1;filter:blur(0);transition-duration:${ruleFadeIn}ms}
    [data-trial-rule] em{color:#d7ad64;font-style:normal}
    [data-trial-rule] .danger{color:#ee8372}
    [data-trial-black]{inset:0;background:#030202;transition:opacity .5s;z-index:104}
    [data-trial-black].visible{opacity:1}
    @media(prefers-reduced-motion:reduce){
      [data-trial-rule],[data-trial-rule].visible,[data-trial-black]{filter:none;transition:none}
    }`;
  root.append(style, text, veil, surface);
  let cleanup: ReturnType<typeof setTimeout> | undefined;
  function fit() {
    text.style.fontSize = '';
    const width = doc.documentElement.clientWidth * .92;
    if (width > 0 && text.offsetWidth > width) {
      const px = parseFloat(doc.defaultView!.getComputedStyle(text).fontSize);
      text.style.fontSize = Math.floor(px * width / text.offsetWidth) + 'px';
    }
  }
  doc.defaultView?.addEventListener('resize', fit);
  return {
    black(on: boolean) { veil.classList.toggle('visible', on); },
    onAdvance(handler?: () => void) {
      advance = handler;
      surface.style.pointerEvents = handler ? 'auto' : 'none';
    },
    show(value: string, immediate = false) {
      clearTimeout(cleanup);
      if (!value) {
        text.classList.remove('visible');
        if (immediate) {
          text.style.transition = 'none';
          text.replaceChildren();
          // Commit the hidden state before a consecutive rule fades in.
          void text.offsetWidth;
          text.style.transition = '';
        } else cleanup = setTimeout(() => text.replaceChildren(), ruleFadeOut);
        return;
      }
      text.replaceChildren();
      const parts = value.split(/(「[^」]+」|死亡|对敌人|对自己|裁决权|满点|暗牌|21 点|24 点|镇定剂|王牌堆)/g);
      for (const [i, part] of parts.entries()) {
        if (!part) continue;
        if (i % 2 === 1) {
          const key = doc.createElement('em');
          key.textContent = part;
          if (part === '死亡' || part === '「爆牌」') key.className = 'danger';
          text.append(key);
        } else text.append(part);
      }
      fit();
      text.classList.add('visible');
    },
    dispose() {
      clearTimeout(cleanup);
      doc.defaultView?.removeEventListener('resize', fit);
      pressed = advance = undefined;
      text.remove(); veil.remove(); style.remove(); surface.remove();
    },
  };
}
