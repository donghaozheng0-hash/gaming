#!/usr/bin/env node
/** MAP-RUNTIME-FOUNDATION-01 浏览器运行链证据。最高只生成 MOBILE_BROWSER_PREVALIDATED。 */
import { createHash } from "node:crypto";
import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TASK_ID = "MAP-RUNTIME-FOUNDATION-01";
const PORT = 4183;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const PROBE_KEY = "__MAP_RUNTIME_FOUNDATION_SUPERVISOR_PROBE__";
const EXPECTED_SCREENSHOTS = [
  "actual-desktop-seed-1.png",
  "actual-portrait-seed-1.png",
  "actual-portrait-seed-2.png",
  "actual-portrait-seed-8.png",
  "actual-landscape-seed-1.png",
  "actual-portrait-restored-seed-1.png",
];
const supervisorRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = resolve(supervisorRoot, `acceptance/iterations/${TASK_ID}/manifest.json`);
const contractPath = resolve(supervisorRoot, `acceptance/iterations/${TASK_ID}/contract.json`);
const manifest = readJson(manifestPath);
const contract = readJson(contractPath);
const args = parseArgs(process.argv.slice(2));
if (args.target === undefined) failNow("用法: map-runtime-foundation-01-browser-evidence.mjs --target <engineer-worktree>");
verifyLockedPackageShape();

const target = resolve(args.target);
const engineerCommit = gitText(target, ["rev-parse", "HEAD"]);
const engineerTree = gitText(target, ["rev-parse", "HEAD^{tree}"]);
const supervisorCommit = gitText(supervisorRoot, ["rev-parse", "HEAD"]);
const supervisorTree = gitText(supervisorRoot, ["rev-parse", "HEAD^{tree}"]);
const engineerGatePath = resolve(supervisorRoot, "reports/map-runtime-foundation-01", engineerCommit, "engineer-gate.json");
const reportDir = resolve(supervisorRoot, "reports/map-runtime-foundation-01", engineerCommit);
const reportPath = resolve(reportDir, "browser-evidence.json");
const imageDir = resolve(reportDir, "browser");
const runLockPath = resolve(reportDir, "browser-evidence.lock");
if (existsSync(reportPath)) failNow(`最终浏览器报告已存在，拒绝覆盖: ${reportPath}`);
if (existsSync(imageDir)) failNow(`浏览器证据目录已存在，拒绝覆盖: ${imageDir}`);
if (!existsSync(engineerGatePath)) failNow(`缺少可信工程报告: ${engineerGatePath}`);
const lockedHashes = Object.freeze({
  contract: sha256(contractPath),
  manifest: sha256(manifestPath),
  engineerGate: sha256(engineerGatePath),
});
verifyEngineerGate();

const temporaryRoot = realpathSync(mkdtempSync(resolve(tmpdir(), "futa-map-runtime-foundation-01-browser-")));
const candidate = resolve(temporaryRoot, "candidate");
const buildDir = resolve(temporaryRoot, "dist");
const viteConfigPath = resolve(candidate, "map-runtime-foundation-01-supervisor-vite.mjs");
const screenshots = new Map();
const journeys = [];
const globalErrors = { console: [], page: [], request: [], http: [] };
const observerSource = makeSupervisorTransformSource();
let worktreeAdded = false;
let preview = undefined;
let previewClosePromise = undefined;
let previewClosed = false;
let previewCloseResult = undefined;
let previewOutputError = undefined;
let previewOutputEscalationPromise = undefined;
let browser = undefined;
let finalized = false;
let published = false;
let reportPublished = false;
let lockAcquired = false;
let terminationSignal = undefined;
let signalTerminationPromise = undefined;
let signalEscalationPromise = undefined;
let cleanupPromise = undefined;
let activeChild = undefined;
let stage = "initialization";
const startedAt = new Date().toISOString();

process.on("SIGINT", () => requestSignalTermination("SIGINT"));
process.on("SIGTERM", () => requestSignalTermination("SIGTERM"));
process.once("exit", cleanupSyncFallback);

