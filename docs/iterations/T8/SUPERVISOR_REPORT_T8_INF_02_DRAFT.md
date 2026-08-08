# T8-INF-02 开工监督报告

状态：`SPEC_LOCKED / ERRATA-01-04_LOCKED / 业务施工待从 E4 重建候选`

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

## ERRATA-01 · NullEngine resize 夹具

- 发现时点：锁定 S `2f5407aa17b2b8b0f40dd8e488c8a57d8cf9c71a` 形成后、业务施工第一行代码写入前。
- 复现证据：Babylon.js `9.14.0` 的无画布 `NullEngine.setSize()` 返回 `false`，调用前后 `getRenderWidth()/getRenderHeight()` 均保持 `1280×720`。
- 影响：原第 5 项“同一 scene 横竖往返”无法观察尺寸变化，正常实现也会得到三个相同半径；施工者不得通过 monkey patch 引擎规避。
- 修正：测试夹具保留传给 `NullEngine` 的 options，逐步更新其 `renderWidth/renderHeight` 并通知 resize observable，再渲染同一 scene。
- 审计链：原 S 永久不改；唯一 supervisor errata E 必须直接接在 S 后，且只能修改 manifest、本报告、边界脚本与该测试。工程 I 必须从 E 继续。
- 不变项：6/116 数量、全部阈值、固定 seed、resize 顺序、工程五路径白名单、三项必改文件、HUD/平台红线均不变。

## ERRATA-02 · Playwright 多按钮 locator

- 发现时点：工程 I `8c0ccb6cb3c9895e6fcc928789674e369ce947e6` 已通过 `ENGINEER_GATE_PASS` 后，production 浏览器走到画符选择器。
- 复现证据：`.battle-ui-draw-selector button:not(:disabled)` 合法匹配冰棱、回春、焚天三个按钮；Playwright strict locator 在 `evaluate()` 前报 `resolved to 3 elements`。
- 影响：脚本无法执行其既定语义“点击第一个可用画符按钮”，与 HUD 几何、触控和游戏实现无关；施工者不得禁用其余按钮迎合脚本。
- 修正：`centerHit()` 与 `tapCenter()` 对 locator 显式调用 `.first()`，与脚本内 `document.querySelector()` 的首项检查保持一致。
- 审计链：S、E1、旧 I 永久保留；唯一 browser errata E2 必须直接接 E1 且只能修改 manifest、本报告、边界脚本与浏览器证据脚本。新工程 I2 从 E2 移植相同三文件业务 diff。
- 不变项：测试、阈值、触控步骤、截图阶段、工程白名单、玩法与平台声明均不变。

## ERRATA-03 · 浏览器证据脚本成功路径收尾

- 发现时点：I2 `9c0b82d249fe5a89bb831f9a0ee41788f33a5a41` 已打印 `MOBILE_BROWSER_PREACCEPTANCE_PASS`，19 张截图与 JSON 内容完成独立复核后。
- 复现证据：preview 子进程仍持有事件循环，脚本不能自然结束；人工 `Ctrl-C` 后外层退出码为 `130`，并遗留该次生成的临时 candidate worktree。
- 影响：实质画面与报告证据有效，但自动化技术终态不能判 PASS；人工中断不得冒充自然退出码 `0`。
- 修正：成功路径主动向 preview 发送 `SIGTERM` 并限时等待，必要时升级为 `SIGKILL`；随后移除临时 worktree 与临时目录。只有全部收尾成功后才允许写入 PASS JSON、打印 PASS，并由脚本自然退出 `0`。
- 审计链：S、E1、E2、I2 永久保留；cleanup errata E3 必须直接接 E2，且只能修改 manifest、本报告、边界脚本与浏览器证据脚本。新工程 I3 必须从 E3 移植与 I2 位级一致的三文件业务 diff。
- 不变项：业务实现、测试、阈值、seed、viewport、截图阶段、工程白名单、玩法与平台声明均不变。

## ERRATA-04 · Framing PNG 可见像素完整性

- 发现时点：I3 `c0c7b0fc84e9a995a692ea755432e2ba743915eb` 的工程门与浏览器自动门均 PASS 且自然退出 `0` 后，独立 L4 逐张检查 12 张 framing PNG。
- 复现证据：`framing-seed-1-1-1280x720.png` 的 `921600/921600` 像素均为同一背景色，纸边、路线、阵眼与符位全部不可见；同一项 JSON 却记录 `complete:true`。其余 11 张前景像素占比为 `1.5828%–2.0050%`，与首帧合成竞态一致；业务 framing 数值未回退。
- 影响：几何对象与投影坐标正确不能替代最终 PNG 可见；I3 的实际游戏 7 张和其余 11 张 framing 图仍可作诊断证据，但整批技术验收保持 FAIL。
- 修正：每次 viewport 变更后等待至少 3 个新 scene render，再经 `requestAnimationFrame → WebGL2.finish → requestAnimationFrame` 稳定合成；直接解码 Playwright 最终 PNG 字节，要求相对背景的前景像素不少于 `max(512, 0.5%)`，且前景包围盒宽高均不少于 viewport 的 `20%`。最多重试 3 次，只有像素证明通过的 Buffer 才落盘；任一图失败即禁止写 PASS JSON。
- 审计链：S、E1、E2、E3、I3 永久保留；visual integrity errata E4 必须直接接 E3，且只能修改 manifest、本报告、边界脚本与浏览器证据脚本。新工程 I4 必须从 E4 移植与 I3 位级一致的三文件业务 diff。
- 不变项：业务实现、6/10/116 测试、几何与 HUD 阈值、seed、viewport、工程白名单、玩法与平台声明均不变。
