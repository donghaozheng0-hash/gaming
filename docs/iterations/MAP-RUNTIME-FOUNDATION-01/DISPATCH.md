# MAP-RUNTIME-FOUNDATION-01 工程派工

状态：`SPEC_LOCKED / READY_FOR_ENGINEERING`

## 身份与起点

- 角色：`engineer`
- source：`dc6de99f07b38413ce485e12e2b8324d39d69cc7`
- 开工前提：用户已锁定红线与 contract；由监督者生成唯一 supervisor 提交 `S`，工程 worktree 必须从 `S` 建立。
- 禁止使用 `main/master`，禁止任何远端动作。

## 唯一可写路径

1. `src/config/maps.json`
2. `src/config/schema/maps.ts`
3. `src/game/battle/map/MapGenerationSpec.ts`（新增）
4. `src/game/battle/map/rng.ts`
5. `src/game/battle/map/MapGenerator.ts`
6. `src/game/infinite/InfiniteRunController.ts`
7. `src/game/battle/combat/assembleBattle.ts`
8. `src/app/InfiniteGameRuntime.ts`

未列路径一律不可写。每条路径均须存在真实、必要、被 production 链消费的实现；不能用格式化、注释、转发空壳或无效 import 凑满八条。

## 模块责任

- `maps.json`：只增加版本化协议、单一活跃地图身份、一级视觉阻隔/identity/none 层声明与唯一 tombstone registry；既有地图几何与数值含义不动。
- `maps.ts`：严格解析协议，拒绝非法版本、同 kind ID 冲突、命名空间 tombstone 退役复用、非法路线数量和未授权层级；不得对缺失身份静默 fallback。
- `MapGenerationSpec.ts`：定义唯一的版本、请求、v1 compatibility projection 与 v2 envelope 类型/常量。
- `rng.ts`：保留 `createRng` 的已有输出；新增固定具名的七域 seed 派生，不碰战斗或进度的 RNG 语义。七个锁定 salt 的声明行须带 `iso-ok: map RNG domain salt`，不得借隔离豁免掩盖其他 magic number。
- `MapGenerator.ts`：实现 v1 回放及具名 `generateMapV2`；七个 RNG 与九个选择结果必须是函数体顶层 `const`，禁止后续赋值/更新，最终对象直接消费这些结果，且全函数只能在末尾 return 一次。`generateMap` 的唯一参数固定为 `opts`，函数体第一条语句只能是唯一、精确的 `opts.mapGeneration?.mapGenVersion === 2` 分支并直返该函数。拓扑只用 `pathTopologyRng`，开格数/选格/赋元素只用 `slotRng`，禁止 shared `createRng`、不可达分支与死调用。不得把身份写死进 renderer 或改路径/格位。
- `InfiniteRunController.ts`：导出纯 `deriveMapGenerationSpec(config, spec)`；不得向旧 `InfiniteBattleSpec` 增加可枚举字段，不改深度、战力或进度计算。
- `assembleBattle.ts`：只将同一规格透传给 `MapGenerator`；legacy 参数与 envelope 的 seed 或 pool ID 任一冲突时必须失败快而响，不改战斗装配、波次或 loadout 语义。
- `InfiniteGameRuntime.ts`：只将 controller 给出的规格透传给 `assembleBattle`；不改 UI、scene、交互或 lifecycle。

## 固定施工约束

1. v1 seed `1/2/8` 的旧投影逐字段兼容；v2 新字段必须分层而非污染旧 payload。
2. 七域名固定为 `mapFamily`、`pathTopology`、`obstacleLayout`、`transform`、`slot`、`leyline`、`specialLayer`；salt 与 `uint32(rootSeed + salt)` 派生算法按 contract 固定，且每域独立实例化。不得自行换 hash/算法。
3. 当前仅身份化一个地图族、一级视觉阻隔、identity/none/none；不得激活玩法效果或数值政策。
4. 普通局 `2–3` 格、双入口 `3` 格、最多两路与三模板保持不变；旧“6 格”禁止恢复。
5. R3 `2 → 1.25`、`3 → 1` 是冻结基线；不得改 `infinite.json` 或补偿逻辑。
6. 轻微实现优化只可在八路径和上述职责内进行，并须在报告逐项列出；任何范围扩展立即停工。

## 交付

工程提交必须非空、单亲、clean，且直接位于锁定 `S` 之后。报告应逐路径说明用途、说明 v1/v2/七域/ID 负向证明、列出全量门禁结果和残余风险；不得提交监督脚本、证据、文档或测试，不得 push。
