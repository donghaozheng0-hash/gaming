#!/usr/bin/env node
/**
 * T7b 可信角色边界门禁。
 *
 * 必须从 supervisor worktree 运行本文件。它只信 supervisor HEAD 中的
 * manifest/guard，不执行 engineer tree 内的副本。
 *
 * 用法：
 *   node scripts/verify-t7b-boundary.mjs --target /abs/engineer-worktree
 *   node scripts/verify-t7b-boundary.mjs --self-test
 */
import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const scriptPath = fileURLToPath(import.meta.url);
const supervisorRoot = resolve(dirname(scriptPath), "..");
const manifestRelativePath = "acceptance/iterations/T7b/manifest.json";
const manifest = JSON.parse(readFileSync(resolve(supervisorRoot, manifestRelativePath), "utf8"));
const args = parseArgs(process.argv.slice(2));

if (args.selfTest) {
  selfTest();
  process.exit(0);
}
if (args.target === undefined) {
  fail("用法: verify-t7b-boundary.mjs --target <engineer-worktree>");
}

const supervisorStatus = gitText(supervisorRoot, ["status", "--porcelain=v1"], true);
if (supervisorStatus !== "") {
  fail("可信 supervisor worktree 必须 clean；先锁定监督提交");
}

const supervisorCommit = gitText(supervisorRoot, ["rev-parse", "HEAD"]);
const replaceRefs = gitText(
  supervisorRoot,
  ["for-each-ref", "--format=%(refname)", "refs/replace"],
  true,
);
if (replaceRefs !== "") {
  fail(`禁止 Git replace refs:\n${replaceRefs}`);
}
const sourceCommit = gitText(supervisorRoot, ["rev-parse", "--verify", `${manifest.sourceCommit}^{commit}`]);
if (gitStatus(supervisorRoot, ["merge-base", "--is-ancestor", sourceCommit, supervisorCommit]) !== 0) {
  fail(`source 不是 supervisor HEAD 祖先: source=${sourceCommit}, supervisor=${supervisorCommit}`);
}

const target = realpathSync(args.target);
const targetRoot = realpathSync(gitText(target, ["rev-parse", "--show-toplevel"]));
if (target !== targetRoot) {
  fail(`target 必须是仓库顶层: target=${target}, topLevel=${targetRoot}`);
}

const targetStatus = gitText(
  target,
  ["status", "--porcelain=v1", "--untracked-files=all", "--ignored=matching"],
  true,
);
if (targetStatus !== "") {
  fail(`正式候选必须 tracked/untracked/ignored 全部 clean:\n${targetStatus}`);
}

const origin = gitText(target, ["config", "--get", "remote.origin.url"]);
if (origin !== manifest.repository.origin) {
  fail(`origin 不匹配: expected=${manifest.repository.origin}, actual=${origin}`);
}

const targetHead = gitText(target, ["rev-parse", "HEAD"]);
if (args.expectedHead !== undefined && targetHead !== args.expectedHead) {
  fail(`target HEAD 与调用者锁定值不符: expected=${args.expectedHead}, actual=${targetHead}`);
}
if (gitStatus(target, ["merge-base", "--is-ancestor", supervisorCommit, targetHead]) !== 0) {
  fail(`可信 supervisor HEAD 不是 engineer HEAD 祖先: S=${supervisorCommit}, I=${targetHead}`);
}
if (targetHead === supervisorCommit) {
  fail(`I 必须是 S 之后的非空工程提交: S=I=${targetHead}`);
}
if (gitStatus(target, ["diff", "--quiet", supervisorCommit, targetHead]) === 0) {
  fail(`S..I 净差异为空: S=${supervisorCommit}, I=${targetHead}`);
}

const branchResult = gitResult(target, ["symbolic-ref", "--quiet", "--short", "HEAD"], [0, 1]);
const branch = branchResult.status === 0 ? branchResult.stdout.trim() : "(detached)";
if (manifest.repository.forbiddenBranches.includes(branch)) {
  fail(`禁止直接在集成分支施工: ${branch}`);
}

verifyLinearHistory(target, supervisorCommit, targetHead);
verifyTrustedSupervisorFiles(target, supervisorCommit);
verifyProtectedFiles(target, supervisorCommit);

const changes = [
  ...committedChanges(target, supervisorCommit, targetHead),
];

