# CLOUD-BACKGROUND-UI-01 · A-for-B 监督继任 r1

状态：**DRAFT_USER_DIRECTION_APPROVED / NOT_SPEC_LOCKED / NO_ENGINEER_AUTHORIZATION**  
日期：2026-09-04。角色：supervisor。固定 source：`0315713fe41f76db2575e1ac45aa77781070cf1b`。

用户已答复“ok”，认可 B 方案及新增继任验收的方向。本记录与新尺子仍是监督草案；不代表完整 S 已批准、不得据此建立工程树或修改业务。

## 1. 为什么继任

原 `tests/map.runtime.foundation.gate.test.ts` 第 20 项的最终断言要求 `inkBattlefield.ts` 保留 `visualFamily: "cloud-mountain-talisman-realm"`。它正确冻结了 A“不改视觉”的阶段边界，但与 B“渲染真实消费地图身份、消除硬编码”的目标冲突。

处理为**新增继任文件，不改旧尺子、不跳测试、不把冲突隐藏在包装器里**：

- 原文件、原 A 合同、脚本、报告均保持不变。原文件 source Git blob：`650c96397666a41a8ba123f471262f884a1ca0f2`。
- 新增 `tests/map.runtime.cloud.background.compat.gate.test.ts`，仍恰好 20 项。
- B 默认测试矩阵由监督者在 `vitest.config.ts` 显式选择继任文件；工程师无权修改配置。本子任务未修改该配置，最终选择由主监督包负责。
- 原 A 20 项在固定 A source 的独立 checkout 单列执行，不能在 B 候选上拿旧阶段硬编码断言判失败，也不能宣称“旧 158 原封不动全绿”。

## 2. 精确差异范围

只有三段允许不同，机器核验其余全部字节：

| 位置 | 原 A | 继任 B |
| --- | --- | --- |
| 文件最前方说明注释 | A 锁定接口说明 | 当前草案状态、来源及继任关系 |
| 第 20 项标题 | 保留旧视觉的阶段标题 | 保持 derive→assemble，renderer 消费同一视觉规格 |
| 第 20 项最后视觉断言段 | 必须存在地图族硬编码 | AST 核验真实解析、同一规格传递及纸面身份消费，禁止旧硬编码 |

前 19 项完整本体、全部公共 helper/import/fixture、所有 describe 分组名及第 20 项原有六条 runtime 断言逐字节保留。原 A 标题中的历史名称是来源标签，不构成 B 工程许可。

机器校验脚本：`scripts/verify-cloud-background-ui-01-successor.mjs`。它读取固定 source 的 Git 对象并核对旧文件完整字节，规范化上述三段后要求继任文件与旧 source 全文完全相同；额外通过 TypeScript AST 检查 20 个真实 `it`、无 `skip/only/todo`，并逐项比较前 19 本体与最后六条断言之前的完整前缀。

## 3. 本继任段的接口约束

以下是主监督者已确认用于完整包的接口草案，不是提前施工指令：

1. `src/render/mapVisualSpec.ts` 导出 `resolveMapVisualSpec(config, map)`；返回 `ResolvedMapVisualSpec`，至少具有 `mapFamilyId`。
2. `createBattleScene` 直接导入并在顶层 `const visualSpec = resolveMapVisualSpec(config, map)` 实际调用，且顺序在唯一 `new Scene` 分配前。只写 import、注释、嵌套死函数或未使用字段均不能满足。
3. 同一个 `visualSpec`、原 `config`、原 `map` 直接传入生产 `createInkBattlefield(scene, { config, map, visualSpec })`；可以把返回值存入局部变量，不能在隐藏分支里放一个不执行的替身调用。
4. `createInkBattlefield` 从 `deps` 以顶层 const 解构取得 `visualSpec`，真实纸面 `paper.metadata.visualFamily` 消费 `visualSpec.mapFamilyId`。这保持原纸面身份观察接口，而不是新增一个无人消费的装饰字段。
5. `battleScene.ts`、`inkBattlefield.ts` AST 中不允许 `cloud-mountain-talisman-realm` 或 `level-1-visual` 的字符串/无插值模板字面量。注释不构成通过证据。

本段只锁定 A→B 接缝；不替主 B gate 限定 cloudBackground 内部实现。纯视觉解析的 v1 显式绑定、坏 v2 拒绝、跨表引用、配置扰动、真实背景像素、资源就绪/失败/取消与清理须由 B 独立增量 gate 覆盖，不能把 metadata 或 AST 单独当作视觉完成。

## 4. 已执行的锁包前自证

执行位置为当前 supervisor 草案树，HEAD 为固定 source；`git diff --name-only <source> -- src` 输出为空，未写任何业务文件。使用独立内存测试配置，仅选择指定测试文件，未混跑未来 B 测试。

| 检查 | 实测结果 |
| --- | --- |
| 原 A 单独运行 | 20/20 PASS，exit 0 |
| 继任文件单独运行 | 前 19 项 PASS，第 20 项在 B 缺失接缝处 EXPECTED FAIL，exit 1 |
| 第 20 项红点 | 缺少 `./mapVisualSpec` 的真实命名导入，`namedImport` 长度 0 而应为 1；此前原六条 runtime 断言均已执行通过 |
| `npm run check` | PASS |
| 继任完整性脚本 | PASS，旧 blob 完全一致、三段之外字节完全一致、20 项、前 19 项及最后六断言保留 |
| 脚本内存负向自证 | 旧文件漂移、前 19 断言漂移、runtime 断言漂移、新视觉尺子漂移、禁用测试，共 5/5 被拒绝 |
| 业务与旧尺子修改 | 0；本子任务仅新增两份尺子与本记录 |

独立运行命令（`path` 分别填原 A 或继任的精确路径）：

```bash
node --input-type=module -e 'import {startVitest} from "vitest/node"; const path="tests/map.runtime.cloud.background.compat.gate.test.ts"; const ctx=await startVitest("test",[path],{root:process.cwd(),config:false,include:[path],watch:false,run:true,reporters:["verbose"]}); if(ctx) await ctx.close();'
node scripts/verify-cloud-background-ui-01-successor.mjs --self-test
npm run check
```

这些是**尺子迁移的前置自证**，不是 B 实现 PASS、浏览器 PASS 或完整 S 放行。原 A 的正式独立 source checkout 门、B 候选新接缝转绿与实际缺陷注入，仍须在主包门禁链中执行并绑定其 source/S/I/tree。

## 5. 正式矩阵与尚待主包完成事项

- B 回归矩阵为前序 138 + A-for-B 继任 20 + B 新增 N。仅当 B 最终锁定 12 项时，总数才为 170；不得为保留 170 的说法删掉必要用例。
- 原 A 20/20 在固定 source 单列，与 B 的总数分开报告。
- 默认 `npm test` 与可信 B gate 必须消费相同显式选表；不得仅靠命令过滤蒙混过去。
- 正式 B 实现后，继任 20/20 必须全绿，不能把当前 19/20 的预期红灯作为工程通过。
- “始终返回云山”“坏 v2 退回 v1”“七域漂移”等负向注入要由主 B 监督门验证；本次五项内存自证只证明继任完整性脚本抓得住尺子篡改，不冒充业务缺陷验证。
- 完整项目书、红线、contract、manifest、预算、资源失败可行性和浏览器证据脚本，完成后再交用户批准锁定。未获该批准前禁止 B 业务或素材施工。

结论：**继任方向已批准；本次继任结构和预期红灯已自证；完整监督包仍未锁定。**
