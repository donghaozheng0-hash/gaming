#!/usr/bin/env node
/** MAP-RUNTIME-FOUNDATION-01 可信角色边界门。只能从锁定 supervisor worktree 运行。 */
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TASK_ID = "MAP-RUNTIME-FOUNDATION-01";
const LOCKED_SOURCE = "dc6de99f07b38413ce485e12e2b8324d39d69cc7";
const EXPECTED_TRUSTED = [
  "acceptance/contracts.json",
  `acceptance/iterations/${TASK_ID}/contract.json`,
  `acceptance/iterations/${TASK_ID}/manifest.json`,
  "docs/DESIGN_RULINGS.md",
  `docs/briefs/${TASK_ID}.md`,
  "docs/iterations/MAP-VISUAL-FOUNDATION-01/PROJECT_BOOK.md",
  `docs/iterations/${TASK_ID}/PROJECT_BOOK.md`,
  `docs/iterations/${TASK_ID}/REDLINES.md`,
  `docs/iterations/${TASK_ID}/DISPATCH.md`,
  `docs/iterations/${TASK_ID}/SUPERVISOR_MANUAL.md`,
  `docs/iterations/${TASK_ID}/SUPERVISOR_REPORT_DRAFT.md`,
  "scripts/verify-map-runtime-foundation-01-boundary.mjs",
  "scripts/map-runtime-foundation-01-quality-gate.mjs",
  "scripts/map-runtime-foundation-01-browser-evidence.mjs",
  "tests/map.runtime.foundation.gate.test.ts",
];
const EXPECTED_SUPERVISOR_MODIFIED = ["acceptance/contracts.json", "docs/DESIGN_RULINGS.md"];
const EXPECTED_SUPERVISOR_ADDED = EXPECTED_TRUSTED.filter((path) => !EXPECTED_SUPERVISOR_MODIFIED.includes(path));
const EXPECTED_ENGINEER = [
  "src/config/maps.json",
  "src/config/schema/maps.ts",
  "src/game/battle/map/MapGenerationSpec.ts",
  "src/game/battle/map/rng.ts",
  "src/game/battle/map/MapGenerator.ts",
  "src/game/infinite/InfiniteRunController.ts",
  "src/game/battle/combat/assembleBattle.ts",
  "src/app/InfiniteGameRuntime.ts",
];
const EXPECTED_ENGINEER_ADDED = ["src/game/battle/map/MapGenerationSpec.ts"];
const EXPECTED_ENGINEER_MODIFIED = EXPECTED_ENGINEER.filter((path) => !EXPECTED_ENGINEER_ADDED.includes(path));
const EXPECTED_DOMAINS = [
  "mapFamily",
  "pathTopology",
  "obstacleLayout",
  "transform",
  "slot",
  "leyline",
  "specialLayer",
];
const EXPECTED_SCREENSHOTS = [
  "actual-desktop-seed-1.png",
  "actual-portrait-seed-1.png",
  "actual-portrait-seed-2.png",
  "actual-portrait-seed-8.png",
  "actual-landscape-seed-1.png",
  "actual-portrait-restored-seed-1.png",
];
const LEGACY_CONFIG_PROJECTION_CANONICAL_SHA256 = "2d55111940ec108f78dfa587a7abd567351b7830b4463e22afa9329d9cbd1517";

const supervisorRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = readJson(resolve(supervisorRoot, `acceptance/iterations/${TASK_ID}/manifest.json`));
const contract = readJson(resolve(supervisorRoot, `acceptance/iterations/${TASK_ID}/contract.json`));
const args = parseArgs(process.argv.slice(2));
if (args.target === undefined) {
  fail("用法: verify-map-runtime-foundation-01-boundary.mjs --target <engineer-worktree> [--expected-head <sha>] [--expected-tree <sha>]");
}

