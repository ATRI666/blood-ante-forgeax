# Blood Ante 桌面体素资产交接

基于 art/owner 分支 0402e7a 后的本地工作区。仅含桌面美术与相关显示源码，未上传。合并时请按文件查看差异，保留技术分支的逻辑更新。

- models 下 11 个 GLB 对应 assets/blood-ante/models 同名文件，保持现有 .meta.json。包括八件道具、桌上枪、牌桌、23 个普通牌场景。
- blender 下 11 份母版带预览灯光和相机。Trumps.glb 是 14 张牌的陈列预览，不用它替换普通牌。运行时王牌正面从游戏数据生成。
- render-source 对应 assets/blood-ante 下的同名 TypeScript 文件，涵盖王牌正面、手牌、牌堆、按钮、计分牌、血袋架、格子和托盘等程序生成的可见网格。人物与环境不在本批内。
- views 中 Desktop-Table、Desktop-Closeup 为正式构建的首回合实机截图。GPU 为八件道具独立绘制，Desktop-GPU 为其他 GLB 独立绘制。其余为美术参考。

## 验证及已知问题

TypeScript 通过，17 个文件共 149 项测试通过。ForgeAX 本地构建 143 个产物，共 60,506,286 字节，保留大分块警告。Chrome 使用 RTX 4060 Laptop GPU 从走廊正常进入首回合，测试要牌和停牌，未改存档、未注入游戏状态。没有覆盖每个随机组合或全部关卡。

停牌后对手回合出现“没有这张王牌”。原有 GameEngine.ts 的 chooseBossTrump 使用 indexOf 查找手牌，多处用 !== null 判断。未命中返回 -1，可能传给 useTrumpInternal 触发该提示。建议技术分支为缺牌情形补回归测试，本批不改对手策略。
第二次实机检查通过桌面牌堆打开手牌，选中索牌·二，操作后手牌仅余血注·廿四。对应 Desktop-hand 和 Desktop-played。
