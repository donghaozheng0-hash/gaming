# T7b-r3 L4 缺陷最小返工派工

任务号：`T7B-EFFECTS-01-ERRATA-R3`

状态：`USER_APPROVED`

原 `DISPATCH.md`、contract、manifest、PROJECT_BOOK、SUPERVISOR_MANUAL 与 r1/r2
勘误中不与本 r3 用户批准范围冲突的红线继续有效。r3 只精确取代 r2 的“两项工程
提交、零业务返工、测试不改”限制，授权一个两文件第三提交和四路径 S_r3；除此
之外不删除或宽免任何旧约束。

## 1. 角色与责任

- supervisor：从 S_r2 建立独立监督 worktree，仅形成用户批准的四路径 S_r3。
- engineer：从 S_r3 建立全新工程 worktree，先原样重放 r2 两个工程提交，再用
  第三个且唯一的返工提交完成两文件小修。
- reviewer：机器证据完成后，创建两个互异的只读任务分别审 correctness 与
  scope/cleanup。
- integration：finalizer 与用户最终发布批准前禁止执行。

监督者不得在验收阶段代改业务源码；施工者不得修改任何监督资产。

## 2. 固定提交拓扑

工程师必须从 S_r3 按顺序重放：

1. `c2dab56560f2bb3e1da9365f3fa522872008559f`
2. `079699f85d41e56d9acdfa4b317d9af611feb160`
3. 一个新的、单亲、非空返工提交

`S_r3..I_r3` 必须恰为三项单亲、非空提交。前两项 stable patch-id 分别与 r2
对应提交相同；第三项只能修改本文件第 4 节列出的两个路径。

禁止 rebase、amend、merge、squash、force push、stash、reset、clean。旧
S_r2/I_r2 分支与证据全部冻结。

## 3. 总工程白名单与等价性

I_r3 相对 S_r3 的净差异仍只能是原 manifest 七路径：

1. `src/config/schema/visual.ts`
2. `src/config/visual.json`
3. `src/game/battle/combat/CombatSimulation.ts`
4. `src/game/battle/combat/effectEngine.ts`
5. `src/game/events/EventBus.ts`
6. `src/render/combatEffects.ts`
7. `src/render/combatLayer.ts`

除 `CombatSimulation.ts` 与 `combatEffects.ts` 外，另外五个最终业务 blob 必须与
I_r2 `079699f85d41e56d9acdfa4b317d9af611feb160` 逐字相同。

不允许第八个路径，不允许 rename/delete、mode/symlink 变化，不允许 staged、
unstaged、untracked 或 ignored 临时文件。

## 4. 第三个提交精确可写路径

1. `src/game/battle/combat/CombatSimulation.ts`
2. `src/render/combatEffects.ts`

其余五个工程路径在第三提交中也只读。

## 5. CombatSimulation 最小修复

### 5.1 poison refresh

- 先按 status key 查既有 poison，再处理直接伤害后的存活判断；
- 存活刷新复用旧 ID，更新 potency/snapshot/expiry，不改 `nextTickStep`；
- fusion 拥有直接差分时，以当前 attackId/旧 ID 发 `applied`；
- native owner 存在时毒不重复 results；
- 同一次攻击刷新同一 ID 的多个目标时，先按
  `effectInstanceId + attackId` 聚成一个毒 `applied`；
- 不重复 `scheduled`，不新增层。

### 5.2 refresh direct-kill

- 有既有 poison 且 fusion 拥有直接差分：当前 attackId/旧 ID 的毒
  `applied` 在前，同帧旧 ID `cancelled` 在后；
- 有既有 poison 且 native 拥有直接差分：由 native `applied` 独占 results，
  随后发同帧旧 ID 的毒 `cancelled`，毒不重复直接差分；
- 两种既有状态路径都不创建新 ID、不发新 `scheduled`；
- 首次命中直接击杀且无旧状态：可保留新 ID `scheduled -> cancelled`。

### 5.3 shared terminal accumulator

- slow、fusion ice、aura、poison 按 `effectInstanceId` 跨调用累计结束成员；
- 仍有同 ID live 成员时不发 terminal；
- 最后一名结束时恰发一次，目标全集去重后数值升序；
- terminal attackId 固定为生命周期首次建立 attackId；
- 混合原因 `cancelled > expired`；
- 累积器必须在同步 emit 前删除；
- expiry、离圈、death/leak、tick death、core death、SETTLE/cancelAll 全部统一接线。

### 5.4 poison tick

- 到期分组键固定为 `dueStep + effectInstanceId + attackId`；
- 每个 applied 只绑定一个 attack snapshot；
- 排序确定；先 applied 后可能的 terminal。

不得改变伤害、时长、跳频、相位顺序、T7 锁定方法或公开事件 envelope。

## 6. combatEffects 最小修复

同一 render frame 对同一 ID：

- 第一条非终止替换上一帧 live；
- 同 simulationStep、不同 attackId 的后续非终止追加资源，并保留各自
  `metadata.attackId`；
- remaining lifetime 取全部组的最大值；
- 同 attackId 的 scheduled→applied 仍替换；
- terminal 清理全部资源并占优，后续同帧事件不得复活；
- lifetime、handle dispose、scene dispose 清理全部 mesh/material。

禁止改视觉配置、Babylon 装配、颜色/几何参数或 EventBus 类型。

## 7. 施工者绝对不可碰

- 本文件、`SPEC_ERRATA_T7B_r3.md` 及所有 `docs/**`；
- 所有 `acceptance/**`、`scripts/**`、`tests/**`；
- `AGENTS.md`、`CLAUDE.md`、`.agents/**`、`.claude/**`、`.codex/**`、
  `.github/**`；
- package、lockfile、TypeScript/Vite/Vitest 配置；
- PROJECT_BOOK、SUPERVISOR_MANUAL、brief、contract、manifest；
- 配置、公式、EventBus、effectEngine、combatLayer、T7/B3/B4 锁定方法。

验收第一步必须从可信 S_r3 检查 committed/staged/unstaged/untracked/ignored、
rename/delete/mode/symlink 与保护路径交集。任何越权立即 FAIL，不能先跑功能测试，
不能靠施工者自报解释，也不能由监督者代修。

## 8. 工程自检与正式验收

工程师形成干净 I_r3 后只能请求监督者从可信树运行：

```bash
node scripts/verify-t7b-boundary.mjs --target <engineer-worktree>
node scripts/t7b-quality-gate.mjs --target <engineer-worktree>
```

工程 gate 通过只到 `ENGINEER_GATE_PASS`。监督者随后必须重新生成：

- deterministic replay；
- no-draw settle replay；
- 四项负向探针；
- 两个 viewport 的 production browser evidence；
- debt measurements 与 machine evidence；
- 两路全新、互异 task 的 L4 原始输出和结构化报告；
- finalizer 的 `TECHNICAL_ACCEPTANCE_PASS / READY_FOR_USER_APPROVAL`。

所有证据绑定同一 source/S_r3/I_r3/tree；r2 证据不得复用。

## 9. 停止条件

- 前两项重放不等价或第三项需要两路径之外修改；
- `S_r3..I_r3` 不是恰好三个单亲、非空提交；
- 五个应等价业务 blob 与 I_r2 不同；
- 出现监督资产变化或任何脏/ignored 工程临时文件；
- T7b 不是 `20/20`、全量回归/TS/build/证据/L4 任一失败；
- 需要调数、改规则、push、PR 或 merge。

命中任一项立即停工并报告用户，不得扩大授权。
