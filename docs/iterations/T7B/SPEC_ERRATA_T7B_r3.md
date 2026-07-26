# T7b 监督标准勘误 r3

状态：`USER_APPROVED`；随本文件所在监督提交形成 `SPEC_LOCKED`。

用户批准日期：2026-07-26

任务号：`T7B-EFFECTS-01-ERRATA-R3`

## 1. 触发与裁定

I_r2 `079699f85d41e56d9acdfa4b317d9af611feb160` 已通过可信边界、T7b
`20/20`、全量 `100/100`、TypeScript、production build、确定性回放、无画符
结算、四项负向探针与 production 浏览器证据；但是机器证据之后的独立 L4
correctness 发现状态生命周期和毒刷新因果缺陷。

L4 失败优先于此前机器 PASS。I_r2 保持冻结，不运行 finalizer、不生成
`technical-acceptance.json`，也不得推送。

本勘误只补足 PROJECT_BOOK 已锁定的“真实状态差分唯一归属、同一状态生命周期
沿用同一 ID、最终终止事件闭合、渲染只消费事实”在多目标刷新/部分结束场景中的
可执行语义和测试覆盖。它不是玩法改数、T7 规则书改写、B3/B4 调整或框架重做。

## 2. 绑定基线

- source：`c11156315f2e5078a3e69d0f0d86226c8f6f6f79`
- S_r2：`14e919e4f08d8493d4df90079f7bd9b9fc15a93b`
- I_r2：`079699f85d41e56d9acdfa4b317d9af611feb160`
- I_r2 tree：`c6893f2d1e8951be9075dd7e522c877b02e6f92d`
- I_r2 machine evidence：`MACHINE_EVIDENCE_PASS`
- I_r2 L4 correctness：`FAIL`，`0 blocker / 1 high / 1 medium`
- I_r2 L4 scope-cleanup：`PASS`，`0 / 0 / 0`

r2 的报告、原始 L4 输出与截图只保留为历史诊断，不得复制成 r3 正式证据。

## 3. 毒刷新因果

### 3.1 存活目标刷新

对每个毒状态键，必须先查找既有状态，再判断目标是否仍存活。

- 同键刷新沿用旧 `effectInstanceId`；
- 更新 potency、攻击快照与到期步；
- 不改变已经排好的 `nextTickStep`；
- 不重复发首次挂载 `scheduled`，不新增层；
- 若本次直接伤害由 fusion 拥有，必须以当前 `attackId`、旧 ID 发一个
  `applied`，其中 `results` 精确等于本次真实盾/HP 差分；
- 若 native 效果拥有直接伤害，毒不得重复声称该差分。

### 3.2 刷新直接击杀

若直接伤害后目标死亡，但攻击前已经存在同键毒状态：

1. fusion 拥有直接差分时，先以当前 `attackId`、旧 ID 发毒的直接伤害
   `applied`；
2. native 拥有直接差分时，仍由该 native `applied` 独占 results，毒不得重复
   发直接差分；
3. 两种情况都随后于同一 simulation frame 以旧 ID 发毒的 `cancelled`；
4. 不创建新 ID，不发新的 `scheduled`。

第一次命中即击杀且攻击前没有既有毒状态时，可保留新 ID 的
`scheduled -> cancelled` 闭合。

## 4. 共享生命周期终止账本

slow、fusion ice、aura 与 poison 的同一 `effectInstanceId` 可能覆盖多个目标。
其终止事实必须跨函数调用、跨 step 累积，而不是只看当前局部数组。

- 分组键只认 `effectInstanceId`；
- 部分成员结束时只累计，不得发终止事件，仍存活成员的状态与渲染继续存在；
- 最后一个存活成员结束时恰好发一个终止事件；
- `targetEntityIds` 为该生命周期全部已结束成员的去重集合，按数值升序；
- 终止事件的 `attackId` 固定为生命周期首次建立时的 attackId；刷新攻击仍在各自
  非终止事实中使用当前 attackId；
- 同一生命周期混合结束原因时，`cancelled` 优先于 `expired`；
- 发同步 EventBus 终止事件前先删除终止累积器，防止订阅器重入造成重复；
- 定时到期、aura 离圈、死亡/泄漏、毒跳击杀、阵眼死亡与
  SETTLE/`cancelAllEffects` 全部走同一终止逻辑。

以上两条可观察细化——“`cancelled > expired`”和“终止 attackId 取首次建立值”——
已由用户在 r3 红线中明确批准。

## 5. 多目标毒跳因果

同一 poison 生命周期内，不同目标可因部分刷新而携带不同攻击快照。到期工作分组键
固定为：