verifyLockedPackageShape();
assertClean(supervisorRoot, "supervisor", false);
assertNoReplaceRefs(supervisorRoot, "supervisor");
for (const path of EXPECTED_TRUSTED) assertRegularFile(supervisorRoot, path);

const sourceCommit = gitText(supervisorRoot, ["rev-parse", "--verify", `${LOCKED_SOURCE}^{commit}`]);
const supervisorCommit = gitText(supervisorRoot, ["rev-parse", "HEAD"]);
const supervisorTree = gitText(supervisorRoot, ["rev-parse", "HEAD^{tree}"]);
verifySupervisorCommit(sourceCommit, supervisorCommit);

const target = realpathSync(resolve(args.target));
const targetTop = realpathSync(gitText(target, ["rev-parse", "--show-toplevel"]));
if (target !== targetTop) fail("target 必须是 engineer worktree 顶层");
if (target === realpathSync(supervisorRoot)) fail("target 不得与 supervisor worktree 相同");
assertNoReplaceRefs(target, "engineer");
assertClean(target, "engineer", true);

const origin = gitText(target, ["config", "--get", "remote.origin.url"]);
const supervisorOrigin = gitText(supervisorRoot, ["config", "--get", "remote.origin.url"]);
if (origin !== manifest.repository.origin || supervisorOrigin !== origin) fail("origin 与锁定仓库不一致");
const branchResult = gitResult(target, ["symbolic-ref", "--quiet", "--short", "HEAD"], [0, 1]);
const branch = branchResult.status === 0 ? branchResult.stdout.trim() : "(detached)";
if (manifest.repository.forbiddenBranches.includes(branch)) fail(`禁止在集成分支施工: ${branch}`);

const engineerCommit = gitText(target, ["rev-parse", "HEAD"]);
const engineerTree = gitText(target, ["rev-parse", "HEAD^{tree}"]);
if (args.expectedHead !== undefined && engineerCommit !== args.expectedHead) fail("engineer HEAD 漂移");
if (args.expectedTree !== undefined && engineerTree !== args.expectedTree) fail("engineer tree 漂移");
const commits = lines(gitText(target, ["rev-list", "--reverse", `${supervisorCommit}..${engineerCommit}`], true));
if (commits.length !== 1 || commits[0] !== engineerCommit) fail("S→I 必须恰有一个工程提交");
assertOnlyParent(target, engineerCommit, supervisorCommit, "I");
if (gitResult(target, ["merge-base", "--is-ancestor", sourceCommit, engineerCommit], [0, 1]).status !== 0) {
  fail("source 不是 engineer HEAD 祖先");
}

const changes = readNameStatus(gitBuffer(target, [
  "diff", "--name-status", "-z", "--find-renames", "--find-copies-harder", supervisorCommit, engineerCommit,
]));
verifyExactChanges(changes, EXPECTED_ENGINEER_ADDED, EXPECTED_ENGINEER_MODIFIED, "engineer");
for (const path of EXPECTED_ENGINEER) assertRegularFile(target, path);
verifyLegacyMapProjection(target);
scanEngineerDiff(target, supervisorCommit, engineerCommit);

console.log(`✓ PASS · ${TASK_ID} role boundary`);
console.log(`  source: ${sourceCommit}`);
console.log(`  supervisor: ${supervisorCommit}`);
console.log(`  supervisorTree: ${supervisorTree}`);
console.log(`  engineer: ${engineerCommit}`);
console.log(`  engineerTree: ${engineerTree}`);
console.log(`  branch: ${branch}`);
for (const path of EXPECTED_ENGINEER) console.log(`  - ${path}`);

