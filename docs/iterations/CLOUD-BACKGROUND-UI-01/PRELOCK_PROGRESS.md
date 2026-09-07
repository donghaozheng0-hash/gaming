# CLOUD-BACKGROUND-UI-01 · 2026-09-05 预锁进展

状态：`DRAFT_USER_DIRECTION_APPROVED / NOT_SPEC_LOCKED`。当前是监督准备阶段，source 仍为 `0315713fe41f76db2575e1ac45aa77781070cf1b`。

## 已实测

| 项目 | 结果与边界 |
| --- | --- |
| 四 PNG 真实加载与缓存接力 | 4/4 onLoad；Scene Texture 与预加载持有同一 InternalTexture；引用由2降1后 GPU读回像素仍正确；最终 scene/cache=0。 |
| 失败与取消 | HTTP503、HTTP200坏PNG解码、缓存晚到onLoad、网络完成前取消均通过；真实 controller/store 前后不变。此为隔离可行性探针，尚非B Runtime完成。 |
| source 性能 | M5 / Chrome152 / WebGL2 Metal，桌面1280×720、竖屏390×844，PREP及准备结束后5秒COMBAT，各3轮；每轮120帧预热+300帧。 |
| CPU p95 中位数 | 两视口 PREP 约1.7ms，COMBAT约2.6ms；draw calls分别91/152。测scene.render CPU提交，未测GPU耗时或完整动态仿真耗时。 |
| 资源与清理 | PREP 91mesh/23material/0texture；COMBAT191mesh/32material/0texture；12轮清理全回零。 |
| 浏览器观察器 | source真实入口→本地登录→首页→无限战斗，桌面→竖屏→横屏→竖屏恢复4张PREP通过；硬件WebGL2、完整战场、HUD≤10%、无意外浏览器错误。 |
| 测试继任 | 原A字节保留；继任前19+最后6条runtime断言保留；5种尺子篡改全部拒绝。 |
| 当前完整测试选集 | 170项：157 PASS、13 EXPECTED FAIL、0跳过。13红点是B12和继任的视觉接缝，均因source尚无B实现。 |
| 类型检查 | npm run check PASS。 |

原始通过报告保存在 evidence/asset-preflight.json、source-performance.json、source-browser-observer.json。失败的沙箱启动记录和首次错误采样点记录保留在 reports/ 中，没有覆盖成成功。source smoke之后补充的B浏览器诊断分支只能在B候选上最终验证。

## 预算建议

四张PNG总压缩≤3MiB；纸纹≤512边长、山层≤1024边长；RGBA展开≤13MiB、无mipmap。相同设备/浏览器配对测量，三轮p95中位数增量：CPU≤1ms、rAF≤1ms；增加≤24draw calls、24mesh、12material、12TransformNode、4InternalTexture。预算来自当前基线和四层/端点的增量需求，是待批准上限，不是B性能结果。

## 当前文件与下一步

项目书、红线、brief、dispatch草案、contract/manifest、12项B测试、继任20项、预锁/边界/质量/浏览器/性能脚本均已形成可审文件。2026-09-07 完成32路径监督包清单核验；仅1个旧文件（Vitest显式选集）修改，其余31项为新增监督文档、尺子和证据。当前入口为 LOCK_REVIEW.md，等待用户批准完整包后形成S。

当前没有B业务修改、正式素材生成、工程工作树、S提交或推送。A已发布历史保持原字节。工程按12条候选路径实施的许可，仅在最终包批准并提交S后生效。
