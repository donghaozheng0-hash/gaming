# Claude/Codex 协作流程

状态：**Claude Code 已接管验收尺子（2026-06-25）。** 进入"Claude 监督 + Codex 施工 + 四层门禁"正式循环。

## 标准循环

1. 用户提出目标或变更。
2. **Claude（施工前）** 把目标转成明确任务，并在 `acceptance/contracts.json` 钉死该批的客观 DoD/证据/红线。契约确认后才放行 Codex。
3. Codex 按契约实现，不自行扩大范围、不改门禁与黄金测试。
4. Codex 自检本地门禁（必须先自己跑绿再交）：

```bash
npm run quality:gate -- --task <ID>          # L1 机械 + L2 功能契约
```

5. 涉及画面/UI/动效/布局的任务，Codex 还必须出截图/录像：

```bash
npm run quality:gate:capture -- --task <ID>  # 追加 L3 视觉门禁
```

6. Codex 提交后，**Claude 验收**，读取并引用：
   - `reports/quality-gate.json`（逐阶段 PASS/FAIL）
   - `reports/isolation.json`（数值隔离结果）
   - 截图/录像证据（L3）
   - **`/code-review` 评审 diff（L4，正确性/复用/隐患）**
   - 变更文件与未解决风险
7. Claude 按"决策格式"输出 `PASS / FAIL / BLOCKED`。
8. 只有四层全过（L1+L2 全绿、L3 证据齐、L4 无阻断），Codex 才继续下一批。

## 四层门禁（详见 `docs/ACCEPTANCE_GATE.md`）

| 层 | 内容 | 命令/工具 |
|---|---|---|
| L1 机械 | 结构/依赖/数值隔离/TS/单测(黄金算例)/构建 | `npm run quality:gate` |
| L2 功能 | 任务契约 `requires` 阶段全过 | `quality:gate -- --task <ID>` |
| L3 视觉 | 截图/录像 + 水墨气质人工复核 | `quality:gate:capture -- --task <ID>` |
| L4 评审 | diff 正确性/复用/隐患 | `/code-review`（敏感面加 `/security-review`） |

## 决策格式

Claude 每次验收必须使用以下格式：

```text
Decision: PASS | FAIL | BLOCKED
Task: <T?>  契约: requires 全绿 = 是/否
Gate command: <实际执行命令>
Gate result: 逐阶段 PASS/FAIL（引用 reports/quality-gate.json）
Isolation: PASS/FAIL/PENDING（引用 reports/isolation.json）
Code-review(L4): 无阻断 / 列阻断项
Evidence:
- <截图/录像/构建输出/关键文件路径>
Issues:
- <必须修复项；没有则写 none>
Next Codex task:
- <下一批明确任务，或本批精确返工点>
```

## 反套娃要点

- 标准在施工前钉死，验收只对照契约，不临时加码（要加码 = 开新任务）。
- 黄金测试期望值、门禁脚本由 Claude 维护，Codex 不得改。**施工后 `codex-build.sh` 自动做尺子完整性机器门禁**（施工 diff ∩ 尺子清单非空即 FAIL，清单见 PROJECT_BRAIN 纪律二）。
- 证据优先于话术：代码与画面冲突时以画面为准。
- 工程七纪律（不信自报/尺子机器验证/先钉死后施工/多源印证/确定性单一真相源/债显式登记/失败快而响）见 `docs/PROJECT_BRAIN.md` 工程纪律章，与产品四逻辑同级。

## 流程优化（2026-07-02 起生效）

- **简报模板化**：新简报从 `docs/briefs/_TEMPLATE.md` 起草，保持七段结构（目标/铁律/必读/精确接口/DoD/自检/交付输出），减少漏项。
- **流水线并行**：Codex 施工期间，Claude 可**起草**下一批的尺子与契约（草稿放会话内或 /tmp），但**不得在施工中途落盘/提交**——工作区必须保持"派工时点"基线，否则尺子完整性门禁与验收 diff 失真。本批四层验收通过并提交后，下一批监督工件才落盘。
- **派工前置检查**：`codex-build.sh` 要求派工时工作区干净（监督工件已提交），脏树直接拒绝派工。

## 尺子变更登记（纪律二：尺子修改权唯一归 Claude，改尺子须自证等价或说明理由）

> 尺子清单（`tests/*.gate.test.ts`、`tests/golden.formulas.test.ts`、`scripts/**`、`acceptance/**`、`docs/**`、`package.json`）的任何改动在此登记。格式：日期 · 文件 · 变更 · 判定 · 自证。