const allowed = new Set(manifest.engineerAllowedPaths.map(normalizeRepoPath));
const violations = [];
const changedAllowed = new Set();
const seen = new Set();

for (const change of changes) {
  if (/^[RC]/.test(change.status)) {
    violations.push({ ...change, path: change.paths.join(" -> "), reason: "rename/copy 不属于本批授权" });
    continue;
  }

  for (const rawPath of change.paths) {
    const path = normalizeRepoPath(rawPath);
    const key = `${change.category}\0${change.commit ?? ""}\0${change.status}\0${path}`;
    if (seen.has(key)) continue;
    seen.add(key);

    if (isProtected(path)) {
      violations.push({ ...change, path, reason: "施工者触碰监督路径" });
      continue;
    }
    if (!allowed.has(path)) {
      violations.push({ ...change, path, reason: "不在 engineer 精确白名单" });
      continue;
    }
    if (change.status === "D") {
      violations.push({ ...change, path, reason: "允许修改不等于允许删除" });
      continue;
    }

    changedAllowed.add(path);
    verifyAllowedFileType(target, path);
    verifyAllowedGitMode(
      target,
      supervisorCommit,
      change.commit ?? targetHead,
      path,
    );
  }
}

for (const required of manifest.requiredDeliverables) {
  const path = normalizeRepoPath(required);
  if (!existsSync(resolve(target, path))) {
    violations.push({
      category: "deliverable",
      status: "missing",
      path,
      reason: "必需交付文件不存在",
    });
  }
}

if (changedAllowed.size === 0) {
  violations.push({
    category: "semantic",
    status: "empty",
    path: "(none)",
    reason: "工程净差异为空",
  });
}

if (violations.length > 0) {
  console.error("✗ FAIL · T7b role boundary");
  for (const item of violations) {
    const commit = item.commit === undefined ? "" : ` commit=${item.commit}`;
    console.error(`- [${item.category}:${item.status}] ${item.path}${commit} · ${item.reason}`);
  }
  process.exit(1);
}

console.log("✓ PASS · T7b role boundary");
console.log(`  source: ${sourceCommit}`);
console.log(`  supervisor: ${supervisorCommit}`);
console.log(`  engineer: ${targetHead}`);
console.log(`  branch: ${branch}`);
console.log(`  changed allowlisted files: ${changedAllowed.size}`);
for (const path of [...changedAllowed].sort()) console.log(`  - ${path}`);

function verifyLinearHistory(cwd, baseline, head) {
  const commits = gitText(cwd, ["rev-list", "--reverse", `${baseline}..${head}`], true)
    .split("\n")
    .filter(Boolean);
  for (const commit of commits) {
    const parentLine = gitText(cwd, ["rev-list", "--parents", "-n", "1", commit]);
    if (parentLine.split(/\s+/).length !== 2) {
      fail(`engineer 历史必须单亲提交，发现 merge/root commit: ${commit}`);
    }
  }
}

function committedChanges(cwd, baseline, head) {
  const commits = gitText(cwd, ["rev-list", "--reverse", `${baseline}..${head}`], true)
    .split("\n")
    .filter(Boolean);
  const out = [];
  for (const commit of commits) {
    out.push(
      ...readNameStatus(
        cwd,
        ["diff-tree", "--no-commit-id", "--name-status", "-r", "-z", "--find-renames", `${commit}^`, commit],
        "committed",
        commit,
      ),
    );
  }
  out.push(
    ...readNameStatus(
      cwd,
      ["diff", "--name-status", "-z", "--find-renames", baseline, head],
      "committed-net",
    ),
  );
  return out;
}

function verifyTrustedSupervisorFiles(cwd, baseline) {
  for (const path of manifest.trustedSupervisorFiles) {
    const trusted = gitBuffer(cwd, ["show", `${baseline}:${path}`]);
    const supervisorLocal = readFileSync(resolve(supervisorRoot, path));
    if (!trusted.equals(supervisorLocal)) {
      fail(`supervisor 本地文件与 S blob 不一致: ${path}`);
    }
    const targetLocal = readFileSync(resolve(cwd, path));
    if (!trusted.equals(targetLocal)) {
      fail(`engineer tree 的监督文件与 S blob 不一致: ${path}`);
    }
  }
}

