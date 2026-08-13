# BATTLE-VISUAL-MVP-01 工程派工

状态：`SPEC_LOCKED / READY_FOR_ENGINEERING`

## 身份与起点

- 角色：`engineer`
- 起点：本任务唯一 supervisor 提交 `S`
- source：`d772c1c8532638ff8e313c7044aa9ead398f3af6`
- 分支不得为 `main/master`；禁止远端动作。

## 唯一可写路径

1. `src/app/babylon.ts`
2. `src/config/ConfigService.ts`
3. `src/config/schema/visual.ts`
4. `src/config/visual.json`
5. `src/render/battleScene.ts`
6. `src/render/combatLayer.ts`
7. `src/render/elementGlyphs.ts`（新增）
8. `src/render/inkBattlefield.ts`（新增）
9. `src/render/inkGeometry.ts`（新增）
10. `src/render/monsterInkView.ts`（新增）
11. `src/style.css`

上述 11 路径均须有真实、必要且可解释的任务 diff；不能靠注释、格式化或无效 import 凑数。需要其他路径时停工报告，不得先改后补授权。

## 模块责任

- `inkGeometry.ts`：NullEngine-safe 的确定性平面/笔触/轮廓几何与 scene-local 缓存，不触 DOM/纹理画布。
- `elementGlyphs.ts`：五行颜色 + glyph/shape 的唯一视觉映射；metal/wood/water/fire/earth 五键穷尽、无 fallback。
- `monsterInkView.ts`：八怪 production factory；依据 monsterId 选解剖轮廓，依据 `view.element` 着色，依据 `view.shield > 0` 显示盾；负责更新与销毁。
- `inkBattlefield.ts`：宣纸、三层淡墨山、雾/山石/松影视觉阻隔、干笔路线、五行符位与阵眼三态；只消费既有地图几何/HP。
- `battleScene.ts` / `combatLayer.ts`：接入上述 production 模块，保留节点身份、事件、位置和 lifecycle。
- `visual.json` / schema / ConfigService：只加入必需的严格视觉 token 与跨表穷尽校验；描述性旧字段不得直接传给 Babylon 颜色解析，禁止默认值救场。
- `babylon.ts`：仅补充四个新渲染模块实际使用的 Babylon 类型/构造器导出；不得改应用 lifecycle、resize 或引擎行为。
- `style.css`：只压缩和降权既有战斗顶部 HUD；不改 DOM、状态或交互。

## 施工约束

1. 先保留 T8 framing 和三拓扑，再增加视觉；不改相机算法、地图配置或战斗 view。
2. 八怪沿用 T7.0 锁定解剖语义；规模差异必须可读，Boss 仍须装入完整手机纸面。
3. 同一 scene 共享材质/几何；dispose 后不可复用已销毁对象，HMR/重开不可重复挂 observer。
4. 顶部两块常驻牌总面积上限 `10% viewport`；保留必要情报与中心命中。
5. 允许范围内轻微优化，但必须逐项列入交付报告；不得改变整体方向或扩路径。

## 自检与交付

```bash
npm run check
npx vitest run tests/battle.visual.mvp.gate.test.ts
npm test
npm run build
```

提交须非空、单亲、clean。报告 11 路径逐项用途、资源/lifecycle 策略、门禁结果、已知风险与轻微优化；不得生成或提交监督证据，不得 push。
