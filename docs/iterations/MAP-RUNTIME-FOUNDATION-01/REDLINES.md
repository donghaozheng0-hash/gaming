# MAP-RUNTIME-FOUNDATION-01 版本红线

状态：`SPEC_LOCKED`（用户于 2026-09-02 批准）

以下红线是 machine-enforced contract 的文字来源；工程只能在唯一 supervisor 提交 S 形成并从 S 建立隔离 worktree 后施工。

1. 唯一 source 是 `dc6de99f07b38413ce485e12e2b8324d39d69cc7`。工程必须从该 source 的唯一 supervisor 提交 `S` 直接建树；工程提交 `I` 必须是 `S` 的单亲直接子提交。`main/master`、错误祖先、旁路提交或重写历史一律失败。
2. 施工者不得修改、删除、重命名、生成、格式化或借 ignored/untracked/mode/symlink 绕过任何监督文件。`docs/**`、`acceptance/**`、`tests/**`、`scripts/**`、依赖/构建配置与本任务 contract/manifest 都是只读监督线。
3. 工程只能改八条精确路径：`maps.json`、地图 schema、`MapGenerationSpec.ts`、`rng.ts`、`MapGenerator.ts`、`InfiniteRunController.ts`、`assembleBattle.ts`、`InfiniteGameRuntime.ts`。第九条路径、无关重排、空壳新文件或未消费的元数据均失败。
4. `maps.json` 只能补地图生成协议、身份与 tombstone registry；不得改现有 canvas、路径点、模板、候选格、路线数、开放格范围、元素池或其语义。
5. `infinite.json`、R3、平衡、怪物、波次、掉落、符、融合、进度、战斗公式、路径、格位、碰撞、射程、伤害、速度和资源经济绝对不可改。当前 R3 基线 `2 → 1.25`、`3 → 1` 只冻结复核，不构成施工授权。
6. 无限爬塔仍是唯一主流程；不得加入或恢复 `1-x` 章节主线。旧“开放 6 格”只属历史文本，当前规则仍是普通局 `2–3` 格、`dual_entry_merge` 固定 `3` 格、普通图最多两条活动路线。
7. 地图 generation 的唯一配置/退役 ID 真相源是 `maps.json`；schema、generator 与 gate 不得各自维护第二份活跃或 tombstone 列表。tombstone 必须使用 `{ kind, id }` 命名空间记录；同一 kind 内 ID 必须唯一、稳定、不可复用，不同 kind 可共享本地 ID。未知、同 kind 重复、非法版本、退役复用或旧 ID 语义漂移必须失败快而响。
8. 必须保留并实际支持 v1 回放。seed `1/2/8` 的 v1 compatibility projection `{ poolId, templateId, archetype, routes, openSlots }` 必须逐字段深等 source；新增 v2 字段不得混入该比较。
9. v2 必须产出可消费的 `generation` envelope，精确包含 `mapGenVersion`、`mapFamilyId`、`pathTopologyId`、`obstacleLayoutId`、`transformId`、`leylineId`、`specialLayerRuleId`。不得以 renderer 硬编码、隐式 fallback 或深度数值猜测这些身份。
10. 七个域只能使用固定具名派生：`mapFamily`、`pathTopology`、`obstacleLayout`、`transform`、`slot`、`leyline`、`specialLayer`。salt 与 `uint32(rootSeed + salt)` 算法由 contract 精确锁定；`generateMapV2` 的七个 RNG 与九个选择结果必须是顶层 `const` 活绑定，拓扑只吃 `pathTopologyRng`，开格数/选格/赋元素只吃 `slotRng`；该函数只能在末尾 return 一次，`generateMap` 的唯一参数必须是 `opts`，函数体第一条语句只能是唯一、精确的 `opts.mapGeneration?.mapGenVersion === 2` 分支并直返它。v2 内禁止 shared `createRng`、赋值更新、死调用或结果未消费。修改一域候选不得推进其他六域的 RNG 流。当前 v2 的旧消费投影必须等于 v1，既有 `createRng` 对其他消费者的输出不得漂移。
11. 本批只可声明一个地图族、一级纯视觉阻隔、`identity` 变体、`none` 地脉、`none` 特殊层。不得启用第二地图族、镜像/旋转效果、玩法地形、地脉数值、Boss 规则、深度解锁、权重、倍率或补偿。
12. 生产链必须以旧 `InfiniteBattleSpec` 经纯 `deriveMapGenerationSpec` 派生请求，再由 `InfiniteGameRuntime`、`assembleBattle` 传到 `MapGenerator`；旧 spec 对象形状必须不变。legacy 参数与 envelope 的 `seed`、`poolId` 同时存在时必须逐项相等，任一冲突都必须失败快而响。只新增类型、只在单元测试中调用或让 generator 自行猜测均不算完成。
13. 不改 `ConfigService`、任何 render/UI/CSS 文件、`inkBattlefield.ts`、背景、HUD、符卡、画符、灵机、登录/首页、资产或微信接口。B 批的背景/renderer 消硬编码在 A 验收前不得施工。
14. 不得削弱、skip、only、todo、伪造或替换监督测试；不得用口头自报、静态截图、死分支、fixture 特判或“gate 绿了”代替真实链路与负向证明。
15. 验收先检查 supervisor 文件不可变、source→S→I、HEAD/index/工作区/untracked/ignored、rename/copy/delete/mode/symlink，再运行功能门；任何边界命中立即停止并失败。
16. 每一条白名单路径都须有必要的任务 diff，且新规格、schema 元数据、domain RNG 和运行时透传都须被真实消费。消极怠工、留空实现、无效 import、只改注释或只加测试目标均失败。
17. 结论最多是“浏览器/本地运行链已验证”，不得宣称微信真机、正式美术、发布或最终地图系统完成。
18. 未经用户明确发布批准，不得 commit 到 `main`、push、PR、merge、tag、创建 release 或改远端状态；工程完成只能交监督验收报告。

监督者同样不得替施工者写业务实现。若尺子本身需要调整，只能新增可追溯 errata 并重新取得用户批准。
