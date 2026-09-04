# Codex 第一批施工任务

状态：T1～T7 与 T7b 已完成并合入 `main`；T8 仅有产品任务方向，正式监督版本包尚未签发。

## 执行规则

- Codex 是施工者，不自行改变产品方向。
- 每个任务完成后必须运行指定验收命令。
- 未通过 `npm run quality:gate` 不得进入下一批任务。
- 涉及画面、UI、特效的任务必须运行 `npm run quality:gate:capture` 并提供截图。
- 任何数值不得硬编码进业务逻辑；必须走 `src/config/**`。

## Task 1：建立配置层骨架与 Schema

| 项 | 内容 |
|---|---|
| 目标 | 建立 `src/config/` 目录，包含配置文件、类型定义、运行时校验和 `ConfigService`。 |
| 允许修改 | `src/config/**`、`src/game/**` 中必要类型引用、`package.json` scripts。 |
| 禁止事项 | 禁止写战斗业务实现；禁止把具体数值写进 `src/game/**` 逻辑文件。 |
| 必须包含 | `balance.json`、`runes.json`、`monsters.json`、`levels.json`、`waves.json`、`maps.json`、`fusion.json`、`cultivation.json`、`economy.json`、`progression.json`、`visual.json`。 |
| 验收命令 | `npm run quality:gate`；新增 `npm run check:config`。 |
| 通过标准 | 配置能加载、校验、冻结；缺字段/错引用会失败；quality gate PASS。 |

## Task 2：公式模块与总设计算例单测

| 项 | 内容 |
|---|---|
| 目标 | 实现战力、伤害、相生、克制、承伤等纯公式模块。 |
| 允许修改 | `src/game/formulas/**`、`src/config/**`、测试脚本。 |
| 禁止事项 | 禁止引入 Babylon；禁止硬编码总设计算例中的数值分支。 |
| 必须包含 | 复现焚天符输出算例：444、663、995、1326；复现 DEF150 承伤 80。 |
| 验收命令 | `npm run quality:gate`；如新增测试则 `npm run test`。 |
| 通过标准 | 所有公式从配置读参；TypeScript/build PASS；算例测试 PASS。 |

## Task 3：战斗领域空循环

| 项 | 内容 |
|---|---|
| 目标 | 建立 `BattleController` 状态机：PREP → COMBAT → SETTLE。 |
| 允许修改 | `src/game/battle/**`、`src/game/events/**`、`src/main.ts` 必要装配。 |
| 禁止事项 | 禁止实现复杂 UI；禁止写具体关卡内容到代码。 |
| 必须包含 | 固定 30 FPS sim tick；EventBus；空 battle 可跑完一局并进入结算。 |
| 验收命令 | `npm run quality:gate`。 |
| 通过标准 | 状态机可无渲染运行；无 TypeScript 错误；无魔法数硬编码。 |

## Task 4：地图路径与随机开放格位

| 项 | 内容 |
|---|---|
| 目标 | 实现路径模板随机、候选格位每局随机开放 2-3 个(产品拍板 2026-07-02,原 6 个)、开放格位五行随机。 |
| 允许修改 | `src/game/battle/map/**`、`src/config/maps.json`、必要渲染占位。 |
| 禁止事项 | 禁止固定只有一条路线；禁止固定开放格位。 |
| 必须包含 | 至少 3 套路径模板：直进压迫、折线路径、双入口汇流。 |
| 验收命令 | `npm run quality:gate`。 |
| 通过标准 | 同一关不同 seed 得到不同路径/开放格/五行；同一 seed 可复现。 |

## Task 5：基础渲染场景与水墨视觉占位

| 项 | 内容 |
|---|---|
| 目标 | 建立水墨国风占位场景：宣纸底、墨线路径、阵眼、本局开放格位(每局 2-3 个)、五行色符位。 |
| 允许修改 | `src/render/**`、`src/ui/**`、`src/style.css`、`src/config/visual.json`。 |
| 禁止事项 | 禁止纯塑料感彩色块；禁止颜色写死在渲染代码。 |
| 必须包含 | 视觉参数从 `visual.json` 读取；截图一眼能看出水墨/符箓方向。 |
| 验收命令 | `npm run quality:gate:capture`。 |
| 通过标准 | build PASS；生成截图；截图中可见路径、阵眼、格位、五行色与水墨基调。 |

## Task 6：符、怪、目标选择与承伤最小闭环

