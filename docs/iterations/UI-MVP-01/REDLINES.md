# UI-MVP-01 版本红线

状态：`SPEC_LOCKED`（用户于 2026-08-12 批准锁定）

1. 施工者绝对不得修改、删除、重命名或生成任何监督文件；验收第一步检查每个工程提交、HEAD、index、未跟踪与 ignored 文件。
2. 监督提交 `S` 必须是 source `fe8ed80cb5a5e7b88a06c9cd1c1b0e3cf9788e7a` 的单个直接子提交，且 source→S 恰好等于 manifest 的可信监督清单，业务文件零改。
3. 工程只准修改 manifest 的 6 个精确路径；3 个新增模块、`main.ts` 与 `style.css` 必改，`index.html` 只准改标题/静态壳；新增第 7 个路径必须停工。
4. R9 不变：无限爬塔是唯一主流程；禁止用 `1-x`、章节推进、通关若干关表达主流程，副本不得成为可玩主入口。
5. 本批登录只是真实可用的本地访客会话；页面必须明示“本地体验，微信账号尚未接入”，禁止调用、模拟或宣称 `wx.login`/微信授权成功。
6. 启动页、登录页、主界面和无限入口必须由真实状态转换连接；禁止死按钮、纯文案、隐藏调试入口、只改截图或未接入 `main.ts` 的死代码。
7. 本地会话必须 schema v1、确定性、可恢复；坏 JSON、坏版本、坏字段必须失败快而响，禁止静默兜底、随机身份或墙钟身份。
8. 既有无限进度存储仍是唯一真相源；禁止复制、重命名、清空或迁移 `futa.infinite.progress.v1`，禁止用新会话覆盖游戏进度。
9. 不改配置、公式、地图、战斗、渲染、HUD、无限控制器、数值、依赖或旧测试；现有 T8 入口与真实战斗行为必须零回退。
10. UI 颜色只取现有 `config.visual.palette`；禁止新增硬编码色值、图片、字体、npm 依赖或塑料感临时皮肤。
11. 桌面 `1280×720` 与手机 `390×844` 必须走完全路径；`844×390` 必须证明主界面旋转后不丢状态、无裁切且可继续操作。手机失败即整批 FAIL，不得延期适配。
12. 所有可见/可操作控件须距 viewport 安全边至少 `18px`，无裁切、横向滚动、非模态交叠或中心点击穿透；手机流程必须用 touch 走通。
13. UI-MVP-01 `8/8`、旧回归 `116/116`、全量 `124/124`、balance/isolation/config/TypeScript/build 必须全绿；禁止 skip/todo/only 或减少既有测试。
14. 禁止 `Math.random`、`Date.now`、`performance.now`、`as any`、`@ts-ignore`、TODO/FIXME、设备型号分支与精确 viewport 业务特判。
15. 验收必须证明 splash→login→home→infinite→battle、刷新恢复、shell 与 infinite root 不共存、WebGL2、零 console/page/request/HTTP 错误；口头完成无效。
16. 浏览器最高结论仍为 `MOBILE_BROWSER_PREVALIDATED`；微信开发者工具、真机、小游戏构建和真实账号登录未验，禁止外推。
17. 方向锁定后的轻量优化只有在本目标、6 路径 allowlist、行为合同和原尺子内才可直接做，并须在报告逐项披露；扩范围、改尺子或改平台声明必须停工。
18. 用户另行批准前，禁止 push、PR、merge、tag、修改 `main` 或宣称发布完成。
