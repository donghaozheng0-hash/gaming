#!/usr/bin/env node
/** BATTLE-VISUAL-MVP-01 production 浏览器预验收；不代表微信开发者工具或真机 PASS。 */
import { createHash } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import {
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
  unlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TASK_ID = "BATTLE-VISUAL-MVP-01";
const supervisorRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = resolve(supervisorRoot, `acceptance/iterations/${TASK_ID}/manifest.json`);
const contractPath = resolve(supervisorRoot, `acceptance/iterations/${TASK_ID}/contract.json`);
const manifest = readJson(manifestPath);
const contract = readJson(contractPath);
const ELEMENT_CORE_ATLAS_LAYOUT = [
  ...["metal", "wood", "water", "fire", "earth"].map((id, index) => ({
    kind: "element",
    id,
    x: 0.01875 + index * 0.2,
    y: 0.5555555555555556,
    width: 0.175,
    height: 0.4,
  })),
  ...["healthy", "damaged", "critical"].map((id, index) => ({
    kind: "core",
    id,
    x: 0.125 + index * 0.275,
    y: 0.05555555555555555,
    width: 0.2,
    height: 0.3888888888888889,
  })),
];
const args = parseArgs(process.argv.slice(2));
if (args.target === undefined) fail("用法: battle-visual-mvp-01-browser-evidence.mjs --target <engineer-worktree>");
verifyLockedPackageShape();

const target = resolve(args.target);
const engineerCommit = gitText(target, ["rev-parse", "HEAD"]);
const engineerTree = gitText(target, ["rev-parse", "HEAD^{tree}"]);
const supervisorCommit = gitText(supervisorRoot, ["rev-parse", "HEAD"]);
const supervisorTree = gitText(supervisorRoot, ["rev-parse", "HEAD^{tree}"]);
const reportDir = resolve(supervisorRoot, "reports/battle-visual-mvp-01", engineerCommit);
const imageDir = resolve(reportDir, "browser");
const reportPath = resolve(reportDir, "browser-evidence.json");
const engineerGatePath = resolve(reportDir, "engineer-gate.json");
if (existsSync(reportPath)) fail(`浏览器 PASS 报告已存在，拒绝覆盖: ${reportPath}`);
if (existsSync(imageDir)) fail(`浏览器证据目录已存在，拒绝覆盖或复用: ${imageDir}`);
verifyEngineerGate();

const temporaryRoot = mkdtempSync(resolve(tmpdir(), "futa-battle-visual-mvp-01-browser-"));
const candidate = resolve(temporaryRoot, "candidate");
const imageStagingDir = resolve(reportDir, `.browser-staging-${process.pid}-${Date.now()}`);
if (existsSync(imageStagingDir)) fail(`截图 staging 已存在: ${imageStagingDir}`);
const screenshotRecords = [];
const actualBattleProofs = [];
const atlasProofs = [];
const framingProofs = [];
const runtimeWarnings = [];
const startedAt = new Date().toISOString();
let worktreeAdded = false;
let server;
let serverClosePromise;
let serverCloseResult;
let serverOutput = "";
let browser;
let chromeVersion = "unknown";
let finalized = false;
let terminationStarted = false;
let failedFinalizationPromise;
let evidenceImagePublished = false;
let supervisorObserverSha256 = null;
const headless = process.env.BATTLE_VISUAL_MVP_01_BROWSER_HEADLESS !== "0";
process.once("exit", cleanupSync);
process.once("SIGINT", () => { void terminate("SIGINT", 130); });
process.once("SIGTERM", () => { void terminate("SIGTERM", 143); });

try {
  run(process.execPath, [
    resolve(supervisorRoot, "scripts/verify-battle-visual-mvp-01-boundary.mjs"),
    "--target", target,
    "--expected-head", engineerCommit,
    "--expected-tree", engineerTree,
  ], supervisorRoot);
  run("git", ["worktree", "add", "--detach", candidate, engineerCommit], target);
  worktreeAdded = true;
  run("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], candidate);
  writeSupervisorHarness();
  writeSupervisorMainProbe();
  run("npm", ["run", "check"], candidate);
  run(resolve(candidate, "node_modules/.bin/vite"), [
    "build", "--config", resolve(candidate, ".battle-visual-mvp-01-evidence.vite.config.mjs"),
  ], candidate);
  if (!existsSync(resolve(candidate, "dist/battle-visual-mvp-01-evidence.html"))) {
    fail("production build 缺 supervisor visual harness");
  }

  const port = await findAvailablePort();
  server = spawn(resolve(candidate, "node_modules/.bin/vite"), [
    "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort",
  ], { cwd: candidate, env: { ...process.env }, stdio: ["ignore", "pipe", "pipe"] });
  serverClosePromise = new Promise((resolvePromise) => {
    server.once("close", (code, signal) => {
      serverCloseResult = { code, signal };
      resolvePromise(serverCloseResult);
    });
  });
  server.stdout.on("data", (chunk) => { serverOutput += chunk.toString(); });
  server.stderr.on("data", (chunk) => { serverOutput += chunk.toString(); });

  const appBaseUrl = `http://127.0.0.1:${port}/`;
  const harnessBaseUrl = `http://127.0.0.1:${port}/battle-visual-mvp-01-evidence.html`;
  await Promise.all([
    waitForServer(`${appBaseUrl}?debug=0&seed=1`),
    waitForServer(`${harnessBaseUrl}?mode=monster-atlas&seed=1`),
  ]);

  const requireFromCandidate = createRequire(resolve(candidate, "package.json"));
  const { chromium } = requireFromCandidate("playwright-core");
  browser = await chromium.launch({
    executablePath: findChrome(),
    headless,
    args: [
      "--disable-background-timer-throttling",
      "--disable-backgrounding-occluded-windows",
      "--disable-renderer-backgrounding",
      "--enable-gpu",
      "--ignore-gpu-blocklist",
    ],
  });
  chromeVersion = await browser.version();

  actualBattleProofs.push(await captureDesktopJourney(browser, appBaseUrl));
  actualBattleProofs.push(await capturePortraitJourney(browser, appBaseUrl));
  for (const seed of manifest.browserEvidence.fixedSeeds) framingProofs.push(await captureFramingSequence(browser, harnessBaseUrl, seed));
  atlasProofs.push(await captureHarness(browser, harnessBaseUrl, {
    name: "harness-monster-atlas-8.png", viewport: { width: 1280, height: 720 }, seed: 8,
  }, "monster-atlas"));
  atlasProofs.push(await captureHarness(browser, harnessBaseUrl, {
    name: "harness-element-core-atlas.png", viewport: { width: 1280, height: 720 }, seed: 8,
  }, "element-core-atlas"));

  await browser.close();
  browser = undefined;
  verifyAllEvidence();
  await finalizeSuccessfulRun();
  publishScreenshots();
  const report = {
    schemaVersion: 1,
    taskId: manifest.taskId,
    status: "MOBILE_BROWSER_PREVALIDATED",
    pass: true,
    automatedFinalAcceptancePass: false,
    platformTarget: "WECHAT_MINIGAME",
    platformClaim: manifest.browserEvidence.platformClaim,
    platformComplete: false,
    wechatDevtoolsExecuted: false,
    realDeviceExecuted: false,
    realWechatLoginExecuted: false,
    sourceCommit: manifest.sourceCommit,
    supervisorCommit,
    supervisorTree,
    engineerCommit,
    engineerTree,
    contractSha256: sha256(contractPath),
    manifestSha256: sha256(manifestPath),
    engineerGateSha256: sha256(engineerGatePath),
    supervisorObserverSha256,
    startedAt,
    completedAt: new Date().toISOString(),
    browserRuntime: { chromeVersion, headless, previewClose: serverCloseResult, outputTail: serverOutput.slice(-4000) },
    screenshotCount: screenshotRecords.length,
    screenshots: screenshotRecords.map(({ buffer: _buffer, ...record }) => record),
    actualBattleProofs,
    atlasProofs,
    framingProofs,
    warnings: runtimeWarnings,
    disclosure: {
      actualGameplayScreenshots: 12,
      controlledProductionRendererScreenshots: 2,
      controlledCoreStatesAreNaturalGameplay: false,
      atlasesAreActualGameplay: false,
      monsterAtlasUsesProductionFactory: true,
      elementCoreAtlasUsesProductionRenderers: true,
      wavesModifiedForEvidence: false,
      allEightMonstersClaimedNaturalInDefaultInfinite: false,
      supervisorOwnedReadOnlyInstrumentation: true,
      candidateOwnedHooksTrusted: false,
      actualTopologyProofMethod: "supervisor-owned temporary build probe + protected seed chain + independent production createBattleScene projection",
      hudAgainstBattlefieldProjectionAutomated: false,
      hudAgainstBattlefieldProjectionRequiresManualL4: true,
    },
    cleanup: { browserClosed: true, previewClosed: true, candidateRemoved: true, temporaryRootRemoved: true },
    remainingFinalStages: manifest.finalAcceptanceStages.slice(4),
  };
  try {
    safeWriteJsonAtomic(reportPath, report);
  } catch (error) {
    rollbackPublishedEvidence();
    throw error;
  }
  console.log(`✓ MOBILE_BROWSER_PREVALIDATED · ${engineerCommit}`);
  console.log(`report: ${reportPath}`);
} catch (error) {
  if (browser !== undefined) {
    try { await browser.close(); } catch { /* preserve original failure */ }
    browser = undefined;
  }
  rollbackPublishedEvidence();
  await finalizeFailedRun();
  throw error;
}

function verifyLockedPackageShape() {
  if (manifest.taskId !== TASK_ID || contract.taskId !== TASK_ID) fail("taskId 漂移");
  if (manifest.status !== "SPEC_LOCKED" || contract.status !== "SPEC_LOCKED") fail("监督包尚未锁定");
  if (manifest.sourceCommit !== "d772c1c8532638ff8e313c7044aa9ead398f3af6" || contract.sourceCommit !== manifest.sourceCommit) {
    fail("source 漂移");
  }
  const expected = [
    "actual-desktop-prep-atmosphere.png",
    "actual-desktop-combat-archetypes.png",
    "actual-desktop-element-effect-live.png",
    "actual-desktop-core-critical.png",
    "actual-portrait-prep-atmosphere.png",
    "actual-portrait-combat-archetypes.png",
    "actual-portrait-element-effect-live.png",
    "actual-portrait-core-critical.png",
    "actual-portrait-lingji-open.png",
    "actual-portrait-draw-overlay.png",
    "actual-landscape-combat-after-rotate.png",
    "actual-landscape-core-critical-after-rotate.png",
    "harness-monster-atlas-8.png",
    "harness-element-core-atlas.png",
  ];
  const matrix = manifest.browserEvidence.screenshotMatrix;
  if (!Array.isArray(matrix) || !sameArray([...matrix].sort(), expected.sort())) fail("14 图矩阵漂移");
  if (manifest.browserEvidence.expectedScreenshotCount !== 14) fail("expectedScreenshotCount 必须为 14");
  if (manifest.browserEvidence.actualGameScreenshotCount !== 12 ||
      manifest.browserEvidence.supervisorHarnessScreenshotCount !== 2) fail("12 张实战 + 2 张 harness 数量策略漂移");
  if (!sameArray(manifest.browserEvidence.fixedSeeds, [1, 2, 8])) fail("fixedSeeds 必须为 1/2/8");
  if (!sameArray(manifest.browserEvidence.requiredViewports, [
    { name: "desktop", width: 1280, height: 720, deviceScaleFactor: 1 },
    { name: "portrait", width: 390, height: 844, deviceScaleFactor: 1 },
    { name: "landscape", width: 844, height: 390, deviceScaleFactor: 1 },
  ])) fail("requiredViewports 漂移");
  if (!sameArray(manifest.browserEvidence.expectedTemplateIdsBySeed, {
    "1": "zigzag_path",
    "2": "dual_entry_merge",
    "8": "straight_pressure",
  })) fail("seed→template 锁定映射漂移");
  if (!(manifest.browserEvidence.topPersistentPanelsMaximumViewportAreaRatio === 0.1)) fail("顶部 HUD 面积门必须为 10%");
  if (!sameArray(manifest.browserEvidence.atlasCellPixelIntegrity, {
    cellCount: 8,
    elementCellCount: 5,
    coreCellCount: 3,
    channelDifferenceThreshold: 16,
    minimumDifferentPixelCountPerCell: 128,
    minimumDifferentPixelRatioPerCell: 0.002,
    minimumPairwiseChangedPixelCount: 64,
    minimumPairwiseChangedRatio: 0.03,
    pairwiseChannelDifferenceThreshold: 12,
    cellInsetRatio: 0.08,
  }) || contract.browserEvidence?.requiresEightCellAtlasPixelIntegrity !== true) {
    fail("五行+阵眼八格最终 PNG 像素尺子漂移");
  }
  if (contract.platformClaim !== manifest.browserEvidence.platformClaim ||
      contract.browserEvidence?.platformTarget !== manifest.browserEvidence.platformTarget ||
      contract.browserEvidence?.expectedScreenshotCount !== manifest.browserEvidence.expectedScreenshotCount ||
      !sameArray(contract.browserEvidence?.fixedSeeds, manifest.browserEvidence.fixedSeeds)) fail("contract/manifest 浏览器口径漂移");
}

function verifyEngineerGate() {
  if (!existsSync(engineerGatePath)) fail(`必须先通过工程门: ${engineerGatePath}`);
  const gate = readJson(engineerGatePath);
  const expected = manifest.engineerGateStages;
  if (gate.status !== "ENGINEER_GATE_PASS" || gate.pass !== true || gate.finalAcceptancePass !== false ||
      gate.sourceCommit !== manifest.sourceCommit || gate.supervisorCommit !== supervisorCommit ||
      gate.supervisorTree !== supervisorTree || gate.engineerCommit !== engineerCommit || gate.engineerTree !== engineerTree ||
      gate.contractSha256 !== sha256(contractPath) || gate.manifestSha256 !== sha256(manifestPath) ||
      gate.cleanup?.candidateRemoved !== true || gate.cleanup?.temporaryRootRemoved !== true ||
      gate.platformClaim !== manifest.browserEvidence.platformClaim ||
      !Array.isArray(gate.results) || gate.results.length !== expected.length ||
      gate.results.some((item, index) => item?.name !== expected[index] || item?.pass !== true)) {
    fail("工程门报告与当前 S/I/manifest 不绑定");
  }
}

async function captureDesktopJourney(browserInstance, baseUrl) {
  return captureActualJourney(browserInstance, baseUrl, {
    name: "desktop",
    viewport: { width: 1280, height: 720 },
    touch: false,
    rotate: false,
  });
}

async function capturePortraitJourney(browserInstance, baseUrl) {
  const criticalJourney = await captureActualJourney(browserInstance, baseUrl, {
    name: "portrait",
    viewport: { width: 390, height: 844 },
    touch: true,
  });
  const rotationJourney = await capturePortraitRotationJourney(browserInstance, baseUrl);
  const controlJourney = await capturePortraitControlJourney(browserInstance, baseUrl);
  return {
    ...criticalJourney,
    rotationProof: rotationJourney,
    touchProof: controlJourney,
    errors: mergeErrors(criticalJourney.errors, rotationJourney.errors, controlJourney.errors),
  };
}

async function captureActualJourney(browserInstance, baseUrl, journey) {
  const context = await browserInstance.newContext({
    viewport: journey.viewport,
    screen: journey.viewport,
    deviceScaleFactor: 1,
    hasTouch: journey.touch,
    isMobile: journey.touch,
    serviceWorkers: "block",
  });
  await context.route("**/favicon.ico", (route) => route.fulfill({ status: 204, body: "" }));
  const page = await context.newPage();
  const errors = collectErrors(page);
  const captures = [];
  try {
    await page.goto(`${baseUrl}?debug=0&seed=1`, { waitUntil: "domcontentloaded" });
    await launchActualInfinite(page, journey.touch);
    await waitPrep(page);
    captures.push(await captureActualState(page, `actual-${journey.name}-prep-atmosphere.png`, "prep-atmosphere", journey.viewport));
    await waitCombatArchetypes(page);
    captures.push(await captureActualState(page, `actual-${journey.name}-combat-archetypes.png`, "combat-archetypes", journey.viewport));
  const effectBinding = await waitActualElementEffect(page);
    const effectCapture = await captureActualEffectState(
      page,
      `actual-${journey.name}-element-effect-live.png`,
      journey.viewport,
      effectBinding,
    );
    captures.push(effectCapture);

    await waitActualCoreCritical(page);
    const coreCapture = await captureActualState(page, `actual-${journey.name}-core-critical.png`, "core-critical", journey.viewport, { coreCritical: true });
    captures.push(coreCapture);

    assertNoBrowserErrors(journey.name, errors);
    return {
      name: journey.name,
      actualGameplay: true,
      productionInfiniteJourney: true,
      seed: 1,
      viewport: journey.viewport,
      touch: journey.touch,
      wavesModifiedForEvidence: false,
      captures,
      elementEffectProof: effectCapture.effectBindingProof,
      coreCriticalProof: coreCapture.coreBindingProof,
      touchProof: null,
      rotationProof: null,
      errors,
    };
  } finally {
    await context.close();
  }
}

async function capturePortraitRotationJourney(browserInstance, baseUrl) {
  const portrait = { width: 390, height: 844 };
  const landscape = { width: 844, height: 390 };
  const context = await browserInstance.newContext({
    viewport: portrait, screen: portrait, deviceScaleFactor: 1, hasTouch: true, isMobile: true, serviceWorkers: "block",
  });
  await context.route("**/favicon.ico", (route) => route.fulfill({ status: 204, body: "" }));
  const page = await context.newPage();
  const errors = collectErrors(page);
  const captures = [];
  try {
    await page.goto(`${baseUrl}?debug=0&seed=1`, { waitUntil: "domcontentloaded" });
    await launchActualInfinite(page, true);
    await waitCombatArchetypes(page);
    const beforeRotate = await inspectActualCoreCritical(page);
    if (beforeRotate.pass) fail("旋转旅程在旋转前已进入 critical，不能冒充 combat-after-rotate");
    await page.setViewportSize(landscape);
    await waitStableFrames(page, manifest.browserEvidence.screenshotPixelIntegrity.renderFramesAfterResize);
    const landscapeCombat = await inspectActualCoreCritical(page);
    if (landscapeCombat.pass) fail("旋转后首帧已是 critical，不能冒充普通战斗");
    captures.push(await captureActualState(page, "actual-landscape-combat-after-rotate.png", "combat-after-rotate", landscape));
    await waitActualCoreCritical(page);
    const criticalCapture = await captureActualState(page, "actual-landscape-core-critical-after-rotate.png", "core-critical-after-rotate", landscape, { coreCritical: true });
    captures.push(criticalCapture);
    assertNoBrowserErrors("portrait-rotation", errors);
    return {
      pass: criticalCapture.coreBindingProof?.pass === true,
      actualGameplay: true,
      productionInfiniteJourney: true,
      samePagePortraitToLandscape: true,
      seed: 1,
      captures,
      errors,
    };
  } finally {
    await context.close();
  }
}

async function capturePortraitControlJourney(browserInstance, baseUrl) {
  const viewport = { width: 390, height: 844 };
  const context = await browserInstance.newContext({
    viewport,
    screen: viewport,
    deviceScaleFactor: 1,
    hasTouch: true,
    isMobile: true,
    serviceWorkers: "block",
  });
  await context.route("**/favicon.ico", (route) => route.fulfill({ status: 204, body: "" }));
  const page = await context.newPage();
  const errors = collectErrors(page);
  try {
    await page.goto(`${baseUrl}?debug=0&seed=1`, { waitUntil: "domcontentloaded" });
    await launchActualInfinite(page, true);
    await waitPrep(page);
    const captures = [];
    const proof = await capturePortraitControls(page, viewport, captures);
    assertNoBrowserErrors("portrait-controls", errors);
    return { ...proof, actualGameplay: true, freshProductionJourney: true, captures, errors };
  } finally {
    await context.close();
  }
}

async function launchActualInfinite(page, touch) {
  await page.evaluate(() => {
    localStorage.removeItem("futa.player.session.v1");
    localStorage.removeItem("futa.infinite.progress.v1");
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await activate(page, '[data-testid="app-enter"]', touch);
  await page.locator('[data-testid="local-name"]').fill("云游者");
  await activate(page, '[data-testid="local-login-submit"]', touch);
  await activate(page, '[data-testid="home-infinite-entry"]', touch);
  await activate(page, '[data-testid="infinite-start"]', touch);
  await page.locator('[data-testid="infinite-session"]').waitFor({ state: "visible", timeout: 15_000 });
  await page.locator(".battle-ui-root").waitFor({ state: "visible", timeout: 15_000 });
  await page.waitForFunction(() => document.querySelectorAll('[id="game-canvas"]').length === 1, undefined, { timeout: 10_000 });
}

async function waitPrep(page) {
  await page.waitForFunction(
    () => document.querySelector(".battle-ui-title")?.textContent?.trim() === "本波五行情报",
    undefined,
    { timeout: 5_000 },
  );
  await waitStableFrames(page, 3);
}

async function waitCombatArchetypes(page) {
  await page.waitForFunction(
    () => document.querySelector(".battle-ui-title")?.textContent?.trim() === "情报" &&
      new Set((globalThis.__BATTLE_VISUAL_SUPERVISOR_PROBE__?.monsters ?? [])
        .filter((monster) => monster.visible === true && typeof monster.monsterId === "string" && typeof monster.visualProfileId === "string")
        .map((monster) => `${monster.monsterId}:${monster.visualProfileId}`)).size >= 2,
    undefined,
    { timeout: 90_000 },
  );
  await waitStableFrames(page, 6);
}

async function captureActualState(page, name, phase, viewport, binding = {}) {
  const phaseBefore = await inspectNamedPhase(page, phase, binding.uiSelector);
  if (!phaseBefore.pass) fail(`${name}: 截图前 phase 绑定失败 ${JSON.stringify(phaseBefore)}`);
  const rootProof = await inspectRootExclusion(page);
  const webgl2 = await inspectWebgl2(page);
  recordSoftwareRendererWarning(name, webgl2);
  const canvasPixelProof = await inspectCanvasPixels(page);
  const hudProof = await inspectTopHud(page);
  const framing = await inspectActualFramingProbe(page);
  if (!rootProof.pass || !webgl2.ok || !canvasPixelProof.pass || !hudProof.pass || !framing.complete) {
    fail(`${name}: actual 状态证据失败 ${JSON.stringify({ rootProof, webgl2, canvasPixelProof, hudProof, framing })}`);
  }
  const effectBefore = binding.effectBinding === undefined ? null : await inspectBoundEffect(page, binding.effectBinding);
  const coreBefore = binding.coreCritical !== true ? null : await inspectActualCoreCritical(page);
  if (effectBefore !== null && !effectBefore.pass) fail(`${name}: 截图前效果实例已消失`);
  if (coreBefore !== null && !coreBefore.pass) fail(`${name}: 截图前阵眼不再 critical`);
  await captureScreenshot(page, name, viewport, "actual-gameplay", binding.effectBinding === undefined ? 2 : 0);
  const effectAfter = binding.effectBinding === undefined ? null : await inspectBoundEffect(page, binding.effectBinding);
  const coreAfter = binding.coreCritical !== true ? null : await inspectActualCoreCritical(page);
  if (effectAfter !== null && !effectAfter.pass) fail(`${name}: 截图后未绑定同一真实效果实例`);
  if (coreAfter !== null && !coreAfter.pass) fail(`${name}: 截图后阵眼不再 critical`);
  const phaseAfter = await inspectNamedPhase(page, phase, binding.uiSelector);
  if (!phaseAfter.pass) fail(`${name}: 截图后 phase 绑定失败 ${JSON.stringify(phaseAfter)}`);
  return {
    name, phase, viewport, rootProof, webgl2, canvasPixelProof, hudProof, framing,
    phaseBindingProof: { pass: true, before: phaseBefore, after: phaseAfter },
    effectBindingProof: effectBefore === null ? null : { pass: effectBefore.pass && effectAfter.pass, before: effectBefore, after: effectAfter },
    coreBindingProof: coreBefore === null ? null : { pass: coreBefore.pass && coreAfter.pass, before: coreBefore, after: coreAfter },
  };
}

async function inspectNamedPhase(page, phase, uiSelector) {
  return page.evaluate(({ phaseValue, selectorValue, safeInset }) => {
    const probe = globalThis.__BATTLE_VISUAL_SUPERVISOR_PROBE__;
    const title = document.querySelector(".battle-ui-title")?.textContent?.trim() ?? null;
    const profiles = new Set((probe?.monsters ?? [])
      .filter((monster) => monster.visible === true && typeof monster.visualProfileId === "string")
      .map((monster) => monster.visualProfileId));
    const active = probe?.settled !== true;
    let semanticPass = active;
    if (phaseValue === "prep-atmosphere") semanticPass = active && title === "本波五行情报";
    else if (phaseValue === "combat-archetypes" || phaseValue === "combat-after-rotate") {
      semanticPass = active && title === "情报" && profiles.size >= 2 && probe?.core?.critical !== true;
    } else if (phaseValue === "core-critical" || phaseValue === "core-critical-after-rotate") {
      semanticPass = active && probe?.core?.critical === true;
    }
    if (selectorValue === undefined || selectorValue === null) {
      return { pass: semanticPass, phase: phaseValue, title, profileCount: profiles.size, active };
    }
    const node = document.querySelector(selectorValue);
    if (!(node instanceof HTMLElement)) return { pass: false, phase: phaseValue, selector: selectorValue, reason: "missing" };
    const rect = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    const interactive = [...node.querySelectorAll("button,canvas")].filter((item) => item instanceof HTMLElement);
    const centerHits = interactive.map((item) => {
      const itemRect = item.getBoundingClientRect();
      const hit = document.elementFromPoint(itemRect.left + itemRect.width / 2, itemRect.top + itemRect.height / 2);
      return itemRect.width > 0 && itemRect.height > 0 && hit !== null && (hit === item || item.contains(hit));
    });
    const insideSafeArea = rect.left >= safeInset && rect.top >= safeInset &&
      rect.right <= innerWidth - safeInset && rect.bottom <= innerHeight - safeInset;
    const visible = rect.width > 0 && rect.height > 0 && style.display !== "none" &&
      style.visibility !== "hidden" && Number(style.opacity) > 0;
    const contentNotClipped = node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1;
    return {
      pass: semanticPass && visible && insideSafeArea && contentNotClipped &&
        interactive.length > 0 && centerHits.every(Boolean),
      phase: phaseValue,
      selector: selectorValue,
      visible,
      insideSafeArea,
      contentNotClipped,
      interactiveCount: interactive.length,
      centerHits,
      title,
      profileCount: profiles.size,
      active,
    };
  }, { phaseValue: phase, selectorValue: uiSelector, safeInset: manifest.browserEvidence.hudSafeInsetPx });
}

async function captureActualEffectState(page, name, viewport, effectBinding) {
  const effectBefore = await inspectBoundEffect(page, effectBinding);
  if (!effectBefore.pass) fail(`${name}: 截图前效果实例已消失`);
  await captureScreenshot(page, name, viewport, "actual-gameplay", 0);
  const effectAfter = await inspectBoundEffect(page, effectBinding);
  if (!effectAfter.pass) fail(`${name}: 截图后未绑定同一真实效果实例`);
  const rootProof = await inspectRootExclusion(page);
  const webgl2 = await inspectWebgl2(page);
  recordSoftwareRendererWarning(name, webgl2);
  const canvasPixelProof = screenshotRecords.find((record) => record.name === name)?.pixelProof ?? { pass: false };
  const hudProof = await inspectTopHud(page);
  const framing = await inspectActualFramingProbe(page);
  if (!rootProof.pass || !webgl2.ok || !canvasPixelProof.pass || !hudProof.pass || !framing.complete) {
    fail(`${name}: actual 效果状态证据失败 ${JSON.stringify({ rootProof, webgl2, canvasPixelProof, hudProof, framing })}`);
  }
  return {
    name,
    phase: "element-effect-live",
    viewport,
    rootProof,
    webgl2,
    canvasPixelProof,
    hudProof,
    framing,
    phaseBindingProof: { pass: true, source: "same production effect instance before/after PNG" },
    effectBindingProof: { pass: true, before: effectBefore, after: effectAfter },
    coreBindingProof: null,
  };
}

async function waitActualElementEffect(page) {
  await page.waitForFunction(
    () => {
      const probe = globalThis.__BATTLE_VISUAL_SUPERVISOR_PROBE__;
      return probe?.effects?.some((effect) => effect.visible === true && typeof effect.effectInstanceId === "string" &&
        typeof effect.effectKind === "string") === true;
    },
    undefined,
    { timeout: 90_000 },
  );
  return page.evaluate(() => {
    const probe = globalThis.__BATTLE_VISUAL_SUPERVISOR_PROBE__;
    const effect = probe.effects.find((item) => item.visible === true);
    return { pass: effect !== undefined, source: "supervisor-owned scene observer", effect };
  });
}

async function inspectBoundEffect(page, binding) {
  return page.evaluate((expected) => {
    const effects = globalThis.__BATTLE_VISUAL_SUPERVISOR_PROBE__?.effects ?? [];
    const effect = effects.find((item) => item.visible === true && item.effectInstanceId === expected.effect.effectInstanceId &&
      item.effectKind === expected.effect.effectKind);
    return { pass: effect !== undefined, source: "supervisor-owned scene observer", effect: effect ?? null };
  }, binding);
}

async function waitActualCoreCritical(page) {
  await page.waitForFunction(
    () => globalThis.__BATTLE_VISUAL_SUPERVISOR_PROBE__?.core?.critical === true &&
      globalThis.__BATTLE_VISUAL_SUPERVISOR_PROBE__?.settled !== true,
    undefined,
    { timeout: 180_000 },
  );
  const proof = await inspectActualCoreCritical(page);
  if (!proof.pass) fail(`production 自然阵眼告急未证明: ${JSON.stringify(proof)}`);
  return proof;
}

async function inspectActualCoreCritical(page) {
  return page.evaluate(() => {
    const probe = globalThis.__BATTLE_VISUAL_SUPERVISOR_PROBE__;
    const core = probe?.core ?? null;
    return {
      pass: core?.critical === true && core?.coreState === "critical" && typeof core?.coreHpRatio === "number" &&
        core.coreHpRatio > 0 && core.coreHpRatio <= 0.25 && probe?.settled !== true,
      source: "supervisor-owned scene observer",
      core,
      settled: probe?.settled ?? null,
    };
  });
}

async function capturePortraitControls(page, viewport, captures) {
  await activate(page, ".battle-ui-lingji > button", true);
  await page.locator(".battle-ui-menu").waitFor({ state: "visible", timeout: 10_000 });
  await page.locator(".battle-ui-menu button:not(:disabled)").first().waitFor({ state: "visible", timeout: 90_000 });
  captures.push(await captureActualState(page, "actual-portrait-lingji-open.png", "lingji-open", viewport, {
    uiSelector: ".battle-ui-menu",
  }));
  await activate(page, ".battle-ui-lingji > button", true);
  await page.locator(".battle-ui-menu").waitFor({ state: "detached", timeout: 10_000 });
  await activate(page, ".battle-ui-draw-entry button", true);
  const drawChoice = page.locator(".battle-ui-draw-selector button:not(:disabled)").first();
  await drawChoice.waitFor({ state: "visible", timeout: 10_000 });
  const choiceBox = await drawChoice.boundingBox();
  if (choiceBox === null) fail("portrait draw choice 无 bounding box");
  await page.touchscreen.tap(choiceBox.x + choiceBox.width / 2, choiceBox.y + choiceBox.height / 2);
  await page.locator(".battle-ui-draw-overlay").waitFor({ state: "visible", timeout: 10_000 });
  captures.push(await captureActualState(page, "actual-portrait-draw-overlay.png", "draw-overlay", viewport, {
    uiSelector: ".battle-ui-draw-paper",
  }));
  const overlayCanvas = page.locator(".battle-ui-draw-overlay canvas");
  const canvasBox = await overlayCanvas.boundingBox();
  if (canvasBox === null) fail("portrait draw overlay canvas 无 bounding box");
  const center = { x: canvasBox.x + canvasBox.width / 2, y: canvasBox.y + canvasBox.height / 2 };
  await page.touchscreen.tap(center.x, center.y);
  await page.locator(".battle-ui-draw-overlay").waitFor({ state: "detached", timeout: 10_000 });
  return { pass: true, lingjiOpenedByTouch: true, drawOpenedByTouch: true, drawClosedByTouch: true };
}

async function inspectActualFramingProbe(page) {
  return page.evaluate(() => {
    const framing = globalThis.__BATTLE_VISUAL_SUPERVISOR_PROBE__?.framing;
    return framing === undefined ? { complete: false, reason: "supervisor probe missing" } : framing;
  });
}

async function captureFramingSequence(browserInstance, baseUrl, seed) {
  const desktop = { width: 1280, height: 720 };
  const portrait = { width: 390, height: 844 };
  const landscape = { width: 844, height: 390 };
  const context = await browserInstance.newContext({ viewport: desktop, deviceScaleFactor: 1, serviceWorkers: "block" });
  const page = await context.newPage();
  const errors = collectErrors(page);
  try {
    await page.goto(`${baseUrl}?mode=framing&seed=${seed}`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => globalThis.__BATTLE_VISUAL_MVP_01_PROOF__?.ready === true, undefined, { timeout: 30_000 });
    const sequence = [];
    for (const [name, viewport] of [["1280x720", desktop], ["390x844", portrait], ["844x390", landscape], ["390x844", portrait]]) {
      await page.setViewportSize(viewport);
      await page.waitForFunction(({ width, height }) => {
        const proof = globalThis.__BATTLE_VISUAL_MVP_01_PROOF__;
        return proof?.ready === true && proof.complete === true &&
          proof.renderWidth === width && proof.renderHeight === height;
      }, {
        width: viewport.width,
        height: viewport.height,
      }, { timeout: 30_000 });
      const firstMatchingRenderSerial = await page.evaluate(() => globalThis.__BATTLE_VISUAL_MVP_01_PROOF__?.renderSerial ?? 0);
      await page.waitForFunction(({ width, height, minimumRenderSerial }) => {
        const proof = globalThis.__BATTLE_VISUAL_MVP_01_PROOF__;
        return proof?.ready === true && proof.complete === true &&
          proof.renderWidth === width && proof.renderHeight === height &&
          proof.renderSerial >= minimumRenderSerial;
      }, {
        width: viewport.width,
        height: viewport.height,
        minimumRenderSerial: firstMatchingRenderSerial + manifest.browserEvidence.screenshotPixelIntegrity.renderFramesAfterResize,
      }, { timeout: 30_000 });
      await waitStableFrames(page, 1);
      const proof = await page.evaluate(() => globalThis.__BATTLE_VISUAL_MVP_01_PROOF__);
      sequence.push({ name, viewport, proof });
    }
    assertNoBrowserErrors(`framing-seed-${seed}`, errors);
    const expectedTemplateId = manifest.browserEvidence.expectedTemplateIdsBySeed[String(seed)];
    const pass = sequence.every((item, index) => item.proof?.complete === true && item.proof?.templateId === expectedTemplateId &&
        typeof item.proof.projectedBoundsSignature === "string" && item.proof.projectedBoundsSignature.length > 0 &&
        item.proof.renderWidth === item.viewport.width && item.proof.renderHeight === item.viewport.height &&
        (index === 0 || item.proof.renderSerial > sequence[index - 1].proof.renderSerial)) &&
      sameArray(sequence.map((item) => item.name), manifest.browserEvidence.framingResizeSequence) &&
      sequence[1].proof.projectedBoundsSignature === sequence[3].proof.projectedBoundsSignature;
    return { seed, expectedTemplateId, pass, sequence, errors };
  } finally {
    await context.close();
  }
}

async function captureHarness(browserInstance, baseUrl, item, mode) {
  const context = await browserInstance.newContext({ viewport: item.viewport, deviceScaleFactor: 1, serviceWorkers: "block" });
  await context.route("**/favicon.ico", (route) => route.fulfill({ status: 204, body: "" }));
  const page = await context.newPage();
  const errors = collectErrors(page);
  try {
    const params = new URLSearchParams({ mode, seed: String(item.seed) });
    await page.goto(`${baseUrl}?${params}`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => globalThis.__BATTLE_VISUAL_MVP_01_PROOF__?.ready === true, undefined, { timeout: 15_000 });
    await waitStableFrames(page, 3);
    const proof = await page.evaluate(() => globalThis.__BATTLE_VISUAL_MVP_01_PROOF__);
    const webgl2 = await inspectWebgl2(page);
    recordSoftwareRendererWarning(item.name, webgl2);
    const canvasPixelProof = await inspectCanvasPixels(page);
    await captureScreenshot(page, item.name, item.viewport,
      mode === "monster-atlas" ? "production-factory-atlas" : "controlled-production-renderer-atlas");
    const screenshot = screenshotRecords.find((record) => record.name === item.name);
    if (screenshot === undefined) fail(`${item.name}: atlas PNG 未进入证据集合`);
    const atlasCellPixelProof = mode === "element-core-atlas"
      ? await inspectAtlasCellPixels(
        page,
        screenshot.buffer,
        elementCoreAtlasCells(item.viewport),
        item.viewport,
        proof.elementInkColor,
      )
      : null;
    return {
      name: item.name,
      viewport: item.viewport,
      actualGameplay: false,
      controlledSupervisorHarness: true,
      productionBuild: true,
      productionFactory: proof.productionFactory === true,
      wavesModifiedForEvidence: false,
      proof,
      webgl2,
      canvasPixelProof,
      atlasCellPixelProof,
      errors,
    };
  } finally {
    await context.close();
  }
}

function elementCoreAtlasCells(viewport) {
  return ELEMENT_CORE_ATLAS_LAYOUT.map((cell) => ({
    kind: cell.kind,
    id: cell.id,
    rect: {
      left: cell.x * viewport.width,
      top: (1 - cell.y - cell.height) * viewport.height,
      right: (cell.x + cell.width) * viewport.width,
      bottom: (1 - cell.y) * viewport.height,
    },
  }));
}

function verifyAllEvidence() {
  const expectedNames = [...manifest.browserEvidence.screenshotMatrix].sort();
  const actualNames = screenshotRecords.map((item) => item.name).sort();
  if (screenshotRecords.length !== 14 || !sameArray(actualNames, expectedNames)) {
    fail(`截图矩阵漂移: ${JSON.stringify(actualNames)}`);
  }
  if (actualBattleProofs.length !== 2 || atlasProofs.length !== 2 || framingProofs.length !== 3) {
    fail(`证据分类数量错误: journeys=${actualBattleProofs.length} atlas=${atlasProofs.length} framing=${framingProofs.length}`);
  }
  const actualRecords = screenshotRecords.filter((record) => record.kind === "actual-gameplay");
  const harnessRecords = screenshotRecords.filter((record) => record.kind !== "actual-gameplay");
  if (actualRecords.length !== 12 || harnessRecords.length !== 2) fail("截图分类必须精确 12 actual + 2 harness");
  for (const record of screenshotRecords) if (!record.pixelProof.pass) fail(`${record.name}: PNG 像素门失败`);
  for (const journey of actualBattleProofs) {
    assertNoBrowserErrors(journey.name, journey.errors);
    if (journey.actualGameplay !== true || journey.productionInfiniteJourney !== true || journey.elementEffectProof?.pass !== true ||
        journey.coreCriticalProof?.pass !== true || journey.captures.some((capture) => !capture.rootProof.pass || !capture.webgl2.ok ||
          !capture.canvasPixelProof.pass || !capture.hudProof.pass || !capture.framing.complete || capture.phaseBindingProof?.pass !== true)) {
      fail(`${journey.name}: actual production 状态链失败 ${JSON.stringify(journey)}`);
    }
  }
  if (actualBattleProofs.find((journey) => journey.name === "portrait")?.touchProof?.pass !== true ||
      actualBattleProofs.find((journey) => journey.name === "portrait")?.rotationProof?.pass !== true) {
    fail("portrait touch/同页旋转证据不完整");
  }
  for (const proof of framingProofs) if (!proof.pass) fail(`seed ${proof.seed} framing 序列失败 ${JSON.stringify(proof)}`);

  const monsterAtlas = atlasProofs.find((proof) => proof.proof.mode === "monster-atlas");
  const elementCoreAtlas = atlasProofs.find((proof) => proof.proof.mode === "element-core-atlas");
  if (monsterAtlas === undefined || elementCoreAtlas === undefined) fail("两类 harness atlas 缺失");
  for (const proof of atlasProofs) {
    assertNoBrowserErrors(proof.name, proof.errors);
    if (!proof.webgl2.ok || !proof.canvasPixelProof.pass || proof.proof.actualGameplay !== false) fail(`${proof.name}: atlas 基础证据失败`);
  }
  const ids = monsterAtlas.proof.monsterIds;
  if (!monsterAtlas.productionFactory || !Array.isArray(ids) || ids.length !== 8 || new Set(ids).size !== 8 ||
      !sameArray([...ids].sort(), [...contract.visualContract.monsterIds].sort()) || monsterAtlas.proof.factoryCallCount !== 8 ||
      monsterAtlas.proof.atlasRootCount !== 8 || monsterAtlas.proof.oldSphereCount !== 0 ||
      monsterAtlas.proof.anatomyReadable !== true || monsterAtlas.proof.silhouettesUnique !== true) {
    fail(`八怪 production factory 图鉴失败 ${JSON.stringify(monsterAtlas)}`);
  }
  if (elementCoreAtlas.productionFactory || elementCoreAtlas.proof.productionRenderer !== true ||
      !sameArray(elementCoreAtlas.proof.elementIds, contract.visualContract.elements) ||
      !sameArray(elementCoreAtlas.proof.elementShapes, Object.values(contract.visualContract.elementShapes)) ||
      !sameArray(elementCoreAtlas.proof.coreStates, contract.visualContract.coreStates) ||
      elementCoreAtlas.proof.elementGlyphCount !== 5 || elementCoreAtlas.proof.coreVariantCount !== 3 ||
      elementCoreAtlas.atlasCellPixelProof?.pass !== true ||
      elementCoreAtlas.atlasCellPixelProof?.elementDistinct !== true ||
      elementCoreAtlas.atlasCellPixelProof?.coreDistinct !== true) {
    fail(`五行+阵眼 production renderer 图鉴失败 ${JSON.stringify(elementCoreAtlas)}`);
  }
}

function recordSoftwareRendererWarning(label, webgl2) {
  if (webgl2?.ok !== true) return;
  if (/swiftshader|llvmpipe|software|microsoft basic render/i.test(`${webgl2.vendor ?? ""} ${webgl2.renderer ?? ""}`)) {
    runtimeWarnings.push(`${label}: WebGL2 使用软件渲染器 ${webgl2.renderer}`);
  }
}

function publishScreenshots() {
  if (existsSync(imageDir) || existsSync(imageStagingDir)) fail("截图正式目录/staging 必须不存在");
  mkdirSync(imageStagingDir, { recursive: true });
  for (const record of screenshotRecords) {
    const path = resolve(imageStagingDir, record.name);
    writeFileSync(path, record.buffer, { flag: "wx", mode: 0o600 });
    if (sha256(path) !== record.sha256) fail(`截图落盘哈希漂移: ${record.name}`);
  }
  const entries = readdirSync(imageStagingDir, { withFileTypes: true });
  const actualNames = entries.map((entry) => entry.name).sort();
  const expectedNames = screenshotRecords.map((record) => record.name).sort();
  if (entries.some((entry) => !entry.isFile() || entry.isSymbolicLink()) || !sameArray(actualNames, expectedNames)) {
    fail(`截图目录集合漂移: ${JSON.stringify(actualNames)}`);
  }
  renameSync(imageStagingDir, imageDir);
  evidenceImagePublished = true;
}

function rollbackPublishedEvidence() {
  if (existsSync(imageStagingDir)) rmSync(imageStagingDir, { recursive: true, force: true });
  if (evidenceImagePublished && existsSync(imageDir)) rmSync(imageDir, { recursive: true, force: true });
  evidenceImagePublished = false;
}

function mergeErrors(...groups) {
  return groups.reduce((merged, group) => ({
    console: [...merged.console, ...group.console],
    page: [...merged.page, ...group.page],
    request: [...merged.request, ...group.request],
    http: [...merged.http, ...group.http],
  }), { console: [], page: [], request: [], http: [] });
}

async function inspectTopHud(page) {
  return page.evaluate(({ maximumRatio, safeInset }) => {
    const selectors = ['.battle-ui-intel', '[data-testid="infinite-session"]'];
    const rects = selectors.map((selector, index) => {
      const node = document.querySelector(selector);
      if (!(node instanceof HTMLElement)) return { selector, missing: true };
      const rect = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      const visible = rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity) > 0;
      const centerX = rect.left + rect.width / 2;
      const contentNotClipped = node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1;
      return {
        selector,
        missing: false,
        visible,
        topBand: rect.top < innerHeight * 0.25,
        expectedHorizontalHalf: index === 0 ? centerX < innerWidth / 2 : centerX > innerWidth / 2,
        contentNotClipped,
        insideSafeArea: rect.left >= safeInset && rect.top >= safeInset &&
          rect.right <= innerWidth - safeInset && rect.bottom <= innerHeight - safeInset,
        rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height },
      };
    });
    const area = rects.reduce((sum, item) => sum + (item.rect?.width ?? 0) * (item.rect?.height ?? 0), 0);
    const areaRatio = area / (innerWidth * innerHeight);
    const overlap = rects.length === 2 && rects.every((item) => item.rect !== undefined) &&
      Math.min(rects[0].rect.right, rects[1].rect.right) > Math.max(rects[0].rect.left, rects[1].rect.left) &&
      Math.min(rects[0].rect.bottom, rects[1].rect.bottom) > Math.max(rects[0].rect.top, rects[1].rect.top);
    const textRequirements = [
      ".battle-ui-title",
      ".battle-ui-count",
      '[data-testid="infinite-mode-title"]',
      '[data-testid="infinite-depth"]',
      '[data-testid="infinite-highest"]',
    ];
    const parseRgb = (value) => {
      const match = value.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?/i);
      return match === null ? null : [Number(match[1]), Number(match[2]), Number(match[3]), match[4] === undefined ? 1 : Number(match[4])];
    };
    const luminance = (rgb) => {
      const channels = rgb.slice(0, 3).map((channel) => {
        const normalized = channel / 255;
        return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    };
    const textProofs = textRequirements.map((selector) => {
      const nodes = [...document.querySelectorAll(selector)].filter((node) => node instanceof HTMLElement);
      const items = nodes.map((node) => {
        const rect = node.getBoundingClientRect();
        const style = getComputedStyle(node);
        const panel = node.closest(".battle-ui-intel, .infinite-run-session");
        const foreground = parseRgb(style.color);
        const background = panel instanceof HTMLElement ? parseRgb(getComputedStyle(panel).backgroundColor) : null;
        const contrast = foreground !== null && background !== null
          ? (Math.max(luminance(foreground), luminance(background)) + 0.05) /
            (Math.min(luminance(foreground), luminance(background)) + 0.05)
          : 0;
        return {
          text: node.textContent?.trim() ?? "",
          visible: rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden" &&
            Number(style.opacity) > 0 && Number.parseFloat(style.fontSize) >= 8 && (foreground?.[3] ?? 0) > 0,
          contrast,
        };
      });
      return { selector, count: items.length, pass: items.length > 0 && items.every((item) => item.visible && item.text.length > 0 && item.contrast >= 2), items };
    });
    return {
      pass: rects.every((item) => !item.missing && item.visible && item.topBand && item.expectedHorizontalHalf &&
        item.insideSafeArea && item.contentNotClipped) && textProofs.every((item) => item.pass) &&
        !overlap && areaRatio <= maximumRatio,
      areaRatio,
      maximumRatio,
      safeInset,
      overlap,
      rects,
      textProofs,
    };
  }, {
    maximumRatio: manifest.browserEvidence.topPersistentPanelsMaximumViewportAreaRatio,
    safeInset: manifest.browserEvidence.hudSafeInsetPx,
  });
}

async function inspectRootExclusion(page) {
  return page.evaluate(() => {
    const shell = document.querySelectorAll('[data-testid="app-shell-root"]').length;
    const infinite = document.querySelectorAll('.infinite-run-root').length;
    const battle = document.querySelectorAll('.battle-ui-root').length;
    const canvas = document.querySelectorAll('#game-canvas').length;
    return { pass: shell === 0 && infinite === 1 && battle === 1 && canvas === 1, shell, infinite, battle, canvas };
  });
}

async function inspectWebgl2(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    if (!(canvas instanceof HTMLCanvasElement)) return { ok: false, reason: "canvas missing" };
    const gl = canvas.getContext("webgl2");
    if (gl === null) return { ok: false, reason: "webgl2 context missing" };
    const debug = gl.getExtension("WEBGL_debug_renderer_info");
    return {
      ok: true,
      vendor: String(debug ? gl.getParameter(debug.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR)),
      renderer: String(debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)),
    };
  });
}

