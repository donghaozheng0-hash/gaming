# MAP-RUNTIME-FOUNDATION-01 监督手册

状态：`SPEC_LOCKED`

## 验收顺序

1. **锁定核验**：用户已于 2026-09-02 批准本批 A-only 范围。生成 supervisor 提交 `S`；其唯一父提交必须是 `dc6de99f07b38413ce485e12e2b8324d39d69cc7`。`S` 形成前不得产生 engineer tree。
2. **边界先行**：从可信 `S` 读取 contract/manifest，核验 `S → I` 为单亲直连；逐一检查提交、净 diff、HEAD、index、工作区、untracked、ignored、rename/copy/delete、mode 与 symlink。监督路径零变化、工程路径严格等于八条白名单，否则立即 `FAIL`。
3. **反消极施工**：逐条核对八路径的必要性。`MapGenerationSpec` 必须经 controller 的纯派生函数被 runtime、assembly、generator 实际接通，且旧 `InfiniteBattleSpec` 对象形状不变；schema、tombstone、七域与 envelope 都要被 generator 消费，不接受仅声明类型、只加配置或死字段。
4. **配置/ID 门**：正向验证一个活跃地图族、一级阻隔、identity/none/none；负向验证不支持版本、空/同 kind 重复/未知 ID、活跃与退役重叠、退役复用、旧 ID 语义漂移、三路普通图及未授权 Boss/层规则均失败快而响。唯一 tombstone registry 必须是 `maps.json`，记录必须为 `{ kind, id }`；另证明某 kind 的退役记录不会误伤另一 kind 的同名本地 ID。
5. **兼容/隔离门**：固定 seed `1/2/8` 比较 v1 projection 的五个旧字段；固定 seed 重复运行 v2；对七个域逐一按锁定 salt 计算预期选择并执行候选扰动。以 TypeScript AST 核验 `generateMap(opts)` 第一条语句只有一个精确 `opts.mapGeneration?.mapGenVersion === 2` 分支并直返 `generateMapV2`；七个 RNG 与九个选择结果均为函数体顶层 `const` 活绑定且不可再赋值/更新；`generateMapV2` 只有末尾一个 return，拓扑只消费 `pathTopologyRng`、开格数/选格/赋元素只消费 `slotRng`、最终对象直接消费这些选择结果，且 v2 内无 shared `createRng`。另确认 `createRng` 对非地图消费者未漂移。
6. **真实运行链**：通过 `InfiniteRunController.beginBattle()` 取得旧形状的 `InfiniteBattleSpec`，由 `deriveMapGenerationSpec` 生成 v2 请求，再经 `InfiniteGameRuntime` 和 `assembleBattle` 到 `MapGenerator` 观察同一明确规格与生成身份；另以 legacy/envelope 的 seed 与 pool ID 冲突负例证明装配不会生成“两套规格”。不得只用 unit helper、renderer 猜测或测试专用开关证明接通。
7. **不变量复核**：三模板、路径点、候选格、普通 `2–3` 格、双入口 `3` 格、最多两路保持原义；R3 `2 → 1.25`、`3 → 1` 保持基线。`infinite.json`、战斗、平衡、波次、渲染/UI 与 B 范围零改动。
8. **fresh gate**：在干净 detached candidate 安装锁定依赖，依次运行 boundary、配置/协议负向门、兼容/隔离门、既有全量测试、TypeScript 与 production build。长命令与浏览器 preview 必须使用可中断的异步子进程；`SIGINT/SIGTERM` 先终止活动命令或 preview 进程组并等待关闭，再按 browser→candidate→temporary root 顺序完成其余清理，且不得写普通 FAIL 或遗留半套 PASS。任何失败、wrapper 吞错或候选树脏污均整批失败。
9. **人工复核与报告**：人工检查没有把未来背景/renderer 消硬编码、第二地图族或数值决策夹带进 A；报告只陈述实际通过的运行时事实。A 没有新增视觉交付，不以截图代替协议证据，也不宣称微信/发布通过。
10. **用户发布闸门**：向用户展示边界、八路径、正负向门、兼容结果、剩余 B 风险。用户未批准前，禁止 push、PR、merge、tag、release 或改 `main`。

## 防假完成

- 只加 `mapGenVersion` 字段、但运行链仍不传递或 generator 不消费：`FAIL`。
- v2 改变旧 projection、或把新增字段排除后才“看似兼容”：`FAIL`。
- 用一个 shared RNG 顺序抽取冒充七域、或加一个候选导致无关域漂移：`FAIL`。
- 在代码、gate 与配置维护多份 tombstone 列表：`FAIL`。
- 以旧“6 格”文本、硬编码默认或测试 fixture 覆盖当前 `2–3/3` 规则：`FAIL`。
- 趁机改 R3、`infinite.json`、战斗、视觉或 renderer：`FAIL`。
- 施工者自报、只跑 happy path、弱化监督测试、改监督文件或篡改证据：`FAIL`。

监督者不能替施工者修业务代码。若 gate 或合同需要更改，必须新增可追溯勘误并再次获得用户批准。