| 项 | 内容 |
|---|---|
| 目标 | 实现最小可玩闭环：怪沿路走、符自动攻击、漏怪扣阵眼血、胜负结算。 |
| 允许修改 | `src/game/battle/**`、`src/render/**`、`src/ui/**`、`src/main.ts`、`src/config/visual.json`(+schema/visual.ts,若渲染需要新参数)。**其余配置侧(数据+schema)本批已由 Claude 落定**(playerDerivation/R1 presence/相邻阈值/R3 lootCompensation/R2 override/targetingStrategyId),Codex 不得再改。 |
| 禁止事项 | 禁止把怪物 HP/攻击/速度写死到类里；禁止改 `src/game/formulas/**` 与 visual 之外的 `src/config/**`。 |
| 必须包含 | 8 类怪模板可配置；10 张符模板可配置；目标选择“离阵眼最近优先”，且实现为**可配置策略接口**(策略 id 进符配置,默认 nearest_to_core,裁定 R6)。数值校准须以**每局 2-3 开放格**为输出容量输入(产品拍板 2026-07-02,格位稀缺化)，并落地裁定 **R1 相生两档制**(同场弱/相邻强,系数入 balance+KNOBS 过五曲线)、**R2 双入口模板最少开 3 格**(模板级 openSlotCountRange override)、**R3 2 格局战利品补偿**(倍率过 sim)。详见 `docs/DESIGN_RULINGS.md`。 |
| 验收命令 | `npm run quality:gate:capture`。 |
| 通过标准 | 录屏或截图证明怪物推进、符攻击、阵眼扣血；quality gate PASS。 |

## Task 6.1：dev 调参台(?debug=1)——试运行工具,非正式 UI

