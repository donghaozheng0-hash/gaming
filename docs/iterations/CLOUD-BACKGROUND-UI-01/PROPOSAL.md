# CLOUD-BACKGROUND-UI-01 · B 批开工方案

当前状态：**SPEC_LOCKED / ENGINEER_AUTHORIZED_FROM_S**。2026-09-07 用户批准完整包；下文保留 2026-09-04 方案形成记录，“待批准/拟定”等历史措辞以当前 contract/manifest 和 DIRECTION_APPROVAL.json.lockApproval 为准。
日期：2026-09-04。产品里程碑：MAP-VISUAL-FOUNDATION-01 · B。

A→B 总方向已批准；本文是 A 验收后的 B 具体方案，不是工程白名单授权。A 已推送并三源核验，source 为 `0315713fe41f76db2575e1ac45aa77781070cf1b`，见 [来源核验](SOURCE_AUDIT.json)。

## 1. 本批解决什么

从“纯色空白里放一块简陋战场”推进到“宣纸上的云山战场”：全视口纸感、远中近山和雾、战场台面边缘、真实入口门与终点标识连成一幅画。路线、怪物、阵眼、开放符位始终是注意力中心。

采用对话中已确认参考图的纸色、山雾层次和留白关系，不照抄其固定路径或大尺寸信息牌。本批完成第一套云山背景，不做第二地图族，不宣称整个无限地图系统已完成。

## 2. 推荐表现方案

**分层水墨位图 + 程序化战场。**

- 宣纸底纹与远山、中山、近景分别是独立灰阶/透明素材；由视觉配置着色、定位和调透明度。四层不是一张烘焙了道路、怪物或 UI 的整图。
- 雾、台面边缘和入口门采用轻量程序化笔触；避免密集高细分几何。装饰只占外围，战场中心留白，近景不能压住路线。
- 沿用现有棋盘 `paper`、framing 和地图坐标。全视口宣纸另建背景层，不能把棋盘缩小来容纳山景。
- 入口逐条读取真实路线起点，朝向取首段切线；双入口必须有两处入口。共同终点去重，只设一处终点标识，阵眼真实 HP 表现保持原样。
- 顶部双牌沿用现有样式并复验合计 ≤10% viewport；符卡、画符、灵机、登录和首页不重绘。背景不能新增触控阻挡。
- 本阶段先保证静态层次和战斗可读性，不增加独立相机漫游、粒子雾或复杂视差。素材尚未生成；批准后才按正式资产路径制作和验收。

## 3. 底层接线——不重新施工 A

现有 `InfiniteGameRuntime → assembleBattle → createBattleScene → createInkBattlefield` 已传递完整地图，缺口仅在 renderer 不消费身份。

新增纯视觉规格解析：

- v2 严格读取 `generation.mapFamilyId / obstacleLayoutId`，并验证版本及 identity/none/none；未知或不完整 envelope 立即失败。
- v1 没有 generation，继续通过 `visual.json` 中显式 `legacyVisualBindings[poolId]` 渲染；不改 v1 payload，不把坏 v2 当 v1，不默认猜云山。
- 视觉描述与 maps 活跃身份在配置加载时交叉校验；几何仍只来自 maps，视觉参数仍只来自 visual，不新增第二份地图政策。
- 身份解析放在创建 Scene/材质之前；失败不泄漏资源。所有新节点、纹理和 resize 观察器归当前 scene，换层统一释放。
- 分层图片必须有显式就绪/失败屏障，成功后才开始战斗；不能仅等引擎的 ready 标志。为此单列 InfiniteGameRuntime 的窄范围接线；生成规格、地图、数值与结算语义不改。加载失败不能把 controller 卡在 active battle，也不能伪造一场败局，取消后晚到回调不能复活节点；具体顺序须锁包前实证。

## 4. 候选工程路径（待批准，不是已锁白名单）

| 路径 | 职责 |
| --- | --- |
| `src/config/visual.json` | 新增背景 profile、布局、v1 显式绑定、构图和细节参数；非背景视觉块冻结。 |
| `src/config/schema/visual.ts` | 严格解析背景字段、引用、范围及预算。 |
| `src/config/ConfigService.ts` | maps/visual 活跃身份交叉校验，不引入 renderer 依赖。 |
| `src/render/mapVisualSpec.ts`（新增） | v1/v2 纯视觉解析，失败快而响。 |
| `src/render/cloudBackground.ts`（新增） | 分层背景、相机/尺寸适配与资源释放。 |
| `src/render/battleScene.ts` | 先解析再创建资源，传同一规格，接入背景 resize。 |
| `src/render/inkBattlefield.ts` | 消硬编码、台面边缘、入口/终点；保留 route/core/slot 接口。 |
| `src/app/InfiniteGameRuntime.ts` | 仅加入必需背景就绪/失败/取消屏障；不改地图生成、战斗或进度规则。 |
| `src/assets/background/cloud/paper-grain.png`（新增） | 独立纸纹，不含 UI、道路或文字。 |
| `src/assets/background/cloud/far-mountains.png`（新增） | 淡墨远山，透明背景。 |
| `src/assets/background/cloud/mid-mountains.png`（新增） | 中景山势，透明背景。 |
| `src/assets/background/cloud/near-ink.png`（新增） | 外围近景墨石/枝叶，透明背景。 |

