#!/usr/bin/env node
/**
 * T7b 独立 L4 汇总与技术放行器。必须从锁定且 clean 的 supervisor worktree 执行。
 *
 * 前提：t7b-technical-acceptance.mjs 已生成不可覆盖的 machine-evidence.json，
 * 随后 supervisor 真实派发两个不同的独立 reviewer task，并逐字保存原始输出及
 * 对应结构化报告。本脚本只验证这些既有事实，最高生成
 * TECHNICAL_ACCEPTANCE_PASS / READY_FOR_USER_APPROVAL；永不授权 push/PR/merge。
 */
import {
  existsSync,
  lstatSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const scriptPath = fileURLToPath(import.meta.url);
const supervisorRoot = resolve(dirname(scriptPath), "..");
const manifest = readJson(resolve(supervisorRoot, "acceptance/iterations/T7b/manifest.json"));
const args = parseArgs(process.argv.slice(2));
if (args.target === undefined) {
  fail("用法: t7b-finalize-acceptance.mjs --target <engineer-worktree>");
}

const target = realpathSync(args.target);
const sourceCommit = manifest.sourceCommit;
const supervisorCommit = gitText(supervisorRoot, ["rev-parse", "HEAD"]);
const engineerCommit = gitText(target, ["rev-parse", "HEAD"]);
const engineerTree = gitText(target, ["rev-parse", "HEAD^{tree}"]);
const evidenceDir = resolve(supervisorRoot, "reports/t7b", engineerCommit);
const finalPath = resolve(evidenceDir, manifest.finalEvidenceFiles.technicalAcceptance);

assertSupervisorImmutable("finalizer 启动");
assertNoReplaceRefs(target, "finalizer engineer");
assertWorkingTreeMatchesCommit(target, engineerCommit, "finalizer engineer");
if (existsSync(finalPath)) fail(`拒绝覆盖既有最终技术报告: ${finalPath}`);

runBoundary();
assertSupervisorImmutable("boundary 后");
assertWorkingTreeMatchesCommit(target, engineerCommit, "boundary 后 engineer");

const machinePath = resolve(evidenceDir, manifest.finalEvidenceFiles.machineEvidence);
requireRegularEvidenceFile(machinePath);
const machine = readJson(machinePath);
const machineHash = sha256(machinePath);
verifyMachineReport(machine);
const expectedMachineFiles = verifyMachineArtifactsAndSemantics(machine.evidenceHashes);

const changedFiles = gitBuffer(target, [
  "diff",
  "--name-only",
  "--diff-filter=ACMRTUXB",
  "-z",
  supervisorCommit,
  engineerCommit,
  "--",
])
  .toString("utf8")
  .split("\0")
  .filter(Boolean)
  .sort();
if (changedFiles.length === 0) fail("S..I changed files 为空");
if (new Set(changedFiles).size !== changedFiles.length) fail("S..I changed files 出现重复");

const reviewedDiffSha256 = createHash("sha256")
  .update(
    gitBuffer(target, [
      "diff",
      "--binary",
      "--full-index",
      supervisorCommit,
      engineerCommit,
      "--",
    ]),
  )
  .digest("hex");

const reviews = [];
for (const [angle, policy] of Object.entries(manifest.l4Policy.angles)) {
  reviews.push(
    verifyL4Report({
      angle,
      policy,
      machine,
      machineHash,
      reviewedDiffSha256,
      changedFiles,
    }),
  );
}
if (reviews.length !== 2) fail(`L4 必须恰为两路，实际 ${reviews.length}`);
if (reviews[0].reviewer === reviews[1].reviewer) fail("两路 L4 reviewer 必须不同");
if (reviews[0].reviewerTaskId === reviews[1].reviewerTaskId) {
  fail("两路 L4 reviewerTaskId 必须不同");
}

verifyEvidenceDirectorySet(expectedMachineFiles);
assertSupervisorImmutable("finalizer 写报告前");
assertWorkingTreeMatchesCommit(target, engineerCommit, "finalizer 写报告前 engineer");

const completedAt = new Date().toISOString();
const evidenceHashes = hashFinalEvidenceDirectory();
const report = {
  schemaVersion: 1,
  taskId: manifest.taskId,
  status: "TECHNICAL_ACCEPTANCE_PASS",
  pass: true,
  readyForUserApproval: true,
  finalAcceptancePass: false,
  userReleaseApproval: "NOT_GRANTED_BY_SCRIPT",
  completedAt,
  sourceCommit,
  supervisorCommit,
  engineerCommit,
  engineerTree,
  machineEvidence: {
    path: manifest.finalEvidenceFiles.machineEvidence,
    sha256: machineHash,
    completedAt: machine.completedAt,
  },
  reviewedDiffSha256,
  reviewedFiles: changedFiles,
  independentL4: reviews.map((review) => ({
    angle: review.angle,
    reviewer: review.reviewer,
    reviewerTaskId: review.reviewerTaskId,
    report: review.report,
    reportSha256: review.reportSha256,
    rawOutput: review.rawOutput,
    rawOutputSha256: review.rawOutputSha256,
    reviewedAt: review.reviewedAt,
  })),
  evidenceHashes,
};
safeWriteJson(finalPath, report);

console.log("\nT7b technical acceptance: TECHNICAL_ACCEPTANCE_PASS");
console.log("验收状态: READY_FOR_USER_APPROVAL（仍禁止 push/PR/merge，等待用户明确许可）");

function runBoundary() {
  const result = spawnSync(
    process.execPath,
    [
      resolve(supervisorRoot, "scripts/verify-t7b-boundary.mjs"),
      "--target",
      target,
      "--expected-head",
      engineerCommit,
    ],
    {
      cwd: supervisorRoot,
      encoding: "utf8",
      env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
      shell: false,
      maxBuffer: 32 * 1024 * 1024,
    },
  );
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) fail(`最终 boundary 失败，exit=${result.status ?? 1}`);
}

