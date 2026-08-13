# BATTLE-VISUAL-MVP-01 开工监督报告

状态：`SPEC_LOCKED / READY_FOR_ENGINEERING`

## 已确认事实

- 唯一 source 为已推送 UI-MVP-01 release `d772c1c8532638ff8e313c7044aa9ead398f3af6`；当前文档不表示已施工或已验收。
- 当前 production：宣纸为纯色 Ground、路线为黑色 Tube、符位为彩色圆柱、阵眼为 Torus/Sphere、八怪共用球体换色；真实位图/模型/纹理资产目录为空。
- T7.0 已锁定八怪解剖规格并有程序化 styleboard，但 production renderer 尚未采用。
- T8 已锁定手机完整战场和三种路径；`render.gate` 要求 production scene NullEngine-safe，故本批禁 DOM/`DynamicTexture`。
- 当前无限波次自然覆盖五类怪，其余 split/elite/boss 不可通过改波次摆拍；必须由监督者临时 harness 调同一 production factory 补图鉴证据。
- `visual.json` 中仍有描述性而非可解析颜色；新 renderer 必须读取新增的专用可解析 token，或在既有字段被正式迁移时同步严格校验，绝不能把描述词直接交给 Babylon 或静默兜底。

## 用户锁定裁定

- 首批可交付一张“云山符境”和一条主展示路径，但不能把一套地图、一条路线或一套阻隔锁成最终架构。
- 长期地图以“地图族 × 路径拓扑 × 阻隔布局 × 五行地脉 × 特殊层规则”正交组合；四级阻隔、版本化 `mapGenVersion`、独立 RNG 域、复杂度上限和模拟后锁数值均已写入地图方向。
- 本批只实现一级纯视觉阻隔；不做多地图调度、地脉、机关、深度进阶或数值。
- 顶部左右常驻信息牌须紧凑，合计不超过 viewport `10%`，不得分散战斗注意力。

## 派工边界

- taskId：`BATTLE-VISUAL-MVP-01`。
- 工程 exact allowlist：11 路径；四个新渲染模块加七个现有接线/配置/CSS 路径。
- 所有玩法、地图/无限配置、战斗效果、framing、UI TypeScript、壳层、依赖与资产均禁止修改。
- 证据目标：增量 `14/14`、既有 `124/124`、全量 `138/138` 和 production build 的 14 张主图（12 张 actual-game + 2 张明确标记的 production-renderer harness）；另以 seed `1/2/8` 的 production framing proof 覆盖三拓扑与四段 resize。仅可得出 `MOBILE_BROWSER_PREVALIDATED`。

## 派工前状态

- [x] 用户批准视觉纵切片与长期地图宪法。
- [x] 目标、非目标、22 条红线、工程派工和监督验收顺序已锁定。
- [x] 监督 contract/manifest/gate 与本七份文档完成首轮交叉校验；锁定提交前仍须通过独立终审。
- [x] source 负向增量门精确 `14/14` 失败；既有回归 `124/124` 与 balance/isolation/config/TypeScript/build 全绿。
- [ ] 唯一 supervisor 提交 `S` 建立并确认 clean。
- [ ] 从 S 建立独立 engineer worktree 后才可施工。

发布仍未授权：禁止 push、PR、merge、tag 或修改 `main`。

## 监督勘误 E1（浏览器只读探针打包）

- 已锁定监督提交：`ce1edf6dcfb1f8efa9155c9113a1a669a9f52626`。
- 首次浏览器运行已证明硬件 WebGL2、实际画面非空及顶部双牌面积 `2.38%`，随后因 production build 未执行监督者只读探针而按红线失败；没有生成 PASS 报告或发布截图。
- 根因：Vite 的 HTML 转换在默认阶段注入 observer 模块，构建产物保留 `/battle-visual-mvp-01-observer.ts` 源码 URL，preview 不会编译该临时源码，因此探针缺失。
- E1 仅把同一 supervisor-owned observer 改为 `transformIndexHtml.order = pre`，使其与 production 主入口一起打包；目标、11 路径 allowlist、14/124/138、14 图矩阵、像素/几何阈值、玩法与平台边界均不变。
- E1 必须是 S 的单亲直接子提交，且 `source→S→E1` 路径上恰有两个监督提交；E1 只修改 manifest、本报告、browser evidence、boundary 四个监督文件。工程须从 E1 重新形成直接子提交，旧 I 仅保留为失败尝试历史，不得改写。

