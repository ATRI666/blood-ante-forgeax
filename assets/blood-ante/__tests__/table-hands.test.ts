import { describe, expect, it } from 'vitest';
import { introHandGrip, introHandRest, introHandSlide } from '../table-hands.ts';

/**
 * 前景双手落点与缓动，逐条对照兼容层 SceneManager.ts 的
 * buildIntroHands:3023 / setIntroHandsGrip:3048-3052 / tweenIntroHandsRest:3072-3076。
 */
describe('前景双手落点', () => {
  it('静止位与抓桌位左右镜像', () => {
    expect(introHandRest(-1)).toEqual([-0.43, 1.002, 2.05]);
    expect(introHandRest(1)).toEqual([0.43, 1.002, 2.05]);
    expect(introHandGrip(-1)).toEqual([-0.42, 1.07, 2.66]);
    expect(introHandGrip(1)).toEqual([0.42, 1.07, 2.66]);
  });

  it('抓桌位比静止位更高、更靠近玩家', () => {
    const grip = introHandGrip(1);
    const rest = introHandRest(1);
    expect(grip[1]).toBeGreaterThan(rest[1]);
    expect(grip[2]).toBeGreaterThan(rest[2]);
    expect(Math.abs(grip[0])).toBeLessThan(Math.abs(rest[0]));
  });
});

describe('前景双手滑回', () => {
  const from = introHandGrip(1);
  const to = introHandRest(1);

  it('起点即抓桌位', () => {
    expect(introHandSlide(from, to, 0)).toEqual(from);
  });

  it('终点回到静止位（sin(π) 抬升归零）', () => {
    const end = introHandSlide(from, to, 1);
    expect(end[0]).toBeCloseTo(to[0], 10);
    expect(end[1]).toBeCloseTo(to[1], 10);
    expect(end[2]).toBeCloseTo(to[2], 10);
  });

  it('中点在缓出基线上抬高 0.05 跨过桌沿', () => {
    const mid = introHandSlide(from, to, 0.5);
    const eased = 1 - (1 - 0.5) ** 3;
    const baseline = from[1] + (to[1] - from[1]) * eased;
    expect(mid[1] - baseline).toBeCloseTo(0.05, 10);
  });

  it('缓出：半程已走完超过一半距离', () => {
    const mid = introHandSlide(from, to, 0.5);
    const total = Math.abs(to[2] - from[2]);
    expect(Math.abs(mid[2] - from[2])).toBeGreaterThan(total / 2);
  });

  it('全程单调滑向静止位', () => {
    let previous = from[2];
    for (let step = 1; step <= 20; step += 1) {
      const current = introHandSlide(from, to, step / 20)[2];
      expect(current).toBeLessThanOrEqual(previous);
      previous = current;
    }
    expect(previous).toBeCloseTo(to[2], 10);
  });
});