function verifyMachineReport(report) {
  requireBinding(report, "machine");
  requireEqual(report.schemaVersion, 1, "machine.schemaVersion");
  requireEqual(report.taskId, manifest.taskId, "machine.taskId");
  requireEqual(report.status, "MACHINE_EVIDENCE_PASS", "machine.status");
  requireEqual(report.pass, true, "machine.pass");
  requireEqual(report.readyForUserApproval, false, "machine.readyForUserApproval");
  requireEqual(report.finalAcceptancePass, false, "machine.finalAcceptancePass");
  requireEqual(report.userReleaseApproval, "NOT_GRANTED_BY_SCRIPT", "machine user approval");
  requireEqual(report.independentL4Status, "PENDING", "machine.independentL4Status");
  requireEqual(
    report.l4NotPresentAtMachineCompletion,
    true,
    "machine.l4NotPresentAtMachineCompletion",
  );
  requireTimestamp(report.startedAt, "machine.startedAt");
  requireTimestamp(report.completedAt, "machine.completedAt");
  if (Date.parse(report.completedAt) < Date.parse(report.startedAt)) {
    throw new Error("machine.completedAt 早于 startedAt");
  }
  if (!Array.isArray(report.results) || report.results.length === 0) {
    throw new Error("machine.results 必须为非空数组");
  }
  for (const result of report.results) {
    requireNonEmptyString(result?.name, "machine result.name");
    requireEqual(result?.pass, true, `machine result ${result?.name}`);
  }
  requireStringArrayExact(
    report.results.map((result) => result.name),
    [
      "engineer gate bound to I",
      "fresh evidence checkout",
      "fresh evidence bytes bound to I tree",
      "fresh evidence dependencies",
      "deterministic and no-draw replay",
      "negative probes",
      "post-probe candidate tree/status restore",
      "production browser evidence",
      "post-browser tracked bytes remain I",
      "machine evidence integrity",
      "debt #4/#6 measurement",
    ],
    "machine result stages",
  );
  if (
    report.evidenceHashes === null ||
    typeof report.evidenceHashes !== "object" ||
    Array.isArray(report.evidenceHashes) ||
    Object.keys(report.evidenceHashes).length === 0
  ) {
    throw new Error("machine.evidenceHashes 必须为非空对象");
  }
}

