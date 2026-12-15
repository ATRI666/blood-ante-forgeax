export interface HoldSkipOptions {
  readonly testId?: string;
  readonly ariaLabel?: string;
  readonly position?: 'absolute' | 'fixed';
  readonly zIndex?: number;
  readonly holdMs?: number;
  readonly resetMs?: number;
  readonly isEnabled?: () => boolean;
}

export interface HoldSkipHandle {
  setVisible(visible: boolean): void;
  reset(): void;
  dispose(): void;
}

/**
 * 右下角环形「长按空格 / 触摸跳过」控制器。
 *
 * 走廊、进入第一关开局运镜、新手教程共用同一套视觉与手感：
 * - 长按 Space / 聚焦按住 Enter / 鼠标或触屏按住按钮，在 holdMs 内顺时针填满进度环后触发 complete。
 * - 松手未满则以 resetMs 平滑回退；切后台或失焦立即清零。
 * - 单次触发后置 done，需外部显式 reset() 才会重新启用，避免按住不放连续跳过两段。
 */
export function attachHoldToSkip(
  button: HTMLButtonElement,
  complete: () => void,
  options: HoldSkipOptions = {},
): HoldSkipHandle {
  const doc = button.ownerDocument;
  const win = doc.defaultView!;
  const circumference = 40 * Math.PI;
  const holdMs = options.holdMs ?? 650;
  const resetMs = options.resetMs ?? 220;
  const position = options.position ?? 'absolute';
  const zIndex = options.zIndex ?? 10;
  let visible = !button.hidden;
  const isEnabled = options.isEnabled ?? (() => visible);

  if (options.testId) button.dataset.testid = options.testId;
  button.dataset.progress = '0';
  if (options.ariaLabel) button.setAttribute('aria-label', options.ariaLabel);
  button.setAttribute('aria-keyshortcuts', 'Space Enter');
  button.style.cssText +=
    `;position:${position};right:16px;bottom:4vh;z-index:${zIndex};border:0;background:transparent;` +
    `display:${visible ? 'flex' : 'none'};align-items:center;gap:8px;padding:0;pointer-events:auto;cursor:pointer;` +
    'touch-action:none;user-select:none;color:rgba(217,207,190,.75);' +
    'font:11px Georgia,"Songti SC",SimSun,serif;letter-spacing:.22em;white-space:nowrap;' +
    'text-shadow:0 1px 4px rgba(0,0,0,.85)';
  button.style.display = visible ? 'flex' : 'none';

  const ns = 'http://www.w3.org/2000/svg';
  const svg = doc.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 48 48');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.cssText = 'width:48px;height:48px;display:block;flex:none';
  const ring = (color: string, width: string) => {
    const c = doc.createElementNS(ns, 'circle');
    c.setAttribute('cx', '24');
    c.setAttribute('cy', '24');
    c.setAttribute('r', '20');
    c.setAttribute('fill', 'none');
    c.setAttribute('stroke', color);
    c.setAttribute('stroke-width', width);
    svg.append(c);
    return c;
  };
  ring('currentColor', '2').setAttribute('opacity', '.45');
  const arc = ring('#d06a45', '3.5');
  arc.setAttribute('transform', 'rotate(-90 24 24)');
  arc.setAttribute('stroke-linecap', 'round');
  arc.style.strokeDasharray = arc.style.strokeDashoffset = String(circumference);
  button.prepend(svg);

  let frame = 0;
  let last = 0;
  let progress = 0;
  let source: string | undefined;
  let done = false;

  function paint() {
    arc.style.strokeDashoffset = String(circumference * (1 - progress));
    button.dataset.progress = String(Math.round(progress * 100));
  }
  function cancel() {
    if (frame) win.cancelAnimationFrame(frame);
    frame = 0;
    progress = 0;
    source = undefined;
    paint();
  }
  function tick(now: number) {
    frame = 0;
    if (!isEnabled()) {
      cancel();
      return;
    }
    const dt = Math.max(0, now - last);
    last = now;
    progress = Math.max(0, Math.min(1, progress + (source ? dt / holdMs : -dt / resetMs)));
    paint();
    if (progress === 1) {
      done = true;
      source = undefined;
      complete();
      return;
    }
    if (source || progress > 0) frame = win.requestAnimationFrame(tick);
  }
  function start(id: string) {
    if (done || source || !isEnabled()) return;
    source = id;
    last = win.performance.now();
    if (!frame) frame = win.requestAnimationFrame(tick);
  }
  function end(id: string) {
    if (source !== id) return;
    source = undefined;
    last = win.performance.now();
  }
  const key = (e: KeyboardEvent) => {
    const space = e.code === 'Space' || e.key === ' ';
    if (!space && !(e.key === 'Enter' && e.target === button)) return;
    if (e.type === 'keydown' && (!isEnabled() || e.altKey || e.ctrlKey || e.metaKey)) return;
    const id = space ? 'space' : 'enter';
    if (e.type === 'keyup') {
      if (source === id) {
        e.preventDefault();
        end(id);
      }
      return;
    }
    if (!isEnabled()) return;
    e.preventDefault();
    if (!e.repeat) start(id);
  };
  button.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0 || !isEnabled()) return;
    e.stopPropagation();
    e.preventDefault();
    button.setPointerCapture?.(e.pointerId);
    start('pointer' + e.pointerId);
  };
  button.onpointerup =
    button.onpointercancel =
    button.onlostpointercapture =
      (e) => {
        e.stopPropagation();
        end('pointer' + e.pointerId);
      };
  button.onclick = (e) => e.stopPropagation();
  button.oncontextmenu = (e) => e.preventDefault();
  button.onblur = () => end('enter');

  // The held button can disappear before touchend. Suppress the synthetic
  // click that WebViews may then send to a newly revealed door underneath.
  const preventTouchClick = (event: TouchEvent) => {
    if (event.cancelable) event.preventDefault();
  };
  button.addEventListener('touchstart', preventTouchClick, { passive: false });
  win.addEventListener('keydown', key);
  win.addEventListener('keyup', key);
  win.addEventListener('blur', cancel);
  doc.addEventListener('visibilitychange', cancel);

  return {
    setVisible(next: boolean) {
      if (next === visible) return;
      visible = next;
      button.hidden = !next;
      button.style.display = next ? 'flex' : 'none';
      if (next) done = false;
      cancel();
    },
    reset() {
      done = false;
      cancel();
    },
    dispose() {
      cancel();
      button.removeEventListener('touchstart', preventTouchClick);
      win.removeEventListener('keydown', key);
      win.removeEventListener('keyup', key);
      win.removeEventListener('blur', cancel);
      doc.removeEventListener('visibilitychange', cancel);
    },
  };
}
