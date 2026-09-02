# MAP-RUNTIME-FOUNDATION-01 项目书

状态：`SPEC_LOCKED / READY_FOR_ENGINEERING`
用户批准：`2026-09-02`

source：`dc6de99f07b38413ce485e12e2b8324d39d69cc7`

## 痛点

当前地图只以单一 seed 串行抽取模板、开放格与五行，运行链没有显式的版本或地图身份。它可以跑，但无法安全扩展地图族、阻隔、变体、地脉与特殊层；未来背景若直接在 renderer 内写死地图族，会让地图逻辑和视觉再次耦合。

本批先解决前者：建立版本化、可回放、可审计的生成底座。后者的 renderer 消硬编码和背景升级留给独立 B 批，不能混入本次工程。

## 最小完整解

```text
maps.json（协议/身份/tombstone 真相源）
  → maps schema（严格校验）
  → deriveMapGenerationSpec(config, InfiniteBattleSpec)
  → InfiniteGameRuntime
  → assembleBattle
  → MapGenerator
  → GeneratedMap（v1 compatibility projection + v2 generation envelope）
```

- `MapGenerationSpec` 是唯一的运行时请求协议；版本、地图族、阻隔、变体、地脉和特殊层均显式表达。
- `maps.json` 的版本化地图生成块是活跃 ID 与退役 ID 的唯一 registry。tombstone 使用 `{ kind, id }`；同一 kind 内一个 ID 只能是活跃或退役之一，退役后永不复用。不同 kind 可共享本地 ID（例如 `leyline:none` 与 `specialLayer:none`），未知、同 kind 重复或语义漂移必须失败快而响。
- `MapGenerator` 保留 v1 的旧可观察投影，同时实现 v2 envelope。v1 兼容比较只比较旧字段，不能因新增 envelope 字段而伪造“完全不变”。
- 旧 `InfiniteBattleSpec` 的可枚举字段必须保持不变；生产无限流程通过纯派生函数得到 `mapGeneration` 并显式传递，而非由 `MapGenerator`、renderer 或深度数值静默选择版本/地图身份。

## 版本与随机性合同

### v1 compatibility projection

对受支持的旧版本请求，seed `1/2/8` 的下列旧字段逐字段深等于 source：

```ts
{ poolId, templateId, archetype, routes, openSlots }
```

这保证旧回放与三拓扑可继续复核；新增 ID 字段不属于 v1 投影，不得被混入比较对象。

### v2 generation envelope

v2 在上述兼容投影以外至少显式给出：

```ts
{
  mapGenVersion,
  mapFamilyId,
  pathTopologyId,
  obstacleLayoutId,
  transformId,
  leylineId,
  specialLayerRuleId
}
```

本批只允许一个已配置地图族、一级视觉阻隔、`identity` 变体、`none` 地脉和 `none` 特殊层。它们都是身份，不得改变伤害、速度、碰撞、射程、目标、路径、波次或资源。

### 七域隔离

同一基础 seed 必须以固定、具名、可测试的派生方式生成以下七域：

1. `mapFamily`
2. `pathTopology`
3. `obstacleLayout`
4. `transform`
5. `slot`
6. `leyline`
7. `specialLayer`

七域分别以 `uint32(rootSeed + lockedDomainSalt)` 建立独立 `createRng` 实例。生产 `generateMapV2` 内必须存在七个具名活绑定：`mapFamilyRng`、`pathTopologyRng`、`obstacleLayoutRng`、`transformRng`、`slotRng`、`leylineRng`、`specialLayerRng`；七个 RNG 与九个选择结果均须是函数体顶层 `const`，禁止赋值、更新或藏入不可达分支。`generateMapV2` 只能有一个 return，且必须是函数末尾直接返回锁定对象；`generateMap` 的唯一参数固定名为 `opts`，函数体第一条语句只能是唯一、精确的 `opts.mapGeneration?.mapGenVersion === 2` 分支并直接返回该函数。模板选择只接收 `pathTopologyRng`，开格数、选格与元素赋值只接收 `slotRng`，v2 函数内禁止 shared `createRng`。`pathTopology` salt 为 `0`；`slot` salt 为旧 PRNG 步长 `1831565813`，因此当前模板抽取与随后开格/元素抽取仍精确承接 v1 的前两段随机流。向任一域添加候选不得推进其余六域 RNG；若某域的选择改变了结构，依赖该结构的业务结果可以随之变化，但不能来自共享 RNG 游标污染。现有 `createRng` 的既有输出对非本任务消费者必须保持兼容。

## 既定地图规则与历史文本

- 运行期权威：普通局开放 `2–3` 格；`dual_entry_merge` 为 `3` 格；普通图最多两条活动路线。
- `straight_pressure`、`zigzag_path`、`dual_entry_merge` 的路径坐标、候选格、路线数和现有抽取语义不变。
- 旧总设计的“开放 6 格”只是历史材料。AI/read order 必须先读 `PROJECT_BRAIN`、`DESIGN_RULINGS`、当前 task contract/manifest，最后才把旧总设计作为背景。
- R3 当前运行基线固定为 `2 → 1.25`、`3 → 1`；A 不触碰 `infinite.json`，不做补偿数值裁定。

## 白名单与模块职责

仅八条工程路径：

| 路径 | 唯一职责 |
| --- | --- |
| `src/config/maps.json` | 只补协议、身份、tombstone 与无效果层声明；不改既有地图/数值语义。 |
| `src/config/schema/maps.ts` | 严格解析并拒绝非法版本、ID、路线和层级。 |
| `src/game/battle/map/MapGenerationSpec.ts` | 新增显式请求/结果类型与版本常量。 |
| `src/game/battle/map/rng.ts` | 在保留旧 RNG 输出前提下加入具名域派生。 |
| `src/game/battle/map/MapGenerator.ts` | 执行 v1/v2 协议、兼容投影和身份生成。 |
| `src/game/infinite/InfiniteRunController.ts` | 新增纯派生函数，在保持旧 battle spec 形状不变的前提下生成明确地图规格。 |
| `src/game/battle/combat/assembleBattle.ts` | 原样透传地图规格给 generator。 |
| `src/app/InfiniteGameRuntime.ts` | 原样透传本局规格进入装配。 |

## 不在范围

`infinite.json`、`ConfigService`、全部 renderer/UI/CSS、地图可视背景、镜像/旋转效果、第二地图族、静态玩法地形、地脉、Boss、深度调度、数值、波次和发布行为一律不在范围。B 批才消费 A 输出的 `mapFamilyId` 等身份处理背景与 renderer 硬编码。

## 验收骨架

1. source→S→I、精确八路径和全部监督文件不可变。
2. schema 的正/负向配置证明版本、唯一 ID、tombstone、≤2 路、无非法层规则均被机器拒绝或接受。
3. v1 seed `1/2/8` compatibility projection 深等；v2 envelope 完整且可重复。
4. 七域固定 seed 可复现，单域候选扰动只影响本域。
5. `InfiniteBattleSpec` 到 `MapGenerator` 的 production 装配链实际消费同一规格，不能仅声明类型或保留死字段。
6. 既有全量回归、TypeScript、build 全绿；无视觉/手机/微信完成声明。

本项目书已获用户批准并锁定。只能在唯一 supervisor 提交 S 形成后，从 S 建立工程 worktree；任何 B 批或范围外业务施工仍须另行签发。