try {
  stage = "exclusive run lock";
  mkdirSync(reportDir, { recursive: true });
  writeFileSync(runLockPath, `${process.pid}\n`, { flag: "wx" });
  lockAcquired = true;

  stage = "role boundary";
  await run(process.execPath, [resolve(supervisorRoot, "scripts/verify-map-runtime-foundation-01-boundary.mjs"),
    "--target", target, "--expected-head", engineerCommit, "--expected-tree", engineerTree], supervisorRoot);

  stage = "fresh candidate";
  await run("git", ["worktree", "add", "--detach", candidate, engineerCommit], target);
  worktreeAdded = true;
  await run("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], candidate);
  writeFileSync(viteConfigPath, makeViteConfigSource(), { flag: "wx" });
  await run(resolve(candidate, "node_modules/.bin/vite"), ["build", "--config", viteConfigPath], candidate);

  stage = "preview start";
  await assertPortFree();
  startPreview(resolve(candidate, "node_modules/.bin/vite"), [
    "preview", "--config", viteConfigPath, "--host", "127.0.0.1", "--port", String(PORT), "--strictPort",
  ], candidate);
  await waitForServer();

  stage = "browser launch";
  const { chromium } = await import(resolve(candidate, "node_modules/playwright-core/index.mjs"));
  const executablePath = findChrome();
  browser = await chromium.launch({ executablePath, headless: true, args: ["--use-angle=metal"] });
  const chromeVersion = browser.version();

  stage = "seed 1 resize journey";
  const seed1 = await captureSeedOneJourney();
  journeys.push(seed1);
  stage = "seed 2 portrait journey";
  journeys.push(await captureSinglePortraitSeed(2, "actual-portrait-seed-2.png"));
  stage = "seed 8 portrait journey";
  journeys.push(await captureSinglePortraitSeed(8, "actual-portrait-seed-8.png"));

  if (globalErrors.console.length + globalErrors.page.length + globalErrors.request.length + globalErrors.http.length !== 0) {
    throw new Error(`浏览器错误非零: ${JSON.stringify(globalErrors)}`);
  }
  if (screenshots.size !== EXPECTED_SCREENSHOTS.length ||
      EXPECTED_SCREENSHOTS.some((name) => !screenshots.has(name))) throw new Error("截图集合不完整");

  stage = "cleanup";
  if (preview?.exitCode !== null || preview?.signalCode !== null) throw new Error("preview 在正式收尾前已退出");
  await browser.close();
  browser = undefined;
  const previewClose = await stopPreview();
  unlinkSync(viteConfigPath);
  assertCandidateUnchanged();
  await run(process.execPath, [resolve(supervisorRoot, "scripts/verify-map-runtime-foundation-01-boundary.mjs"),
    "--target", target, "--expected-head", engineerCommit, "--expected-tree", engineerTree], supervisorRoot);
  assertFrozenBindings();
  await removeCandidateStrict();
  finalized = true;
  assertFrozenBindings();

  stage = "publish evidence";
  const screenshotProofs = publishScreenshots();
  const report = {
    schemaVersion: 1,
    taskId: TASK_ID,
    status: "BROWSER_RUNTIME_PREVALIDATION_PASS",
    pass: true,
    finalAcceptancePass: false,
    platformTarget: "WECHAT_MINIGAME",
    platformClaim: "MOBILE_BROWSER_PREVALIDATED",
    platformComplete: false,
    wechatDevtoolsExecuted: false,
    realDeviceExecuted: false,
    startedAt,
    completedAt: new Date().toISOString(),
    sourceCommit: manifest.sourceCommit,
    supervisorCommit,
    supervisorTree,
    engineerCommit,
    engineerTree,
    contractSha256: lockedHashes.contract,
    manifestSha256: lockedHashes.manifest,
    engineerGateSha256: lockedHashes.engineerGate,
    observerSourceSha256: createHash("sha256").update(observerSource).digest("hex"),
    gameUrl: BASE_URL,
    chromeVersion,
    headless: true,
    journeys,
    screenshots: screenshotProofs,
    errors: globalErrors,
    cleanup: {
      browserClosed: true,
      previewClosed: true,
      previewExitCode: previewClose.code,
      previewSignal: previewClose.signal,
      candidateRemoved: true,
      temporaryRootRemoved: true,
    },
    remainingFinalStages: manifest.finalAcceptanceStages.slice(2),
  };
  releaseRunLock();
  stage = "final report";
  safeWriteJson(reportPath, report);
  reportPublished = true;
  console.log(`✓ BROWSER_RUNTIME_PREVALIDATION_PASS · ${engineerCommit}`);
  console.log(`report: ${reportPath}`);
} catch (error) {
  if (terminationSignal !== undefined) {
    await finishSignalTermination();
  }
  const detail = error instanceof Error ? error.message : String(error);
  await cleanupAsync();
  if (terminationSignal !== undefined) {
    await finishSignalTermination();
  }
  if (!reportPublished) rollbackPublishedEvidence();
  try { releaseRunLock(); } catch {}
  failNow(`${stage}: ${detail}`);
}

async function captureSeedOneJourney() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await installContextGuards(context);
  const page = await context.newPage();
  attachErrorCollectors(page, "seed-1");
  try {
    const proof = await enterBattle(page, 1, false, 1280, 720);
    await capture(page, "actual-desktop-seed-1.png", 1280, 720);
    await page.setViewportSize({ width: 390, height: 844 });
    const portrait = await waitForViewportProof(page, 390, 844);
    assertSameProbe(portrait, proof, "portrait seed1");
    await capture(page, "actual-portrait-seed-1.png", 390, 844);
    await page.setViewportSize({ width: 844, height: 390 });
    const landscape = await waitForViewportProof(page, 844, 390);
    assertSameProbe(landscape, proof, "landscape seed1");
    await capture(page, "actual-landscape-seed-1.png", 844, 390);
    await page.setViewportSize({ width: 390, height: 844 });
    const restored = await waitForViewportProof(page, 390, 844);
    assertSameProbe(restored, proof, "restored seed1");
    if (JSON.stringify(restored.canvasState.backingStore) !== JSON.stringify(portrait.canvasState.backingStore) ||
        JSON.stringify(restored.drawingBuffer) !== JSON.stringify(portrait.drawingBuffer)) {
      throw new Error("portrait resize 恢复后 canvas/backing store 未复原");
    }
    await capture(page, "actual-portrait-restored-seed-1.png", 390, 844);
    return {
      seed: 1, templateId: proof.templateId, generation: proof.generation,
      legacySeed: proof.legacySeed, legacyPoolId: proof.legacyPoolId,
      webgl2: proof.webgl2, renderer: proof.renderer,
      resizeSequence: [proof, portrait, landscape, restored].map(viewportProof),
      resizeRestored: true,
    };
  } finally {
    await context.close();
  }
}