function verifyLockedPackageShape() {
  if (manifest.taskId !== TASK_ID || contract.taskId !== TASK_ID) fail("taskId 漂移");
  if (manifest.status !== "SPEC_LOCKED" || contract.status !== "SPEC_LOCKED") fail("监督包尚未锁定");
  if (manifest.sourceCommit !== LOCKED_SOURCE || contract.sourceCommit !== LOCKED_SOURCE) fail("source 漂移");
  assertExactArray(manifest.trustedSupervisorFiles, EXPECTED_TRUSTED, "trustedSupervisorFiles");
  assertExactArray(manifest.engineerAllowedPaths, EXPECTED_ENGINEER, "engineerAllowedPaths");
  assertExactArray(manifest.requiredChangedPaths, EXPECTED_ENGINEER, "requiredChangedPaths");
  assertExactArray(manifest.requiredAddedPaths, EXPECTED_ENGINEER_ADDED, "requiredAddedPaths");
  assertExactArray(manifest.requiredModifiedPaths, EXPECTED_ENGINEER_MODIFIED, "requiredModifiedPaths");
  assertExactArray(manifest.repository.forbiddenBranches, ["main", "master"], "forbiddenBranches");
  assertExactArray(contract.mapRuntimeContract.rngDomains, EXPECTED_DOMAINS, "rngDomains");
  const expectedSalts = {
    mapFamily: 1296454221,
    pathTopology: 0,
    obstacleLayout: 1329746772,
    transform: 1414680147,
    slot: 1831565813,
    leyline: 1279613260,
    specialLayer: 1397769036,
  };
  if (JSON.stringify(contract.mapRuntimeContract.rngDomainSalts) !== JSON.stringify(expectedSalts) ||
      contract.mapRuntimeContract.v2CurrentProjectionMustEqualV1 !== true) fail("RNG派生/兼容投影红线漂移");
  const expectedRngBindings = [
    "mapFamilyRng", "pathTopologyRng", "obstacleLayoutRng", "transformRng",
    "slotRng", "leylineRng", "specialLayerRng",
  ];
  const consumption = contract.mapRuntimeContract.rngConsumptionShape;
  const expectedSelectionBindings = {
    mapFamilyId: "mapFamilyRng",
    template: "pathTopologyRng",
    obstacleLayoutId: "obstacleLayoutRng",
    transformId: "transformRng",
    openSlotCount: "slotRng",
    selectedSlots: "slotRng",
    openSlots: "slotRng",
    leylineId: "leylineRng",
    specialLayerRuleId: "specialLayerRng",
  };
  if (consumption.v2Function !== "generateMapV2" || consumption.generateMapMustReturnV2Function !== true ||
      consumption.generateMapInputBinding !== "opts" ||
      consumption.generateMapV2BranchCondition !== "opts.mapGeneration?.mapGenVersion === 2" ||
      consumption.generateMapV2BranchMustBeUniqueAndHaveNoPriorReturn !== true ||
      consumption.generateMapV2BranchMustBeFirstStatement !== true ||
      JSON.stringify(consumption.localBindings) !== JSON.stringify(expectedRngBindings) ||
      consumption.pathTopologyConsumer !== "choose(pool.pathTemplates, pathTopologyRng, ...)" ||
      JSON.stringify(consumption.slotConsumers) !== JSON.stringify([
        "chooseOpenSlotCount(..., slotRng)",
        "selectOpenSlots(..., slotRng)",
        "assignElements(..., slotRng)",
      ]) || JSON.stringify(consumption.topLevelSelectionBindings) !== JSON.stringify(expectedSelectionBindings) ||
      consumption.topLevelBindingsMustBeConst !== true ||
      consumption.topLevelBindingMutationForbidden !== true ||
      consumption.v2UniqueFinalReturnRequired !== true ||
      consumption.finalReturnMustConsumeTopLevelSelections !== true ||
      consumption.sharedRngInsideV2Forbidden !== true) fail("v2 RNG 活绑定红线漂移");
  if (contract.mapRuntimeContract.legacyCompatibility.legacyConfigProjectionCanonicalSha256 !==
      LEGACY_CONFIG_PROJECTION_CANONICAL_SHA256) fail("legacy maps 配置指纹漂移");
  const expectedV2Registry = {
    poolId: "chapter1_maps",
    mapFamilyIds: ["cloud-mountain-talisman-realm"],
    obstacleLayoutIds: ["level-1-visual"],
    transformIds: ["identity"],
    leylineIds: ["none"],
    specialLayerRuleIds: ["none"],
  };
  if (JSON.stringify(contract.mapRuntimeContract.v2Registry) !== JSON.stringify(expectedV2Registry)) {
    fail("v2 registry 红线漂移");
  }
  const expectedTombstoneKinds = [
    "mapPool", "pathTopology", "slotType", "mapFamily",
    "obstacleLayout", "transform", "leyline", "specialLayer",
  ];
  const tombstone = contract.mapRuntimeContract.tombstoneRegistry;
  if (JSON.stringify(tombstone.kinds) !== JSON.stringify(expectedTombstoneKinds) ||
      tombstone.activeAndRetiredIdsMustBeDisjointWithinKind !== true ||
      tombstone.crossKindLocalIdReuseAllowed !== true) fail("命名空间 tombstone 红线漂移");
  assertExactArray(manifest.browserEvidence.fixedSeeds, [1, 2, 8], "browser seeds");
  assertExactArray(manifest.browserEvidence.screenshotMatrix, EXPECTED_SCREENSHOTS, "screenshotMatrix");
  if (manifest.browserEvidence.expectedScreenshotCount !== EXPECTED_SCREENSHOTS.length) fail("截图计数漂移");
  if (manifest.testPolicy.expectedIncrementalTestCount !== 20 ||
      manifest.testPolicy.baselineFullTestCount !== 138 ||
      manifest.testPolicy.expectedFullTestCount !== 158) fail("20/138/158 测试策略漂移");
  if (contract.mapRuntimeContract.structuralLimits.ordinaryOpenSlotRange.min !== 2 ||
      contract.mapRuntimeContract.structuralLimits.ordinaryOpenSlotRange.max !== 3 ||
      contract.mapRuntimeContract.structuralLimits.dualEntryMergeOpenSlotRange.min !== 3 ||
      contract.mapRuntimeContract.structuralLimits.dualEntryMergeOpenSlotRange.max !== 3 ||
      contract.mapRuntimeContract.structuralLimits.maximumActiveRoutes !== 2) fail("地图结构红线漂移");
  const r3 = contract.mapRuntimeContract.frozenR3Baseline.lootCompensationByOpenSlotCount;
  if (r3["2"] !== 1.25 || r3["3"] !== 1 || Object.keys(r3).length !== 2) fail("R3 冻结基线漂移");
  const registry = JSON.parse(readFileSync(resolve(supervisorRoot, "acceptance/contracts.json"), "utf8"));
  if (registry.tasks?.[TASK_ID] === undefined) fail("aggregate contract 未登记任务");
  const rulings = readFileSync(resolve(supervisorRoot, "docs/DESIGN_RULINGS.md"), "utf8");
  if (!rulings.includes("### R12 · 开放格历史资料与 R3 当前校准状态")) fail("R12 缺失");
}

