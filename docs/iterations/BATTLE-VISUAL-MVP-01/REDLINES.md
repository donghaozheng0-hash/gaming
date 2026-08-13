# BATTLE-VISUAL-MVP-01 版本红线

状态：`SPEC_LOCKED`（用户于 2026-08-12 批准）

1. 施工者不得修改、删除、重命名、生成或格式化任何监督文件；验收第一步逐提交、HEAD、index、工作区、未跟踪、ignored、rename/copy、文件模式与符号链接检查，任一命中立即 `FAIL`。
2. 工程必须从唯一锁定 supervisor 提交 `S` 建树，`S` 的 source 必须为 `d772c1c8532638ff8e313c7044aa9ead398f3af6`；基线、origin、祖先或分支身份不符即 `FAIL`。
3. 工程只准修改派工列出的 11 个精确路径；每个路径都须服务本任务，出现第 12 个路径、无关重排、隐藏生成物或扩大授权即停工。
4. `docs/**`、`acceptance/**`、`tests/**`、`scripts/**`、依赖与构建配置绝对只读；施工者不得改尺子、降预期、删除/skip/todo/only 测试或用自制 gate 代替可信监督 gate。
5. R9 不变：无限爬塔是唯一主流程；禁止增加 `1-x` 主线、章节主进度或让副本替代无限入口。
6. 不改 `maps.json`、`infinite.json`、balance、waves、monsters、runes、fusion、gameplay 或任何战斗公式；像素变化不得改变路径、格位、射程、碰撞、目标选择、伤害、速度、波次与进度结果。
7. 本批只实现云山符境视觉纵切片和一级纯视觉阻隔；禁止实现或伪装多地图调度、地脉数值、动态机关、Boss 规则扭曲或深度解锁。
8. 地图渲染必须消费现有几何；`straight_pressure`、`zigzag_path`、`dual_entry_merge` 三拓扑均须工作。禁止把一条展示路径、单入口或固定符位写死为全局结果。
9. `maps.json` 是几何真相源、`infinite.json` 是深度政策真相源、`visual.json` 是 Babylon 战场视觉 token 真相源；获准的 `style.css` 只负责既有 DOM HUD 的响应式布局。禁止在 TS/CSS 复制玩法/地图/HP 阈值/怪物 profile，或对视觉配置静默 fallback。
10. 未来地图必须遵守 `MAP_SYSTEM_DIRECTION.md` 的五维模型、四级阻隔、`mapGenVersion` 与独立 RNG 域；本批不得提前拍脑袋写入解锁层、权重或倍率。
11. 八个既有 monsterId 必须通过同一个已接入 production 的 factory 生成可辨妖兽剪影；必须有头、眼、肢体和姿态，禁止球体换色、无解剖墨团或单独图鉴假实现。
12. 元素必须取运行时 `view.element`，以配置颜色和固定 glyph/shape 双编码；护盾必须仅由 `view.shield > 0` 控制。以怪物 ID 硬编码元素/盾或灰阶不可辨即 `FAIL`。
13. 阵眼 production 接线必须读取真实 HP 比例并呈现健康、受损、告急三态；禁止改玩法血量或用不接 production renderer 的 demo 冒充。监督者可在临时候选树用受控 HP 输入调用同一 production renderer 拍三态映射证据，但必须标记为 harness；另由增量 gate 的真实 `CombatSimulation`/`core.damaged` 链与 actual-game 战斗旅程共同证明接线。
14. 必须保留 `paper`、`route-i`、`slot-*`、`core`、`core-ink`、`monster-${entityId}` 节点名、metadata 与既有 update/despawn/dispose 语义；破坏消费者或泄漏资源即 `FAIL`。
15. production 渲染链必须 NullEngine-safe，禁止访问 DOM/window/document、canvas texture 或 `DynamicTexture`；禁止未授权图片、模型、字体、shader、音频与 npm 依赖。
16. 材质与几何须 scene-local 复用；禁止每帧/每实体无界创建资源。spawn/despawn、重复开局、resize、HMR 和 scene dispose 后不得留节点、observer、timer 或 GPU 资源。
17. 不改 `combatEffects.ts`、`battlefieldFraming.ts` 或 UI TypeScript；不借本批重做技能效果、画符、灵机、登录/首页状态机或壳层交互。
18. 顶部两块常驻信息区合计不得超过 viewport 面积 `10%`，不得遮挡战场，视觉权重必须低于怪物、路线和阵眼；不得以隐藏必要情报换取面积达标。
19. `1280×720`、`390×844`、`844×390` 均须完整显示纸面、全部路线、入口、阵眼和开放符位；手机失败、精确设备特判、裁切或缩掉战斗内容即整批 `FAIL`。
20. 增量 `14/14`、既有 `124/124`、全量 `138/138`、config/isolation/TypeScript/build 必须全绿；禁 `Math.random`、`Date.now`、`performance.now`、`as any`、`@ts-ignore`、TODO/FIXME 和静默 catch。
21. 14 张主证据必须来自 production build：12 张来自真实 production 无限旅程，覆盖 PREP、COMBAT、元素反馈、真实阵眼告急、灵机、画符与旋转；八怪图鉴和“五行+阵眼三态”两张来自 supervisor 临时 harness，但必须调用同一 production factory/renderer 并逐图标记。seed `1/2/8` 三拓扑与四段 resize 另有 production framing proof。不得改波次/HP 摆拍，不得声称八怪都会自然出现在当前无限战斗；假截图、死代码、口头自报、消极留空或只让 gate 绿均判 `FAIL`。
22. 浏览器最高结论仍为 `MOBILE_BROWSER_PREVALIDATED`；用户另行批准前禁止 push、PR、merge、tag、修改 `main` 或宣称微信/发布/最终美术完成。
