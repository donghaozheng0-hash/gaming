# T7b 监督手册

锁定后，本文件及同批监督工件对施工者绝对只读。

## 1. 监督文件铁律

施工者不得修改、删除、重命名、移动、新增同目录替代品，不得改变 mode、文件类型、
符号链接或 Git 历史来规避：

- `AGENTS.md`、`CLAUDE.md`
- `.agents/**`、`.claude/**`、`.codex/**`、`.github/**`
- `docs/**`、`acceptance/**`、`scripts/**`
- `tests/**/*.gate.test.ts`、`tests/golden.formulas.test.ts`
- `package.json`、锁文件、TS/Vite/Vitest 配置
- T7b brief、project book、manual、dispatch、contract、manifest、guard、gate、
  review log、release record

任何命中立即整批 FAIL，不先跑功能测试，不由监督者代修。

## 2. 默认拒绝

工程权限只认 manifest 与 dispatch 同时列出的七个精确路径。目录通配符无效。
新增第八个路径必须停工并取得用户新授权。

## 3. 固定验收顺序

1. 从可信 supervisor worktree 校验 origin、source、S 祖先、branch。
2. 检查 committed/staged/unstaged/untracked/ignored/rename/delete/mode/symlink。
3. 边界通过后检查非空语义施工、必需接线、禁止模式。
4. 在监督者新建的临时 checkout 中执行 `npm ci --ignore-scripts`，再跑
   isolation、config、TypeScript、T7b gate、全量测试、build；严禁调用
   engineer worktree 内的 `node_modules`、`dist` 或测试二进制。
5. 由监督者运行 `t7b-technical-acceptance.mjs`：重新跑工程门禁、确定性/无画符
   replay、四个负向探针与 production 浏览器证据，只生成绑定 I 的
   `MACHINE_EVIDENCE_PASS`。
6. 机器报告形成后，监督者才新建两个真实且相互独立的 reviewer task：一条只审
   correctness，一条只审 scope/cleanup；保存每条任务原始输出与结构化报告。
7. 由监督者运行 `t7b-finalize-acceptance.mjs`，重新核对边界、S/I/tree、机器
   artifact 哈希、完整 diff 哈希、两路任务身份/时间/清单/原始输出及零阻断，
   最高生成 `TECHNICAL_ACCEPTANCE_PASS / READY_FOR_USER_APPROVAL`。
8. 向用户展示完整证据，用户放行后才允许 push/PR/merge。

## 4. 防假完成

以下均不算完成：

- 施工者口头自报；
- 零 diff；
- 只有注释、TODO、空文件、死代码；
- 只发 EventBus、不改变真实状态；
- 只改变状态、不接真实渲染；
- 只测纯 effectEngine、不经过 `CombatSimulation.step()`；
- 使用 skip/skipIf/todo/only；
- 把旧报告、旧截图复制到本轮；
- 把当前 HEAD 之外的报告冒充本轮证据。

监督者在临时副本分别做四个负向探针：

1. `noop`：真实 step 退化为空；
2. `event-only`：仍走事实链但回滚真实 HP/盾状态；
3. `disconnect-sim-engine`：断开 `CombatSimulation -> effectEngine`；
4. `disconnect-event-renderer`：断开 `combat.effect -> combatEffects`。

每项必须由 Vitest JSON 证明仍收集恰好 20 条，并由 manifest 指定的命名断言真实
失败；编译失败、测试器崩溃、零收集或任意非零退出都不能冒充探针有效。每项变异后
必须按 I tree 哈希恢复 clean，尺子不转红则不得放行。
`t7b-quality-gate.mjs` 只能生成 `ENGINEER_GATE_PASS`，绝不等于最终 PASS。
`t7b-technical-acceptance.mjs` 会现场重跑回放、负向探针和浏览器生成器，
只生成 `MACHINE_EVIDENCE_PASS / PENDING_INDEPENDENT_L4`。它在开始和结束都
拒绝预置 L4/最终报告，并在每个阶段前后核对 supervisor worktree 与 S 中可信
工件逐字一致。
`t7b-finalize-acceptance.mjs` 不重跑或覆盖机器报告；它只接受机器报告之后由
监督者捕获的两路独立任务原始输出与对应结构化报告，验证成功后最高生成
`TECHNICAL_ACCEPTANCE_PASS / READY_FOR_USER_APPROVAL`。
任何脚本都无权生成用户发布许可或 `FINAL_ACCEPTANCE_PASS`；push/PR/merge
只认用户在当前对话中的明确指令，随后由监督者追加归档。

正式候选必须满足：

- engineer worktree 对 tracked、untracked、ignored 全部为 clean；
- I 是 S 之后至少一个非空、单亲提交；
- 测试内容与报告绑定同一 `I SHA/I tree`；
- `node_modules`、`dist`、`reports/**` 不属于工程临时白名单，出现即 FAIL。

## 5. 证据绑定

监督证据 manifest 至少记录 source SHA、S SHA、I SHA、I tree、contract/manifest
哈希、URL、seed、viewport、DPR、浏览器、WebGL2、console/pageerror/request 计数、
事件 trace、状态 trace以及媒体 SHA-256。

施工者自带证据不作为 PASS 依据。

两路 L4 的 JSON 不是施工者自报入口。监督者必须在机器报告完成后真实创建两个
不同 task，将原始最终输出逐字放入带 task ID、angle、verdict 和明确起止标记的
监督捕获封套，保存为 manifest 指定的 `.raw.txt`，再据此填写结构化报告。空文件、
过短文件或缺捕获标记均拒绝。两条报告必须：时间晚于 machine evidence；绑定相同 source/S/I/tree、
machine report 哈希与完整 S..I binary diff 哈希；覆盖全部 changed files 与各自
固定检查清单；reviewer/task ID 互异；blocker/high 均为零。任何字段虽可机器校验，
来源真实性仍由监督者实际派工和捕获过程负责，施工者不得写入 `reports/t7b/**`。

## 6. 监督者自限

监督者在验收阶段只检查、裁定、写返工单，不修改施工业务源码。

- 实现错：追加返工记录。
- 标准错：新增 `SPEC_ERRATA_T7B_rN.md`，用户批准后形成新 S 提交。
- 要调数：新开 `T7b-BAL`。
- 跨版本缺陷：独立 hotfix，不夹带。

## 7. PASS 公式

```text
可信边界
× 非空真实施工
× 精确契约
× 十二项真实状态证明
× 0失败/0跳过
× 全量回归
× production build
× 确定性回放
× 独立浏览器证据
× MACHINE_EVIDENCE_PASS
× 两个真实独立任务的L4无阻断
× supervisor finalizer
× 证据HEAD一致
= TECHNICAL_ACCEPTANCE_PASS / READY_FOR_USER_APPROVAL

再乘以当前对话中的用户明确发布许可，才是最终发布 PASS。
```
