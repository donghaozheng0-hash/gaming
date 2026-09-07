# CLOUD-BACKGROUND-UI-01 · 正式派工

状态：`SPEC_LOCKED / DISPATCH_ENABLED`。2026-09-07 用户回复“开始吧”批准完整监督包；本文件随 S 提交生效，工程必须从 S 的独立工作树开始。

任务：按项目书实现第一族四层背景、视觉身份真实消费、端点标识和开战前纹理屏障。候选工程路径只取 manifest 的 12 条（6M+6A）；其他路径全部只读。

固定接口：`resolveMapVisualSpec(config,map)` 返回 `ResolvedMapVisualSpec`；`preloadCloudBackgroundAssets(engine,config,{signal})` 返回 Promise，其 lease 暴露幂等 `dispose()`。Scene Texture 接手缓存引用后才能 dispose lease。实际 Runtime 在 beginBattle 前 await；取消和失败由原异步 UI 错误恢复路径处理。

观察接口：四层真实 mesh 命名为 `cloud-background-paper/far/mid/near`，material 的 alpha/tint、世界变换来自选定层配置；入口根 TransformNode `map-entry-N`，终点根 `map-goal-N`。根位置 X/Z 为真实端点，入口 rotation.y 为首段切线；根必须有可见几何。原 paper/route/core/slot 和山层观察接口保持。

施工顺序：严格配置与纯解析 → 程序化层接缝及资源生命周期 → 四张独立素材接入 → 端点/台面/外围构图 → 机器自检与真实手机画面复验。正式素材采用 imagegen 工作流，生成来源保留在允许的临时报告目录，由监督验收归档；不能新增第五张工程素材路径。

工程自检：`npm run check`、`npm test`（170）、`npm run balance`、`npm run build`。可信工程门、浏览器门及预算已锁定，按 SUPERVISOR_MANUAL.md 执行，不得工程自改标准。

开发同步：保持 Vite 开发服务，向用户展示 390×844 手机尺寸实时预览；预览包装只放临时报告区，不新增工程白名单路径。明确标记浏览器预览，微信小游戏目标不变，微信 DevTools/真机门仍独立。

仅在完整 S 已锁定后，范围内尺寸、透明度、位置与墨色的小幅优化可按已有授权直接实施。越出 12 路径、改变地图/数值或修改验收标准时停止并回报。
