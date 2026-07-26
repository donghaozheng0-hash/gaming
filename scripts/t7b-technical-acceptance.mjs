#!/usr/bin/env node
/**
 * T7b 机器证据聚合器。必须从 supervisor worktree 执行。
 *
 * 本脚本现场重跑工程门禁、回放、负向探针和浏览器证据，只生成
 * MACHINE_EVIDENCE_PASS / PENDING_INDEPENDENT_L4。两路真实独立 L4 必须在
 * 本脚本成功后由 supervisor 另行派工，再交给 t7b-finalize-acceptance.mjs。
 * 本脚本永远不能代表技术最终放行或用户授权 push、PR、merge。
 */
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const scriptPath = fileURLToPath(import.meta.url);
const supervisorRoot = resolve(dirname(scriptPath), "..");
const manifest = readJson(resolve(supervisorRoot, "acceptance/iterations/T7b/manifest.json"));
const args = parseArgs(process.argv.slice(2));
if (args.target === undefined) fail("用法: t7b-technical-acceptance.mjs --target <engineer-worktree>");

const target = realpathSync(args.target);
const sourceCommit = manifest.sourceCommit;
const supervisorCommit = gitText(supervisorRoot, ["rev-parse", "HEAD"]);
const engineerCommit = gitText(target, ["rev-parse", "HEAD"]);
const engineerTree = gitText(target, ["rev-parse", "HEAD^{tree}"]);
const evidenceDir = resolve(supervisorRoot, "reports/t7b", engineerCommit);
const temporaryRoot = mkdtempSync(resolve(tmpdir(), "futa-t7b-accept-"));
const candidate = resolve(temporaryRoot, "candidate");
const results = [];
const startedAt = new Date().toISOString();
let temporaryWorktreeAdded = false;
process.once("exit", cleanup);
assertNoPrematureL4Evidence();

runStage(
  "engineer gate bound to I",
  process.execPath,
  [
    resolve(supervisorRoot, "scripts/t7b-quality-gate.mjs"),
    "--target",
    target,
  ],
  supervisorRoot,
);
assertStable("工程门禁后");

runStage(
  "fresh evidence checkout",
  "git",
  ["worktree", "add", "--detach", candidate, engineerCommit],
  target,
);
temporaryWorktreeAdded = true;
stage("fresh evidence bytes bound to I tree", () => {
  assertNoReplaceRefs(candidate, "fresh evidence candidate");
  requireEqual(gitText(candidate, ["rev-parse", "HEAD"]), engineerCommit, "fresh evidence HEAD");
  requireEqual(gitText(candidate, ["rev-parse", "HEAD^{tree}"]), engineerTree, "fresh evidence tree");
  assertWorkingTreeMatchesCommit(candidate, engineerCommit, "fresh evidence candidate");
});
runStage(
  "fresh evidence dependencies",
  "npm",
  ["ci", "--ignore-scripts", "--no-audit", "--no-fund"],
  candidate,
);

const bindingArgs = [
  "--candidate", candidate,
  "--output", evidenceDir,
  "--source", sourceCommit,
  "--supervisor", supervisorCommit,
  "--engineer", engineerCommit,
  "--tree", engineerTree,
];
runStage(
  "deterministic and no-draw replay",
  resolve(candidate, "node_modules/.bin/vite-node"),
  [resolve(supervisorRoot, "scripts/t7b-replay-evidence.mjs"), ...bindingArgs],
  candidate,
);
runStage(
  "negative probes",
  process.execPath,
  [
    resolve(supervisorRoot, "scripts/t7b-negative-probes.mjs"),
    ...bindingArgs,
    "--vitest",
    resolve(candidate, "node_modules/.bin/vitest"),
  ],
  candidate,
);
stage("post-probe candidate tree/status restore", verifyCandidateRestoredAfterProbes);
runStage(
  "production browser evidence",
  process.execPath,
  [resolve(supervisorRoot, "scripts/t7b-browser-evidence.mjs"), ...bindingArgs],
  candidate,
);
stage("post-browser tracked bytes remain I", () => {
  assertWorkingTreeMatchesCommit(candidate, engineerCommit, "post-browser candidate");
});

stage("machine evidence integrity", verifyMachineEvidence);
stage("debt #4/#6 measurement", writeDebtMeasurements);
assertStable("技术报告前");

assertNoPrematureL4Evidence();
removePendingReportIfPresent();
const evidenceHashes = hashEvidenceDirectory();
const report = {
  schemaVersion: 1,
  taskId: manifest.taskId,
  status: "MACHINE_EVIDENCE_PASS",
  pass: true,
  readyForUserApproval: false,
  finalAcceptancePass: false,
  userReleaseApproval: "NOT_GRANTED_BY_SCRIPT",
  independentL4Status: "PENDING",
  l4NotPresentAtMachineCompletion: true,
  startedAt,
  completedAt: new Date().toISOString(),
  sourceCommit,
  supervisorCommit,
  engineerCommit,
  engineerTree,
  evidenceHashes,
  results,
};
assertNoPrematureL4Evidence();
safeWriteJson(resolve(evidenceDir, "machine-evidence.json"), report);
console.log("\nT7b machine evidence: MACHINE_EVIDENCE_PASS");
console.log("验收状态: PENDING_INDEPENDENT_L4（仍禁止 push/PR/merge）");

