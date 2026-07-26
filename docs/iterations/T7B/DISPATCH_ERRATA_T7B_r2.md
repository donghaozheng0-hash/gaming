# T7b-r2 浏览器尺子勘误重挂派工

任务号：`T7B-EFFECTS-01-ERRATA-R2`

状态：`USER_APPROVED`

原 `DISPATCH.md`、contract、manifest、PROJECT_BOOK、SUPERVISOR_MANUAL 与 r1
两份勘误的全部红线继续有效。本文件只增加 r2 重挂约束，不删除或宽免旧约束。

## 1. 目标

把已经通过可信工程 gate 的 T7b 实现原样重挂到修正后的监督基线 S_r2，再从可信
监督树重跑完整机器证据。本任务没有新的玩法、视觉调数或业务施工。

## 2. 角色与提交

- supervisor：在独立 worktree 形成 S_r2，只拥有
  `SPEC_ERRATA_T7B_r2.md`、本文件、`docs/WORKFLOW.md` 的追加登记及获批的三个
  浏览器监督脚本修正。
- engineer：从 S_r2 创建全新 worktree/分支，顺序重放 I_r1 的两项业务提交：
  1. `85eef0463c16f15c92764ed0d01c7e59586f726b`
  2. `87da8478cce3b1d577c68812d91bb87fb6f8ae72`
  重放后保持两条单亲、非空提交；七文件最终 blob 与 I_r1 必须逐字相同。
- reviewer：只读检查监督修订、工程等价性、正确性、范围和清理。
- integration：用户最终批准前不得执行。

禁止把 S_r2 merge 进 I_r1；旧分支和全部旧提交冻结。禁止 rebase、amend、merge、
squash、force push、stash、reset、clean。`S_r2..I_r2` 必须恰为上述两个按序
重放的提交，禁止第三个工程提交。

## 3. 工程精确白名单

I_r2 相对 S_r2 仍只允许以下七个路径：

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

- r1/r2 四份勘误文件及所有 `docs/**`
- 所有 `acceptance/**`、`scripts/**`、`tests/**`
- `AGENTS.md`、`CLAUDE.md`、`.agents/**`、`.claude/**`、`.codex/**`、`.github/**`
- `package.json`、锁文件、TypeScript/Vite/Vitest 配置
- 原 brief、PROJECT_BOOK、SUPERVISOR_MANUAL、contract、manifest

验收第一步必须从可信 S_r2 运行边界门禁；任何命中立即 FAIL，不能先跑功能测试，
也不能由监督者代修业务源码。

## 5. 必须证明

1. S_r2 是 I_r2 的祖先，`S_r2..I_r2` 恰为两项单亲、非空提交。
2. 两个重放提交与 I_r1 对应提交的 stable patch-id 分别相同。
3. 七个最终业务 blob 与 I_r1 `87da8478...` 逐文件完全相同。
4. 净差异恰为七路径，监督文件交集为空，两个正式 worktree 均 clean。
5. T7b `20/20`、全量 `100/100`、isolation、config、TypeScript、build 全绿。
6. r1 的雷锚点与债 #5 负向变异仍能抓住真缺陷。
7. deterministic replay、no-draw settle、四项负向探针重新生成并绑定 I_r2。
8. 两个 viewport 的四种代表效果均有非空 state/event/metadata 绑定。
9. 8/8 创建节点核算、8/8 framebuffer on/off 像素差分、WebGL2、clean console、
   截图覆盖与最终节点清理全部通过。
10. machine evidence 完成后才创建两路不同 task 的独立 L4；finalizer 通过后只到
    `READY_FOR_USER_APPROVAL`，无权自行发布。

## 6. 停止条件

- 重放出现业务语义冲突或需要第三个工程提交；
- 七路径之外出现差异；
- 需要修改 contract、manifest、测试、玩法配置或任何业务文件；
- 正向门禁、负向自证或 framebuffer 像素证明不成立；
- 监督树或工程树不再符合 clean 规则；
- 需要 push、PR 或 merge。

命中任一项立即停工并报告用户；不得自行扩大授权。
