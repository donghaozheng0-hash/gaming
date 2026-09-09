# CLOUD-BACKGROUND-UI-01 · SPEC-ERRATA-r1

状态：用户批准锁定；2026-09-09，用户回复“可以”。本文件只追加纠正监督门禁的 Git 相似度误判，不修改原 S、工程 I 或历史事实。

## 原因与边界

原监督 S：`a6d9895e0bb10b3589c92ecb510d2c505bdce0af`，source P：`0315713fe41f76db2575e1ac45aa77781070cf1b`。原 guard 对 P→S 与 S→I 都使用 `--find-copies-harder` 后直接拒绝三列输出，导致合法新增的四张源版截图与继任测试被判为违规复制。

P→S 实际树操作为 31A+1M，没有删除或移动旧文件。四张截图是锁前 source 观察器证据，不是本轮新背景验收截图；继任测试来源已由原 SPEC_SUCCESSION_r1 明示。本勘误不修改来源声明或重写任何测试。

只为 JSON 中精确列出的监督源/目标对，将 Git 的 Cxxx 相似度分类核实为真实新增：旧源路径的 blob 和 100644 模式必须原样存在，目标在前一提交不得存在、新提交必须为 100644 普通文件，同时用无相似度的完整树差异复核精确 A/M 清单。Rxxx、D、未列举的 Cxxx 仍然拒绝。

工程 S→I 检查完全沿用原规则：单个直接子提交、12 个精确路径（6M+6A）、禁止复制/重命名/删除/模式变化/符号链接、所有 tracked/staged/unstaged/untracked/ignored 必须干净。原合同、manifest、170 项测试、性能采样和预算不变。

## 提交关系与可信程序

保留 P→S→I，另加 S→E1（本勘误监督提交）。E1 只新增以下 5 个文件，不修改 S 内任何路径；验收绑定原 S、I、I tree、E1 和勘误/guard SHA256。不要重写 I 的父提交。

- `docs/iterations/CLOUD-BACKGROUND-UI-01/SPEC-ERRATA-r1.md`
- `acceptance/iterations/CLOUD-BACKGROUND-UI-01/spec-errata-r1.json`
- `scripts/verify-cloud-background-ui-01-package-r1.mjs`
- `scripts/cloud-background-ui-01-quality-gate-r1.mjs`
- `scripts/cloud-background-ui-01-browser-evidence-r1.mjs`

新 quality/browser 程序是原程序仅替换边界脚本路径的逐字继任副本；r1 guard 检查这一字节恒等关系，并核对原 32 个监督文件在 S 中及磁盘上的 SHA256。原性能脚本及比较器直接复用，不另造口径。

## 执行顺序

从可信 E1 监督树执行，目标使用完全干净的 I 工作树：

1. `node scripts/verify-cloud-background-ui-01-package-r1.mjs --self-test`（只测逻辑，不授权派工）。
2. `node scripts/verify-cloud-background-ui-01-package-r1.mjs --target <I>`。
3. `node scripts/cloud-background-ui-01-quality-gate-r1.mjs --target <I>`。
4. `node scripts/cloud-background-ui-01-browser-evidence-r1.mjs --target <I>`。
5. 原性能脚本对固定 P 与 I 串行配对采样、原比较器、原人工自然重试/换层和三项 L4 复核。
6. 追加验收归档，交用户审阅；本次批准不授权推送、PR、合并或发布。

原门禁失败记录保持为失败，不能改名为通过。修正后新报告重新执行完整门禁；新问题按原工作流处理，不扩大本勘误。
