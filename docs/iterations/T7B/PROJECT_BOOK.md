# T7b 项目书：符特效战斗引擎

本文件是 T7b 的产品语义与架构真相源。锁定后不可原地改写；发现标准错误时，
新增 `SPEC_ERRATA_T7B_rN.md` 并重新取得用户批准。

## 1. 提交链

```text
source c111563... -> S(监督锁定) -> I(施工候选) -> V(验收归档)
```

S、I、V 保持独立提交，不 squash 责任边界。

## 2. 模拟步相位

每步固定：

1. `elapsedStep += 1`
2. 按波表生成怪物
3. 清理到期状态，按当前位置重算 aura 与有效 slow
4. 怪物移动并立即处理 leak/core damage
5. 若 core HP `<= 0`，取消后续阶段并清理，回春不得复活
6. 按 `dueStep, createdSequence` 结算到期 DoT/延迟任务
7. 按 slot 顺序结算独立周期治疗
8. 按 loadout 顺序让符塔攻击
9. 幂等清理死亡、泄漏、到期状态和渲染生命周期

该顺序保留 T7 的 `spawn -> move/leak -> fire` 宏观语义。

## 3. 时间、范围与顺序

- `steps = max(1, round(seconds * simulationFps))`。
- 在 S 步攻击结束时施加、持续 D 步的 slow，影响 S+1～S+D 共 D 次移动。
- 延迟攻击在 `launchStep + delaySteps` 的第 6 相位结算。
- `damagePerSecond` 表示每 `simulationFps` 步一跳。
- 半径使用 canvas 坐标欧氏距离，边界包含：`distance <= radiusUnits`。
- 主目标继续使用既有 `nearest_to_core`。
- 所有二级选择必须显式排序，最终平局由 `entityId ASC` 裁定。
- 原子效果先冻结目标 ID，再逐个结算；本原子效果击杀后生成的分裂子怪不进入
  同一原子效果。

## 4. 一次攻击上下文

一次真正开火：

- 只消耗一次冷却和一次 pending draw bonus；
- 只分配一个 `attackId`；
- 旧 `rune.fired` 恰好发出一次，字段与 T7 语义不变；
- 冻结 attackBase、升级、相生、融合、draw bonus、主目标和候选集合；
- 后续升级、融合或画符不得追溯改变已发出的延迟弹或 DoT。

融合保留原符特性，并作为非递归 overlay。原符和融合共同扩展一份命中计划：

- 普通直接目标以实体 ID 去重；
- 同一实体被 native AOE 与 fusion AOE 同时覆盖，只吃一次完整直接伤害；
- `multihit` 是唯一允许同一攻击对同一实体重复直接命中的机制；
- secondary hit、chain、DoT、delayed impact 不再递归触发新的 AOE/chain/multihit。

`attackId` 是全局单调的“战斗因果序号”。一次真正开火只取一个序号；不依赖开火的
`core_heal` 周期结算或 aura 新生命周期，在首次产生事实事件时也从同一序列取一个
序号。被动取号不发 `rune.fired`，不消耗冷却或画符增益。全局第一个因果序号为 1，
不得用 0、随机数或墙钟补位。

同一 attack/target 的真实 shield/HP 状态差分只能归属一个效果事件。归属顺序为：

1. 若命中的 native 伤害整形效果是 `bonus_vs_tag`（实际匹配）、`aoe`、`pierce`、
   `shield_damage_multiplier`、`multihit` 或 `delayed_aoe`，由计划顺序中的第一个
   此类 native 事件拥有该目标直接伤害 `results`；
2. 没有上述 native owner、但 fusion 产生了本次直接伤害时，由 fusion 事件拥有；
3. fusion 额外加入的唯一目标由 fusion 事件拥有。

未匹配的 `bonus_vs_tag` 不发 applied、不取得 owner。slow/aura 等纯状态事件只记录
自身状态；poison 首次挂载只发 scheduled，直接伤害仍遵循上述 owner，DoT 跳伤由
poison applied 拥有。其余 overlay 事件仍可用 `targetEntityIds` 表达链路/范围，并在
`results` 记录自身新增的 slow/DoT 等状态，但不得重复声称已经由别的事件记录的
shieldDamage/hpDamage。按同一 `attackId + targetEntityId` 汇总全部事件后，数值必须
与该攻击造成的唯一真实状态差分完全相等。

`rune.fired` 明确是“符塔发射意图”事件，不是“所有伤害已经落账”事件：

- `targetEntityId` 是发射时瞄准的主目标；
- `damage` 是该攻击第一段对该主目标的理论直接伤害，不是多段总和；
- 普通攻击中它仍紧邻实际伤害；
- `delayed_aoe` 中它在 launch 发出，实际目标和伤害只认到期后的
  `combat.effect:applied`；
