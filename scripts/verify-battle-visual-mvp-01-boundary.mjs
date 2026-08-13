#!/usr/bin/env node
/** BATTLE-VISUAL-MVP-01 可信角色边界门。必须从锁定 supervisor worktree 运行。 */
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TASK_ID = "BATTLE-VISUAL-MVP-01";
const LOCKED_SOURCE = "d772c1c8532638ff8e313c7044aa9ead398f3af6";
const LOCKED_SUPERVISOR = "ce1edf6dcfb1f8efa9155c9113a1a669a9f52626";
const OBSERVER_INJECTION_ERRATA = "622526259a41c26e3b1f8232861baab9ffb2b43a";
const MONSTER_ATLAS_COMPOSITION_ERRATA = "e22ac1e2f5bd269253f70fba4ea21451e80ffbdf";
const FRAMING_INITIALIZATION_ERRATA = "06cfce5f8991ca93392ad4372474016b7b16b448";
const EXPECTED_OBSERVER_ERRATA_PATHS = [
  "acceptance/iterations/BATTLE-VISUAL-MVP-01/manifest.json",
  "docs/iterations/BATTLE-VISUAL-MVP-01/SUPERVISOR_REPORT_DRAFT.md",
  "scripts/battle-visual-mvp-01-browser-evidence.mjs",
  "scripts/verify-battle-visual-mvp-01-boundary.mjs",
];
const EXPECTED_MONSTER_ATLAS_ERRATA_PATHS = [
  "acceptance/iterations/BATTLE-VISUAL-MVP-01/manifest.json",
  "docs/iterations/BATTLE-VISUAL-MVP-01/SUPERVISOR_REPORT_DRAFT.md",
  "scripts/battle-visual-mvp-01-browser-evidence.mjs",
  "scripts/verify-battle-visual-mvp-01-boundary.mjs",
];
const EXPECTED_FRAMING_INITIALIZATION_ERRATA_PATHS = [
  "acceptance/iterations/BATTLE-VISUAL-MVP-01/manifest.json",
  "docs/iterations/BATTLE-VISUAL-MVP-01/SUPERVISOR_REPORT_DRAFT.md",
  "scripts/battle-visual-mvp-01-browser-evidence.mjs",
  "scripts/verify-battle-visual-mvp-01-boundary.mjs",
];
const EXPECTED_ELEMENT_GLYPH_COMPARATOR_ERRATA_PATHS = [
  "acceptance/iterations/BATTLE-VISUAL-MVP-01/manifest.json",
  "docs/iterations/BATTLE-VISUAL-MVP-01/SUPERVISOR_REPORT_DRAFT.md",
  "scripts/battle-visual-mvp-01-browser-evidence.mjs",
  "scripts/verify-battle-visual-mvp-01-boundary.mjs",
];
const BROWSER_EVIDENCE_PATH = "scripts/battle-visual-mvp-01-browser-evidence.mjs";
const E2_BROWSER_SHA256 = "e6287fd33a0a1cfeffc19c877612ce77191fdaab94ad0431b9200604ae0bf99f";
const E3_BROWSER_SHA256 = "c5730384a4c41a515800b3c816c2879982b38a2f326089d7c716e9586557933a";
const E4_BROWSER_SHA256 = "702a071503bcdf54f51c519ed037edd6cdeda61b1283017b16bf5bd0d681672a";
const MONSTER_ATLAS_CAMERA_BEFORE = 'new ArcRotateCamera("camera", Math.PI / 2, Math.PI / 3, 28, Vector3.Zero(), scene);';
const MONSTER_ATLAS_CAMERA_AFTER = 'new ArcRotateCamera("camera", Math.PI / 2, Math.PI / 3, 21, Vector3.Zero(), scene);';
const EXPECTED_ENGINEER_PATHS = [
  "src/app/babylon.ts",
  "src/config/ConfigService.ts",
  "src/config/schema/visual.ts",
  "src/config/visual.json",
  "src/render/battleScene.ts",
  "src/render/combatLayer.ts",
  "src/render/elementGlyphs.ts",
  "src/render/inkBattlefield.ts",
  "src/render/inkGeometry.ts",
  "src/render/monsterInkView.ts",
  "src/style.css",
];
const EXPECTED_ADDED_PATHS = [
  "src/render/elementGlyphs.ts",
  "src/render/inkBattlefield.ts",
  "src/render/inkGeometry.ts",
  "src/render/monsterInkView.ts",
];
const EXPECTED_TRUSTED_SUPERVISOR_PATHS = [
  "acceptance/contracts.json",
  `acceptance/iterations/${TASK_ID}/contract.json`,
  `acceptance/iterations/${TASK_ID}/manifest.json`,
  "docs/DESIGN_RULINGS.md",
  `docs/briefs/${TASK_ID}.md`,
  `docs/iterations/${TASK_ID}/PROJECT_BOOK.md`,
  `docs/iterations/${TASK_ID}/MAP_SYSTEM_DIRECTION.md`,
  `docs/iterations/${TASK_ID}/REDLINES.md`,
  `docs/iterations/${TASK_ID}/DISPATCH.md`,
  `docs/iterations/${TASK_ID}/SUPERVISOR_MANUAL.md`,
  `docs/iterations/${TASK_ID}/SUPERVISOR_REPORT_DRAFT.md`,
  `scripts/verify-battle-visual-mvp-01-boundary.mjs`,
  `scripts/battle-visual-mvp-01-quality-gate.mjs`,
  `scripts/battle-visual-mvp-01-browser-evidence.mjs`,
  "tests/battle.visual.mvp.gate.test.ts",
];
const EXPECTED_MODIFIED_SUPERVISOR_PATHS = [
  "acceptance/contracts.json",
  "docs/DESIGN_RULINGS.md",
];
const EXPECTED_ADDED_SUPERVISOR_PATHS = EXPECTED_TRUSTED_SUPERVISOR_PATHS.filter(
  (path) => !EXPECTED_MODIFIED_SUPERVISOR_PATHS.includes(path),
);
const EXPECTED_PROTECTED_PREFIXES = [
  ".agents/",
  ".claude/",
  ".codex/",
  ".github/",
  "acceptance/",
  "docs/",
  "scripts/",
  "tests/",
  "src/debug/",
  "src/game/",
  "src/ui/",
];
const EXPECTED_PROTECTED_EXACT_PATHS = [
  ".gitignore",
  "AGENTS.md",
  "CLAUDE.md",
  "index.html",
  "package.json",
  "package-lock.json",
  "tsconfig.json",
  "vite.config.ts",
  "vitest.config.ts",
  "src/main.ts",
  "src/app/AppShellController.ts",
  "src/app/BabylonApp.ts",
  "src/app/InfiniteGameRuntime.ts",
  "src/app/LocalInfiniteProgressStore.ts",
  "src/app/LocalPlayerSessionStore.ts",
  "src/config/maps.json",
  "src/config/infinite.json",
  "src/config/balance.json",
  "src/config/cultivation.json",
  "src/config/dungeons.json",
  "src/config/economy.json",
  "src/config/fatigue.json",
  "src/config/fusion.json",
  "src/config/levels.json",
  "src/config/monsters.json",
  "src/config/progression.json",
  "src/config/runes.json",
  "src/config/waves.json",
  "src/config/index.ts",
  "src/config/schema/index.ts",
  "src/config/schema/balance.ts",
  "src/config/schema/common.ts",
  "src/config/schema/cultivation.ts",
  "src/config/schema/dungeons.ts",
  "src/config/schema/economy.ts",
  "src/config/schema/fatigue.ts",
  "src/config/schema/fusion.ts",
  "src/config/schema/infinite.ts",
  "src/config/schema/levels.ts",
  "src/config/schema/maps.ts",
  "src/config/schema/monsters.ts",
  "src/config/schema/progression.ts",
  "src/config/schema/runes.ts",
  "src/config/schema/waves.ts",
  "src/render/battlefieldFraming.ts",
  "src/render/combatEffects.ts",
  "src/render/mapping.ts",
];
const supervisorRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = resolve(supervisorRoot, `acceptance/iterations/${TASK_ID}/manifest.json`);
const contractPath = resolve(supervisorRoot, `acceptance/iterations/${TASK_ID}/contract.json`);
const manifest = readJson(manifestPath);
const contract = readJson(contractPath);
const args = parseArgs(process.argv.slice(2));

