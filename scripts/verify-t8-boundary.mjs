#!/usr/bin/env node
/** T8-INF-01 可信角色边界门禁。必须从 supervisor worktree 运行。 */
import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const supervisorRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(
  readFileSync(resolve(supervisorRoot, "acceptance/iterations/T8/manifest.json"), "utf8"),
);
const args = parseArgs(process.argv.slice(2));
if (args.target === undefined) fail("用法: verify-t8-boundary.mjs --target <engineer-worktree>");

const supervisorStatus = gitText(supervisorRoot, ["status", "--porcelain=v1"], true);
if (supervisorStatus !== "") fail(`supervisor worktree 必须 clean:\n${supervisorStatus}`);
assertNoReplaceRefs(supervisorRoot, "supervisor");

const sourceCommit = gitText(supervisorRoot, ["rev-parse", "--verify", `${manifest.sourceCommit}^{commit}`]);
const supervisorCommit = gitText(supervisorRoot, ["rev-parse", "HEAD"]);
if (gitStatus(supervisorRoot, ["merge-base", "--is-ancestor", sourceCommit, supervisorCommit]) !== 0) {
  fail(`source 不是 supervisor HEAD 祖先: source=${sourceCommit}, S=${supervisorCommit}`);
}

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
if (origin !== manifest.repository.origin) {
  fail(`origin 不匹配: expected=${manifest.repository.origin}, actual=${origin}`);
}

const engineerCommit = gitText(target, ["rev-parse", "HEAD"]);
if (args.expectedHead !== undefined && engineerCommit !== args.expectedHead) {
  fail(`engineer HEAD 漂移: expected=${args.expectedHead}, actual=${engineerCommit}`);
}
if (gitStatus(target, ["merge-base", "--is-ancestor", supervisorCommit, engineerCommit]) !== 0) {
  fail(`S 不是 I 祖先: S=${supervisorCommit}, I=${engineerCommit}`);
}
if (engineerCommit === supervisorCommit) fail("工程候选不能等于 S；施工 diff 为空");

const branchResult = gitResult(target, ["symbolic-ref", "--quiet", "--short", "HEAD"], [0, 1]);
const branch = branchResult.status === 0 ? branchResult.stdout.trim() : "(detached)";
if (manifest.repository.forbiddenBranches.includes(branch)) fail(`禁止在集成分支施工: ${branch}`);

const engineerCommits = verifyLinearHistory(target, supervisorCommit, engineerCommit);
verifyProtectedPaths(target, supervisorCommit, engineerCommit);

const netChanges = readNameStatus(
  gitBuffer(target, ["diff", "--name-status", "-z", "--find-renames", supervisorCommit, engineerCommit]),
);
if (netChanges.length === 0) fail("S..I 净差异为空");
const changes = [
  ...engineerCommits.flatMap((commit) =>
    readNameStatus(
      gitBuffer(target, [
        "diff-tree",
        "--no-commit-id",
        "--name-status",
        "-r",
        "-z",
        "--find-renames",
        `${commit}^`,
        commit,
      ]),
    ),
  ),
  ...netChanges,
];

const allowed = new Set(manifest.engineerAllowedPaths);
const changedAllowed = new Set();
const violations = [];
for (const change of changes) {
  if (/^[RCD]/.test(change.status)) {
    violations.push(`${change.status} ${change.paths.join(" -> ")} · rename/copy/delete 禁止`);
    continue;
  }
  for (const path of change.paths) {
    if (!allowed.has(path)) {
      violations.push(`${change.status} ${path} · 不在七路径白名单`);
      continue;
    }
    changedAllowed.add(path);
    verifyRegularFile(target, path, violations);
  }
}

for (const required of manifest.requiredDeliverables) {
  const absolute = resolve(target, required);
  if (!existsSync(absolute)) {
    violations.push(`missing ${required} · 必需交付不存在`);
    continue;
  }
  const text = readFileSync(absolute, "utf8");
  if (text.trim().length < 80) violations.push(`placeholder ${required} · 疑似空占位`);
}

scanForbiddenPatterns(target, changedAllowed, violations);
if (violations.length > 0) {
  console.error("✗ FAIL · T8-INF-01 role boundary");
  for (const violation of violations) console.error(`- ${violation}`);
  process.exit(1);
}

console.log("✓ PASS · T8-INF-01 role boundary");
console.log(`  source: ${sourceCommit}`);
console.log(`  supervisor: ${supervisorCommit}`);
console.log(`  engineer: ${engineerCommit}`);
console.log(`  branch: ${branch}`);
for (const path of [...changedAllowed].sort()) console.log(`  - ${path}`);

function verifyProtectedPaths(cwd, baseline, head) {
  const pathspec = [...manifest.protectedPrefixes, ...manifest.protectedExactPaths];
  const result = gitResult(cwd, ["diff", "--quiet", baseline, head, "--", ...pathspec], [0, 1]);
  if (result.status === 1) {
    const changed = gitText(cwd, ["diff", "--name-status", baseline, head, "--", ...pathspec], true);
    fail(`施工者触碰保护路径:\n${changed}`);
  }
}

function verifyLinearHistory(cwd, baseline, head) {
  const commits = gitText(cwd, ["rev-list", "--reverse", `${baseline}..${head}`], true)
    .split("\n")
    .filter(Boolean);
  for (const commit of commits) {
    const parentLine = gitText(cwd, ["rev-list", "--parents", "-n", "1", commit]);
    if (parentLine.trim().split(/\s+/).length !== 2) fail(`engineer 历史发现 merge/root: ${commit}`);
  }
  return commits;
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
  const patterns = [
    ["as any", /\bas\s+any\b/],
    ["@ts-ignore", /@ts-ignore/],
    ["Math.random", /\bMath\.random\s*\(/],
    ["Date.now", /\bDate\.now\s*\(/],
    ["performance.now", /\bperformance\.now\s*\(/],
    ["TODO/FIXME", /\b(?:TODO|FIXME)\b/],
    ["1-x 主线语义", /(?:主线|主流程|主进度)[^\n]{0,20}\b\d+-\d+\b|\b\d+-\d+\b[^\n]{0,20}(?:主线|主流程|主进度)/],
  ];
  for (const path of changedPaths) {
    const text = readFileSync(resolve(cwd, path), "utf8");
    for (const [label, regex] of patterns) {
      if (regex.test(text)) violations.push(`pattern ${path} · 禁止 ${label}`);
    }
  }
}

function readNameStatus(buffer) {
  const records = buffer.toString("utf8").split("\0");
  const changes = [];
  for (let index = 0; index < records.length && records[index] !== ""; ) {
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