- 现有回放的 `shotsFired` 与渲染发射笔触继续消费 `rune.fired`，实际伤害、
  状态和落点表现消费 `combat.effect`。

## 5. 伤害真相源

- 每个目标按自己的 element/tag/shield 独立计算。
- 所有倍率在调用既有 `runeDamage` 前并入输入。
- 每个原子命中仅由 `runeDamage` 最终 `Math.round` 一次。
- 盾、HP 和治疗分账不二次取整。
- DoT 与 chain 的比例进入 `base` 后再调用 `runeDamage`，不得对已取整伤害二次乘算。
- 伤害、治疗、状态都只能从注入 config 读取；不得新增玩法裸数字。
- 为让监督者能做 event-only 断言，`CombatSimulation` 必须保留现有 private
  `applyDamage(...)` 方法作为全部 shield/HP 扣减的唯一落账入口；可以扩展参数和
  返回真实分账结果，也可委托内部纯函数，但不得改名、改成字段或绕开它直接写
  monster shield/HP。该稳定 seam 是验收接口，不是允许监督者规定其内部算法。

## 6. 状态共同规则

状态键：

```text
targetEntityId + sourceSlotIndex + effectOrigin + effectKey
```

- `effectOrigin` 至少区分 `native:<effects数组下标>` 与 `fusion:<recipeId>`；
  同一槽位的原生 slow 与冰 slow 不得互相吞掉；
- 同键重施刷新，不新增层数。
- 同一生命周期内刷新沿用原 `effectInstanceId`；不得先伪造取消再创建新 ID。
  slow/ice 可再次发同 ID 的 `applied` 事实，poison 刷新不重复发首次挂载
  `scheduled`，最终 `expired/cancelled` 仍使用该 ID。
- 不同来源记录分别存在。
- 所有 slow 的实际值取当前最强值，不相加、不相乘。
- 同 slot 毒重施更新 potency 与结束时间，但不推迟已经排好的下一跳。
- 不同 slot 的毒可独立叠加。
- 死亡或泄漏立即移除该实体全部状态。
- 分裂子怪不继承父怪状态。

## 7. 九类原生符效果

### 7.1 `bonus_vs_tag`

- 对 `monster.template.tags` 做精确字符串匹配。
- 命中标签时，将 `1 + bonusPct / 100` 并入该目标本次 `runeDamage` 输入。
- 不匹配时为 1。

### 7.2 `aoe`

- 以主目标命中时位置为圆心。
- 主目标固定包含并排第一。
- 其余目标按“距圆心 ASC、remainingDistance ASC、entityId ASC”排序。
- `maxTargets` 包含主目标；缺省表示不设上限。
- 每个目标独立计算完整伤害。
- 同一符同时具有 `aoe` 与 `slow` 时，slow 施加给该 native AOE 命中集。

### 7.3 `slow`

- 速度为 `baseSpeed * (1 - slowPct / 100)`。
- 命中后下一移动相位开始，持续精确 D 次移动。
- 同来源重击刷新；全部来源取最强 slow。

### 7.4 `core_heal`

- 独立被动，不依赖场上有怪或攻击冷却。
- 从 combat 第一步计时，在 N、2N、3N……步的周期治疗阶段触发。
- `actual = min(coreMaxHp * pctMaxHp / 100, coreMaxHp - coreHp)`。
- 满血仍推进计时，但实际治疗为 0。
- 多个回春符按 slot 顺序分别结算，共同受 max HP 钳制。
- core HP `<= 0` 时禁止治疗。

### 7.5 `pierce`

当前配置没有弹道宽度，本批不自创玩法参数，采用最小路径语义：

- 主目标第一。
- 只在主目标同一 `routeIndex`、仍在塔有效射程内的存活怪中选取。
- 其余按 `remainingDistance ASC, entityId ASC`。
- 总数最多 `targetCount`，包含主目标。
- 每个目标承受一次完整独立伤害。

真实几何直线宽度留作后续配置化增强，不夹带进 T7b。

### 7.6 `shield_damage_multiplier`

倍率只增强盾层，不能把增幅后的溢出直接灌进 HP：

```text
shieldDamage = min(currentShield, D * multiplier)
spentBaseBudget = shieldDamage / multiplier
hpDamage = max(0, D - spentBaseBudget)
```

无盾时 HP 承受普通 D。分账后不二次取整。

### 7.7 `multihit`

