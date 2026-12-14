# 看门人体素人物

在主工程根目录运行。生成器使用 Git 本地提交 ae4f681 的六个分件作为绑定基准，读取原文件中的节点、关节和逆绑定矩阵。需要 Node 22.15 或更高版本以及项目已有的 meshoptimizer。生成器不访问网络。

- node design/owner/keeper/generate.mjs 将预览 GLB 写入同目录 temp。
- Blender 后台运行 design/owner/keeper/review.py 可渲染三个正交视图。
- node design/owner/keeper/generate.mjs --apply 会覆盖 assets/blood-ante/models/boss_1-skins 内的六个 GLB。保留同名 meta 和场景引用。
- node design/owner/keeper/verify.mjs 检查已接入的六个文件、逆绑定矩阵、权重、身高与手脚锚点。
- node design/owner/keeper/contact.mjs 在独立进程中调用原有 BossPose 和双臂求解器，按每秒 30、60、120 帧及三档呼吸偏移检查第一层起身。此检查只测量桌沿以内手套顶点相对于桌面平面的距离，不能覆盖全身自相交或游戏中每个瞬间。
- Blender 后台运行 design/owner/keeper/rig.py -- <已有输出目录> 将正式六件 GLB 合并为共用静止骨架的 Blender 编辑稿。动画由运行时驱动，未烘焙到文件内。

体素稿全高 168 格，单格 2.6 / 168 模型单位，游戏内缩放仍为 0.826923107。坐标与量化均见 tailor.mjs。头部随 Head 旋转，披肩按左右上臂混合权重，下摆跟随对应大腿。袖口和手套复用原前臂，靴子保留脚链落点。只有第一层撑桌采用新的手套避让轨迹。按键目标、受击阶段、章节切换和悬吊驱动保持原有逻辑。
