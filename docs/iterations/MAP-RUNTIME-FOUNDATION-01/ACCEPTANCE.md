# MAP-RUNTIME-FOUNDATION-01 技术验收

状态：**TECHNICAL_ACCEPTANCE_PASS / AWAITING_USER_RELEASE_APPROVAL**
日期：2026-09-04。范围：MAP-VISUAL-FOUNDATION-01 · A。

## 1. 结论与可信链

地图生成协议已经接入真实无限爬塔运行链，不是仅写文档。A 技术验收通过；B 背景、完整多地图/难度调度和微信平台均未完成。

- source：`dc6de99f07b38413ce485e12e2b8324d39d69cc7`
- supervisor S：`21755ddd539d122456aca5058ef80f991dd3a336`
- S tree：`b6487c153412e6bf15adf3d7c5b971b5cea2dfdd`
- engineer I：`a79d93292034ee6d8170deb2b0055630afd0d949`
- I tree：`27252bf0f5aebbc64b50191f597273c134f6899e`

source→S→I 单亲直连；本地归档提交 V 为 I 的单亲直接子提交，可由 Git 日志解析，不在提交内自引用自己的 SHA。I 恰改 8 路径（1A+7M），15 个锁定监督文件零变化。

## 2. 实际完成与八路径

| 工程路径 | 实际交付 |
| --- | --- |
| `src/config/maps.json` | 版本、活跃身份和唯一命名空间 tombstone registry；旧几何未改。 |
| `src/config/schema/maps.ts` | 版本/ID/退役复用/引用/路线及当前无效果身份的严格校验。 |
| `src/game/battle/map/MapGenerationSpec.ts` | v1/v2 请求与结果协议。 |
| `src/game/battle/map/rng.ts` | 七域固定 salt 派生；旧 RNG 输出兼容。 |
| `src/game/battle/map/MapGenerator.ts` | v1 旧投影、v2 真实 envelope 和独立域消费。 |
| `src/game/infinite/InfiniteRunController.ts` | 从旧 battle spec 纯派生地图规格，不改变旧对象形状。 |
| `src/game/battle/combat/assembleBattle.ts` | 同 seed/同 pool 校验并透传；冲突在创建资源前抛错。 |
| `src/app/InfiniteGameRuntime.ts` | 真实无限流程显式接入上述规格，同一地图交付 scene。 |

v1 seed 1/2/8 逐字段兼容；v2 当前投影保持 v1，另输出地图族、拓扑、一级阻隔、identity、none 地脉和 none 特殊层身份。普通 2–3 格、双入口固定 3 格、最多两路、R3 2→1.25/3→1 和现有战斗规则均不变。

范围内类型完善：`GeneratedMap` 保留 v1/v2 联合类型，使下游可通过 `generation` 收窄，不擦除 B 将消费的身份；未改变运行结果或扩大白名单，已由原类型门和 L4 验证。

## 3. 验收结果

- 可信 boundary PASS；fresh-checkout 工程门 **16/16**。
- 增量 **20/20**，前序 **138/138**，全量 **158/158**；balance/isolation/config/TypeScript/production build 全绿。
- v1 回放、v2 确定性、七域扰动、非法版本/ID/tombstone、seed/pool 冲突均由锁定正负向门验证。
- production 启动→本地登录→首页→无限入口→PREP 地图：seed 1/2/8，**6/6 PNG**。桌面→竖屏→横屏→竖屏恢复通过，恢复图与初始竖屏逐字节相同。
- WebGL2 为 Apple M5 硬件渲染；console/page/request/HTTP 错误均为 0；HUD 排除后的 canvas 像素证明通过。
- L4 正确性/生命周期、范围/防假完成、地图可读性均 PASS，无本批阻断。

可信命令均从 S 工作树执行：

```text
node scripts/verify-map-runtime-foundation-01-boundary.mjs --target <engineer> --expected-head a79d93292034ee6d8170deb2b0055630afd0d949 --expected-tree 27252bf0f5aebbc64b50191f597273c134f6899e
node scripts/map-runtime-foundation-01-quality-gate.mjs --target <engineer>
node scripts/map-runtime-foundation-01-browser-evidence.mjs --target <engineer>
```

`<engineer>` 为本地 `/Users/justin/Documents/微信小游戏/.worktrees/futa-engineer-map-runtime-foundation-01`。机器证据于 2026-09-03 生成；2026-09-04 补齐独立复核并重新核验绑定，没有覆写已通过报告。

## 4. 证据索引

[验收汇总](evidence/acceptance-summary.json) · [原工程门](evidence/engineer-gate.json) · [原浏览器报告](evidence/browser-evidence.json)

[L4 正确性](evidence/l4-correctness-lifecycle.json) · [L4 范围](evidence/l4-scope-anti-fake.json) · [L4 可读性](evidence/l4-map-readability.json)

[桌面](evidence/browser/actual-desktop-seed-1.png) · [竖屏折线](evidence/browser/actual-portrait-seed-1.png) · [竖屏双入口](evidence/browser/actual-portrait-seed-2.png) · [竖屏直进](evidence/browser/actual-portrait-seed-8.png) · [横屏](evidence/browser/actual-landscape-seed-1.png) · [竖屏恢复](evidence/browser/actual-portrait-restored-seed-1.png)

两份自动报告保持原始字节和 `finalAcceptancePass=false` 的当时阶段事实；后续 L4 与归档结论单独追加在本记录和汇总中。全部截图是实际 production PREP 地图，不是动态实战证据。

## 5. 既有边界与后续

- A 没有新增背景、HUD 或怪物美术；seed 1 桌面/竖屏与前版已验收 PREP PNG 相同。
- 手机横竖屏纸面和核心战场完整；桌面符卡覆盖少量纸面下缘装饰区，但路线、阵眼、开放格无遮挡。不得声称全部 HUD 与整张纸面零相交。
- 债 #4/#6/#8 状态不变。深度解锁、地图权重、新地图族、变体效果、玩法地形、地脉/Boss 规则没有在 A 实装。
- 平台仅 `MOBILE_BROWSER_PREVALIDATED`；微信开发者工具、真机、真实微信登录和专项性能验收未执行。
- 首轮浏览器 preview 曾因沙盒监听 EPERM 中断，获准后同命令重跑成功；该项依据会话终端记录，没有首轮失败 JSON 可归档。成功报告确认 browser/preview/临时 candidate 已清理；旧 T8 prunable 条目不属于本批，保留未动。
- 仅本地归档，`releaseAuthorized=false`。未经新的明确批准，不 push、不建 PR、不合并 main、不打 tag。
- 下一步为 B `CLOUD-BACKGROUND-UI-01` 独立监督包：读取 A 身份、消除 renderer 硬编码，再升级云山背景层次和入口/终点构图。B 尚未施工，登录壳精修继续延后。

## 6. 2026-09-04 用户推送许可追加

产品负责人对本批分支推送请求回复“开始”。当前授权为 **USER_RELEASE_APPROVED / PUSH_ONLY**，仅推送 `codex/map-runtime-foundation-01-release` 到 `origin`；不包含 PR、main 合并、tag、强推或 B 施工。

[独立许可记录](evidence/user-release-approval-2026-09-04.json) 绑定批准时归档 V `15cfddb0e8fc51b27fad890baa43b8b260de7bbf`。上文及原验收汇总中的“未批准”保留其归档时点事实；本追加记录覆盖当前授权状态，但不修改任何原技术结论或证据。推送成功仍须另以本地 HEAD、远端 ref 和 GitHub API 的完整 SHA 交叉验证。