function verifyMachineArtifactsAndSemantics(hashes) {
  const expectedFiles = new Set([
    "engineer-gate.json",
    "deterministic-replay.json",
    "no-draw-settle.json",
    "negative-probes.json",
    "browser-evidence.json",
    "debt-measurements.json",
  ]);

  const gate = readEvidenceJson("engineer-gate.json");
  requireBinding(gate, "engineer gate");
  requireEqual(gate.taskId, manifest.taskId, "engineer gate.taskId");
  requireEqual(gate.status, "ENGINEER_GATE_PASS", "engineer gate.status");
  requireEqual(gate.pass, true, "engineer gate.pass");
  requireEqual(gate.finalAcceptancePass, false, "engineer gate.finalAcceptancePass");
  requireEqual(
    gate.supervisorTree,
    gitText(supervisorRoot, ["rev-parse", `${supervisorCommit}^{tree}`]),
    "engineer gate.supervisorTree",
  );
  requireEqual(
    gate.contractSha256,
    sha256(resolve(supervisorRoot, "acceptance/iterations/T7b/contract.json")),
    "engineer gate.contractSha256",
  );
  requireEqual(
    gate.manifestSha256,
    sha256(resolve(supervisorRoot, "acceptance/iterations/T7b/manifest.json")),
    "engineer gate.manifestSha256",
  );
  requireEqual(gate.execution?.engineerNodeModulesUsed, false, "engineer gate dependency source");
  if (!Array.isArray(gate.results) || gate.results.some((result) => result?.pass !== true)) {
    throw new Error("engineer gate.results 必须全部 PASS");
  }
  requireStringArrayExact(
    gate.results.map((result) => result.name),
    manifest.engineerGateStages,
    "engineer gate stages",
  );
  requireJsonEqual(
    gate.lockedCombatSimulation?.methods,
    manifest.lockedCombatSimulation.methods.map(({ name, sha256: hash }) => ({
      name,
      sha256: hash,
    })),
    "engineer gate locked methods",
  );

  const deterministic = readEvidenceJson("deterministic-replay.json");
  requireBinding(deterministic, "deterministic");
  requireEqual(deterministic.pass, true, "deterministic.pass");
  requireEqual(deterministic.seed, 1, "deterministic.seed");
  requireEqual(
    deterministic.sameSeedSnapshotByteIdentical,
    true,
    "deterministic snapshot identity",
  );
  requireEqual(
    deterministic.sameSeedEventTraceByteIdentical,
    true,
    "deterministic event identity",
  );
  const snapshotA = verifyArtifactDescriptor(
    deterministic.artifacts?.snapshotA,
    "deterministic-snapshots-a.json",
    expectedFiles,
    "snapshotA",
  );
  const snapshotB = verifyArtifactDescriptor(
    deterministic.artifacts?.snapshotB,
    "deterministic-snapshots-b.json",
    expectedFiles,
    "snapshotB",
  );
  const eventsA = verifyArtifactDescriptor(
    deterministic.artifacts?.eventsA,
    "deterministic-events-a.json",
    expectedFiles,
    "eventsA",
  );
  const eventsB = verifyArtifactDescriptor(
    deterministic.artifacts?.eventsB,
    "deterministic-events-b.json",
    expectedFiles,
    "eventsB",
  );
  requireEqual(snapshotA, snapshotB, "deterministic snapshot artifact hashes");
  requireEqual(eventsA, eventsB, "deterministic event artifact hashes");

  const noDraw = readEvidenceJson("no-draw-settle.json");
  requireBinding(noDraw, "no-draw");
  requireEqual(noDraw.pass, true, "no-draw.pass");
  requireEqual(noDraw.seed, 1, "no-draw.seed");
  requireEqual(noDraw.usedDraw, false, "no-draw.usedDraw");
  requireEqual(noDraw.usedLingji, false, "no-draw.usedLingji");
  requireEqual(noDraw.settled, true, "no-draw.settled");
  requireEqual(noDraw.wavesDispatched, 7, "no-draw.wavesDispatched");
  requireNonNegativeInteger(noDraw.wavesCleared, "no-draw.wavesCleared");
  if (noDraw.wavesCleared > 7) throw new Error("no-draw.wavesCleared 大于 7");
  requirePositiveInteger(noDraw.combatEffectEventCount, "no-draw.combatEffectEventCount");
  requireSevenRows(noDraw.capacityExpected?.rows, "no-draw.capacityExpected.rows", "index");
  requireSevenRows(noDraw.capacityActual?.rows, "no-draw.capacityActual.rows", "waveIndex");
  requireSevenRows(noDraw.delta?.rows, "no-draw.delta.rows", "waveIndex");
  requireEqual(
    noDraw.sampleDefinition?.classification,
    "CALIBRATION_SAMPLE_ONLY",
    "no-draw sample classification",
  );
  requireEqual(noDraw.sampleDefinition?.seed, 1, "no-draw sample seed");
  const capacityRawHash = verifyArtifactDescriptor(
    noDraw.capacityRawEvidence,
    "capacity-measurement.raw.json",
    expectedFiles,
    "capacity raw evidence",
  );
  requireEqual(noDraw.rawEvidenceHash, capacityRawHash, "no-draw rawEvidenceHash");

  const negative = readEvidenceJson("negative-probes.json");
  requireBinding(negative, "negative probes");
  requireEqual(negative.schemaVersion, 3, "negative probes.schemaVersion");
  requireEqual(negative.pass, true, "negative probes.pass");
  requireEqual(
    negative.expectedCollectedTests,
    manifest.expectedT7bTestCount,
    "negative probes.expectedCollectedTests",
  );
  verifyProbeBinding(negative.initialBinding, "negative initial");
  verifyProbeBinding(negative.finalBinding, "negative final");
  const probeIds = new Set(Object.keys(manifest.negativeProbePolicy.probes));
  if (!Array.isArray(negative.probes) || negative.probes.length !== probeIds.size) {
    throw new Error("negative probes 数量不匹配");
  }
  for (const probe of negative.probes) {
    if (!probeIds.delete(probe.id)) throw new Error(`negative probe 未知或重复: ${probe.id}`);
    const policy = manifest.negativeProbePolicy.probes[probe.id];
    requireEqual(probe.gateRejected, true, `${probe.id}.gateRejected`);
    requireEqual(probe.jsonParsed, true, `${probe.id}.jsonParsed`);
    requireEqual(probe.collectedTests, manifest.expectedT7bTestCount, `${probe.id}.collectedTests`);
    requireEqual(probe.signal, null, `${probe.id}.signal`);
    if (!Number.isInteger(probe.exitCode) || probe.exitCode === 0) {
      throw new Error(`${probe.id}.exitCode 必须为非零整数`);
    }
    requireEqual(probe.infrastructureError, null, `${probe.id}.infrastructureError`);
    requireEqual(probe.restoreVerified, true, `${probe.id}.restoreVerified`);
    requireJsonEqual(probe.requiredFailedTests, policy.requiredFailedTests, `${probe.id}.required`);
    requireStringArrayExact(
      probe.requiredFailedTestsObserved,
      policy.requiredFailedTests,
      `${probe.id}.observed failures`,
    );
    requireJsonEqual(probe.missingRequiredFailures, [], `${probe.id}.missing failures`);
    verifyProbeBinding(probe.before, `${probe.id}.before`);
    verifyProbeBinding(probe.restoration, `${probe.id}.restoration`);
    verifyMutationHashes(probe);
    verifyArtifactDescriptor(
      probe.log,
      `negative-${probe.id}.log`,
      expectedFiles,
      `${probe.id}.log`,
    );
  }
  if (probeIds.size !== 0) throw new Error(`negative probes 缺失: ${[...probeIds].join(", ")}`);

  const browser = readEvidenceJson("browser-evidence.json");
  requireBinding(browser, "browser");
  requireEqual(browser.pass, true, "browser.pass");
  requireEqual(browser.seed, 1, "browser.seed");
  requireEqual(browser.bundleMode, "production", "browser.bundleMode");
  requireEqual(browser.bindingCoverageComplete, true, "browser.bindingCoverageComplete");
  requireEqual(browser.captureCoverageComplete, true, "browser.captureCoverageComplete");
  requireJsonEqual(browser.buildEntryPoints, ["index.html", "t7b-evidence.html"], "browser entries");
  if (!/^[a-f0-9]{64}$/.test(browser.buildSha256 ?? "")) {
    throw new Error("browser.buildSha256 非法");
  }
  requireEqual(browser.browser?.webgl2, true, "browser.webgl2");
  if (!["headless", "headed"].includes(browser.browser?.mode)) {
    throw new Error("browser.mode 非法");
  }
  for (const key of [
    "consoleErrors",
    "pageErrors",
    "requestFailures",
    "firstPartyHttpErrors",
    "unhandledRejections",
    "webglContextLost",
    "effectNodesAfterCleanup",
  ]) {
    requireEqual(browser[key], 0, `browser.${key}`);
  }
  const expectedCaptures = new Map();
  for (const viewport of [
    { width: 1280, height: 720, deviceScaleFactor: 1 },
    { width: 390, height: 844, deviceScaleFactor: 1 },
  ]) {
    expectedCaptures.set(`browser-production-${viewport.width}x${viewport.height}.png`, {
      viewport,
      cases: ["production"],
      captureType: "viewport",
    });
    for (const kind of ["fusion:thunder", "fusion:ice", "fusion:poison", "delayed_aoe"]) {
      expectedCaptures.set(
        `browser-${kind.replaceAll(":", "-")}-${viewport.width}x${viewport.height}.png`,
        { viewport, cases: [kind], captureType: "element" },
      );
    }
  }
  if (!Array.isArray(browser.captures) || browser.captures.length !== 10) {
    throw new Error("browser.captures 必须恰为 10");
  }
  for (const capture of browser.captures) {
    const expectedCapture = expectedCaptures.get(capture.path);
    if (expectedCapture === undefined) {
      throw new Error(`browser capture 未知或重复: ${capture.path}`);
    }
    expectedCaptures.delete(capture.path);
    verifyArtifactDescriptor(capture, capture.path, expectedFiles, `capture ${capture.path}`);
    requireEqual(capture.buildSha256, browser.buildSha256, `capture build ${capture.path}`);
    requirePositiveInteger(capture.bytes, `capture bytes ${capture.path}`);
    requireTimestamp(capture.capturedAt, `capture time ${capture.path}`);
    requireJsonEqual(capture.viewport, expectedCapture.viewport, `capture viewport ${capture.path}`);
    requireJsonEqual(capture.cases, expectedCapture.cases, `capture cases ${capture.path}`);
    requireEqual(
      capture.captureType,
      expectedCapture.captureType,
      `capture type ${capture.path}`,
    );
  }
  if (expectedCaptures.size !== 0) {
    throw new Error(`browser capture 缺失: ${[...expectedCaptures.keys()].join(", ")}`);
  }
  verifyBrowserBindings(browser.effectBindings);

  const debt = readEvidenceJson("debt-measurements.json");
  requireBinding(debt, "debt measurements");
  requireEqual(debt.pass, true, "debt.pass");
  requireEqual(debt.measurementPass, true, "debt.measurementPass");
  requireEqual(debt.debt4?.status, "MEASURED_NOT_CLOSED", "debt4.status");
  requireEqual(debt.debt4?.closed, false, "debt4.closed");
  requireEqual(debt.debt4?.closureClaim, "NOT_CLOSED", "debt4.closureClaim");
  requireEqual(debt.debt4?.followUp, "T7b-BAL", "debt4.followUp");
  requireEqual(debt.debt4?.balanceChanged, false, "debt4.balanceChanged");
  requireEqual(debt.debt6?.status, "MEASURED_NOT_CLOSED", "debt6.status");
  requireEqual(debt.debt6?.closed, false, "debt6.closed");
  requireEqual(debt.debt6?.closureClaim, "NOT_CLOSED", "debt6.closureClaim");
  requireEqual(debt.debt6?.balanceChanged, false, "debt6.balanceChanged");
  requireNonEmptyString(debt.debt4?.conclusion, "debt4.conclusion");
  requireNonEmptyString(debt.debt6?.conclusion, "debt6.conclusion");
  requireEqual(debt.debt4?.rawEvidenceHash, capacityRawHash, "debt4.rawEvidenceHash");

  requireStringArrayExact(Object.keys(hashes), [...expectedFiles], "machine evidence fixed file set");
  for (const [name, expectedHash] of Object.entries(hashes)) {
    requireCanonicalEvidenceName(name);
    if (!/^[a-f0-9]{64}$/.test(expectedHash)) {
      throw new Error(`machine evidence hash 非法: ${name}`);
    }
    const path = resolve(evidenceDir, name);
    requireRegularEvidenceFile(path);
    requireEqual(sha256(path), expectedHash, `machine artifact ${name}`);
  }
  return expectedFiles;
}