function verifyMachineEvidence() {
  const gate = evidence("engineer-gate.json");
  requireBinding(gate);
  requireEqual(gate.status, "ENGINEER_GATE_PASS", "engineer gate status");
  requireEqual(gate.pass, true, "engineer gate pass");
  requireEqual(gate.finalAcceptancePass, false, "engineer gate final flag");

  const deterministic = evidence("deterministic-replay.json");
  requireBinding(deterministic);
  requireEqual(deterministic.pass, true, "deterministic pass");
  const snapshotA = verifyArtifact(deterministic.artifacts?.snapshotA);
  const snapshotB = verifyArtifact(deterministic.artifacts?.snapshotB);
  const eventsA = verifyArtifact(deterministic.artifacts?.eventsA);
  const eventsB = verifyArtifact(deterministic.artifacts?.eventsB);
  requireEqual(snapshotA, snapshotB, "same-seed snapshot artifact hash");
  requireEqual(eventsA, eventsB, "same-seed event artifact hash");

  const noDraw = evidence("no-draw-settle.json");
  requireBinding(noDraw);
  requireEqual(noDraw.pass, true, "no-draw pass");
  requireEqual(noDraw.usedDraw, false, "usedDraw");
  requireEqual(noDraw.usedLingji, false, "usedLingji");
  requireEqual(noDraw.settled, true, "settled");
  requireEqual(noDraw.wavesDispatched, 7, "wavesDispatched fixed seven waves");
  requireNonNegativeInteger(noDraw.wavesCleared, "wavesCleared");
  if (noDraw.wavesCleared > noDraw.wavesDispatched) {
    throw new Error("wavesCleared 大于 wavesDispatched");
  }
  requirePositiveInteger(noDraw.combatEffectEventCount, "combatEffectEventCount");
  verifyCapacityMeasurement(noDraw);

  const negative = evidence("negative-probes.json");
  requireBinding(negative);
  requireEqual(negative.pass, true, "negative probe pass");
  requireEqual(
    negative.expectedCollectedTests,
    manifest.expectedT7bTestCount,
    "negative expectedCollectedTests",
  );
  verifyProbeBinding(negative.initialBinding, "negative initial binding");
  verifyProbeBinding(negative.finalBinding, "negative final binding");
  const requiredProbes = new Set([
    "noop",
    "event-only",
    "disconnect-sim-engine",
    "disconnect-event-renderer",
  ]);
  for (const probe of negative.probes ?? []) {
    const policy = manifest.negativeProbePolicy?.probes?.[probe.id];
    if (!requiredProbes.has(probe.id) || policy === undefined) {
      throw new Error(`负向探针出现未知或重复 ID: ${probe.id}`);
    }
    requireEqual(probe.gateRejected, true, `${probe.id}.gateRejected`);
    requireEqual(probe.jsonParsed, true, `${probe.id}.jsonParsed`);
    requireEqual(
      probe.collectedTests,
      manifest.expectedT7bTestCount,
      `${probe.id}.collectedTests`,
    );
    requireEqual(probe.signal, null, `${probe.id}.signal`);
    if (!Number.isInteger(probe.exitCode) || probe.exitCode === 0) {
      throw new Error(`${probe.id}.exitCode 必须为非零整数`);
    }
    requireEqual(probe.infrastructureError, null, `${probe.id}.infrastructureError`);
    requireEqual(probe.restoreVerified, true, `${probe.id}.restoreVerified`);
    requireJsonEqual(
      probe.requiredFailedTests,
      policy.requiredFailedTests,
      `${probe.id}.requiredFailedTests`,
    );
    requireJsonEqual(
      [...(probe.requiredFailedTestsObserved ?? [])].sort(),
      [...policy.requiredFailedTests].sort(),
      `${probe.id}.requiredFailedTestsObserved`,
    );
    requireJsonEqual(probe.missingRequiredFailures, [], `${probe.id}.missingRequiredFailures`);
    verifyMutationHashes(probe);
    verifyProbeBinding(probe.before, `${probe.id}.before`);
    verifyProbeBinding(probe.restoration, `${probe.id}.restoration`);
    verifyArtifact(probe.log);
    requiredProbes.delete(probe.id);
  }
  if (requiredProbes.size > 0) {
    throw new Error(`负向探针未真实转红: ${[...requiredProbes].join(", ")}`);
  }

  const browser = evidence("browser-evidence.json");
  requireBinding(browser);
  requireEqual(browser.pass, true, "browser pass");
  requireEqual(browser.seed, 1, "browser seed");
  requireEqual(browser.bundleMode, "production", "browser bundle mode");
  requireEqual(browser.bindingCoverageComplete, true, "browser binding coverage");
  requireEqual(browser.captureCoverageComplete, true, "browser capture coverage");
  requireJsonEqual(
    browser.buildEntryPoints,
    ["index.html", "t7b-evidence.html"],
    "browser build entry points",
  );
  requireEqual(browser.captures?.length, 10, "browser capture count");
  requireEqual(browser.effectBindings?.length, 8, "browser binding count");
  if (!/^[a-f0-9]{64}$/.test(browser.buildSha256 ?? "")) {
    throw new Error("browser buildSha256 非法");
  }
  requireEqual(
    browser.buildSha256,
    hashDirectory(resolve(candidate, "dist")),
    "browser production dist hash",
  );
  if (!["headless", "headed"].includes(browser.browser?.mode)) {
    throw new Error(`browser.mode 非法: ${browser.browser?.mode}`);
  }
  requireEqual(browser.browser?.webgl2, true, "WebGL2");
  for (const key of [
    "consoleErrors",
    "pageErrors",
    "requestFailures",
    "firstPartyHttpErrors",
    "unhandledRejections",
    "webglContextLost",
    "effectNodesAfterCleanup",
  ]) {
    requireEqual(browser[key], 0, key);
  }
  const viewports = new Set(["1280x720@1", "390x844@1"]);
  const cases = new Set(["fusion:thunder", "fusion:ice", "fusion:poison", "delayed_aoe"]);
  for (const capture of browser.captures ?? []) {
    verifyArtifact(capture);
    requireEqual(capture.buildSha256, browser.buildSha256, `capture build ${capture.path}`);
    requirePositiveInteger(capture.bytes, `capture bytes ${capture.path}`);
    requireIsoTimestamp(capture.capturedAt, `capture capturedAt ${capture.path}`);
    viewports.delete(
      `${capture.viewport?.width}x${capture.viewport?.height}@${capture.viewport?.deviceScaleFactor}`,
    );
    for (const item of capture.cases ?? []) cases.delete(item);
  }
  if (viewports.size > 0) throw new Error(`缺 viewport: ${[...viewports].join(", ")}`);
  if (cases.size > 0) throw new Error(`缺代表效果: ${[...cases].join(", ")}`);
  const bindingKinds = new Set();
  for (const item of browser.effectBindings ?? []) {
    if (
      item.seed !== 1 ||
      item.effectInstanceIdValid !== true ||
      item.eventStateBound !== true ||
      item.eventMetadataBound !== true ||
      item.targetSetExact !== true ||
      item.effectTargetsNonEmpty !== true ||
      item.effectResultsNonEmpty !== true ||
      item.selectedResultTargetsWithinEffect !== true ||
      item.relatedEventsEnvelopeValid !== true ||
      item.damageOwnerUnique !== true ||
      item.createdNodeAccountingValid !== true ||
      item.pixelVisibilityValid !== true ||
      !Number.isInteger(item.pixelDifferenceCount) ||
      item.pixelDifferenceCount < 4 ||
      !Number.isInteger(item.createdEffectMeshCount) ||
      item.createdEffectMeshCount <= 0 ||
      !Array.isArray(item.unaccountedMeshNames) ||
      item.unaccountedMeshNames.length !== 0 ||
      !Number.isInteger(item.stateChangeCount) ||
      item.stateChangeCount <= 0 ||
      !Number.isInteger(item.resultCount) ||
      item.resultCount <= 0 ||
      !Number.isInteger(item.visibleNodeCount) ||
      item.visibleNodeCount <= 0
    ) {
      throw new Error(`三方绑定失败: ${item.effectKind}`);
    }
    const effectTargets = item.targetEntityIds ?? [];
    const selectedResultTargets = item.selectedResultTargetEntityIds ?? [];
    if (
      !Array.isArray(effectTargets) ||
      effectTargets.length === 0 ||
      !Array.isArray(selectedResultTargets) ||
      selectedResultTargets.length === 0 ||
      !selectedResultTargets.every((targetEntityId) => effectTargets.includes(targetEntityId))
    ) {
      throw new Error(`${item.effectKind} selected results 未绑定 effect targets`);
    }
    requireJsonEqual(
      item.damageClaimTargetEntityIds,
      item.actualTargetEntityIds,
      `${item.effectKind} aggregate damage/actual targets`,
    );
    if (!Array.isArray(item.actualDeltas) || item.actualDeltas.length !== item.stateChangeCount) {
      throw new Error(`${item.effectKind} actualDeltas 数量不匹配`);
    }
    if (
      !Array.isArray(item.reportedDeltas) ||
      item.reportedDeltas.length !== item.actualDeltas.length
    ) {
      throw new Error(`${item.effectKind} 聚合 reportedDeltas 数量不匹配`);
    }
    verifyDeltaRows(
      item.actualDeltas,
      item.reportedDeltas,
      `${item.effectKind} reported/actual deltas`,
    );
    if (
      !Array.isArray(item.visibleNodes) ||
      !item.visibleNodes.some((node) => node?.visible === true)
    ) {
      throw new Error(`${item.effectKind} 缺可见 Babylon 节点`);
    }
    bindingKinds.add(item.effectKind);
  }
  for (const item of ["fusion:thunder", "fusion:ice", "fusion:poison", "delayed_aoe"]) {
    if (!bindingKinds.has(item)) throw new Error(`缺三方绑定: ${item}`);
  }
}