if (args.target === undefined) {
  fail("用法: verify-battle-visual-mvp-01-boundary.mjs --target <engineer-worktree> [--expected-head <sha>] [--expected-tree <sha>]");
}
verifyLockedPackageShape();
assertClean(supervisorRoot, "supervisor", false);
assertNoReplaceRefs(supervisorRoot, "supervisor");
for (const path of manifest.trustedSupervisorFiles) assertRegularFile(supervisorRoot, path);

const sourceCommit = gitText(supervisorRoot, ["rev-parse", "--verify", `${manifest.sourceCommit}^{commit}`]);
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
if (origin !== manifest.repository.origin) fail(`origin 不匹配: ${origin}`);
const supervisorOrigin = gitText(supervisorRoot, ["config", "--get", "remote.origin.url"]);
if (supervisorOrigin !== origin) fail(`supervisor/engineer origin 不一致: ${supervisorOrigin} != ${origin}`);
const branchResult = gitResult(target, ["symbolic-ref", "--quiet", "--short", "HEAD"], [0, 1]);
const branch = branchResult.status === 0 ? branchResult.stdout.trim() : "(detached)";
if (manifest.repository.forbiddenBranches.includes(branch)) fail(`禁止在集成分支施工: ${branch}`);

const engineerCommit = gitText(target, ["rev-parse", "HEAD"]);
const engineerTree = gitText(target, ["rev-parse", "HEAD^{tree}"]);
if (args.expectedHead !== undefined && engineerCommit !== args.expectedHead) {
  fail(`engineer HEAD 漂移: ${engineerCommit} != ${args.expectedHead}`);
}
if (args.expectedTree !== undefined && engineerTree !== args.expectedTree) {
  fail(`engineer tree 漂移: ${engineerTree} != ${args.expectedTree}`);
}
const commits = lines(gitText(target, ["rev-list", "--reverse", `${supervisorCommit}..${engineerCommit}`], true));
if (commits.length !== 1 || commits[0] !== engineerCommit) {
  fail(`S→I 必须恰有一个工程提交: ${commits.join(", ") || "empty"}`);
}
assertOnlyParent(target, engineerCommit, supervisorCommit, "I");
if (gitResult(target, ["merge-base", "--is-ancestor", sourceCommit, engineerCommit], [0, 1]).status !== 0) {
  fail("source 不是 engineer HEAD 祖先");
}

