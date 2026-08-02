# T8-INF-02 开工监督报告

状态：`SPEC_LOCKED / 业务施工未开始`

## 已确认事实

- source：`2d3e3e8ec3bba45413941f11d38b4c239719e938`。
- `390×844` 证据中纸面边界、路线与单位被裁切；债 #7 成立。
- 根因入口：`src/render/battleScene.ts` 固定相机半径；`src/app/BabylonApp.ts` resize 只调用 engine.resize；底部符卡、画符、灵机共享 bottom 区域；旧门只检查无限信息板与四个 HUD 的相交。

## 裁定

- 工程上限为 5 个精确文件；两个渲染文件与样式表必改，两个既有 HUD 文件仅在 CSS 不足时可改；不改 `BabylonApp`、HUD 行为、配置或玩法。
- 新门直接投影场景几何并做 resize 往返，避免再次以 DOM 代替画面。
- 本批不接微信 SDK；产物只能取得移动浏览器预验收状态。

## 开工前自证

- 旧回归：`110/110` PASS；balance、isolation、config、TypeScript、production build PASS。
- 新尺子基线：`6/6` 明确 FAIL（缺 framing 模块，且现有桌面/竖屏投影均越界），证明能咬住现存问题。
- 监督包：JSON、三脚本语法、diff whitespace PASS；T8-INF-01 历史文件零改。
- 可实现性扫掠：最小完整半径约为桌面 `19.078`、横屏 `19.334`、竖屏 `44.685`；对应画面占用率满足合同，且分别低于 `1.35×17` / `3×17` 上限，尺子不存在互斥条件。
- 独立只读复核：监督者自查、逐提交越权、动态 HUD、真实调用链、平台声明等缺口修正后结论 `PASS`。

## 当前结论

用户已逐条批准监督线；监督包转为 `SPEC_LOCKED`。只有形成锁定 S 后，业务施工才可从 S 创建独立 engineer worktree。
