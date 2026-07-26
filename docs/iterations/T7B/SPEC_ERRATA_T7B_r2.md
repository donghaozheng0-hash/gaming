# T7b 监督标准勘误 r2

状态：`USER_APPROVED`；随本文件所在监督提交形成 `SPEC_LOCKED`。

用户批准日期：2026-07-26

## 1. 适用边界

本勘误只修复 T7b 监督者拥有的 production 浏览器证据夹具，不改变 T7/T7b
玩法语义、业务源码、视觉配置、公式、测试断言、工程白名单或既有监督框架。

绑定基线：

- source：`c11156315f2e5078a3e69d0f0d86226c8f6f6f79`
- 原监督提交 S：`1fa87d322b72e3608f7b9a4dbde58f4820b3671c`
- r1 监督提交 S_r1：`00a5d94bf75df663e59811a0a16a7a105ca15f95`
- r1 施工提交 I_r1：`87da8478cce3b1d577c68812d91bb87fb6f8ae72`
- I_r1 tree：`b0d8828ac27e1e0218e37b6679258eac59c955e2`

I_r1 已由可信 supervisor gate 证明：T7b `20/20`、全量 `100/100`、
TypeScript、production build、七路径边界与两项负向变异全部通过。r2 不授权
施工者新增业务修改。

## 2. 缺陷 A：基线 favicon 404 被误判为 T7b 回归

source、S_r1 与 I_r1 的 `index.html` 逐字相同，均未声明 favicon；`public/`
也只有 `.gitkeep`。Chrome 会由浏览器进程自动请求 `/favicon.ico`，但该请求只在
console 产生一条 404，未进入原夹具的 Page `response` 数组。

精确 I_r1 临时副本的结构化复现为：

```json
{
  "text": "Failed to load resource: the server responded with a status of 404 (Not Found)",
  "location": {
    "url": "http://127.0.0.1:41733/favicon.ico",
    "line": 0,
    "column": 0
  },
  "pageUrl": "http://127.0.0.1:41733/?seed=1&debug=0"
}
```

这不是七个工程文件造成的回归，也不应借机扩大工程白名单。唯一授权修正：

1. 在监督者生成的临时 Vite evidence config 中，用 `transformIndexHtml` 给两个
   build entry 注入 `<link rel="icon" href="data:,">`；
2. 不修改仓库 `index.html` 或 `public/**`；
3. console 诊断必须保存 `{text, location, pageUrl}`，以后任何错误均可直接归因；
4. 除这个临时构建期中和外，clean-console、Page error、request failure 与
   first-party HTTP error 的零容忍规则保持不变。

## 3. 缺陷 B：正确销毁旧节点被 metadata 事后读取误判

原夹具发现新 mesh 时已经确认其 `metadata.effectInstanceId` 属于真实已发事件，
但在全部 step 结束后又从历史 mesh 对象读取当前 metadata。毒与延迟效果的
`scheduled -> applied` 沿用同一 ID；渲染器按规范先 dispose scheduled 节点，
再以同 ID 创建 applied 节点。Babylon `Node.dispose()` 会把旧对象 metadata
清为 `null`，于是正确销毁反而使 `createdNodeAccountingValid=false`。

唯一授权修正：

1. mesh 被发现当帧保存 `{mesh, effectInstanceIdAtDiscovery}`；
2. 创建核算只校验不可变的 `effectInstanceIdAtDiscovery` 与事件集合；
3. cleanup 仍使用真实 `mesh` 引用核对 `isDisposed()` 与 scene membership；
4. 不允许修改 `combatEffects.ts` 去保留已销毁 metadata，也不允许取消正常的
   scheduled/applied 替换。

## 4. 缺陷 C：非空 PNG 被错误当作真实特效画面

r1 的八张特效截图只有标签与 clearColor；同一视口裁掉标签后四案逐像素相同。
原夹具同步 `scene.render()` 后立即宣布 ready，没有等待 Babylon shader/material
完成；原所谓 visible 只检查对象、投影与 alpha，截图门禁只检查文件非空。

唯一授权修正：

