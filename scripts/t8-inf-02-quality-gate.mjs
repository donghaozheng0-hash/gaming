#!/usr/bin/env node
/** T8-INF-02 可信工程门禁。最高只生成 ENGINEER_GATE_PASS。 */
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const supervisorRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = resolve(supervisorRoot, "acceptance/iterations/T8-INF-02/manifest.json");
const contractPath = resolve(supervisorRoot, "acceptance/iterations/T8-INF-02/contract.json");
const manifest = readJson(manifestPath);
const contract = readJson(contractPath);
const args = parseArgs(process.argv.slice(2));
if (args.target === undefined) fail("用法: t8-inf-02-quality-gate.mjs --target <engineer-worktree>");
if (manifest.status !== "SPEC_LOCKED" || contract.status !== "SPEC_LOCKED") fail("监督包尚未锁定");

const target = resolve(args.target);
const engineerCommit = gitText(target, ["rev-parse", "HEAD"]);
const engineerTree = gitText(target, ["rev-parse", "HEAD^{tree}"]);
const supervisorCommit = gitText(supervisorRoot, ["rev-parse", "HEAD"]);
const supervisorTree = gitText(supervisorRoot, ["rev-parse", "HEAD^{tree}"]);
const reportDir = resolve(supervisorRoot, "reports/t8-inf-02", engineerCommit);
const temporaryRoot = mkdtempSync(resolve(tmpdir(), "futa-t8-inf-02-gate-"));
const candidate = resolve(temporaryRoot, "candidate");
const results = [];
const startedAt = new Date().toISOString();
let worktreeAdded = false;
process.once("exit", cleanup);

