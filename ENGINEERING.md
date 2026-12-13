请接手 Blood Ante 的天工 ForgeAX 原生移植技术工作。你负责程序、动画、渲染、导入适配、交互、叙事音频、性能和测试。我负责八件道具建模、规则手册文字、试玩反馈及最终胜利验证。

仓库为 https://github.com/ATRI666/blood-ante-forgeax ，请用已获授权的 GitHub 账号执行

```powershell
git clone --branch dev/engineering https://github.com/ATRI666/blood-ante-forgeax.git
cd blood-ante-forgeax
git status -sb
git rev-parse HEAD
git fetch origin
git merge origin/main
```

先读 COLLABORATION.md、HANDOFF.md、AGENTS.md，再读 design/docs/006 文末 90 项基线与最新增量，按需核对 005、008、009、010。仓库初始快照包含 b456b 全部游戏源码和当前模型。本机旧提交、历史截图、原版 Three.js 工程和 SDK 缓存未随仓库交付。需要原版对照时列出所需文件或机位，先推进不依赖它们的工作。原版只读，不在影子工程开发。

只在 dev/engineering 上提交，不改 art/owner。不要修改 assets/blood-ante/models/item_*.glb、assets/blood-ante/rules.ts 和 design/owner/。由你负责 .meta.json、probe-scenes.json、导入映射和动作接点，保持已有 GUID，先兼容现有模型。禁止体素化，暂不精修道具材质。

第一批先修 844×390 横屏主音量条与左下角调试字重叠，确认移动操作条、触控命中和旋转门禁。回归手册 Tab 焦点循环、Esc 返回、音量和画质持久化。随后按分工表顺序处理三层角色和链条、换牌与道具手势、房间视觉、叙事音频和稳定性。先核实实现与已有证据，保留有效成果。原版 chooseBossTrump 存在 indexOf 未命中返回 -1 的历史问题，先记录对照结果，不擅自改牌序或 AI。

使用锁定的 pnpm 12.15.0、ForgeAX 0.5.0、hoisted 依赖和已有补丁。具体安装、低并发检查和构建命令见 COLLABORATION.md。每批 3–6 个关联点，先类型检查和单测，再单次完整构建，构建中冻结输入。通过真实 Chrome 硬件 GPU、可见界面和正常输入验证。可用本机 4174 端口 seed 909，不注入状态、不改存档、不跳关、不伪造验收。不需要自动跑出胜利，我会亲自验证。未验听、未跑到、缺原版对照的项目标明待验。

每批更新技术记录，把代码推到 dev/engineering 后向 main 发 PR，附改动文件、验证结果、关键截图、遗留风险和需要我配合的模型调整。未经我确认不要合并 main、强推、发布游戏或同步到其他仓库。收到后先核实分支和依赖，直接开始第一批。
