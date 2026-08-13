#!/usr/bin/env node
/** BATTLE-VISUAL-MVP-01 可信工程门。最高只生成 ENGINEER_GATE_PASS。 */
import { createHash } from "node:crypto";
import {
  existsSync,
  lstatSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TASK_ID = "BATTLE-VISUAL-MVP-01";
const EXPECTED_ENGINEER_STAGES = [
  "role boundary",
  "fresh candidate checkout",
  "fresh candidate binding",
  "trusted dependency install",
  "locked visual gate shape",
  "required deliverables",
  "forbidden patterns",
  "balance",
  "isolation",
  "config tables",
  "typescript",
  "battle visual gate",
  "prior 124 regression",
  "full 138 regression",
  "production build",
  "fresh candidate unchanged",
];
const supervisorRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = resolve(supervisorRoot, `acceptance/iterations/${TASK_ID}/manifest.json`);
const contractPath = resolve(supervisorRoot, `acceptance/iterations/${TASK_ID}/contract.json`);
const manifest = readJson(manifestPath);
const contract = readJson(contractPath);
const args = parseArgs(process.argv.slice(2));
if (args.target === undefined) fail("用法: battle-visual-mvp-01-quality-gate.mjs --target <engineer-worktree>");
verifyLockedPackageShape();

const target = resolve(args.target);
const engineerCommit = gitText(target, ["rev-parse", "HEAD"]);
const engineerTree = gitText(target, ["rev-parse", "HEAD^{tree}"]);
const supervisorCommit = gitText(supervisorRoot, ["rev-parse", "HEAD"]);
const supervisorTree = gitText(supervisorRoot, ["rev-parse", "HEAD^{tree}"]);
const contractSha256 = sha256(contractPath);
const manifestSha256 = sha256(manifestPath);
const reportDir = resolve(supervisorRoot, "reports/battle-visual-mvp-01", engineerCommit);
const reportPath = resolve(reportDir, "engineer-gate.json");
if (existsSync(reportPath)) fail(`最终报告已存在，拒绝覆盖: ${reportPath}`);

const temporaryRoot = mkdtempSync(resolve(tmpdir(), "futa-battle-visual-mvp-01-gate-"));
const candidate = resolve(temporaryRoot, "candidate");
const results = [];
const startedAt = new Date().toISOString();
let worktreeAdded = false;
let finalized = false;
process.once("exit", cleanupSync);

runStage("role boundary", process.execPath, [
  resolve(supervisorRoot, "scripts/verify-battle-visual-mvp-01-boundary.mjs"),
  "--target", target,
  "--expected-head", engineerCommit,
  "--expected-tree", engineerTree,
], supervisorRoot);
runStage("fresh candidate checkout", "git", ["worktree", "add", "--detach", candidate, engineerCommit], target);
worktreeAdded = true;
stage("fresh candidate binding", () => assertCandidateUnchanged("fresh checkout"));
runStage("trusted dependency install", "npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], candidate);

stage("locked visual gate shape", () => {
  const path = resolve(candidate, manifest.testPolicy.incrementalTestPath);
  const text = readFileSync(path, "utf8");
  const count = [...text.matchAll(/\bit\s*\(/g)].length;
  if (count !== manifest.testPolicy.expectedIncrementalTestCount) {
    throw new Error(`visual gate ${count} != ${manifest.testPolicy.expectedIncrementalTestCount}`);
  }
  if (/\.(?:skip|skipIf|todo|only)\s*\(/.test(text)) throw new Error("visual gate 含 skip/todo/only");
});
stage("required deliverables", () => {
  for (const path of manifest.requiredDeliverables) {
    const absolute = resolve(candidate, path);
    if (!existsSync(absolute)) throw new Error(`缺少 ${path}`);
    const stat = lstatSync(absolute);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(`${path} 必须是普通文件`);
    if (readFileSync(absolute, "utf8").trim().length < 120) throw new Error(`${path} 疑似空占位`);
  }
});
stage("forbidden patterns", () => {
  const sources = new Map(manifest.engineerAllowedPaths.map((path) => {
    const diff = gitText(target, ["diff", "--unified=0", "--no-color", supervisorCommit, engineerCommit, "--", path], true);
    const added = diff.split("\n")
      .filter((line) => line.startsWith("+") && !line.startsWith("+++"))
      .map((line) => line.slice(1))
      .join("\n");
    return [path, { raw: added, code: stripCommentsAndStrings(added) }];
  }));
  const combinedRaw = [...sources.values()].map((source) => source.raw).join("\n");
  const combinedCode = [...sources.values()].map((source) => source.code).join("\n");
  const rawPatterns = [
    ["@ts-ignore", /@ts-ignore/],
    ["TODO/FIXME", /\b(?:TODO|FIXME)\b/],
  ];
  for (const [label, regex] of rawPatterns) if (regex.test(combinedRaw)) throw new Error(`禁止 ${label}`);
  const patterns = [
    ["as any", /\bas\s+any\b/],
    ["random/wall clock", /\bMath\.random\s*\(|\b(?:Date|performance)\.now\s*\(/],
    ["dynamic/canvas texture", /\b(?:DynamicTexture|CanvasTexture)\b/],
    ["platform sniff", /\bwx\s*(?:\.|\[)|\b(?:navigator|userAgent)\b/],
    ["HTML injection", /\b(?:innerHTML|insertAdjacentHTML)\b/],
    ["silent catch", /catch\s*(?:\([^)]*\))?\s*\{\s*\}/],
  ];
  for (const [label, regex] of patterns) if (regex.test(combinedCode)) throw new Error(`禁止 ${label}`);
  for (const [path, source] of sources) {
    if (path.startsWith("src/render/") && /\b(?:window|document)\b/.test(source.code)) {
      throw new Error(`${path}: production render 禁止 DOM/window/document`);
    }
  }
});

runStage("balance", "npm", ["run", "balance"], candidate);
runStage("isolation", process.execPath, [resolve(candidate, "scripts/check-isolation.mjs")], candidate);
runStage("config tables", process.execPath, [resolve(candidate, "scripts/check-config.mjs")], candidate);
runStage("typescript", "npm", ["run", "check"], candidate);
stage("battle visual gate", () => {
  assertVitest(
    runVitest([manifest.testPolicy.incrementalTestPath]),
    manifest.testPolicy.expectedIncrementalTestCount,
  );
});
stage("prior 124 regression", () => {
  const prior = readdirSync(resolve(candidate, "tests"))
    .filter((name) => name.endsWith(".test.ts") && `tests/${name}` !== manifest.testPolicy.incrementalTestPath)
    .map((name) => `tests/${name}`)
    .sort();
  assertVitest(runVitest(prior), manifest.testPolicy.baselineFullTestCount);
});
stage("full 138 regression", () => assertVitest(runVitest([]), manifest.testPolicy.expectedFullTestCount));
runStage("production build", "npm", ["run", "build"], candidate);
stage("fresh candidate unchanged", () => {
  assertCandidateUnchanged("gate completion");
  assertSupervisorPackageUnchanged();
});

if (results.length !== manifest.engineerGateStages.length ||
    results.some((item, index) => item.name !== manifest.engineerGateStages[index] || item.pass !== true)) {
  fail("工程门阶段数量、顺序或结果未与 manifest 完全绑定");
}

finalizeCandidate();
const report = {
  schemaVersion: 1,
  taskId: manifest.taskId,
  status: "ENGINEER_GATE_PASS",
  pass: true,
  finalAcceptancePass: false,
  platformClaim: manifest.browserEvidence.platformClaim,
  startedAt,
  completedAt: new Date().toISOString(),
  sourceCommit: manifest.sourceCommit,
  supervisorCommit,
  supervisorTree,
  engineerCommit,
  engineerTree,
  contractSha256,
  manifestSha256,
  testPolicy: contract.testPolicy,
  remainingFinalStages: manifest.finalAcceptanceStages,
  cleanup: { candidateRemoved: true, temporaryRootRemoved: true },
  results,
};
safeWriteJsonAtomic(reportPath, report);
console.log(`✓ ENGINEER_GATE_PASS · ${engineerCommit}`);
console.log(`report: ${reportPath}`);

function verifyLockedPackageShape() {
  if (manifest.taskId !== TASK_ID || contract.taskId !== TASK_ID) fail("taskId 漂移");
  if (manifest.status !== "SPEC_LOCKED" || contract.status !== "SPEC_LOCKED") fail("监督包尚未锁定");
  if (manifest.sourceCommit !== "d772c1c8532638ff8e313c7044aa9ead398f3af6" ||
      contract.sourceCommit !== manifest.sourceCommit) fail("source 漂移");
  if (manifest.testPolicy.incrementalTestPath !== "tests/battle.visual.mvp.gate.test.ts") fail("视觉 gate 路径漂移");
  if (manifest.testPolicy.expectedIncrementalTestCount !== 14 ||
      manifest.testPolicy.baselineFullTestCount !== 124 ||
      manifest.testPolicy.expectedFullTestCount !== 138) fail("14/124/138 测试策略漂移");
  if (JSON.stringify(manifest.engineerGateStages) !== JSON.stringify(EXPECTED_ENGINEER_STAGES)) {
    fail("engineerGateStages 必须精确为锁定 16 阶段");
  }
}

function stage(name, fn) {
  ensureExpectedStage(name);
  try {
    fn();
    results.push({ name, pass: true });
    console.log(`✓ PASS · ${name}`);
  } catch (error) {
    results.push({ name, pass: false, detail: error instanceof Error ? error.message : String(error) });
    writeFailure(name);
  }
}

function runStage(name, command, commandArgs, cwd) {
  ensureExpectedStage(name);
  const result = spawnSync(command, commandArgs, {
    cwd,
    encoding: "utf8",
    shell: false,
    maxBuffer: 128 * 1024 * 1024,
    env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) {
    results.push({ name, pass: false, detail: `${command} exited ${result.status ?? 1}` });
    writeFailure(name);
  }
  results.push({ name, pass: true });
  console.log(`✓ PASS · ${name}`);
}

function ensureExpectedStage(name) {
  const expected = manifest.engineerGateStages[results.length];
  if (expected !== name) fail(`stage 顺序漂移: expected=${String(expected)} actual=${name}`);
}

function runVitest(paths) {
  const executable = resolve(candidate, "node_modules/.bin/vitest");
  const result = spawnSync(executable, ["run", ...paths, "--reporter=json"], {
    cwd: candidate,
    encoding: "utf8",
    shell: false,
    maxBuffer: 128 * 1024 * 1024,
    env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
  });
  if (result.status !== 0) throw new Error(`vitest exited ${result.status ?? 1}\n${result.stderr || result.stdout}`);
  try { return JSON.parse(result.stdout); }
  catch (error) { throw new Error(`vitest JSON 解析失败: ${error instanceof Error ? error.message : String(error)}`); }
}

function assertVitest(summary, expected) {
  const values = [
    summary.numTotalTests,
    summary.numPassedTests,
    summary.numFailedTests,
    summary.numPendingTests,
    summary.numTodoTests,
  ];
  if (values.some((value) => typeof value !== "number")) throw new Error("vitest JSON 字段缺失");
  if (values[0] !== expected || values[1] !== expected || values[2] !== 0 || values[3] !== 0 || values[4] !== 0) {
    throw new Error(`vitest total=${values[0]} passed=${values[1]} failed=${values[2]} pending=${values[3]} todo=${values[4]}; expected=${expected}`);
  }
}

function assertCandidateUnchanged(label) {
  if (gitText(candidate, ["rev-parse", "HEAD"]) !== engineerCommit) throw new Error(`${label}: candidate HEAD 漂移`);
  if (gitText(candidate, ["rev-parse", "HEAD^{tree}"]) !== engineerTree) throw new Error(`${label}: candidate tree 漂移`);
  const status = gitText(candidate, ["status", "--porcelain=v2", "--untracked-files=all"], true);
  if (status !== "") throw new Error(`${label}: candidate 产生 tracked/untracked 污染:\n${status}`);
}

function assertSupervisorPackageUnchanged() {
  if (gitText(supervisorRoot, ["rev-parse", "HEAD"]) !== supervisorCommit ||
      gitText(supervisorRoot, ["rev-parse", "HEAD^{tree}"]) !== supervisorTree ||
      sha256(contractPath) !== contractSha256 || sha256(manifestPath) !== manifestSha256) {
    throw new Error("gate 运行期间 supervisor commit/tree/contract/manifest 漂移");
  }
  const status = gitText(supervisorRoot, ["status", "--porcelain=v2", "--untracked-files=all"], true);
  if (status !== "") throw new Error(`gate 运行期间 supervisor worktree 产生非 ignored 污染:\n${status}`);
}

function writeFailure(name) {
  cleanupSync();
  finalized = !worktreeAdded && !existsSync(temporaryRoot);
  safeWriteJsonAtomic(nextPartialReportPath(), {
    schemaVersion: 1,
    taskId: manifest.taskId,
    status: "ENGINEER_GATE_FAIL",
    pass: false,
    finalAcceptancePass: false,
    failedStage: name,
    startedAt,
    failedAt: new Date().toISOString(),
    sourceCommit: manifest.sourceCommit,
    supervisorCommit,
    supervisorTree,
    engineerCommit,
    engineerTree,
    contractSha256,
    manifestSha256,
    cleanup: { candidateRemoved: !worktreeAdded, temporaryRootRemoved: !existsSync(temporaryRoot), certified: finalized },
    results,
  });
  fail(`工程门失败: ${name}`);
}

function nextPartialReportPath() {
  for (let attempt = 1; attempt <= 999; attempt += 1) {
    const path = resolve(reportDir, `engineer-gate.partial-${String(attempt).padStart(3, "0")}.json`);
    if (!existsSync(path)) return path;
  }
  fail("工程门失败报告超过 999 份，拒绝覆盖");
}

function finalizeCandidate() {
  if (worktreeAdded) {
    const removed = spawnSync("git", ["worktree", "remove", "--force", candidate], {
      cwd: target,
      encoding: "utf8",
      env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
    });
    if (removed.status !== 0) throw new Error(`无法移除 candidate: ${removed.stderr}`);
    worktreeAdded = false;
  }
  rmSync(temporaryRoot, { recursive: true, force: true });
  if (existsSync(temporaryRoot)) throw new Error("temporary root 未清理");
  finalized = true;
}

function cleanupSync() {
  if (finalized) return;
  if (worktreeAdded) {
    const removed = spawnSync("git", ["worktree", "remove", "--force", candidate], { cwd: target, stdio: "ignore" });
    if (removed.status === 0) worktreeAdded = false;
  }
  if (existsSync(temporaryRoot)) rmSync(temporaryRoot, { recursive: true, force: true });
}

function stripCommentsAndStrings(source) {
  let out = "";
  let state = "code";
  let quote = "";
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    const next = source[index + 1];
    if (state === "line") {
      if (char === "\n") { state = "code"; out += "\n"; } else out += " ";
    } else if (state === "block") {
      if (char === "*" && next === "/") { out += "  "; index += 1; state = "code"; }
      else out += char === "\n" ? "\n" : " ";
    } else if (state === "string") {
      if (char === "\\") { out += "  "; index += 1; }
      else if (char === quote) { out += " "; state = "code"; }
      else out += char === "\n" ? "\n" : " ";
    } else if (char === "/" && next === "/") { out += "  "; index += 1; state = "line"; }
    else if (char === "/" && next === "*") { out += "  "; index += 1; state = "block"; }
    else if (char === "\"" || char === "'" || char === "`") { quote = char; out += " "; state = "string"; }
    else out += char;
  }
  return out;
}

function safeWriteJsonAtomic(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.tmp-${process.pid}-${Date.now()}`;
  writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx", mode: 0o600 });
  try { linkSync(temporary, path); }
  catch (error) { rmSync(temporary, { force: true }); throw error; }
  unlinkSync(temporary);
}
function readJson(path) {
  if (!existsSync(path)) fail(`缺少锁定监督文件: ${path}`);
  try { return JSON.parse(readFileSync(path, "utf8")); }
  catch (error) { fail(`JSON 解析失败 ${path}: ${error instanceof Error ? error.message : String(error)}`); }
}
function sha256(path) { return createHash("sha256").update(readFileSync(path)).digest("hex"); }
function parseArgs(values) {
  const parsed = {};
  for (let index = 0; index < values.length; index += 1) {
    if (values[index] === "--target") {
      const value = values[++index];
      if (value === undefined || value.startsWith("--")) fail("--target 缺少参数");
      parsed.target = value;
    } else fail(`未知参数: ${values[index]}`);
  }
  return parsed;
}
function gitText(cwd, commandArgs, allowEmpty = false) {
  const result = spawnSync("git", commandArgs, { cwd, encoding: "utf8", env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" } });
  if (result.status !== 0) fail(`git ${commandArgs.join(" ")} 失败: ${result.stderr}`);
  const text = result.stdout.trim();
  if (!allowEmpty && text === "") fail(`git ${commandArgs.join(" ")} 返回空`);
  return text;
}
function fail(message) { console.error(`✗ FAIL · ${message}`); process.exit(1); }