function verifySupervisorCommit(source, supervisor) {
  const commits = lines(gitText(supervisorRoot, ["rev-list", "--reverse", `${source}..${supervisor}`], true));
  if (commits.length !== 1 || commits[0] !== supervisor) fail("source→S 必须恰有一个监督提交");
  assertOnlyParent(supervisorRoot, supervisor, source, "S");
  const changes = readNameStatus(gitBuffer(supervisorRoot, [
    "diff", "--name-status", "-z", "--find-renames", source, supervisor,
  ]));
  verifyExactChanges(changes, EXPECTED_SUPERVISOR_ADDED, EXPECTED_SUPERVISOR_MODIFIED, "supervisor");
  const sourceRulings = gitText(supervisorRoot, ["show", `${source}:docs/DESIGN_RULINGS.md`], true);
  const currentRulings = readFileSync(resolve(supervisorRoot, "docs/DESIGN_RULINGS.md"), "utf8");
  if (!currentRulings.startsWith(sourceRulings) || currentRulings.slice(sourceRulings.length).trimStart() === "") {
    fail("DESIGN_RULINGS 必须完整保留 source 并仅追加 R12");
  }
}

function verifyExactChanges(changes, added, modified, label) {
  const expected = new Map([
    ...added.map((path) => [path, "A"]),
    ...modified.map((path) => [path, "M"]),
  ]);
  const actual = new Map();
  for (const change of changes) {
    if (!/^[AM]$/.test(change.status) || change.paths.length !== 1) {
      fail(`${label} 禁止 ${change.status} ${change.paths.join(" -> ")}`);
    }
    actual.set(change.paths[0], change.status);
  }
  if (actual.size !== expected.size) fail(`${label} 变更路径数 ${actual.size} != ${expected.size}`);
  for (const [path, status] of expected) {
    if (actual.get(path) !== status) fail(`${label} 路径状态漂移: ${path} expected=${status} actual=${String(actual.get(path))}`);
  }
  for (const path of actual.keys()) if (!expected.has(path)) fail(`${label} 越权路径: ${path}`);
}