async function inspectCanvasPixels(page) {
  const viewport = page.viewportSize();
  if (viewport === null) return { pass: false, reason: "viewport missing" };
  const hud = page.locator("#hud");
  if (await hud.count() === 0) {
    const buffer = await page.screenshot({ type: "png", animations: "disabled" });
    return decodeScreenshotPixels(page, buffer, viewport);
  }
  const previous = await hud.evaluate((node) => node.style.visibility);
  try {
    await hud.evaluate((node) => { node.style.visibility = "hidden"; });
    await waitStableFrames(page, 2);
    const buffer = await page.screenshot({ type: "png", animations: "disabled" });
    return decodeScreenshotPixels(page, buffer, viewport);
  } finally {
    await hud.evaluate((node, value) => { node.style.visibility = value; }, previous);
  }
}

async function captureScreenshot(page, name, viewport, kind, stableFrames = 2) {
  const maximumAttempts = manifest.browserEvidence.screenshotPixelIntegrity.maximumAttempts;
  let last;
  for (let attempt = 1; attempt <= maximumAttempts; attempt += 1) {
    await waitStableFrames(page, stableFrames);
    const buffer = await page.screenshot({ type: "png", animations: "disabled" });
    const pixelProof = await decodeScreenshotPixels(page, buffer, viewport);
    last = { ...pixelProof, attempt };
    if (last.pass) {
      screenshotRecords.push({
        name,
        kind,
        viewport,
        sha256: createHash("sha256").update(buffer).digest("hex"),
        pixelProof: last,
        buffer,
      });
      return;
    }
  }
  fail(`${name}: ${maximumAttempts} 次截图仍不可见 ${JSON.stringify(last)}`);
}

