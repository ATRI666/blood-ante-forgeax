import { ruleFadeIn, ruleFadeOut } from './trial-dialogue.ts';

export const promptStyle = `
    div[data-prompt-line]{position:fixed;pointer-events:none;opacity:0;width:max-content;left:50%;top:23%;transform:translate(-50%,-50%);white-space:nowrap;
      font:clamp(12px,min(2.55vh,3.1vw),26px)/1.6 "Songti SC",SimSun,serif;letter-spacing:.1em;
      color:#e4d8bf;text-shadow:0 1px 3px #000,0 1px 8px #000,0 0 16px #000;filter:blur(4px);
      transition:opacity ${ruleFadeOut}ms ease,filter ${ruleFadeOut}ms ease}
    div[data-prompt-line].visible{opacity:1;filter:blur(0);transition-duration:${ruleFadeIn}ms}
    div[data-prompt-line] em{color:#d7ad64;font-style:normal}
    div[data-prompt-line] .danger{color:#ee8372}
    @media(prefers-reduced-motion:reduce){
      div[data-prompt-line],div[data-prompt-line].visible{filter:none;transition:none}
    }`;

// Both the tutorial and normal play use the same typography, timing and width limit.
export function promptLine(text: HTMLElement) {
  const doc = text.ownerDocument;
  text.dataset.promptLine = '';
  text.setAttribute('role','status');
  text.setAttribute('aria-atomic','true');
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
    },
  };
}
