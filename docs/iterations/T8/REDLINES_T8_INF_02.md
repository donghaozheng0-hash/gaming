# T8-INF-02 版本红线

状态：`SPEC_LOCKED / 用户已批准`

1. 微信小游戏是最终运行目标；浏览器只能给出 `MOBILE_BROWSER_PREVALIDATED`。
2. 手机与桌面必须同版通过；`390×844` 失败即整批 FAIL。
3. 纸面、全部路线、阵眼与全部开放符位的相关 mesh 边界必须距 viewport 至少 `8px`；纸面占用率须满足竖屏宽度 `≥65%`、桌面宽度 `≥45%` 且高度 `≥55%`。禁止隐藏内容或无限缩远假通过。
4. framing 只取 engine render 尺寸、纸面几何与既有相机角度/FOV/基准半径；全部 5 个可写文件禁止按设备名、userAgent 或 `390/844/1280/720` 写特判。
5. 同一 scene resize/旋转和重新开局必须重算；禁止要求玩家手动缩放或旋转相机。
6. 最多只允许修改 manifest 的 5 个精确文件；`battleScene`、新增 framing 模块与 `style.css` 必须形成实质 diff，两个 UI 文件仅在 CSS 不足时可碰；新增第六个业务路径必须停工。
7. HUD 只准窄屏重排，不删内容、不改事件；不改地图、配置、数值、公式、战斗、特效、无限进度或存档。
8. framing 两文件禁止新增 `window/document/navigator/storage/wx` 依赖；HUD 不得新增平台 API，平台差异留给独立适配层。
9. 禁止 `Math.random`、墙钟、`as any`、`@ts-ignore`、TODO、skip/todo/only 与新依赖。
10. 局部 DOM 零相交不等于画面完整；HUD 关闭态、灵机展开、画符选择器与画符纸都必须触控可达、可见、零越界，非模态控件两两零相交并距 viewport 至少 `18px`；机器投影、真实截图与 L4 人眼必须同时通过。
11. 施工者必须把必改项接入真实调用链；不得用口头报告、占位、死代码或无谓改动冒充完成，不得修改或生成任何 `docs/**`、`acceptance/**`、`scripts/**`、`tests/**` 监督文件。
12. 监督提交 S 必须是 source 的单个直接子提交，且 source→S 只能改 manifest 列出的监督文件；监督者夹带业务代码直接 FAIL。
13. 用户发布许可前禁止 push、PR、merge、tag 或修改 `main`。
