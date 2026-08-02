# T8-INF-01 施工简报：无限爬塔最小主循环

状态：`DRAFT / 待用户批准后锁定`

## 1. 目标

在不改 T7/T7b 战斗规则与数值的前提下，把当前“页面打开即进入一局战斗”改造成真实的无限主流程：

`无限爬塔入口 → 当前深度 → 一层战斗 → 结算 → 继续下一层或重试 → 本地恢复最高深度`

`1-1`、`1-2` 等离散关卡不是本任务主流程，也不在本任务施工范围。

## 2. 可信基线

- 远端游戏基线：`ef5ec6e5d6d39018ef7fed713894119fd0da7db9`
- T7b 文档归档：`506a649f2d07f5ffbf07a3228b631a628338348d`
- T8/R9 产品方向锁：`43f80719f996d8a58fb7271581771f49a84d318d`
- 工程分支必须从用户批准后的 T8 supervisor `S` 提交创建。

## 3. 精确可写路径

1. `src/main.ts`
2. `src/app/InfiniteGameRuntime.ts`（新增）
3. `src/app/LocalInfiniteProgressStore.ts`（新增）
4. `src/game/infinite/InfiniteRunController.ts`（新增）
5. `src/game/battle/combat/assembleBattle.ts`
6. `src/game/battle/combat/CombatSimulation.ts`
7. `src/ui/InfiniteRunUI.ts`（新增）

除以上七个路径外全部只读。不得修改、删除、重命名监督文件或生成同目录替代品。

## 4. 固定接口与行为

### 4.1 无限进度纯逻辑

`InfiniteRunController.ts` 导出：

- `INFINITE_PROGRESS_SCHEMA_VERSION = 1`
- `InfiniteProgressV1 { schemaVersion: 1; highestClearedDepth: number; playerPower: number }`
- `createInitialInfiniteProgress(config)`：`highestClearedDepth=0`，`playerPower` 读取 `infinite.depthWall.baseRequiredPower`。
- `requiredPowerAtDepth(config, depth)`：严格使用 `R0 × g^(depth-1)`；深度必须为正整数。
- `deriveDepthSeed(baseSeed, depth)`：确定性、无墙钟、无全局状态；同输入同输出。
- `InfiniteRunController`：`beginBattle()` 产生 `mode="infinite"`、`depth`、`battleId="infinite:<depth>"`、`seed`、`encounterPower`、`playerPower`；`settle(...)` 只接受当前活动 battleId。

胜利只推进一层并保存最高深度；失败不推进；重复或过期结算必须抛错。刷新页面后从 `highestClearedDepth + 1` 继续。

### 4.2 本地保存

`LocalInfiniteProgressStore.ts` 使用版本化独立 key，只保存 `InfiniteProgressV1`。缺失记录返回配置派生初值；坏 JSON、错版本、非有限数、负数或非整数必须抛错，不静默重置。T8 不接账号、云存档或网络。

### 4.3 战斗装配兼容扩展

`assembleBattle(...)` 只做可选字段扩展：

- `levelId?: string` → `BattleController.levelId`
- `poolId?: string` → `generateMap`
- `playerPower?: number` → `CombatSimulation`

现有调用不传新字段时行为逐字兼容。`CombatSimulationDeps.playerPower?` 只把玩家阵眼 HP/DEF 与敌方 `requiredPower` 解耦；怪物仍读取 `requiredPower=R(d)`，旧调用默认 `playerPower=requiredPower`。不得借机改伤害、相生、克制、特效、波次或 SETTLE。

### 4.4 浏览器运行时

`InfiniteGameRuntime` 负责每层会话的唯一所有权：创建装配、加载 Babylon scene、挂载 T7 HUD、注册 tick、订阅结算；换层前停止旧 tick、退订、清 UI、释放旧 scene，再创建新局。

最小 UI 必须显示“无限爬塔”、当前深度、最高深度和配置派生需求战力；提供开始、继续下一层、失败重试。必须提供以下稳定选择器供监督浏览器验收：

- `[data-testid="infinite-mode-title"]`
- `[data-testid="infinite-depth"]`
- `[data-testid="infinite-highest"]`
- `[data-testid="infinite-start"]`
- `[data-testid="infinite-session"]`
- `[data-testid="infinite-continue"]`
- `[data-testid="infinite-retry"]`

UI 视觉读取 `visual.json`，不新增裸色值；桌面与 `390×844` 不遮挡 T7 的情报、画符、符位和灵机控件。

## 5. 非目标

- 不做 `1-1`～`1-3` 副本内容、材料入账或养成涨战力。
- 不实现疲劳累积/恢复；`fullRecoverHours` 技术债 #1 未过模拟器，不得偷用。
- 不实现 Boss 轮换、故识精英、深度奖励经济或 R7 临墙掉率。
- 不做启动页、登录、账号、支付、云存档、正式主界面。
- 不调债 #4/#6，不改任何配置、公式、T7/T7b 规则与视觉数值。
- 不新增 npm 依赖。

## 6. 完成定义

- `tests/t8.infinite.gate.test.ts` 恰好 10/10 通过，0 skip/todo/only。
- 全量测试从冻结基线 100 增至 110，全部通过；TypeScript、build、isolation、config、balance 全绿。
- 同 seed/进度生成相同 battle spec 和实际结算；胜利推进一层，失败与重复事件不能误推进。
- 本地保存刷新可恢复最高深度；损坏数据失败快而响。
- 真实浏览器双视口可见无限入口和开始后战场；WebGL2 可用，console/page/request error 为 0，按钮中心命中，无控件遮挡。
- 工程 diff 非空且严格属于七路径；任何监督文件变化立即 FAIL。
- L4 分别检查正确性与范围/清理，无 blocker/high 后才可提交用户验收。

## 7. 自检与交付

工程师形成干净、非空、单亲提交后，由监督者运行：

```bash
node scripts/verify-t8-boundary.mjs --target <engineer-worktree>
node scripts/t8-quality-gate.mjs --target <engineer-worktree>
node scripts/t8-browser-evidence.mjs --target <engineer-worktree>
```

工程师不得运行或伪造最终监督报告。结束时只报告工程提交、七路径 diff 和自检结果，不推送、不建 PR、不合并。
