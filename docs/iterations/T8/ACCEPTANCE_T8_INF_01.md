# T8-INF-01 验收归档

状态：`USER_RELEASE_APPROVED / 待远端 PR`
日期：2026-08-02

## 1. 可信提交链

- source：`43f80719f996d8a58fb7271581771f49a84d318d`
- supervisor `S`：`c2880714b95988122523024cc7fb93911d4de340`
- engineer `I`：`e3d702753e2571b5642ea06e0a668821654cdc92`
- engineer tree：`fb09d4dd5970292d8e85fe7597186484bee70179`

施工提交严格修改批准的七个业务文件，监督文件、配置、公式、旧 gate、依赖和工具链零变化。

## 2. 验收结论

- 边界门：PASS。
- T8 专用测试：`10/10`。
- 全量回归：`110/110`。
- balance / isolation / config / TypeScript / production build：PASS。
- Chrome `1280×720`、`390×844`：WebGL2、入口中心命中、console/page/request/HTTP 零错误、指定控件零矩形相交。
- L4 correctness：0 blocker / 0 high。
- L4 scope and cleanup：0 blocker / 0 high。

据此，T8-INF-01 的锁定目标“无限入口 → 真实 T7 战斗 → 结算 → 继续或重试 → 本地最高深度”通过。该结论不等于完整 T8，也不等于手机画面适配完成。

## 3. 产品负责人追加观察

产品负责人复核 `390×844` 截图后指出：竖屏只显示横屏战场的局部，纸面、路线和战斗空间没有完整进入手机视野。自动门禁的“控件不相交”只证明 DOM HUD 未互相遮挡，不能替代“游戏画面完整可读”。

该问题不回改已验收的 I，也不伪装成 T8-INF-01 已完成能力；已登记为下一子迭代 `T8-INF-02` 的最高优先级阻断项，详见 [NEXT_T8_INF_02_MOBILE.md](NEXT_T8_INF_02_MOBILE.md)。

## 4. 证据

- [工程门报告](evidence/T8-INF-01/engineer-gate.json)
- [浏览器报告](evidence/T8-INF-01/browser-evidence.json)
- [L4 正确性](evidence/T8-INF-01/l4-correctness.json)
- [L4 范围与清理](evidence/T8-INF-01/l4-scope-cleanup.json)
- [验收汇总](evidence/T8-INF-01/acceptance-summary.json)
- [用户发布许可与手机后续条件](evidence/T8-INF-01/user-release-approval.json)
- [桌面截图](evidence/T8-INF-01/browser/1280x720.png)
- [手机截图](evidence/T8-INF-01/browser/390x844.png)

## 5. 发布边界

本记录只授权把 source→S→I 与验收归档推送为 draft PR。未经产品负责人再次批准，不得合并 `main`、打 tag 或宣称完整 T8 发布。
