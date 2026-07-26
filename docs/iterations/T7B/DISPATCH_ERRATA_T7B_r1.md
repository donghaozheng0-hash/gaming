# T7b-r1 勘误重挂派工

任务号：`T7B-EFFECTS-01-ERRATA-R1`

状态：`USER_APPROVED`

原 `docs/iterations/T7B/DISPATCH.md`、contract、manifest、PROJECT_BOOK 与
SUPERVISOR_MANUAL 的全部红线继续有效。本文件只增加勘误重挂约束，不删除或宽免
任何旧约束。

## 1. 目标

把已经完成的 T7b 工程实现原样重挂到用户批准的监督基线 S_r1，并恢复完整验收。
本任务没有新的玩法施工，不允许借勘误夹带业务调整。

## 2. 角色与提交

- supervisor：在独立监督 worktree 形成 S_r1，只拥有
  `SPEC_ERRATA_T7B_r1.md`、本文件、`docs/WORKFLOW.md` 的追加登记及获批测试夹具。
- engineer：从 S_r1 创建全新 worktree/分支，顺序 cherry-pick：
  1. `9622b060f42e078ea33825f54b3e5ebe5d4128b7`
  2. `7abacf4d270205c945814ad20365384f1bee339c`
  重放后保持两条单亲提交，七文件最终 blob 与业务净 diff 必须和旧 I 逐字等价，
  不得产生任何业务返工。
- reviewer：只读检查边界、业务等价性、正确性与清理项。
- integration：用户最终批准前不得执行。

禁止把 S_r1 merge 进旧 I；旧 `codex/t7b-effects-engineer` 及其提交保持冻结。
禁止 rebase、amend、merge、squash、force push、stash、reset、clean。
`S_r1..I_r1` 必须恰为上述两个按序、单亲、非空的重放提交，禁止第三个工程提交。

## 3. 工程精确白名单

新 I_r1 相对 S_r1 仍只允许以下七个路径：

1. `src/config/schema/visual.ts`
2. `src/config/visual.json`
3. `src/game/battle/combat/CombatSimulation.ts`
4. `src/game/battle/combat/effectEngine.ts`
5. `src/game/events/EventBus.ts`
6. `src/render/combatEffects.ts`
7. `src/render/combatLayer.ts`

不允许第八个路径，不允许删除、重命名、mode/symlink 变化，不允许 staged、
unstaged、untracked 或 ignored 临时文件。

## 4. 施工者绝对不可碰

- 本勘误两份文件及所有 `docs/**`
- 所有 `acceptance/**`、`scripts/**`、`tests/**`
- `AGENTS.md`、`CLAUDE.md`、`.agents/**`、`.claude/**`、`.codex/**`、`.github/**`
- `package.json`、锁文件、TypeScript/Vite/Vitest 配置
- 原 brief、PROJECT_BOOK、SUPERVISOR_MANUAL、contract、manifest

验收第一步必须从可信 S_r1 运行边界门禁；任何命中立即 FAIL，不能先跑功能测试，
也不能由监督者代修业务源码。

## 5. 必须证明

1. S_r1 是新 I_r1 的祖先，提交历史单亲、非空。
2. `git rev-list --count S_r1..I_r1` 必须为 `2`，两项均为单亲、非空提交。
3. 两个重放提交的补丁与原提交逐项等价；对第 3 节七路径执行
   `git diff --exit-code 7abacf4 I_r1 -- <七路径>` 必须零差异。
4. `S_r1..I_r1` 净差异恰为七路径，监督文件交集为空。
5. T7b gate `20/20`，全量回归 `100/100`，0 failed/skipped/todo/only。
6. isolation、config、TypeScript、production build 全绿。
7. 两条雷锚点分别真实收到 `192/84`。
8. 债 #5 败局真实收到 `victory=false`、`wavesDispatched=2`、
   `wavesCleared=1`。
9. 负向变异仍能抓住雷融合与清波语义真缺陷。
10. replay、浏览器证据、machine evidence 与两路独立 L4 全部绑定同一新
   source/S/I/tree。

## 6. 停止条件

- cherry-pick 出现业务语义冲突；
- 七路径之外出现差异；
- 需要修改配置、公式、旧接口、contract、manifest 或门禁脚本；
- 正向门禁或负向自证不成立；
- 监督 worktree 或施工 worktree 不再 clean；
- 需要 push、PR 或 merge。

命中任一项立即停工并报告用户；不得自行扩大授权。
