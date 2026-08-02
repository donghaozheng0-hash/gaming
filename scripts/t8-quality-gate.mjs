#!/usr/bin/env node
/** T8-INF-01 可信工程门禁。最高只生成 ENGINEER_GATE_PASS。 */
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";

const supervisorRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = readJson(resolve(supervisorRoot, "acceptance/iterations/T8/manifest.json"));
const contract = readJson(resolve(supervisorRoot, "acceptance/iterations/T8/contract.json"));
const args = parseArgs(process.argv.slice(2));
if (args.target === undefined) fail("用法: t8-quality-gate.mjs --target <engineer-worktree>");

const target = resolve(args.target);
const engineerCommit = gitText(target, ["rev-parse", "HEAD"]);
const engineerTree = gitText(target, ["rev-parse", "HEAD^{tree}"]);
const supervisorCommit = gitText(supervisorRoot, ["rev-parse", "HEAD"]);
const supervisorTree = gitText(supervisorRoot, ["rev-parse", "HEAD^{tree}"]);
const reportDir = resolve(supervisorRoot, "reports/t8", engineerCommit);
const temporaryRoot = mkdtempSync(resolve(tmpdir(), "futa-t8-gate-"));
const candidate = resolve(temporaryRoot, "candidate");
const results = [];
const startedAt = new Date().toISOString();
let worktreeAdded = false;
process.once("exit", cleanup);

runStage("role boundary", process.execPath, [
  resolve(supervisorRoot, "scripts/verify-t8-boundary.mjs"),
  "--target",
  target,
  "--expected-head",
  engineerCommit,
], supervisorRoot);

runStage("fresh candidate checkout", "git", ["worktree", "add", "--detach", candidate, engineerCommit], target);
worktreeAdded = true;
stage("fresh candidate binding", () => {
  if (gitText(candidate, ["rev-parse", "HEAD"]) !== engineerCommit) throw new Error("candidate HEAD 漂移");
  if (gitText(candidate, ["rev-parse", "HEAD^{tree}"]) !== engineerTree) throw new Error("candidate tree 漂移");
  if (gitText(candidate, ["status", "--porcelain=v1"], true) !== "") throw new Error("candidate 不 clean");
});

runStage(
  "trusted dependency install",
  "npm",
  ["ci", "--ignore-scripts", "--no-audit", "--no-fund"],
  candidate,
);

stage("locked T8 gate shape", () => {
  const path = resolve(candidate, "tests/t8.infinite.gate.test.ts");
  const text = readFileSync(path, "utf8");
  const count = [...text.matchAll(/\bit\s*\(/g)].length;
  if (count !== manifest.testPolicy.expectedT8TestCount) {
    throw new Error(`T8 gate 用例数 ${count} != ${manifest.testPolicy.expectedT8TestCount}`);
  }
  if (/\.(?:skip|skipIf|todo|only)\s*\(/.test(text)) throw new Error("T8 gate 含 skip/todo/only");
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
  const patterns = [
    ["as any", /\bas\s+any\b/],
    ["@ts-ignore", /@ts-ignore/],
    ["Math.random", /\bMath\.random\s*\(/],
    ["Date.now", /\bDate\.now\s*\(/],
    ["performance.now", /\bperformance\.now\s*\(/],
    ["TODO/FIXME", /\b(?:TODO|FIXME)\b/],
  ];
  for (const path of manifest.engineerAllowedPaths) {
    const absolute = resolve(candidate, path);
    if (!existsSync(absolute)) continue;
    const text = readFileSync(absolute, "utf8");
    for (const [label, regex] of patterns) {
      if (regex.test(text)) throw new Error(`${path}: 禁止 ${label}`);
    }
  }
  const combined = manifest.engineerAllowedPaths
    .filter((path) => existsSync(resolve(candidate, path)))
    .map((path) => readFileSync(resolve(candidate, path), "utf8"))
    .join("\n");
  if (/(?:主线|主流程|主进度)[^\n]{0,20}\b\d+-\d+\b|\b\d+-\d+\b[^\n]{0,20}(?:主线|主流程|主进度)/.test(combined)) {
    throw new Error("发现 1-x 主线语义，违反 R9");
  }
});

runStage("balance", "npm", ["run", "balance"], candidate);
runStage("isolation", process.execPath, [resolve(supervisorRoot, "scripts/check-isolation.mjs")], candidate);
runStage("config tables", process.execPath, [resolve(supervisorRoot, "scripts/check-config.mjs")], candidate);
runStage("typescript", "npm", ["run", "check"], candidate);

stage("t8 infinite gate", () => {
  const summary = runVitest(["tests/t8.infinite.gate.test.ts"]);
  assertVitest(summary, manifest.testPolicy.expectedT8TestCount);
});

stage("full regression", () => {
  const summary = runVitest([]);
  assertVitest(summary, manifest.testPolicy.expectedFullTestCount);
});

runStage("build", "npm", ["run", "build"], candidate);

const report = {
  schemaVersion: 1,
  taskId: manifest.taskId,
  status: "ENGINEER_GATE_PASS",
  pass: true,
  finalAcceptancePass: false,
  startedAt,
  completedAt: new Date().toISOString(),
  sourceCommit: manifest.sourceCommit,
  supervisorCommit,
  supervisorTree,
  engineerCommit,
  engineerTree,
  contractSha256: sha256(resolve(supervisorRoot, "acceptance/iterations/T8/contract.json")),
  manifestSha256: sha256(resolve(supervisorRoot, "acceptance/iterations/T8/manifest.json")),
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
  try {
    return JSON.parse(result.stdout);
  } catch {
    throw new Error(`无法解析 vitest JSON:\n${result.stdout.slice(0, 2000)}`);
  }
}

function assertVitest(summary, expected) {
  const total = numberField(summary, "numTotalTests");
  const passed = numberField(summary, "numPassedTests");
  const failed = numberField(summary, "numFailedTests");
  const pending = numberField(summary, "numPendingTests");
  const todo = numberField(summary, "numTodoTests");
  if (total !== expected || passed !== expected || failed !== 0 || pending !== 0 || todo !== 0) {
    throw new Error(`vitest total=${total} passed=${passed} failed=${failed} pending=${pending} todo=${todo}; expected=${expected}`);
  }
}

function numberField(value, key) {
  const field = value?.[key];
  if (typeof field !== "number") throw new Error(`vitest JSON 缺少 ${key}`);
  return field;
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
  if (worktreeAdded) {
    spawnSync("git", ["worktree", "remove", "--force", candidate], { cwd: target, stdio: "ignore" });
  }
  if (existsSync(temporaryRoot)) rmSync(temporaryRoot, { recursive: true, force: true });
}

function fail(message) {
  console.error(`✗ FAIL · ${message}`);
  process.exit(1);
}