function readEvidenceJson(name) {
  requireCanonicalEvidenceName(name);
  const path = resolve(evidenceDir, name);
  requireRegularEvidenceFile(path);
  return readJson(path);
}

function verifyArtifactDescriptor(artifact, expectedPath, expectedFiles, label) {
  if (artifact === null || typeof artifact !== "object") {
    throw new Error(`${label} artifact 缺失`);
  }
  requireEqual(artifact.path, expectedPath, `${label}.path`);
  requireCanonicalEvidenceName(artifact.path);
  if (!/^[a-f0-9]{64}$/.test(artifact.sha256 ?? "")) {
    throw new Error(`${label}.sha256 非法`);
  }
  const path = resolve(evidenceDir, artifact.path);
  requireRegularEvidenceFile(path);
  const actual = sha256(path);
  requireEqual(actual, artifact.sha256, `${label}.sha256`);
  if (artifact.bytes !== undefined) {
    requireEqual(readFileSync(path).length, artifact.bytes, `${label}.bytes`);
  }
  expectedFiles.add(artifact.path);
  return actual;
}

function verifyProbeBinding(binding, label) {
  if (binding === null || typeof binding !== "object") throw new Error(`${label} 缺失`);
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
    throw new Error(`${probe.id} mutation 没有改变字节`);
  }
  requireEqual(hashes.before, hashes.afterRestore, `${probe.id}.mutation restore`);
}