async function captureSinglePortraitSeed(seed, name) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true,
  });
  await installContextGuards(context);
  const page = await context.newPage();
  attachErrorCollectors(page, `seed-${seed}`);
  try {
    const proof = await enterBattle(page, seed, true, 390, 844);
    await capture(page, name, 390, 844);
    return {
      seed, templateId: proof.templateId, generation: proof.generation,
      legacySeed: proof.legacySeed, legacyPoolId: proof.legacyPoolId,
      webgl2: proof.webgl2, renderer: proof.renderer, viewport: viewportProof(proof),
      touchJourney: true,
    };
  } finally {
    await context.close();
  }
}

async function enterBattle(page, seed, useTouch, width, height) {
  await page.goto(`${BASE_URL}/?debug=0&seed=${seed}`, { waitUntil: "networkidle" });
  await page.locator('[data-testid="app-splash"]').waitFor({ state: "visible" });
  await activate(page.locator('[data-testid="app-enter"]'), useTouch);
  const login = page.locator('[data-testid="app-local-login"]');
  if (await login.isVisible()) {
    await page.locator('[data-testid="local-name"]').fill(`云游者${seed}`);
    await activate(page.locator('[data-testid="local-login-submit"]'), useTouch);
  }
  await page.locator('[data-testid="app-home"]').waitFor({ state: "visible" });
  await activate(page.locator('[data-testid="home-infinite-entry"]'), useTouch);
  await page.locator('[data-testid="infinite-start"]').waitFor({ state: "visible" });
  await activate(page.locator('[data-testid="infinite-start"]'), useTouch);
  await page.locator('[data-testid="infinite-session"]').waitFor({ state: "visible", timeout: 30_000 });
  await page.locator(".battle-ui-root").waitFor({ state: "visible", timeout: 30_000 });
  await page.locator(".battle-ui-title").waitFor({ state: "visible", timeout: 30_000 });
  await page.waitForFunction((key) => Object.prototype.hasOwnProperty.call(globalThis, key), PROBE_KEY, { timeout: 30_000 });
  const proof = await waitForViewportProof(page, width, height);
  validateProbe(proof, seed);
  return proof;
}

async function activate(locator, useTouch) {
  if (useTouch) await locator.tap();
  else await locator.click();
}

async function readProbe(page) {
  return page.evaluate((key) => {
    const value = globalThis[key];
    const canvas = document.querySelector("#game-canvas");
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error("game canvas missing");
    const gl = canvas.getContext("webgl2");
    const debug = gl?.getExtension("WEBGL_debug_renderer_info");
    const renderer = gl === null ? null : debug === null
      ? String(gl.getParameter(gl.RENDERER))
      : String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL));
    return {
      ...value,
      webgl2: gl !== null,
      renderer,
      drawingBuffer: gl === null ? null : [gl.drawingBufferWidth, gl.drawingBufferHeight],
      canvasState: {
        rect: (() => {
          const rect = canvas.getBoundingClientRect();
          return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
        })(),
        backingStore: [canvas.width, canvas.height],
        display: getComputedStyle(canvas).display,
        visibility: getComputedStyle(canvas).visibility,
        opacity: Number(getComputedStyle(canvas).opacity),
      },
    };
  }, PROBE_KEY);
}