### 2026-07-18 · tests/interaction.gate.test.ts · anchorWave + ENTER_RANGE_STEPS（Codex T7 施工中触碰，Claude 事后裁定保留）
- **变更**：伤害锚点用例的造波从 `singleMonsterWave`（1 怪）改 `anchorWave`（3 怪），等待窗从 90 步改 `ENTER_RANGE_STEPS=3000`。**未动任何 `expect(...)` 与伤害常量**（DRAW_FULL=144／DRAW_PARTIAL_65=132／UPGRADED=138／THUNDER_VS_WATER=192／VS_EARTH=84 逐字不变）。
- **判定**：**合理修正，保留**（非搬门柱）。原写法是**假失败**：单怪时 slot1(qing_teng) 抢刀致锚点符 slot0(fen_tian) 无目标不开火，且 90 步不够怪走进射程。
- **自证（双向变异）**：①回退到旧值（1怪+90步）在**正确 SUT** 上 5 用例 FAIL → 证明改动确在修真 bug、载荷有效；②在放宽后的尺子上注入真 SUT 缺陷（画符加成被吞 `pendingDrawBonus` 恒取 base）→ 画符两用例仍 FAIL → 证明 3000 步窗**未掩盖** SUT 错误、断言仍咬。射击节奏/冷却/射程钳制的正向覆盖另由 `combat.gate` 保。
- **纪律补记**：此改动本应由 Claude 起草而非混在 Codex 施工 diff 里（违反纪律二/三的顺序）。Codex 越权改尺子应在 `codex-build.sh` 尺子完整性门禁拦下——本轮未经该脚本派工是流程缺口，已登记；后续 T7 返工须走干净派工链。

### 2026-07-26 · T7b `SPEC_ERRATA_T7B_r1` · 三项受控战场夹具勘误（用户事前批准）
- **触发**：正确 T7b 实现首次消费青藤 `45% / 2s` slow 后，全量回归出现 3 条旧夹具假失败；source/S/I 的旧尺子 blob 同为 `2828ff60007fcf1208d3311dcc8505f666db9a85`，施工者未触尺。
- **变更**：两条雷融合伤害锚点补齐历史遗漏的 `singleMonsterWave → anchorWave`；债 #5 败局 wave2 载荷 `fast_yao 40 → 80`，并修正陈旧的“6 只”注释。测试名、全部 `expect(...)`、`192/84`、`victory=false`、`wavesDispatched=2`、`wavesCleared=1` 均不变。
- **判定**：**监督标准勘误，非玩法调数、非实现返工、非搬门柱**。详见 `docs/iterations/T7B/SPEC_ERRATA_T7B_r1.md`。
- **自证**：正确 I 已通过 T7b `20/20`，旧夹具全量 `97/100`；勘误夹具恢复 interaction `16/16`、全量 `100/100`、TypeScript clean。临时把雷融合倍率破坏为 1 时两条分别以 `120 != 192/84` 转红；临时把 `wavesCleared` 破坏为已派发波数时以 `2 != 1` 转红。新 I_r1 仍须重跑并绑定正式 hash。
- **角色纪律**：本次改尺只发生在用户批准的新 supervisor 提交；旧 S/I 冻结。engineer 从新 S_r1 重放原两项业务提交，仍只拥有原 manifest 七路径，任何监督文件变化立即 FAIL。

### 2026-07-26 · T7b `SPEC_ERRATA_T7B_r2` · production 浏览器证据夹具勘误（用户事前批准）
- **触发**：I_r1 已通过 T7b `20/20`、全量 `100/100`、TypeScript、build、七路径边界与负向变异，但浏览器证据暴露三项监督标准缺陷：初始提交沿用的 `/favicon.ico` 404 被当作 T7b 回归；disposed scheduled mesh 的 metadata 被 Babylon 清空后遭事后误判；同步首帧未等待 shader ready，导致非空 PNG 实为 clearColor 空画布。
- **变更**：仅修 supervisor-owned browser harness 及其双重校验器。临时 Vite build 给两个入口注入 data favicon；console 保存 URL/location/page；创建当帧快照 effect ID、cleanup 仍查真实 mesh；证据帧 delta=0 并等待 `scene.whenReadyAsync()`；对同一 state 做 effect-on/off framebuffer 差分，每案要求 `pixelDifferenceCount>=4`；technical acceptance 与 finalizer 均独立复核新字段。
- **判定**：**监督标准勘误，非实现返工、非视觉调数、非放宽门禁**。PROJECT_BOOK、SUPERVISOR_MANUAL、contract、manifest、测试、配置、T7/B3/B4 与七个业务文件均不修改。
- **自证**：精确 I_r1 一次性原型得到 8/8 节点核算与 8/8 像素证明通过；桌面雷/冰/毒/延迟差异像素分别为 `22/192/6/174`，移动为 `18/133/4/115`；console/page/request/HTTP 全零，cleanup 后节点为 0。原型只证明修法，不作为正式证据；新 I_r2 必须重新跑并绑定新 S/I/tree。
- **角色纪律**：只在用户批准的新 supervisor 提交形成 S_r2；S_r1/I_r1 冻结。engineer 从 S_r2 原样重放 I_r1 的两项提交，仍只拥有七路径且最终业务 blob 必须与 I_r1 逐字相同；任何监督文件变化立即 FAIL。