runStage("role boundary", process.execPath, [
  resolve(supervisorRoot, "scripts/verify-t8-inf-02-boundary.mjs"),
  "--target", target,
  "--expected-head", engineerCommit,
], supervisorRoot);
runStage("fresh candidate checkout", "git", ["worktree", "add", "--detach", candidate, engineerCommit], target);
worktreeAdded = true;
stage("fresh candidate binding", () => {
  if (gitText(candidate, ["rev-parse", "HEAD"]) !== engineerCommit) throw new Error("candidate HEAD 漂移");
  if (gitText(candidate, ["rev-parse", "HEAD^{tree}"]) !== engineerTree) throw new Error("candidate tree 漂移");
  if (gitText(candidate, ["status", "--porcelain=v1"], true) !== "") throw new Error("candidate 不 clean");
});
runStage("trusted dependency install", "npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], candidate);

stage("locked mobile gate shape", () => {
  const text = readFileSync(resolve(candidate, "tests/t8.mobile.gate.test.ts"), "utf8");
  const count = [...text.matchAll(/\bit\s*\(/g)].length;
  if (count !== manifest.testPolicy.expectedMobileTestCount) throw new Error(`mobile gate ${count} != ${manifest.testPolicy.expectedMobileTestCount}`);
  if (/\.(?:skip|skipIf|todo|only)\s*\(/.test(text)) throw new Error("mobile gate 含 skip/todo/only");
});
stage("required deliverables", () => {
  for (const path of manifest.requiredDeliverables) {
    const absolute = resolve(candidate, path);
    if (!existsSync(absolute)) throw new Error(`缺少 ${path}`);
    const stat = lstatSync(absolute);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(`${path} 必须是普通文件`);
    if (readFileSync(absolute, "utf8").trim().length < 80) throw new Error(`${path} 疑似空占位`);
  }
});
stage("forbidden patterns", () => {
  const sources = new Map(manifest.engineerAllowedPaths
    .filter((path) => existsSync(resolve(candidate, path)))
    .map((path) => [path, readFileSync(resolve(candidate, path), "utf8")]));
  const combined = [...sources.values()].join("\n");
  const commonPatterns = [
    ["as any", /\bas\s+any\b/], ["@ts-ignore", /@ts-ignore/],
    ["random/wall clock", /\bMath\.random\s*\(|\b(?:Date|performance)\.now\s*\(/],
    ["TODO/FIXME", /\b(?:TODO|FIXME)\b/],
  ];
  for (const [label, regex] of commonPatterns) if (regex.test(combined)) throw new Error(`禁止 ${label}`);
  if (/\b(?:390|844|1280|720)\b/.test(combined)) throw new Error("禁止精确 viewport 特判");
  if (/\b(?:navigator|userAgent|localStorage|sessionStorage)\b|\bwx\s*\./.test(combined)) throw new Error("禁止设备/平台 API 特判");
  const framing = [...sources.entries()].filter(([path]) => path.startsWith("src/render/")).map(([, text]) => text).join("\n");
  if (/\b(?:window|document)\b/.test(framing)) throw new Error("framing 禁止浏览器全局");
});

runStage("balance", "npm", ["run", "balance"], candidate);
runStage("isolation", process.execPath, [resolve(supervisorRoot, "scripts/check-isolation.mjs")], candidate);
runStage("config tables", process.execPath, [resolve(supervisorRoot, "scripts/check-config.mjs")], candidate);
runStage("typescript", "npm", ["run", "check"], candidate);
stage("t8 mobile gate", () => assertVitest(runVitest(["tests/t8.mobile.gate.test.ts"]), manifest.testPolicy.expectedMobileTestCount));
stage("prior t8 infinite gate", () => assertVitest(runVitest(["tests/t8.infinite.gate.test.ts"]), manifest.testPolicy.expectedPriorT8TestCount));
stage("full regression", () => assertVitest(runVitest([]), manifest.testPolicy.expectedFullTestCount));
runStage("build", "npm", ["run", "build"], candidate);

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
  contractSha256: sha256(contractPath),
  manifestSha256: sha256(manifestPath),
  testPolicy: contract.testPolicy,
  remainingFinalStages: manifest.finalAcceptanceStages,
  results,
};
safeWriteJson(resolve(reportDir, "engineer-gate.json"), report);
console.log(`✓ ENGINEER_GATE_PASS · ${engineerCommit}`);
console.log(`report: ${resolve(reportDir, "engineer-gate.json")}`);

function stage(name, fn) {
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
  const result = spawnSync(command, commandArgs, {
    cwd,
    encoding: "utf8",
    env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
    shell: false,
    maxBuffer: 128 * 1024 * 1024,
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

function runVitest(paths) {
  const executable = resolve(candidate, "node_modules/.bin/vitest");
  const result = spawnSync(executable, ["run", ...paths, "--reporter=json"], {
    cwd: candidate,
    encoding: "utf8",
    env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
    shell: false,
    maxBuffer: 128 * 1024 * 1024,
  });
  if (result.status !== 0) throw new Error(`vitest exited ${result.status ?? 1}\n${result.stderr || result.stdout}`);
  return JSON.parse(result.stdout);
}

function assertVitest(summary, expected) {
  const values = [summary.numTotalTests, summary.numPassedTests, summary.numFailedTests, summary.numPendingTests, summary.numTodoTests];
  if (values.some((value) => typeof value !== "number")) throw new Error("vitest JSON 字段缺失");
  if (values[0] !== expected || values[1] !== expected || values[2] !== 0 || values[3] !== 0 || values[4] !== 0) {
    throw new Error(`vitest total=${values[0]} passed=${values[1]} failed=${values[2]} pending=${values[3]} todo=${values[4]}; expected=${expected}`);
  }
}

function writeFailure(name) {
  safeWriteJson(resolve(reportDir, "engineer-gate.partial.json"), {
    schemaVersion: 1,
    taskId: manifest.taskId,
    status: "ENGINEER_GATE_FAIL",
    pass: false,
    failedStage: name,
    startedAt,
    failedAt: new Date().toISOString(),
    supervisorCommit,
    supervisorTree,
    engineerCommit,
    engineerTree,
    results,
  });
  fail(`工程门禁失败: ${name}`);
}

function safeWriteJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx" });
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function sha256(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function parseArgs(values) {
  const parsed = {};
  for (let index = 0; index < values.length; index += 1) {
    if (values[index] === "--target") parsed.target = values[++index];
    else fail(`未知参数: ${values[index]}`);
  }
  return parsed;
}

function gitText(cwd, args, allowEmpty = false) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" } });
  if (result.status !== 0) fail(`git ${args.join(" ")} 失败: ${result.stderr}`);
  const text = result.stdout.trim();
  if (!allowEmpty && text === "") fail(`git ${args.join(" ")} 返回空`);
  return text;
}

function cleanup() {
  if (worktreeAdded) spawnSync("git", ["worktree", "remove", "--force", candidate], { cwd: target, stdio: "ignore" });
  if (existsSync(temporaryRoot)) rmSync(temporaryRoot, { recursive: true, force: true });
}

function fail(message) {
  console.error(`✗ FAIL · ${message}`);
  process.exit(1);
}
