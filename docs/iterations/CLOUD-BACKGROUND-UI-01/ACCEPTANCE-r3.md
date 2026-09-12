# CLOUD-BACKGROUND-UI-01 · 本地技术验收 r3

2026-09-12。Decision: PASS（本批技术范围；发布待用户批准）。显示版本：MAP-VISUAL-FOUNDATION-01 · B。

## 提交与范围

- Source P：`0315713fe41f76db2575e1ac45aa77781070cf1b`。
- 锁定 S：`a6d9895e0bb10b3589c92ecb510d2c505bdce0af`；可信门禁 E1：`7b2499ba92851cf8e505ed4bb5a25daab12ef520`。
- 候选 I3：`c992afe572e7c473a372060e37bc65e5afd5b187`，tree `5e3dfcdc842f6e4a58d17abfe63fedbb14e1a009`，是 S 的直接单子提交；累计仍为原白名单 12 文件（6M、6A）。
- 相比 I2 `3d7f7b3d85747cab6132d0c855bc918be7019bde`，只改 `src/app/InfiniteGameRuntime.ts`，11 行新增、1 行删除。未改地图、controller、数值、UI、PNG 或验收标准。
- 旧 V2 `af306db139ec8ecf6e807773fe7dca02dc8d9420` 和返工记录 `371fb97b7f1fa310071947bfaffb7b686e874b17` 保留。此次 V3 仅追加本文件与 EVIDENCE-r3.json。

## 主流程判断与修复

Bug 层提出的 readiness 失败后无法重试，与已做启动流程直接相关，主流程复现后采纳。引擎内部后续异步 isReady 异常只记为未经验证风险，本批不扩查、不独立阻断。Bug 层的定点跟进未返回报告；以下复现和复验由主流程完成，不宣称 Bug 层重新验收。

修复保留已注册但尚未启动完成的同一份 battle spec；失败时清理场景，原按钮再次操作时重用该 spec。成功启动和销毁时清除待启动 spec。失败期间 controller 保持 battle 状态，属于等待恢复而非回滚；没有重复 beginBattle、伪造结算、改 seed/深度或写存档。

## 实际验收

从可信 E1 工作树执行原脚本，目标为干净 I3 候选树；只在进程内设置 `core.quotePath=false`。原监督文件、脚本和历史报告未修改。

- 原 quality gate：13 阶段 PASS；原 A20 单列、继任20+B12+前序138=170 全过。Isolation/config/TypeScript/balance/build 均通过。
- 原 production browser：12 张 PREP、2 张 COMBAT、16 秒视频；真实像素、触控、PNG 失败重试、取消均 PASS。
- 单一故障—同回调重试用例：I2 复现 already-active；修复后成功。同一用例使用真实 Runtime/controller，外围引擎/UI mock；修复自检发生于提交前，其后业务代码原样提交。
- I3 真实生产浏览器补证：仅在临时构建注入一次 readiness 超时事件。失败后原开始按钮恢复、Scene/cache 为 0/0；再次点击进入同一 infinite:1、相同 seed，Scene/cache 为 1/4，存档不变；最终销毁归零。这是受控事件注入，不代表自然超时发生率，也不代表所有引擎异常都可恢复。
- 自然失败重试一次（深度1→1、seed1→1），自然胜利继续两次（深度1→2→3、seed2→3→4）均通过；旧节点分别644/92/94个全部销毁，场景1、纹理缓存4无累积，两条旅程最终均归零。未强制胜负、改 tick、存档或数值。
- 新鲜配对性能：同机同方法先 P、后 I3 串行运行，各12样本；原比较器 PASS。桌面 PREP/COMBAT CPU P95 增量0.5/0.4ms，手机0.3/0.8ms；rAF P95 增量至多0.1ms，各组 draw calls 比 P 少22。仅为本机测量，不外推微信真机。

L4：相对 I2 的单文件差异复核无本批阻断。14张正式截图中13张与已审 I2 文件哈希相同，另1张桌面战斗截图及2张恢复截图已查看。16秒视频全时段按4fps抽取64帧顺序查看，未观察到背景遮挡移动单位或路径；不是逐一查看所有编码帧。四张 PNG 与既有来源索引一致。

完整输入绑定、SHA256、原始报告和媒体路径见 [证据索引](EVIDENCE-r3.json)。其中阶段报告的 `finalAcceptancePass:false` 保留原事实，不回写为最终发布通过。原始媒体仍在本机忽略目录；Git 归档是索引，不是可移植媒体包。

## 结论与边界

- `TECHNICAL_ACCEPTANCE_PASS / AWAITING_USER_RELEASE_APPROVAL`。主流程关闭本次采纳的启动重试问题，无需 Bug 层重复全套或扩项检查。
- 用户对符箓区宽度、三点控件尺寸及整体比例的反馈仍待独立 UI 方案处理，不视为最终美术获批；历史债务 #4/#6/#8 保持未关闭。
- 手机预览服务已指向 I3，入口保持 `http://127.0.0.1:5173/reports/mobile-preview.html`；HTTP 已验证，未宣称用户当前标签页已刷新。
- 平台结论仅 `MOBILE_BROWSER_PREVALIDATED`；微信开发者工具、真机、正式微信登录和小游戏运行时尚未验收。
- 未推送、未建 PR、未合并、未打 tag。下一步是用户决定是否发布此技术候选；原始脏主树与独立 UI/Bug 工作树未动。
