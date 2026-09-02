#!/usr/bin/env node
/** MAP-RUNTIME-FOUNDATION-01 可信工程门。最高只生成 ENGINEER_GATE_PASS。 */
import { createHash } from "node:crypto";
import {
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  readdirSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TASK_ID = "MAP-RUNTIME-FOUNDATION-01";
const EXPECTED_STAGES = [
  "role boundary",
  "fresh candidate checkout",
  "fresh candidate binding",
  "trusted dependency install",
  "locked map gate shape",
  "required deliverables",
  "forbidden patterns",
  "balance baseline",
  "isolation",
  "config tables",
  "typescript",
  "map runtime foundation gate",
  "prior 138 regression",
  "full 158 regression",
  "production build",
  "fresh candidate unchanged",
];
const ALLOWED_IGNORED_PREFIXES = ["!! dist/", "!! node_modules/", "!! reports/"];
const supervisorRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = resolve(supervisorRoot, `acceptance/iterations/${TASK_ID}/manifest.json`);
const contractPath = resolve(supervisorRoot, `acceptance/iterations/${TASK_ID}/contract.json`);
const manifest = readJson(manifestPath);
const contract = readJson(contractPath);
const lockedContractSha256 = sha256(contractPath);
const lockedManifestSha256 = sha256(manifestPath);
const args = parseArgs(process.argv.slice(2));
if (args.target === undefined) failNow("用法: map-runtime-foundation-01-quality-gate.mjs --target <engineer-worktree>");
verifyLockedPackageShape();

const target = resolve(args.target);
const engineerCommit = gitText(target, ["rev-parse", "HEAD"]);
const engineerTree = gitText(target, ["rev-parse", "HEAD^{tree}"]);
const supervisorCommit = gitText(supervisorRoot, ["rev-parse", "HEAD"]);
const supervisorTree = gitText(supervisorRoot, ["rev-parse", "HEAD^{tree}"]);
const reportDir = resolve(supervisorRoot, "reports/map-runtime-foundation-01", engineerCommit);
const reportPath = resolve(reportDir, "engineer-gate.json");
if (existsSync(reportPath)) failNow(`最终报告已存在，拒绝覆盖: ${reportPath}`);

const temporaryRoot = realpathSync(mkdtempSync(resolve(tmpdir(), "futa-map-runtime-foundation-01-gate-")));
const candidate = resolve(temporaryRoot, "candidate");
const results = [];
const startedAt = new Date().toISOString();
let worktreeAdded = false;
let finalized = false;
let terminationSignal = undefined;
let signalTerminationPromise = undefined;
let signalEscalationPromise = undefined;
let cleanupPromise = undefined;
let activeChild = undefined;
let currentStage = "initialization";
process.on("SIGINT", () => requestSignalTermination("SIGINT"));
process.on("SIGTERM", () => requestSignalTermination("SIGTERM"));
process.once("exit", cleanupSync);

try {
  await runStage("role boundary", process.execPath, [
    resolve(supervisorRoot, "scripts/verify-map-runtime-foundation-01-boundary.mjs"),
    "--target", target,
    "--expected-head", engineerCommit,
    "--expected-tree", engineerTree,
  ], supervisorRoot);
  await runStage("fresh candidate checkout", "git", ["worktree", "add", "--detach", candidate, engineerCommit], target);
  worktreeAdded = true;
  await stage("fresh candidate binding", () => assertCandidateBinding("fresh checkout"));
  await runStage("trusted dependency install", "npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], candidate);

  await stage("locked map gate shape", () => {
    const text = readFileSync(resolve(candidate, manifest.testPolicy.incrementalTestPath), "utf8");
    const count = [...text.matchAll(/\bit\s*\(/g)].length;
    if (count !== 20) throw new Error(`incremental gate count ${count} != 20`);
    if (/\.(?:skip|skipIf|todo|only)\s*\(/.test(text)) throw new Error("incremental gate 含 skip/todo/only");
    if (!text.includes("legacyFixtures") || !text.includes("deriveMapGenerationSpec")) {
      throw new Error("incremental gate 关键夹具漂移");
    }
  });
  await stage("required deliverables", () => {
    for (const path of manifest.requiredDeliverables) {
      const absolute = resolve(candidate, path);
      if (!existsSync(absolute)) throw new Error(`缺少 ${path}`);
      const stat = lstatSync(absolute);
      if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(`${path} 必须是普通文件`);
      if (readFileSync(absolute, "utf8").trim().length < 240) throw new Error(`${path} 疑似占位`);
    }
  });
  await stage("forbidden patterns", () => scanForbiddenEngineerAdditions());
  await runStage("balance baseline", "npm", ["run", "balance"], candidate);
  await runStage("isolation", process.execPath, [resolve(candidate, "scripts/check-isolation.mjs")], candidate);
  await runStage("config tables", process.execPath, [resolve(candidate, "scripts/check-config.mjs")], candidate);
  await runStage("typescript", "npm", ["run", "check"], candidate);
  await stage("map runtime foundation gate", async () => {
    assertVitest(await runVitest([manifest.testPolicy.incrementalTestPath]), 20);
  });
  await stage("prior 138 regression", async () => {
    const prior = readdirSync(resolve(candidate, "tests"))
      .filter((name) => name.endsWith(".test.ts") && `tests/${name}` !== manifest.testPolicy.incrementalTestPath)
      .map((name) => `tests/${name}`)
      .sort();
    assertVitest(await runVitest(prior), 138);
  });
  await stage("full 158 regression", async () => assertVitest(await runVitest([]), 158));
  await runStage("production build", "npm", ["run", "build"], candidate);
  await stage("fresh candidate unchanged", () => {
    assertCandidateBinding("gate completion");
    assertSupervisorUnchanged();
  });

  if (results.length !== EXPECTED_STAGES.length || results.some((item, index) => {
    return item.name !== EXPECTED_STAGES[index] || item.pass !== true;
  })) throw new Error("工程门阶段数量、顺序或结果漂移");

  await finalizeCandidate();
  assertSupervisorUnchanged();
  const report = {
    schemaVersion: 1,
    taskId: TASK_ID,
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
    contractSha256: lockedContractSha256,
    manifestSha256: lockedManifestSha256,
    testPolicy: manifest.testPolicy,
    remainingFinalStages: manifest.finalAcceptanceStages.slice(1),
    cleanup: { candidateRemoved: true, temporaryRootRemoved: true },
    results,
  };
  safeWriteJson(reportPath, report);
  console.log(`✓ ENGINEER_GATE_PASS · ${engineerCommit}`);
  console.log(`report: ${reportPath}`);
} catch (error) {
  if (terminationSignal !== undefined) {
    await finishSignalTermination();
  }
  const detail = error instanceof Error ? error.message : String(error);
  const cleanupDetail = await cleanupAsync();
  if (terminationSignal !== undefined) {
    await finishSignalTermination();
  }
  const combinedDetail = cleanupDetail === undefined ? detail : `${detail}; cleanup: ${cleanupDetail}`;
  writeFailureReport(combinedDetail);
  failNow(`${currentStage}: ${combinedDetail}`);
}

function verifyLockedPackageShape() {
  if (manifest.taskId !== TASK_ID || contract.taskId !== TASK_ID) failNow("taskId 漂移");
  if (manifest.status !== "SPEC_LOCKED" || contract.status !== "SPEC_LOCKED") failNow("监督包尚未锁定");
  if (manifest.sourceCommit !== "dc6de99f07b38413ce485e12e2b8324d39d69cc7" ||
      contract.sourceCommit !== manifest.sourceCommit) failNow("source 漂移");
  if (JSON.stringify(manifest.engineerGateStages) !== JSON.stringify(EXPECTED_STAGES)) failNow("engineerGateStages 漂移");
  if (manifest.testPolicy.expectedIncrementalTestCount !== 20 ||
      manifest.testPolicy.baselineFullTestCount !== 138 ||
      manifest.testPolicy.expectedFullTestCount !== 158) failNow("20/138/158 测试策略漂移");
}

async function stage(name, fn) {
  ensureExpectedStage(name);
  currentStage = name;
  try {
    await fn();
    results.push({ name, pass: true });
    console.log(`✓ PASS · ${name}`);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    results.push({ name, pass: false, detail });
    throw error;
  }
}

async function runStage(name, command, commandArgs, cwd) {
  ensureExpectedStage(name);
  currentStage = name;
  let result;
  try {
    result = await runChild(command, commandArgs, cwd);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    results.push({ name, pass: false, detail });
    throw error;
  }
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) {
    const detail = `${command} exited ${result.status ?? "null"}${result.signal === null ? "" : ` signal=${result.signal}`}`;
    results.push({ name, pass: false, detail });
    throw new Error(detail);
  }
  results.push({ name, pass: true });
  console.log(`✓ PASS · ${name}`);
}

function ensureExpectedStage(name) {
  const expected = EXPECTED_STAGES[results.length];
  if (expected !== name) throw new Error(`stage 顺序漂移 expected=${String(expected)} actual=${name}`);
}

async function runVitest(paths) {
  const executable = resolve(candidate, "node_modules/.bin/vitest");
  const result = await runChild(executable, ["run", ...paths, "--reporter=json"], candidate);
  if (result.status !== 0) throw new Error(`vitest exited ${result.status ?? 1}\n${result.stderr || result.stdout}`);
  try { return JSON.parse(result.stdout); }
  catch (error) { throw new Error(`vitest JSON 解析失败: ${error instanceof Error ? error.message : String(error)}`); }
}

function runChild(command, commandArgs, cwd, options = {}) {
  const allowDuringTermination = options.allowDuringTermination === true;
  if (terminationSignal !== undefined && !allowDuringTermination) {
    return Promise.reject(new Error(`interrupted by ${terminationSignal}`));
  }
  if (activeChild !== undefined) return Promise.reject(new Error("已有活动子进程，拒绝并发执行"));
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(command, commandArgs, {
      cwd,
      shell: false,
      detached: process.platform !== "win32",
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
    });
    activeChild = child;
    const stdout = [];
    const stderr = [];
    const maximumOutputBytes = 128 * 1024 * 1024;
    let outputBytes = 0;
    let outputError = undefined;
    let outputEscalationPromise = undefined;
    let spawnError = undefined;
    let settled = false;
    const append = (target, chunk) => {
      const buffer = Buffer.from(chunk);
      outputBytes += buffer.length;
      if (outputBytes > maximumOutputBytes) {
        if (outputError === undefined) {
          outputError = new Error(`${command} output exceeded 128 MiB`);
          outputEscalationPromise = terminateProcessGroup(child);
        }
        return;
      }
      target.push(buffer);
    };
    child.stdout.on("data", (chunk) => append(stdout, chunk));
    child.stderr.on("data", (chunk) => append(stderr, chunk));
    const finish = (result, error) => {
      if (settled) return;
      settled = true;
      if (activeChild === child) activeChild = undefined;
      if (error !== undefined) rejectRun(error);
      else resolveRun({
        ...result,
        stdout: Buffer.concat(stdout).toString("utf8"),
        stderr: Buffer.concat(stderr).toString("utf8"),
      });
    };
    child.once("error", (error) => { spawnError = error; });
    child.once("close", async (code, signal) => {
      if (outputEscalationPromise !== undefined) await outputEscalationPromise;
      if (terminationSignal !== undefined && !allowDuringTermination) {
        finish(undefined, new Error(`interrupted by ${terminationSignal}`));
        return;
      }
      if (spawnError !== undefined || outputError !== undefined) {
        finish(undefined, spawnError ?? outputError);
        return;
      }
      finish({ status: code, signal }, undefined);
    });
  });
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
    throw new Error(`vitest total=${values[0]} pass=${values[1]} fail=${values[2]} pending=${values[3]} todo=${values[4]} expected=${expected}`);
  }
}

