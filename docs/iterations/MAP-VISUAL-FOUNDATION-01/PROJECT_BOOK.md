# MAP-VISUAL-FOUNDATION-01 项目规划

状态：`DIRECTION_LOCKED / A_READY_FOR_ENGINEERING`
用户批准：`2026-09-02`
source：`dc6de99f07b38413ce485e12e2b8324d39d69cc7`

## 目标

用一个产品里程碑完成两段连续工作：先把无限地图的版本化生成底座写入真实运行链，再让“云山符境”背景消费该底座。A、B 分别使用唯一 machine taskId、独立监督链、contract、manifest、gate、工程提交和验收结论；解决先做背景会继续扩大硬编码、后做地图又返工的问题。

整体 A→B 方向已获用户批准；只有 A 批 `MAP-RUNTIME-FOUNDATION-01` 的 contract、manifest、红线、派工和机器 gate 在本提交中锁定。B 批仍须在 A 验收后独立签发，不能提前施工。

## 阶段顺序

### A · MAP-RUNTIME-FOUNDATION-01

先完成非玩法地图底座：

- 显式引入 `mapGenVersion`，保留旧版本生成协议和旧 seed 回放能力。
- 隔离地图族、路径、阻隔、镜像/旋转、格位、五行地脉、特殊层七个 RNG 域；新增或调整某一域候选时，其他域结果不得漂移。
- 生成结果至少携带稳定的 `mapFamilyId`、`obstacleLayoutId`、`transformId`；本批尚未启用的地脉和特殊层必须以明确的无效果身份表达，禁止静默默认。
- 从 `InfiniteBattleSpec` 经 `InfiniteGameRuntime`、`assembleBattle` 到 `MapGenerator` 显式传递地图生成规格，禁止渲染器反向猜测地图身份。
- 保留 legacy `chapter1_maps`、现有三拓扑及 seed `1/2/8` 的历史结果；旧 ID 只能兼容或退役，不能直接改名或复用。
- 当前只启用一个地图族、一级纯视觉阻隔和 identity 变体；不在本阶段增加玩法难度。

### B · CLOUD-BACKGROUND-UI-01

A 的底座验收通过后，连续完成第一套背景构图：

- “云山符境”升级为全视口宣纸、远中近山、雾与留白、战场台面边缘、入口门和终点标识。
- 入口、终点和背景布局读取真实地图、路线端点、`mapFamilyId` 与 `obstacleLayoutId`，不得以一张全屏图片或固定路径冒充地图系统。
- 背景视觉权重必须低于路线、怪物、阵眼和开放符位；手机性能不足时先降背景细节。
- 保持 `straight_pressure`、`zigzag_path`、`dual_entry_merge` 三拓扑和桌面、手机竖屏、手机横屏、旋转恢复完整可玩。
- 顶部两块常驻信息牌沿用已验收样式，只复验合计 `≤10% viewport` 与不遮挡战场；本阶段不重绘 HUD，符卡、画符、灵机、登录与首页均不在范围内。

## 本次新增的三个必补点

### 1 · 把地图宪法写入机器合同

下一监督包不能只在文字中描述地图规则。contract、manifest 与 gate 必须共同机器锁定：

- `mapGenVersion` 必填且受支持版本集合明确。
- 七个 RNG 域名称、派生方式和互不扰动契约精确固定。
- 稳定 ID 在各自命名空间内不得复用，未知、同 kind 重复、退役后复用必须失败快而响。
- 正式监督包必须指定唯一的退役 ID registry/tombstone 真相源并使用 `{ kind, id }` 记录，禁止在 gate 与业务配置中维护两份列表。
- 普通层最多两条活动路线；超过两条必须新增产品批准记录。
- Boss 层最多一个主要规则扭曲且必须有 PREP 可见声明；本批仍不得启用该规则。
- 现有三拓扑、普通局 2–3 格、双入口固定 3 格、同 seed 复现和旧版本回放均由测试直接证明。

验收不接受“文档写了”作为通过依据；上述规则必须有正向、负向和跨域扰动测试。