function validateProbe(proof, seed) {
  const expectedTemplate = manifest.browserEvidence.expectedTemplateIdsBySeed[String(seed)];
  if (proof.mapGeneration?.mapGenVersion !== 2 || proof.mapGeneration?.seed !== seed || proof.legacySeed !== seed) {
    throw new Error(`seed ${seed} 未走同 seed 的真实 v2 request`);
  }
  if (proof.mapGeneration?.poolId !== contract.mapRuntimeContract.v2Registry.poolId ||
      proof.legacyPoolId !== proof.mapGeneration.poolId ||
      proof.poolId !== contract.mapRuntimeContract.v2Registry.poolId) throw new Error(`seed ${seed} poolId 漂移`);
  if (proof.templateId !== expectedTemplate || proof.generation?.pathTopologyId !== expectedTemplate) {
    throw new Error(`seed ${seed} topology 漂移`);
  }
  const expected = contract.mapRuntimeContract.v2ActiveIdentity;
  for (const key of ["mapFamilyId", "obstacleLayoutId", "transformId", "leylineId", "specialLayerRuleId"]) {
    if (proof.generation?.[key] !== expected[key]) throw new Error(`seed ${seed} ${key} 漂移`);
  }
  if (proof.generation?.mapGenVersion !== 2 || proof.routeCount < 1 || proof.routeCount > 2) throw new Error(`seed ${seed} route/version 非法`);
  if (proof.templateId === "dual_entry_merge" ? proof.openSlotCount !== 3 : proof.openSlotCount < 2 || proof.openSlotCount > 3) {
    throw new Error(`seed ${seed} openSlotCount 非法`);
  }
  if (proof.webgl2 !== true || !Array.isArray(proof.drawingBuffer) ||
      proof.drawingBuffer[0] < 1 || proof.drawingBuffer[1] < 1) throw new Error(`seed ${seed} WebGL2/drawingBuffer 不成立`);
}

function assertSameProbe(actual, expected, label) {
  if (JSON.stringify(actual.generation) !== JSON.stringify(expected.generation) ||
      JSON.stringify(actual.mapGeneration) !== JSON.stringify(expected.mapGeneration) || actual.poolId !== expected.poolId ||
      actual.templateId !== expected.templateId || actual.routeCount !== expected.routeCount ||
      actual.openSlotCount !== expected.openSlotCount || actual.webgl2 !== true) throw new Error(`${label} identity 漂移`);
}

async function waitForViewportProof(page, width, height) {
  await page.waitForFunction(({ expectedWidth, expectedHeight }) => {
    const canvas = document.querySelector("#game-canvas");
    if (!(canvas instanceof HTMLCanvasElement)) return false;
    const gl = canvas.getContext("webgl2");
    const rect = canvas.getBoundingClientRect();
    const style = getComputedStyle(canvas);
    return gl !== null && Math.abs(rect.x) < 0.5 && Math.abs(rect.y) < 0.5 &&
      Math.abs(rect.width - expectedWidth) < 0.5 && Math.abs(rect.height - expectedHeight) < 0.5 &&
      canvas.width === expectedWidth && canvas.height === expectedHeight &&
      gl.drawingBufferWidth === expectedWidth && gl.drawingBufferHeight === expectedHeight &&
      style.display !== "none" && style.visibility === "visible" && Number(style.opacity) > 0;
  }, { expectedWidth: width, expectedHeight: height }, { timeout: 30_000 });
  await waitStableFrames(page);
  const proof = await readProbe(page);
  assertViewportProof(proof, width, height);
  return proof;
}

function assertViewportProof(proof, width, height) {
  const state = proof.canvasState;
  if (state === undefined || Math.abs(state.rect.x) >= 0.5 || Math.abs(state.rect.y) >= 0.5 ||
      Math.abs(state.rect.width - width) >= 0.5 || Math.abs(state.rect.height - height) >= 0.5 ||
      JSON.stringify(state.backingStore) !== JSON.stringify([width, height]) ||
      JSON.stringify(proof.drawingBuffer) !== JSON.stringify([width, height]) ||
      state.display === "none" || state.visibility !== "visible" || !(state.opacity > 0)) {
    throw new Error(`viewport/canvas backing store ${width}x${height} 未精确成立`);
  }
}

function viewportProof(proof) {
  return { canvasState: proof.canvasState, drawingBuffer: proof.drawingBuffer };
}

async function capture(page, name, width, height) {
  const buffer = await page.screenshot({ type: "png" });
  const pixelProof = await inspectPng(page, buffer, width, height);
  if (!pixelProof.pass) throw new Error(`${name} 像素完整性失败: ${JSON.stringify(pixelProof)}`);
  const canvasPixelProof = await inspectCanvas(page, width, height);
  if (!canvasPixelProof.pass) throw new Error(`${name} 战场 canvas 非空证明失败: ${JSON.stringify(canvasPixelProof)}`);
  screenshots.set(name, { buffer, width, height, pixelProof, canvasPixelProof });
}