function scanEngineerDiff(targetRoot, base, head) {
  const raw = EXPECTED_ENGINEER.map((path) => gitText(targetRoot, [
    "diff", "--unified=0", "--no-color", base, head, "--", path,
  ], true).split("\n").filter((line) => line.startsWith("+") && !line.startsWith("+++")).map((line) => line.slice(1)).join("\n")).join("\n");
  const code = stripCommentsAndStrings(raw);
  const rawPatterns = [["@ts-ignore", /@ts-ignore/], ["TODO/FIXME", /\b(?:TODO|FIXME)\b/]];
  for (const [label, regex] of rawPatterns) if (regex.test(raw)) fail(`工程新增内容禁止 ${label}`);
  const codePatterns = [
    ["as any", /\bas\s+any\b/],
    ["random/wall clock", /\bMath\.random\s*\(|\b(?:Date|performance)\.now\s*\(/],
    ["platform/device sniff", /\bwx\s*(?:\.|\[)|\b(?:navigator|userAgent)\b/],
    ["silent catch", /catch\s*(?:\([^)]*\))?\s*\{\s*\}/],
  ];
  for (const [label, regex] of codePatterns) if (regex.test(code)) fail(`工程新增内容禁止 ${label}`);
}

function verifyLegacyMapProjection(targetRoot) {
  const sourceMaps = JSON.parse(gitText(supervisorRoot, ["show", `${LOCKED_SOURCE}:src/config/maps.json`], true));
  const candidateMaps = readJson(resolve(targetRoot, "src/config/maps.json"));
  const keys = ["randomization", "canvas", "candidateSlotTypes", "mapPools"];
  const project = (value) => Object.fromEntries(keys.map((key) => [key, value[key]]));
  const sourceProjection = canonicalize(project(sourceMaps));
  const candidateProjection = canonicalize(project(candidateMaps));
  const sourceSha = createHash("sha256").update(JSON.stringify(sourceProjection)).digest("hex");
  if (sourceSha !== LEGACY_CONFIG_PROJECTION_CANONICAL_SHA256) fail("锁定 source maps 指纹与合同不一致");
  if (JSON.stringify(candidateProjection) !== JSON.stringify(sourceProjection)) {
    fail("legacy maps 语义投影发生漂移");
  }
}

function assertClean(root, label, includeIgnored) {
  const args = ["status", "--porcelain=v1", "--untracked-files=all"];
  if (includeIgnored) args.push("--ignored=matching");
  const status = gitText(root, args, true);
  if (status.trim() !== "") fail(`${label} worktree 不干净:\n${status}`);
}

function assertNoReplaceRefs(root, label) {
  if (process.env.GIT_REPLACE_REF_BASE !== undefined || process.env.GIT_NO_REPLACE_OBJECTS === "0") {
    fail(`${label} replace-ref 环境不可信`);
  }
  if (gitText(root, ["replace", "-l"], true).trim() !== "") fail(`${label} 存在 git replace refs`);
}

function assertOnlyParent(root, commit, expectedParent, label) {
  const parents = gitText(root, ["rev-list", "--parents", "-n", "1", commit]).trim().split(/\s+/).slice(1);
  if (parents.length !== 1 || parents[0] !== expectedParent) fail(`${label} 必须是 ${expectedParent} 的单亲直接子提交`);
}

function assertRegularFile(root, path) {
  const absolute = resolve(root, path);
  if (!existsSync(absolute)) fail(`缺少文件: ${path}`);
  const stat = lstatSync(absolute);
  if (!stat.isFile() || stat.isSymbolicLink()) fail(`${path} 必须是普通文件`);
  const mode = gitText(root, ["ls-files", "-s", "--", path], true).trim().split(/\s+/)[0];
  if (mode !== "100644") fail(`${path} git mode 必须是 100644: ${mode}`);
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonicalize(value[key])]));
  }
  return value;
}

