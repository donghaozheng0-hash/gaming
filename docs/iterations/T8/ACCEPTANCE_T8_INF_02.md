# T8-INF-02 验收归档

状态：TECHNICAL_ACCEPTANCE_PASS / USER_RELEASE_APPROVED / PUSH_ONLY
日期：2026-08-08

## 1. 可信提交链

- source：`2d3e3e8ec3bba45413941f11d38b4c239719e938`
- supervisor S：`2f5407aa17b2b8b0f40dd8e488c8a57d8cf9c71a`
- supervisor errata E1：`112dff1faeee8e3ec800e7f3e149cf9570fd605d`
- supervisor errata E2：`f63488e0d3a9c5f5ac2b61539c3fc5a72b8a7231`
- supervisor errata E3：`4de2cf82806c126e5d79fcc23871b3d6184c560e`
- supervisor errata E4：`f47201898a68460140d4b4ebe1e13170a81054cc`
- engineer I4：`231da329404bbb958d96175af4e3e3753b46cd8f`
- engineer tree：`cf51ca7f3c434aae3017dd10fd9be259d7cc0c68`

E1～E4 均为追加式监督勘误，没有改写旧提交。I4 只修改三个获准业务路径：

- `src/render/battleScene.ts`
- `src/render/battlefieldFraming.ts`
- `src/style.css`

施工者没有修改监督文件、测试、脚本、配置、玩法、数值、存档或平台声明。

## 2. 技术验收结论

- 角色边界与逐提交路径边界：PASS。
- T8-INF-02 专用测试：`6/6`。
- T8-INF-01 回归：`10/10`。
- 全量回归：`116/116`。
- balance / isolation / config / TypeScript / production build：PASS。
- production 实际游戏：`1280×720` 与 `390×844` 均 PASS。
- framing：seed 1、2、8 各完成 `1280×720 → 390×844 → 844×390 → 390×844`，`12/12` 截图 PASS。
- `19/19` PNG 哈希与浏览器报告一致；console、page、request、HTTP 错误均为零。
- L4 手机 UI、framing 几何与像素、范围与清理三路独立复核：PASS，无 blocker。

据此，T8-INF-02 的锁定目标“移动端完整战场 + 桌面零回退 + 既有 HUD 安全区适配”取得浏览器技术验收通过。

## 3. 平台边界

本批结论严格限定为 `MOBILE_BROWSER_PREVALIDATED`：

- `platformComplete=false`
- `wechatDevtoolsExecuted=false`
- `realDeviceExecuted=false`
- `automatedFinalAcceptancePass=false`

因此不得表述为“微信小游戏适配完成”“微信开发者工具通过”或“真机通过”。微信开发者工具与真机验收仍是后续平台阶段。

## 4. 证据

- [工程门报告](evidence/T8-INF-02/engineer-gate.json)
- [浏览器报告](evidence/T8-INF-02/browser-evidence.json)
- [L4 手机 UI](evidence/T8-INF-02/l4-mobile-ui.json)
- [L4 framing 几何与像素](evidence/T8-INF-02/l4-framing-geometry.json)
- [L4 范围与清理](evidence/T8-INF-02/l4-scope-cleanup.json)
- [验收汇总](evidence/T8-INF-02/acceptance-summary.json)
- [用户发布许可](evidence/T8-INF-02/user-release-approval.json)
- [手机 PREP](evidence/T8-INF-02/browser/390x844-prep.png)
- [手机 COMBAT](evidence/T8-INF-02/browser/390x844-combat.png)
- [手机画符轨迹](evidence/T8-INF-02/browser/390x844-draw-overlay.png)
- [已修复的 seed 1 桌面首帧](evidence/T8-INF-02/browser/framing-seed-1-1-1280x720.png)

`browser` 目录共归档 19 张 PNG：7 张实际游戏画面与 12 张三 seed / 四视口 framing 证据。

## 5. 发布边界

产品负责人已于 2026-08-08 明确批准把 `codex/t8-inf-02-release-r1` 推送到 `origin`。本次授权仅限 push；不授权创建 PR、合并 `main`、打 tag，亦不授权宣称完整 T8 或微信平台发布完成。
