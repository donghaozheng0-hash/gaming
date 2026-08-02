# T8-INF-02 施工简报：移动竖屏完整战场（微信目标预适配）

状态：`PRODUCT_APPROVED / SPEC_LOCKED / 等待从 S 派工`

## 目标

修复 T8-INF-01 在 `390×844` 下的 Babylon 战场裁切与 HUD 互压：完整纸面、路线、阵眼与全部开放符位必须自动进入视野，信息板不得挡住主要路线，底部画符/灵机不得压住符卡；桌面与既有玩法零回退。

## 基线与范围

- source：`2d3e3e8ec3bba45413941f11d38b4c239719e938`
- 最多只允许修改：`src/render/battleScene.ts`、新增 `src/render/battlefieldFraming.ts`、`src/style.css`，以及确有必要时的 `src/ui/BattleInteractionUI.ts`、`src/ui/InfiniteRunUI.ts`；前三项必改，后两项不得为凑数修改。
- 方案边界：由 engine 实际 render width/height、纸面尺寸和既有相机角度/FOV/基准半径计算 framing；同一 scene 在 resize/旋转后自动重算。HUD 只做窄屏重排，不删功能。

## 完成定义

1. `390×844`、`844×390`、`1280×720` 均完整投影纸面、全部路线、阵眼和开放符位的 mesh 边界，距 viewport `≥8px`；竖屏纸面宽占比 `≥65%`，桌面宽/高占比 `≥45%/55%`。
2. 同一 scene 竖横屏往返与重新开局后仍正确；不要求玩家手动缩放。
3. production 实际游戏可触控开局，并实际展开灵机、画符选择器与画符纸；关闭态及两个非模态展开态控件两两零相交且距 viewport `≥18px`，模态画符纸完整可命中，WebGL2、控制台和请求全绿。
4. T8-INF-02 专用测试 `6/6`、T8-INF-01 `10/10`、全量 `116/116`，balance/isolation/config/TypeScript/build 全绿。
5. 浏览器结论只标记 `MOBILE_BROWSER_PREVALIDATED`，不冒充微信运行时验收。

## 非目标

- 不接微信 SDK、登录、支付、云存档或平台生命周期。
- 不改 HUD 内容/行为、正式 UI、美术资产、地图、数值、战斗、无限进度、副本、疲劳或养成；只允许窄屏布局重排。
- 不新增依赖，不修改配置来“调远相机”。