### 2 · 消除渲染器里的地图族硬编码

当前 `inkBattlefield.ts` 直接写入 `cloud-mountain-talisman-realm`，下阶段必须改为：

- 地图身份由配置和生成结果产生，沿真实运行链传到 renderer。
- renderer 只按 `mapFamilyId`、`obstacleLayoutId` 等输入选择视觉描述，不自行发明身份。
- 未知地图族或布局 ID 直接报错，禁止回退到云山符境掩盖配置错误。
- 地图几何继续只来自 `maps.json`；视觉 token 继续只来自 `visual.json`；深度政策只属于 `infinite.json`。

### 3 · 锁清旧“开放 6 格”历史文本的权威级别

不回改旧总设计和历史记录，而在下一 brief、contract 与验收说明中明确追加优先级：

- 当前权威规则是普通局随机开放 `2–3` 格。
- `dual_entry_merge` 固定开放 `3` 格。
- 旧总设计中的“开放 6 格”只保留为历史输入，不构成施工授权、默认值或验收依据。
- 施工者和续写 AI 的必读顺序必须先读取 `PROJECT_BRAIN`、`DESIGN_RULINGS`、当前 contract/manifest，再读取旧总设计作背景参考。
- gate 必须证明运行时读取当前配置和模板 override，不能通过旧文案或代码常量恢复为 6 格。

## 本迭代明确不做

- 不新增第二个地图族内容，不以同图换色冒充地图族。
- 不启用镜像/旋转、阵眼变体、二级静态玩法地形、三级地脉或四级 Boss 机关。
- 不新增或变更地图族解锁层、地图权重、地脉倍率、变体频率或新的地图相关补偿数值；既有 R3 `2→1.25 / 3→1` 是冻结运行时基线，不在本版本重审或改动。
- 不修改怪物、波次、战斗公式、掉落、疲劳、无限成长曲线或路径坐标。
- 不重做符卡、画符、灵机、怪物正式资产、技能特效、登录或首页 UI。
- 不把浏览器证据表述为微信开发者工具或真机通过。
- 不修改 `infinite.lootCompensation.byOpenSlotCount`、`CombatSimulation` 的 R3 读取链、balance-core／balance-sim 或债 #4/#6 状态。

## 验收骨架

阶段 A 与阶段 B 分别使用唯一 machine taskId、独立 supervisor 提交链、contract、manifest、gate、工程提交、精确路径白名单和验收结论；A 未通过不得签发或进入 B。

阶段 A 至少证明：

- v1 compatibility projection 对 seed `1/2/8` 的旧可观察字段逐字段深等；允许 v2 envelope 新增身份字段，但不得把新字段伪装成 v1 旧 payload。
- v2 单独证明 `mapFamilyId`、`obstacleLayoutId`、`transformId` 和七域契约完整，且能明确选择 v1 回放协议。
- 七域固定 seed 可复现；向单一域增加候选只影响该域。
- 退役 ID 被复用、旧 ID 发生语义漂移、未知 ID、重复 ID、非法版本、超过两路和未批准 Boss 规则均失败快而响；合法 legacy ID 必须继续兼容。
- 三拓扑、2–3 格与双入口 3 格零退化；前序 `138/138` 全绿。

阶段 B 至少证明：

- production build 的背景身份来自阶段 A 的生成结果，代码中不存在云山地图族硬编码。
- 三 seed、三拓扑、桌面/竖屏/横屏/旋转恢复均完整显示入口、路线、阵眼、开放符位和一级阻隔。
- 背景层次符合已批准参考方向且不遮挡战斗主体；WebGL2、console/page/request/HTTP 零错误。
- 结论最高仍为 `MOBILE_BROWSER_PREVALIDATED`。

## 监督边界

- 本文件属于锁定 supervisor 规划，施工者永远只读。
- 用户批准前不得创建工程树、不得写业务代码、不得提交、push、PR、merge 或 tag。
- 用户批准整体方向后，范围内轻微实现优化可直接施工并逐项披露；凡扩展玩法、数值、路径、地图族或验收尺子，必须停工重新批准。
