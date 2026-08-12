# UI-MVP-01 技术验收归档

状态：**TECHNICAL_ACCEPTANCE_PASS / USER_RELEASE_APPROVED / PUSH_ONLY**
日期：2026-08-12

## 1. 可信链与施工边界

- source：`fe8ed80cb5a5e7b88a06c9cd1c1b0e3cf9788e7a`
- supervisor S：`6a9aa887bda1c17d0b14f74f72eaca34acf101e0`
- engineer I：`9206219a75a74d913c85c01730bbda0859b7576a`
- engineer tree：`2e4e25821b24bbc53c728ec893b89849eba9fa23`

I 是 S 的单一直接子提交，只修改锁定的 6 个工程路径（3 新增、3 修改）：

- `index.html`
- `src/main.ts`
- `src/app/AppShellController.ts`
- `src/app/LocalPlayerSessionStore.ts`
- `src/ui/AppShellUI.ts`
- `src/style.css`

施工者未修改任何监督文件、合同、manifest、门禁、测试、配置、玩法或数值。

## 2. 完成内容

- 打通“启动页 → 本地体验登录 → 主界面 → 现有无限爬塔 → 真实战斗”。
- 主界面唯一可玩入口为“无限爬塔”，保持 R9；未引入 `1-x` 主线语义。
- 本地会话使用严格 v1 schema；刷新恢复登录态，不复制或篡改既有无限进度。
- 登录页明确“微信账号尚未接入”，不伪装微信登录。
- 水墨宣纸 UI 同版覆盖桌面、手机竖屏与手机横屏恢复画面。

## 3. 技术验收

- UI-MVP-01：`8/8`。
- 前序回归：`116/116`；全量：`124/124`。
- fresh-checkout 工程门：`16/16`；balance / isolation / config / TypeScript / build 全绿。
- production 浏览器：12/12 PNG、12/12 像素证明、桌面鼠标全流程、手机 touch + reload + rotation 全部 PASS。
- 两路 WebGL2 成立；console / page / request / HTTP 错误总数为 0。
- L4 correctness/lifecycle、scope/anti-fake、visual/mobile 三路 PASS，无 blocker。

## 4. 证据

- [验收汇总](evidence/acceptance-summary.json)
- [用户发布许可](evidence/user-release-approval.json)
- [工程门报告](evidence/engineer-gate.json)
- [浏览器报告](evidence/browser-evidence.json)
- [L4 正确性与生命周期](evidence/l4-correctness-lifecycle.json)
- [L4 范围与防假完成](evidence/l4-scope-anti-fake.json)
- [L4 视觉与手机](evidence/l4-visual-mobile.json)
- [手机启动页](evidence/browser/mobile-splash.png)
- [手机本地登录](evidence/browser/mobile-local-login.png)
- [手机主界面](evidence/browser/mobile-home.png)
- [手机无限入口](evidence/browser/mobile-infinite-entry.png)
- [手机真实战斗](evidence/browser/mobile-battle.png)
- [桌面主界面](evidence/browser/desktop-home.png)
- [桌面真实战斗](evidence/browser/desktop-battle.png)

`evidence/browser/` 共归档 12 张原始 PNG；文件哈希由浏览器报告与验收汇总双重绑定。

## 5. 非阻断债与边界

- 债 #8：若 `InfiniteGameRuntime.start()` 同步抛错，会响亮失败并清理失败 runtime，但当前需刷新页面才能恢复壳层；正常桌面与手机流程均未触发，不阻断本轮目标。
- 本结论严格为 `MOBILE_BROWSER_PREVALIDATED`。微信开发者工具、真机、真实微信登录均未执行，`platformComplete=false`。
- 产品负责人已于 2026-08-12 批准仅将 `codex/ui-mvp-01-release` 推送到 `origin`。
- 本次许可不代表当前 UI 视觉已定稿；产品负责人明确指出画面仍偏素、缺少目标水墨感，后续视觉迭代另行锁定。
- 未授权创建 PR、合并 `main` 或 tag；微信平台结论亦未扩大。
