# UI-MVP-01 工程派工

状态：`SPEC_LOCKED / READY_FOR_ENGINEERING`

## 身份与起点

- 角色：`engineer`
- 起点：用户锁定后的 UI-MVP-01 supervisor `S`
- 分支不得为 `main/master`

## 唯一可写路径

1. `src/app/AppShellController.ts`（新增，必改）
2. `src/app/LocalPlayerSessionStore.ts`（新增，必改）
3. `src/ui/AppShellUI.ts`（新增，必改）
4. `src/main.ts`（必改）
5. `src/style.css`（必改）
6. `index.html`（必改；仅标题与既有静态壳元信息）

## 施工要求

1. controller 只做状态转换与一次性启动保护，不访问 DOM、window、location、localStorage 或微信 API。
2. session store 只依赖注入的 `getItem/setItem`；固定 schema v1；昵称 trim 后 1–8 个 Unicode 字符；非法数据抛错。
3. UI 只渲染 controller snapshot 并调用公开动作；所有玩家可见颜色从 `config.visual.palette` 注入 CSS 变量。
4. `main.ts` 初始不得调用 `InfiniteGameRuntime.start()`；只有 `launchInfinite()` 成功后才创建并启动 runtime，随后卸载 shell。
5. 主界面只读 `LocalInfiniteProgressStore.load(config)` 的结果，显示 `highestClearedDepth` 与其 `+1` 得到的当前层；不另存副本。唯一可玩 CTA 为“无限爬塔”。
6. 保留现有 debug/styleboard 守门和 HMR dispose；不得为了凑路径做无关重排。

## 自检

```bash
npm run check
npx vitest run tests/ui.mvp.gate.test.ts
npm test
npm run build
```

提交必须单亲、非空、clean；不得推送。施工者自报不构成验收。
交付门会扫描 ignored 污染；自检生成的本工作树 `node_modules/`、`dist/`、`reports/` 必须在交付前清理，不得删除或移动其他工作树/用户文件。
