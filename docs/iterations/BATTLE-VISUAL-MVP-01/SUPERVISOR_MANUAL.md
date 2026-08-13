# BATTLE-VISUAL-MVP-01 监督手册

状态：`SPEC_LOCKED`

## 固定验收顺序

1. **边界先行**：从可信 supervisor 树读取 manifest/guard，确认 source→S、origin、祖先、非 main；收集 S→I 每个提交、净 diff、HEAD/index/工作区、untracked/ignored、rename/copy、delete、mode 与 symlink。变化必须严格属于 11 路径，且与监督路径零交集；否则立刻 `FAIL`，不跑功能门。
2. **反消极施工**：逐个确认 11 路径有必要实现；四个新增模块被 production 接入；八怪不是球体换色；新配置被消费；无占位、死分支、截图专用业务开关、重复旧实现、注释凑数或无效格式化。
3. **fresh gate**：在干净 detached checkout 安装锁定依赖，运行 config、isolation、TypeScript、增量 `14/14`、既有 `124/124`、全量 `138/138` 与 production build。任何层失败即整批失败。
4. **NullEngine/lifecycle**：八 monsterId 逐个 create/update/despawn；元素交叉替换；盾值正/零切换；阵眼三态；三拓扑创建/销毁；反复 scene、resize、HMR/dispose。检查无 DOM/`DynamicTexture`、节点和 observer 泄漏。
5. **真实旅程**：固定 seed `1/2/8` 进入 production 无限战斗，覆盖三拓扑；不得改波次或游戏状态摆拍。确认路线、格位、阵眼、怪物位置与结算语义和 source 一致。
6. **14 图矩阵**：12 张 actual-game 为桌面 PREP/COMBAT/元素反馈/真实阵眼告急 4 张，竖屏同四态加灵机/画符 6 张，横屏旋转后的 COMBAT/真实阵眼告急 2 张；两张 supervisor-only harness 分别以同一 production factory/renderer 生成八怪图鉴和“五行双编码+阵眼三态”图鉴。harness 必须显式标记，只证明受控状态映射；增量 gate 另跑真实 `CombatSimulation`/`core.damaged`→阵眼 metadata。seed `1/2/8` 的三拓扑及 `1280×720→390×844→844×390→390×844` 由独立 production framing proof 全覆盖，不挤占 14 张主图。临时 harness 与证据不得进入工程提交。
7. **画面/DOM 量测**：机器检查完整纸面、全部路线/入口/阵眼/开放符位，顶部两块常驻牌位于上方左右分区、bbox 面积和不超过 viewport `10%` 且彼此不相交；只对实际交互控件检查中心命中；resize/旋转恢复不陈旧。L4 再逐图人工确认两牌没有遮住路线、怪物、阵眼与格位投影。
8. **L4 两路**：correctness 复核配置穷尽、factory、状态来源、缓存与清理；visual/scope 复核八怪、五行灰阶辨识、视觉层级、手机可读性、无越权/镀金。阻断项为零才可归档。
9. **向用户报告**：展示边界、门禁、14 图、节点/lifecycle、轻微优化、残余性能和平台风险；用户批准前无发布动作。

## 人工视觉尺子

- 第一眼是宣纸留白和强笔触水墨，不是塑料纯色几何；不要求逐帧复刻任何参考作品。
- 八怪在不看文字时仍能凭头身比例、肢体和姿态区分；眼点清楚，元素只是副编码。
- 五行在彩色与灰阶均可区分；金白在宣纸上必须有墨边。
- 路线、怪物、阵眼优先于远山、雾、阻隔和 HUD；背景不能抢焦点。
- 阵眼三态来自真实 HP，变化清楚但不以闪烁霓虹制造干扰。
- 竖屏无需缩放或拖动即可判断入口、路线、格位与漏怪风险。

## 防假完成

- 只改 `visual.json`、CSS 或截图，production 仍是球体/黑管：`FAIL`。
- 图鉴另画一套，真实 factory 不含八怪：`FAIL`。
- 为拍 split/elite/boss 改波次或宣称它们自然出现在当前默认无限流：`FAIL`。
- 只测 happy path，不测销毁、盾切换、元素交叉或阵眼 HP：`FAIL`。
- 顶部牌通过透明/隐藏文字达面积门，但情报不可读：`FAIL`。
- 画面好看但越权改 gameplay/maps/framing/effects/UI TS：`FAIL`。
- 施工者自报、wrapper exit code、假截图或改监督尺子：一律不采信。

监督者不得替施工者修改业务实现。若监督标准有误，只能新增 errata 并重新取得用户批准。
