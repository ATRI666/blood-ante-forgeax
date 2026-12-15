import { describe, expect, it, vi } from 'vitest';
import { attachHoldToSkip } from '../hold-skip.ts';
import { trialDialogue } from '../trial-dialogue.ts';

function makeHoldHarness(initialHidden = false) {
  let now = 0;
  let nextId = 1;
  const rafs = new Map<number, FrameRequestCallback>();
  const win = Object.assign(new EventTarget(), {
    performance: { now: () => now },
    requestAnimationFrame(cb: FrameRequestCallback) {
      const id = nextId++;
      rafs.set(id, cb);
      return id;
    },
    cancelAnimationFrame(id: number) {
      rafs.delete(id);
    },
  });
  const makeNode = () => ({
    attributes: new Map<string, string>(),
    style: { cssText: '', strokeDasharray: '', strokeDashoffset: '', display: '' },
    children: [] as unknown[],
    setAttribute(k: string, v: string) {
      this.attributes.set(k, v);
    },
    appendChild(child: unknown) {
      this.children.push(child);
      return child;
    },
    append(...children: unknown[]) {
      this.children.push(...children);
    },
  });
  const doc = Object.assign(new EventTarget(), {
    defaultView: win,
    createElementNS: () => makeNode(),
  });
  const base = makeNode();
  const button = Object.assign(new EventTarget(), base, {
    ownerDocument: doc,
    hidden: initialHidden,
    dataset: {} as Record<string, string>,
    prepend(child: unknown) {
      base.children.unshift(child);
    },
    onpointerdown: null as unknown,
    onpointerup: null as unknown,
    onpointercancel: null as unknown,
    onlostpointercapture: null as unknown,
    onclick: null as unknown,
    oncontextmenu: null as unknown,
    onblur: null as unknown,
  }) as unknown as HTMLButtonElement;

  const step = (dt: number) => {
    now += dt;
    const batch = Array.from(rafs.entries());
    rafs.clear();
    for (const [, cb] of batch) cb(now);
  };
  const key = (type: 'keydown' | 'keyup', init: { code?: string; key?: string; repeat?: boolean } = {}) => {
    const ev = Object.assign(new Event(type), {
      code: init.code ?? 'Space',
      key: init.key ?? ' ',
      repeat: init.repeat ?? false,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      preventDefault: vi.fn(),
    });
    win.dispatchEvent(ev);
    return ev;
  };
  return { button, step, key };
}

describe('holdToSkip 长按空格跳过圆环', () => {
  it('阻止长按跳过后松手误点下层门，销毁时解除拦截', () => {
    const { button } = makeHoldHarness();
    const handle = attachHoldToSkip(button, vi.fn());
    const touch = () => button.dispatchEvent(new Event('touchstart', { cancelable: true }));
    expect(touch()).toBe(false);
    handle.dispose();
    expect(touch()).toBe(true);
  });

  it('长按空格满 650ms 触发跳过，短按松手后自动回退归零', () => {
    const { button, step, key } = makeHoldHarness(false);
    const complete = vi.fn();
    const handle = attachHoldToSkip(button, complete, { testId: 'narrative-hold-skip' });

    key('keydown');
    step(325);
    expect(Number(button.dataset.progress)).toBe(50);
    expect(complete).not.toHaveBeenCalled();

    // 中途松手回退归零
    key('keyup');
    step(250);
    expect(Number(button.dataset.progress)).toBe(0);
    expect(complete).not.toHaveBeenCalled();

    // 完整长按 650ms 触发一次
    key('keydown');
    step(650);
    expect(Number(button.dataset.progress)).toBe(100);
    expect(complete).toHaveBeenCalledTimes(1);

    // 未松手产生的 repeat 不重复触发
    key('keydown', { repeat: true });
    step(700);
    expect(complete).toHaveBeenCalledTimes(1);

    handle.dispose();
  });

  it('隐藏态不响应空格，setVisible(true) 后重置进度可重新跳过', () => {
    const { button, step, key } = makeHoldHarness(true);
    const complete = vi.fn();
    const handle = attachHoldToSkip(button, complete, { testId: 'trial-hold-skip' });

    expect(button.style.display).toBe('none');
    expect(button.style.cssText).toContain('display:none');
    expect(button.style.cssText).not.toContain('display:flex');
    key('keydown');
    step(700);
    expect(complete).not.toHaveBeenCalled();

    handle.setVisible(true);
    expect(button.hidden).toBe(false);
    expect(button.style.display).toBe('flex');
    key('keydown');
    step(650);
    expect(complete).toHaveBeenCalledTimes(1);

    handle.setVisible(false);
    expect(button.hidden).toBe(true);
    expect(button.style.display).toBe('none');
    expect(Number(button.dataset.progress)).toBe(0);

    handle.setVisible(true);
    key('keydown');
    step(650);
    expect(complete).toHaveBeenCalledTimes(2);

    handle.dispose();
  });

  it('新手教程在 clue 对白阶段也支持通过 skip(true) 直接跳入正式对局', () => {
    const send = vi.fn();
    const director = trialDialogue({
      send,
      say: vi.fn(),
      rule: vi.fn(),
      move: vi.fn(),
      snap: vi.fn(),
      effect: vi.fn(),
    });
    director.beginClue();
    director.skip();
    expect(send).not.toHaveBeenCalled();
    director.skip(true);
    expect(send).toHaveBeenCalledWith({ type: 'start' });
    director.dispose();
  });
});
