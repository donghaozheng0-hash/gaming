# T7b 发布记录 · `ef5ec6e`

状态：`RELEASED`

本文件是 T7b 已发布事实的追加归档，不回写或替代既有项目书、监督手册、契约、
manifest、errata 与发布记录模板。

## 1. 提交与发布链

- Source：`c11156315f2e5078a3e69d0f0d86226c8f6f6f79`
- 最终 Supervisor：`13df548b9d086f274226c4a9617c34d529b386e3`
- 最终 Engineer：`87a7ad05c594d3ece559704be920158b4dd85aaa`
- Engineer tree：`7c821952907623c1730411487fc07601677b7a5a`
- Release merge：`ef5ec6e5d6d39018ef7fed713894119fd0da7db9`
- Pull request：`https://github.com/donghaozheng0-hash/gaming/pull/2`
- GitHub merged at：`2026-07-26T11:55:12Z`
- 用户发布许可：已在合并前由用户明确给出；自动化从未替用户签发许可。

责任边界保留为七个非 squash 提交：四个监督锁定/勘误提交与三个工程实现/返工
提交；PR #2 以 merge commit 合入 `main`。

## 2. 验收结论

- T7b 增量门禁：`20/20`，fail/skip/todo/only 均为 `0`。
- 全量回归：`100/100`。
- isolation、config、TypeScript、production build：全部 PASS。
- 同 seed 事件与快照：逐字一致。
- 无画符、无灵机真实七波回放：自然 `SETTLE`。
- 四项负向探针：noop、event-only、断开 simulation→engine、断开 event→renderer
  均能让锁定尺子真实转红。
- production 浏览器：WebGL2；桌面 `1280×720` 与移动 `390×844`；雷、冰、毒、
  延迟范围共 `8/8` 事实绑定通过；console/page/request/HTTP 错误为 `0`；清理后
  特效节点为 `0`。
- L4 correctness：blocker/high/medium/low = `0/0/0/0`。
- L4 scope-cleanup：blocker/high/medium/low = `0/0/0/0`。
- Finalizer：`TECHNICAL_ACCEPTANCE_PASS / READY_FOR_USER_APPROVAL`。

绑定哈希：

- machine evidence：`53a327c2a6130b257d6471477df0fbc45687d29a6b13207dcb90d21e5b74b9c0`
- reviewed diff：`2283fb78de65bc4eed187e38591908b6a76fcd1d3b9de7ad058f341f22b67d55`
- L4 correctness raw：`f9b8df72a285400fcc1edbc741725f107929c76c034263507e4cee1d2fd3bfc9`
- L4 scope-cleanup raw：`d347477d67a4daabc90d6bbc6e02f652530663723de7074261962a30bcd5705b`

## 3. 监督边界结论

- 最终工程净差异恰为 T7b manifest 的七个精确业务路径。
- r3 返工提交只修改获批的 `CombatSimulation.ts` 与 `combatEffects.ts`。
- 施工者对监督文件零修改；未修改 B2 调参台、B3 格位、B4 五行规则、玩法数值、
  公式、依赖或旧 T7 尺子。
- 未发现空提交、注释/TODO 冒充完成、假接线、死代码、隐藏产物或消极怠工。

## 4. 技术债测量

### 债 #4：`MEASURED_NOT_CLOSED`

- seed=1 单样本记录 `46` 个符合容量口径的 applied effect event。
- 观测 `aoeCrowdFactor = 2.4565217391304346`，模型值为 `2`，差值约 `+0.4565`。
- 该值是“每个 applied 容量效果事件命中的唯一受伤目标数”代理，不是 DPS 结论。
- T7b 未调数；是否调整模型必须另开 `T7b-BAL` 并跑完整 balance-sim。

### 债 #6：`MEASURED_NOT_CLOSED`

- seed=1、默认无画符/无灵机回放：`victory=false`、`coreHp=-10.3333`、
  `kills=14`、`leaks=24`、`wavesCleared=5`、`wavesDispatched=7`。
- T7b 只测量、不调数；默认演示局的供给侧落差仍需独立平衡批次处理。

## 5. 证据保存边界

最终 JSON、原始 L4 输出和 PNG 当时按 manifest 作为忽略的临时证据保存在本地监督
工作树，未随 PR #2 提交。GitHub 可追溯来源为 PR #2、提交链以及本记录中的绑定哈希；
本记录不宣称 GitHub 已包含全部原始证据字节。

## 6. 残余风险与下一步

- 债 #4、#6 均未关闭，禁止把“已测量”写成“已调平”。
- 当前运行态仍是直接进入战斗的开发闭环；正式启动、登录、关卡选择与结算页面未做。
- 下一正式功能版本为 T8：首章 1-1～1-3 可玩切片。T8 必须重新建立项目书、红线、
  contract、manifest 和逐文件工程 allowlist；不得复用 T7b allowlist。