function verifyBrowserBindings(bindings) {
  if (!Array.isArray(bindings) || bindings.length !== 8) {
    throw new Error("browser.effectBindings 必须恰为 8");
  }
  const expected = new Set();
  for (const viewport of ["1280x720", "390x844"]) {
    for (const kind of ["fusion:thunder", "fusion:ice", "fusion:poison", "delayed_aoe"]) {
      expected.add(`${kind}@${viewport}`);
    }
  }
  for (const item of bindings) {
    const key = `${item.effectKind}@${item.viewport?.width}x${item.viewport?.height}`;
    if (!expected.delete(key)) throw new Error(`browser binding 未知或重复: ${key}`);
    requireEqual(item.seed, 1, `${key}.seed`);
    requireEqual(item.viewport?.deviceScaleFactor, 1, `${key}.deviceScaleFactor`);
    for (const flag of [
      "effectInstanceIdValid",
      "eventStateBound",
      "eventMetadataBound",
      "targetSetExact",
      "effectTargetsNonEmpty",
      "effectResultsNonEmpty",
      "selectedResultTargetsWithinEffect",
      "relatedEventsEnvelopeValid",
      "damageOwnerUnique",
      "createdNodeAccountingValid",
      "pixelVisibilityValid",
    ]) {
      requireEqual(item[flag], true, `${key}.${flag}`);
    }
    for (const count of [
      "pixelDifferenceCount",
      "createdEffectMeshCount",
      "stateChangeCount",
      "resultCount",
      "visibleNodeCount",
    ]) {
      requirePositiveInteger(item[count], `${key}.${count}`);
    }
    if (item.pixelDifferenceCount < 4) {
      throw new Error(`${key}.pixelDifferenceCount 必须 >= 4`);
    }
    const effectTargets = item.targetEntityIds;
    const selectedTargets = item.selectedResultTargetEntityIds;
    if (
      !Array.isArray(effectTargets) ||
      effectTargets.length === 0 ||
      effectTargets.some((target) => !Number.isInteger(target)) ||
      new Set(effectTargets).size !== effectTargets.length ||
      !Array.isArray(selectedTargets) ||
      selectedTargets.length === 0 ||
      selectedTargets.some((target) => !effectTargets.includes(target))
    ) {
      throw new Error(`${key}.selected targets 未被 effect targets 覆盖`);
    }
    requireJsonEqual(
      item.damageClaimTargetEntityIds,
      item.actualTargetEntityIds,
      `${key}.damage targets`,
    );
    if (
      !Array.isArray(item.actualDeltas) ||
      !Array.isArray(item.reportedDeltas) ||
      item.actualDeltas.length !== item.reportedDeltas.length ||
      item.actualDeltas.length !== item.stateChangeCount
    ) {
      throw new Error(`${key}.delta 数量不匹配`);
    }
    for (let index = 0; index < item.actualDeltas.length; index += 1) {
      requireEqual(
        item.actualDeltas[index]?.targetEntityId,
        item.reportedDeltas[index]?.targetEntityId,
        `${key}.delta[${index}].target`,
      );
      requireClose(
        item.actualDeltas[index]?.damage,
        item.reportedDeltas[index]?.damage,
        `${key}.delta[${index}].damage`,
      );
    }
    if (
      !Array.isArray(item.visibleNodes) ||
      !item.visibleNodes.some((node) => node?.visible === true)
    ) {
      throw new Error(`${key} 缺可见节点`);
    }
    if (!Array.isArray(item.unaccountedMeshNames) || item.unaccountedMeshNames.length !== 0) {
      throw new Error(`${key} 存在未核算 mesh`);
    }
    if (!Array.isArray(item.relatedEvents) || item.relatedEvents.length === 0) {
      throw new Error(`${key} 缺 relatedEvents`);
    }
    const relatedIds = item.relatedEvents.map((event) => event?.effectInstanceId);
    if (
      new Set(relatedIds).size !== relatedIds.length ||
      item.relatedEvents.some(
        (event) =>
          event?.stage !== "applied" ||
          !Number.isInteger(event.attackId) ||
          !Number.isInteger(event.simulationStep) ||
          typeof event.effectInstanceId !== "string" ||
          event.effectInstanceId.trim() === "",
      )
    ) {
      throw new Error(`${key} relatedEvents envelope 非法或 ID 重复`);
    }
    const selectedResults = Array.isArray(item.event?.results) ? item.event.results : [];
    if (
      selectedResults.length === 0 ||
      selectedResults.some((result) => !validEffectResult(result))
    ) {
      throw new Error(`${key} selected event results 非法`);
    }
    requireEqual(item.event?.effectKind, item.effectKind, `${key}.event.effectKind`);
    requireEqual(item.event?.effectInstanceId, item.effectInstanceId, `${key}.event effect ID`);
    requireEqual(item.selectedResultCount, selectedResults.length, `${key}.selectedResultCount`);
    const damageRows = item.relatedEvents.flatMap((event) =>
      (Array.isArray(event?.results) ? event.results : []).filter(
        (result) => (result.shieldDamage ?? 0) + (result.hpDamage ?? 0) > 1e-8,
      ),
    );
    requireEqual(item.resultCount, damageRows.length, `${key}.resultCount`);
    if (
      item.relatedEvents.some(
        (event) =>
          event.attackId !== item.event?.attackId ||
          event.simulationStep !== item.event?.simulationStep,
      )
    ) {
      throw new Error(`${key} relatedEvents 不属于同一 attack/step`);
    }
  }
  if (expected.size !== 0) throw new Error(`browser bindings 缺失: ${[...expected].join(", ")}`);
}

