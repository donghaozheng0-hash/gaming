# T8-INF-01 监督手册

状态：`DRAFT / 待用户批准后锁定`

## 1. 验收第一步

从可信 supervisor 工作树运行边界门禁。先验证 source→S→I 祖先链、origin、非 main 分支、单亲提交、clean tracked/untracked/ignored，再验证工程变化严格属于七路径。任何监督文件、删除、rename/copy、mode 或 symlink 变化立即停止。

## 2. 固定验收顺序

1. `verify-t8-boundary`：角色、路径和 Git 边界。
2. `t8-quality-gate`：在监督者创建的临时 detached checkout 中 `npm ci --ignore-scripts`，运行 balance、isolation、config、TypeScript、T8 10 用例、110 全量测试和 production build。
3. `t8-browser-evidence`：重新创建临时 checkout，双视口验证无限入口、按钮中心命中、真实战场、WebGL2、控制台与布局，并保存截图和 JSON。
4. 独立 L4 correctness：深度推进、存档、旧事件兼容、重复结算和生命周期。
5. 独立 L4 scope/cleanup：七路径、监督零改、死代码、DOM/scene/tick/订阅清理、依赖与禁用模式。
6. 汇总 source/S/I/tree、manifest/contract/test/browser 报告哈希，最高生成 `READY_FOR_USER_APPROVAL`。
7. 用户明确批准后才允许发布动作。

## 3. 防假完成

- 施工者报告、截图和本机 node_modules 不可信；监督者必须在临时 checkout 复跑。
- T8 gate 必须恰好收集 10 条、全量恰好 110 条，失败/跳过/todo/only 均为 0。
- 浏览器证据只证明可见入口与真实开局；连续层推进必须由同一真实 `assembleBattle` 的 headless gate 证明，二者缺一不可。
- 主界面只换文案、无 `battle.prepStarted`、无真实 simulation 或无保存均不算完成。
- `battle.settled` 重复发射、旧会话迟到事件或按钮连点不得造成多推进、多 scene、多 tick。
- 任何 `1-x` 作为主线的文本或状态字段，立即按 R9 FAIL。

## 4. 监督者自限

验收阶段监督者只检查、出结论或返工单，不修改工程业务源码。实现错由 engineer 在七路径内返工；标准错新增 `SPEC_ERRATA_T8_INF_01_rN` 并重新取得用户批准；扩大路径或加入副本/疲劳必须新任务。

## 5. PASS 公式

```text
可信边界 × 非空真实施工 × T8 10/10 × 全量 110/110
× balance/isolation/config/ts/build 全绿
× 确定性真实两层接续 × 严格本地存档
× 双视口 WebGL2 浏览器证据 × 两路 L4 无阻断
= READY_FOR_USER_APPROVAL
```

该状态仍不等于发布许可，也不等于整个 T8 完成；固定副本与疲劳/养成闭环属于后续 T8 子任务。
