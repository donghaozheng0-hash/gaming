# Codex 施工简报 · UI-MVP-01

状态：`SPEC_LOCKED`（用户于 2026-08-12 批准锁定）

## 0 · 目标

交付 T9 UI MVP 的最小真实链路：`启动页 → 本地体验登录页 → 主界面 → 现有无限爬塔入口 → 真实战斗`。本批不接微信 SDK，不宣称微信登录完成。

## 1 · 铁律

- 工程只准修改 manifest 的 6 个精确路径；监督文件绝对只读。
- 无限爬塔仍是唯一主流程；不得把 `1-x`、章节或副本写成主线。
- 登录页必须明示“本地体验，微信账号尚未接入”；禁止调用或伪造 `wx.login`。
- 不改玩法、数值、配置、战斗、渲染、无限进度结构或既有 T8 行为。
- 桌面与手机同版验收；浏览器最高结论仍是 `MOBILE_BROWSER_PREVALIDATED`。

## 2 · 必读

1. `docs/PROJECT_BRAIN.md` 与 `docs/DESIGN_RULINGS.md` 的 R9/R10。
2. `docs/VISUAL_DIRECTION.md`。
3. `acceptance/iterations/UI-MVP-01/{contract,manifest}.json`。
4. `tests/ui.mvp.gate.test.ts`。
5. 本目录项目书、红线、派工与监督手册。

## 3 · 精确接口

- `LocalPlayerSessionStore`：只依赖注入的 `getItem/setItem`；存储 schema v1；坏 JSON、坏版本、坏字段直接抛错。
- `AppShellController`：确定性状态机 `splash → localLogin|home → home → launchingInfinite`；非法转移抛错；无限入口最多启动一次。
- `AppShellUI`：DOM 薄壳；颜色只取 `config.visual.palette`；手机安全区与触控优先。
- `main.ts`：先挂载 shell；只有 controller 的 `launchInfinite()` 才创建并启动既有 `InfiniteGameRuntime`。

## 4 · DoD

- 启动、登录、主界面、无限入口均为真实可操作状态，不是静态文案。
- 本地昵称经 trim 后为 1–8 个 Unicode 字符并持久化；刷新后从启动页直接恢复主界面。
- 主界面唯一可玩 CTA 是“无限爬塔”，显示当前深度与最高已通关层数。
- 进入无限后 shell 被卸载，现有无限入口与真实战斗可继续操作。
- UI-MVP-01 `8/8`、旧回归 `116/116`、全量 `124/124`、TypeScript/build 全绿。
- production 浏览器完成桌面与竖屏全路径，并以横屏 home-rotated 证明旋转保持状态；无越界、交叠、点击穿透、空白帧或错误。

## 5 · 自检

```bash
npm run check
npx vitest run tests/ui.mvp.gate.test.ts
npm test
npm run build
```

## 6 · 交付输出

列出变更路径、状态机行为、存储 schema、门禁结果、浏览器证据与所有顺手优化；不得 push。