function verifyProbeBinding(binding, label) {
  if (binding === null || typeof binding !== "object") {
    throw new Error(`${label} 缺失`);
  }
  requireEqual(binding.commit, engineerCommit, `${label}.commit`);
  requireEqual(binding.tree, engineerTree, `${label}.tree`);
  requireEqual(binding.clean, true, `${label}.clean`);
  requireEqual(binding.replacements, 0, `${label}.replacements`);
}

function verifyMutationHashes(probe) {
  const hashes = probe.mutationBeforeAfterHash;
  requireEqual(hashes?.algorithm, "sha256", `${probe.id}.mutation algorithm`);
  for (const key of ["before", "afterMutation", "afterRestore"]) {
    if (!/^[a-f0-9]{64}$/.test(hashes?.[key] ?? "")) {
      throw new Error(`${probe.id}.mutation ${key} 非法`);
    }
  }
  requireEqual(hashes.mutationObserved, true, `${probe.id}.mutationObserved`);
  if (hashes.before === hashes.afterMutation) {
    throw new Error(`${probe.id} 探针没有产生实际变异`);
  }
  requireEqual(hashes.before, hashes.afterRestore, `${probe.id}.restore hash`);
}

function verifyDeltaRows(actual, reported, label) {
  if (!Array.isArray(actual) || !Array.isArray(reported) || actual.length !== reported.length) {
    throw new Error(`${label} 数量不一致`);
  }
  for (let index = 0; index < actual.length; index += 1) {
    requireEqual(
      actual[index]?.targetEntityId,
      reported[index]?.targetEntityId,
      `${label}[${index}].targetEntityId`,
    );
    requireClose(actual[index]?.damage, reported[index]?.damage, `${label}[${index}].damage`);
  }
}