推荐候选共 12 路径（6M+6A）。加载失败/取消的顺序和现有 controller 状态兼容尚未实证，因此这不是承诺已足够的工程白名单。最终以可行性核查后的 manifest 为准；若还需要第十三条路径，须逐项说明并批准，不能先给目录授权。

`maps.json`、MapGenerator、RNG、InfiniteRunController、assembleBattle、全部战斗/波次/经济、framing 公式、UI TypeScript/CSS、依赖版本均不在候选工程范围。

## 5. 一项必须批准的监督继任

A 最后一个测试明确要求旧 renderer 保留硬编码，见 `tests/map.runtime.foundation.gate.test.ts:748–760`。这是 A“不改视觉”的阶段性约束，与 B“消除该硬编码”正面冲突。

推荐新增继任尺子，而非原地改旧文件：

1. 原 A 20 项测试、A contract/gate/报告保持原始字节，继续在固定 A source 单独执行。
2. 新增 A-for-B 继任 20 项：前 19 项和最后一项的真实 runtime 断言完整保留；仅把“必须保留旧视觉硬编码”的阶段断言换成“真实身份驱动 renderer，禁止硬编码及静默兜底”。
3. 监督者明确记录继任关系，并在 `vitest.config.ts` 中显式选择继任文件；默认 `npm test` 与 B gate 用同一清单，不能只在包装器中偷偷过滤。
4. 拟定 B 新增 12 项，当前 B 矩阵为前序 138 + 继任 20 + B 12 = 170；原 A 20/20 在 A source 单列。不宣称“旧 158 原封不动全绿”，不使用 skip/only/todo 或死注释伪造兼容。

继任配置属于监督者路径，永不交工程师修改。上述迁移须批准并完成正反向自证后，才能形成正式 S。

## 6. 验收做到什么程度

机器门拟定覆盖 12 个主题：严格 schema、跨表引用、v2 实际消费、v1 显式兼容、坏 envelope 拒绝、失败零资源遗留、端点驱动、配置扰动真实生效、地图扰动真实消费、非玩法/非交互背景、resize 恢复、重复创建销毁。纹理加载成功/失败/取消、controller 未开始或可恢复和晚到回调必须在这些主题内逐条展开；不得为了固定 12 的数量漏测，实际条数随完整契约明确锁定。

浏览器拟定：

- 三 seed 各走桌面→竖屏→横屏→竖屏恢复，12 张实际 PREP 图；保持旧手机完整战场和 HUD 规则。
- 追加桌面/竖屏 2 张真实 COMBAT 图与 15–30 秒实战录像，检查入口附近出生怪、路线拐角、阵眼和符位不被背景遮挡。
- 单独标记的监督诊断证明各背景层有真实像素贡献、配置扰动改变画面、未知 ID 失败且清理；不能只证明 canvas 非空。
- 正常 production 用户路径复核 WebGL2、零 console/page/request/HTTP 错误、画符/灵机触控、旋转、重开和换层清理。独立加载失败负向诊断须记录预期错误并证明清理，不混入正常路径，也不能吞错维持零错误。
- 锁包前实测同机同场景 source 性能基线，确定纹理/节点预算和帧时门；预算只限制背景，不能牺牲战斗与手机完整画面。

## 7. 本批不做

不改普通 2–3 格、双入口 3 格、最多两路和 R3；不做深度解锁/权重、第二地图族、镜像旋转效果、玩法阻隔、地脉/Boss 规则或数值补偿。不重做怪物、符卡、技能特效或登录壳，不关闭债 #4/#6/#8。

结论最高仍为 `MOBILE_BROWSER_PREVALIDATED`；M5 浏览器不代表微信低端真机通过。

## 8. 放行顺序

审阅本方案（含分层素材和监督继任） → 完成素材加载/无 DOM 可行性与 source 性能基线 → 落定独立 brief、项目书、红线、contract、manifest、精确路径和可执行 gate → 完整监督包交用户批准锁定后提交 S → 从 S 创建工程树。

当前只完成方案与只读风险盘点。没有 B 业务修改、素材生成、测试修改或工程授权；详细前置项见 [锁包风险](PRELOCK_RISKS.md)。

## 2026-09-07 追加进展

以上为最初方案快照。用户“ok”后已完成加载/失败/取消可行性、source性能与浏览器观察器验证，并形成32路径监督草案、170项测试选集及精确12路径工程候选。当前可审版本见 [锁定审阅](LOCK_REVIEW.md)；原A测试与业务保持字节，新增继任与B测试属监督准备。尚无S或工程授权。
