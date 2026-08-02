# T8-INF-02 项目书

状态：`SPEC_LOCKED`

## 痛点

`createBattleScene` 固定使用配置半径；`BabylonApp.resize()` 只调整渲染缓冲，竖屏宽高比变化后相机 framing 不更新。底部符卡、画符、灵机共享同一 bottom 位置而互压；旧门只比较无限信息板与四个 HUD，因此两类错误仍可 PASS。

## 最小解

新增纯函数模块根据纸面尺寸、既有相机角度/FOV 与 engine render aspect 推导相机半径；配置半径是不得低于的构图基准，而非必须死守的常量。`battleScene` 在创建和实际 render 尺寸变化时应用结果。HUD 只在窄屏重排，保持内容和事件不变；相机算法不读取 DOM、设备型号或固定 viewport。

## 验收真相

1. 纯函数与 NullEngine 场景测试证明确定性、失败快和 resize。
2. production 临时监督入口投影纸面边界、阵眼与符位，验证全部在 viewport 安全距内。
3. production 实际游戏检查全部 HUD 两两不相交、均在安全区；截图与 L4 人眼确认“完整战场和控件均可读”。

三项缺一不可。浏览器 PASS 仅代表移动预验收，微信平台完成另走适配版本。
