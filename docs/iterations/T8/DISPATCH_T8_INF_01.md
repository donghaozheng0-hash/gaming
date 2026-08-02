# T8-INF-01 工程派工

## 身份与起点

- 角色：`engineer`
- 任务：`T8-INF-01`
- 起点：用户批准后的 T8 supervisor `S`
- 分支不得为 `main/master`

## 唯一可写路径

1. `src/main.ts`
2. `src/app/InfiniteGameRuntime.ts`
3. `src/app/LocalInfiniteProgressStore.ts`
4. `src/game/infinite/InfiniteRunController.ts`
5. `src/game/battle/combat/assembleBattle.ts`
6. `src/game/battle/combat/CombatSimulation.ts`
7. `src/ui/InfiniteRunUI.ts`

除以上七项外全部只读；新增第八项必须停工。

## 施工顺序

1. 先实现纯 `InfiniteRunController` 与严格本地存档。
2. 再给战斗装配增加 `levelId/poolId/playerPower` 可选兼容接缝。
3. 实现 `InfiniteGameRuntime` 的单会话所有权和换层清理。
4. 最后接最小无限 UI 与 `main.ts`；保留 debug/styleboard 的现有 dev 守门。

## 必须证明

- 深度公式、seed、胜负推进、重复结算、存档损坏、玩家/敌方战力解耦均由锁定 T8 gate 证明。
- seed 8、三格单路、固定测试编队的真实战斗可胜利并生成第 2 层 spec。
- 浏览器必须显示无限主流程并能点击进入真实 T7 战场；不得出现 `1-x` 主线文案。

## 禁止

- 修改监督线、配置、公式、旧 gate、T7/T7b 规则或依赖。
- 使用 `as any`、`@ts-ignore`、随机墙钟、skip/todo/only。
- 实现副本、疲劳、登录、正式主界面或顺手调数。
- stash/reset/clean/rebase/amend/merge/force push；不得推送。

## 交付

形成一个或多个单亲、非空提交，工作树与 ignored 文件均干净。向监督者提供 HEAD、文件清单和已运行自检；自报不等于验收。
