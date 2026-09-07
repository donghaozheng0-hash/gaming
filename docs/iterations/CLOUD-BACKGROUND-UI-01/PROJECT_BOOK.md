# CLOUD-BACKGROUND-UI-01 · 云山背景接入项目书

当前状态：`SPEC_LOCKED`。角色：监督者。锁定日期：2026-09-07。

锁定追加记录：完整包经用户“开始吧”批准，随 S 生效。下文此前的“待锁/拟定”保留为方案形成历史；当前工程路径、170项选集、预算与验收矩阵以锁定 contract/manifest 为准。开发同步提供手机尺寸浏览器预览，不冒充微信运行验收。

用户的“ok”批准继续完善 B 方案及监督继任，不是完整监督包锁定，也不是素材/业务施工授权。正式 S 必须另经用户批准；本文是待审工程契约草案。

## 1. 交付边界

本批把第一地图族做成“宣纸上的云山战场”：全屏纸纹、远中近景、轻雾、台面边缘，以及与真实路线联动的入口门和终点标识。四张独立灰阶/透明 PNG 与程序化真实战场组合，不烘焙路线、怪物、阵眼、符位、UI 或文字。

视觉先背景、再逐批完善其余游戏内 UI；怪物等不是永久排除。当前不抢做登录壳、符卡、怪物、技能特效，不承诺整套无限地图都已完成。复用既有纸色、水墨层次和留白，战斗可读性优先，顶部双牌面积合计不超过视口 10%。

source：`0315713fe41f76db2575e1ac45aa77781070cf1b`。A 已完成的 v1/v2、七域 RNG、稳定 ID、真实 runtime 接线保持不变；B 只补实际视觉消费和背景资源生命周期。

## 2. 数据契约（待锁）

新增 `visual.scene.mapBackground`，现有 visual 其他字段按 source 值冻结；不复制 maps 的解锁、权重、路线坐标和数值政策。

| 字段 | 契约 |
| --- | --- |
| `profiles` | 按 mapFamilyId 精确索引；当前只有 `cloud-mountain-talisman-realm`。 |
| `obstacleLayouts` | 按 obstacleLayoutId 精确索引；当前只有 `level-1-visual`。布局是视觉装饰，`gameplayEffect` 必须为 false。 |
| `legacyVisualBindings` | 每个活跃 poolId 显式指定 mapFamilyId、obstacleLayoutId；v1 唯一兼容入口。 |

每个 profile 的 `layers` 有且仅有 `paper`、`far`、`mid`、`near` 四层；另有 `markers` 和 `platformEdge` 两个配置块。各层记录固定 `assetKey`、`tint`、`opacity`、`centerRatio`（x/y）、`sizeRatio`（width/height）；所有数值有限，opacity 在 [0,1]，sizeRatio 严格大于 0。纸层覆盖全视口，不代替有限尺寸的 `paper` 棋盘。层顺序固定；不增动态粒子、相机漫游或时间驱动视差。

每个 obstacle layout 只有 `gameplayEffect` 与 `clusters`；cluster 为 `{xRatio,zRatio,scale}`，坐标相对棋盘中心，比例有限、scale > 0，限制在外围。入口/终点尺寸与台面边缘参数由视觉配置提供，不以装饰数据修改地图几何。数值区间、纹理尺寸和节点预算现已写入 contract，不能由工程验收时临时放宽。

schema 必须逐层拒绝未知键、缺字段、错误类型、NaN/Infinity、非法范围和重复/缺失资产键。ConfigService 交叉核对 maps 活跃族、布局、pool 与视觉登记，无 renderer 反向依赖；原配置深冻结保持。

## 3. 解析与真实消费

`src/render/mapVisualSpec.ts` 导出纯函数 `resolveMapVisualSpec(config, map): ResolvedMapVisualSpec`。结果至少包含 `mapGenVersion`、`mapFamilyId`、`obstacleLayoutId`、实际选择的 `profile` 与 `obstacleLayout`。

