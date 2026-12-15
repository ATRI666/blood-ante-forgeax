import {
  create2dGeometry,
  create2dRingGeometry,
  createConeGeometry,
  createCylinderGeometry,
  createPlaneGeometry,
  createTorusGeometry,
} from '@forgeax/engine/geometry';

/**
 * 道具演出分项部件的几何工厂（`item-actions.ts` 的 `setup` 逐个取用）。
 *
 * 抽成独立模块是为了让单测能逐个断言工厂调用合法：引擎的程序化几何都返回 `Result`，
 * 参数不合法时 `.unwrap()` 会抛错并中断整个 `start()`——动作照播、双手照跟，但特写机位
 * （`host.focus` 在 `setup` 之后）和出错的那个部件一起静默消失。重锤的冲击环曾因此漏掉机位。
 *
 * 尺寸逐条对照兼容层 `src/scene/ItemActions.ts` 的 `setup`（474-532）。
 */
export const ITEM_PART_GEOMETRY = {
  shadow: () => createCylinderGeometry(.016, .034, 1, 8),
  echo: () => createCylinderGeometry(.034, .037, .14, 12),
  rim: () => createCylinderGeometry(.041, .041, .014, 12),
  /** 兼容层 ItemActions.ts:298-306：针帽 */
  sedativeCap: () => createCylinderGeometry(0.025, 0.025, 0.12, 12),
  /** 兼容层 ItemActions.ts:298-306：针孔 */
  puncture: () => create2dGeometry({ kind: 'circle', radius: 0.012, resolution: 12 }),
  /** 兼容层 ItemActions.ts:307-314：护盾脉冲环 */
  shieldPulse: () => createTorusGeometry(0.115, 0.004, 8, 40),
  /**
   * 兼容层 ItemActions.ts:345-353：冲击环 `THREE.RingGeometry(0.026, 0.035, 24)`。
   * 引擎的 `create2dRingGeometry` 收的是「闭合形状 + 内缩厚度」，不接受 `annulus`：
   * 外径 0.035 的圆内缩 0.009 即内径 0.026。
   */
  impact: () => create2dRingGeometry({ kind: 'circle', radius: 0.035 }, 0.009, 24),
  /** 兼容层 ItemActions.ts:354-363：被铐手腕的袖筒 */
  wristSleeve: () => createCylinderGeometry(0.052, 0.066, 0.24, 14),
  /** 兼容层 ItemActions.ts:364-394：借据印章 */
  iouStamp: () => create2dGeometry({ kind: 'circle', radius: 0.045, resolution: 20 }),
  /** 兼容层 ItemActions.ts:364-394：签名三笔 */
  signatureStrokeLong: () => createPlaneGeometry(0.065, 0.003),
  signatureStrokeMid: () => createPlaneGeometry(0.052, 0.003),
  signatureStrokeShort: () => createPlaneGeometry(0.038, 0.003),
  /** 兼容层 ItemActions.ts:364-394：钢笔 */
  penBody: () => createCylinderGeometry(0.005, 0.006, 0.13, 10),
  penNib: () => createConeGeometry(0.006, 0.024, 10),
  /** 兼容层 ItemActions.ts:364-394：印章工具 */
  stampHead: () => createCylinderGeometry(0.038, 0.038, 0.012, 20),
  stampKnob: () => createCylinderGeometry(0.014, 0.018, 0.05, 12),
} as const;
