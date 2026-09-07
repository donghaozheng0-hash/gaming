# B 批锁包前风险与处理

状态：PRELOCK_REVIEW_REQUIRED。只读盘点，不是验收通过结论。

## 1. 确认的监督冲突（阻止直接施工）

- 证据：`tests/map.runtime.foundation.gate.test.ts:748–760`，尤其 :758–759 的 `toContain('visualFamily: "cloud-mountain-talisman-realm"')`。
- 该断言正确冻结 A 的视觉边界，但不能约束 B 永久保留硬编码。禁止删除原断言、跳整项、留死注释或把红灯包装成绿灯。
- 待批准处理：新增继任 20 项和明确测试选择；保留旧 A 文件并在固定 A source 验证。必须逐断言 diff、旧 A 20/20、继任在 A 缺失目标处红、新 B 实现后绿；对“始终云山”“坏 v2 当 v1”“七域漂移”注入缺陷证明能抓。
- `vitest.config.ts` 的唯一继任选择变更归监督包，工程只能只读。实际计数、选择范围、旧测试运行位置须机器检查。

## 2. v1 与资源失败路径

- 旧 `tests/render.gate.test.ts:64`、`tests/battle.visual.mvp.gate.test.ts:53` 通过无 generation 的 v1 map 建场景；B 不能改为 v2-only。
- v1 必须显式配置绑定；存在但非法的 generation 必须 throw，不得 fallback。
- 当前 `battleScene.ts:31` 先分配 Scene。B 必须先验证身份，再分配资源；负例比较 engine scenes、节点、材质、纹理和 observer，确保无增长。

## 3. 全屏纸底不能破坏旧战场

- 原 `paper` 尺寸、四边框、camera target/FOV/framing 公式与 route/core/slot 节点协议仍由旧门锁定；全屏纸底必须独立。
- 三层 `ink-mountain-layer-0/1/2` 等旧节点不能以空壳冒充真实背景。
- 桌面符卡与少量装饰纸缘交叠是既有基线；核心玩法不得新增遮挡。B 背景必须以投影+像素+实际 COMBAT 三种证据复核，而非单看 metadata。

## 4. 分层素材与无 DOM 可行性（尚未实证）

- 推荐四张独立灰阶/透明纹理，由 visual 配置着色；不得烘焙道路、怪物、UI或地图身份。
- 旧场景接口同步返回 Scene，NullEngine 必须可用；旧门禁禁止 DOM/DynamicTexture 等依赖。素材 URL、异步 ready/失败传播、NullEngine 路径须在锁包前核对和最小验证，不能依赖测试专用假纹理或浏览器静默兜底。
- 优先沿用 Vite `?url` 资产导入及已有 Texture 导出，不扩依赖；每张素材路径、分辨率、透明通道、压缩体积与可恢复来源在正式 manifest 锁定。
- 本地依赖源码支持 `?url`；旧测试经 Vitest 动态 import，没有所谓裸 esbuild 图片导入障碍。但尚未运行样例，不能写成“资产链通过”。
- Babylon NullEngine 的 `createTexture` 直接标记 ready 而不读取 PNG；仅用于结构/清理，不是图片存在、解码或加载成功的证据。构建文件/哈希和真实浏览器必须另验。
- `BaseTexture.isReadyOrNotBlocking()` 会将 `loadingError` 视作 ready；故 `scene.whenReadyAsync()` 不能代替逐纹理 onError/loadingError 校验，不能用引擎 fallback 图片冒充成功。
- 当前 Runtime 在 scene 创建后立即启动 battle，且 `controller.beginBattle()` 早于 scene 加载。推荐候选增加 `src/app/InfiniteGameRuntime.ts`，仅处理背景屏障和取消；锁包前必须证明真实 PNG 失败不会开战、不会卡 active battle、不会写进度/伪造结算，候选 scene 清理完毕。若无法在候选十二路径内安全完成，先报需要的精确扩展，不能顺手修改 controller/UI。
- 原用户参考图的临时文件路径当前已失效；本方案仅沿用对话中的已确认视觉方向，未声称复制或归档了该原始 PNG。正式素材候选需要独立可追溯记录。

## 5. 性能预算（未测即未锁）

- A 报告没有 source 稳态帧时、draw-call 或纹理内存基线，不得编造“性能不降”结论。
- 正式 S 前完成 source 同机同 seed、同视口、同战斗时刻采样，记录预热/样本窗与硬件；锁定 B 纹理、mesh/material 上限及 frame-time 比较规则。
- 静态背景连续 render 不分配新资源；同 engine 多次重开/换层回到基线数量。降级只能减背景细节，不改变地图/战斗/RNG/HUD。
- 平台仅浏览器预验；微信 DevTools/真机性能仍是独立发布门。

## 当前决策

可以审阅 B 完整方向；不能跳过监督继任批准与前置实证直接施工。当前三个草案文件不构成 contract、manifest 或工程授权。

## 2026-09-07 追加处理结果

旧A字节保留及继任结构已自证。四PNG真实就绪/HTTP失败/坏PNG解码失败/缓存晚回调取消/网络取消通过；controller/store不变、资源清零。source性能12轮和原版四视口取证通过。具体报告位于 evidence/，预算与严格接口已写入 contract。

当前完整包为32个监督路径、12个工程候选路径；完整测试选集170项，157通过、未施工B的13项预期红。原文“仅三个草案”“尚未实证”为初始盘点事实，不是当前完成状态。当前只待用户审阅锁定，见 LOCK_REVIEW.md。未来B真实实现、资产来源、自然继续/重试、完整浏览器验收与微信真机验证仍需各自证据。