- 每段都是一份完整独立 `runeDamage`，不是把总伤拆份。
- 整轮只消耗一次冷却和一次画符增益，画符快照作用于每段。
- `splitTargets=true` 时先给冻结候选中的不同实体各一段。
- 还有余段时按稳定候选顺序循环给当前仍存活目标。
- 目标在前段死亡后，余段只能重选冻结候选中的存活目标；不得选中本轮新生成子怪。

### 7.8 `aura`

- 配置未单列 radius，明确复用该塔 `effectiveRangeUnits`。
- 每步移动前按怪物当前位置动态判圈；圈内本步受 slow，离圈下一步撤销。
- 阵眼 DEF 为 `baseDef * (1 + maxActiveCoreDefBonusPct / 100)`。
- 多个镇岳只取最高 DEF bonus，不叠加。
- 镇岳普通攻击保留。

“aura 复用 effectiveRangeUnits”是本版本经用户授权后锁定的固定解释，不是施工者
自行兜底；未来若要独立光环半径，必须新增配置字段并另开版本。

### 7.9 `delayed_aoe`

- 替代该发即时单体伤害，不额外白送一发。
- 发射时锁定主目标移动后的地面位置和攻击上下文。
- 冷却与画符在发射时消耗。
- 到期步怪先移动/漏怪，再以固定落点检查当前存活怪。
- 原目标死亡、泄漏或离开不取消；后来进入落点的怪可命中。
- 全部目标按“距落点 ASC、remainingDistance ASC、entityId ASC”独立承受完整伤害。

“delayed_aoe 替代即时伤害、固定落点”同样是本版本锁定规则；未来跟踪弹或
“即时单体+延迟爆炸”必须新增显式配置，不得在本批暗改。

若该符已经融合，`delayed_aoe` 统管整次攻击的实际 impact：

- launch 只发 `rune.fired` 与 `combat.effect:scheduled`，不触发融合伤害/状态；
- impact 时先冻结落点内 native delayed 目标；
- 雷从 impact 时排序第一的实际目标开始连锁；
- 冰在 impact 时扩展范围并施加 slow；
- 毒只给 impact 的唯一直接命中且仍存活目标挂 DoT；
- impact 没有任何目标时，融合 overlay 也不触发。
- delayed 的融合候选实体在 impact 瞬间按当前存活怪重新冻结，因此可以包含 launch
  之后生成的怪；塔位置、有效射程和所有伤害参数仍使用 launch 快照。雷链从 impact
  主目标出发，只在该快照射程内的 impact 候选中逐跳。
- impact 即使没有目标，native `delayed_aoe` 仍发出一次 `applied`，其
  `targetEntityIds/results` 为空，用同一 `effectInstanceId` 闭合 scheduled
  生命周期；不得静默丢失或在后续 step 重复取消。

## 8. 融合效果

融合继续使用 T7 已锁定的融合克制替代普通五行克制；雷对 water/earth 的
192/84 锚点不得改变。

### 8.1 雷 `thunder`

- `chainTargets` 是总目标数，包含主目标。
- 首目标为 100%，第 j 个目标倍率为 `(1 - jumpDecay)^j`。
- 当前值形成 100% / 80% / 64% / 51.2%，不是线性 100/80/60/40。
- 候选限于发射瞬间塔的 `effectiveRangeUnits` 内。
- 每一跳从上一目标选择欧氏距离最近的未选存活怪，平局依次按
  `remainingDistance ASC, entityId ASC`。
- 每个目标按自身 element 重新计算融合克制。
- chain path 可以经过已在 native hit plan 中的目标，但该目标不重复吃普通直接伤害。
- 已被 native hit plan 命中的 chain 节点仍占用 `chainTargets` 名额、推进衰减指数，
  且下一跳继续从该节点寻找；只抑制重复伤害，不抹掉链路与视觉。
- 不触发新的 native effects。

### 8.2 冰 `ice`

- 以主目标发射时位置为圆心，边界包含。
- 范围内每个唯一目标承受一次完整融合伤害。
- 同时施加 `slowRatio`，速度为 `baseSpeed * (1 - slowRatio)`。
- slow 从下一移动相位开始，持续精确 D 次移动。
- 与 native AOE 取并集去重；与 native slow 一起按最强值生效。

### 8.3 毒 `poison`

- 直接命中保持 T7 融合伤害。
- 对本次 hit plan 中每个唯一、直接伤害后仍存活目标挂一次 DoT；multihit
  不重复叠同来源毒。
- 每跳伤害：

```text
runeDamage({
  base: fireTimeAttackBase * damagePerSecondSkillAttackRatio,
  qualityMul: fireTimeQuality,
  xiangshengMul: fireTimeXiangsheng,
  kezhiMul: targetFusionKezhi,
  drawBonus: fireTimeDrawBonus
})
```