const changes = readNameStatus(gitBuffer(target, [
  "diff", "--name-status", "-z", "--find-renames", "--find-copies-harder", supervisorCommit, engineerCommit,
]));
if (changes.length === 0) fail("S→I 工程 diff 为空");
const allowed = new Set(manifest.engineerAllowedPaths);
const actual = new Set();
const violations = [];
for (const change of changes) {
  if (!/^[AM]$/.test(change.status)) {
    violations.push(`${change.status} ${change.paths.join(" -> ")} · 只准普通 A/M，禁止 rename/copy/delete/type/mode 变更`);
  }
  for (const path of change.paths) {
    actual.add(path);
    if (!allowed.has(path)) violations.push(`${change.status} ${path} · 不在 11 路径 allowlist`);
    else verifyRegularFile(target, path, violations);
  }
}
for (const path of manifest.requiredChangedPaths) if (!actual.has(path)) violations.push(`unchanged ${path} · 必须形成真实 diff`);
for (const path of actual) if (!manifest.requiredChangedPaths.includes(path)) violations.push(`unexpected ${path}`);
for (const path of manifest.requiredAddedPaths) {
  if (!changes.some((item) => item.status === "A" && item.paths[0] === path)) violations.push(`not-added ${path}`);
}
for (const path of manifest.requiredModifiedPaths) {
  if (!changes.some((item) => item.status === "M" && item.paths[0] === path)) violations.push(`not-modified ${path}`);
}
for (const path of manifest.requiredDeliverables) {
  const absolute = resolve(target, path);
  if (!existsSync(absolute)) violations.push(`missing ${path}`);
  else if (readFileSync(absolute, "utf8").trim().length < 120) violations.push(`placeholder ${path}`);
}
verifyProtectedPaths(target, supervisorCommit, engineerCommit);
scanAddedText(target, supervisorCommit, engineerCommit, violations);
if (violations.length > 0) fail(`${TASK_ID} 工程边界失败:\n${violations.join("\n")}`);

console.log(`✓ PASS · ${TASK_ID} role boundary`);
console.log(`  source: ${sourceCommit}`);
console.log(`  supervisor: ${supervisorCommit}`);
console.log(`  supervisorTree: ${supervisorTree}`);
console.log(`  engineer: ${engineerCommit}`);
console.log(`  engineerTree: ${engineerTree}`);
console.log(`  branch: ${branch}`);
for (const path of [...actual].sort()) console.log(`  - ${path}`);

function verifyLockedPackageShape() {
  if (manifest.taskId !== TASK_ID || contract.taskId !== TASK_ID) fail("taskId 漂移");
  if (manifest.status !== "SPEC_LOCKED" || contract.status !== "SPEC_LOCKED") fail("监督包尚未锁定");
  if (manifest.sourceCommit !== LOCKED_SOURCE || contract.sourceCommit !== LOCKED_SOURCE) fail("source 未绑定批准的 UI-MVP-01 release");
  assertUniqueStringArray(manifest.trustedSupervisorFiles, "trustedSupervisorFiles");
  assertUniqueStringArray(manifest.engineerAllowedPaths, "engineerAllowedPaths");
  assertUniqueStringArray(manifest.requiredChangedPaths, "requiredChangedPaths");
  assertUniqueStringArray(manifest.requiredAddedPaths, "requiredAddedPaths");
  assertUniqueStringArray(manifest.requiredModifiedPaths, "requiredModifiedPaths");
  assertUniqueStringArray(manifest.requiredDeliverables, "requiredDeliverables");
  assertUniqueStringArray(manifest.protectedPrefixes, "protectedPrefixes");
  assertUniqueStringArray(manifest.protectedExactPaths, "protectedExactPaths");
  for (const path of [
    ...manifest.trustedSupervisorFiles,
    ...manifest.engineerAllowedPaths,
    ...manifest.requiredChangedPaths,
    ...manifest.requiredAddedPaths,
    ...manifest.requiredModifiedPaths,
    ...manifest.requiredDeliverables,
    ...manifest.protectedPrefixes,
    ...manifest.protectedExactPaths,
  ]) assertSafeRepositoryPath(path);
  if (!sameArray(sorted(manifest.trustedSupervisorFiles), sorted(EXPECTED_TRUSTED_SUPERVISOR_PATHS))) {
    fail("trustedSupervisorFiles 与批准监督包不一致");
  }
  if (manifest.trustedSupervisorFiles.length !== 15) fail("可信监督文件必须精确 15 个");
  if (!sameArray(sorted(manifest.protectedPrefixes), sorted(EXPECTED_PROTECTED_PREFIXES)) ||
      !sameArray(sorted(manifest.protectedExactPaths), sorted(EXPECTED_PROTECTED_EXACT_PATHS))) {
    fail("protectedPrefixes/protectedExactPaths 与批准红线不一致");
  }
  if (!sameArray(sorted(manifest.engineerAllowedPaths), sorted(EXPECTED_ENGINEER_PATHS))) {
    fail("engineerAllowedPaths 与批准的 11 路径不一致");
  }
  if (!sameArray(sorted(manifest.requiredAddedPaths), sorted(EXPECTED_ADDED_PATHS))) {
    fail("requiredAddedPaths 与批准的 4 个新增模块不一致");
  }
  if (manifest.engineerAllowedPaths.length !== 11) fail(`engineer allowlist ${manifest.engineerAllowedPaths.length} != 11`);
  if (manifest.requiredAddedPaths.length !== 4 || manifest.requiredModifiedPaths.length !== 7) {
    fail(`工程状态必须为 4A+7M，实际 ${manifest.requiredAddedPaths.length}A+${manifest.requiredModifiedPaths.length}M`);
  }
  const allowed = sorted(manifest.engineerAllowedPaths);
  if (!sameArray(allowed, sorted(manifest.requiredChangedPaths))) fail("requiredChangedPaths 必须精确等于 engineerAllowedPaths");
  if (!sameArray(allowed, sorted([...manifest.requiredAddedPaths, ...manifest.requiredModifiedPaths]))) {
    fail("requiredAddedPaths + requiredModifiedPaths 必须精确分割 11 路径 allowlist");
  }
  const hardForbidden = [
    "src/render/battlefieldFraming.ts",
    "src/render/combatEffects.ts",
    "src/ui/BattleInteractionUI.ts",
    "src/ui/InfiniteRunUI.ts",
    "src/config/maps.json",
    "src/config/infinite.json",
  ];
  for (const path of hardForbidden) if (allowed.includes(path)) fail(`manifest 误授权红线路径: ${path}`);
  for (const path of allowed) {
    if (path.startsWith("src/game/") || path.startsWith("docs/") || path.startsWith("acceptance/") ||
        path.startsWith("tests/") || path.startsWith("scripts/")) fail(`manifest 误授权保护路径: ${path}`);
  }
  if (!manifest.repository || typeof manifest.repository.origin !== "string" ||
      !Array.isArray(manifest.repository.forbiddenBranches)) fail("repository policy 非法");
}

