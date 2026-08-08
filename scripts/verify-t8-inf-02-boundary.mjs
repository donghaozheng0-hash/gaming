#!/usr/bin/env node
/** T8-INF-02 可信角色边界门禁。必须从 supervisor worktree 运行。 */
import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const supervisorRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = resolve(supervisorRoot, "acceptance/iterations/T8-INF-02/manifest.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const contract = JSON.parse(readFileSync(resolve(supervisorRoot, "acceptance/iterations/T8-INF-02/contract.json"), "utf8"));
const args = parseArgs(process.argv.slice(2));
if (args.target === undefined) fail("用法: verify-t8-inf-02-boundary.mjs --target <engineer-worktree>");
if (manifest.status !== "SPEC_LOCKED" || contract.status !== "SPEC_LOCKED") fail("监督包尚未锁定");

const supervisorStatus = gitText(supervisorRoot, ["status", "--porcelain=v1"], true);
if (supervisorStatus !== "") fail(`supervisor worktree 必须 clean:\n${supervisorStatus}`);
assertNoReplaceRefs(supervisorRoot, "supervisor");
for (const path of manifest.trustedSupervisorFiles) {
  const violations = [];
  verifyRegularFile(supervisorRoot, path, violations);
  if (violations.length > 0) fail(violations.join("\n"));
}

const sourceCommit = gitText(supervisorRoot, ["rev-parse", "--verify", `${manifest.sourceCommit}^{commit}`]);
const supervisorCommit = gitText(supervisorRoot, ["rev-parse", "HEAD"]);
if (gitStatus(supervisorRoot, ["merge-base", "--is-ancestor", sourceCommit, supervisorCommit]) !== 0) {
  fail(`source 不是 supervisor HEAD 祖先: source=${sourceCommit}, S=${supervisorCommit}`);
}
verifySupervisorRange(supervisorRoot, sourceCommit, supervisorCommit);

const target = realpathSync(args.target);
const targetRoot = realpathSync(gitText(target, ["rev-parse", "--show-toplevel"]));
if (target !== targetRoot) fail(`target 必须是仓库顶层: ${target}`);
assertNoReplaceRefs(target, "engineer");
const targetStatus = gitText(
  target,
  ["status", "--porcelain=v1", "--untracked-files=all", "--ignored=matching"],
  true,
);
if (targetStatus !== "") fail(`engineer 候选必须 tracked/untracked/ignored 全部 clean:\n${targetStatus}`);

const origin = gitText(target, ["config", "--get", "remote.origin.url"]);
if (origin !== manifest.repository.origin) fail(`origin 不匹配: ${origin}`);
const engineerCommit = gitText(target, ["rev-parse", "HEAD"]);
if (args.expectedHead !== undefined && engineerCommit !== args.expectedHead) {
  fail(`engineer HEAD 漂移: expected=${args.expectedHead}, actual=${engineerCommit}`);
}
if (gitStatus(target, ["merge-base", "--is-ancestor", supervisorCommit, engineerCommit]) !== 0) {
  fail(`E 不是 I 祖先: E=${supervisorCommit}, I=${engineerCommit}`);
}
if (engineerCommit === supervisorCommit) fail("工程候选不能等于 E；施工 diff 为空");
const branchResult = gitResult(target, ["symbolic-ref", "--quiet", "--short", "HEAD"], [0, 1]);
const branch = branchResult.status === 0 ? branchResult.stdout.trim() : "(detached)";
if (manifest.repository.forbiddenBranches.includes(branch)) fail(`禁止在集成分支施工: ${branch}`);

const commits = gitText(target, ["rev-list", "--reverse", `${supervisorCommit}..${engineerCommit}`], true)
  .split("\n")
  .filter(Boolean);
const historyViolations = [];
for (const commit of commits) {
  const parents = gitText(target, ["rev-list", "--parents", "-n", "1", commit]).split(/\s+/);
  if (parents.length !== 2) fail(`工程历史发现 merge/root: ${commit}`);
  const commitChanges = readNameStatus(
    gitBuffer(target, ["diff-tree", "--no-commit-id", "--name-status", "-r", "-z", "--find-renames", commit]),
  );
  if (commitChanges.length === 0) fail(`工程历史发现空提交: ${commit}`);
  inspectEngineerChanges(target, commitChanges, historyViolations, `commit ${commit}`, undefined, commit);
}
if (historyViolations.length > 0) fail(`施工逐提交历史越权:\n${historyViolations.join("\n")}`);
verifyProtectedPaths(target, supervisorCommit, engineerCommit);

const netChanges = readNameStatus(
  gitBuffer(target, ["diff", "--name-status", "-z", "--find-renames", supervisorCommit, engineerCommit]),
);
if (netChanges.length === 0) fail("E..I 净差异为空");
const changed = new Set();
const violations = [];
inspectEngineerChanges(target, netChanges, violations, "net E..I", changed);
for (const required of manifest.requiredChangedPaths) {
  if (!changed.has(required)) violations.push(`unchanged ${required} · 必须形成真实施工 diff`);
}
for (const required of manifest.requiredDeliverables) {
  const absolute = resolve(target, required);
  if (!existsSync(absolute)) violations.push(`missing ${required}`);
  else if (readFileSync(absolute, "utf8").trim().length < 80) violations.push(`placeholder ${required}`);
}
scanForbiddenPatterns(target, changed, violations);
if (violations.length > 0) {
  console.error("✗ FAIL · T8-INF-02 role boundary");
  for (const violation of violations) console.error(`- ${violation}`);
  process.exit(1);
}

console.log("✓ PASS · T8-INF-02 role boundary");
console.log(`  source: ${sourceCommit}`);
console.log(`  supervisor: ${supervisorCommit}`);
console.log(`  engineer: ${engineerCommit}`);
console.log(`  branch: ${branch}`);
for (const path of [...changed].sort()) console.log(`  - ${path}`);

function verifyProtectedPaths(cwd, baseline, head) {
  const pathspec = [...manifest.protectedPrefixes, ...manifest.protectedExactPaths];
  const result = gitResult(cwd, ["diff", "--quiet", baseline, head, "--", ...pathspec], [0, 1]);
  if (result.status === 1) {
    fail(`施工者触碰保护路径:\n${gitText(cwd, ["diff", "--name-status", baseline, head, "--", ...pathspec], true)}`);
  }
}

function inspectEngineerChanges(cwd, changes, violations, label, netChanged, commit) {
  const allowed = new Set(manifest.engineerAllowedPaths);
  for (const change of changes) {
    if (!/^[AM]$/.test(change.status)) {
      violations.push(`${label}: ${change.status} ${change.paths.join(" -> ")} · 只允许普通新增/修改`);
      continue;
    }
    for (const path of change.paths) {
      if (!allowed.has(path)) {
        violations.push(`${label}: ${change.status} ${path} · 不在五路径白名单`);
        continue;
      }
      if (netChanged !== undefined) {
        netChanged.add(path);
        verifyRegularFile(cwd, path, violations);
      }
      if (commit !== undefined) {
        const entry = gitText(cwd, ["ls-tree", commit, "--", path], true);
        const mode = entry.split(/\s+/, 1)[0];
        if (mode !== "100644") violations.push(`${label}: ${path} · 必须是普通非可执行文件，mode=${mode || "missing"}`);
        else scanTextForbiddenPatterns(path, gitBuffer(cwd, ["show", `${commit}:${path}`]).toString("utf8"), violations, label);
      }
    }
  }
}

function verifySupervisorRange(cwd, source, supervisor) {
  const policy = manifest.supervisorPolicy;
  const locked = gitText(cwd, ["rev-parse", "--verify", `${policy.lockedBaselineCommit}^{commit}`]);
  const firstErrata = gitText(cwd, ["rev-parse", "--verify", `${policy.firstErrataCommit}^{commit}`]);
  const browserErrata = gitText(cwd, ["rev-parse", "--verify", `${policy.browserErrataCommit}^{commit}`]);
  const cleanupErrata = gitText(cwd, ["rev-parse", "--verify", `${policy.browserCleanupErrataCommit}^{commit}`]);
  const commits = gitText(cwd, ["rev-list", "--reverse", `${source}..${supervisor}`], true)
    .split("\n")
    .filter(Boolean);
  if (commits.length !== 5 || commits[0] !== locked || commits[1] !== firstErrata ||
      commits[2] !== browserErrata || commits[3] !== cleanupErrata || commits[4] !== supervisor) {
    fail(`监督历史必须精确为 source -> locked S -> errata E1 -> browser errata E2 -> cleanup errata E3 -> visual integrity errata E4: ${commits.join(", ") || "empty"}`);
  }
  const lockedParents = gitText(cwd, ["rev-list", "--parents", "-n", "1", locked]).split(/\s+/);
  if (lockedParents.length !== 2 || lockedParents[1] !== source) {
    fail(`locked S 父节点不等于 source: ${lockedParents.join(" ")}`);
  }
  const firstErrataParents = gitText(cwd, ["rev-list", "--parents", "-n", "1", firstErrata]).split(/\s+/);
  if (firstErrataParents.length !== 2 || firstErrataParents[1] !== locked) {
    fail(`errata E1 父节点不等于 locked S: ${firstErrataParents.join(" ")}`);
  }
  const browserErrataParents = gitText(cwd, ["rev-list", "--parents", "-n", "1", browserErrata]).split(/\s+/);
  if (browserErrataParents.length !== 2 || browserErrataParents[1] !== firstErrata) {
    fail(`browser errata E2 父节点不等于 errata E1: ${browserErrataParents.join(" ")}`);
  }
  const cleanupErrataParents = gitText(cwd, ["rev-list", "--parents", "-n", "1", cleanupErrata]).split(/\s+/);
  if (cleanupErrataParents.length !== 2 || cleanupErrataParents[1] !== browserErrata) {
    fail(`cleanup errata E3 父节点不等于 browser errata E2: ${cleanupErrataParents.join(" ")}`);
  }
  const visualIntegrityErrataParents = gitText(cwd, ["rev-list", "--parents", "-n", "1", supervisor]).split(/\s+/);
  if (visualIntegrityErrataParents.length !== 2 || visualIntegrityErrataParents[1] !== cleanupErrata) {
    fail(`visual integrity errata E4 父节点不等于 cleanup errata E3: ${visualIntegrityErrataParents.join(" ")}`);
  }
  const changes = readNameStatus(gitBuffer(cwd, ["diff", "--name-status", "-z", "--find-renames", source, locked]));
  const trusted = new Set(manifest.trustedSupervisorFiles);
  const changed = new Set();
  const violations = [];
  for (const change of changes) {
    if (/^[RCD]/.test(change.status)) violations.push(`${change.status} ${change.paths.join(" -> ")} · 监督包禁止 rename/copy/delete`);
    for (const path of change.paths) {
      changed.add(path);
      if (!trusted.has(path)) violations.push(`${change.status} ${path} · 监督者越权修改非监督文件`);
    }
  }
  for (const path of trusted) {
    if (!changed.has(path)) violations.push(`unchanged ${path} · 锁定监督包缺项`);
  }
  if (violations.length > 0) fail(`监督者 source..locked S 边界失败:\n${violations.join("\n")}`);

  verifyErrataRange(cwd, locked, firstErrata, policy.firstErrataChangedPaths, trusted, "locked S..errata E1");
  verifyErrataRange(cwd, firstErrata, browserErrata, policy.browserErrataChangedPaths, trusted, "errata E1..browser errata E2");
  verifyErrataRange(cwd, browserErrata, cleanupErrata, policy.browserCleanupErrataChangedPaths, trusted, "browser errata E2..cleanup errata E3");
  verifyErrataRange(cwd, cleanupErrata, supervisor, policy.browserVisualIntegrityErrataChangedPaths, trusted, "cleanup errata E3..visual integrity errata E4");
}

function verifyErrataRange(cwd, from, to, allowedPaths, trusted, label) {
  const errataChanges = readNameStatus(gitBuffer(cwd, ["diff", "--name-status", "-z", "--find-renames", from, to]));
  const allowedErrata = new Set(allowedPaths);
  const actualErrata = new Set();
  const errataViolations = [];
  for (const change of errataChanges) {
    if (change.status !== "M") {
      errataViolations.push(`${change.status} ${change.paths.join(" -> ")} · errata 只允许修改既有监督文件`);
    }
    for (const path of change.paths) {
      actualErrata.add(path);
      if (!allowedErrata.has(path)) errataViolations.push(`${change.status} ${path} · 不在 errata 白名单`);
      if (!trusted.has(path)) errataViolations.push(`${change.status} ${path} · 不在可信监督文件集合`);
    }
  }
  for (const path of allowedErrata) {
    if (!actualErrata.has(path)) errataViolations.push(`unchanged ${path} · errata 缺项`);
  }
  if (errataViolations.length > 0) fail(`监督者 ${label} 边界失败:\n${errataViolations.join("\n")}`);
}

function verifyRegularFile(cwd, path, violations) {
  const absolute = resolve(cwd, path);
  if (!existsSync(absolute)) {
    violations.push(`missing ${path}`);
    return;
  }
  const stat = lstatSync(absolute);
  if (!stat.isFile() || stat.isSymbolicLink()) violations.push(`type ${path} · 必须是普通文件`);
}

function scanForbiddenPatterns(cwd, changedPaths, violations) {
  for (const path of changedPaths) {
    scanTextForbiddenPatterns(path, readFileSync(resolve(cwd, path), "utf8"), violations, "net E..I");
  }
}

function scanTextForbiddenPatterns(path, text, violations, label) {
  const commonPatterns = [
    ["as any", /\bas\s+any\b/],
    ["@ts-ignore", /@ts-ignore/],
    ["Math.random", /\bMath\.random\s*\(/],
    ["Date.now", /\bDate\.now\s*\(/],
    ["performance.now", /\bperformance\.now\s*\(/],
    ["TODO/FIXME", /\b(?:TODO|FIXME)\b/],
  ];
  for (const [patternLabel, regex] of commonPatterns) {
    if (regex.test(text)) violations.push(`${label}: pattern ${path} · 禁止 ${patternLabel}`);
  }
  if (/\b(?:390|844|1280|720)\b/.test(text)) violations.push(`${label}: pattern ${path} · 禁止精确 viewport 特判`);
  if (/\b(?:navigator|userAgent|localStorage|sessionStorage)\b|\bwx\s*\./.test(text)) {
    violations.push(`${label}: pattern ${path} · 禁止设备/平台 API 特判`);
  }
  if (path.startsWith("src/render/")) {
      if (/\b(?:window|document)\b/.test(text)) {
        violations.push(`${label}: pattern ${path} · framing 禁止浏览器/平台全局`);
      }
  }
}

function readNameStatus(buffer) {
  const records = buffer.toString("utf8").split("\0");
  const changes = [];
  for (let index = 0; index < records.length && records[index] !== "";) {
    const status = records[index++];
    const paths = [records[index++]];
    if (/^[RC]/.test(status)) paths.push(records[index++]);
    changes.push({ status, paths });
  }
  return changes;
}

function parseArgs(values) {
  const parsed = {};
  for (let index = 0; index < values.length; index += 1) {
    if (values[index] === "--target") parsed.target = values[++index];
    else if (values[index] === "--expected-head") parsed.expectedHead = values[++index];
    else fail(`未知参数: ${values[index]}`);
  }
  return parsed;
}

function assertNoReplaceRefs(cwd, label) {
  const refs = gitText(cwd, ["for-each-ref", "--format=%(refname)", "refs/replace"], true);
  if (refs !== "") fail(`${label} 禁止 Git replace refs:\n${refs}`);
}

function gitBuffer(cwd, args) {
  const result = spawnSync("git", args, { cwd, encoding: null, env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" } });
  if (result.status !== 0) fail(`git ${args.join(" ")} 失败: ${String(result.stderr)}`);
  return result.stdout;
}

function gitText(cwd, args, allowEmpty = false) {
  const text = gitBuffer(cwd, args).toString("utf8").trim();
  if (!allowEmpty && text === "") fail(`git ${args.join(" ")} 返回空`);
  return text;
}

function gitStatus(cwd, args) {
  return gitResult(cwd, args, [0, 1]).status;
}

function gitResult(cwd, args, allowed = [0]) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" } });
  if (!allowed.includes(result.status ?? -1)) fail(`git ${args.join(" ")} 失败: ${result.stderr}`);
  return result;
}

function fail(message) {
  console.error(`✗ FAIL · ${message}`);
  process.exit(1);
}