function validEffectResult(result) {
  if (!Number.isInteger(result?.targetEntityId)) return false;
  const fields = [result.shieldDamage, result.hpDamage, result.slowPct, result.heal]
    .filter((value) => value !== undefined);
  if (fields.length === 0 || fields.some((value) => !Number.isFinite(value))) return false;
  if (result.shieldDamage !== undefined && result.shieldDamage < 0) return false;
  if (result.hpDamage !== undefined && result.hpDamage < 0) return false;
  if (result.heal !== undefined && result.heal < 0) return false;
  if (
    result.slowPct !== undefined &&
    (result.slowPct < 0 || result.slowPct >= 100)
  ) {
    return false;
  }
  return fields.some((value) => value > 1e-8);
}

function verifyL4Report({
  angle,
  policy,
  machine,
  machineHash,
  reviewedDiffSha256,
  changedFiles,
}) {
  requireCanonicalEvidenceName(policy.report);
  requireCanonicalEvidenceName(policy.rawOutput);
  const reportPath = resolve(evidenceDir, policy.report);
  const rawPath = resolve(evidenceDir, policy.rawOutput);
  requireRegularEvidenceFile(reportPath);
  requireRegularEvidenceFile(rawPath);
  const report = readJson(reportPath);
  const machineCompletedMs = Date.parse(machine.completedAt);

  requireBinding(report, `L4 ${angle}`);
  requireEqual(report.schemaVersion, 1, `L4 ${angle}.schemaVersion`);
  requireEqual(report.taskId, manifest.taskId, `L4 ${angle}.taskId`);
  requireEqual(report.status, "L4_PASS", `L4 ${angle}.status`);
  requireEqual(report.pass, true, `L4 ${angle}.pass`);
  requireEqual(report.readyForUserApproval, false, `L4 ${angle}.readyForUserApproval`);
  requireEqual(report.finalAcceptancePass, false, `L4 ${angle}.finalAcceptancePass`);
  requireEqual(report.angle, angle, `L4 ${angle}.angle`);
  requireEqual(report.reviewerRole, manifest.l4Policy.reviewerRole, `L4 ${angle}.role`);
  requireEqual(report.provenance, manifest.l4Policy.provenance, `L4 ${angle}.provenance`);
  requireNonEmptyString(report.reviewer, `L4 ${angle}.reviewer`);
  requireNonEmptyString(report.reviewerTaskId, `L4 ${angle}.reviewerTaskId`);
  if (!/^\/root\/[a-z0-9][a-z0-9_/-]*$/.test(report.reviewerTaskId)) {
    throw new Error(`L4 ${angle}.reviewerTaskId 不是规范独立任务 ID`);
  }
  requireTimestamp(report.reviewedAt, `L4 ${angle}.reviewedAt`);
  if (
    manifest.l4Policy.reportsMustPostdateMachineEvidence &&
    Date.parse(report.reviewedAt) < machineCompletedMs
  ) {
    throw new Error(`L4 ${angle} 早于 machine evidence`);
  }
  requireEqual(report.machineEvidenceSha256, machineHash, `L4 ${angle}.machine hash`);
  requireEqual(report.reviewedDiffSha256, reviewedDiffSha256, `L4 ${angle}.diff hash`);
  requireStringArrayExact(report.reviewedFiles, changedFiles, `L4 ${angle}.reviewedFiles`);
  requireNonEmptyString(report.summary, `L4 ${angle}.summary`);
  requireEqual(report.blockers, 0, `L4 ${angle}.blockers`);
  requireEqual(report.highs, 0, `L4 ${angle}.highs`);

  if (!Array.isArray(report.findings)) throw new Error(`L4 ${angle}.findings 必须为数组`);
  for (const finding of report.findings) {
    const severity = String(finding?.severity ?? "").toLowerCase();
    if (severity === "blocker" || severity === "high") {
      throw new Error(`L4 ${angle} 仍有 ${severity} finding`);
    }
  }

  verifyChecks(report.checks, policy.requiredChecks, angle);
  requireEqual(report.rawOutput?.path, policy.rawOutput, `L4 ${angle}.raw path`);
  const rawBytes = readFileSync(rawPath);
  requireEqual(report.rawOutput?.sha256, sha256(rawPath), `L4 ${angle}.raw hash`);
  requireEqual(report.rawOutput?.bytes, rawBytes.length, `L4 ${angle}.raw bytes`);
  if (rawBytes.length < 160) throw new Error(`L4 ${angle} 原始输出过短`);
  const rawText = rawBytes.toString("utf8");
  if (!Buffer.from(rawText, "utf8").equals(rawBytes)) {
    throw new Error(`L4 ${angle} 原始输出不是规范 UTF-8`);
  }
  for (const marker of [
    `reviewerTaskId=${report.reviewerTaskId}`,
    `angle=${angle}`,
    "verdict=L4_PASS",
    "--- BEGIN REVIEWER FINAL OUTPUT ---",
    "--- END REVIEWER FINAL OUTPUT ---",
  ]) {
    if (!rawText.includes(marker)) throw new Error(`L4 ${angle} 原始输出缺标记: ${marker}`);
  }
  if (statSync(rawPath).mtimeMs < machineCompletedMs) {
    throw new Error(`L4 ${angle} 原始输出文件早于 machine evidence`);
  }
  if (statSync(reportPath).mtimeMs < machineCompletedMs) {
    throw new Error(`L4 ${angle} 结构化报告早于 machine evidence`);
  }

  return {
    angle,
    reviewer: report.reviewer,
    reviewerTaskId: report.reviewerTaskId,
    report: policy.report,
    reportSha256: sha256(reportPath),
    rawOutput: policy.rawOutput,
    rawOutputSha256: sha256(rawPath),
    reviewedAt: report.reviewedAt,
  };
}