function verifySupervisorCommit(source, supervisor) {
  if (manifest.supervisorPolicy.lockedSupervisorCommit !== LOCKED_SUPERVISOR) {
    fail("manifest 锁定 S 与可信常量不一致");
  }
  if (manifest.supervisorPolicy.observerInjectionErrataCommit !== OBSERVER_INJECTION_ERRATA) {
    fail("manifest 锁定 E1 与可信常量不一致");
  }
  if (manifest.supervisorPolicy.monsterAtlasCompositionErrataCommit !== MONSTER_ATLAS_COMPOSITION_ERRATA) {
    fail("manifest 锁定 E2 与可信常量不一致");
  }
  if (manifest.supervisorPolicy.framingInitializationErrataCommit !== FRAMING_INITIALIZATION_ERRATA) {
    fail("manifest 锁定 E3 与可信常量不一致");
  }
  if (manifest.supervisorPolicy.singleObserverInjectionErrataCommitRequired !== true ||
      manifest.supervisorPolicy.observerInjectionErrataDirectChildOfLockedSupervisorRequired !== true ||
      manifest.supervisorPolicy.singleMonsterAtlasCompositionErrataCommitRequired !== true ||
      manifest.supervisorPolicy.monsterAtlasCompositionErrataDirectChildOfObserverInjectionErrataRequired !== true ||
      manifest.supervisorPolicy.singleFramingInitializationErrataCommitRequired !== true ||
      manifest.supervisorPolicy.framingInitializationErrataDirectChildOfMonsterAtlasCompositionErrataRequired !== true ||
      manifest.supervisorPolicy.singleElementGlyphComparatorErrataCommitRequired !== true ||
      manifest.supervisorPolicy.elementGlyphComparatorErrataDirectChildOfFramingInitializationErrataRequired !== true) {
    fail("监督勘误提交策略漂移");
  }
  if (!sameArray(sorted(manifest.supervisorPolicy.observerInjectionErrataChangedPaths), sorted(EXPECTED_OBSERVER_ERRATA_PATHS))) {
    fail("observer injection errata 路径集合漂移");
  }
  if (!sameArray(sorted(manifest.supervisorPolicy.monsterAtlasCompositionErrataChangedPaths), sorted(EXPECTED_MONSTER_ATLAS_ERRATA_PATHS))) {
    fail("monster atlas composition errata 路径集合漂移");
  }
  if (!sameArray(sorted(manifest.supervisorPolicy.framingInitializationErrataChangedPaths), sorted(EXPECTED_FRAMING_INITIALIZATION_ERRATA_PATHS))) {
    fail("framing initialization errata 路径集合漂移");
  }
  if (!sameArray(sorted(manifest.supervisorPolicy.elementGlyphComparatorErrataChangedPaths), sorted(EXPECTED_ELEMENT_GLYPH_COMPARATOR_ERRATA_PATHS))) {
    fail("element glyph comparator errata 路径集合漂移");
  }
  if (JSON.stringify(manifest.supervisorPolicy.monsterAtlasCompositionCameraRadius) !== JSON.stringify({ from: 28, to: 21 })) {
    fail("monster atlas composition 相机半径漂移");
  }
  if (JSON.stringify(manifest.supervisorPolicy.framingInitializationWaitPolicy) !== JSON.stringify({
    initialReadyRequired: true,
    perViewportMinimumNewRenderFrames: 3,
    viewportDimensionsMustMatch: true,
  })) {
    fail("framing initialization 等待策略漂移");
  }
  if (JSON.stringify(manifest.supervisorPolicy.elementGlyphComparatorPolicy) !== JSON.stringify({
    source: "production ink color from the same renderer proof",
    maximumPerChannelDistance: 32,
    minimumInkPixelCountUsesExistingCellMinimum: true,
    pairwiseCountAndRatioUnchanged: true,
    sameFinalPngRequired: true,
  })) {
    fail("element glyph comparator 策略漂移");
  }
  verifyErrataContent();
  const commits = lines(gitText(supervisorRoot, ["rev-list", "--reverse", `${source}..${supervisor}`], true));
  if (commits.length !== 5 || commits[0] !== LOCKED_SUPERVISOR ||
      commits[1] !== OBSERVER_INJECTION_ERRATA || commits[2] !== MONSTER_ATLAS_COMPOSITION_ERRATA ||
      commits[3] !== FRAMING_INITIALIZATION_ERRATA || commits[4] !== supervisor) {
    fail(`source→S→E1→E2→E3→E4 必须恰有五个监督提交: ${commits.join(", ") || "empty"}`);
  }
  assertOnlyParent(supervisorRoot, LOCKED_SUPERVISOR, source, "S");
  assertOnlyParent(supervisorRoot, OBSERVER_INJECTION_ERRATA, LOCKED_SUPERVISOR, "E1");
  assertOnlyParent(supervisorRoot, MONSTER_ATLAS_COMPOSITION_ERRATA, OBSERVER_INJECTION_ERRATA, "E2");
  assertOnlyParent(supervisorRoot, FRAMING_INITIALIZATION_ERRATA, MONSTER_ATLAS_COMPOSITION_ERRATA, "E3");
  assertOnlyParent(supervisorRoot, supervisor, FRAMING_INITIALIZATION_ERRATA, "E4");
  const changes = readNameStatus(gitBuffer(supervisorRoot, [
    "diff", "--name-status", "-z", "--find-renames", source, LOCKED_SUPERVISOR,
  ]));
  const trusted = new Set(manifest.trustedSupervisorFiles);
  const actual = new Set();
  const violations = [];
  for (const change of changes) {
    if (!/^[AM]$/.test(change.status)) {
      violations.push(`${change.status} ${change.paths.join(" -> ")} · supervisor 只准普通 A/M`);
    }
    for (const path of change.paths) {
      actual.add(path);
      if (!trusted.has(path)) violations.push(`${change.status} ${path} · 非可信监督文件`);
      else verifyRegularFile(supervisorRoot, path, violations);
    }
  }
  for (const path of trusted) if (!actual.has(path)) violations.push(`unchanged ${path} · 监督包缺项`);
  for (const path of actual) if (!trusted.has(path)) violations.push(`unexpected ${path}`);
  for (const path of EXPECTED_MODIFIED_SUPERVISOR_PATHS) {
    if (!changes.some((item) => item.status === "M" && item.paths[0] === path)) violations.push(`not-modified ${path}`);
  }
  for (const path of EXPECTED_ADDED_SUPERVISOR_PATHS) {
    if (!changes.some((item) => item.status === "A" && item.paths[0] === path)) violations.push(`not-added ${path}`);
  }
  if (violations.length > 0) fail(`source→S 监督边界失败:\n${violations.join("\n")}`);

  const errataChanges = readNameStatus(gitBuffer(supervisorRoot, [
    "diff", "--name-status", "-z", "--find-renames", LOCKED_SUPERVISOR, OBSERVER_INJECTION_ERRATA,
  ]));
  const errataActual = errataChanges.map((change) => change.paths[0]);
  const errataViolations = [];
  if (errataChanges.length !== EXPECTED_OBSERVER_ERRATA_PATHS.length) {
    errataViolations.push(`E1 路径数 ${errataChanges.length} != ${EXPECTED_OBSERVER_ERRATA_PATHS.length}`);
  }
  for (const change of errataChanges) {
    if (change.status !== "M" || change.paths.length !== 1) {
      errataViolations.push(`${change.status} ${change.paths.join(" -> ")} · E1 只准四个普通 M`);
    }
    if (!EXPECTED_OBSERVER_ERRATA_PATHS.includes(change.paths[0])) {
      errataViolations.push(`${change.status} ${change.paths[0]} · E1 越界`);
    } else {
      verifyRegularFile(supervisorRoot, change.paths[0], errataViolations);
    }
  }
  for (const path of EXPECTED_OBSERVER_ERRATA_PATHS) {
    if (!errataActual.includes(path)) errataViolations.push(`unchanged ${path} · E1 缺项`);
  }
  if (errataViolations.length > 0) fail(`S→E1 监督勘误边界失败:\n${errataViolations.join("\n")}`);

  const atlasErrataChanges = readNameStatus(gitBuffer(supervisorRoot, [
    "diff", "--name-status", "-z", "--find-renames", OBSERVER_INJECTION_ERRATA, MONSTER_ATLAS_COMPOSITION_ERRATA,
  ]));
  const atlasErrataActual = atlasErrataChanges.map((change) => change.paths[0]);
  const atlasErrataViolations = [];
  if (atlasErrataChanges.length !== EXPECTED_MONSTER_ATLAS_ERRATA_PATHS.length) {
    atlasErrataViolations.push(`E2 路径数 ${atlasErrataChanges.length} != ${EXPECTED_MONSTER_ATLAS_ERRATA_PATHS.length}`);
  }
  for (const change of atlasErrataChanges) {
    if (change.status !== "M" || change.paths.length !== 1) {
      atlasErrataViolations.push(`${change.status} ${change.paths.join(" -> ")} · E2 只准四个普通 M`);
    }
    if (!EXPECTED_MONSTER_ATLAS_ERRATA_PATHS.includes(change.paths[0])) {
      atlasErrataViolations.push(`${change.status} ${change.paths[0]} · E2 越界`);
    } else {
      verifyRegularFile(supervisorRoot, change.paths[0], atlasErrataViolations);
    }
  }
  for (const path of EXPECTED_MONSTER_ATLAS_ERRATA_PATHS) {
    if (!atlasErrataActual.includes(path)) atlasErrataViolations.push(`unchanged ${path} · E2 缺项`);
  }
  if (atlasErrataViolations.length > 0) fail(`E1→E2 监督勘误边界失败:\n${atlasErrataViolations.join("\n")}`);

  const framingErrataChanges = readNameStatus(gitBuffer(supervisorRoot, [
    "diff", "--name-status", "-z", "--find-renames", MONSTER_ATLAS_COMPOSITION_ERRATA, FRAMING_INITIALIZATION_ERRATA,
  ]));
  const framingErrataActual = framingErrataChanges.map((change) => change.paths[0]);
  const framingErrataViolations = [];
  if (framingErrataChanges.length !== EXPECTED_FRAMING_INITIALIZATION_ERRATA_PATHS.length) {
    framingErrataViolations.push(`E3 路径数 ${framingErrataChanges.length} != ${EXPECTED_FRAMING_INITIALIZATION_ERRATA_PATHS.length}`);
  }
  for (const change of framingErrataChanges) {
    if (change.status !== "M" || change.paths.length !== 1) {
      framingErrataViolations.push(`${change.status} ${change.paths.join(" -> ")} · E3 只准四个普通 M`);
    }
    if (!EXPECTED_FRAMING_INITIALIZATION_ERRATA_PATHS.includes(change.paths[0])) {
      framingErrataViolations.push(`${change.status} ${change.paths[0]} · E3 越界`);
    } else {
      verifyRegularFile(supervisorRoot, change.paths[0], framingErrataViolations);
    }
  }
  for (const path of EXPECTED_FRAMING_INITIALIZATION_ERRATA_PATHS) {
    if (!framingErrataActual.includes(path)) framingErrataViolations.push(`unchanged ${path} · E3 缺项`);
  }
  if (framingErrataViolations.length > 0) fail(`E2→E3 监督勘误边界失败:\n${framingErrataViolations.join("\n")}`);

  const comparatorErrataChanges = readNameStatus(gitBuffer(supervisorRoot, [
    "diff", "--name-status", "-z", "--find-renames", FRAMING_INITIALIZATION_ERRATA, supervisor,
  ]));
  const comparatorErrataActual = comparatorErrataChanges.map((change) => change.paths[0]);
  const comparatorErrataViolations = [];
  if (comparatorErrataChanges.length !== EXPECTED_ELEMENT_GLYPH_COMPARATOR_ERRATA_PATHS.length) {
    comparatorErrataViolations.push(`E4 路径数 ${comparatorErrataChanges.length} != ${EXPECTED_ELEMENT_GLYPH_COMPARATOR_ERRATA_PATHS.length}`);
  }
  for (const change of comparatorErrataChanges) {
    if (change.status !== "M" || change.paths.length !== 1) {
      comparatorErrataViolations.push(`${change.status} ${change.paths.join(" -> ")} · E4 只准四个普通 M`);
    }
    if (!EXPECTED_ELEMENT_GLYPH_COMPARATOR_ERRATA_PATHS.includes(change.paths[0])) {
      comparatorErrataViolations.push(`${change.status} ${change.paths[0]} · E4 越界`);
    } else {
      verifyRegularFile(supervisorRoot, change.paths[0], comparatorErrataViolations);
    }
  }
  for (const path of EXPECTED_ELEMENT_GLYPH_COMPARATOR_ERRATA_PATHS) {
    if (!comparatorErrataActual.includes(path)) comparatorErrataViolations.push(`unchanged ${path} · E4 缺项`);
  }
  if (comparatorErrataViolations.length > 0) fail(`E3→E4 监督勘误边界失败:\n${comparatorErrataViolations.join("\n")}`);
}

