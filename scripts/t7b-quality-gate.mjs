#!/usr/bin/env node
/**
 * T7b 可信工程门禁。必须从 supervisor worktree 执行。
 * 本脚本只可能生成 ENGINEER_GATE_PASS，不能生成最终验收 PASS。
 *
 * 用法：
 *   node scripts/t7b-quality-gate.mjs --target /abs/engineer-worktree
 */
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { isDeepStrictEqual } from "node:util";

const scriptPath = fileURLToPath(import.meta.url);
const supervisorRoot = resolve(dirname(scriptPath), "..");
const manifest = JSON.parse(
  readFileSync(resolve(supervisorRoot, "acceptance/iterations/T7b/manifest.json"), "utf8"),
);
const contract = JSON.parse(
  readFileSync(resolve(supervisorRoot, "acceptance/iterations/T7b/contract.json"), "utf8"),
);
const args = parseArgs(process.argv.slice(2));
if (args.target === undefined) fail("用法: t7b-quality-gate.mjs --target <engineer-worktree>");

const target = realpathSync(args.target);
const GIT_ENV = { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" };
const results = [];
const startedAt = new Date().toISOString();
const engineerCommit = gitText(target, ["rev-parse", "HEAD"]);
const engineerTree = gitText(target, ["rev-parse", "HEAD^{tree}"]);
const supervisorCommit = gitText(supervisorRoot, ["rev-parse", "HEAD"]);
const supervisorTree = gitText(supervisorRoot, ["rev-parse", "HEAD^{tree}"]);
const reportDir = resolve(supervisorRoot, "reports/t7b", engineerCommit);
const temporaryRoot = mkdtempSync(resolve(tmpdir(), "futa-t7b-gate-"));
const candidate = resolve(temporaryRoot, "candidate");
let temporaryWorktreeAdded = false;
process.once("exit", cleanupTemporaryCheckout);

stage("git replace and tree integrity", () => {
  assertNoReplaceRefs(supervisorRoot, "supervisor");
  assertNoReplaceRefs(target, "engineer");
  assertGitObject(supervisorRoot, supervisorCommit, "commit", "supervisor HEAD");
  assertGitObject(supervisorRoot, supervisorTree, "tree", "supervisor tree");
  assertGitObject(target, engineerCommit, "commit", "engineer HEAD");
  assertGitObject(target, engineerTree, "tree", "engineer tree");
  assertRefAndTree(supervisorRoot, supervisorCommit, supervisorTree, "supervisor");
  assertRefAndTree(target, engineerCommit, engineerTree, "engineer");
});

runStage("role boundary", process.execPath, [
  resolve(supervisorRoot, "scripts/verify-t7b-boundary.mjs"),
  "--target",
  target,
  "--expected-head",
  engineerCommit,
], supervisorRoot);
assertStable("boundary 后");

runStage(
  "fresh candidate checkout",
  "git",
  ["worktree", "add", "--detach", candidate, engineerCommit],
  target,
);
temporaryWorktreeAdded = true;

stage("fresh candidate binding", () => {
  assertNoReplaceRefs(candidate, "fresh candidate");
  assertGitObject(candidate, engineerCommit, "commit", "fresh candidate HEAD");
  assertGitObject(candidate, engineerTree, "tree", "fresh candidate tree");
  assertRefAndTree(candidate, engineerCommit, engineerTree, "fresh candidate");
  const status = gitText(candidate, [
    "status",
    "--porcelain=v1",
    "--untracked-files=all",
  ]);
  if (status !== "") throw new Error(`fresh candidate 不 clean:\n${status}`);
  assertWorkingTreeMatchesCommit(candidate, engineerCommit, "fresh candidate");
});

runStage(
  "trusted dependency install",
  "npm",
  ["ci", "--ignore-scripts", "--no-audit", "--no-fund"],
  candidate,
);

stage("locked T7 CombatSimulation methods", () => {
  assertLockedCombatSimulationMethods();
});

stage("required deliverables", () => {
  for (const path of manifest.requiredDeliverables) {
    const absolute = resolve(candidate, path);
    if (!existsSync(absolute)) throw new Error(`缺少 ${path}`);
    const stat = lstatSync(absolute);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(`${path} 必须是普通文件`);
    if (readFileSync(absolute, "utf8").trim().length < 80) throw new Error(`${path} 疑似空占位`);
  }

  const eventBus = source("src/game/events/EventBus.ts");
  for (const seam of manifest.requiredNamedImports ?? []) {
    assertSingleNamedImport(seam.path, seam.module);
  }
  for (const seam of manifest.requiredImplementationSeams ?? []) {
    assertPrivateInstanceMethod(seam.path, seam.class, seam.method);
  }
  if (!eventBus.includes('"combat.effect"')) throw new Error("EventBus 缺少 combat.effect");
});

stage("forbidden patterns", () => {
  const patterns = [
    { label: "as any", regex: /\bas\s+any\b/ },
    { label: "@ts-ignore", regex: /@ts-ignore/ },
    { label: "Math.random", regex: /\bMath\.random\s*\(/ },
    { label: "Date.now", regex: /\bDate\.now\s*\(/ },
    { label: "performance.now", regex: /\bperformance\.now\s*\(/ },
    { label: "skip/skipIf/todo/only", regex: /\.(?:skip|skipIf|todo|only)\s*\(/ },
  ];
  for (const path of manifest.engineerAllowedPaths) {
    const absolute = resolve(candidate, path);
    if (!existsSync(absolute)) continue;
    const text = readFileSync(absolute, "utf8");
    for (const pattern of patterns) {
      if (pattern.regex.test(text)) throw new Error(`${path}: 禁止 ${pattern.label}`);
    }
  }

  const gateText = readFileSync(resolve(candidate, "tests/t7b.effects.gate.test.ts"), "utf8");
  if (/\.(?:skip|skipIf|todo|only)\s*\(/.test(gateText)) {
    throw new Error("锁定 T7b gate 含跳过/only");
  }
  const count = [...gateText.matchAll(/\bit\s*\(/g)].length;
  if (count !== manifest.expectedT7bTestCount) {
    throw new Error(`T7b gate 用例数 ${count} != ${manifest.expectedT7bTestCount}`);
  }
});

stage("visual contract", () => {
  const visual = JSON.parse(readFileSync(resolve(candidate, "src/config/visual.json"), "utf8"));
  const actual = visual.scene?.combat?.effects;
  const expected = {
    strokeWidthCanvasUnits: 5,
    ringWidthCanvasUnits: 8,
    liftCanvasUnits: 56,
    burstLifetimeSeconds: 0.5,
    statusPulseSeconds: 0.8,
    opacity: 0.72,
    segments: 24,
  };
  if (
    actual === null ||
    typeof actual !== "object" ||
    Array.isArray(actual) ||
    JSON.stringify(Object.keys(actual).sort()) !== JSON.stringify(Object.keys(expected).sort())
  ) {
    throw new Error("visual.scene.combat.effects 字段集合不等于锁定契约");
  }
  for (const [key, value] of Object.entries(expected)) {
    if (actual[key] !== value) {
      throw new Error(`visual.scene.combat.effects.${key}=${actual[key]}，期望 ${value}`);
    }
  }
});

stage("baseline preservation", () => {
  const baselineVisual = JSON.parse(
    gitText(supervisorRoot, ["show", `${supervisorCommit}:src/config/visual.json`]),
  );
  const candidateVisual = JSON.parse(
    readFileSync(resolve(candidate, "src/config/visual.json"), "utf8"),
  );
  delete candidateVisual.scene.combat.effects;
  if (!isDeepStrictEqual(candidateVisual, baselineVisual)) {
    throw new Error("visual.json 除 scene.combat.effects 外偏离 S");
  }

  for (const path of [
    "src/config/schema/visual.ts",
    "src/game/events/EventBus.ts",
    "src/render/combatLayer.ts",
  ]) {
    const diff = gitText(
      target,
      ["diff", "--unified=0", supervisorCommit, engineerCommit, "--", path],
      true,
    );
    const deleted = diff
      .split("\n")
      .filter((line) => line.startsWith("-") && !line.startsWith("---"));
    if (deleted.length > 0) {
      throw new Error(`${path} 只允许追加式接线，发现删除/替换 ${deleted.length} 行`);
    }
  }
});

runStage(
  "isolation",
  process.execPath,
  [resolve(supervisorRoot, "scripts/check-isolation.mjs")],
  candidate,
);
runStage(
  "config tables",
  process.execPath,
  [resolve(supervisorRoot, "scripts/check-config.mjs")],
  candidate,
);
runStage("typescript", "npm", ["run", "check"], candidate);

stage("t7b effects", () => {
  const summary = runVitest(["tests/t7b.effects.gate.test.ts"]);
  assertVitest(summary, manifest.expectedT7bTestCount, true);
});

stage("full regression", () => {
  const summary = runVitest([]);
  assertVitest(summary, manifest.expectedFullTestCount, true);
});

runStage("build", "npm", ["run", "build"], candidate);
assertStable("写报告前");

const pass = results.every((result) => result.pass);
const report = {
  schemaVersion: 1,
  taskId: manifest.taskId,
  status: pass ? "ENGINEER_GATE_PASS" : "ENGINEER_GATE_FAIL",
  pass,
  finalAcceptancePass: false,
  startedAt,
  completedAt: new Date().toISOString(),
  sourceCommit: manifest.sourceCommit,
  supervisorCommit,
  supervisorTree,
  engineerCommit,
  engineerTree,
  lockedCombatSimulation: {
    path: manifest.lockedCombatSimulation?.path,
    sourceCommit: manifest.lockedCombatSimulation?.sourceCommit,
    methods: manifest.lockedCombatSimulation?.methods?.map(({ name, sha256 }) => ({
      name,
      sha256,
    })),
  },
  contractSha256: sha256(resolve(supervisorRoot, "acceptance/iterations/T7b/contract.json")),
  manifestSha256: sha256(resolve(supervisorRoot, "acceptance/iterations/T7b/manifest.json")),
  execution: {
    candidateSource: "fresh detached checkout of engineerCommit",
    dependencies: "npm ci --ignore-scripts",
    engineerNodeModulesUsed: false,
  },
  remainingFinalStages: manifest.finalAcceptanceStages,
  results,
};
const reportPath = resolve(reportDir, "engineer-gate.json");
const partialReportPath = resolve(reportDir, "engineer-gate.partial.json");
if (existsSync(partialReportPath)) {
  const stat = lstatSync(partialReportPath);
  if (!stat.isFile() || stat.isSymbolicLink()) {
    fail(`partial 报告路径不是普通文件: ${partialReportPath}`);
  }
  rmSync(partialReportPath);
}
safeWriteJson(reportPath, report);

console.log(`\nT7b engineer gate: ${report.status}`);
console.log("最终验收状态: PENDING（浏览器/负向探针/L4/用户许可尚未由本脚本裁定）");
console.log(`report: ${reportPath}`);
process.exit(pass ? 0 : 1);

function stage(name, fn) {
  try {
    fn();
    results.push({ name, pass: true });
    console.log(`✓ PASS · ${name}`);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    results.push({ name, pass: false, detail });
    console.error(`✗ FAIL · ${name}: ${detail}`);
    writeFailureAndExit();
  }
}

function runStage(name, command, commandArgs, cwd) {
  const result = spawnSync(command, commandArgs, {
    cwd,
    encoding: "utf8",
    env: GIT_ENV,
    shell: false,
    maxBuffer: 128 * 1024 * 1024,
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) {
    const detail = `${command} ${commandArgs.join(" ")} exited ${result.status ?? 1}`;
    results.push({ name, pass: false, detail });
    writeFailureAndExit();
  }
  results.push({ name, pass: true });
  console.log(`✓ PASS · ${name}`);
}

function runVitest(testPaths) {
  const vitest = resolve(candidate, "node_modules/.bin/vitest");
  if (!existsSync(vitest)) throw new Error("node_modules/.bin/vitest 缺失");
  const result = spawnSync(vitest, ["run", ...testPaths, "--reporter=json"], {
    cwd: candidate,
    encoding: "utf8",
    env: GIT_ENV,
    shell: false,
    maxBuffer: 128 * 1024 * 1024,
  });
  if (result.status !== 0) {
    throw new Error(`vitest exited ${result.status ?? 1}\n${result.stderr || result.stdout}`);
  }
  try {
    return JSON.parse(result.stdout);
  } catch {
    throw new Error(`无法解析 vitest JSON:\n${result.stdout.slice(0, 2000)}`);
  }
}

function assertVitest(summary, minimumCount, exact) {
  const total = numberField(summary, "numTotalTests");
  const passed = numberField(summary, "numPassedTests");
  const failed = numberField(summary, "numFailedTests");
  const pending = numberField(summary, "numPendingTests");
  const todo = numberField(summary, "numTodoTests");
  if (failed !== 0 || pending !== 0 || todo !== 0 || passed !== total) {
    throw new Error(
      `vitest counts total=${total} passed=${passed} failed=${failed} pending=${pending} todo=${todo}`,
    );
  }
  if (exact ? total !== minimumCount : total < minimumCount) {
    throw new Error(
      exact
        ? `测试数 ${total} != ${minimumCount}`
        : `全量测试数 ${total} < ${minimumCount}`,
    );
  }
}

function numberField(value, key) {
  const field = value?.[key];
  if (typeof field !== "number") throw new Error(`vitest JSON 缺少 ${key}`);
  return field;
}

function source(path) {
  return readFileSync(resolve(candidate, path), "utf8");
}

function assertSingleNamedImport(path, moduleName) {
  const text = source(path);
  const requireFromCandidate = createRequire(resolve(candidate, "package.json"));
  const ts = requireFromCandidate("typescript");
  const sourceFile = ts.createSourceFile(
    path,
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  if (sourceFile.parseDiagnostics.length > 0) {
    throw new Error(`${path}: TypeScript parse diagnostics ${sourceFile.parseDiagnostics.length}`);
  }
  const declarations = sourceFile.statements.filter(
    (node) =>
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      node.moduleSpecifier.text === moduleName,
  );
  if (declarations.length !== 1) {
    throw new Error(`${path}: ${moduleName} 必须恰有一条 import，实际 ${declarations.length}`);
  }
  const clause = declarations[0].importClause;
  if (
    clause === undefined ||
    clause.name !== undefined ||
    clause.namedBindings === undefined ||
    !ts.isNamedImports(clause.namedBindings) ||
    clause.namedBindings.elements.length === 0
  ) {
    throw new Error(`${path}: ${moduleName} 只允许非空 named import`);
  }
}

function assertPrivateInstanceMethod(path, className, methodName) {
  const text = source(path);
  const requireFromCandidate = createRequire(resolve(candidate, "package.json"));
  const ts = requireFromCandidate("typescript");
  const sourceFile = ts.createSourceFile(
    path,
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  if (sourceFile.parseDiagnostics.length > 0) {
    throw new Error(`${path}: TypeScript parse diagnostics ${sourceFile.parseDiagnostics.length}`);
  }
  const classes = sourceFile.statements.filter(
    (node) => ts.isClassDeclaration(node) && node.name?.text === className,
  );
  if (classes.length !== 1) {
    throw new Error(`${path}: class ${className} 命中 ${classes.length} 次`);
  }
  const methods = classes[0].members.filter(
    (node) =>
      ts.isMethodDeclaration(node) &&
      node.name !== undefined &&
      node.name.getText(sourceFile) === methodName,
  );
  if (methods.length !== 1) {
    throw new Error(`${path}: ${className}.${methodName} 命中 ${methods.length} 次`);
  }
  const method = methods[0];
  const modifierKinds = new Set((method.modifiers ?? []).map((modifier) => modifier.kind));
  if (
    !modifierKinds.has(ts.SyntaxKind.PrivateKeyword) ||
    modifierKinds.has(ts.SyntaxKind.StaticKeyword) ||
    modifierKinds.has(ts.SyntaxKind.DeclareKeyword) ||
    modifierKinds.has(ts.SyntaxKind.AbstractKeyword) ||
    method.body === undefined
  ) {
    throw new Error(`${path}: ${className}.${methodName} 必须是有实现的 private instance method`);
  }
}

function writeFailureAndExit() {
  const reportPath = resolve(reportDir, "engineer-gate.partial.json");
  safeWriteJson(
    reportPath,
    {
      schemaVersion: 1,
      taskId: manifest.taskId,
      status: "ENGINEER_GATE_FAIL",
      pass: false,
      finalAcceptancePass: false,
      startedAt,
      failedAt: new Date().toISOString(),
      supervisorCommit,
      supervisorTree,
      engineerCommit,
      engineerTree,
      results,
    },
  );
  console.error(`partial report: ${reportPath}`);
  process.exit(1);
}

function cleanupTemporaryCheckout() {
  if (temporaryWorktreeAdded) {
    spawnSync("git", ["worktree", "remove", "--force", candidate], {
      cwd: target,
      encoding: "utf8",
      env: GIT_ENV,
      shell: false,
    });
  }
  rmSync(temporaryRoot, { recursive: true, force: true });
}

function assertStable(stageName) {
  assertNoReplaceRefs(supervisorRoot, `${stageName} supervisor`);
  assertNoReplaceRefs(target, `${stageName} engineer`);
  const actualSupervisor = gitText(supervisorRoot, ["rev-parse", "HEAD"]);
  const actualSupervisorTree = gitText(supervisorRoot, ["rev-parse", "HEAD^{tree}"]);
  const actualEngineer = gitText(target, ["rev-parse", "HEAD"]);
  const actualEngineerTree = gitText(target, ["rev-parse", "HEAD^{tree}"]);
  const status = gitText(
    target,
    ["status", "--porcelain=v1", "--untracked-files=all", "--ignored=matching"],
    true,
  );
  if (actualSupervisor !== supervisorCommit) {
    fail(`${stageName}: supervisor HEAD 漂移 ${supervisorCommit} -> ${actualSupervisor}`);
  }
  if (actualSupervisorTree !== supervisorTree) {
    fail(`${stageName}: supervisor tree 漂移 ${supervisorTree} -> ${actualSupervisorTree}`);
  }
  if (actualEngineer !== engineerCommit) {
    fail(`${stageName}: engineer HEAD 漂移 ${engineerCommit} -> ${actualEngineer}`);
  }
  if (actualEngineerTree !== engineerTree) {
    fail(`${stageName}: engineer tree 漂移 ${engineerTree} -> ${actualEngineerTree}`);
  }
  assertGitObject(supervisorRoot, actualSupervisor, "commit", `${stageName} supervisor HEAD`);
  assertGitObject(
    supervisorRoot,
    actualSupervisorTree,
    "tree",
    `${stageName} supervisor tree`,
  );
  assertGitObject(target, actualEngineer, "commit", `${stageName} engineer HEAD`);
  assertGitObject(target, actualEngineerTree, "tree", `${stageName} engineer tree`);
  if (status !== "") {
    fail(`${stageName}: engineer worktree 不再 clean:\n${status}`);
  }
  if (temporaryWorktreeAdded) {
    assertNoReplaceRefs(candidate, `${stageName} candidate`);
    assertRefAndTree(candidate, engineerCommit, engineerTree, `${stageName} candidate`);
    const candidateStatus = gitText(candidate, [
      "status",
      "--porcelain=v1",
      "--untracked-files=all",
    ]);
    if (candidateStatus !== "") {
      fail(`${stageName}: fresh candidate 不再 clean:\n${candidateStatus}`);
    }
    assertWorkingTreeMatchesCommit(candidate, engineerCommit, `${stageName} candidate`);
  }
}

function assertNoReplaceRefs(cwd, label) {
  const replacements = gitText(cwd, [
    "for-each-ref",
    "--format=%(refname)",
    "refs/replace",
  ]);
  if (replacements !== "") {
    throw new Error(`${label}: 禁止 refs/replace:\n${replacements}`);
  }
}

function assertGitObject(cwd, objectId, expectedType, label) {
  const actualType = gitText(cwd, ["cat-file", "-t", objectId]);
  if (actualType !== expectedType) {
    throw new Error(`${label}: Git object ${objectId} type=${actualType}, 期望 ${expectedType}`);
  }
}

function assertRefAndTree(cwd, expectedCommit, expectedTree, label) {
  const actualCommit = gitText(cwd, ["rev-parse", "HEAD"]);
  const actualTree = gitText(cwd, ["rev-parse", "HEAD^{tree}"]);
  if (actualCommit !== expectedCommit) {
    throw new Error(`${label}: HEAD ${actualCommit} != ${expectedCommit}`);
  }
  if (actualTree !== expectedTree) {
    throw new Error(`${label}: tree ${actualTree} != ${expectedTree}`);
  }
}

function assertWorkingTreeMatchesCommit(cwd, commit, label) {
  const records = gitBuffer(cwd, ["ls-tree", "-r", "-z", commit])
    .toString("utf8")
    .split("\0")
    .filter(Boolean);
  if (records.length === 0) throw new Error(`${label}: commit tree 为空`);

  for (const record of records) {
    const tab = record.indexOf("\t");
    if (tab < 0) throw new Error(`${label}: 无法解析 ls-tree 记录`);
    const [mode, type, object] = record.slice(0, tab).split(" ");
    const path = record.slice(tab + 1);
    assertCanonicalTreePath(path, label);
    if (type !== "blob" || (mode !== "100644" && mode !== "100755")) {
      throw new Error(`${label}: 非普通 tracked 文件 ${path} mode=${mode} type=${type}`);
    }
    const absolute = resolve(cwd, path);
    const rel = relative(cwd, absolute);
    if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) {
      throw new Error(`${label}: tracked 路径逃逸 ${path}`);
    }
    const stat = lstatSync(absolute);
    if (!stat.isFile() || stat.isSymbolicLink()) {
      throw new Error(`${label}: 工作区文件不是普通文件 ${path}`);
    }
    const actualMode = (stat.mode & 0o111) === 0 ? "100644" : "100755";
    if (actualMode !== mode) {
      throw new Error(`${label}: 工作区 mode 偏离 tree ${path} ${actualMode} != ${mode}`);
    }
    const actualObject = gitText(cwd, ["hash-object", "--no-filters", "--", path]);
    if (actualObject !== object) {
      throw new Error(`${label}: 工作区字节偏离 tree ${path} ${actualObject} != ${object}`);
    }
  }
}

function assertCanonicalTreePath(path, label) {
  const segments = path.split("/");
  if (
    path.length === 0 ||
    path !== path.normalize("NFC") ||
    path.startsWith("/") ||
    path.includes("\\") ||
    path.includes("\0") ||
    segments.some((segment) => segment === "" || segment === "." || segment === "..")
  ) {
    throw new Error(`${label}: 非规范 tracked 路径 ${JSON.stringify(path)}`);
  }
}

function assertLockedCombatSimulationMethods() {
  const policy = manifest.lockedCombatSimulation;
  if (!policy || typeof policy !== "object" || Array.isArray(policy)) {
    throw new Error("manifest.lockedCombatSimulation 缺失");
  }
  if (policy.path !== "src/game/battle/combat/CombatSimulation.ts") {
    throw new Error(`锁定路径异常: ${String(policy.path)}`);
  }
  if (policy.sourceCommit !== manifest.sourceCommit) {
    throw new Error(
      `锁定方法基线 ${String(policy.sourceCommit)} != sourceCommit ${manifest.sourceCommit}`,
    );
  }
  if (!Array.isArray(policy.methods) || policy.methods.length === 0) {
    throw new Error("manifest.lockedCombatSimulation.methods 为空");
  }

  assertGitObject(
    supervisorRoot,
    policy.sourceCommit,
    "commit",
    "locked CombatSimulation source commit",
  );
  const sourceTree = gitText(supervisorRoot, [
    "rev-parse",
    `${policy.sourceCommit}^{tree}`,
  ]);
  assertGitObject(
    supervisorRoot,
    sourceTree,
    "tree",
    "locked CombatSimulation source tree",
  );

  const candidatePath = resolve(candidate, policy.path);
  const candidateStat = lstatSync(candidatePath);
  if (!candidateStat.isFile() || candidateStat.isSymbolicLink()) {
    throw new Error(`${policy.path} 必须是普通文件`);
  }
  const baselineText = gitText(supervisorRoot, [
    "show",
    `${policy.sourceCommit}:${policy.path}`,
  ]);
  const candidateText = readFileSync(candidatePath, "utf8");
  const requireFromCandidate = createRequire(resolve(candidate, "package.json"));
  const ts = requireFromCandidate("typescript");
  const seen = new Set();

  for (const entry of policy.methods) {
    if (
      !entry ||
      typeof entry.name !== "string" ||
      !/^[a-f0-9]{64}$/.test(entry.sha256 ?? "")
    ) {
      throw new Error("lockedCombatSimulation method 条目格式错误");
    }
    if (seen.has(entry.name)) throw new Error(`锁定方法重复: ${entry.name}`);
    seen.add(entry.name);

    const baselineMethod = extractClassMethodSource(
      ts,
      baselineText,
      policy.path,
      "CombatSimulation",
      entry.name,
    );
    const baselineHash = sha256Text(baselineMethod);
    if (baselineHash !== entry.sha256) {
      throw new Error(
        `${entry.name}: manifest hash ${entry.sha256} != S 基线 ${baselineHash}`,
      );
    }

    const candidateMethod = extractClassMethodSource(
      ts,
      candidateText,
      policy.path,
      "CombatSimulation",
      entry.name,
    );
    const candidateHash = sha256Text(candidateMethod);
    if (candidateHash !== entry.sha256) {
      throw new Error(
        `${entry.name}: I 越权改动，hash ${candidateHash} != 锁定 ${entry.sha256}`,
      );
    }
  }
}

function extractClassMethodSource(ts, text, path, className, methodName) {
  const sourceFile = ts.createSourceFile(
    path,
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  if (sourceFile.parseDiagnostics.length > 0) {
    throw new Error(`${path}: TypeScript parse diagnostics ${sourceFile.parseDiagnostics.length}`);
  }
  const classNode = sourceFile.statements.find(
    (node) => ts.isClassDeclaration(node) && node.name?.text === className,
  );
  if (!classNode) throw new Error(`${path}: 缺少 class ${className}`);
  const matches = classNode.members.filter(
    (node) =>
      ts.isMethodDeclaration(node) &&
      node.name !== undefined &&
      node.name.getText(sourceFile) === methodName,
  );
  if (matches.length !== 1) {
    throw new Error(`${path}: ${className}.${methodName} 命中 ${matches.length} 次`);
  }
  const method = matches[0];
  return text.slice(method.getStart(sourceFile), method.end);
}

function safeWriteJson(path, value) {
  for (const directory of [
    resolve(supervisorRoot, "reports"),
    resolve(supervisorRoot, "reports/t7b"),
    reportDir,
  ]) {
    if (existsSync(directory)) {
      const stat = lstatSync(directory);
      if (!stat.isDirectory() || stat.isSymbolicLink()) {
        fail(`报告目录不是可信普通目录: ${directory}`);
      }
    } else {
      mkdirSync(directory);
    }
  }
  if (existsSync(path)) {
    const stat = lstatSync(path);
    if (!stat.isFile() || stat.isSymbolicLink()) fail(`报告路径不是普通文件: ${path}`);
  }
  const temporary = `${path}.tmp-${process.pid}`;
  writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx" });
  renameSync(temporary, path);
}

function sha256(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function sha256Text(value) {
  return createHash("sha256").update(value).digest("hex");
}

function gitText(cwd, gitArgs) {
  const result = spawnSync("git", gitArgs, {
    cwd,
    encoding: "utf8",
    env: GIT_ENV,
    shell: false,
    maxBuffer: 128 * 1024 * 1024,
  });
  if (result.status !== 0) fail(`git ${gitArgs.join(" ")} failed`);
  return result.stdout.trim();
}

function gitBuffer(cwd, gitArgs) {
  const result = spawnSync("git", gitArgs, {
    cwd,
    encoding: null,
    env: GIT_ENV,
    shell: false,
    maxBuffer: 128 * 1024 * 1024,
  });
  if (result.status !== 0) fail(`git ${gitArgs.join(" ")} failed`);
  return result.stdout ?? Buffer.alloc(0);
}

function parseArgs(argv) {
  const parsed = { target: undefined };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--target") parsed.target = argv[++index];
    else fail(`未知参数: ${arg}`);
  }
  return parsed;
}

function fail(message) {
  console.error(`✗ FAIL · T7b quality gate: ${message}`);
  process.exit(1);
}
