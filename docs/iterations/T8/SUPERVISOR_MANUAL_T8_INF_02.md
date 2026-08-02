# T8-INF-02 监督手册

状态：`SPEC_LOCKED`

## 固定顺序

1. 先反查监督者：S 必须是 source 的单个直接子提交，source→S 只能包含可信监督清单；再核验 S→I、origin、非 main、clean、单亲历史与五路径白名单。任一方越权立即 FAIL。
2. 在临时 detached checkout 运行 balance、isolation、config、TypeScript、T8-INF-02 `6/6`、T8-INF-01 `10/10`、全量 `116/116` 与 production build。
3. production 实际游戏用 touchscreen 依次验证入口开局、灵机展开/收起、画符选择器展开/收起与画符纸；检查 WebGL2、错误、中心命中、非模态 HUD 关闭/展开态零相交与安全区、模态画符纸完整可用，并保存各状态桌面/竖屏截图。
4. supervisor 临时 production 入口投影纸面边界、阵眼与开放符位；同一 scene 执行 `1280×720 → 390×844 → 844×390 → 390×844`。
5. L4 correctness 检查相机数学、resize 生命周期、HUD 行为和平台无关性；逐张 prep/combat 截图确认信息板/情报不遮路线、阵眼、开放符位，怪物主移动区持续可读；L4 scope 检查五路径、死代码与任何搬门柱。
6. 把截图、机器报告与哈希归档到 `docs/iterations/T8/evidence/T8-INF-02/`，并写 supervisor-owned 验收记录；工程提交不得包含这些文件。
7. 向用户展示证据和残余风险；最高结论 `READY_FOR_USER_APPROVAL / MOBILE_BROWSER_PREVALIDATED`。

## 防假完成

- 只把相机半径写大但不响应 resize：FAIL。
- 把相机无限缩远、虽完整但战场不可读：FAIL。
- 只在 `390×844` 写特判：FAIL。
- 只测 Canvas/DOM 存在，不投影纸面边界：FAIL。
- 截图裁切但机器报告为绿：以截图为准 FAIL。
- 浏览器通过后声称微信运行时完成：FAIL。
- 施工者只口头报完成，或提交占位、死代码、未接入真实调用链：FAIL。

监督者验收阶段不替施工者修改业务代码；标准错误新增 errata 并重新取得用户批准。