- map 没有 generation 才走 v1 显式绑定，不增加/改写 payload。
- generation 存在时严格校验七字段、v2 版本、拓扑与 template 一致、当前 identity/none/none 以及登记身份。null、残缺、未知身份均抛错，不能当成 v1。
- `createBattleScene` 在任何 Scene/纹理/材质分配之前创建 `const visualSpec = resolveMapVisualSpec(config, map)`；将同一结果传给 `createInkBattlefield(scene, {config,map,visualSpec})`，背景也消费同一结果。
- renderer 不写死族 ID；`paper.metadata.visualFamily` 来自 `visualSpec.mapFamilyId`，实际层颜色/透明度/位置和阻隔位置也来自所选记录。仅改 metadata 不算完成。
- 路线、阵眼和符位继续读取真实 map；入口门逐条读取路线首点和首段切线，终点按实际末点去重。不得用 seed/template 分支硬写端点。

## 4. 加载与生命周期

导出 `preloadCloudBackgroundAssets(engine, config, {signal})`，返回可幂等 `dispose()` 的 engine-owned texture lease。预锁探针已验证此所有权和取消顺序可行。

Runtime 先在 transitioning 状态 await 四纹理逐项显式成功，再清理旧场景、调用 controller.beginBattle 和原装配链。失败/取消发生在 beginBattle 前：不改 phase、activeBattleId、存档或资源，不伪造败局；沿用现有 UI 异步错误恢复。

同一 engine 的 Scene Texture 复用已就绪 InternalTexture；Scene 获得持有权后释放 lease，不应重新请求 PNG。Scene/Runtime 销毁取消加载，晚到回调不能创建节点或复活纹理。构建场景其他错误仍须清理已分配资源；不以新增 controller 接口掩盖流程错误。

NullEngine 只用于结构测试，不证明真实 PNG 解码。必须在 production build 真实 WebGL2 浏览器验证加载成功、HTTP/解码失败、取消、缓存接力、dispose，不能仅依赖 whenReadyAsync/isReadyOrNotBlocking 或引擎 fallback。

## 5. 工程精确路径

沿用 [方案 §4](PROPOSAL.md)：共 12 条，6 修改 + 6 新增。只有完整包批准并提交 S 后才生效。失败处理若需要第十三条，先说明并重新批准；不得修改 controller/UI/存档层。

## 6. 验收矩阵

1. 角色边界：P→S 纯监督；S→I 单工程提交、精确 12 路径，无旧历史/测试/工具修改。
2. 原 A 20 项在固定 A source 单列。继任 20 项保留前 19 和真实 runtime 六断言，只替换 A 阶段视觉冻结；先红后绿并做缺陷注入自证。
3. B 机器门按 12 个主题覆盖 schema、跨表、v2、v1、坏 envelope、清理、端点、配置扰动、地图扰动、非玩法、resize、反复销毁；每个主题包含必要负例，不以数量代替覆盖。
4. 当前回归计划为 138 前序 + 20 继任 + B 实际锁定条数；现拟 B 12，总 170。默认 npm test 与工程门使用同一显式选集，不伪称原 A 158 在 B 原样全绿。
5. 三 seed（1/2/8）分别桌面→竖屏→横屏→竖屏恢复，12 张 PREP；再加桌面/竖屏两张真实 COMBAT 与 15–30 秒实战录像。
6. 独立监督诊断验证每层真实像素贡献、配置/地图扰动、非法身份零泄漏、实际纹理成功/失败/取消。正常 production 用户路径零未预期 console/page/request/HTTP 错误。
7. 同方法 source/B 性能对照、重复重开/换层清理、L4 正确性/范围反作弊/画面可读性独立复核。

结论最高 `MOBILE_BROWSER_PREVALIDATED`；微信 DevTools、低端真机仍是独立发布门。锁定不等于验收，验收不等于推送授权。

## 7. 当前未完成项

资源/API诊断、source 性能基线与源版浏览器观察器已实测；完整监督路径、门禁和预算已形成待审包。正式B实现与素材尚未开始，相关工程/浏览器门须在I上转绿。审阅入口见 [LOCK_REVIEW.md](LOCK_REVIEW.md)，用户批准后提交S并派工。