async function decodeScreenshotPixels(page, buffer, viewport) {
  const policy = manifest.browserEvidence.screenshotPixelIntegrity;
  return page.evaluate(async ({ base64, expected, policyValue }) => {
    const response = await fetch(`data:image/png;base64,${base64}`);
    const bitmap = await createImageBitmap(await response.blob());
    const probe = document.createElement("canvas");
    probe.width = bitmap.width;
    probe.height = bitmap.height;
    const context = probe.getContext("2d", { willReadFrequently: true });
    if (context === null) throw new Error("PNG probe 2D context missing");
    context.drawImage(bitmap, 0, 0);
    const decodedWidth = bitmap.width;
    const decodedHeight = bitmap.height;
    bitmap.close();
    const pixels = context.getImageData(0, 0, probe.width, probe.height).data;
    const background = [pixels[0], pixels[1], pixels[2]];
    let different = 0;
    let left = probe.width;
    let top = probe.height;
    let right = -1;
    let bottom = -1;
    for (let index = 0; index < pixels.length; index += 4) {
      const delta = Math.max(
        Math.abs(pixels[index] - background[0]),
        Math.abs(pixels[index + 1] - background[1]),
        Math.abs(pixels[index + 2] - background[2]),
      );
      if (delta < policyValue.channelDifferenceThreshold) continue;
      const pixel = index / 4;
      const x = pixel % probe.width;
      const y = Math.floor(pixel / probe.width);
      different += 1;
      left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y);
    }
    const total = probe.width * probe.height;
    const required = Math.max(policyValue.minimumDifferentPixelCount, Math.ceil(total * policyValue.minimumDifferentPixelRatio));
    const widthRatio = different === 0 ? 0 : (right - left + 1) / probe.width;
    const heightRatio = different === 0 ? 0 : (bottom - top + 1) / probe.height;
    return {
      pass: decodedWidth === expected.width && decodedHeight === expected.height && different >= required &&
        widthRatio >= policyValue.minimumBoundsWidthRatio && heightRatio >= policyValue.minimumBoundsHeightRatio,
      width: probe.width,
      height: probe.height,
      background,
      different,
      total,
      required,
      bounds: { left, top, right, bottom, widthRatio, heightRatio },
    };
  }, { base64: buffer.toString("base64"), expected: viewport, policyValue: policy });
}