```text
dueStep + effectInstanceId + attackId
```

- 一个 `applied` 事件只能包含同一个因果 attack 快照的目标与结果；
- 分组与发射顺序必须确定性稳定；
- 同一组若本跳造成生命周期终止，先发 `applied`，再处理终止；
- 例：目标 1 在 step 39 被 attack 2 刷新，目标 2 保留 attack 1，则 step 61
  必须拆为 attack 1/目标 2/伤害 24 与 attack 2/目标 1/伤害 28 两个事实，
  不能合并成 attack 1 的伪事实。

不改变任何伤害、持续时间、跳频或融合配置。

同一次攻击刷新同一 ID 的多个既有目标时，fusion 拥有的刷新直接事实必须先按
`effectInstanceId + attackId` 聚成一个 `applied`；其 `targetEntityIds/results`
只包含该攻击实际拥有的目标与差分。不得为每个目标发多条同 ID、同 attack 的
互相覆盖事件。

## 6. 同帧渲染事务

`combatEffects.ts` 仍只消费 `combat.effect`。对于同一 render frame：

- 同 ID 的第一条非终止事件替换上一帧 live 资源；
- 同 simulationStep、同 ID、不同 attackId 的后续非终止事件追加资源，不销毁
  本帧前一攻击的资源；每个 mesh 的 `metadata.attackId` 保留各自因果；
- 追加组的 `remainingSeconds` 取最大值；
- 同 ID、同 attackId 的 `scheduled -> applied` 仍是替换，不是追加；
- `expired/cancelled` 销毁该 ID 的全部 mesh/material，并在本帧占优；
- `applied -> terminal -> applied` 与 `terminal -> applied` 均不得复活；
- 寿命到期、handle dispose 与 scene dispose 必须覆盖所有追加资源。

不改变视觉配置、颜色、几何参数、EventBus payload 或 Babylon 框架。

## 7. 监督尺子唯一授权

S_r3 相对 S_r2 只允许以下四个路径变化：

1. 新增本文件；
2. 新增 `docs/iterations/T7B/DISPATCH_ERRATA_T7B_r3.md`；
3. 在 `docs/WORKFLOW.md` 末尾追加 r3 尺子登记；
4. 增强 `tests/t7b.effects.gate.test.ts` 现有五个用例。

测试仍必须恰为 `20 it`，不得新增、删除、跳过、todo 或 only。只增强：

1. slow：共享 ID 的两目标部分结束不终止，最终恰一次终止；
2. aura：同上；
3. fusion ice：同上；
4. poison：刷新直接差分、native owner 不重复、刷新直接击杀、多目标部分刷新与
   累积终止；
5. combatEffects：同帧跨 attack 追加、同 attack 替换、终止清空与终止占优。

原有无刷新六跳、伤害锚点、测试名和其余 15 个用例保持有效。测试不得规定新的
玩法数值，只可构造确定性夹具证明既有语义。

明确不修改：

- PROJECT_BOOK、SUPERVISOR_MANUAL、brief、contract、manifest；
- r1/r2 勘误、任何 scripts、配置、公式、EventBus payload；
- T7、B3、B4 规则或锁定方法；
- `src/**` 业务文件（监督提交阶段）。

## 8. 新可信提交链与正式证据

```text
S_r2 14e919e
  -> S_r3（本勘误监督提交）
  -> I_r3 commit 1（重放 r2 工程提交 1）
  -> I_r3 commit 2（重放 r2 工程提交 2）
  -> I_r3 commit 3（两文件最小修复）
  -> 全新机器证据
  -> 两路全新独立 L4
  -> finalizer
  -> 用户发布批准
```

r3 的可信边界、T7b `20/20`、全量回归、TypeScript、build、确定性回放、无画符
结算、负向探针、两个 viewport 浏览器证据、machine evidence、两路 L4 与
finalizer 必须全部重跑并绑定同一 S_r3/I_r3/tree。任何 r2 PASS 不可代替。

## 9. 停止条件

- 需要修改两份业务修复文件之外的第三个业务路径；
- 需要修改 contract、manifest、scripts、配置、公式、EventBus 或旧 T7 尺子；
- 需要第四个工程提交；
- engineer worktree 出现任何越权、脏树或 ignored 临时文件；
- supervisor worktree 出现 manifest 未声明的 unexpected ignored 内容；正式验收
  允许在 manifest 既定 `reports/t7b/<I-SHA>/` ephemeral 路径生成证据，但不得提交；
- 正向门禁、反搬门柱探针、浏览器证据或任一路 L4 不成立；
- 需要 push、PR 或 merge。

命中任一项立即停工并报告用户；不得自行扩大授权。
