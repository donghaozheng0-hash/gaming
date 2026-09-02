# Codex 施工简报 · MAP-RUNTIME-FOUNDATION-01

状态：`SPEC_LOCKED / READY_FOR_ENGINEERING`
用户批准：`2026-09-02`

source：`dc6de99f07b38413ce485e12e2b8324d39d69cc7`

## 目标

把地图的版本、身份和随机性写入无限战斗的真实运行链。此批只建设可回放的地图生成协议：以旧 `InfiniteBattleSpec` 派生规格，再经 `InfiniteGameRuntime`、`assembleBattle` 到 `MapGenerator` 显式传递；不改变 `InfiniteBattleSpec` 的旧对象形状，也不改变战斗、数值、路径或视觉结果。

## 固定交付

1. `maps.json` 成为地图生成协议、活跃身份和命名空间化退役 ID 的唯一配置真相源；tombstone 用 `{ kind, id }` 区分地图池、拓扑、格位、地图族、阻隔、变体、地脉与特殊层，现有地图几何、三模板和格位规则保持原义。
2. 地图 schema 严格校验受支持的 `mapGenVersion`、同一 kind 内唯一且不可复用的 ID、退役 ID、普通图至多两路、一级阻隔与当前无效果的地脉/特殊层身份；允许 `leyline:none` 与 `specialLayer:none` 作为不同命名空间的本地 ID 共存。
3. 新增 `MapGenerationSpec`，由 `deriveMapGenerationSpec(config, battleSpec)` 从旧 battle spec 生成明确版本化请求；不得给旧 `InfiniteBattleSpec` 增加可枚举字段，也不得由渲染层、深度数值或隐式默认猜测。
4. `MapGenerator` 同时支持：
   - **v1 compatibility projection**：seed `1/2/8` 的 `{ poolId, templateId, archetype, routes, openSlots }` 与现有版本逐字段一致；
   - **v2 generation envelope**：在兼容投影之外显式带出 `mapGenVersion`、`mapFamilyId`、`obstacleLayoutId`、`transformId`、无效果地脉和无效果特殊层身份。
5. 地图随机性固定为七个独立域：`mapFamily`、`pathTopology`、`obstacleLayout`、`transform`、`slot`、`leyline`、`specialLayer`。各域用锁定 salt 从 root seed 派生独立 RNG；`generateMapV2` 的七个 RNG 与九个选择结果必须是顶层 `const` 活绑定，只能在末尾 return 一次；`generateMap` 的唯一参数固定名为 `opts`，第一条语句只能是唯一、精确的 `opts.mapGeneration?.mapGenVersion === 2` 分支并直返它。拓扑抽取只使用 `pathTopologyRng`，开格数/选格/元素赋值只使用 `slotRng`，不得保留 shared RNG、赋值更新或死绑定。`pathTopology` 与 `slot` 的 salt 精确承接旧流第 1／第 2 次抽取，使当前 v2 的旧消费投影仍等于 v1。改变一个域的候选集不得推进其余六域的 RNG 流。
6. 当前只启用一个地图族、一级纯视觉阻隔、identity 变体、`none` 地脉和 `none` 特殊层；这些身份存在但不产生游戏效果。

## 当前地图宪法（本批只能执行，不能改写）

- 无限爬塔是唯一主流程；`1-x` 仍是副本表达，不得改造成章节主线。
- 现有 `chapter1_maps` 的 `straight_pressure`、`zigzag_path`、`dual_entry_merge` 均须保留；普通局开放 `2–3` 格，双入口固定 `3` 格，普通局最多两条活动路线。
- 旧总设计中的“开放 6 格”仅是历史背景，不能作为代码默认值、施工授权或验收依据。
- 当前 R3 运行基线冻结为开放 `2` 格补偿 `1.25`、开放 `3` 格补偿 `1`；本批不重新解释、不调整、也不把它写进新的地图政策。

## 工程白名单

1. `src/config/maps.json`
2. `src/config/schema/maps.ts`
3. `src/game/battle/map/MapGenerationSpec.ts`（新增）
4. `src/game/battle/map/rng.ts`
5. `src/game/battle/map/MapGenerator.ts`
6. `src/game/infinite/InfiniteRunController.ts`
7. `src/game/battle/combat/assembleBattle.ts`
8. `src/app/InfiniteGameRuntime.ts`

每一路径都必须有必要、实际被消费的 diff。需要第九条路径时停工并重新申请；不准先改后补。

## 明确不做

- 不改 `infinite.json`、R3、战斗公式、怪物、波次、掉落、符、融合、进度、地图坐标、路线、格位或平衡数值。
- 不改 `ConfigService`、渲染、战场、HUD、符卡、画符、灵机、登录/首页、CSS、素材或微信接入。
- 不在本批消除 `inkBattlefield.ts` 的地图族硬编码；该渲染接线是后续 B 批的独立任务，不能借 A 夹带。
- 不增加第二地图族、镜像/旋转生效、地脉效果、Boss 规则、地图深度解锁、权重、倍率或补偿。

## 完成定义

工程必须先通过边界与不可变监督文件检查，再通过版本/ID/七域隔离/旧 seed 回放/真实运行链的正负向 gate，以及既有全量回归、TypeScript 与 build。只报告实际 diff 和可复核证据；用户批准发布前不得 push、PR、merge、tag 或改动 `main`。