async function inspectAtlasCellPixels(page, buffer, cells, viewport, elementInkColor) {
  const policy = manifest.browserEvidence.atlasCellPixelIntegrity;
  const elementInkPolicy = manifest.supervisorPolicy.elementGlyphComparatorPolicy;
  if (!Array.isArray(cells) || cells.length !== policy.cellCount) {
    return { pass: false, reason: "atlas cell metadata count mismatch", cells };
  }
  if (typeof elementInkColor !== "string" || !/^#[0-9a-f]{6}$/i.test(elementInkColor)) {
    return { pass: false, reason: "production element ink color missing or invalid", elementInkColor };
  }
  const elementIds = cells.filter((cell) => cell.kind === "element").map((cell) => cell.id);
  const coreIds = cells.filter((cell) => cell.kind === "core").map((cell) => cell.id);
  if (!sameArray(elementIds, contract.visualContract.elements) ||
      !sameArray(coreIds, contract.visualContract.coreStates)) {
    return { pass: false, reason: "atlas cell semantic order mismatch", elementIds, coreIds };
  }
  return page.evaluate(async ({ base64, expected, cellValues, policyValue, elementInkColorValue, elementInkPolicyValue }) => {
    const response = await fetch(`data:image/png;base64,${base64}`);
    const bitmap = await createImageBitmap(await response.blob());
    const probe = document.createElement("canvas");
    probe.width = bitmap.width;
    probe.height = bitmap.height;
    const context = probe.getContext("2d", { willReadFrequently: true });
    if (context === null) throw new Error("atlas PNG probe 2D context missing");
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    const pixels = context.getImageData(0, 0, probe.width, probe.height).data;
    const background = [pixels[0], pixels[1], pixels[2]];
    const elementInk = [
      Number.parseInt(elementInkColorValue.slice(1, 3), 16),
      Number.parseInt(elementInkColorValue.slice(3, 5), 16),
      Number.parseInt(elementInkColorValue.slice(5, 7), 16),
    ];
    const samples = cellValues.map((cell) => {
      const rawLeft = Math.max(0, Math.round(cell.rect.left));
      const rawTop = Math.max(0, Math.round(cell.rect.top));
      const rawRight = Math.min(probe.width, Math.round(cell.rect.right));
      const rawBottom = Math.min(probe.height, Math.round(cell.rect.bottom));
      const insetX = Math.floor((rawRight - rawLeft) * policyValue.cellInsetRatio);
      const insetY = Math.floor((rawBottom - rawTop) * policyValue.cellInsetRatio);
      const left = rawLeft + insetX;
      const top = rawTop + insetY;
      const right = rawRight - insetX;
      const bottom = rawBottom - insetY;
      const width = Math.max(0, right - left);
      const height = Math.max(0, bottom - top);
      const foreground = new Uint8Array(width * height);
      const inkForeground = new Uint8Array(width * height);
      const rgb = new Uint8Array(width * height * 3);
      let different = 0;
      let inkDifferent = 0;
      let hash = 2166136261;
      let maskHash = 2166136261;
      let inkMaskHash = 2166136261;
      for (let y = top; y < bottom; y += 1) {
        for (let x = left; x < right; x += 1) {
          const index = (y * probe.width + x) * 4;
          const local = (y - top) * width + (x - left);
          const red = pixels[index];
          const green = pixels[index + 1];
          const blue = pixels[index + 2];
          const delta = Math.max(
            Math.abs(red - background[0]),
            Math.abs(green - background[1]),
            Math.abs(blue - background[2]),
          );
          const visible = delta >= policyValue.channelDifferenceThreshold ? 1 : 0;
          const inkVisible = cell.kind === "element" && Math.max(
            Math.abs(red - elementInk[0]),
            Math.abs(green - elementInk[1]),
            Math.abs(blue - elementInk[2]),
          ) <= elementInkPolicyValue.maximumPerChannelDistance ? 1 : 0;
          foreground[local] = visible;
          inkForeground[local] = inkVisible;
          rgb[local * 3] = red;
          rgb[local * 3 + 1] = green;
          rgb[local * 3 + 2] = blue;
          if (visible === 1) different += 1;
          if (inkVisible === 1) inkDifferent += 1;
          hash ^= red; hash = Math.imul(hash, 16777619);
          hash ^= green; hash = Math.imul(hash, 16777619);
          hash ^= blue; hash = Math.imul(hash, 16777619);
          maskHash ^= visible; maskHash = Math.imul(maskHash, 16777619);
          inkMaskHash ^= inkVisible; inkMaskHash = Math.imul(inkMaskHash, 16777619);
        }
      }
      const total = width * height;
      const required = Math.max(
        policyValue.minimumDifferentPixelCountPerCell,
        Math.ceil(total * policyValue.minimumDifferentPixelRatioPerCell),
      );
      return {
        kind: cell.kind,
        id: cell.id,
        rect: { left, top, right, bottom },
        total,
        different,
        inkDifferent,
        required,
        hash: (hash >>> 0).toString(16).padStart(8, "0"),
        maskHash: (maskHash >>> 0).toString(16).padStart(8, "0"),
        inkMaskHash: (inkMaskHash >>> 0).toString(16).padStart(8, "0"),
        pass: total > 0 && different >= required,
        inkPass: cell.kind !== "element" || inkDifferent >= required,
        width,
        height,
        foreground,
        inkForeground,
        rgb,
      };
    });
    const compareGroup = (group, comparison) => {
      const pairs = [];
      for (let leftIndex = 0; leftIndex < group.length; leftIndex += 1) {
        for (let rightIndex = leftIndex + 1; rightIndex < group.length; rightIndex += 1) {
          const left = group[leftIndex];
          const right = group[rightIndex];
          if (left.width !== right.width || left.height !== right.height) {
            pairs.push({ left: left.id, right: right.id, pass: false, reason: "cell dimensions differ" });
            continue;
          }
          let foregroundUnion = 0;
          let changed = 0;
          const leftMask = comparison === "ink-mask" ? left.inkForeground : left.foreground;
          const rightMask = comparison === "ink-mask" ? right.inkForeground : right.foreground;
          for (let index = 0; index < leftMask.length; index += 1) {
            const union = leftMask[index] === 1 || rightMask[index] === 1;
            if (union) foregroundUnion += 1;
            if (comparison === "mask" || comparison === "ink-mask") {
              if (leftMask[index] !== rightMask[index]) changed += 1;
            } else if (union) {
              const rgbIndex = index * 3;
              const delta = Math.max(
                Math.abs(left.rgb[rgbIndex] - right.rgb[rgbIndex]),
                Math.abs(left.rgb[rgbIndex + 1] - right.rgb[rgbIndex + 1]),
                Math.abs(left.rgb[rgbIndex + 2] - right.rgb[rgbIndex + 2]),
              );
              if (delta >= policyValue.pairwiseChannelDifferenceThreshold) changed += 1;
            }
          }
          const required = Math.max(
            policyValue.minimumPairwiseChangedPixelCount,
            Math.ceil(foregroundUnion * policyValue.minimumPairwiseChangedRatio),
          );
          pairs.push({ left: left.id, right: right.id, comparison, foregroundUnion, changed, required, pass: changed >= required });
        }
      }
      return pairs;
    };
    const element = samples.filter((cell) => cell.kind === "element");
    const core = samples.filter((cell) => cell.kind === "core");
    const elementPairs = compareGroup(element, "ink-mask");
    const corePairs = compareGroup(core, "rgb");
    const elementDistinct = element.length === policyValue.elementCellCount && elementPairs.length === 10 && elementPairs.every((pair) => pair.pass);
    const coreDistinct = core.length === policyValue.coreCellCount && corePairs.length === 3 && corePairs.every((pair) => pair.pass);
    const proofs = samples.map(({ foreground: _foreground, inkForeground: _inkForeground, rgb: _rgb, ...cell }) => cell);
    return {
      pass: probe.width === expected.width && probe.height === expected.height &&
        proofs.length === policyValue.cellCount && proofs.every((cell) => cell.pass && cell.inkPass) &&
        elementDistinct && coreDistinct,
      width: probe.width,
      height: probe.height,
      background,
      elementInkColor: elementInkColorValue,
      elementInk,
      elementInkMaximumPerChannelDistance: elementInkPolicyValue.maximumPerChannelDistance,
      elementDistinct,
      coreDistinct,
      cells: proofs,
      pairwise: { element: elementPairs, core: corePairs },
    };
  }, {
    base64: buffer.toString("base64"),
    expected: viewport,
    cellValues: cells,
    policyValue: policy,
    elementInkColorValue: elementInkColor,
    elementInkPolicyValue: elementInkPolicy,
  });
}