function writeDebtMeasurements() {
  const replay = evidence("no-draw-settle.json");
  const report = {
    schemaVersion: 1,
    sourceCommit,
    supervisorCommit,
    engineerCommit,
    engineerTree,
    pass: true,
    measurementPass: true,
    debt4: {
      status: "MEASURED_NOT_CLOSED",
      closed: false,
      closureClaim: "NOT_CLOSED",
      followUp: "T7b-BAL",
      conclusion:
        `seed=1 七波样本记录 combat.effect=${replay.combatEffectEventCount}，` +
        `aoeCrowdFactorObserved=${replay.aoeCrowdFactorObserved.value} ` +
        `(model=${replay.aoeCrowdFactorObserved.modeledValue})；` +
        "这是单样本校准代理值，不是 DPS 结论，债 #4 未关闭，是否调数转入独立 T7b-BAL。",
      capacityExpected: replay.capacityExpected,
      capacityActual: replay.capacityActual,
      delta: replay.delta,
      aoeCrowdFactorObserved: replay.aoeCrowdFactorObserved,
      sampleDefinition: replay.sampleDefinition,
      rawEvidence: replay.capacityRawEvidence,
      rawEvidenceHash: replay.rawEvidenceHash,
      balanceChanged: false,
    },
    debt6: {
      status: "MEASURED_NOT_CLOSED",
      closed: false,
      closureClaim: "NOT_CLOSED",
      conclusion:
        `seed=1 无画符/无灵机回放自然 SETTLE：victory=${replay.victory}, ` +
        `coreHp=${replay.coreHp}, kills=${replay.kills}, leaks=${replay.leaks}, ` +
        `wavesCleared=${replay.wavesCleared}, wavesDispatched=${replay.wavesDispatched}；` +
        "数值结论只记录，不在 T7b 调参，债 #6 未由本报告宣称关闭。",
      balanceChanged: false,
    },
  };
  safeWriteJson(resolve(evidenceDir, "debt-measurements.json"), report);
}