### 2026-07-26 · T7b `SPEC_ERRATA_T7B_r3` · L4 生命周期/因果覆盖补全（用户事前批准）
- **触发**：I_r2 的机器门禁、回放、负向探针与 production 浏览器证据全部通过，但机器证据之后的独立 L4 correctness 发现共享状态部分结束会提前发 terminal、毒刷新直接差分丢失及多目标部分刷新错误合并 attack 因果；L4 FAIL 优先，finalizer 未运行。
- **变更**：只在 S_r3 新增两份 r3 勘误/派工、追加本登记，并增强 T7b 现有 slow/aura/ice/poison/renderer 五个测试用例；总数仍为 `20 it`。锁定跨调用同 ID terminal 累积、`cancelled > expired`、terminal attackId 取生命周期首次建立值、毒刷新直接 applied/direct-kill、`dueStep+ID+attackId` 跳伤分组与同帧渲染事务。
- **判定**：**既有 PROJECT_BOOK 语义的可执行补全与实现小修，不是 T7 规则书、玩法数值、B3/B4 或框架变更**。PROJECT_BOOK、SUPERVISOR_MANUAL、brief、contract、manifest、scripts、配置、公式与 EventBus payload 均不修改。
- **反搬门柱**：新夹具必须在冻结 I_r2 上针对已复现缺陷转红，并在 I_r3 最小修复后 `20/20`；原无刷新六跳、伤害锚点和其余 15 用例继续咬合。正式全量门禁、回放、负向探针、浏览器证据与两路 L4 必须全部重跑，r2 PASS 不得复用。
- **角色纪律**：S_r2/I_r2 与旧证据冻结；S_r3 只拥有批准的四个监督路径。工程师从 S_r3 重放 r2 两项提交后，只能用第三个提交修改 `CombatSimulation.ts` 与 `combatEffects.ts`；其余五个业务 blob 与 I_r2 相同。任何监督文件变化立即 FAIL。

### 2026-08-02 · T8-INF-01 · 无限主流程红灯尺子与独立浏览器证据（待用户批准）
- **触发**：R9 已锁定“无限爬塔为唯一主流程”，旧 T8 三关主线 backlog 与契约已机器阻断；施工前必须把新主流程转成可执行尺子。
- **新增尺子**：`tests/t8.infinite.gate.test.ts` 恰好 10 条；`verify-t8-boundary.mjs` 锁七路径与监督零改；`t8-quality-gate.mjs` 在临时 checkout 跑 balance/isolation/config/ts/T8 10/10/全量 110/110/build；`t8-browser-evidence.mjs` 独立生成双视口 WebGL2 证据。
- **标准边界**：本批只验无限入口、单层真实战斗、胜负推进、本地最高深度和换层清理；副本、疲劳恢复、养成涨战力、登录与正式主界面明确不在本子任务。
- **反搬门柱**：监督包批准锁定后保持 append-only；任何接口或路径错误只能新增 `SPEC_ERRATA_T8_INF_01_rN` 并重新批准，施工者不得修改尺子。

### 2026-08-02 · T8-INF-01 · 技术验收与用户发布许可
- **可信链**：source `43f8071` → S `c288071` → I `e3d7027`；工程提交只改七路径，监督文件零改。
- **结论**：T8 10/10、全量 110/110、balance/isolation/config/ts/build、双视口 Chrome WebGL2、零错误/零指定控件相交与两路 L4 全部 PASS；用户批准归档并创建 draft PR，禁止直接合并 main。
- **产品观察**：`390×844` 虽满足旧合同的 DOM 零相交，但战场仍按横屏 framing 被明显裁切；这不是手机适配完成。债 #7 与 `T8-INF-02` 方向已追加，下一迭代必须优先修复完整竖屏战场。

