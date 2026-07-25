# T7b 工程派工

## 身份

- 角色：engineer
- source：`c11156315f2e5078a3e69d0f0d86226c8f6f6f79`
- 起点：锁定的 T7b supervisor 提交
- 分支不得为 `main/master`

## 精确可写路径

1. `src/game/battle/combat/CombatSimulation.ts`
2. `src/game/battle/combat/effectEngine.ts`（新增）
3. `src/game/events/EventBus.ts`
4. `src/render/combatEffects.ts`（新增）
5. `src/render/combatLayer.ts`
6. `src/config/visual.json`
7. `src/config/schema/visual.ts`

除上述七个路径外全部只读。

## 任务

### E1 · 纯效果计划

在 `effectEngine.ts` 实现配置驱动、无 DOM/Babylon、无墙钟/随机的命中与状态计划。
对数量、比例与时间输入失败快而响。

### E2 · 模拟接线

在 `CombatSimulation.ts` 接入项目书相位、攻击上下文、状态队列、延迟队列、治疗、
真实盾/HP 分账、事件与清理。保持 T7 公开行为和旧事件兼容。
保留 private `applyDamage(...)` 作为所有盾/HP 扣减的唯一落账 seam，供监督者做
event-only 负向探针；可扩展签名/返回值，不得改名或绕开。
`CombatSimulation.ts` 对 `./effectEngine` 必须使用 named import；禁止 default、
namespace 或 side-effect import，保证静态接线与断线探针同一事实。

### E3 · 事件

在 `EventBus.ts` 只追加类型化 `combat.effect` 事实事件；旧事件名称、字段和顺序不改。

### E4 · 水墨表现

在 `combatEffects.ts` 订阅 `combat.effect`，创建带 `effectInstanceId` metadata 的
Babylon 节点并按视觉配置清理。`combatLayer.ts` 只负责挂载/释放。
`combatLayer.ts` 对 `./combatEffects` 必须使用 named import；禁止 default、
namespace 或 side-effect import。

### E5 · 视觉配置

只在 `visual.scene.combat.effects` 新增纯视觉参数，并在 schema 中严格校验。
不得写玩法半径、伤害、减速、目标数。

## 禁止

- 不改旧 T7、B3/B4、调参台、主入口、UI、公式、玩法配置。
- 不新增依赖。
- 不使用 `as any/@ts-ignore/Math.random/Date.now/performance.now`。
- 不使用 skip/todo/only。
- 不 stash/reset/clean/rebase/amend/merge/force push。
- 不推送、不建 PR、不合并。

## 工程自检

工程师可以在形成干净提交后请求监督者运行以下命令；脚本只认已提交 I，
也不会执行 engineer worktree 内的依赖：

```bash
node scripts/verify-t7b-boundary.mjs --target <engineer-worktree>
node scripts/t7b-quality-gate.mjs --target <engineer-worktree>
```

自检通过仍不等于监督验收通过。
`t7b-technical-acceptance.mjs` 只由 supervisor 运行且只生成机器证据；
两路独立 L4 完成后，`t7b-finalize-acceptance.mjs` 才能生成
`READY_FOR_USER_APPROVAL`。施工者不得代跑、预置或伪造任何证据。

engineer worktree 内不得留下 `node_modules`、`dist`、`reports/**` 或其他 ignored
临时文件；监督者会把它们视为七路径外越权。