async function activate(page, selector, touch) {
  const locator = page.locator(selector).first();
  await locator.waitFor({ state: "visible", timeout: 10_000 });
  const box = await locator.boundingBox();
  if (box === null) fail(`${selector}: 无 bounding box`);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const centerHit = await page.evaluate(({ selectorValue, xValue, yValue }) => {
    const targetNode = document.querySelector(selectorValue);
    const hit = document.elementFromPoint(xValue, yValue);
    return targetNode instanceof HTMLElement && hit !== null && (hit === targetNode || targetNode.contains(hit));
  }, { selectorValue: selector, xValue: x, yValue: y });
  if (!centerHit) fail(`${selector}: 中心不可命中`);
  if (touch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

function collectErrors(page) {
  const errors = { console: [], page: [], request: [], http: [] };
  page.on("console", (message) => { if (message.type() === "error") errors.console.push(message.text()); });
  page.on("pageerror", (error) => errors.page.push(error.message));
  page.on("requestfailed", (request) => errors.request.push(`${request.method()} ${request.url()}`));
  page.on("response", (response) => { if (response.status() >= 400) errors.http.push(`${response.status()} ${response.url()}`); });
  return errors;
}

function assertNoBrowserErrors(label, errors) {
  if (errors.console.length + errors.page.length + errors.request.length + errors.http.length > 0) {
    fail(`${label}: 浏览器错误 ${JSON.stringify(errors)}`);
  }
}

function writeSupervisorHarness() {
  writeFileSync(resolve(candidate, "battle-visual-mvp-01-evidence.html"), [
    "<!doctype html>",
    '<html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
    "<title>BATTLE-VISUAL-MVP-01 Supervisor Evidence</title>",
    "<style>html,body,canvas{width:100%;height:100%;margin:0;overflow:hidden;display:block}</style>",
    '</head><body><canvas id="proof"></canvas><script type="module" src="/battle-visual-mvp-01-evidence.ts"></script></body></html>',
  ].join(""));
  writeFileSync(resolve(candidate, "battle-visual-mvp-01-evidence.ts"), harnessSource());
  writeFileSync(resolve(candidate, ".battle-visual-mvp-01-evidence.vite.config.mjs"), [
    'import { resolve } from "node:path";',
    'import { defineConfig, mergeConfig } from "vite";',
    'import baseConfig from "./vite.config.ts";',
    "export default defineConfig((env) => {",
    '  const base = typeof baseConfig === "function" ? baseConfig(env) : baseConfig;',
    "  return mergeConfig(base, {",
    "    plugins: [{ name: 'battle-visual-supervisor-injection', transformIndexHtml: { order: 'pre', handler(html, ctx) { return ctx.path === '/battle-visual-mvp-01-evidence.html' ? [{ tag: 'link', attrs: { rel: 'icon', href: 'data:,' }, injectTo: 'head' }] : [{ tag: 'script', attrs: { type: 'module', src: '/battle-visual-mvp-01-observer.ts' }, injectTo: 'body-prepend' }, { tag: 'link', attrs: { rel: 'icon', href: 'data:,' }, injectTo: 'head' }]; } } }],",
    "    build: { rollupOptions: { input: { main: resolve(process.cwd(), 'index.html'), visualEvidence: resolve(process.cwd(), 'battle-visual-mvp-01-evidence.html') } } },",
    "  });",
    "});",
  ].join("\n"));
}

function writeSupervisorMainProbe() {
  const path = resolve(candidate, "battle-visual-mvp-01-observer.ts");
  writeFileSync(path, supervisorObserverSource());
  supervisorObserverSha256 = sha256(path);
}

function supervisorObserverSource() {
  return String.raw`
import { EngineStore, Matrix, Vector3 } from "@babylonjs/core";
import { loadGameConfig } from "/src/config/index.ts";
import { generateMap } from "/src/game/battle/map/MapGenerator.ts";

const margin = ${manifest.browserEvidence.battlefieldEdgeMarginPx};
const seed = Number(new URLSearchParams(location.search).get("seed"));
if (!Number.isSafeInteger(seed)) throw new Error("supervisor observer requires integer seed");
const expectedMap = generateMap({ config: loadGameConfig(), seed });
const expectedNames = [
  "paper",
  "core",
  "core-ink",
  ...expectedMap.routes.map((_, index) => "route-" + index),
  ...expectedMap.openSlots.map((slot) => "slot-" + slot.slotTypeId),
];
let settled = false;
const observe = () => {
  const scene = EngineStore.LastCreatedScene;
  if (scene !== null && scene !== undefined && !scene.isDisposed) {
    const canvas = scene.getEngine().getRenderingCanvas();
    const camera = scene.activeCamera;
    const required = expectedNames.map((name) => scene.getNodeByName(name));
    const missingRequired = expectedNames.filter((_, index) => required[index] === null);
    const monsterRoots = scene.rootNodes.filter((node) => /^monster-\d+$/.test(node.name));
    const effects = scene.meshes.filter((mesh) => /^combat-effect-/.test(mesh.name)).map((mesh) => ({
      name: mesh.name,
      effectInstanceId: mesh.metadata?.effectInstanceId ?? null,
      effectKind: mesh.metadata?.effectKind ?? null,
      visible: mesh.isEnabled() && mesh.isVisible && mesh.visibility > 0,
    }));
    const core = scene.getNodeByName("core");
    const width = scene.getEngine().getRenderWidth();
    const height = scene.getEngine().getRenderHeight();
    let framing = { complete: false, projectedBoundsSignature: null, reason: "camera/canvas missing" };
    if (camera !== null && canvas !== null && missingRequired.length === 0) {
      const viewport = camera.viewport.toGlobal(width, height);
      const projectedByMesh = required.map((node, nodeIndex) => {
        const meshes = [node, ...node.getDescendants()].filter((candidate) =>
          typeof candidate.getBoundingInfo === "function");
        return {
          name: expectedNames[nodeIndex],
          points: meshes.flatMap((mesh) => {
            mesh.computeWorldMatrix(true);
            return mesh.getBoundingInfo().boundingBox.vectorsWorld.map((point) =>
              Vector3.Project(point, Matrix.Identity(), scene.getTransformMatrix(), viewport));
          }),
        };
      });
      const points = projectedByMesh.flatMap((entry) => entry.points);
      const rounded = projectedByMesh.map((entry) => ({
        name: entry.name,
        points: entry.points.map((point) => [Math.round(point.x * 1000) / 1000, Math.round(point.y * 1000) / 1000, Math.round(point.z * 1000) / 1000]),
      })).sort((left, right) => left.name.localeCompare(right.name));
      framing = {
        complete: projectedByMesh.every((entry) => entry.points.length > 0) &&
          points.every((point) => point.x >= margin && point.x <= width - margin && point.y >= margin && point.y <= height - margin && point.z >= 0 && point.z <= 1),
        projectedBoundsSignature: JSON.stringify({ bounds: rounded, cameraRadius: "radius" in camera ? Math.round(camera.radius * 1000) / 1000 : null }),
        requiredNames: expectedNames,
        missingRequired,
        expectedTemplateId: expectedMap.templateId,
        renderWidth: width,
        renderHeight: height,
      };
    }
    settled = document.querySelector(".infinite-run-status")?.textContent?.includes("战斗进行中") === false &&
      document.querySelector(".battle-ui-root") !== null;
    globalThis.__BATTLE_VISUAL_SUPERVISOR_PROBE__ = {
      source: "supervisor-owned-read-only-observer",
      monsters: monsterRoots.map((node) => {
        const meshes = node.getChildMeshes();
        return {
          name: node.name,
          monsterId: node.metadata?.monsterId ?? null,
          visualProfileId: node.metadata?.visualProfileId ?? null,
          element: node.metadata?.element ?? null,
          visible: node.isEnabled() && meshes.some((mesh) => mesh.isEnabled() && mesh.isVisible && mesh.visibility > 0),
        };
      }),
      effects,
      core: core === null ? null : {
        name: core.name,
        coreState: core.metadata?.coreState ?? null,
        coreHpRatio: core.metadata?.coreHpRatio ?? null,
        critical: core.metadata?.coreState === "critical" && typeof core.metadata?.coreHpRatio === "number" && core.metadata.coreHpRatio <= 0.25,
      },
      framing,
      settled,
    };
  }
  requestAnimationFrame(observe);
};
requestAnimationFrame(observe);
`;
}

function harnessSource() {
  return String.raw`
import { Engine, Scene, ArcRotateCamera, HemisphericLight, Matrix, Vector3, Color4, Viewport } from "@babylonjs/core";
import { loadGameConfig } from "/src/config/index.ts";
import { MONSTER_INK_PROFILE_IDS, createMonsterInkView } from "/src/render/monsterInkView.ts";
import { createBattleScene } from "/src/render/battleScene.ts";
import { elementGlyphShape } from "/src/render/elementGlyphs.ts";
import { updateGuardianCoreState } from "/src/render/inkBattlefield.ts";
import { generateMap } from "/src/game/battle/map/MapGenerator.ts";

const params = new URLSearchParams(location.search);
const mode = params.get("mode");
const seed = Number(params.get("seed"));
if (!Number.isInteger(seed) || !["monster-atlas", "element-core-atlas", "framing"].includes(mode)) throw new Error("valid mode and seed required");
const canvas = document.querySelector("#proof");
if (!(canvas instanceof HTMLCanvasElement)) throw new Error("canvas missing");
const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
const config = loadGameConfig();
const atlasLayout = ${JSON.stringify(ELEMENT_CORE_ATLAS_LAYOUT)};
let scene;
let renderScenes = [];
let factoryCallCount = 0;
let monsterIds = [];
let atlasRoots = [];
let oldSphereCount = 0;
let anatomyReadable = false;
let silhouettesUnique = false;
let elementIds = [];
let elementShapes = [];
let coreStates = [];
let elementGlyphCount = 0;
let coreVariantCount = 0;
let atlasCells = [];

if (mode === "monster-atlas") {
  scene = new Scene(engine);
  renderScenes = [scene];
  scene.clearColor = Color4.FromHexString(config.visual.palette.surface.paper + "FF");
  const camera = new ArcRotateCamera("camera", Math.PI / 2, Math.PI / 3, 21, Vector3.Zero(), scene);
  camera.setTarget(Vector3.Zero());
  new HemisphericLight("light", new Vector3(0, 1, 0), scene);
  const all = config.monsters.monsters.filter((monster) => MONSTER_INK_PROFILE_IDS.includes(monster.id));
  monsterIds = all.map((monster) => monster.id);
  const columns = innerWidth < innerHeight ? 2 : 4;
  const spacingX = innerWidth < innerHeight ? 5.5 : 6;
  const spacingZ = innerWidth < innerHeight ? 5 : 6;
  all.forEach((monster, index) => {
    const element = monster.defaultElements[index % monster.defaultElements.length];
    const view = {
      entityId: index + 1,
      monsterId: monster.id,
      element,
      hp: 100,
      maxHp: 100,
      shield: monster.id === "shield_yao" || monster.id === "elite_yaojiang" || monster.id === "chapter_boss" ? 50 : 0,
      maxShield: 50,
      routeIndex: 0,
      remainingDistanceUnits: 500,
      position: { x: 0, y: 0 },
    };
    const handle = createMonsterInkView(scene, config, view);
    factoryCallCount += 1;
    const root = handle.root ?? scene.getNodeByName("monster-" + view.entityId);
    if (root === null || root === undefined) throw new Error("production factory did not expose monster root");
    atlasRoots.push(root);
    root.position.x = (index % columns - (columns - 1) / 2) * spacingX;
    root.position.z = (Math.floor(index / columns) - (Math.ceil(all.length / columns) - 1) / 2) * spacingZ;
  });
  oldSphereCount = atlasRoots.filter((root) => /sphere/i.test(root.getClassName?.() ?? "") && root.getChildMeshes().length === 0).length;
  anatomyReadable = atlasRoots.length === 8 && atlasRoots.every((root) =>
    root.metadata?.anatomy?.head === true && Number.isInteger(root.metadata?.anatomy?.eyeCount) &&
    root.metadata.anatomy.eyeCount >= 1 && Number.isInteger(root.metadata?.anatomy?.limbCount) &&
    root.metadata.anatomy.limbCount >= 2 && root.getChildMeshes().length >= 3);
  silhouettesUnique = atlasRoots.length === 8 &&
    new Set(atlasRoots.map((root) => root.metadata?.silhouette)).size === 8 &&
    atlasRoots.every((root) => typeof root.metadata?.silhouette === "string" && root.metadata.silhouette.length > 0);
} else if (mode === "element-core-atlas") {
  elementIds = ["metal", "wood", "water", "fire", "earth"];
  elementShapes = elementIds.map((element) => elementGlyphShape(element));
  const stateRatios = [["healthy", 1], ["damaged", 0.5], ["critical", 0.15]];
  const definitions = [
    ...elementIds.map((id, index) => ({ kind: "element", id, index })),
    ...stateRatios.map(([id, ratio], offset) => ({ kind: "core", id, ratio, index: elementIds.length + offset })),
  ];
  const producedCells = definitions.map((definition) => {
    const lockedCell = atlasLayout[definition.index];
    if (lockedCell?.kind !== definition.kind || lockedCell?.id !== definition.id) {
      throw new Error("supervisor atlas layout semantic mismatch");
    }
    const map = generateMap({ config, seed });
    let activeMap = map;
    if (definition.kind === "element") {
      const sourceSlot = map.openSlots[0];
      if (sourceSlot === undefined) throw new Error("production map has no open slot for element atlas");
      activeMap = { ...map, openSlots: [{ ...sourceSlot, element: definition.id }] };
    }
    const cellScene = createBattleScene(engine, { config, map: activeMap });
    cellScene.autoClear = false;
    cellScene.autoClearDepthAndStencil = false;
    const keepRoots = [];
    let semantic;
    if (definition.kind === "element") {
      const slot = activeMap.openSlots[0];
      const glyph = cellScene.getNodeByName("slot-" + slot.slotTypeId);
      if (glyph === null) throw new Error("production element glyph root missing");
      const expectedShape = elementGlyphShape(definition.id);
      if (glyph.metadata?.element !== definition.id || glyph.metadata?.elementGlyphShape !== expectedShape) {
        throw new Error("production element glyph metadata mismatch");
      }
      keepRoots.push(...[...cellScene.transformNodes, ...cellScene.meshes].filter((node) =>
        node === glyph || node.isDescendantOf(glyph) || node.name.startsWith(glyph.name + "-")));
      semantic = { shape: expectedShape };
    } else {
      const actualState = updateGuardianCoreState(cellScene, definition.ratio * 100, 100);
      const core = cellScene.getNodeByName("core");
      const ink = cellScene.getNodeByName("core-ink");
      if (core === null || ink === null || actualState !== definition.id ||
          core.metadata?.coreState !== definition.id || ink.metadata?.coreState !== definition.id) {
        throw new Error("production core renderer state mismatch");
      }
      keepRoots.push(...[...cellScene.transformNodes, ...cellScene.meshes].filter((node) =>
        node === core || node === ink || node.isDescendantOf(core) || node.isDescendantOf(ink) || node.name.startsWith("core-")));
      semantic = { state: actualState, ratio: definition.ratio };
    }
    const cell = configureAtlasCell(cellScene, keepRoots, definition.index);
    renderScenes.push(cellScene);
    return { kind: definition.kind, id: definition.id, normalizedRect: cell.normalizedRect, ...semantic };
  });
  scene = renderScenes[0];
  elementGlyphCount = producedCells.filter((cell) => cell.kind === "element" && typeof cell.shape === "string").length;
  coreStates = producedCells.filter((cell) => cell.kind === "core").map((cell) => cell.state);
  coreVariantCount = coreStates.length;
  atlasCells = producedCells;
  if (elementGlyphCount !== 5 || new Set(elementShapes).size !== 5 || coreVariantCount !== 3) {
    throw new Error("production element/core atlas incomplete");
  }
} else {
  const map = generateMap({ config, seed });
  scene = createBattleScene(engine, { config, map });
  renderScenes = [scene];
  scene.metadata = { ...(scene.metadata ?? {}), mapTemplateId: map.templateId };
}

let renderSerial = 0;
addEventListener("resize", () => engine.resize(true));
engine.resize(true);
await Promise.all(renderScenes.map((activeScene) => activeScene.whenReadyAsync()));
engine.runRenderLoop(() => {
  if (mode === "element-core-atlas") {
    engine.clear(Color4.FromHexString(config.visual.palette.surface.paper + "FF"), true, true, true);
    for (const activeScene of renderScenes) activeScene.render(false);
  } else {
    scene.render();
  }
  renderSerial += 1;
  const framing = mode === "framing" ? projectFraming(scene, engine, config, seed) : null;
  const resolvedAtlasCells = atlasCells.map((cell) => ({
    ...cell,
    rect: {
      left: cell.normalizedRect.x * engine.getRenderWidth(),
      top: (1 - cell.normalizedRect.y - cell.normalizedRect.height) * engine.getRenderHeight(),
      right: (cell.normalizedRect.x + cell.normalizedRect.width) * engine.getRenderWidth(),
      bottom: (1 - cell.normalizedRect.y) * engine.getRenderHeight(),
    },
  }));
  globalThis.__BATTLE_VISUAL_MVP_01_PROOF__ = {
    ready: renderSerial >= 3,
    renderSerial,
    mode,
    actualGameplay: false,
    productionRenderer: mode === "element-core-atlas",
    productionFactory: mode === "monster-atlas",
    factoryCallCount,
    monsterIds,
    atlasRootCount: atlasRoots.length,
    oldSphereCount,
    anatomyReadable,
    silhouettesUnique,
    elementIds,
    elementShapes,
    elementInkColor: config.visual.scene.inkBattlefield.colors.ink,
    coreStates,
    elementGlyphCount,
    coreVariantCount,
    atlasCells: resolvedAtlasCells,
    wavesModifiedForEvidence: false,
    ...(framing ?? {}),
  };
});

function configureAtlasCell(activeScene, keepRoots, index) {
  const expectedCell = atlasLayout[index];
  if (expectedCell === undefined) throw new Error("atlas layout index missing");
  const normalizedRect = {
    x: expectedCell.x,
    y: expectedCell.y,
    width: expectedCell.width,
    height: expectedCell.height,
  };
  const keep = new Set(keepRoots.flatMap((root) => [root, ...root.getDescendants()]));
  for (const mesh of activeScene.meshes) mesh.setEnabled(keep.has(mesh));
  const meshes = [...keep].filter((node) => typeof node.getBoundingInfo === "function");
  if (meshes.length === 0) throw new Error("atlas cell has no production mesh");
  const points = meshes.flatMap((mesh) => {
    mesh.computeWorldMatrix(true);
    return mesh.getBoundingInfo().boundingBox.vectorsWorld;
  });
  const minimum = new Vector3(
    Math.min(...points.map((point) => point.x)),
    Math.min(...points.map((point) => point.y)),
    Math.min(...points.map((point) => point.z)),
  );
  const maximum = new Vector3(
    Math.max(...points.map((point) => point.x)),
    Math.max(...points.map((point) => point.y)),
    Math.max(...points.map((point) => point.z)),
  );
  const center = minimum.add(maximum).scale(0.5);
  const extent = Math.max(maximum.x - minimum.x, maximum.y - minimum.y, maximum.z - minimum.z, 1);
  const sourceCamera = activeScene.activeCamera;
  if (sourceCamera === null) throw new Error("atlas cell camera missing");
  const camera = new ArcRotateCamera(
    "atlas-camera-" + index,
    "alpha" in sourceCamera ? sourceCamera.alpha : config.visual.scene.camera.alphaDeg * Math.PI / 180,
    "beta" in sourceCamera ? sourceCamera.beta : config.visual.scene.camera.betaDeg * Math.PI / 180,
    Math.max(3.5, extent * 2.8),
    center,
    activeScene,
  );
  camera.fov = sourceCamera.fov;
  camera.viewport = new Viewport(normalizedRect.x, normalizedRect.y, normalizedRect.width, normalizedRect.height);
  camera.setTarget(center);
  camera.detachControl();
  activeScene.activeCamera = camera;
  return { normalizedRect };
}

function projectFraming(activeScene, activeEngine, activeConfig, activeSeed) {
  const activeMap = generateMap({ config: activeConfig, seed: activeSeed });
  const camera = activeScene.activeCamera;
  if (camera === null) throw new Error("active camera missing");
  const width = activeEngine.getRenderWidth();
  const height = activeEngine.getRenderHeight();
  const viewport = camera.viewport.toGlobal(width, height);
  const requiredNames = [
    "paper",
    "core",
    "core-ink",
    ...activeMap.routes.map((_, index) => "route-" + index),
    ...activeMap.openSlots.map((slot) => "slot-" + slot.slotTypeId),
  ];
  const nodes = requiredNames.map((name) => activeScene.getNodeByName(name));
  const missingRequired = requiredNames.filter((_, index) => nodes[index] === null);
  const projectedByNode = nodes.map((node, nodeIndex) => {
    const meshes = node === null ? [] : [node, ...node.getDescendants()].filter((candidate) =>
      typeof candidate.getBoundingInfo === "function");
    return {
      name: requiredNames[nodeIndex],
      points: meshes.flatMap((mesh) => {
        mesh.computeWorldMatrix(true);
        return mesh.getBoundingInfo().boundingBox.vectorsWorld.map((point) =>
          Vector3.Project(point, Matrix.Identity(), activeScene.getTransformMatrix(), viewport));
      }),
    };
  });
  const projected = projectedByNode.flatMap((entry) => entry.points);
  const rounded = projectedByNode.map((entry) => ({
    name: entry.name,
    points: entry.points.map((point) => [
      Math.round(point.x * 1000) / 1000,
      Math.round(point.y * 1000) / 1000,
      Math.round(point.z * 1000) / 1000,
    ]),
  })).sort((left, right) => left.name.localeCompare(right.name));
  const margin = ${manifest.browserEvidence.battlefieldEdgeMarginPx};
  const complete = missingRequired.length === 0 && projectedByNode.every((entry) => entry.points.length > 0) && projected.every((point) =>
    point.x >= margin && point.x <= width - margin && point.y >= margin && point.y <= height - margin && point.z >= 0 && point.z <= 1);
  return {
    templateId: activeMap.templateId,
    complete,
    missingRequired,
    projectedPointCount: projected.length,
    projectedBoundsSignature: JSON.stringify({
      bounds: rounded,
      cameraRadius: "radius" in camera ? Math.round(camera.radius * 1000) / 1000 : null,
    }),
    requiredNames,
    renderWidth: width,
    renderHeight: height,
  };
}
`;
}

async function waitStableFrames(page, count) {
  await page.evaluate(async (frameCount) => {
    for (let index = 0; index < frameCount; index += 1) {
      await new Promise((resolvePromise) => requestAnimationFrame(() => resolvePromise()));
    }
    const canvas = document.querySelector("canvas");
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error("canvas missing");
    const gl = canvas.getContext("webgl2");
    if (gl === null) throw new Error("WebGL2 missing");
    gl.finish();
  }, count);
}

async function waitForServer(url) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (serverCloseResult !== undefined) fail(`preview 提前关闭 ${JSON.stringify(serverCloseResult)}:\n${serverOutput}`);
    try { const response = await fetch(url); if (response.ok) return; } catch { /* bounded retry */ }
    await delay(250);
  }
  fail(`preview 未就绪:\n${serverOutput}`);
}