### 2026-08-02 · T8-INF-02 · 移动画面同步门
- **产品裁定**：微信小游戏为最终运行目标；可见版本必须桌面与手机同步验收，浏览器手机证据在平台接入前只算预验收。
- **本批边界**：只修 Babylon 战场 framing 与既有 HUD 窄屏重排，不改 HUD 功能、玩法、数值、配置、存档或平台接入。
- **新增证据**：production 实际页面双视口截图 + 全部 HUD 两两零相交/安全区 + supervisor 临时入口投影纸面/路线/阵眼/开放符位 + 同一 scene resize 往返；局部 DOM 检查不再构成 PASS。
- **锁定状态**：产品负责人已逐条批准；contract/manifest 状态为 `SPEC_LOCKED`，工程只能从锁定监督提交 S 派生。

## 方向锁定后的轻量优化授权（2026-08-08 产品批准）

- 版本大方向、目标、红线、精确 allowlist 与验收尺子锁定后，主工程师可直接实施不改变这些边界的局部优化，不必逐项等待产品负责人批准。
- 直接实施的优化仍必须位于既定 allowlist 内，通过原有全部门禁，并在验收报告中逐项列明“改了什么、为什么不改变方向、如何验证”。
- 施工者仍绝对禁止修改监督文件、合同、manifest、门禁、测试和验收阈值；验收第一步继续检查施工历史是否触碰监督线。
- 任何扩大范围、改变玩法/数据/配置/平台声明、放宽红线或尺子、变更 allowlist 的事项，都不属于轻量优化，必须停止施工并走追加式监督变更与相应批准。

## 2026-08-12 · UI-MVP-01 技术验收归档

- 可信链：source `fe8ed80` → supervisor S `6a9aa887` → engineer I `9206219`；I 仅修改 6 个精确白名单路径，监督线零改。
- 独立复核：fresh-checkout 16/16、UI 8/8、前序 116/116、全量 124/124、12/12 浏览器证据与三路 L4 全绿。
- 平台结论严格为 `MOBILE_BROWSER_PREVALIDATED`；微信开发者工具、真机与真实微信登录未执行。
- 本地归档不等于发布授权。产品负责人批准前禁止 push、PR、`main` 合并与 tag；债 #8 已登记且不阻断本批。

## 2026-08-13 · BATTLE-VISUAL-MVP-01 技术验收归档

- 可信链：source `d772c1c` → supervisor S/E1/E2/E3/E4 → engineer I `f2c0530`；每段单亲，I 恰改 11 个工程路径，监督交集为 0。
- E1–E4 只修正监督探针打包、图鉴构图、framing 新帧等待与五行 glyph 比较器；业务目标、工程白名单和验收阈值未放宽。
- 工程门 16/16、全量 138/138、14/14 浏览器图、三个 L4 语义门全部 PASS；证据归档明确区分 12 张 actual-game 与 2 张 supervisor harness。
- 平台结论严格为 `MOBILE_BROWSER_PREVALIDATED`。本地 V 归档不授权任何 outward action；产品负责人批准前禁止 push、PR、`main` 合并与 tag。

## 2026-09-04 · MAP-RUNTIME-FOUNDATION-01 技术验收归档

- source `dc6de99` → S `21755dd` → I `a79d932` 单亲直连；工程精确 8 路径、15 个锁定监督文件零变化。监督者重新执行可信 boundary，并核对已通过的 fresh-checkout 工程门与浏览器报告绑定；未覆盖原始报告。
- 工程门 16/16、20/138/158 测试矩阵、6 张 production PREP PNG 与三项独立 L4 全绿。原自动报告的 `finalAcceptancePass=false` 保留阶段事实；新的验收汇总记录后续 L4 与本地归档，不伪造发布批准。
- 本地归档精确 17 路径：本节等 4 个全局文档只追加；新增 1 份验收、6 份 JSON 和 6 张原始 PNG。旧 brief/contract/manifest/gate/项目书/红线与业务文件均不修改。
- 浏览器首轮因沙盒 preview 监听 EPERM 中断，获准后同命令重跑成功；该环境重试依据会话终端记录，没有伪造首轮失败 JSON。成功报告确认资源清理；历史 T8 prunable 条目不属本批且未处理。
- `MOBILE_BROWSER_PREVALIDATED`、微信未验、本批未发布、B 未施工；下一阶段授权另行确认。