function assertExactArray(actual, expected, label) {
  if (!Array.isArray(actual) || JSON.stringify(actual) !== JSON.stringify(expected)) fail(`${label} 漂移`);
  if (new Set(actual).size !== actual.length) fail(`${label} 含重复项`);
}

function readNameStatus(buffer) {
  const tokens = buffer.toString("utf8").split("\0");
  const out = [];
  for (let index = 0; index < tokens.length - 1;) {
    const status = tokens[index++];
    if (status === "") continue;
    const count = /^[RC]/.test(status) ? 2 : 1;
    out.push({ status: status[0], paths: tokens.slice(index, index + count) });
    index += count;
  }
  return out;
}

function stripCommentsAndStrings(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\/\/[^\n]*/g, " ")
    .replace(/'(?:\\.|[^'\\])*'/g, "''")
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/`(?:\\.|[^`\\])*`/g, "``");
}

function readJson(path) {
  try { return JSON.parse(readFileSync(path, "utf8")); }
  catch (error) { fail(`JSON 解析失败 ${path}: ${error instanceof Error ? error.message : String(error)}`); }
}

function parseArgs(argv) {
  const parsed = {};
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    const value = argv[index + 1];
    if (key === "--target") parsed.target = value;
    else if (key === "--expected-head") parsed.expectedHead = value;
    else if (key === "--expected-tree") parsed.expectedTree = value;
    else fail(`未知参数: ${key}`);
    index += 1;
  }
  return parsed;
}

function gitBuffer(root, args) {
  const result = spawnSync("git", args, {
    cwd: root,
    encoding: null,
    shell: false,
    maxBuffer: 128 * 1024 * 1024,
    env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
  });
  if (result.status !== 0) fail(`git ${args.join(" ")} failed: ${result.stderr?.toString("utf8") ?? ""}`);
  return result.stdout;
}

function gitText(root, args, allowEmpty = false) {
  const result = gitResult(root, args, [0]);
  const text = result.stdout.trimEnd();
  if (!allowEmpty && text === "") fail(`git ${args.join(" ")} returned empty`);
  return text;
}

function gitResult(root, args, allowed) {
  const result = spawnSync("git", args, {
    cwd: root,
    encoding: "utf8",
    shell: false,
    maxBuffer: 128 * 1024 * 1024,
    env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
  });
  if (!allowed.includes(result.status ?? 1)) fail(`git ${args.join(" ")} exited ${result.status ?? 1}: ${result.stderr}`);
  return result;
}

function lines(text) {
  return text.split("\n").map((line) => line.trim()).filter(Boolean);
}

function fail(message) {
  console.error(`✗ FAIL · ${TASK_ID} · ${message}`);
  process.exit(1);
}
