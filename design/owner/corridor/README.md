# 开场走廊 · 体素版 01

用 Blender 5.3.1 打开 Corridor.blend。单位为米，入口沿 +Y，主体阶梯 2 cm，五金与线材局部 1 cm。Pigment 顶点色负责大部分表面。Entry 与 Decision 为预览相机。续局、剪影和突脸仅在 Blender 预览隐藏，导出时要包含隐藏对象。

在主工程根目录执行 blender -b --factory-startup -t 6 --python-exit-code 1 -P design/owner/corridor/make.py -- <新目录> 可从同目录 source.glb 提取锚点及图像并重新生成。重新生成不会保留 Blender 手改内容，请另存。

Corridor.glb 已接入 assets/blood-ante/models/corridor-original-runtime.glb。保留现有资源 GUID 和脚本，检查 COLOR_0、门牌透明度、左右门轴、封条显隐、三种续局牌及剪影突脸。灯光和相机仅在母版中，游戏端复用现有灯光。
从主工程根目录运行 node design/owner/corridor/runtime.mjs 将 Corridor.glb 的几何写入 source.glb 的原导入槽并生成运行时文件。保留原动态图片，以调色板贴图传递体素颜色，勿直接复制 Blender 导出文件到运行时路径。