async function inspectCanvas(page, expectedWidth, expectedHeight) {
  const canvas = page.locator("#game-canvas");
  await canvas.waitFor({ state: "visible", timeout: 30_000 });
  const state = await readProbe(page);
  assertViewportProof(state, expectedWidth, expectedHeight);
  const rect = await canvas.boundingBox();
  if (rect === null || rect.width < 1 || rect.height < 1) return { pass: false, reason: "canvas rect invalid" };
  const width = Math.round(rect.width);
  const height = Math.round(rect.height);
  const previousHudStyle = await page.evaluate(() => {
    const hud = document.querySelector("#hud");
    if (!(hud instanceof HTMLElement)) throw new Error("hud missing");
    const previous = { hadStyle: hud.hasAttribute("style"), value: hud.getAttribute("style") };
    hud.style.setProperty("display", "none", "important");
    if (getComputedStyle(hud).display !== "none") throw new Error("hud exclusion failed");
    return previous;
  });
  try {
    await waitStableFrames(page);
    const buffer = await canvas.screenshot({ type: "png" });
    const proof = await inspectPng(page, buffer, width, height);
    return {
      ...proof,
      hudExcluded: true,
      rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      computed: { display: state.canvasState.display, visibility: state.canvasState.visibility, opacity: state.canvasState.opacity },
      backingStore: state.canvasState.backingStore,
      drawingBuffer: state.drawingBuffer,
    };
  } finally {
    await page.evaluate(({ hadStyle, value }) => {
      const hud = document.querySelector("#hud");
      if (!(hud instanceof HTMLElement)) throw new Error("hud missing during restore");
      if (hadStyle) hud.setAttribute("style", value ?? "");
      else hud.removeAttribute("style");
    }, previousHudStyle);
  }
}

async function inspectPng(page, buffer, width, height) {
  return page.evaluate(async ({ base64, expectedWidth, expectedHeight }) => {
    const response = await fetch(`data:image/png;base64,${base64}`);
    const bitmap = await createImageBitmap(await response.blob());
    if (bitmap.width !== expectedWidth || bitmap.height !== expectedHeight) {
      return { pass: false, width: bitmap.width, height: bitmap.height, differentPixelCount: 0 };
    }
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0);
    const data = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
    const bg = [data[0], data[1], data[2]];
    let count = 0;
    for (let index = 0; index < data.length; index += 4) {
      if (Math.max(Math.abs(data[index] - bg[0]), Math.abs(data[index + 1] - bg[1]), Math.abs(data[index + 2] - bg[2])) >= 16) count += 1;
    }
    const minimum = Math.max(512, Math.ceil(bitmap.width * bitmap.height * 0.005));
    return { pass: count >= minimum, width: bitmap.width, height: bitmap.height, differentPixelCount: count, minimum };
  }, { base64: buffer.toString("base64"), expectedWidth: width, expectedHeight: height });
}

async function waitStableFrames(page) {
  await page.evaluate(() => new Promise((resolveFrames) => requestAnimationFrame(() => requestAnimationFrame(resolveFrames))));
}

async function installContextGuards(context) {
  await context.route("**/favicon.ico", (route) => route.fulfill({ status: 204, body: "" }));
  await context.addInitScript(() => {
    localStorage.clear();
  });
}

function attachErrorCollectors(page, label) {
  page.on("console", (message) => { if (message.type() === "error") globalErrors.console.push({ label, text: message.text() }); });
  page.on("pageerror", (error) => globalErrors.page.push({ label, text: error.message }));
  page.on("requestfailed", (request) => globalErrors.request.push({ label, url: request.url(), failure: request.failure()?.errorText ?? "unknown" }));
  page.on("response", (response) => { if (response.status() >= 400) globalErrors.http.push({ label, url: response.url(), status: response.status() }); });
}

function makeSupervisorTransformSource() {
  return `\nexport function assembleBattle(...args: Parameters<typeof assembleBattleInternal>): ReturnType<typeof assembleBattleInternal> {\n` +
    `  const result = assembleBattleInternal(...args);\n` +
    `  const opts = args[0];\n` +
    `  const proof = Object.freeze({\n` +
    `    legacySeed: opts.seed, legacyPoolId: opts.poolId ?? null,\n` +
    `    mapGeneration: structuredClone(opts.mapGeneration ?? null),\n` +
    `    generation: structuredClone((result.map as { generation?: unknown }).generation ?? null),\n` +
    `    poolId: result.map.poolId, templateId: result.map.templateId,\n` +
    `    routeCount: result.map.routes.length, openSlotCount: result.map.openSlots.length,\n` +
    `  });\n` +
    `  if (Object.prototype.hasOwnProperty.call(globalThis, ${JSON.stringify(PROBE_KEY)})) throw new Error("supervisor probe already exists");\n` +
    `  Object.defineProperty(globalThis, ${JSON.stringify(PROBE_KEY)}, { value: proof, writable: false, configurable: false });\n` +
    `  return result;\n` +
    `}\n`;
}