function verifyCapacityMeasurement(report) {
  requireEqual(report.sampleDefinition?.classification, "CALIBRATION_SAMPLE_ONLY", "sample classification");
  requireEqual(report.sampleDefinition?.seed, 1, "capacity sample seed");
  requireEqual(report.sampleDefinition?.expectedWaveCount, 7, "capacity sample wave count");
  requireNonEmptyString(report.sampleDefinition?.source, "capacity sample source");
  if (
    !Array.isArray(report.sampleDefinition?.limitations) ||
    report.sampleDefinition.limitations.length === 0
  ) {
    throw new Error("capacity sample limitations 必须为非空数组");
  }

  const expected = report.capacityExpected;
  const actual = report.capacityActual;
  const delta = report.delta;
  const observed = report.aoeCrowdFactorObserved;
  if (expected === null || typeof expected !== "object") throw new Error("capacityExpected 缺失");
  if (actual === null || typeof actual !== "object") throw new Error("capacityActual 缺失");
  if (delta === null || typeof delta !== "object") throw new Error("delta 缺失");
  if (observed === null || typeof observed !== "object") {
    throw new Error("aoeCrowdFactorObserved 缺失");
  }

  requireSevenRows(expected.rows, "capacityExpected.rows", "index");
  requireSevenRows(actual.rows, "capacityActual.rows", "waveIndex");
  requireSevenRows(delta.rows, "delta.rows", "waveIndex");
  requireEqual(actual.seed, 1, "capacityActual seed");
  requireEqual(actual.wavesDispatched, 7, "capacityActual wavesDispatched");

  let expectedSpawned = 0;
  let actualSpawned = 0;
  let actualKills = 0;
  let actualLeaks = 0;
  let actualShotsFired = 0;
  for (let index = 0; index < 7; index += 1) {
    const expectedRow = expected.rows[index];
    const actualRow = actual.rows[index];
    const deltaRow = delta.rows[index];
    requirePositiveInteger(expectedRow.totalCount, `capacityExpected.rows[${index}].totalCount`);
    requirePositiveNumber(expectedRow.demandDps, `capacityExpected.rows[${index}].demandDps`);
    requirePositiveNumber(expectedRow.ratio2, `capacityExpected.rows[${index}].ratio2`);
    requirePositiveNumber(expectedRow.ratio3, `capacityExpected.rows[${index}].ratio3`);
    if (typeof expectedRow.dense !== "boolean") {
      throw new Error(`capacityExpected.rows[${index}].dense 必须为 boolean`);
    }
    for (const key of ["spawned", "kills", "leaks", "shotsFired"]) {
      requireNonNegativeInteger(actualRow[key], `capacityActual.rows[${index}].${key}`);
    }
    requireEqual(
      deltaRow.spawnedMinusExpected,
      actualRow.spawned - expectedRow.totalCount,
      `delta.rows[${index}].spawnedMinusExpected`,
    );
    requireEqual(
      deltaRow.killedMinusExpected,
      actualRow.kills - expectedRow.totalCount,
      `delta.rows[${index}].killedMinusExpected`,
    );
    requireEqual(
      deltaRow.resolvedMinusSpawned,
      actualRow.kills + actualRow.leaks - actualRow.spawned,
      `delta.rows[${index}].resolvedMinusSpawned`,
    );
    requireClose(
      deltaRow.killRate,
      actualRow.spawned === 0 ? 0 : actualRow.kills / actualRow.spawned,
      `delta.rows[${index}].killRate`,
    );
    expectedSpawned += expectedRow.totalCount;
    actualSpawned += actualRow.spawned;
    actualKills += actualRow.kills;
    actualLeaks += actualRow.leaks;
    actualShotsFired += actualRow.shotsFired;
  }
  requireEqual(actual.totals?.spawned, actualSpawned, "capacity actual total spawned");
  requireEqual(actual.totals?.kills, actualKills, "capacity actual total kills");
  requireEqual(actual.totals?.leaks, actualLeaks, "capacity actual total leaks");
  requireEqual(actual.totals?.shotsFired, actualShotsFired, "capacity actual total shots");
  requireEqual(delta.totals?.expectedSpawned, expectedSpawned, "capacity delta expected total");
  requireEqual(delta.totals?.actualSpawned, actualSpawned, "capacity delta actual total");
  requireEqual(
    delta.totals?.spawnedMinusExpected,
    actualSpawned - expectedSpawned,
    "capacity delta spawned total",
  );

  requirePositiveNumber(observed.value, "aoeCrowdFactorObserved.value");
  requirePositiveNumber(observed.modeledValue, "aoeCrowdFactorObserved.modeledValue");
  requireEqual(
    expected.modeledAoeCrowdFactor,
    observed.modeledValue,
    "modeled aoeCrowdFactor binding",
  );
  requireClose(
    observed.deltaFromModeled,
    observed.value - observed.modeledValue,
    "aoeCrowdFactorObserved.deltaFromModeled",
  );
  requireClose(
    delta.aoeCrowdFactorObservedMinusModeled,
    observed.deltaFromModeled,
    "delta.aoeCrowdFactorObservedMinusModeled",
  );
  requirePositiveInteger(
    observed.sampleAppliedEffectEvents,
    "aoeCrowdFactorObserved.sampleAppliedEffectEvents",
  );
  requirePositiveInteger(
    observed.totalUniqueDamagedTargets,
    "aoeCrowdFactorObserved.totalUniqueDamagedTargets",
  );
  requirePositiveInteger(
    observed.totalCombatEffectEvents,
    "aoeCrowdFactorObserved.totalCombatEffectEvents",
  );
  requireClose(
    observed.value,
    observed.totalUniqueDamagedTargets / observed.sampleAppliedEffectEvents,
    "aoeCrowdFactorObserved sample ratio",
  );
  requireEqual(observed.decision, "MEASURED_ONLY_DEFER_TO_T7B_BAL", "debt #4 decision");
  requireEqual(observed.debtClosed, false, "debt #4 closed flag");

  const rawHash = verifyArtifact(report.capacityRawEvidence);
  requireEqual(report.rawEvidenceHash, rawHash, "capacity raw evidence hash");
  const raw = evidence(report.capacityRawEvidence.path);
  requireBinding(raw);
  requireJsonEqual(
    raw.balanceCapacitySection?.data?.rows,
    expected.rows,
    "raw balance capacity rows",
  );
  requireJsonEqual(raw.replayBattle?.rows, actual.rows, "raw replayBattle rows");
  requireJsonEqual(raw.replayBattle?.settled, actual.settled, "raw replayBattle settled");
  requireEqual(
    raw.independentlyAssembledRun?.combatEffectEvents?.length,
    observed.totalCombatEffectEvents,
    "raw combat.effect count",
  );
  requireEqual(
    raw.observedEvents?.length,
    observed.sampleAppliedEffectEvents,
    "raw observed event count",
  );
}

