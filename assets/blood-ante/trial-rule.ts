import { promptLine } from './prompt-line.ts';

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
  const line = promptLine(text);
  veil.dataset.trialBlack = '';
  veil.setAttribute('aria-hidden','true');
  style.textContent = `
    [data-trial-rule]{z-index:102}
    [data-trial-black]{position:fixed;pointer-events:none;opacity:0;inset:0;background:#030202;transition:opacity .5s;z-index:104}
    [data-trial-black].visible{opacity:1}
    @media(prefers-reduced-motion:reduce){
      [data-trial-black]{transition:none}
    }`;
  root.append(style, text, veil, surface);
  return {
    black(on: boolean) { veil.classList.toggle('visible', on); },
    onAdvance(handler?: () => void) {
      advance = handler;
      surface.style.pointerEvents = handler ? 'auto' : 'none';
    },
    show: line.show,
    dispose() {
      line.dispose();
      pressed = advance = undefined;
      text.remove(); veil.remove(); style.remove(); surface.remove();
    },
  };
}
