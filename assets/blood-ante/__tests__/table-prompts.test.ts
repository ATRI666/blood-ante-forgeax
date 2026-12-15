import { afterEach, expect, it, vi } from 'vitest';
import { tablePrompts } from '../table-prompts.ts';
import { ruleFadeOut } from '../trial-dialogue.ts';

function fixture(reduce = false) {
  vi.useFakeTimers();
  const doc = {
    documentElement: {clientWidth: 1280},
    defaultView: {matchMedia: () => ({matches:reduce}), addEventListener() {}, removeEventListener() {}},
    createElement: () => {
      const classes = new Set<string>();
      return {
        ownerDocument: doc, dataset: {}, style: {}, offsetWidth: 120, textContent: '',
        setAttribute() {},
        classList: {add: (c:string)=>classes.add(c), remove: (c:string)=>classes.delete(c), contains: (c:string)=>classes.has(c)},
        append(part:string | HTMLElement) { this.textContent += typeof part === 'string' ? part : part.textContent; },
        replaceChildren() { this.textContent = ''; },
      };
    },
  };
  return tablePrompts(doc as unknown as Document);
}
afterEach(() => vi.useRealTimers());

it('操作提示在淡出时保留原文，快速切换只显示最后一句', () => {
  const p = fixture();
  p.setHint('选择道具');
  p.setHint('点击手套');
  vi.advanceTimersByTime(300);
  p.setHint('点击「镇定剂」');
  expect(p.hint.textContent).toBe('选择道具');
  expect(p.hint.classList.contains('visible')).toBe(false);
  vi.advanceTimersByTime(ruleFadeOut-300);
  expect(p.hint.textContent).toBe('点击「镇定剂」');
  expect(p.hint.classList.contains('visible')).toBe(true);
  p.setHint('');
  vi.advanceTimersByTime(ruleFadeOut);
  expect(p.hint.textContent).toBe('');
  p.dispose();
});

it('短提示占用同一行，结束后恢复当前操作提示，退出时取消所有计时', () => {
  const p = fixture();
  p.setHint('选择道具');
  p.showNotice('尚未解锁');
  vi.advanceTimersByTime(ruleFadeOut);
  expect(p.notice.textContent).toBe('尚未解锁');
  expect(p.hint.textContent).toBe('');
  vi.advanceTimersByTime(3800);
  expect(p.notice.textContent).toBe('');
  expect(p.hint.textContent).toBe('选择道具');
  p.showNotice('新消息');
  p.dispose();
  expect(vi.getTimerCount()).toBe(0);
});

it('减少动态效果时直接切换，已完成的提示不再恢复', () => {
  const p = fixture(true);
  p.setHint('选择道具');
  p.showNotice('尚未解锁');
  expect(p.hint.textContent).toBe('');
  expect(p.notice.textContent).toBe('尚未解锁');
  p.setHint('');
  vi.advanceTimersByTime(3800);
  expect(p.hint.textContent).toBe('');
  expect(p.notice.textContent).toBe('');
  p.dispose();
});
