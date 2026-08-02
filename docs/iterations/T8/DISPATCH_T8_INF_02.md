# T8-INF-02 工程派工

状态：`SPEC_LOCKED / READY_FOR_ENGINEER`

## 身份与起点

- 角色：`engineer`
- 起点：用户锁定后的 T8-INF-02 supervisor `S`
- 分支不得为 `main/master`

## 唯一可写路径

1. `src/render/battleScene.ts`（必改）
2. `src/render/battlefieldFraming.ts`（新增，必改）
3. `src/style.css`（必改）
4. `src/ui/BattleInteractionUI.ts`（可选；仅 CSS 无法满足时）
5. `src/ui/InfiniteRunUI.ts`（可选；仅 CSS 无法满足时）

## 施工要求

1. 纯 framing 模块校验尺寸、FOV 与基准半径为有限正数，并确定性返回相机半径；不得读取 DOM 或设备型号。
2. 保留 `visual.scene.camera.radiusWorldUnits` 作为最小构图基准，不改配置；各视口只在完整入镜需要时增大观察距离，并满足画面占用率下限。
3. `battleScene` 创建时立即应用 framing，并在 engine render 尺寸变化后于 scene 自有生命周期内重算。
4. 不附加可交互相机，不改纸面、路线、阵眼、符位或战斗层节点语义。
5. 手机窄屏重排无限信息、符卡、画符与灵机；保留全部文案、按钮、选择器、事件和桌面位置。CSS 足够时不得为凑路径修改 UI TypeScript。

## 自检

- `npm run check`
- `npx vitest run tests/t8.mobile.gate.test.ts tests/t8.infinite.gate.test.ts`
- `npm test`
- `npm run build`

提交必须单亲、非空、clean；不得推送。施工者自报不构成验收。
