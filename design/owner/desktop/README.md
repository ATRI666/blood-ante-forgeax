# Blood Ante 桌面体素版

运行时资源位于 assets/blood-ante/models。本目录里的 shotgun.glb、table_gothic.glb 和 cards-source.glb 是转换前的输入备份。请勿用它们覆盖运行时资源。Blender 母版包括预览用背景、相机及灯光。手动导出时只选模型。

## 桌面清单

- 牌桌及桌上枪采用原始模型体素采样。沿用原节点、材质、变换和资源标识。
- 普通牌、明暗牌及牌堆共用 original-cards.glb 的 23 个场景，保留正反面及贴图，牌边增加阶梯层。
- 王牌的 14 个中央图符使用统一的四像素网格。手牌保留文字，台面牌用浮雕网格。牌堆数量由游戏动态绘制。Trumps.blend 是同一套正面网格的编辑预览，背面使用示意纸层。
- 桌面按钮、指示灯座、计分牌、吊牌、血袋架、道具栏、弹药托盘和补给托盘沿用现有摆位。曲面通过 table-voxel.ts 转为阶梯面，原有细方条保留为长方体。隐藏拾取代理与游戏规则不参与转换。
- 八件道具沿用上一批成果。玩家手部和对手角色归人物模块。

## 复查

在工程根目录执行 node design/owner/desktop/check.mjs <截图目录> 可独立检查三个 GLB。node design/owner/desktop/smoke.mjs <新证据目录> 使用当前 dist 和临时 Chrome 配置，经开场正常进入牌局。两个命令均只访问本机。

转换工具使用工作目录下的 work/props、work/trumps、outputs 三个文件夹。先用 convert.mjs 对 work/props 执行 decode，再用 Blender 后台运行 build.py，参数为 shotgun table_gothic Final 和工作目录。convert.mjs 对 outputs 执行 check 会输出候选文件，apply 才替换游戏文件。cards.mjs 只处理普通牌。手动编辑母版后不要直接重跑生成器覆盖修改。
