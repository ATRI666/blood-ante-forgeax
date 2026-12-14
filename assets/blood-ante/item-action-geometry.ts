import {
  create2dGeometry,
  create2dRingGeometry,
  createBoxGeometry,
  createConeGeometry,
  createCylinderGeometry,
  createExtrusionGeometry,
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
  /** 兼容层 ItemActions.ts:288-296：锯子处理的枪管段 */
  sawWorkpiece: () => createBoxGeometry(0.24, 0.035, 0.055),
  /** 兼容层 ItemActions.ts:288-296：重锤 / 放大镜处理的枪管段（开口圆筒） */
  barrelWorkpiece: () => createCylinderGeometry(0.022, 0.022, 0.17, 16, 1, true),
  /** 兼容层 ItemActions.ts:298-306：针帽 */
  sedativeCap: () => createCylinderGeometry(0.025, 0.025, 0.12, 12),
  /** 兼容层 ItemActions.ts:298-306：针孔 */
  puncture: () => create2dGeometry({ kind: 'circle', radius: 0.012, resolution: 12 }),
  /** 兼容层 ItemActions.ts:307-314：护盾脉冲环 */
  shieldPulse: () => createTorusGeometry(0.115, 0.004, 8, 40),
  /** 兼容层 ItemActions.ts:315-344：近景锯片（程序化锯齿） */
  sawBlade: () => {
    const blade: { x: number; y: number }[] = [{ x: -0.18, y: 0.035 }, { x: 0.11, y: 0.035 }, { x: 0.11, y: -0.035 }];
    for (let i = 0; i < 15; i += 1) {
      const x = 0.11 - i * 0.0193;
      blade.push({ x: x - 0.0096, y: -0.035 }, { x: x - 0.0193, y: -0.044 });
    }
    blade.push({ x: -0.18, y: -0.035 });
    return createExtrusionGeometry(blade, 0.008);
  },
  /** 兼容层 ItemActions.ts:331-339：锯柄（带握孔） */
  sawHandle: () => createExtrusionGeometry(
    [{ x: 0.1, y: -0.052 }, { x: 0.23, y: -0.052 }, { x: 0.23, y: 0.052 }, { x: 0.1, y: 0.052 }],
    0.034,
    {
      holes: [[{ x: 0.14, y: -0.026 }, { x: 0.14, y: 0.026 }, { x: 0.205, y: 0.026 }, { x: 0.205, y: -0.026 }]],
      bevelSize: 0.004,
      bevelSegments: 2,
    },
  ),
  /** 兼容层 ItemActions.ts:340：锯片夹块 */
  sawClamp: () => createBoxGeometry(0.018, 0.082, 0.042),
  /** 兼容层 ItemActions.ts:342-343：断料 */
  offcut: () => createBoxGeometry(0.07, 0.035, 0.055),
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
