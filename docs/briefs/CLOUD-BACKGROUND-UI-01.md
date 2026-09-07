# CLOUD-BACKGROUND-UI-01 · 锁定 brief

状态：`SPEC_LOCKED / ENGINEER_AUTHORIZED_FROM_S`。2026-09-07 用户批准完整包开工。

目标：第一地图族完成分层水墨背景及真实端点标识，并让 renderer 消费 A 的地图视觉身份。全屏纸纹、云山远中近景、轻雾和台面边缘服务战斗；不调整玩法、数值、framing 或其他 UI。

source：`0315713fe41f76db2575e1ac45aa77781070cf1b`。候选工程 12 路径、6M+6A，详见 [方案](/Users/justin/Documents/微信小游戏/.worktrees/futa-supervisor-cloud-background-ui-01/docs/iterations/CLOUD-BACKGROUND-UI-01/PROPOSAL.md)。

关键痛点：消除云山硬编码；用真实 map 驱动入口和终点；在开战前确认四张背景 PNG 成功加载，失败/取消不动 controller 和存档；兼容 v1，坏 v2 直接拒绝；旧 A 尺子保留，显式新增 B 继任。

交付依据：[项目书](../iterations/CLOUD-BACKGROUND-UI-01/PROJECT_BOOK.md)、[红线](../iterations/CLOUD-BACKGROUND-UI-01/REDLINES.md)。性能/资源基线与可执行门禁已形成，提交 S 后派工。开发同步提供手机尺寸实时浏览器预览；目标仍是微信小游戏，验收最高为手机浏览器预验证，非微信真机完成。