function makeViteConfigSource() {
  return `import { defineConfig, mergeConfig } from "vite";\n` +
    `import productionConfig from "./vite.config.ts";\n` +
    `const root = ${JSON.stringify(candidate)};\n` +
    `const outDir = ${JSON.stringify(buildDir)};\n` +
    `const suffix = "/src/game/battle/combat/assembleBattle.ts";\n` +
    `const wrapper = ${JSON.stringify(observerSource)};\n` +
    `const observer = {\n` +
    `  name: "map-runtime-foundation-supervisor-observer", enforce: "pre",\n` +
    `  transform(code, id) {\n` +
    `    if (!id.split("?")[0].endsWith(suffix)) return null;\n` +
    `    const anchor = "export function assembleBattle(";\n` +
    `    if (code.split(anchor).length !== 2) throw new Error("assembleBattle observer anchor drift");\n` +
    `    return { code: code.replace(anchor, "function assembleBattleInternal(") + wrapper, map: null };\n` +
    `  }\n` +
    `};\n` +
    `export default defineConfig(mergeConfig(productionConfig, {\n` +
    `  root, build: { outDir, emptyOutDir: true }, plugins: [observer]\n` +
    `}));\n`;
}

function publishScreenshots() {
  if (existsSync(imageDir)) throw new Error(`证据目录已存在，拒绝覆盖: ${imageDir}`);
  mkdirSync(reportDir, { recursive: true });
  const staging = resolve(reportDir, `.browser-staging-${process.pid}`);
  if (existsSync(staging)) rmSync(staging, { recursive: true, force: true });
  mkdirSync(staging, { recursive: false });
  const proofs = [];
  try {
    for (const name of EXPECTED_SCREENSHOTS) {
      const item = screenshots.get(name);
      const path = resolve(staging, name);
      writeFileSync(path, item.buffer, { flag: "wx" });
      proofs.push({
        name, width: item.width, height: item.height, sha256: sha256(path),
        pixelProof: item.pixelProof, canvasPixelProof: item.canvasPixelProof,
      });
    }
    renameSync(staging, imageDir);
    published = true;
    return proofs;
  } catch (error) {
    rmSync(staging, { recursive: true, force: true });
    throw error;
  }
}

function rollbackPublishedEvidence() {
  if (published && existsSync(imageDir)) rmSync(imageDir, { recursive: true, force: true });
  published = false;
}

async function stopPreview() {
  if (preview === undefined || previewClosePromise === undefined) return { code: null, signal: null };
  const closingPreview = preview;
  const closingPromise = previewClosePromise;
  if (previewOutputEscalationPromise !== undefined) await previewOutputEscalationPromise;
  else await terminateProcessGroup(closingPreview);
  const close = await closingPromise;
  if (preview === closingPreview) {
    preview = undefined;
    previewClosePromise = undefined;
    previewClosed = false;
    previewCloseResult = undefined;
    previewOutputError = undefined;
    previewOutputEscalationPromise = undefined;
  }
  if (close.error !== undefined) throw close.error;
  if (close.outputError !== undefined) throw close.outputError;
  return close;
}

function cleanupAsync() {
  if (finalized) return Promise.resolve(undefined);
  if (cleanupPromise !== undefined) return cleanupPromise;
  cleanupPromise = (async () => {
    const errors = [];
    try { if (browser !== undefined) await browser.close(); }
    catch (error) { errors.push(error instanceof Error ? error.message : String(error)); }
    browser = undefined;
    try { await stopPreview(); }
    catch (error) { errors.push(error instanceof Error ? error.message : String(error)); }
    try { await removeCandidateBestEffort(); }
    catch (error) { errors.push(error instanceof Error ? error.message : String(error)); }
    finalized = browser === undefined && preview === undefined && !worktreeAdded && !existsSync(temporaryRoot);
    return errors.length === 0 ? undefined : errors.join(" | ");
  })();
  return cleanupPromise;
}

function cleanupSyncFallback() {
  if (finalized) {
    try { releaseRunLock(); } catch {}
    return;
  }
  if (activeChild !== undefined) signalChild(activeChild, "SIGKILL");
  if (preview !== undefined) signalChild(preview, "SIGKILL");
  let registered = true;
  try { registered = isCandidateRegistered(); } catch {}
  if (!registered) {
    worktreeAdded = false;
    rmSync(temporaryRoot, { recursive: true, force: true });
  }
  if (!reportPublished) rollbackPublishedEvidence();
  try { releaseRunLock(); } catch {}
  finalized = !worktreeAdded && !existsSync(temporaryRoot);
}

async function removeCandidateStrict() {
  if (worktreeAdded) {
    await run("git", ["worktree", "remove", "--force", candidate], target, {
      allowDuringTermination: true,
    });
    worktreeAdded = false;
  }
  rmSync(temporaryRoot, { recursive: true, force: true });
  if (existsSync(candidate) || existsSync(temporaryRoot)) throw new Error("candidate/temporaryRoot 清理后仍存在");
}

