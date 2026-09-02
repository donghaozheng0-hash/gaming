# MAP-RUNTIME-FOUNDATION-01 开工监督报告

状态：`SPEC_LOCKED / READY_FOR_ENGINEERING`

source：`dc6de99f07b38413ce485e12e2b8324d39d69cc7`

## 已确认事实

- 当前无限地图有一个 `chapter1_maps` pool 和 `straight_pressure`、`zigzag_path`、`dual_entry_merge` 三模板；普通开放格为 `2–3`，双入口为固定 `3`，路线数最高为 `2`。
- 当前生成器使用单一串行 RNG，且运行时没有显式 `mapGenVersion` 或地图身份协议；这正是 A 的目标缺口。
- 当前 R3 运行配置基线为 `2 → 1.25`、`3 → 1`。A 只冻结复核该事实，不对其数值作裁定或改动。
- 旧“开放 6 格”文本只保留历史参考；当前施工与验收以 `PROJECT_BRAIN`、`DESIGN_RULINGS`、task contract/manifest 和现有配置为准。
- `inkBattlefield.ts` 的地图族硬编码属于后续 B 的 renderer 接线问题。A 不修改 render/UI，也不以此声称已经完成背景系统。

## 本批锁定内容

- taskId：`MAP-RUNTIME-FOUNDATION-01`
- 工程 exact allowlist：8 条，见 `DISPATCH.md`。
- 地图协议：v1 compatibility projection + v2 generation envelope；七个独立 RNG 域；唯一 tombstone registry 在 `maps.json`。
- 运行链：`InfiniteBattleSpec → deriveMapGenerationSpec → InfiniteGameRuntime → assembleBattle → MapGenerator`；旧 battle spec 对象形状不变。
- 当前只身份化一个地图族、一级视觉阻隔、identity、none 地脉、none 特殊层；无玩法/数值效果。

## 派工前状态

- [x] A-only 目标、B 延后边界、三条地图治理缺口与 8 路径白名单已写入锁定监督包。
- [x] 旧 seed 回放、七域隔离、ID/tombstone、历史 6 格优先级和 R3 冻结基线已纳入锁定验收。
- [x] 用户已于 2026-09-02 锁定本红线、contract、manifest 与 gate。
- [ ] 唯一 supervisor 提交 `S` 已建立且 clean。
- [ ] engineer worktree 已从 `S` 建立。
- [ ] 业务代码已施工。
- [ ] 验收已通过。

## 锁定验收输出

验收时应附：boundary 结论、精确八路径清单、v1 seed `1/2/8` 对比、v2 envelope、七域扰动矩阵、ID/tombstone 负向结果、真实运行链证明、既有全量门禁、TypeScript、build 与残余风险。没有这些机器可复核材料，不得写 PASS。

## 残余风险与后续

- A 通过只证明地图协议底座可安全续写，不代表多地图玩法、背景 UI、手机视觉、微信真机或正式发布完成。
- B 批应在 A 独立验收后，才消费 `mapFamilyId`/`obstacleLayoutId` 做云山背景与 renderer 消硬编码；它需要自己的 taskId、红线、白名单、验收与用户批准。
- 不得以 A 的“底座完成”越过未来的平衡模拟、地图族设计或视觉验收。
