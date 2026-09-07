# CLOUD-BACKGROUND-UI-01 · 监督验收操作表

状态：`SPEC_LOCKED`。2026-09-07 用户已批准；形成 S、工程从 S 产生单提交 I 后，才运行工程验收。所有命令从可信监督树执行，不能用工程树自己的脚本副本。

## 机器与浏览器顺序

1. `node scripts/verify-cloud-background-ui-01-package.mjs --target <I 工作树>`：先检查 S/I 直接父子、12 路径、干净树、非 main、旧事实冻结。
2. `node scripts/cloud-background-ui-01-quality-gate.mjs --target <I 工作树>`：从固定提交新建临时快照；原 A20 在 source 快照单列；继任20+B12+前序138=170；检查固定相机方法与 Runtime 非授权方法、纹理预算、配置、数值、类型和构建。任何阶段失败即停止。
3. `node scripts/cloud-background-ui-01-browser-evidence.mjs --target <I 工作树>`：真实 production 进入链；三 seed 四视口共12张 PREP、2张 COMBAT、16秒实战片段；每层像素、配置扰动、未知身份、素材灰阶/透明度、画符/灵机触控、实际 Runtime 加载失败重试与取消。
4. 使用 `node scripts/cloud-background-ui-01-performance.mjs --target <固定 source 工作树>` 与 `--target <I 工作树>` 串行生成配对数据。期间关闭其他自动浏览器采样，不并跑编译或测试；使用相同 host/Chrome/viewport。
5. `node scripts/compare-cloud-background-ui-01-performance.mjs --baseline <source report.json> --candidate <I report.json>`：逐场景比较三轮 p95 中位数、draw calls、资源数与清理。源码快照相同而设备/浏览器不同也不能混用。
6. 完成下面的真实换层与 L4 人工复核，归档 V 后才提交用户审阅发布。工程门和浏览器脚本的 PASS 都不是最终发布许可。

锁前 `--source-smoke` 只验证真实原版进入流程与取证注入，不包含 B 业务完成判断。当前源版四视口已通过；新资产、B 的负例与触控新增取证分支需在 I 上实际运行，不能把源版 smoke 冒充整门通过。

## 实际重开与换层（人工监督记录，不能略去）

在通过浏览器门的同一 production 构建中，以真实 UI 进入战斗，记录 I/tree、seed、视口、初始 controller/storage/Scene/纹理数量。让战斗自然结算；在胜利后点击“继续”，在自然失败后点击“重试”。不得调用 settle、改存档、改数值、假发胜负事件来凑路径。

分别记录旧 Scene.isDisposed、旧节点是否全部销毁、新 Scene 数、内部纹理数、当前深度/activeBattleId、同层重试 seed 和下一层 seed。至少 3 次实际场景切换；缓存不得随切换累积，最后 Runtime.dispose 后 scene/cache=0。重开失败仍应可再点操作恢复。缺少自然失败或胜利的任何一条证据时，该项保持未通过，不能靠 headless 测试替代。

## L4 画面与边界

- 正确性/生命周期：实战路径的所有怪物、入口、共同终点、阵眼与符位读真实 map；加载失败/取消没有开战、结算或写进度；dispose 后无观察器或回调复活资源。
- 范围与反作弊：逐路径 diff；12 精确工程文件；maps、七域 RNG、2–3/双入口3格、最多两路、R3与数值全冻；禁止通过 metadata、空节点、死分支、烘焙整图伪造视觉消费。
- 视觉可读性：打开全部14张图与16秒录像，逐一检查出生处、每个拐角、阵眼HP、开放符位。山体与近景不得覆盖怪物轮廓/血条；背景不抢路线墨色；手机整场可见；横竖屏恢复无拉伸/跳位；顶角双牌面积≤10%。纸纹全屏连续，远中近层次真实，保留中央留白。
- 美术来源：四PNG各自记录生成工具、提示词、可恢复源路径、SHA256、尺寸、通道/透明度和文件体积；L4检查没有道路/文字/UI/怪物烘焙。机器只能校验部分属性，不能替代画面审阅。

每项记录结论、所看证据路径/哈希、具体问题和是否需返工。未通过时只新增返工单；工程在 allowlist 内修改业务。监督标准要变则新增 errata，不能改旧锁定尺子。

## 当前预锁结果

真实PNG/API诊断通过（含HTTP失败、解码失败、两类取消、GPU像素和引用接力）。source性能12轮通过。当前测试 170：157通过，13为未施工B的预期红；TypeScript通过。仅 Vitest 选择和新监督文件改变，业务为零。详见 PRELOCK_PROGRESS.md 与 evidence/。