async function removeCandidateBestEffort() {
  const registered = isCandidateRegistered();
  if (registered) {
    worktreeAdded = true;
    const result = await runChild("git", ["worktree", "remove", "--force", candidate], target, {
      allowDuringTermination: true,
    });
    if (result.status !== 0) throw new Error(result.stderr || result.stdout || `git worktree remove exited ${result.status ?? "null"}`);
    worktreeAdded = false;
  } else {
    worktreeAdded = false;
  }
  rmSync(temporaryRoot, { recursive: true, force: true });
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
  if (preview !== undefined) {
    signalEscalationPromise = previewOutputEscalationPromise ?? terminateProcessGroup(preview);
  }
  void finishSignalTermination();
}

function finishSignalTermination() {
  if (signalTerminationPromise !== undefined) return signalTerminationPromise;
  signalTerminationPromise = (async () => {
    if (signalEscalationPromise !== undefined) await signalEscalationPromise;
    if (activeChild !== undefined) throw new Error("活动子进程尚未关闭，拒绝提前 cleanup");
    await cleanupAsync();
    if (!reportPublished) rollbackPublishedEvidence();
    try { releaseRunLock(); } catch {}
    process.exit(terminationSignal === "SIGINT" ? 130 : 143);
  })();
  return signalTerminationPromise;
}

async function waitForServer() {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (previewClosed) {
      const detail = previewCloseResult?.error?.message ?? previewCloseResult?.outputError?.message ??
        `code=${String(previewCloseResult?.code)} signal=${String(previewCloseResult?.signal)}`;
      throw new Error(`preview 提前退出: ${detail}`);
    }
    if (previewOutputError !== undefined) throw previewOutputError;
    try {
      const response = await fetch(BASE_URL);
      if (response.ok) return;
    } catch {}
    await new Promise((resolveWait) => setTimeout(resolveWait, 100));
  }
  throw new Error("preview 启动超时");
}

function assertPortFree() {
  return new Promise((resolveCheck, rejectCheck) => {
    const server = createServer();
    server.unref();
    server.once("error", (error) => {
      rejectCheck(new Error(error.code === "EADDRINUSE" ? `端口 ${PORT} 已占用` : `端口探测失败: ${error.message}`));
    });
    server.listen({ host: "127.0.0.1", port: PORT, exclusive: true }, () => {
      server.close((error) => {
        if (error !== undefined) rejectCheck(new Error(`端口探测关闭失败: ${error.message}`));
        else resolveCheck();
      });
    });
  });
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].filter(Boolean);
  const found = candidates.find((path) => existsSync(path));
  if (found === undefined) throw new Error("未找到 Chrome/Chromium");
  return found;
}

function verifyEngineerGate() {
  if (!existsSync(engineerGatePath)) failNow(`缺少可信工程报告: ${engineerGatePath}`);
  const report = readJson(engineerGatePath);
  if (report.status !== "ENGINEER_GATE_PASS" || report.pass !== true || report.finalAcceptancePass !== false) failNow("工程报告状态不可信");
  if (report.engineerCommit !== engineerCommit || report.engineerTree !== engineerTree ||
      report.supervisorCommit !== supervisorCommit || report.supervisorTree !== supervisorTree) failNow("工程报告 commit/tree 绑定漂移");
  if (report.contractSha256 !== lockedHashes.contract || report.manifestSha256 !== lockedHashes.manifest) failNow("工程报告合同哈希漂移");
  if (!Array.isArray(report.results) || report.results.length !== manifest.engineerGateStages.length ||
      report.results.some((item, index) => item.name !== manifest.engineerGateStages[index] || item.pass !== true)) failNow("工程门阶段不完整");
  if (report.cleanup?.candidateRemoved !== true || report.cleanup?.temporaryRootRemoved !== true) {
    failNow("工程门 cleanup 未完成");
  }
}

function assertCandidateUnchanged() {
  if (gitOptionalText(candidate, ["rev-parse", "HEAD"]) !== engineerCommit ||
      gitOptionalText(candidate, ["rev-parse", "HEAD^{tree}"]) !== engineerTree) {
    throw new Error("browser candidate HEAD/tree 漂移");
  }
  const status = gitOptionalText(candidate, ["status", "--porcelain=v1", "--untracked-files=all"]);
  if (status !== "") throw new Error(`browser candidate tracked/untracked 污染\n${status}`);
  const ignored = gitOptionalText(candidate, ["status", "--porcelain=v1", "--untracked-files=all", "--ignored=matching"])
    .split("\n").map((line) => line.trim()).filter((line) => line.startsWith("!! "));
  if (ignored.some((line) => !line.startsWith("!! node_modules/"))) {
    throw new Error(`browser candidate 非许可 ignored 污染\n${ignored.join("\n")}`);
  }
}