## 监督勘误 E2（八怪图鉴构图）

- 已锁定 E1：`622526259a41c26e3b1f8232861baab9ffb2b43a`。
- E1 后的正式浏览器运行已推进至首张 production-factory harness；`harness-monster-atlas-8.png` 的 4×2 八怪排布因监督相机过远，仅得到 `3292/4608` 个有效前景像素、纵向展开 `16.11%/20%`，因此按原尺失败。成功清理后没有发布 PASS 报告或 14 图证据。
- E2 只把 supervisor-owned 八怪图鉴相机半径从 `28` 收近至 `21`，让既有 4×2 排布可读；像素门、展开度、八怪 factory/解剖/唯一剪影要求、14 图矩阵与全部业务边界均不变，禁止通过降低阈值放行。
- E2 必须是 E1 的单亲直接子提交，且 `source→S→E1→E2` 路径上恰有三个监督提交；E2 只修改 manifest、本报告、browser evidence、boundary 四个监督文件。工程须从 E2 重新形成直接子提交，旧 I/I1 均保留为失败尝试历史，不得改写。

## 监督勘误 E3（framing 初始化与逐视口新帧）

- 已锁定 E2：`e22ac1e2f5bd269253f70fba4ea21451e80ffbdf`。
- E2 后的正式浏览器运行已完成主图与 production harness 捕获，随后在 seed `1` 的独立 framing 四段 resize 检查失败：前三段在 evidence 模块初始化前读到空 proof，第四段才读到 `complete=true` 但 `ready=false/renderSerial=2`；浏览器错误数组为空。成功清理后没有发布 PASS 报告或 14 图证据。
- 根因：监督脚本把 `domcontentloaded + page rAF` 错当成 Babylon production 模块及 render loop 已 ready，且未把每次 viewport 采样绑定到该尺寸后的新 render serial。
- E3 只增加两道等待：序列开始前必须等 supervisor proof `ready=true`；每个 viewport 必须等尺寸匹配、`complete=true` 且至少产生锁定的 `3` 个新 render serial，再执行合成稳定帧后读取。地图节点、8px、三 seed、四段 resize、像素/几何阈值与全部业务边界均不变。
- E3 必须是 E2 的单亲直接子提交，且 `source→S→E1→E2→E3` 路径上恰有四个监督提交；E3 只修改 manifest、本报告、browser evidence、boundary 四个监督文件。工程须从 E3 重新形成直接子提交，旧 I/I1/I2 均保留为失败尝试历史，不得改写。

## 监督勘误 E4（五行 glyph 像素比较器）

- 已锁定 E3：`06cfce5f8991ca93392ad4372474016b7b16b448`。
- E3 后的正式浏览器运行已完成真实旅程、八怪图鉴与 framing，最后在同一张“五行+阵眼”PNG 的五行两两像素比较失败。五格均可见，五种 production glyph/metadata 齐全，阵眼三态两两通过；但旧比较器以纸色为背景建立二值 mask，金色底与纸色最大通道差仅 `10<16`，其余四色底均 `>16`，导致金格只统计墨线而其余四色的实心底全部置 `1`，内部 glyph 被吞没。木/水/火/土 `maskHash` 完全相同并不证明 glyph 相同，金与四色的差异也只是底色亮度假阳性。
- E4 不改 production 业务实现，也不新增外框来迁就错误尺子。单格可见性继续使用原纸色差门；元素两两比较在同一张最终 PNG 中改用同一 production renderer 报告的墨色作为 mask，最大逐通道距离锁为 `32`，每格墨形沿用既有单格最小像素门，从而实际比较金锋、木枝、水纹、火尖、土印的墨色几何。原 `64px/3%` 两两门、阵眼 RGB 比较、14 图矩阵和其他全部阈值均不变。
- E4 必须是 E3 的单亲直接子提交，且 `source→S→E1→E2→E3→E4` 路径上恰有五个监督提交；E4 只修改 manifest、本报告、browser evidence、boundary 四个监督文件。工程须从 E4 重新形成直接子提交，旧 I/I1/I2/I3 均保留为失败尝试历史，不得改写。
