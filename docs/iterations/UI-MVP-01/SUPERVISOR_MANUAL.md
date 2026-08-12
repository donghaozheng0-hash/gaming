# UI-MVP-01 监督手册

状态：`SPEC_LOCKED`（用户于 2026-08-12 批准锁定）

## 固定顺序

1. 先查监督者与施工者边界：source→S 精确监督清单；S→I 只含 6 路径；逐提交、净 diff、HEAD/index/untracked/ignored 均查；任一越权直接 FAIL。
2. 在 fresh detached checkout 安装锁定依赖，运行 balance、isolation、config、TypeScript、UI `8/8`、旧回归 `116/116`、全量 `124/124` 与 production build。
3. production 浏览器清空本地会话后，以鼠标和 touch 分别走 `splash→login→home→infinite→battle`；另验证刷新恢复。
4. 检查所有 phase 的 testid、可见性、安全距、滚动、两两相交与 `elementFromPoint` 中心命中；确认 shell 与 infinite root 从不共存。
5. 保存固定 12 图：桌面 splash/login/home/infinite-entry/battle 共 5 图；竖屏对应 5 图加 home-restored 共 6 图；横屏 home-rotated 1 图。检查像素非空、WebGL2、console/page/request/HTTP 零错误，并复核 T8 完整战场未退化。
6. L4 correctness 检查状态机、存储 schema、一次性启动、dispose 与 HMR；L4 scope 检查死代码、假按钮、复制进度、硬编码色与无谓修改。
7. 证据只由监督者归档；向用户展示完整红线、画面、哈希、轻量优化清单和残余平台风险。

## 防假完成

- 只有页面但按钮不改变真实状态：FAIL。
- 把“本地体验”包装成微信登录：FAIL。
- 新模块未由 `main.ts` 调用或无限 runtime 仍在首屏自动启动：FAIL。
- shell 隐藏而未 dispose、与无限 HUD 同时存在：FAIL。
- 只测 DOM 文本，不进入真实战斗：FAIL。
- 桌面通过而手机溢出/不可触控：FAIL。
- 截图与机器报告冲突：以截图和独立复核为准 FAIL。
- 施工者口头报完成、消极留空、占位或改监督尺子：FAIL。

监督者不替施工者改业务代码。若标准本身有误，只能新增 errata 监督提交并重新展示，不得改写旧 S。