function verifyChecks(checks, expectedNames, angle) {
  if (!Array.isArray(checks) || checks.length !== expectedNames.length) {
    throw new Error(`L4 ${angle}.checks 数量不匹配`);
  }
  const observed = new Map();
  for (const check of checks) {
    requireNonEmptyString(check?.name, `L4 ${angle} check.name`);
    if (observed.has(check.name)) throw new Error(`L4 ${angle} check 重复: ${check.name}`);
    requireEqual(check.pass, true, `L4 ${angle} check ${check.name}`);
    requireNonEmptyString(check.evidence, `L4 ${angle} check ${check.name}.evidence`);
    observed.set(check.name, check);
  }
  requireStringArrayExact([...observed.keys()], expectedNames, `L4 ${angle} check names`);
}

function verifyEvidenceDirectorySet(expectedMachineFiles) {
  const expected = new Set([
    ...expectedMachineFiles,
    manifest.finalEvidenceFiles.machineEvidence,
  ]);
  for (const policy of Object.values(manifest.l4Policy.angles)) {
    expected.add(policy.report);
    expected.add(policy.rawOutput);
  }
  const actual = readdirSync(evidenceDir).sort();
  requireStringArrayExact(actual, [...expected], "final evidence directory files");
}

function hashFinalEvidenceDirectory() {
  const hashes = {};
  for (const name of readdirSync(evidenceDir).sort()) {
    if (name.includes(".tmp-")) throw new Error(`final evidence 发现临时文件: ${name}`);
    if (name === manifest.finalEvidenceFiles.technicalAcceptance) {
      continue;
    }
    requireCanonicalEvidenceName(name);
    const path = resolve(evidenceDir, name);
    requireRegularEvidenceFile(path);
    hashes[name] = sha256(path);
  }
  return hashes;
}

