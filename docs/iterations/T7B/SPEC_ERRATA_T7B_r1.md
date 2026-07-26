# T7b 监督标准勘误 r1

状态：`USER_APPROVED`；随本文件所在监督提交形成 `SPEC_LOCKED`。

用户批准日期：2026-07-26

## 1. 适用边界

本勘误只修复 `tests/interaction.gate.test.ts` 中三个已经失效的受控战场夹具，
不改变 T7/T7b 的玩法语义、伤害常量、测试断言、配置、公式或工程白名单。

绑定基线：

- source：`c11156315f2e5078a3e69d0f0d86226c8f6f6f79`
- 原监督提交 S：`1fa87d322b72e3608f7b9a4dbde58f4820b3671c`
- 已诊断施工提交 I：`7abacf4d270205c945814ad20365384f1bee339c`
- 三者的旧 T7 尺子 blob 均为：
  `tests/interaction.gate.test.ts = 2828ff60007fcf1208d3311dcc8505f666db9a85`

因此三项失败不是施工者修改尺子造成；当前 I 与原 S 的该文件逐字相同。

## 2. 勘误 A：两条雷融合伤害锚点

### 2.1 发现

历史监督提交 `a0496fd` 与 `docs/WORKFLOW.md` 的 2026-07-18 登记说明：
五条伤害锚点应使用三怪 `anchorWave`，避免 slot1 青藤抢刀后 slot0 焚天无目标。
实际 diff 只给画符两条和升级一条换成了 `anchorWave`；雷对水、雷对土两条只放宽
等待窗，仍遗留 `singleMonsterWave`。

T7b 正确消费既有青藤效果后：

- `slowPct=45`、`durationSeconds=2`；
- 30 FPS 下持续 60 步；
- 青藤冷却 `round(30 / 0.67)=45` 步，可以持续刷新；
- seed 1 受控战场中，slot1 先进入射程并在 slot0 开火前击杀单怪。

因此 `damages[0]` 为空是旧夹具假失败，不是雷融合公式错误。雷对 water/earth 的
`192/84` 仍由 `PROJECT_BOOK.md` 锁定，不得改变。

### 2.2 唯一授权修正

仅将两个雷融合用例的造波：

```text
[1, 2, 3, 4, 5, 6, 7].map(singleMonsterWave)
```

改为：

```text
[1, 2, 3, 4, 5, 6, 7].map(anchorWave)
```

测试名、材料流程、事件断言、`THUNDER_VS_WATER=192`、
`THUNDER_VS_EARTH=84` 与全部 `expect(...)` 保持逐字不变。

## 3. 勘误 B：债 #5 败局载荷

### 3.1 发现

债 #5 测试的目标是证明败局中：

- `wavesDispatched=2`；
- 只有完全解决的第 1 波计入 `wavesCleared=1`。

它不负责锁定“40 只快怪必败”这一偶然吞吐结果。独立对照结果：

| 对照 | victory | cleared/dispatched | coreHp | kills/leaks/alive |
|---|---:|---:|---:|---:|
| 原 S、40 只 | false | 1/2 | -8.3333 | 9/27/5 |
| 正确 I、40 只 | true | 2/2 | 116.6667 | 19/22/0 |
| I 仅移除青藤 slow | false | 1/2 | -8.3333 | 9/27/5 |

I 的青藤 slow 是唯一因果：快怪速度由 90 降到 49.5，本局只漏 22 只，阵眼剩余
116.6667 HP。`CombatSimulation.wavesCleared/isWaveSpawnComplete/
recordWaveResolution` 及 `BattleController` 在 S..I 均未改变。

### 3.2 唯一授权修正

- 第 2 波 `fast_yao.totalCount` 从 `40` 改为 `80`；
- 同步把陈旧注释“6 只快怪”改为“80 只快怪”。

仍使用真实生产 slow，不得在测试内禁用效果；不得把 `victory=false` 改为胜局；
`wavesDispatched=2` 与 `wavesCleared=1` 断言逐字不变。

## 4. 等价性与反搬门柱证明

监督者已经在一次性临时 checkout 中完成预验证：

1. 正确 I 已通过可信边界、TypeScript 与 T7b gate `20/20`；使用旧夹具时全量
   `97/100`，恰为本文件三项失败。
2. 正确 I + 本勘误夹具：T7b `20/20`、`interaction 16/16`、全量 `100/100`、
   `tsc --noEmit` 全部通过。
3. 本勘误夹具 + 临时雷克制真缺陷（融合倍率强制为 1）：
   两条雷锚点重新失败，分别收到 `120` 而不是 `192/84`。
4. 本勘误夹具 + 临时债 #5 真缺陷（`wavesCleared` 错报已派发波数）：
   败局断言重新失败，收到 `2` 而不是 `1`。

形成新 I 后，以上正向门禁与负向变异必须重新执行并绑定新 S/I/tree；预验证不能
替代正式证据。

## 5. 监督与施工红线

本勘误不授权修改：

- `docs/iterations/T7B/PROJECT_BOOK.md`
- `docs/iterations/T7B/SUPERVISOR_MANUAL.md`
- `docs/briefs/T7b.md`
- `acceptance/iterations/T7b/contract.json`
- `acceptance/iterations/T7b/manifest.json`
- 任何 `scripts/**`
- 任何玩法配置、公式、业务源码、测试名、断言或伤害常量
- 青藤 slow 强度/时长、塔位置/范围、攻击顺序或冷却
- B3、B4、T7 公开接口与锁定方法

本次监督提交只允许：

1. 新增本文件；
2. 新增 `DISPATCH_ERRATA_T7B_r1.md`；
3. 在 `docs/WORKFLOW.md` 末尾追加勘误登记；
4. 对 `tests/interaction.gate.test.ts` 做第 2、3 节列出的四处行级修正。

施工者对上述文件及其余 `docs/**`、`tests/**`、`scripts/**`、`acceptance/**`
仍为绝对只读。任何施工提交触碰监督资产立即整批 FAIL。

## 6. 新可信提交链

```text
source c111563
  -> 原 S 1fa87d3
  -> 新 S_r1（本勘误监督提交）
  -> 新 I_r1（从 S_r1 顺序重放 9622b06、7abacf4）
  -> 正式验收与用户发布批准
```

- 原 S 与原 I 分支冻结保留；禁止 rebase、amend、merge、squash、force push。
- 新 I_r1 只能含原 manifest 的七个工程文件，七文件最终 blob 与业务净 diff
  必须和原 I 逐字等价，零业务返工。
- `S_r1..I_r1` 必须恰为两个按原顺序重放的单亲、非空提交；禁止第三个工程提交。
- 原 `DISPATCH.md`、contract、manifest 与监督手册的全部红线继续有效；本勘误只
  增加约束，不宽免旧约束。
- 未取得用户再次明确许可前，禁止 push、PR、merge。