async function findAvailablePort() {
  return new Promise((resolvePromise, rejectPromise) => {
    const probe = createServer();
    probe.once("error", rejectPromise);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      if (address === null || typeof address === "string") return rejectPromise(new Error("无法分配 preview port"));
      probe.close((error) => error === undefined ? resolvePromise(address.port) : rejectPromise(error));
    });
  });
}

function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    process.env.GOOGLE_CHROME_BIN,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].filter(Boolean);
  for (const path of candidates) { try { if (statSync(path).isFile()) return path; } catch { /* continue */ } }
  fail("未找到 Chrome/Chromium；设置 CHROME_BIN");
}

async function finalizeSuccessfulRun() {
  await stopPreviewServer();
  assertCandidateUnchanged();
  if (worktreeAdded) {
    const result = spawnSync("git", ["worktree", "remove", "--force", candidate], {
      cwd: target,
      encoding: "utf8",
      env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
    });
    if (result.status !== 0) fail(`candidate 清理失败: ${result.stderr}`);
    worktreeAdded = false;
  }
  rmSync(temporaryRoot, { recursive: true, force: true });
  if (existsSync(temporaryRoot)) fail("temporary root 未清理");
  finalized = true;
}

function assertCandidateUnchanged() {
  if (!worktreeAdded) return;
  if (gitText(candidate, ["rev-parse", "HEAD"]) !== engineerCommit ||
      gitText(candidate, ["rev-parse", "HEAD^{tree}"]) !== engineerTree) fail("browser candidate HEAD/tree 被改写");
  const allowedEphemeral = new Set([
    "battle-visual-mvp-01-evidence.html",
    "battle-visual-mvp-01-evidence.ts",
    "battle-visual-mvp-01-observer.ts",
    ".battle-visual-mvp-01-evidence.vite.config.mjs",
  ]);
  const status = gitText(candidate, ["status", "--porcelain=v1", "--untracked-files=all"], true);
  const unexpected = status.split("\n").filter(Boolean).filter((line) => !allowedEphemeral.has(line.slice(3)));
  if (unexpected.length > 0) fail(`browser candidate 产生非 harness 污染:\n${unexpected.join("\n")}`);
}