function scanForbiddenEngineerAdditions() {
  const raw = manifest.engineerAllowedPaths.map((path) => gitText(target, [
    "diff", "--unified=0", "--no-color", supervisorCommit, engineerCommit, "--", path,
  ], true).split("\n").filter((line) => line.startsWith("+") && !line.startsWith("+++")).map((line) => line.slice(1)).join("\n")).join("\n");
  const code = stripCommentsAndStrings(raw);
  for (const [label, regex] of [["@ts-ignore", /@ts-ignore/], ["TODO/FIXME", /\b(?:TODO|FIXME)\b/]]) {
    if (regex.test(raw)) throw new Error(`禁止 ${label}`);
  }
  for (const [label, regex] of [
    ["as any", /\bas\s+any\b/],
    ["random/wall clock", /\bMath\.random\s*\(|\b(?:Date|performance)\.now\s*\(/],
    ["platform/device sniff", /\bwx\s*(?:\.|\[)|\b(?:navigator|userAgent)\b/],
    ["silent catch", /catch\s*(?:\([^)]*\))?\s*\{\s*\}/],
  ]) if (regex.test(code)) throw new Error(`禁止 ${label}`);
}

function assertCandidateBinding(label) {
  const head = gitText(candidate, ["rev-parse", "HEAD"]);
  const tree = gitText(candidate, ["rev-parse", "HEAD^{tree}"]);
  if (head !== engineerCommit || tree !== engineerTree) throw new Error(`${label}: candidate binding 漂移`);
  const status = gitText(candidate, ["status", "--porcelain=v1", "--untracked-files=all"], true);
  if (status.trim() !== "") throw new Error(`${label}: candidate tracked/untracked 污染\n${status}`);
  const ignored = gitText(candidate, ["status", "--porcelain=v1", "--untracked-files=all", "--ignored=matching"], true)
    .split("\n").map((line) => line.trim()).filter((line) => line.startsWith("!! "));
  for (const line of ignored) {
    if (!ALLOWED_IGNORED_PREFIXES.some((prefix) => line.startsWith(prefix))) throw new Error(`${label}: 非许可 ignored 污染 ${line}`);
  }
}

function assertSupervisorUnchanged() {
  if (gitText(supervisorRoot, ["rev-parse", "HEAD"]) !== supervisorCommit ||
      gitText(supervisorRoot, ["rev-parse", "HEAD^{tree}"]) !== supervisorTree) throw new Error("supervisor HEAD/tree 漂移");
  const status = gitText(supervisorRoot, ["status", "--porcelain=v1", "--untracked-files=all"], true);
  if (status.trim() !== "") throw new Error(`supervisor worktree 污染\n${status}`);
  if (sha256(contractPath) !== lockedContractSha256 || sha256(manifestPath) !== lockedManifestSha256) {
    throw new Error("supervisor contract/manifest 哈希在工程门运行期间漂移");
  }
}

async function finalizeCandidate() {
  if (worktreeAdded) {
    const result = await runChild("git", ["worktree", "remove", "--force", candidate], target, {
      allowDuringTermination: true,
    });
    if (result.status !== 0) throw new Error(`candidate worktree remove failed: ${result.stderr}`);
    worktreeAdded = false;
  }
  rmSync(temporaryRoot, { recursive: true, force: true });
  if (existsSync(candidate) || existsSync(temporaryRoot)) throw new Error("candidate/temporaryRoot 清理后仍存在");
  finalized = true;
}

function cleanupAsync() {
  if (finalized) return Promise.resolve(undefined);
  if (cleanupPromise !== undefined) return cleanupPromise;
  cleanupPromise = (async () => {
    const errors = [];
    let registered = false;
    try { registered = isCandidateRegistered(); }
    catch (error) {
      worktreeAdded = true;
      errors.push(error instanceof Error ? error.message : String(error));
    }
    if (registered) {
      worktreeAdded = true;
      try {
        const result = await runChild("git", ["worktree", "remove", "--force", candidate], target, {
          allowDuringTermination: true,
        });
        if (result.status === 0) worktreeAdded = false;
        else errors.push(result.stderr || result.stdout || `git worktree remove exited ${result.status ?? "null"}`);
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
      }
    } else if (errors.length === 0) {
      worktreeAdded = false;
    }
    if (!worktreeAdded) {
      try { rmSync(temporaryRoot, { recursive: true, force: true }); }
      catch (error) { errors.push(error instanceof Error ? error.message : String(error)); }
    } else {
      errors.push("candidate 仍在 worktree registry，保留 temporaryRoot 供可恢复清理");
    }
    finalized = !worktreeAdded && !existsSync(temporaryRoot);
    return errors.length === 0 ? undefined : errors.join(" | ");
  })();
  return cleanupPromise;
}

function cleanupSync() {
  if (finalized) return;
  if (activeChild !== undefined) signalChild(activeChild, "SIGKILL");
  let registered = true;
  try { registered = isCandidateRegistered(); } catch {}
  if (!registered) {
    worktreeAdded = false;
    rmSync(temporaryRoot, { recursive: true, force: true });
  }
  finalized = !worktreeAdded && !existsSync(temporaryRoot);
}

function isCandidateRegistered() {
  const result = spawnSync("git", ["worktree", "list", "--porcelain"], {
    cwd: target, encoding: "utf8", shell: false,
    env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
  });
  if (result.status !== 0) throw new Error(`git worktree list failed: ${result.stderr || result.stdout}`);
  return result.stdout.split("\n").some((line) => line === `worktree ${candidate}`);
}

function requestSignalTermination(signal) {
  if (terminationSignal !== undefined) return;
  terminationSignal = signal;
  if (activeChild !== undefined) {
    const interruptedChild = activeChild;
    signalEscalationPromise = terminateProcessGroup(interruptedChild);
    return;
  }
  void finishSignalTermination();
}

function signalChild(child, signal) {
  try {
    if (process.platform !== "win32" && child.pid !== undefined) process.kill(-child.pid, signal);
    else child.kill(signal);
  } catch {}
}

async function terminateProcessGroup(child) {
  signalChild(child, "SIGTERM");
  const deadline = Date.now() + 5_000;
  while (isProcessGroupAlive(child) && Date.now() < deadline) {
    await new Promise((resolveWait) => setTimeout(resolveWait, 50));
  }
  if (isProcessGroupAlive(child)) {
    signalChild(child, "SIGKILL");
    const killDeadline = Date.now() + 1_000;
    while (isProcessGroupAlive(child) && Date.now() < killDeadline) {
      await new Promise((resolveWait) => setTimeout(resolveWait, 25));
    }
  }
}

function isProcessGroupAlive(child) {
  if (process.platform === "win32" || child.pid === undefined) {
    return child.exitCode === null && child.signalCode === null;
  }
  try {
    process.kill(-child.pid, 0);
    return true;
  } catch (error) {
    return error?.code !== "ESRCH";
  }
}

function finishSignalTermination() {
  if (signalTerminationPromise !== undefined) return signalTerminationPromise;
  signalTerminationPromise = (async () => {
    if (signalEscalationPromise !== undefined) await signalEscalationPromise;
    if (activeChild !== undefined) throw new Error("活动子进程尚未关闭，拒绝提前 cleanup");
    await cleanupAsync();
    process.exit(terminationSignal === "SIGINT" ? 130 : 143);
  })();
  return signalTerminationPromise;
}

function writeFailureReport(detail) {
  mkdirSync(reportDir, { recursive: true });
  let attempt = 1;
  while (existsSync(resolve(reportDir, `engineer-gate-failure-${String(attempt).padStart(3, "0")}.json`))) attempt += 1;
  safeWriteJson(resolve(reportDir, `engineer-gate-failure-${String(attempt).padStart(3, "0")}.json`), {
    schemaVersion: 1,
    taskId: TASK_ID,
    status: "ENGINEER_GATE_FAIL",
    pass: false,
    failedStage: currentStage,
    detail,
    sourceCommit: manifest.sourceCommit,
    supervisorCommit,
    supervisorTree,
    engineerCommit,
    engineerTree,
    startedAt,
    completedAt: new Date().toISOString(),
    cleanup: { candidateRemoved: !worktreeAdded && !existsSync(candidate), temporaryRootRemoved: !existsSync(temporaryRoot) },
    results,
  });
}

function safeWriteJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.tmp-${process.pid}`;
  writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx" });
  let linked = false;
  try {
    linkSync(temporary, path);
    linked = true;
  } finally {
    try { unlinkSync(temporary); }
    catch (error) { if (!linked) throw error; }
  }
}

function sha256(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function stripCommentsAndStrings(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n]*/g, " ")
    .replace(/'(?:\\.|[^'\\])*'/g, "''").replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/`(?:\\.|[^`\\])*`/g, "``");
}

function parseArgs(argv) {
  const parsed = {};
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] !== "--target" || argv[index + 1] === undefined) failNow(`未知参数: ${argv[index]}`);
    parsed.target = argv[index + 1];
    index += 1;
  }
  return parsed;
}

function readJson(path) {
  try { return JSON.parse(readFileSync(path, "utf8")); }
  catch (error) { failNow(`JSON 解析失败 ${path}: ${error instanceof Error ? error.message : String(error)}`); }
}

function gitText(root, args, allowEmpty = false) {
  const result = spawnSync("git", args, {
    cwd: root, encoding: "utf8", shell: false, maxBuffer: 128 * 1024 * 1024,
    env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
  });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")} exited ${result.status ?? 1}: ${result.stderr}`);
  const text = result.stdout.trimEnd();
  if (!allowEmpty && text === "") throw new Error(`git ${args.join(" ")} returned empty`);
  return text;
}

function failNow(message) {
  console.error(`✗ FAIL · ${TASK_ID} · ${message}`);
  process.exit(1);
}
