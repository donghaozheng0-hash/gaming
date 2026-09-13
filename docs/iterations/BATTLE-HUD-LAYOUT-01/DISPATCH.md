# BATTLE-HUD-LAYOUT-01 · UI 派工

批准来源：2026-09-13 用户“开始吧”。本包提交S之后启用施工，准确S由主流程消息提供。工程必须从S新建独立worktree，不能把旧I2 UI草稿分支重置/强行同步。

只写manifest三个路径。推荐顺序：7个既有视觉参数→符卡名称/等级/融合类名与层次→底栏和菜单响应式→真实双/三卡自检。mutableFunctions只允许展示调整，禁止改事件注册/状态/条件分支的业务语义。每次改动不需要Bug层介入。

自检：npm run check:isolation、npm run check:config、npm run check、npm test（174）、npm run balance、npm run build。可信监督脚本仅可读，不复制改写绕过。依赖版本不动，可用npm ci --offline --ignore-scripts；临时产物仅node_modules/dist/reports。

先交首个可运行切片、改动摘要和自检结果；不要擅自停止/接管5173。预览端口切换由主流程协调。工程师浏览器操作只用已批准的工具/仓库捕获工作流。

最终交一个S直接子提交和干净工作树、手机/桌面证据路径、已测/未测边界。禁止自己验收发布。任何跨文件/规则需求只报告，主流程裁定。旧PLAN/STRUCTURE/MEMORY/ASSETS等通用skill文件不在白名单，不得新增。