function finalizeFailedRun() {
  if (finalized) return;
  if (failedFinalizationPromise !== undefined) return failedFinalizationPromise;
  failedFinalizationPromise = finalizeFailedRunOnce();
  return failedFinalizationPromise;
}

async function finalizeFailedRunOnce() {
  rollbackPublishedEvidence();
  try { await stopPreviewServer(); }
  catch {
    if (server !== undefined && serverCloseResult === undefined) server.kill("SIGKILL");
    if (serverClosePromise !== undefined) await Promise.race([serverClosePromise, delay(5_000)]);
  }
  if (worktreeAdded) {
    const result = spawnSync("git", ["worktree", "remove", "--force", candidate], {
      cwd: target,
      encoding: "utf8",
      env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
    });
    if (result.status === 0) worktreeAdded = false;
  }
  if (existsSync(temporaryRoot)) rmSync(temporaryRoot, { recursive: true, force: true });
  finalized = !worktreeAdded && !existsSync(temporaryRoot) && (server === undefined || serverCloseResult !== undefined);
}

async function terminate(signal, exitCode) {
  if (terminationStarted) return;
  terminationStarted = true;
  const activeBrowser = browser;
  browser = undefined;
  if (activeBrowser !== undefined) {
    try { await activeBrowser.close(); } catch { /* cleanup continues in strict order */ }
  }
  await finalizeFailedRun();
  if (!finalized) console.error(`✗ FAIL · ${signal} cleanup incomplete; exit handler will retry`);
  process.exit(exitCode);
}