function verifyErrataContent() {
  const e1Manifest = JSON.parse(gitText(supervisorRoot, [
    "show", `${OBSERVER_INJECTION_ERRATA}:acceptance/iterations/${TASK_ID}/manifest.json`,
  ]));
  const e2Manifest = JSON.parse(gitText(supervisorRoot, [
    "show", `${MONSTER_ATLAS_COMPOSITION_ERRATA}:acceptance/iterations/${TASK_ID}/manifest.json`,
  ]));
  const e3Manifest = JSON.parse(gitText(supervisorRoot, [
    "show", `${FRAMING_INITIALIZATION_ERRATA}:acceptance/iterations/${TASK_ID}/manifest.json`,
  ]));
  const { supervisorPolicy: e2Policy, ...e2LockedBody } = e2Manifest;
  const { supervisorPolicy: e1Policy, ...e1LockedBody } = e1Manifest;
  if (JSON.stringify(e2LockedBody) !== JSON.stringify(e1LockedBody)) {
    fail("E2 不得修改 manifest 的业务或验收尺子");
  }
  for (const [key, value] of Object.entries(e1Policy)) {
    if (JSON.stringify(e2Policy[key]) !== JSON.stringify(value)) {
      fail(`E2 不得改写 E1 supervisorPolicy: ${key}`);
    }
  }

  const e1Browser = gitText(supervisorRoot, ["show", `${OBSERVER_INJECTION_ERRATA}:${BROWSER_EVIDENCE_PATH}`]);
  const e2Browser = gitText(supervisorRoot, ["show", `${MONSTER_ATLAS_COMPOSITION_ERRATA}:${BROWSER_EVIDENCE_PATH}`]);
  const occurrences = e1Browser.split(MONSTER_ATLAS_CAMERA_BEFORE).length - 1;
  if (occurrences !== 1 || e1Browser.includes(MONSTER_ATLAS_CAMERA_AFTER)) {
    fail("E1 八怪图鉴相机锚点不唯一");
  }
  const expectedBrowser = e1Browser.replace(MONSTER_ATLAS_CAMERA_BEFORE, MONSTER_ATLAS_CAMERA_AFTER);
  if (e2Browser !== expectedBrowser || sha256Text(e2Browser) !== E2_BROWSER_SHA256) {
    fail("E2 browser evidence 除八怪图鉴相机 28→21 外存在其他改动");
  }

  const { supervisorPolicy: e3Policy, ...e3LockedBody } = e3Manifest;
  if (JSON.stringify(e3LockedBody) !== JSON.stringify(e2LockedBody)) {
    fail("E3 不得修改 manifest 的业务或验收尺子");
  }
  for (const [key, value] of Object.entries(e2Policy)) {
    if (JSON.stringify(e3Policy[key]) !== JSON.stringify(value)) {
      fail(`E3 不得改写 E2 supervisorPolicy: ${key}`);
    }
  }
  const e3Browser = gitText(supervisorRoot, ["show", `${FRAMING_INITIALIZATION_ERRATA}:${BROWSER_EVIDENCE_PATH}`]);
  if (sha256Text(e3Browser) !== E3_BROWSER_SHA256) {
    fail("E3 browser evidence 不等于锁定的 framing 初始化修复");
  }

  const { supervisorPolicy: currentPolicy, ...currentLockedBody } = manifest;
  if (JSON.stringify(currentLockedBody) !== JSON.stringify(e3LockedBody)) {
    fail("E4 不得修改 manifest 的业务或验收尺子");
  }
  for (const [key, value] of Object.entries(e3Policy)) {
    if (JSON.stringify(currentPolicy[key]) !== JSON.stringify(value)) {
      fail(`E4 不得改写 E3 supervisorPolicy: ${key}`);
    }
  }
  const currentBrowser = readFileSync(resolve(supervisorRoot, BROWSER_EVIDENCE_PATH), "utf8").trimEnd();
  if (sha256Text(currentBrowser) !== E4_BROWSER_SHA256) {
    fail("E4 browser evidence 不等于锁定的五行 glyph 比较器修复");
  }
}

