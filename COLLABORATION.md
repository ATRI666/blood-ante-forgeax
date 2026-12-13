# Blood Ante 双人协作方案

[私有仓库](https://github.com/ATRI666/blood-ante-forgeax) · [主交接](HANDOFF.md) · [技术交接提示词](ENGINEERING.md)

## 分支和负责人

| 分支 | 谁负责 | 交付内容 |
| --- | --- | --- |
| `main` | 项目负责人合并 | 稳定版本。两人都从首个提交开始，使用 PR 合并 |
| `art/owner` | 项目负责人 | 道具建模、手册文字、参考图说明和试玩反馈 |
| `dev/engineering` | 技术协作者 | 其余程序与表现工作、导入适配、测试和技术记录 |

首版取自本机 b456b 源码快照。本地旧分支 forgeax-port 保留历史，不能直接与新的 main 合并。首次克隆请使用 Git，不要下载 ZIP 再另外初始化。原版、私人备份、浏览器配置、dist 和本机 SDK 缓存不在仓库中。历史文档中提到的本机绝对路径和旧提交只供追溯。

## 负责人任务清单

1. 先用一个模型试交付，建议放大镜。模型根目录为 `assets/blood-ante/models/`。沿用对应 GLB 文件名、节点命名、原点、单位、局部朝向及包围盒，保留有动画用途的子节点。纹理尽量内嵌。先验收桌面、悬停、使用、对手侧四种状态，再做余下七件。暂不体素化。
2. 只修改下表 GLB、`assets/blood-ante/rules.ts` 的展示文字和 `design/owner/` 下的反馈。不要覆盖同名 .meta.json、手部模型、牌桌、首领骨架、程序或锁文件。需要调朝向或尺寸时，先把偏差发给技术协作者。程序侧统一处理模型导入和动作接点。
3. 试玩反馈按「版本短哈希、seed、层、回合、设备、操作、期望、实见、截图」记录。最终胜利由负责人亲自验证。文案只纠错，不改变玩法数值。若需修改道具或王牌目录中的说明，在反馈里写明原文和新文，由协作者维护共用数据文件。

| 道具 | 文件 | 道具 | 文件 |
| --- | --- | --- | --- |
| 放大镜 | item_magnifier.glb | 镇定剂 | item_syringe.glb |
| 锯子 | item_saw.glb | 手铐 | item_handcuffs.glb |
| 护心镜 | item_aegis.glb | 重锤 | item_hammer.glb |
| 借据 | item_iou.glb | 窃贼手套 | item_gloves.glb |

## 技术协作者任务清单

按 `design/docs/006-原版完整功能与原生迁移映射清单.md` 的 90 行基线及最新增量工作。当前 34 已验、11 待验、45 部分。累计验收不代表运行所有场景都已通过。每项先看代码和已有证据，优先补差异，已通过项做回归。

| 次序 | 任务与关键文件 | 提交前验证 |
| --- | --- | --- |
| 1 | #30–33、#67–72。先修 844×390 音量条与调试文字重叠，检查旋转、焦点、触摸命中、后台恢复、异常重试。table-guide.ts、table-controls.ts、corridor-controls.ts、frontend.pack.ts | 1280×720、1280×600、1024×768、844×390、390×844。检查控件可达、手册返回、音量和画质刷新保留 |
| 2 | #12–13、#21、#38–41、#48–49。首领和手部接触、悬吊链脚绑定、复位。BossPose.ts、boss-arms.ts、table-hands.ts、table-stage.ts、probe.pack.ts | 三层近景，按下与回弹，受击中断后复位。链环两端随姿态运动 |
| 3 | #15–17、#22–24、#27–29、#34–37、#42–47、#55、#85。处理换牌、王牌回收、动作时点、双方道具手势与镜头、手套取消。table-cards.ts、table-trumps.ts、table-props.ts、item-action-config.ts | 正常输入覆盖同名物品、换牌、动作途中暂停、有效目标销注。新模型加载后不漂移、无重复释放 |
| 4 | #10–11、#14、#50–56。对照雕像、房间明暗、牌堆、接触阴影、反射、颗粒、章节灯色和动态纹理。只调场景和材质接口 | 同 seed、同机位截图，记录差异。缺原版时标待比对 |
| 5 | #58–65。叙事、对白、环境音、逐项验听，结局留负责人确认。table-narrative.ts、table-cinema.ts、recorded-audio.ts | 过场不抢输入，暂停恢复不错位，未实际听过不能记验听通过 |
| 6 | #2–5、#8、#71 及全部未关闭行。逐事件比序列、重试、返回、长时资源释放和技术验收 | 记录结果和缺口，最终胜利由负责人验。不要擅改原版对手决策和随机序列 |

技术协作者独占 TypeScript（rules.ts 展示文字除外）、.meta.json、资源映射、构建配置、测试、HANDOFF 和设计技术文档。GLB 二进制冲突由模型作者重交，不能用整条分支覆盖。共同文件有需求时先写进 PR 说明，由其负责人实施。

## 合并流程

- 每批开工前在各自分支运行 `git fetch origin` 和 `git merge origin/main`。本机原始工程如果远程名为 collab，把命令中的 origin 换为 collab。只在工作区干净时同步。
- 两人各自按文件提交，检查 `git diff --cached --stat`。只推自己的分支，发 PR 到 main，写清改动、测试、未测项和需要另一方配合的地方。不强推。
- 首件模型先单独提交，技术方检查模型和导入配置。若模型和程序互相依赖，负责人先合并兼容旧模型的程序 PR，模型作者同步 main 后再交模型 PR。若要同步改元数据，可由技术方从模型分支拉取该提交后配套提交，双方只合并联合 PR 一次。
- 合并后双方同步 main，保留两个工作分支。未完成验证时在 PR 标注待验。不要将本地账号标识、缓存、原版目录或浏览器用户数据提交。

## 技术环境

已验证 Windows、Node 26.13.1、pnpm 12.15.0、ForgeAX 0.5.0，使用 hoisted 布局和仓库中的 patch。新克隆首次安装需要对应 SDK 和依赖访问权限。已有可用依赖的主工程无需重装。若解析失败先核对 SDK 来源，不能删除锁文件或换用其他版本。

```powershell
# 仅首次克隆且依赖未安装时
pnpm install --frozen-lockfile --config.node-linker=hoisted

$env:GOMAXPROCS='2'
$env:RAYON_NUM_THREADS='2'
$env:UV_THREADPOOL_SIZE='2'
$env:NODE_OPTIONS='--max-old-space-size=4096'
$env:FORGEAX_HISTORY_DIR=Join-Path $PWD 'artifacts/visual-baseline/reports/history'
pnpm --config.verify-deps-before-run=false exec tsc --noEmit
if ($LASTEXITCODE) { throw 'typecheck failed' }
pnpm --config.verify-deps-before-run=false run test
if ($LASTEXITCODE) { throw 'tests failed' }
pnpm --config.verify-deps-before-run=false run build
if ($LASTEXITCODE) { throw 'build failed' }
node artifacts/item-wiring/serve.mjs dist 4174
```

本机入口为 http://127.0.0.1:4174/?seed=909 。每批集中一次完整构建，构建中不改源码。本机既有结果为类型检查成功、17 文件 149 测试通过，b456b 真实 Chrome/RTX 4060 已验至第三层重试，按负责人要求停止自动胜利，仅有部分报告。新克隆需在接收方机器复测。
