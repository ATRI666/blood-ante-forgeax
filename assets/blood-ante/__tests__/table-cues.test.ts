import { describe, expect, it } from 'vitest';
import { bossPressCleared } from '../boss-arms.ts';
import { bulletTrayCueDue } from '../table-props.ts';
import { supplyRiseCueDue } from '../table-supply-tray.ts';

/**
 * 两条滑轨 / 托盘音与在途按压的清除条件，逐条对照兼容层 SceneManager.ts：
 * cueBulletTrayReveal:7018-7023、cueSupplyTrayRise:7011-7015、updateBoss:3962-3966。
 */
describe('子弹托盘滑轨声', () => {
  it('首颗弹壳开始升起之前不报', () => {
    expect(bulletTrayCueDue(0.27, 3, false)).toBe(false);
  });

  it('首颗弹壳开始升起的那一帧报（沉 0.18s 之后的 0.28s 延迟）', () => {
    expect(bulletTrayCueDue(0.28, 3, false)).toBe(true);
  });

  it('空仓不报', () => {
    expect(bulletTrayCueDue(1, 0, false)).toBe(false);
  });

  it('每次开仓只报一次', () => {
    expect(bulletTrayCueDue(1, 3, true)).toBe(false);
  });
});

describe('补给托盘升起声', () => {
  it('整组升回桌面之前不报（沉 0.85s 延迟 + 0.42s + 0.1s 延迟）', () => {
    expect(supplyRiseCueDue(1.36, 'player', false)).toBe(false);
  });

  it('玩家托盘载着道具升回桌面时报', () => {
    expect(supplyRiseCueDue(1.38, 'player', false)).toBe(true);
  });

  it('Boss 托盘在镜头外，不发声', () => {
    expect(supplyRiseCueDue(2, 'boss', false)).toBe(false);
  });

  it('每个开合周期只报一次', () => {
    expect(supplyRiseCueDue(2, 'player', true)).toBe(false);
  });
});

describe('首领真臂在途按压', () => {
  it('未超时、姿态 idle、在桌面机位、无特写时继续', () => {
    expect(bossPressCleared(0.1, true, true, false)).toBe(false);
    expect(bossPressCleared(0.46, true, true, false)).toBe(false);
  });

  it('超过 0.46s 清除', () => {
    expect(bossPressCleared(0.47, true, true, false)).toBe(true);
  });

  it('姿态离开 idle 清除', () => {
    expect(bossPressCleared(0.1, false, true, false)).toBe(true);
  });

  it('离开桌面机位清除', () => {
    expect(bossPressCleared(0.1, true, false, false)).toBe(true);
  });

  it('血袋特写期间清除', () => {
    expect(bossPressCleared(0.1, true, true, true)).toBe(true);
  });
});