- 当前 6 秒配置在 S+30/60/90/120/150/180 共 6 跳。
- 跳伤在怪移动/漏怪之后结算，保持 T7 宏观顺序。
- 每跳照常先盾后 HP，但不递归触发 native shield bonus、tag bonus 或其他 on-hit。
- 同 slot 重施更新 potency/expiry、不推迟 next tick；不同 slot 可独立叠加。
- 死亡/泄漏停止，分裂子怪不继承。

## 9. 确定性事件

- `attackId` 每局从 1 单调递增。
- `effectInstanceId` 使用确定性字符串，禁止随机与时间戳。
- 新事件统一为 `combat.effect`，阶段：
  `scheduled | applied | expired | cancelled`。
- 至少携带：simulationStep、attackId、effectInstanceId、sourceSlotIndex、
  sourceRuneId、effectKind、targetEntityIds、anchor、results。
- `results` 记录真实 shieldDamage、hpDamage、slowPct、heal 等已结算结果。
- 旧 `rune.fired` 仍先发且每次开火恰一次。
- EventBus 订阅器不得反向影响模拟。
- `delayed_aoe` 在 launch 发 `scheduled`、impact 发 `applied`；二者沿用同一 ID。
- slow/aura/ice 状态建立时发 `applied`，到期发 `expired`；取消发 `cancelled`。
- poison 挂载时发 `scheduled`，每个真实 tick 发一次 `applied`，最终到期发
  `expired`；同一来源生命周期沿用同一 ID，不把挂载本身计作伤害 `applied`。

## 10. 视觉

- gameplay 不依赖 Babylon。
- `combatEffects.ts` 只订阅已结算事件。
- 色彩复用 `visual.palette.elements/fusedElements/ink`。
- 数量、线宽、寿命、透明度、抬升高度进入 `visual.scene.combat.effects`。
- 本批视觉字段与初值固定为：

```json
{
  "strokeWidthCanvasUnits": 5,
  "ringWidthCanvasUnits": 8,
  "liftCanvasUnits": 56,
  "burstLifetimeSeconds": 0.5,
  "statusPulseSeconds": 0.8,
  "opacity": 0.72,
  "segments": 24
}
```

- AOE/冰/延迟：墨晕圆环；雷/穿透：折线或笔锋；毒：黯绿墨点；slow/aura：
  地面晕染；multihit：多笔斩线；破盾：墨片崩裂。
- 每个效果节点 metadata 携 `effectInstanceId`，到期必须 dispose。

## 11. 空场、SETTLE 与取消

- `isFieldCleared()` 的 T7 定义保持不变：已登记波全部生成完且场上无活怪。
- 在一个 step 的清理相位，如果所有已登记波均生成完且无活怪，Simulation 必须在
  返回前同步取消全部 pending delayed/DoT/status，发出一次 `cancelled/expired`，
  让渲染按 effect ID 清理；随后现有 `isFieldCleared()` 才返回 true。
- pending 任务不进入 `isFieldCleared()` 条件，因此不会为了空爆炸拖延 SETTLE。
- 若仍有未来 spawn，地面 delayed 任务保留，到期可命中后来生成的怪。
- SETTLE 后不得再需要额外 step 才能完成清理。

## 12. 配置失败快

现有 rune/fusion schema 尚未完整表达整数性和融合字段判别，本批在
`effectEngine` 初始化时补充运行时断言：

- `maxTargets/targetCount/hitCount/chainTargets` 必须是正整数；
- `slowPct` 必须在 `[0,100)`；`bonusPct/coreDefBonusPct` 必须是有限非负数；
  `pctMaxHp` 必须在 `(0,100]`；
- `slowRatio/jumpDecay/damagePerSecondSkillAttackRatio` 必须在 `(0,1)`；
- radius/duration/delay/interval 必须是有限正数；
- `shield_damage_multiplier.multiplier` 必须是有限正数，`splitTargets` 必须是 boolean；
- 雷、冰、毒缺少任一锁定字段或出现错误类型立即 throw；
- 禁止 floor、round、默认值或静默忽略坏配置。

这是本版固定契约，不代表允许施工者修改 `runes.json/fusion.json` 或其 schema。

## 13. 停止条件

立即停止：

- 需要七路径以外的业务文件；
- 需要修改玩法配置、公式或旧 T7 尺子；
- 基线不匹配；
- 监督资产被施工者修改；
- 发现本书无法裁定的新玩法语义；
- 需要根据回放调数。

实现错误走返工单；标准错误新增 append-only errata。