function verifyProtectedFiles(cwd, baseline) {
  const records = nulRecords(gitBuffer(cwd, ["ls-tree", "-r", "-z", baseline]));
  for (const record of records) {
    const tab = record.indexOf("\t");
    if (tab < 0) fail(`无法解析 git ls-tree: ${record}`);
    const [mode, type, object] = record.slice(0, tab).split(" ");
    const path = normalizeRepoPath(record.slice(tab + 1));
    if (!isProtected(path)) continue;
    if (type !== "blob") fail(`保护路径必须是普通 blob: ${path} (${type})`);

    const absolute = resolve(cwd, path);
    if (!existsSync(absolute)) fail(`保护文件被删除: ${path}`);
    const stat = lstatSync(absolute);
    const actualMode = stat.isSymbolicLink()
      ? "120000"
      : stat.isFile() && (stat.mode & 0o111) !== 0
        ? "100755"
        : "100644";
    if (actualMode !== mode) {
      fail(`保护文件 mode/type 改变: ${path} expected=${mode} actual=${actualMode}`);
    }
    const actualObject = gitText(cwd, ["hash-object", "--no-filters", "--", path]);
    if (actualObject !== object) {
      fail(`保护文件内容偏离 S: ${path} expected=${object} actual=${actualObject}`);
    }
  }
}

function verifyAllowedFileType(cwd, path) {
  const absolute = resolve(cwd, path);
  if (!existsSync(absolute)) return;
  const stat = lstatSync(absolute);
  if (!stat.isFile() || stat.isSymbolicLink()) {
    fail(`engineer allowlist 只允许普通文件: ${path}`);
  }
  const index = gitText(cwd, ["ls-files", "-s", "--", path], true);
  if (index.startsWith("160000 ") || index.startsWith("120000 ")) {
    fail(`engineer 文件不得是 submodule/symlink: ${path}`);
  }
}

function verifyAllowedGitMode(cwd, baseline, candidate, path) {
  const baselineEntry = treeEntry(cwd, baseline, path);
  const candidateEntry = treeEntry(cwd, candidate, path);
  if (candidateEntry === undefined) {
    fail(`engineer 文件在提交中不存在: commit=${candidate} path=${path}`);
  }
  if (candidateEntry.type !== "blob") {
    fail(`engineer 文件必须是普通 blob: commit=${candidate} path=${path} type=${candidateEntry.type}`);
  }
  const expectedMode = baselineEntry?.mode ?? manifest.candidatePolicy.allowedNewFileMode;
  if (candidateEntry.mode !== expectedMode) {
    fail(
      `engineer 文件 mode 改变: commit=${candidate} path=${path} expected=${expectedMode} actual=${candidateEntry.mode}`,
    );
  }
}

function treeEntry(cwd, commit, path) {
  const buffer = gitBuffer(cwd, ["ls-tree", "-z", commit, "--", path]);
  if (buffer.length === 0) return undefined;
  const record = buffer.toString("utf8").replace(/\0$/, "");
  const tab = record.indexOf("\t");
  if (tab < 0) fail(`无法解析 git ls-tree: commit=${commit} path=${path}`);
  const [mode, type, object] = record.slice(0, tab).split(" ");
  return { mode, type, object, path: record.slice(tab + 1) };
}

function readNameStatus(cwd, gitArgs, category, commit) {
  return parseNameStatus(gitBuffer(cwd, gitArgs)).map((item) => ({ ...item, category, commit }));
}

function parseNameStatus(buffer) {
  if (buffer.length === 0) return [];
  const tokens = buffer.toString("utf8").split("\0");
  if (tokens.at(-1) === "") tokens.pop();
  const out = [];
  for (let index = 0; index < tokens.length;) {
    const status = tokens[index++];
    if (status === undefined) fail("无法解析空 status");
    if (/^[RC]/.test(status)) {
      const oldPath = tokens[index++];
      const newPath = tokens[index++];
      if (oldPath === undefined || newPath === undefined) fail(`无法解析 ${status}`);
      out.push({ status, paths: [oldPath, newPath] });
      continue;
    }
    const path = tokens[index++];
    if (path === undefined) fail(`无法解析 ${status}`);
    out.push({ status, paths: [path] });
  }
  return out;
}

function isProtected(path) {
  return manifest.protectedExactPaths.includes(path) ||
    manifest.protectedPrefixes.some((prefix) => path.startsWith(prefix));
}