function requireBinding(report, label) {
  requireEqual(report.sourceCommit, sourceCommit, `${label}.sourceCommit`);
  requireEqual(report.supervisorCommit, supervisorCommit, `${label}.supervisorCommit`);
  requireEqual(report.engineerCommit, engineerCommit, `${label}.engineerCommit`);
  requireEqual(report.engineerTree, engineerTree, `${label}.engineerTree`);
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

function requireRegularEvidenceFile(path) {
  if (!existsSync(path)) throw new Error(`证据不存在: ${path}`);
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(`证据不是普通文件: ${path}`);
  const real = realpathSync(path);
  const root = realpathSync(evidenceDir);
  if (!real.startsWith(`${root}/`)) throw new Error(`证据真实路径越界: ${path}`);
}

function requireCanonicalEvidenceName(name) {
  if (
    typeof name !== "string" ||
    name.length === 0 ||
    name !== name.normalize("NFC") ||
    name.includes("/") ||
    name.includes("\\") ||
    name.includes("\0") ||
    name === "." ||
    name === ".."
  ) {
    throw new Error(`证据文件名非法: ${JSON.stringify(name)}`);
  }
}

function safeWriteJson(path, value) {
  if (existsSync(path)) fail(`拒绝覆盖既有证据: ${path}`);
  const temporary = `${path}.tmp-${process.pid}`;
  writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx" });
  renameSync(temporary, path);
}

function requireStringArrayExact(actual, expected, label) {
  if (!Array.isArray(actual) || actual.some((value) => typeof value !== "string")) {
    throw new Error(`${label} 必须为字符串数组`);
  }
  const actualSorted = [...actual].sort();
  const expectedSorted = [...expected].sort();
  if (
    new Set(actualSorted).size !== actualSorted.length ||
    JSON.stringify(actualSorted) !== JSON.stringify(expectedSorted)
  ) {
    throw new Error(`${label} 不一致`);
  }
}

function requireTimestamp(value, label) {
  requireNonEmptyString(value, label);
  if (Number.isNaN(Date.parse(value))) throw new Error(`${label} 必须为有效时间戳`);
}

function requirePositiveInteger(value, label) {
  if (!Number.isInteger(value) || value <= 0) throw new Error(`${label} 必须为正整数`);
}

function requireNonNegativeInteger(value, label) {
  if (!Number.isInteger(value) || value < 0) throw new Error(`${label} 必须为非负整数`);
}

function requireSevenRows(rows, label, indexKey) {
  if (!Array.isArray(rows) || rows.length !== 7) {
    throw new Error(`${label} 必须恰为七行`);
  }
  for (let index = 0; index < 7; index += 1) {
    requireEqual(rows[index]?.[indexKey], index + 1, `${label}[${index}].${indexKey}`);
  }
}

function requireClose(actual, expected, label) {
  if (
    !Number.isFinite(actual) ||
    !Number.isFinite(expected) ||
    Math.abs(actual - expected) > 1e-12
  ) {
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

function requireNonEmptyString(value, label) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${label} 必须为非空字符串`);
  }
}

function requireEqual(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(
      `${label} 不匹配: expected=${JSON.stringify(expected)} actual=${JSON.stringify(actual)}`,
    );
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
  console.error(`✗ FAIL · T7b finalizer: ${message}`);
  process.exit(1);
}