| 项 | 内容 |
|---|---|
| 目标 | 浏览器内实时调参:曲线红绿(import `scripts/balance-core.mjs` 单一真相源)、旋钮覆写重算、真实战斗回放与容量曲线对照(还债 #3,校准债 #6)。**dev 专用(`?debug=1`+dev 构建),玩家不可见,不属于 T7 正式 UI。** |
| 允许修改 | `src/debug/**`(新建)、`src/main.ts`(守门动态 import + defaultLoadout 抽出)、`src/game/battle/combat/defaultLoadout.ts`(新增,从 main 抽出共享)。 |
| 禁止事项 | 禁改 `src/config/**`(本批零配置)、`src/game/formulas/**`、combat/controller/bus/map 既有行为;禁止在 src 侧复制 balance-core 公式;禁新增 npm 依赖;调参结果不落地(落地=balance-sim 全绿后 Claude 落配置)。 |
| 必须包含 | `shouldLoadDebugPanel` 纯函数守门;`computePanelModel(tables,overrides)`(未知键 throw/不改 tables);`replayBattle`(真实 CombatSimulation 全注入,统计按出生波归属);面板=红绿列表+旋钮编辑+回放对照表+"不落地"纪律横幅。接口契约钉死在 `tests/debug.gate.test.ts` 头注。 |
| 验收命令 | `npm run quality:gate -- --task T6.1`(面板视觉由 Claude 手动 `?debug=1` 截图人眼复核)。 |
| 通过标准 | debug.gate 8 用例 skip→PASS;既有 53 用例零回退;无 debug 参数时行为与 T6 完全一致。 |

## Task 7.0：雾山五行风格草图板(?styleboard=1)——草图先行,拍板后才签 T7

| 项 | 内容 |
|---|---|
| 目标 | dev 评审页四板块:入场界面/战斗HUD(含 R4 情报条)/八怪水墨造型图鉴/画符评分示意。基调=宣纸留白+浓墨主笔+朱砂点睛+五行晕染(Claude 定,产品看图终拍)。 |
| 允许修改 | `src/debug/styleboard.ts`(新)、`src/debug/gate.ts`(追加 shouldShowStyleboard)、`src/main.ts`(守门分支)。 |
| 禁止事项 | 零游戏/渲染/配置改动;零新依赖与资源文件;禁 Math.random(确定性笔触,评审图可复现);颜色只读 config.visual palette。 |
| 必须包含 | MONSTER_SKETCH_SPECS 与 config 八怪 id 一一钉死;造型语言表见 `docs/briefs/T7.0.md` §3.3。 |
| 验收命令 | `npm run quality:gate -- --task T7.0`;终点=产品负责人看图拍板。 |
| 通过标准 | styleboard.gate 3 用例 PASS,64/64;`?styleboard=1` 出全屏评审页。 |

## Task 7：灵机点、画符与融合的首版交互

> **前置(2026-07-05 产品拍板)**:①T7.0 草图已拍板通过(怪物视觉后期可再磨,入 backlog);②UI 与怪物造型以《雾山五行》水墨画风为基(基调见 T7.0 简报 §3);③调参台已改 dev 默认常驻(?debug=0 关),T7 的 UI 布局须与右侧面板共存。
> **拆批(2026-07-05)**:T7=交互与数据主体(本表,契约 tasks.T7,尺子 interaction.gate 16 用例);**T7b=符特效战斗引擎**(消费 runes.effects:AOE/减速/DoT/穿透/多段/光环/延迟弹 + 融合特效 chain/slow/dot,完成后用真实回放回校容量曲线=销债#4 尾巴+债#6)。T7 批内实现特效=越权。

| 项 | 内容 |
|---|---|
| 目标 | 实现第 2/4/6 波灵机点、符升级、基础画符评分、雷/冰/毒融合。 |
| 允许修改 | `src/game/battle/**`、`src/ui/**`、`src/config/fusion.json`。 |
| 禁止事项 | 禁止强制画符；画符失败不得惩罚玩家。 |
| 必须包含 | 画符 50/80/95 阈值；成功 +20%；雷/冰/毒效果来自配置。**PREP 阶段展示本关怪物五行构成**(图标/雷达,含 Boss 波标记,裁定 R4——对位决策成立的信息前提)。灵机点节奏维持 2/4/6 并埋点使用率(裁定 R5 待首测 A/B)。**还债#4:符 trait 中文文本数据化**(结构化特效字段+schema,融合效果建立其上)。**还债#5:钉死败局 wavesCleared 语义**(改"实际清完的波"或改名 wavesDispatched,结算 UI 消费前定案)。UI 以 T7.0 拍板的雾山五行基调落地,视觉参数进 visual.json。 |
| 验收命令 | `npm run quality:gate:capture`。 |
| 通过标准 | 不画符也能跑完；画符成功有水墨正反馈；融合效果可见。 |

> **完成（2026-07-19；施工提交 `c63b3d1`）**：原始 T7 质量门禁 PASS，11 个测试文件、80/80 用例通过；机器报告见 `reports/t7-original-quality-gate.json`，浏览器证据见 `screenshots/t7/01`–`14`，完整提交与边界索引见 `docs/iterations/T7_COMPLETION.md`。T7b 未启动且不在本次提交范围。

> **T7b 后续完成（2026-07-26）**：T7b 最终工程提交 `87a7ad0` 已通过 20/20 增量、100/100 全量、确定性回放、四项负向探针、双视口 WebGL2 浏览器证据和两路独立 L4，并经 PR #2 合入 `main`（merge `ef5ec6e`）。发布事实见 `docs/iterations/T7B/RELEASE_RECORD_ef5ec6e.md`；原 T7 完成记录中的“T7b 未启动”只描述 `c63b3d1` 当时边界，不代表当前状态。

## Task 8（历史 backlog，已失效）：首章 1-1 到 1-3 可玩切片

> **R9 已于 2026-08-02 覆盖本节的“离散主线”定位。** 本节只保留为历史记录，
> 永久不构成有效派工或目录授权。无限爬塔是唯一主流程；`1-1`～`1-3` 若进入 T8，
> 只能作为教学副本。T8 必须由监督者重新锁定 brief、project book、redlines、
> contract、manifest 与逐文件 allowlist，并经用户批准；下表全部内容禁止直接施工。

| 项 | 内容 |
|---|---|
| 目标 | 做出前三关教学切片，验证自动战斗、摆位、克制、基础奖励。 |
| 允许修改 | `src/game/**`、`src/render/**`、`src/ui/**`、配置表。 |
| 禁止事项 | 禁止实现 20 关之前跳过基础闭环验收。 |
| 必须包含 | 1-1 自动战斗；1-2 相生摆位；1-3 克制对位。 |
| 验收命令 | `npm run quality:gate:capture`。 |
| 通过标准 | 三关可进可结算；截图/录像证明核心玩法成立；Claude 验收 PASS 后才能扩展到 1-20。 |

## 2026-08-02 当前事实覆盖

- `T8-INF-01` 已按 R9 的无限主流程重新签发并完成工程与监督验收；工程提交为 `e3d7027`，完整记录见 `docs/iterations/T8/ACCEPTANCE_T8_INF_01.md`。
- 本次只完成无限入口、真实单层战斗、结算续层/重试和本地最高深度，不代表完整 T8。
- 产品负责人在发布前指出手机竖屏战场被横屏构图裁切。下一任务固定为 `T8-INF-02` 手机完整战场；其方向见 `docs/iterations/T8/NEXT_T8_INF_02_MOBILE.md`，在新的监督包经用户批准前禁止直接施工。

## T8-INF-02 · 移动竖屏完整战场（微信目标预适配）

- 状态：用户已批准，监督包 `SPEC_LOCKED`；只可从锁定 S 创建独立工程树施工。
- 唯一目标：让真实 T8 战场随 viewport/aspect 自动完整入镜，并保持桌面、T7/T7b 与 T8-INF-01 零回退。
- 工程候选白名单只允许 5 个精确路径：2 个场景 framing 文件、2 个现有 HUD 文件与 `src/style.css`；正式以锁定 manifest 为准。

### 2026-08-08 技术验收追加

- 最终可信候选为 I4 `231da329404bbb958d96175af4e3e3753b46cd8f`；只改 `battleScene.ts`、新增 `battlefieldFraming.ts`、修改 `style.css`，监督文件零触碰。
- T8-INF-02 6/6、T8-INF-01 10/10、全量 116/116 与 balance/isolation/config/TypeScript/build 全绿。
- 7 张实际游戏与 12 张 framing PNG 全量通过独立 L4；结论仅为 `MOBILE_BROWSER_PREVALIDATED`。产品负责人已于 2026-08-08 批准推送 `codex/t8-inf-02-release-r1`；PR、`main` 合并与 tag 未获授权，微信开发者工具与真机仍未执行。

## UI-MVP-01 · T9 UI MVP（监督锁定）

- 状态：用户于 2026-08-12 批准，`SPEC_LOCKED / READY_FOR_ENGINEERING`；只可从唯一 S 建立独立工程树施工。
- 目标：启动页 → 本地体验登录页 → 主界面 → 现有无限爬塔入口；真实微信登录另开 `WX-RUNTIME-01`。
- 工程精确上限为 6 个路径：`index.html`、`src/main.ts`、两个 app 新模块、一个 UI 新模块、`src/style.css`；正式以锁定 manifest 为准。
- R9/R10、116 条旧回归、监督文件不可碰与浏览器平台声明均不变；施工者只能触碰锁定 manifest 的 6 个路径。

### 2026-08-12 技术验收追加

- 工程 I `9206219a75a74d913c85c01730bbda0859b7576a` 已完成：启动、本地登录、主界面与现有无限爬塔真实入口连通；施工 diff 恰为 6 个白名单路径，监督文件零改。
- UI 8/8、前序 116/116、全量 124/124、16 阶段工程门、12 张浏览器证据与三路 L4 均 PASS。
- 状态：`TECHNICAL_ACCEPTANCE_PASS / USER_RELEASE_APPROVED / PUSH_ONLY`。仅批准推送 `codex/ui-mvp-01-release`；PR、`main` 合并、tag 与微信平台验收均未授权。产品反馈“画面偏素”转入下一游戏内视觉迭代，登录 UI 延后统一精修。

## BATTLE-VISUAL-MVP-01 · 游戏内水墨视觉纵切片

- 状态：`TECHNICAL_ACCEPTANCE_PASS / USER_RELEASE_APPROVED / PUSH_ONLY`。
- 工程 I `f2c0530` 精确修改 11 个白名单路径（4A+7M），监督文件零改；14/14 增量、124/124 前序、138/138 全量、16/16 工程门均 PASS。
- 12 张真实游戏与 2 张 production factory/renderer 图鉴、三 seed 四视口 framing、WebGL2/零错误和三路 L4 全绿。
- 仅批准推送 `codex/battle-visual-mvp-01-release`；PR、`main` 合并与 tag 未授权。多地图运行时、最终资产、微信开发者工具/真机性能均未完成。

## 2026-09-04 · MAP-RUNTIME-FOUNDATION-01 · A 批技术验收

- 状态：`TECHNICAL_ACCEPTANCE_PASS / AWAITING_USER_RELEASE_APPROVAL`。
- 工程 I `a79d93292034ee6d8170deb2b0055630afd0d949` 恰改 8 个路径（1A+7M）；v1/v2 协议、七域 RNG、ID/tombstone 与真实运行链已完成，未改变三模板、格位、R3、战斗或视觉。
- 增量 20/20、前序 138/138、全量 158/158、工程门 16/16、6 张 production PREP 地图证据与三项 L4 通过；证据见本批 `ACCEPTANCE.md`。
- B 背景升级尚未施工；本地归档不代表发布，也不代表深度地图政策、最终美术或微信平台完成。

### 2026-09-04 · A 批发布许可追加

- 状态追加为 `USER_RELEASE_APPROVED / PUSH_ONLY`；仅允许将 `codex/map-runtime-foundation-01-release` 推送到 origin，并以本地/远端完整 SHA 核对结果。
- 原技术验收记录保持不变；PR、main 合并、tag 与 B 工程施工仍未授权。
