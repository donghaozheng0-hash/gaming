# T7b 施工简报：符特效战斗引擎

状态：`SPEC_LOCKED`

基线：`c11156315f2e5078a3e69d0f0d86226c8f6f6f79`

## 目标

在不推翻 T7 框架、不修改既有数值表的前提下，让现有 `runes.effects`
九类效果与雷、冰、毒三种融合效果进入真实 `CombatSimulation`，并以
确定性事件驱动 Babylon 水墨表现。

## 本批包含

- `bonus_vs_tag`
- `aoe`
- `slow`
- `core_heal`
- `pierce`
- `shield_damage_multiplier`
- `multihit`
- `aura`
- `delayed_aoe`
- 雷：连锁
- 冰：范围伤害与减速
- 毒：持续伤害
- 真实回放测量债 #4/#6

## 本批不包含

- 不改 `runes.json`、`fusion.json`、`balance.json` 或玩法数值。
- 不修改 B3/B4、T7 规则书或 v0.7.1 草案。
- 不做 T8 的 1-1～1-3 教学切片。
- 不做 T9、登录界面、初始界面或局外养成。
- 不在本批根据回放结果调数；需要调数时另开 `T7b-BAL`。

## 交付原则

1. 原符效果在融合后保留。
2. 原符与融合共用一份命中计划，非递归扩展。
3. 普通范围重叠去重，只有 `multihit` 可以重复直接命中。
4. 怪先移动/漏怪，随后才结算到期 DoT/延迟效果，保持 T7 宏观顺序。
5. 所有随机与时间只来自注入 RNG 和模拟步。
6. 视觉只消费已结算事实，不参与战斗判定。

## 验收

完整规则见：

- `docs/iterations/T7B/PROJECT_BOOK.md`
- `docs/iterations/T7B/SUPERVISOR_MANUAL.md`
- `docs/iterations/T7B/DISPATCH.md`
- `acceptance/iterations/T7b/contract.json`
- `acceptance/iterations/T7b/manifest.json`

四层门禁与角色边界全部通过、用户放行后，才允许推送或创建 PR。