function verifyArtifact(artifact) {
  if (
    artifact === null ||
    typeof artifact !== "object" ||
    typeof artifact.path !== "string" ||
    artifact.path.includes("..")
  ) {
    throw new Error("artifact 描述非法");
  }
  const path = resolve(evidenceDir, artifact.path);
  if (!path.startsWith(`${evidenceDir}/`)) throw new Error(`artifact 越界: ${artifact.path}`);
  requireRegularFile(path);
  const actual = sha256(path);
  requireEqual(actual, artifact.sha256, `artifact hash ${artifact.path}`);
  return actual;
}

function evidence(file) {
  const path = resolve(evidenceDir, file);
  if (!path.startsWith(`${evidenceDir}/`)) throw new Error(`evidence 越界: ${file}`);
  requireRegularFile(path);
  return readJson(path);
}

function requireBinding(report) {
  requireEqual(report.sourceCommit, sourceCommit, "sourceCommit");
  requireEqual(report.supervisorCommit, supervisorCommit, "supervisorCommit");
  requireEqual(report.engineerCommit, engineerCommit, "engineerCommit");
  requireEqual(report.engineerTree, engineerTree, "engineerTree");
}

function hashEvidenceDirectory() {
  const hashes = {};
  const expected = expectedMachineEvidenceFiles();
  for (const name of readdirSync(evidenceDir).sort()) {
    if (name.startsWith("l4-") || name === "technical-acceptance.json") {
      throw new Error(`机器证据哈希阶段发现预置 L4/最终报告: ${name}`);
    }
    if (name.includes(".tmp-")) {
      throw new Error(`机器证据哈希阶段发现未完成临时文件: ${name}`);
    }
    if (name === "machine-evidence.json" || name === "technical-acceptance.pending.json") {
      throw new Error(`机器证据哈希阶段发现不应存在的状态报告: ${name}`);
    }
    if (!expected.delete(name)) {
      throw new Error(`机器证据目录出现固定集合外文件: ${name}`);
    }
    const path = resolve(evidenceDir, name);
    requireRegularFile(path);
    hashes[name] = sha256(path);
  }
  if (expected.size > 0) {
    throw new Error(`机器证据目录缺固定文件: ${[...expected].sort().join(", ")}`);
  }
  return hashes;
}

function expectedMachineEvidenceFiles() {
  const files = new Set([
    "engineer-gate.json",
    "deterministic-replay.json",
    "deterministic-snapshots-a.json",
    "deterministic-snapshots-b.json",
    "deterministic-events-a.json",
    "deterministic-events-b.json",
    "no-draw-settle.json",
    "capacity-measurement.raw.json",
    "negative-probes.json",
    "browser-evidence.json",
    "debt-measurements.json",
  ]);
  for (const probeId of Object.keys(manifest.negativeProbePolicy.probes)) {
    files.add(`negative-${probeId}.log`);
  }
  for (const viewport of ["1280x720", "390x844"]) {
    files.add(`browser-production-${viewport}.png`);
    for (const effectKind of [
      "fusion-thunder",
      "fusion-ice",
      "fusion-poison",
      "delayed_aoe",
    ]) {
      files.add(`browser-${effectKind}-${viewport}.png`);
    }
  }
  return files;
}

function assertNoPrematureL4Evidence() {
  if (!existsSync(evidenceDir)) return;
  const stat = lstatSync(evidenceDir);
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    fail(`evidenceDir 不是可信普通目录: ${evidenceDir}`);
  }
  const premature = readdirSync(evidenceDir).filter(
    (name) =>
      name.startsWith("l4-") ||
      name === "machine-evidence.json" ||
      name === "technical-acceptance.json",
  );
  if (premature.length > 0) {
    fail(
      "机器证据阶段禁止预置机器/L4/最终报告；必须由本脚本首次形成 MACHINE_EVIDENCE_PASS，" +
      `再创建独立 reviewer task: ${premature.join(", ")}`,
    );
  }
}

function stage(name, fn) {
  try {
    assertSupervisorImmutable(`${name} 前`);
    fn();
    assertSupervisorImmutable(`${name} 后`);
    results.push({ name, pass: true });
    console.log(`✓ PASS · ${name}`);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    results.push({ name, pass: false, detail });
    writePendingAndExit();
  }
}