1. 真实模拟 step 与产品 `0.5/0.8s` 寿命配置保持不变；
2. 事件与 mesh 创建后，把监督证据帧的注入 delta 临时设为 `0`，等待
   `scene.whenReadyAsync()`，避免证据帧提前消耗产品寿命；
3. 对同一 scene/state 做 effect-on/off framebuffer 差分：
   - effect enabled 后 render/read pixels；
   - 仅临时 disable 当前 `effectInstanceId` 的 mesh，再 render/read pixels；
   - 恢复原 enabled 状态并重新 render；
4. 每个 viewport 的雷、冰、毒、延迟四案都必须满足
   `pixelVisibilityValid=true` 且 `pixelDifferenceCount>=4`；
5. 截图后恢复清理 delta，所有 tracked mesh 仍必须 dispose 且脱离 scene；
6. `t7b-technical-acceptance.mjs` 与 `t7b-finalize-acceptance.mjs` 必须独立复核
   上述像素字段，不能只采信浏览器生成器的总 PASS。

## 5. 反搬门柱原型自证

监督者已在一次性精确 I_r1 副本运行最小原型；该结果只证明勘误可行，不能冒充
正式 r2 证据：

| 代表效果 | 1280x720 差异像素 | 390x844 差异像素 |
|---|---:|---:|
| 雷 `fusion:thunder` | 22 | 18 |
| 冰 `fusion:ice` | 192 | 133 |
| 毒 `fusion:poison` | 6 | 4 |
| 延迟 `delayed_aoe` | 174 | 115 |

同次原型还得到：

- 8/8 `createdNodeAccountingValid=true`
- 8/8 `pixelVisibilityValid=true`
- console/page/request/first-party HTTP error 全部为 0
- `effectNodesAfterCleanup=0`
- production build 与 WebGL2 浏览器证据 PASS

形成新 I_r2 后必须从可信 S_r2 重新生成全部证据并绑定新
source/S/I/tree；不得复制或引用本节临时输出作为正式 PASS。

## 6. 本次监督提交精确范围

只允许以下六个监督路径变化：

1. 新增本文件；
2. 新增 `docs/iterations/T7B/DISPATCH_ERRATA_T7B_r2.md`；
3. 在 `docs/WORKFLOW.md` 末尾追加 r2 登记；
4. 修改 `scripts/t7b-browser-evidence.mjs`；
5. 修改 `scripts/t7b-technical-acceptance.mjs`；
6. 修改 `scripts/t7b-finalize-acceptance.mjs`。

明确不修改：

- `docs/iterations/T7B/PROJECT_BOOK.md`
- `docs/iterations/T7B/SUPERVISOR_MANUAL.md`
- `docs/briefs/T7b.md`
- `acceptance/iterations/T7b/contract.json`
- `acceptance/iterations/T7b/manifest.json`
- 任何 `tests/**`
- 任何 `src/**`、玩法配置、公式、伤害常量、T7/B3/B4 锁定方法
- r1 的两份勘误文件与旧 S/I 历史

## 7. 新可信提交链

```text
source c111563
  -> 原 S 1fa87d3
  -> S_r1 00a5d94
  -> 新 S_r2（本勘误监督提交）
  -> 新 I_r2（从 S_r2 顺序重放 I_r1 的两项业务提交）
  -> 正式机器证据
  -> 两路独立 L4
  -> finalizer
  -> 用户发布批准
```

- 原 S/I、S_r1/I_r1 全部冻结保留。
- 新 I_r2 只能含原 manifest 七个工程文件，最终七个 blob 必须与 I_r1 逐字相同。
- `S_r2..I_r2` 必须恰为两个按原顺序重放的单亲、非空提交；禁止第三个工程提交。
- 原 DISPATCH、contract、manifest、PROJECT_BOOK 与 SUPERVISOR_MANUAL 的全部
  红线继续有效；本勘误只增加约束，不删除或宽免旧约束。
- 禁止 rebase、amend、merge、squash、force push、stash、reset、clean。
- 未取得用户最终发布许可前，禁止 push、PR、merge。