async function stopPreviewServer() {
  if (server === undefined || serverClosePromise === undefined) return;
  if (serverCloseResult === undefined) server.kill("SIGTERM");
  let closed = await Promise.race([serverClosePromise.then(() => true), delay(5_000).then(() => false)]);
  if (!closed) {
    server.kill("SIGKILL");
    closed = await Promise.race([serverClosePromise.then(() => true), delay(5_000).then(() => false)]);
  }
  if (!closed || serverCloseResult === undefined) fail("preview 无法关闭");
}

function cleanupSync() {
  if (finalized) return;
  rollbackPublishedEvidence();
  if (server !== undefined && serverCloseResult === undefined) server.kill("SIGTERM");
  if (worktreeAdded) spawnSync("git", ["worktree", "remove", "--force", candidate], { cwd: target, stdio: "ignore" });
  if (existsSync(temporaryRoot)) rmSync(temporaryRoot, { recursive: true, force: true });
}

function run(command, commandArgs, cwd) {
  const result = spawnSync(command, commandArgs, {
    cwd,
    encoding: "utf8",
    shell: false,
    maxBuffer: 128 * 1024 * 1024,
    env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) fail(`${command} ${commandArgs.join(" ")} exited ${result.status ?? 1}`);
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
function sameArray(left, right) { return JSON.stringify(left) === JSON.stringify(right); }
function delay(ms) { return new Promise((resolvePromise) => setTimeout(resolvePromise, ms)); }
function fail(message) { throw new Error(`✗ FAIL · ${message}`); }
