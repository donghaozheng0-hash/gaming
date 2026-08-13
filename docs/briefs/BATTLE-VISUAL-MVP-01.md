# Codex 施工简报 · BATTLE-VISUAL-MVP-01

状态：`SPEC_LOCKED / READY_FOR_ENGINEERING`
用户批准：`2026-08-12`
source：`d772c1c8532638ff8e313c7044aa9ead398f3af6`

## 目标

把现有可玩战场从纯色几何占位提升为第一张可交付的水墨视觉纵切片：程序化“云山符境”、干笔路线、八类怪物独特剪影、五行颜色与形状双编码、阵眼生命三态、护盾状态与紧凑顶部 HUD。保持无限爬塔、战斗规则、数值和 T8 手机完整战场不变。

本批允许只精做一套地图环境和一条主展示路径；工程必须继续正确渲染既有 `straight_pressure`、`zigzag_path`、`dual_entry_merge` 三种拓扑，不得把展示路径写死为唯一地图逻辑。

## 必读与角色

- 施工者只读：本 brief、同目录项目书、地图方向、红线、派工、监督手册，以及 manifest/contract/gate。
- 施工者只写派工列出的 11 个精确路径；`docs/**`、`acceptance/**`、`tests/**`、`scripts/**` 及其生成物均属监督线。
- T7.0 八怪解剖规格、`docs/VISUAL_DIRECTION.md`、R9/R10 和 T8 framing 均继续有效。

## 固定交付

1. 以 Babylon 原生几何、材质和确定性笔触构建宣纸、淡墨云山、视觉阻隔与干笔路线；不得用 DOM、`DynamicTexture` 或未授权资产替代战场渲染。
2. 同一个 production factory 覆盖八个既有 monsterId；每怪具有头、眼、肢体和姿态，不能再共用球体换色。
3. 五行同时使用既有配置色与稳定 glyph/shape：金锋刃、木枝叶、水波纹、火焰尖、土山印；灰阶仍可区分。
4. 元素只取 `view.element`；护盾只取 `view.shield > 0`，不得把元素或盾状态写死在怪物类型。
5. 阵眼读取真实 HP，呈现健康、受损、告急三态；保留既有节点名、metadata 和事件/战斗语义。
6. 顶部两块常驻信息区总面积不超过 viewport 的 `10%`，其对比度与视觉权重低于怪物、路线和阵眼。
7. 三拓扑在桌面、手机竖屏、手机横屏均显示完整纸面、路线、入口、阵眼和全部开放符位；resize/旋转/重开不沿用陈旧构图。

## 不做

- 不改地图几何、地图抽取、无限深度、波次、数值、怪物数据、符、融合、战斗效果、相机 framing 或 UI TypeScript。
- 不实现多地图内容、地脉效果、动态机关、Boss 规则扭曲、深度调度、正式图片/模型/字体资产、重型 shader、音频或微信运行时。
- 不重做登录壳；登录视觉只延后，不构成永久排除。

## DoD

- 监督边界先 PASS；任何监督文件或 allowlist 外路径变化立即停止验收。
- 新增视觉增量门禁 `14/14`、既有 `124/124`、全量 `138/138`、config/isolation/TypeScript/build 全绿。
- NullEngine 可创建、更新、销毁八怪、战场和阵眼，禁 DOM/`DynamicTexture`；重复进出、spawn/despawn、resize/HMR 后无遗留节点、监听器或资源。
- production build 浏览器固定 14 张主图：12 张 actual-game 覆盖桌面/竖屏/横屏的 PREP、COMBAT、元素反馈、真实阵眼告急、灵机、画符与旋转；2 张 supervisor-only harness 以同一 production factory/renderer 展示八怪图鉴和“五行+阵眼三态”图鉴。harness 不冒充自然实战；seed `1/2/8` 的三拓扑与四段 resize 另由 production framing proof 锁定。WebGL2 且 console/page/request/HTTP 零错误。
- L4 必须证明实现真实接入而非死代码、截图摆拍或降级回旧球体；浏览器最高结论仍为 `MOBILE_BROWSER_PREVALIDATED`。

## 工程自检

```bash
npm run check
npx vitest run tests/battle.visual.mvp.gate.test.ts
npm test
npm run build
```

完成后只报告变更、门禁、画面证据、性能与残余风险；不得 push、PR、merge 或 tag。