function verifyProtectedPaths(cwd, from, to) {
  const pathspec = [...manifest.protectedPrefixes, ...manifest.protectedExactPaths];
  if (pathspec.length === 0) fail("protected path policy 为空");
  const result = gitResult(cwd, ["diff", "--quiet", from, to, "--", ...pathspec], [0, 1]);
  if (result.status === 1) {
    fail(`施工者触碰保护路径:\n${gitText(cwd, ["diff", "--name-status", from, to, "--", ...pathspec], true)}`);
  }
}

function scanAddedText(cwd, from, to, violations) {
  for (const path of manifest.engineerAllowedPaths) {
    const diff = gitText(cwd, ["diff", "--unified=0", "--no-color", from, to, "--", path], true);
    const added = diff.split("\n")
      .filter((line) => line.startsWith("+") && !line.startsWith("+++"))
      .map((line) => line.slice(1))
      .join("\n");
    const code = stripCommentsAndStrings(added);
    const rawPatterns = [
      ["@ts-ignore", /@ts-ignore/],
      ["TODO/FIXME", /\b(?:TODO|FIXME)\b/],
    ];
    for (const [label, regex] of rawPatterns) if (regex.test(added)) violations.push(`pattern ${path} · 禁止 ${label}`);
    const patterns = [
      ["as any", /\bas\s+any\b/],
      ["random/wall clock", /\bMath\.random\s*\(|\b(?:Date|performance)\.now\s*\(/],
      ["DynamicTexture", /\bDynamicTexture\b/],
      ["HTML/canvas texture", /\b(?:innerHTML|insertAdjacentHTML|CanvasTexture)\b/],
      ["wx/platform API", /\bwx\s*(?:\.|\[)|\b(?:navigator|userAgent)\b/],
      ["silent catch", /catch\s*(?:\([^)]*\))?\s*\{\s*\}/],
    ];
    for (const [label, regex] of patterns) if (regex.test(code)) violations.push(`pattern ${path} · 禁止 ${label}`);
    if (/\.(?:skip|skipIf|todo|only)\s*\(/.test(code)) violations.push(`pattern ${path} · 禁止 skip/todo/only`);
    if (path.startsWith("src/render/") && /\b(?:window|document)\b/.test(code)) {
      violations.push(`pattern ${path} · production render 禁止 DOM/window/document`);
    }
    const commentsStripped = stripComments(added);
    if (path.endsWith(".ts") && /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\s*\(/i.test(commentsStripped)) {
      violations.push(`pattern ${path} · TS 禁止新增裸颜色，必须读 visual config`);
    }
    if (path === "src/style.css") {
      if (/(?:^|[;{}])\s*(?:color|background(?:-color|-image)?|border(?:-(?:top|right|bottom|left))?(?:-(?:color|style|width))?|outline(?:-(?:color|style|width|offset))?|box-shadow|text-shadow|filter|fill|stroke)\s*:/im.test(commentsStripped)) {
        violations.push(`pattern ${path} · 本批 CSS 只准布局/尺寸/降权，禁止新增颜色、背景、border/outline、阴影、filter、fill 或 stroke 声明`);
      }
    }
    if (path === "src/app/babylon.ts") {
      const deleted = diff.split("\n").filter((line) => line.startsWith("-") && !line.startsWith("---"));
      if (deleted.length > 0 || /\b(?:class|function|const|let|var)\b/.test(code)) {
        violations.push(`pattern ${path} · 只准追加 Babylon 类型/构造器 export，不得删除旧导出或新增逻辑`);
      }
    }
  }
}

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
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

function assertClean(cwd, label, includeIgnored) {
  const command = ["status", "--porcelain=v2", "--untracked-files=all"];
  if (includeIgnored) command.push("--ignored=matching");
  const status = gitText(cwd, command, true);
  if (status !== "") fail(`${label} worktree 必须 HEAD/index/worktree/untracked${includeIgnored ? "/ignored" : ""} 全 clean:\n${status}`);
}

function assertOnlyParent(cwd, commit, parent, label) {
  const parts = gitText(cwd, ["rev-list", "--parents", "-n", "1", commit]).split(/\s+/);
  if (parts.length !== 2 || parts[1] !== parent) fail(`${label} 必须单亲且父节点精确匹配: ${parts.join(" ")}`);
}

function assertNoReplaceRefs(cwd, label) {
  const refs = gitText(cwd, ["for-each-ref", "--format=%(refname)", "refs/replace"], true);
  if (refs !== "") fail(`${label} 禁止 refs/replace: ${refs}`);
}

function assertRegularFile(cwd, path) {
  const violations = [];
  verifyRegularFile(cwd, path, violations);
  if (violations.length > 0) fail(violations.join("\n"));
}

function verifyRegularFile(cwd, path, violations) {
  const absolute = resolve(cwd, path);
  if (!existsSync(absolute)) return violations.push(`missing ${path}`);
  const stat = lstatSync(absolute);
  if (!stat.isFile() || stat.isSymbolicLink()) violations.push(`type ${path} · 必须是普通文件`);
  const entry = gitText(cwd, ["ls-files", "--stage", "--", path], true);
  if (entry !== "" && !entry.startsWith("100644 ")) violations.push(`mode ${path} · 必须 100644`);
}

function readNameStatus(buffer) {
  const records = buffer.toString("utf8").split("\0");
  const changes = [];
  for (let index = 0; index < records.length && records[index] !== "";) {
    const status = records[index++];
    const paths = [records[index++]];
    if (/^[RC]/.test(status)) paths.push(records[index++]);
    changes.push({ status, paths });
  }
  return changes;
}

function assertUniqueStringArray(value, label) {
  if (!Array.isArray(value) || value.length === 0 || value.some((item) => typeof item !== "string" || item === "")) {
    fail(`${label} 必须是非空字符串数组`);
  }
  if (new Set(value).size !== value.length) fail(`${label} 含重复项`);
}

function assertSafeRepositoryPath(path) {
  const normalized = path.endsWith("/") ? path.slice(0, -1) : path;
  if (normalized === "" || normalized.startsWith("/") || normalized.includes("\\") ||
      normalized.split("/").some((part) => part === "" || part === "." || part === "..")) {
    fail(`非法仓库相对路径: ${path}`);
  }
}

function parseArgs(values) {
  const parsed = {};
  for (let index = 0; index < values.length; index += 1) {
    const key = values[index];
    if (key === "--target") parsed.target = requireArg(values, ++index, key);
    else if (key === "--expected-head") parsed.expectedHead = requireArg(values, ++index, key);
    else if (key === "--expected-tree") parsed.expectedTree = requireArg(values, ++index, key);
    else fail(`未知参数: ${key}`);
  }
  return parsed;
}

function requireArg(values, index, key) {
  const value = values[index];
  if (value === undefined || value.startsWith("--")) fail(`${key} 缺少参数`);
  return value;
}

function readJson(path) {
  if (!existsSync(path)) fail(`缺少锁定监督文件: ${path}`);
  try { return JSON.parse(readFileSync(path, "utf8")); }
  catch (error) { fail(`JSON 解析失败 ${path}: ${error instanceof Error ? error.message : String(error)}`); }
}
function sorted(value) { return [...value].sort(); }
function sameArray(left, right) { return JSON.stringify(left) === JSON.stringify(right); }
function sha256Text(value) { return createHash("sha256").update(value).digest("hex"); }
function lines(text) { return text.split("\n").filter(Boolean); }
function gitText(cwd, commandArgs, allowEmpty = false) {
  const result = gitResult(cwd, commandArgs, [0]);
  const text = result.stdout.trim();
  if (!allowEmpty && text === "") fail(`git ${commandArgs.join(" ")} 返回空`);
  return text;
}
function gitBuffer(cwd, commandArgs) {
  const result = spawnSync("git", commandArgs, { cwd, encoding: null, env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" } });
  if (result.status !== 0) fail(`git ${commandArgs.join(" ")} 失败: ${String(result.stderr)}`);
  return result.stdout;
}
function gitResult(cwd, commandArgs, statuses) {
  const result = spawnSync("git", commandArgs, { cwd, encoding: "utf8", env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" } });
  if (!statuses.includes(result.status ?? 1)) fail(`git ${commandArgs.join(" ")} 失败: ${result.stderr}`);
  return result;
}
function fail(message) { console.error(`✗ FAIL · ${message}`); process.exit(1); }