function assertFrozenBindings() {
  if (gitOptionalText(supervisorRoot, ["rev-parse", "HEAD"]) !== supervisorCommit ||
      gitOptionalText(supervisorRoot, ["rev-parse", "HEAD^{tree}"]) !== supervisorTree) {
    throw new Error("supervisor HEAD/tree 在浏览器取证期间漂移");
  }
  const status = gitOptionalText(supervisorRoot, ["status", "--porcelain=v1", "--untracked-files=all"]);
  if (status !== "") throw new Error(`supervisor tracked/untracked 污染\n${status}`);
  if (sha256(contractPath) !== lockedHashes.contract || sha256(manifestPath) !== lockedHashes.manifest ||
      sha256(engineerGatePath) !== lockedHashes.engineerGate) throw new Error("浏览器证据绑定哈希在运行期间漂移");
}

function releaseRunLock() {
  if (!lockAcquired) return;
  if (existsSync(runLockPath)) unlinkSync(runLockPath);
  lockAcquired = false;
}

function verifyLockedPackageShape() {
  if (manifest.taskId !== TASK_ID || contract.taskId !== TASK_ID) failNow("taskId 漂移");
  if (manifest.status !== "SPEC_LOCKED" || contract.status !== "SPEC_LOCKED") failNow("监督包尚未锁定");
  if (manifest.browserEvidence.expectedScreenshotCount !== 6 ||
      JSON.stringify(manifest.browserEvidence.screenshotMatrix) !== JSON.stringify(EXPECTED_SCREENSHOTS)) failNow("6图矩阵漂移");
  if (manifest.browserEvidence.platformClaim !== "MOBILE_BROWSER_PREVALIDATED") failNow("平台声明漂移");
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

function startPreview(command, commandArgs, cwd) {
  if (preview !== undefined) throw new Error("preview 已存在，拒绝重复启动");
  previewClosed = false;
  previewCloseResult = undefined;
  previewOutputError = undefined;
  previewOutputEscalationPromise = undefined;
  const child = spawn(command, commandArgs, {
    cwd,
    shell: false,
    detached: process.platform !== "win32",
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
  });
  preview = child;
  const maximumOutputBytes = 128 * 1024 * 1024;
  let outputBytes = 0;
  let spawnError = undefined;
  const collect = (chunk) => {
    outputBytes += Buffer.byteLength(chunk);
    if (outputBytes > maximumOutputBytes && previewOutputError === undefined) {
      previewOutputError = new Error("preview output exceeded 128 MiB");
      previewOutputEscalationPromise = terminateProcessGroup(child);
    }
  };
  child.stdout.on("data", collect);
  child.stderr.on("data", collect);
  child.once("error", (error) => { spawnError = error; });
  previewClosePromise = new Promise((resolveClose) => {
    child.once("close", (code, signal) => {
      previewClosed = true;
      previewCloseResult = { code, signal, error: spawnError, outputError: previewOutputError };
      resolveClose(previewCloseResult);
    });
  });
}

function run(command, commandArgs, cwd, options = {}) {
  return runChild(command, commandArgs, cwd, options).then((result) => {
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    if (result.status !== 0) {
      throw new Error(`${command} exited ${result.status ?? "null"}${result.signal === null ? "" : ` signal=${result.signal}`}`);
    }
    return result;
  });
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
    const append = (targetOutput, chunk) => {
      const buffer = Buffer.from(chunk);
      outputBytes += buffer.length;
      if (outputBytes > maximumOutputBytes) {
        if (outputError === undefined) {
          outputError = new Error(`${command} output exceeded 128 MiB`);
          outputEscalationPromise = terminateProcessGroup(child);
        }
        return;
      }
      targetOutput.push(buffer);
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

function readJson(path) {
  try { return JSON.parse(readFileSync(path, "utf8")); }
  catch (error) { failNow(`JSON 解析失败 ${path}: ${error instanceof Error ? error.message : String(error)}`); }
}

function sha256(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function gitOptionalText(root, gitArgs) {
  const result = spawnSync("git", gitArgs, {
    cwd: root, encoding: "utf8", shell: false, maxBuffer: 128 * 1024 * 1024,
    env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
  });
  if (result.status !== 0) throw new Error(`git ${gitArgs.join(" ")} failed: ${result.stderr || result.stdout}`);
  return result.stdout.trim();
}

function gitText(root, gitArgs) {
  const result = spawnSync("git", gitArgs, {
    cwd: root, encoding: "utf8", shell: false, maxBuffer: 128 * 1024 * 1024,
    env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
  });
  if (result.status !== 0 || result.stdout.trim() === "") failNow(`git ${gitArgs.join(" ")} failed`);
  return result.stdout.trim();
}

function parseArgs(argv) {
  if (argv.length !== 2 || argv[0] !== "--target") return {};
  return { target: argv[1] };
}

function failNow(message) {
  console.error(`✗ FAIL · ${TASK_ID} · ${message}`);
  process.exit(1);
}