function runStage(name, command, commandArgs, cwd) {
  guardSupervisorOrPending(`${name} 前`);
  const result = spawnSync(command, commandArgs, {
    cwd,
    encoding: "utf8",
    env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
    shell: false,
    maxBuffer: 128 * 1024 * 1024,
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  guardSupervisorOrPending(`${name} 后`);
  if (result.status !== 0) {
    results.push({
      name,
      pass: false,
      detail: `${command} ${commandArgs.join(" ")} exited ${result.status ?? 1}`,
    });
    writePendingAndExit();
  }
  results.push({ name, pass: true });
  console.log(`✓ PASS · ${name}`);
}

function writePendingAndExit() {
  const path = resolve(evidenceDir, "technical-acceptance.pending.json");
  if (existsSync(path)) {
    requireRegularFile(path);
    rmSync(path);
  }
  safeWriteJson(path, {
    schemaVersion: 1,
    taskId: manifest.taskId,
    status: "TECHNICAL_ACCEPTANCE_PENDING",
    pass: false,
    readyForUserApproval: false,
    finalAcceptancePass: false,
    userReleaseApproval: "NOT_GRANTED_BY_SCRIPT",
    sourceCommit,
    supervisorCommit,
    engineerCommit,
    engineerTree,
    startedAt,
    checkedAt: new Date().toISOString(),
    results,
  });
  console.error("\nT7b technical acceptance: TECHNICAL_ACCEPTANCE_PENDING");
  process.exit(1);
}

function verifyCandidateRestoredAfterProbes() {
  assertNoReplaceRefs(supervisorRoot, "探针后 supervisor");
  assertNoReplaceRefs(candidate, "探针后 candidate");
  requireEqual(
    gitText(candidate, ["rev-parse", "HEAD"]),
    engineerCommit,
    "探针后 candidate HEAD",
  );
  requireEqual(
    gitText(candidate, ["rev-parse", "HEAD^{tree}"]),
    engineerTree,
    "探针后 candidate tree",
  );
  const status = gitText(
    candidate,
    ["status", "--porcelain=v1", "--untracked-files=all", "--ignored=no"],
    true,
  );
  requireEqual(status, "", "探针后 candidate tracked/staged/untracked status");
  const statusWithIgnored = gitText(
    candidate,
    ["status", "--porcelain=v1", "--untracked-files=all", "--ignored=matching"],
    true,
  );
  const unexpected = statusWithIgnored
    .split("\n")
    .filter((line) => line !== "" && line !== "!! node_modules/");
  if (unexpected.length > 0) {
    throw new Error(`探针后 candidate 出现非依赖临时项: ${unexpected.join(", ")}`);
  }
  assertWorkingTreeMatchesCommit(candidate, engineerCommit, "探针恢复后 candidate");
}

function assertStable(stageName) {
  assertSupervisorImmutable(`${stageName} supervisor`);
  assertNoReplaceRefs(target, `${stageName} engineer`);
  requireEqual(gitText(supervisorRoot, ["rev-parse", "HEAD"]), supervisorCommit, `${stageName} S`);
  requireEqual(gitText(target, ["rev-parse", "HEAD"]), engineerCommit, `${stageName} I`);
  const status = gitText(
    target,
    ["status", "--porcelain=v1", "--untracked-files=all", "--ignored=matching"],
    true,
  );
  requireEqual(status, "", `${stageName} clean`);
  assertWorkingTreeMatchesCommit(target, engineerCommit, `${stageName} engineer`);
}

function guardSupervisorOrPending(label) {
  try {
    assertSupervisorImmutable(label);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    results.push({ name: `supervisor immutability · ${label}`, pass: false, detail });
    writePendingAndExit();
  }
}

function assertSupervisorImmutable(label) {
  assertNoReplaceRefs(supervisorRoot, label);
  requireEqual(gitText(supervisorRoot, ["rev-parse", "HEAD"]), supervisorCommit, `${label} HEAD`);
  const status = gitText(
    supervisorRoot,
    ["status", "--porcelain=v1", "--untracked-files=all"],
    true,
  );
  requireEqual(status, "", `${label} supervisor clean`);
  for (const path of manifest.trustedSupervisorFiles) {
    const committed = gitBuffer(supervisorRoot, ["show", `${supervisorCommit}:${path}`]);
    const local = readFileSync(resolve(supervisorRoot, path));
    if (!committed.equals(local)) {
      throw new Error(`${label} trusted supervisor blob 偏离 S: ${path}`);
    }
  }
  assertWorkingTreeMatchesCommit(supervisorRoot, supervisorCommit, `${label} supervisor`);
}

function assertNoReplaceRefs(cwd, label) {
  const replacements = gitText(
    cwd,
    ["for-each-ref", "--format=%(refname)", "refs/replace"],
    true,
  );
  requireEqual(replacements, "", `${label} refs/replace`);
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
    requireEqual(actualMode, mode, `${label} mode ${path}`);
    const actualObject = gitText(cwd, ["hash-object", "--no-filters", "--", path]);
    requireEqual(actualObject, object, `${label} bytes ${path}`);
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

function hashDirectory(root) {
  const stat = lstatSync(root);
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    throw new Error(`待哈希目录不可信: ${root}`);
  }
  const hash = createHash("sha256");
  for (const path of listFiles(root)) {
    hash.update(path.slice(root.length + 1));
    hash.update(readFileSync(path));
  }
  return hash.digest("hex");
}

function listFiles(root) {
  const out = [];
  for (const name of readdirSync(root).sort()) {
    const path = resolve(root, name);
    const stat = lstatSync(path);
    if (stat.isSymbolicLink()) throw new Error(`目录哈希拒绝符号链接: ${path}`);
    if (stat.isDirectory()) out.push(...listFiles(path));
    else if (stat.isFile()) out.push(path);
    else throw new Error(`目录哈希拒绝非普通文件: ${path}`);
  }
  return out;
}

function requireRegularFile(path) {
  if (!existsSync(path)) throw new Error(`文件不存在: ${path}`);
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(`不是普通文件: ${path}`);
  const real = realpathSync(path);
  const realDir = realpathSync(evidenceDir);
  if (!real.startsWith(`${realDir}/`)) throw new Error(`真实路径越界: ${path}`);
}

function safeWriteJson(path, value) {
  ensureEvidenceDirectory();
  if (existsSync(path)) {
    requireRegularFile(path);
    throw new Error(`拒绝覆盖既有证据: ${path}`);
  }
  const temporary = `${path}.tmp-${process.pid}`;
  writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx" });
  renameSync(temporary, path);
}

function removePendingReportIfPresent() {
  const path = resolve(evidenceDir, "technical-acceptance.pending.json");
  if (!existsSync(path)) return;
  requireRegularFile(path);
  rmSync(path);
}

function ensureEvidenceDirectory() {
  for (const directory of [
    resolve(supervisorRoot, "reports"),
    resolve(supervisorRoot, "reports/t7b"),
    evidenceDir,
  ]) {
    if (existsSync(directory)) {
      const stat = lstatSync(directory);
      if (!stat.isDirectory() || stat.isSymbolicLink()) {
        throw new Error(`证据目录不可信: ${directory}`);
      }
    } else {
      mkdirSync(directory);
    }
  }
}

function cleanup() {
  if (temporaryWorktreeAdded) {
    spawnSync("git", ["worktree", "remove", "--force", candidate], {
      cwd: target,
      encoding: "utf8",
      env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
      shell: false,
    });
  }
  rmSync(temporaryRoot, { recursive: true, force: true });
}

function requireEqual(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(
      `${label} 不匹配: expected=${JSON.stringify(expected)} actual=${JSON.stringify(actual)}`,
    );
  }
}

function requirePositiveInteger(value, label) {
  if (!Number.isInteger(value) || value <= 0) throw new Error(`${label} 必须为正整数`);
}

function requireNonNegativeInteger(value, label) {
  if (!Number.isInteger(value) || value < 0) throw new Error(`${label} 必须为非负整数`);
}

function requirePositiveNumber(value, label) {
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${label} 必须为有限正数`);
}

function requireNonEmptyString(value, label) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${label} 必须为非空字符串`);
  }
}