function normalizeRepoPath(rawPath) {
  if (!isCanonicalRepoPath(rawPath)) {
    fail(`非法仓库路径: ${JSON.stringify(rawPath)}`);
  }
  return rawPath;
}

function isCanonicalRepoPath(path) {
  if (typeof path !== "string" || path.length === 0 || path !== path.normalize("NFC")) {
    return false;
  }
  if (path.startsWith("/") || path.includes("\\") || path.includes("\0")) {
    return false;
  }
  const segments = path.split("/");
  return segments.every((segment) => segment !== "" && segment !== "." && segment !== "..");
}

function nulRecords(buffer) {
  if (buffer.length === 0) return [];
  return buffer.toString("utf8").split("\0").filter(Boolean);
}

function gitText(cwd, gitArgs, allowEmpty = false) {
  const text = gitBuffer(cwd, gitArgs).toString("utf8").trim();
  if (!allowEmpty && text.length === 0) fail(`git ${gitArgs.join(" ")} 返回空结果`);
  return text;
}

function gitBuffer(cwd, gitArgs) {
  return gitResult(cwd, gitArgs, [0]).stdoutBuffer;
}

function gitStatus(cwd, gitArgs) {
  return gitResult(cwd, gitArgs, [0, 1]).status;
}

function gitResult(cwd, gitArgs, accepted) {
  const result = spawnSync("git", gitArgs, {
    cwd,
    encoding: null,
    env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
    shell: false,
    maxBuffer: 128 * 1024 * 1024,
  });
  const status = result.status ?? 1;
  if (!accepted.includes(status)) {
    const stderr = result.stderr?.toString("utf8").trim() ?? "";
    fail(`git ${gitArgs.join(" ")} 失败(${status}): ${stderr}`);
  }
  return {
    status,
    stdoutBuffer: result.stdout ?? Buffer.alloc(0),
    stdout: result.stdout?.toString("utf8") ?? "",
  };
}

function parseArgs(argv) {
  const parsed = { target: undefined, expectedHead: undefined, selfTest: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--target") parsed.target = argv[++index];
    else if (arg === "--expected-head") parsed.expectedHead = argv[++index];
    else if (arg === "--self-test") parsed.selfTest = true;
    else fail(`未知参数: ${arg}`);
  }
  return parsed;
}

function selfTest() {
  const parsed = parseNameStatus(
    Buffer.from("M\0src/a.ts\0R100\0src/old.ts\0src/new.ts\0D\0src/deleted.ts\0"),
  );
  const expected = [
    { status: "M", paths: ["src/a.ts"] },
    { status: "R100", paths: ["src/old.ts", "src/new.ts"] },
    { status: "D", paths: ["src/deleted.ts"] },
  ];
  if (JSON.stringify(parsed) !== JSON.stringify(expected)) fail("self-test: name-status parser");
  if (new Set(manifest.engineerAllowedPaths).size !== 7) fail("self-test: allowlist 必须恰 7 路径");
  if (!isProtected("docs/WORKFLOW.md") || !isProtected("tests/t7b.effects.gate.test.ts")) {
    fail("self-test: protected matcher");
  }
  if (manifest.candidatePolicy.engineerEphemeralPaths.length !== 0) {
    fail("self-test: engineer 不得拥有临时白名单");
  }
  if (manifest.candidatePolicy.allowedNewFileMode !== "100644") {
    fail("self-test: 新文件 mode 必须锁为 100644");
  }
  for (const path of [
    "src\\game\\battle\\combat\\CombatSimulation.ts",
    "./src/game/battle/combat/CombatSimulation.ts",
    "src//game/battle/combat/CombatSimulation.ts",
    "src/game/../game/battle/combat/CombatSimulation.ts",
    "src/config/schema/visu\u0061\u0301l.ts",
  ]) {
    if (isCanonicalRepoPath(path)) fail(`self-test: 非规范路径被接受 ${JSON.stringify(path)}`);
  }
  for (const path of manifest.engineerAllowedPaths) {
    if (!isCanonicalRepoPath(path)) fail(`self-test: manifest 路径非规范 ${JSON.stringify(path)}`);
  }
  console.log("✓ PASS · verify-t7b-boundary self-test");
}

function fail(message) {
  console.error(`✗ FAIL · T7b role boundary: ${message}`);
  process.exit(1);
}
