# BATTLE-VISUAL-MVP-01 技术验收归档

状态：**TECHNICAL_ACCEPTANCE_PASS / USER_RELEASE_APPROVED / PUSH_ONLY**
日期：2026-08-13

## 1. 可信链与施工边界

- source：`d772c1c8532638ff8e313c7044aa9ead398f3af6`
- supervisor：`ce1edf6` → `6225262` → `e22ac1e` → `06cfce5` → `a48bad8`
- engineer I：`f2c0530b21a7d8a50bdf50199420bf41b8ba3158`
- engineer tree：`84f27197a00f770bcd604fee6fddf26f0bbe3ef5`

I 是 E4 的单亲直接子提交，只修改锁定的 11 个工程路径（4 新增、7 修改）。施工者修改监督文件数为 `0`；玩法、数值、波次、地图几何、framing、UI TypeScript、依赖均未改。

## 2. 完成内容

- 首张“云山符境”程序化水墨战场：宣纸纤维、淡墨山势、飞白路线和纯视觉阻隔。
- 八怪 production factory 雏形：八类剪影、真实五行晕染、盾状态和完整生命周期。
- 金锋、木枝、水纹、火尖、土印的颜色 + 形状双编码。
- 守护阵眼读取真实 core HP，呈现健康、受损、告急三态。
- 顶部双牌总面积保持 `≤10% viewport`；横屏符卡移出战场纸面。
- 长期地图方向已经锁定，但多地图调度、地脉、机关和难度阶梯没有在本批伪装实现。

## 3. 验收结果

- 增量 `14/14`；前序 `124/124`；全量 `138/138`。
- fresh-checkout 工程门 `16/16`；balance / isolation / config / TypeScript / build 全绿。
- production 浏览器：12 张 actual-game + 2 张明确标记的 supervisor harness，14/14 PNG 与像素证明通过。
- seed `1/2/8`、桌面/竖屏/横屏/竖屏恢复 framing 全通过；WebGL2 成立，console / page / request / HTTP 错误为 `0`。
- L4 correctness/lifecycle、scope/anti-fake、visual/recognition 三个语义门均 PASS，无 blocker。

## 4. 证据

- [验收汇总](evidence/acceptance-summary.json)
- [用户发布许可](evidence/user-release-approval.json)
- [工程门报告](evidence/engineer-gate.json)
- [浏览器报告](evidence/browser-evidence.json)
- [L4 正确性与生命周期](evidence/l4-correctness-lifecycle.json)
- [L4 范围与防假完成](evidence/l4-scope-anti-fake.json)
- [L4 视觉与辨识](evidence/l4-visual-recognition.json)
- [手机实战](evidence/browser/actual-portrait-combat-archetypes.png)
- [手机阵眼告急](evidence/browser/actual-portrait-core-critical.png)
- [横屏实战](evidence/browser/actual-landscape-combat-after-rotate.png)
- [八怪图鉴](evidence/browser/harness-monster-atlas-8.png)
- [五行与阵眼图鉴](evidence/browser/harness-element-core-atlas.png)

`evidence/browser/` 共归档 14 张原始 PNG；12 张为真实游戏，2 张为调用 production factory/renderer 的监督图鉴，二者没有混写。

## 5. 边界与非阻断项

- 本批交付的是程序化视觉雏形，不是最终怪物原画、骨骼动画或完整特效/HUD 精修。
- 密集怪群在路线拐点会短时融合为墨团；不阻断压力与漏怪风险辨识，最终资产阶段继续优化个体分离。
- 新笔触与五套元素 glyph 增加渲染负荷；微信开发者工具和真机阶段必须补帧时、draw-call 与内存压测。
- 结论严格为 `MOBILE_BROWSER_PREVALIDATED`。微信开发者工具、真机、真实微信登录均未执行，`platformComplete=false`。
- 产品负责人已于 2026-08-13 批准仅将 `codex/battle-visual-mvp-01-release` 推送到 `origin`。
- 未授权创建 PR、合并 `main` 或 tag；最终美术、多地图运行时与微信平台结论均未扩大。