function requireIsoTimestamp(value, label) {
  requireNonEmptyString(value, label);
  if (Number.isNaN(Date.parse(value))) throw new Error(`${label} 必须为有效时间戳`);
}

function requireClose(actual, expected, label) {
  if (!Number.isFinite(actual) || !Number.isFinite(expected) || Math.abs(actual - expected) > 1e-12) {
    throw new Error(
      `${label} 不匹配: expected=${JSON.stringify(expected)} actual=${JSON.stringify(actual)}`,
    );
  }
}

function requireJsonEqual(actual, expected, label) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${label} JSON 不一致`);
  }
}

function requireSevenRows(rows, label, indexKey) {
  if (!Array.isArray(rows) || rows.length !== 7) {
    throw new Error(`${label} 必须恰为七行`);
  }
  for (let index = 0; index < 7; index += 1) {
    requireEqual(rows[index]?.[indexKey], index + 1, `${label}[${index}].${indexKey}`);
  }
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function sha256(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function gitText(cwd, gitArgs, allowEmpty = false) {
  const result = spawnSync("git", gitArgs, {
    cwd,
    encoding: "utf8",
    env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
    shell: false,
  });
  if (result.status !== 0) fail(`git ${gitArgs.join(" ")} failed`);
  const text = result.stdout.trim();
  if (!allowEmpty && text === "") fail(`git ${gitArgs.join(" ")} returned empty`);
  return text;
}

function gitBuffer(cwd, gitArgs) {
  const result = spawnSync("git", gitArgs, {
    cwd,
    encoding: null,
    env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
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
  console.error(`✗ FAIL · T7b technical acceptance: ${message}`);
  process.exit(1);
}
