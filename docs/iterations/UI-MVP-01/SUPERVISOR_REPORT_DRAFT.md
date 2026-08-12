# UI-MVP-01 开工监督报告

状态：`SPEC_LOCKED / READY_FOR_ENGINEERING`

## 已确认事实

- source 为已推送且 clean 的 `fe8ed80cb5a5e7b88a06c9cd1c1b0e3cf9788e7a`；不从落后的 `main` 开工。
- 历史 task `T9` 已用于无限配置层，本轮唯一 machine taskId 为 `UI-MVP-01`，产品显示名为“T9 UI MVP”。
- 当前 `main.ts` 直接启动 `InfiniteGameRuntime`；仓库没有正式启动/登录/主界面，也没有微信小游戏 entry、SDK 或平台 adapter。
- T8-INF-02 已有手机浏览器完整战场证据，但微信开发者工具和真机仍未验。

## 本轮裁定

- 只做启动页、本地体验登录、主界面和现有无限入口衔接。
- 工程上限 6 个精确文件；不改现有无限 runtime/UI，从外层 shell 一次性切入。
- 真实微信登录与小游戏运行时拆为 `WX-RUNTIME-01`。
- 视觉沿用现有 palette 与 T7.0 已批准语言，不新增资产。

## 派工前必须完成

- [x] 用户于 2026-08-12 逐条过目并批准锁定 18 条红线。
- [x] 监督包三份 JSON、三份脚本、TypeScript 与 diff whitespace 自检通过。
- [x] source 旧回归 `116/116` PASS；新尺子 `0/8` FAIL，八项均因目标模块/真实装配尚不存在而转红。
- [x] balance、isolation、config 与 production build 在 source 上全绿，监督草案未改变业务基线。
- [x] 当前 15 个可信监督路径将共同形成唯一 supervisor 提交 S；提交后监督树必须 clean。

用户已授权从 S 建立独立工程树并按锁定派工施工；仍无远端动作授权。
