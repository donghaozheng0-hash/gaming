#!/usr/bin/env node
/** UI-MVP-01 production 浏览器预验收；不代表微信开发者工具、真机或真实微信登录 PASS。 */
import { createHash } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const supervisorRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = resolve(supervisorRoot, "acceptance/iterations/UI-MVP-01/manifest.json");
const contractPath = resolve(supervisorRoot, "acceptance/iterations/UI-MVP-01/contract.json");
const manifest = readJson(manifestPath);
const contract = readJson(contractPath);
const args = parseArgs(process.argv.slice(2));
if (args.target === undefined) fail("用法: ui-mvp-01-browser-evidence.mjs --target <engineer-worktree>");
if (manifest.status !== "SPEC_LOCKED" || contract.status !== "SPEC_LOCKED") fail("监督包尚未锁定");

const target = resolve(args.target);
const engineerCommit = gitText(target, ["rev-parse", "HEAD"]);
const engineerTree = gitText(target, ["rev-parse", "HEAD^{tree}"]);
const supervisorCommit = gitText(supervisorRoot, ["rev-parse", "HEAD"]);
const supervisorTree = gitText(supervisorRoot, ["rev-parse", "HEAD^{tree}"]);
const reportDir = resolve(supervisorRoot, "reports/ui-mvp-01", engineerCommit);
const imageDir = resolve(reportDir, "browser");
const reportPath = resolve(reportDir, "browser-evidence.json");
const engineerGatePath = resolve(reportDir, "engineer-gate.json");
if (existsSync(reportPath)) fail(`浏览器 PASS 报告已存在，拒绝覆盖: ${reportPath}`);
if (!existsSync(engineerGatePath)) fail(`必须先通过工程门: ${engineerGatePath}`);
const engineerGate = readJson(engineerGatePath);
if (engineerGate.status !== "ENGINEER_GATE_PASS" || engineerGate.pass !== true ||
    engineerGate.engineerCommit !== engineerCommit || engineerGate.engineerTree !== engineerTree ||
    engineerGate.supervisorCommit !== supervisorCommit || engineerGate.supervisorTree !== supervisorTree ||
    engineerGate.contractSha256 !== sha256(contractPath) || engineerGate.manifestSha256 !== sha256(manifestPath) ||
    engineerGate.cleanup?.candidateRemoved !== true || engineerGate.cleanup?.temporaryRootRemoved !== true ||
    engineerGate.finalAcceptancePass !== false || engineerGate.platformClaim !== manifest.browserEvidence.platformClaim ||
    !Array.isArray(engineerGate.results) || engineerGate.results.length !== manifest.engineerGateStages.length ||
    engineerGate.results.some((item, index) => item?.name !== manifest.engineerGateStages[index] || item?.pass !== true)) {
  fail("工程门报告与当前 S/I 不绑定");
}

const temporaryRoot = mkdtempSync(resolve(tmpdir(), "futa-ui-mvp-01-browser-"));
const candidate = resolve(temporaryRoot, "candidate");
const screenshots = [];
const journeys = [];
const infiniteProgressFixture = JSON.stringify({ schemaVersion: 1, highestClearedDepth: 6, playerPower: 2000 });
let worktreeAdded = false;
let server;
let serverClosePromise;
let serverCloseResult;
let serverOutput = "";
let finalized = false;
let browser;
let chromeVersion = "unknown";
const headless = process.env.UI_MVP_01_BROWSER_HEADLESS !== "0";
process.once("exit", cleanup);

try {
run(process.execPath, [resolve(supervisorRoot, "scripts/verify-ui-mvp-01-boundary.mjs"), "--target", target, "--expected-head", engineerCommit], supervisorRoot);
run("git", ["worktree", "add", "--detach", candidate, engineerCommit], target);
worktreeAdded = true;
run("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], candidate);
run("npm", ["run", "build"], candidate);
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
const gameUrl = `http://127.0.0.1:${port}/?debug=0&seed=8`;
await waitForServer(gameUrl);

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

try {
  journeys.push(await captureDesktopJourney(browser, gameUrl));
  journeys.push(await captureMobileJourney(browser, gameUrl));
} finally {
  await browser.close();
  browser = undefined;
}

if (screenshots.length !== manifest.browserEvidence.expectedScreenshotCount) {
  fail(`截图数量 ${screenshots.length} != ${manifest.browserEvidence.expectedScreenshotCount}`);
}
const names = new Set(screenshots.map((item) => item.name));
if (names.size !== screenshots.length) fail("截图文件名重复");
const actualNames = [...names].sort();
const expectedNames = [...manifest.browserEvidence.screenshotMatrix].sort();
if (JSON.stringify(actualNames) !== JSON.stringify(expectedNames)) fail(`截图矩阵漂移: ${JSON.stringify(actualNames)}`);
const actualPhases = new Set(screenshots.map((item) => item.phase));
for (const phase of manifest.browserEvidence.requiredPhases) if (!actualPhases.has(phase)) fail(`截图阶段缺失: ${phase}`);
for (const item of screenshots) {
  if (!item.pixelProof.pass) fail(`${item.name}: PNG 像素完整性失败 ${JSON.stringify(item.pixelProof)}`);
}
for (const journey of journeys) {
  const errors = journey.errors;
  if (errors.console.length + errors.page.length + errors.request.length + errors.http.length > 0) {
    fail(`${journey.name}: 浏览器错误 ${JSON.stringify(errors)}`);
  }
  for (const proof of journey.layoutProofs) {
    if (proof.missing.length > 0 || proof.hidden.length > 0 || proof.clipped.length > 0 || proof.outsideSafeArea.length > 0 ||
        proof.centerMisses.length > 0 || proof.overlaps.length > 0 || proof.phaseLeaks.length > 0 ||
        !proof.rootExclusionPass || proof.lowerHalfMiss || proof.overflow) {
      fail(`${journey.name}/${proof.phase}: 布局失败 ${JSON.stringify(proof)}`);
    }
  }
  if (!journey.shellInfiniteExclusive || !journey.battleReached || !journey.webgl2.ok) {
    fail(`${journey.name}: 真实无限/战斗链失败 ${JSON.stringify(journey)}`);
  }
  if (!journey.infiniteProgressPreservedBeforeBattle) fail(`${journey.name}: 进入战斗前既有无限进度被壳层改写`);
  if (!journey.battleCanvasPixelProof?.pass) fail(`${journey.name}: 战斗 canvas 空白或不可读 ${JSON.stringify(journey.battleCanvasPixelProof)}`);
}
const mobile = journeys.find((journey) => journey.name === "mobile");
if (!mobile?.touchFlow || !mobile.sessionReloadProof || !mobile.rotationProof) fail("mobile touch/刷新/旋转证据不完整");

await finalizeSuccessfulRun();
mkdirSync(imageDir, { recursive: true });
for (const item of screenshots) writeFileSync(resolve(imageDir, item.name), item.buffer);

const report = {
  schemaVersion: 1,
  taskId: manifest.taskId,
  status: "MOBILE_BROWSER_PREACCEPTANCE_PASS",
  pass: true,
  automatedFinalAcceptancePass: false,
  platformTarget: manifest.browserEvidence.platformTarget,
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
  browserRuntime: { gameUrl, chromeVersion, headless, previewClose: serverCloseResult },
  screenshotCount: screenshots.length,
  screenshots: screenshots.map(({ name, viewport, phase, sha256: digest, pixelProof }) => ({ name, viewport, phase, sha256: digest, pixelProof })),
  journeys,
  cleanup: { previewClosed: true, candidateRemoved: true, temporaryRootRemoved: true },
  remainingFinalStages: manifest.finalAcceptanceStages.slice(3),
};
safeWriteJson(reportPath, report);
console.log(`✓ MOBILE_BROWSER_PREACCEPTANCE_PASS · ${engineerCommit}`);
console.log(`report: ${reportPath}`);
} catch (error) {
  if (browser !== undefined) {
    try { await browser.close(); } catch { /* preserve original failure */ }
    browser = undefined;
  }
  await finalizeFailedRun();
  throw error;
}

async function captureDesktopJourney(browser, url) {
  const viewport = { width: 1280, height: 720 };
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, serviceWorkers: "block" });
  await context.route("**/favicon.ico", (route) => route.fulfill({ status: 204, body: "" }));
  const page = await context.newPage();
  const errors = collectErrors(page);
  const layoutProofs = [];
  try {
    await seedInfiniteProgress(page, url);
    await assertTitle(page);
    await waitVisible(page, '[data-testid="app-splash"]');
    await assertCount(page, ".infinite-run-root", 0);
    await assertInfiniteProgress(page, "desktop/splash");
    layoutProofs.push(await shellLayout(page, "splash"));
    await capture(page, "desktop-splash.png", "splash", viewport);
    await activate(page, '[data-testid="app-enter"]', false);
    await waitVisible(page, '[data-testid="app-local-login"]');
    await assertInfiniteProgress(page, "desktop/local-login");
    await assertLocalDisclosure(page);
    layoutProofs.push(await shellLayout(page, "local-login"));
    await capture(page, "desktop-local-login.png", "local-login", viewport);
    await page.locator('[data-testid="local-name"]').fill("云游者");
    await activate(page, '[data-testid="local-login-submit"]', false);
    await waitVisible(page, '[data-testid="app-home"]');
    await assertInfiniteProgress(page, "desktop/home");
    await assertHome(page);
    layoutProofs.push(await shellLayout(page, "home"));
    await capture(page, "desktop-home.png", "home", viewport);
    await activate(page, '[data-testid="home-infinite-entry"]', false);
    await assertShellInfiniteTransition(page);
    await assertInfiniteProgress(page, "desktop/infinite-entry");
    layoutProofs.push(await shellLayout(page, "infinite-entry"));
    await capture(page, "desktop-infinite-entry.png", "infinite-entry", viewport);
    await activate(page, '[data-testid="infinite-start"]', false);
    const battleCanvasPixelProof = await waitBattle(page, viewport);
    layoutProofs.push(await shellLayout(page, "battle"));
    await capture(page, "desktop-battle.png", "battle", viewport);
    return {
      name: "desktop", viewport, touchFlow: false, sessionReloadProof: false, rotationProof: false,
      shellInfiniteExclusive: await shellInfiniteExclusive(page), battleReached: true,
      infiniteProgressPreservedBeforeBattle: true, battleCanvasPixelProof, webgl2: await webglProof(page), layoutProofs, errors,
    };
  } finally {
    await context.close();
  }
}

async function captureMobileJourney(browser, url) {
  const portrait = { width: 390, height: 844 };
  const landscape = { width: 844, height: 390 };
  const context = await browser.newContext({ viewport: portrait, deviceScaleFactor: 1, hasTouch: true, isMobile: true, serviceWorkers: "block" });
  await context.route("**/favicon.ico", (route) => route.fulfill({ status: 204, body: "" }));
  const page = await context.newPage();
  const errors = collectErrors(page);
  const layoutProofs = [];
  let sessionReloadProof = false;
  let rotationProof = false;
  try {
    await seedInfiniteProgress(page, url);
    await assertTitle(page);
    await waitVisible(page, '[data-testid="app-splash"]');
    await assertInfiniteProgress(page, "mobile/splash");
    layoutProofs.push(await shellLayout(page, "splash"));
    await capture(page, "mobile-splash.png", "splash", portrait);
    await activate(page, '[data-testid="app-enter"]', true);
    await waitVisible(page, '[data-testid="app-local-login"]');
    await assertInfiniteProgress(page, "mobile/local-login");
    await assertLocalDisclosure(page);
    layoutProofs.push(await shellLayout(page, "local-login"));
    await capture(page, "mobile-local-login.png", "local-login", portrait);
    await page.locator('[data-testid="local-name"]').fill("云游者");
    await activate(page, '[data-testid="local-login-submit"]', true);
    await waitVisible(page, '[data-testid="app-home"]');
    await assertInfiniteProgress(page, "mobile/home");
    await assertHome(page);
    layoutProofs.push(await shellLayout(page, "home"));
    await capture(page, "mobile-home.png", "home", portrait);

    const stored = await page.evaluate((key) => localStorage.getItem(key), contract.sessionContract.storageKey);
    const storedValue = stored === null ? null : JSON.parse(stored);
    const storedKeys = storedValue !== null && typeof storedValue === "object" && !Array.isArray(storedValue) ? Object.keys(storedValue).sort() : [];
    if (JSON.stringify(storedKeys) !== JSON.stringify(["displayName", "kind", "schemaVersion"]) ||
        storedValue.schemaVersion !== 1 || storedValue.kind !== "local-guest" || storedValue.displayName !== "云游者") {
      fail("mobile: 本地会话未按唯一 schema 落盘");
    }
    await assertInfiniteProgress(page, "mobile/pre-reload");
    await page.reload({ waitUntil: "networkidle" });
    await waitVisible(page, '[data-testid="app-splash"]');
    await activate(page, '[data-testid="app-enter"]', true);
    await waitVisible(page, '[data-testid="app-home"]');
    await assertInfiniteProgress(page, "mobile/home-restored");
    if (await page.locator('[data-testid="app-local-login"]').count() !== 0) fail("mobile: 刷新恢复错误地重进登录页");
    sessionReloadProof = true;
    layoutProofs.push(await shellLayout(page, "home-restored"));
    await capture(page, "mobile-home-restored.png", "home-restored", portrait);

    await page.setViewportSize(landscape);
    await stableFrames(page);
    layoutProofs.push(await shellLayout(page, "home-rotated"));
    await assertInfiniteProgress(page, "mobile/home-rotated");
    await capture(page, "mobile-home-rotated.png", "home-rotated", landscape);
    await page.setViewportSize(portrait);
    await stableFrames(page);
    await assertHome(page);
    rotationProof = true;

    await activate(page, '[data-testid="home-infinite-entry"]', true);
    await assertShellInfiniteTransition(page);
    await assertInfiniteProgress(page, "mobile/infinite-entry");
    layoutProofs.push(await shellLayout(page, "infinite-entry"));
    await capture(page, "mobile-infinite-entry.png", "infinite-entry", portrait);
    await activate(page, '[data-testid="infinite-start"]', true);
    const battleCanvasPixelProof = await waitBattle(page, portrait);
    layoutProofs.push(await shellLayout(page, "battle"));
    await capture(page, "mobile-battle.png", "battle", portrait);
    return {
      name: "mobile", viewport: portrait, touchFlow: true, sessionReloadProof, rotationProof,
      shellInfiniteExclusive: await shellInfiniteExclusive(page), battleReached: true,
      infiniteProgressPreservedBeforeBattle: true, battleCanvasPixelProof, webgl2: await webglProof(page), layoutProofs, errors,
    };
  } finally {
    await context.close();
  }
}

async function shellLayout(page, phase) {
  const byPhase = {
    splash: { visible: ['[data-testid="app-shell-root"]', '[data-testid="app-splash"]', '[data-testid="app-enter"]'], interactive: ['[data-testid="app-enter"]'], nonOverlap: ['[data-testid="app-enter"]'] },
    "local-login": { visible: ['[data-testid="app-shell-root"]', '[data-testid="app-local-login"]', '[data-testid="local-name"]', '[data-testid="local-login-submit"]', '[data-testid="local-login-disclosure"]'], interactive: ['[data-testid="local-name"]', '[data-testid="local-login-submit"]'], nonOverlap: ['[data-testid="local-name"]', '[data-testid="local-login-submit"]', '[data-testid="local-login-disclosure"]'] },
    home: { visible: ['[data-testid="app-shell-root"]', '[data-testid="app-home"]', '[data-testid="home-player-name"]', '[data-testid="home-current-depth"]', '[data-testid="home-highest"]', '[data-testid="home-infinite-entry"]'], interactive: ['[data-testid="home-infinite-entry"]'], nonOverlap: ['[data-testid="home-player-name"]', '[data-testid="home-current-depth"]', '[data-testid="home-highest"]', '[data-testid="home-infinite-entry"]'] },
    "home-restored": { visible: ['[data-testid="app-shell-root"]', '[data-testid="app-home"]', '[data-testid="home-player-name"]', '[data-testid="home-current-depth"]', '[data-testid="home-highest"]', '[data-testid="home-infinite-entry"]'], interactive: ['[data-testid="home-infinite-entry"]'], nonOverlap: ['[data-testid="home-player-name"]', '[data-testid="home-current-depth"]', '[data-testid="home-highest"]', '[data-testid="home-infinite-entry"]'] },
    "home-rotated": { visible: ['[data-testid="app-shell-root"]', '[data-testid="app-home"]', '[data-testid="home-player-name"]', '[data-testid="home-current-depth"]', '[data-testid="home-highest"]', '[data-testid="home-infinite-entry"]'], interactive: ['[data-testid="home-infinite-entry"]'], nonOverlap: ['[data-testid="home-player-name"]', '[data-testid="home-current-depth"]', '[data-testid="home-highest"]', '[data-testid="home-infinite-entry"]'] },
    "infinite-entry": { visible: [".infinite-run-root", '[data-testid="infinite-mode-title"]', '[data-testid="infinite-start"]'], interactive: ['[data-testid="infinite-start"]'], nonOverlap: ['[data-testid="infinite-mode-title"]', '[data-testid="infinite-start"]'] },
    battle: { visible: ["#game-canvas", ".infinite-run-root", '[data-testid="infinite-session"]', ".battle-ui-intel", ".battle-ui-slots", ".battle-ui-draw-entry", ".battle-ui-draw-entry button", ".battle-ui-lingji", ".battle-ui-lingji button"], interactive: [".battle-ui-draw-entry button", ".battle-ui-lingji button"], nonOverlap: ['[data-testid="infinite-session"]', ".battle-ui-intel", ".battle-ui-slots", ".battle-ui-draw-entry", ".battle-ui-lingji"] },
  }[phase];
  if (byPhase === undefined) fail(`未知 shell phase: ${phase}`);
  return page.evaluate(({ phaseName, visible, interactive, nonOverlap, safeInset }) => {
    const rects = new Map();
    const missing = [];
    const hidden = [];
    const outsideSafeArea = [];
    const centerMisses = [];
    for (const selector of new Set([...visible, ...interactive, ...nonOverlap])) {
      const node = document.querySelector(selector);
      if (!(node instanceof HTMLElement)) { missing.push(selector); continue; }
      const rect = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      if (rect.width <= 0 || rect.height <= 0 || style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) hidden.push(selector);
      rects.set(selector, rect);
    }
    for (const selector of new Set([...interactive, ...nonOverlap])) {
      const rect = rects.get(selector);
      if (rect === undefined) continue;
      if (rect.left < safeInset || rect.top < safeInset || rect.right > innerWidth - safeInset || rect.bottom > innerHeight - safeInset) outsideSafeArea.push(selector);
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      const node = document.querySelector(selector);
      if (!(node instanceof HTMLElement) || hit === null || !(hit === node || node.contains(hit))) centerMisses.push(selector);
    }
    const clipped = nonOverlap.filter((selector) => {
      const rect = rects.get(selector);
      return rect !== undefined && (rect.left < 0 || rect.top < 0 || rect.right > innerWidth || rect.bottom > innerHeight);
    });
    const overlaps = [];
    for (let index = 0; index < nonOverlap.length; index += 1) {
      for (let right = index + 1; right < nonOverlap.length; right += 1) {
        const a = rects.get(nonOverlap[index]);
        const b = rects.get(nonOverlap[right]);
        if (a !== undefined && b !== undefined && Math.min(a.right, b.right) > Math.max(a.left, b.left) && Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top)) overlaps.push([nonOverlap[index], nonOverlap[right]]);
      }
    }
    const phaseSelectors = ['[data-testid="app-splash"]', '[data-testid="app-local-login"]', '[data-testid="app-home"]'];
    const expectedPhase = phaseName === "splash" ? phaseSelectors[0] : phaseName === "local-login" ? phaseSelectors[1] : phaseName.startsWith("home") ? phaseSelectors[2] : null;
    const phaseLeaks = phaseSelectors.filter((selector) => selector !== expectedPhase && document.querySelector(selector) !== null);
    const shellCount = document.querySelectorAll('[data-testid="app-shell-root"]').length;
    const infiniteCount = document.querySelectorAll(".infinite-run-root").length;
    const rootExclusionPass = expectedPhase === null ? shellCount === 0 && infiniteCount === 1 : shellCount === 1 && infiniteCount === 0;
    const primarySelector = phaseName === "splash" ? '[data-testid="app-enter"]' : phaseName === "local-login" ? '[data-testid="local-login-submit"]' : phaseName.startsWith("home") ? '[data-testid="home-infinite-entry"]' : null;
    const primaryRect = primarySelector === null ? undefined : rects.get(primarySelector);
    const lowerHalfMiss = innerWidth < innerHeight && primaryRect !== undefined && primaryRect.top + primaryRect.height / 2 < innerHeight / 2;
    return {
      phase: phaseName, missing, hidden, clipped, outsideSafeArea, centerMisses, overlaps, phaseLeaks, rootExclusionPass, lowerHalfMiss,
      overflow: document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight,
      viewport: { width: innerWidth, height: innerHeight },
    };
  }, { phaseName: phase, visible: byPhase.visible, interactive: byPhase.interactive, nonOverlap: byPhase.nonOverlap, safeInset: manifest.browserEvidence.hudSafeInsetPx });
}

async function capture(page, name, phase, viewport) {
  const maximumAttempts = manifest.browserEvidence.screenshotPixelIntegrity.maximumAttempts;
  let lastProof;
  for (let attempt = 1; attempt <= maximumAttempts; attempt += 1) {
    await stableFrames(page);
    const buffer = await page.screenshot({ type: "png", animations: "disabled" });
    const proof = await decodePixelProof(page, buffer, viewport);
    lastProof = { ...proof, attempts: attempt };
    if (proof.pass) {
      screenshots.push({ name, phase, viewport, buffer, sha256: createHash("sha256").update(buffer).digest("hex"), pixelProof: lastProof });
      return;
    }
  }
  fail(`${name}: ${maximumAttempts} 次截图仍未通过像素门 ${JSON.stringify(lastProof)}`);
}

async function decodePixelProof(page, buffer, viewport) {
  const policy = manifest.browserEvidence.screenshotPixelIntegrity;
  return page.evaluate(async ({ base64, expected, policyValue }) => {
    const response = await fetch(`data:image/png;base64,${base64}`);
    const bitmap = await createImageBitmap(await response.blob());
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (context === null) throw new Error("2D screenshot decode context unavailable");
    context.drawImage(bitmap, 0, 0);
    const data = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
    const background = [data[0], data[1], data[2]];
    let count = 0;
    let minX = bitmap.width;
    let minY = bitmap.height;
    let maxX = -1;
    let maxY = -1;
    for (let index = 0; index < data.length; index += 4) {
      const different = Math.max(Math.abs(data[index] - background[0]), Math.abs(data[index + 1] - background[1]), Math.abs(data[index + 2] - background[2]));
      if (different < policyValue.channelDifferenceThreshold) continue;
      const pixel = index / 4;
      const x = pixel % bitmap.width;
      const y = Math.floor(pixel / bitmap.width);
      count += 1;
      minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    }
    const total = bitmap.width * bitmap.height;
    const required = Math.max(policyValue.minimumDifferentPixelCount, Math.ceil(total * policyValue.minimumDifferentPixelRatio));
    const widthRatio = count === 0 ? 0 : (maxX - minX + 1) / bitmap.width;
    const heightRatio = count === 0 ? 0 : (maxY - minY + 1) / bitmap.height;
    return {
      width: bitmap.width, height: bitmap.height, background, differentPixelCount: count,
      differentPixelRatio: count / total, requiredDifferentPixelCount: required,
      bounds: { minX, minY, maxX, maxY, widthRatio, heightRatio },
      pass: bitmap.width === expected.width && bitmap.height === expected.height && count >= required &&
        widthRatio >= policyValue.minimumBoundsWidthRatio && heightRatio >= policyValue.minimumBoundsHeightRatio,
    };
  }, { base64: buffer.toString("base64"), expected: viewport, policyValue: policy });
}

async function activate(page, selector, touch) {
  const locator = page.locator(selector).first();
  await locator.waitFor({ state: "visible", timeout: 10_000 });
  const box = await locator.boundingBox();
  if (box === null) fail(`${selector}: 无 bounding box`);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const hit = await page.evaluate(({ selectorValue, xValue, yValue }) => {
    const target = document.querySelector(selectorValue);
    const node = document.elementFromPoint(xValue, yValue);
    return target instanceof HTMLElement && node !== null && (node === target || target.contains(node));
  }, { selectorValue: selector, xValue: x, yValue: y });
  if (!hit) fail(`${selector}: 中心不可命中`);
  if (touch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

async function assertHome(page) {
  const proof = await page.evaluate(() => ({
    name: document.querySelector('[data-testid="home-player-name"]')?.textContent?.trim(),
    current: document.querySelector('[data-testid="home-current-depth"]')?.textContent?.trim(),
    highest: document.querySelector('[data-testid="home-highest"]')?.textContent?.trim(),
    primary: document.querySelector('[data-testid="home-infinite-entry"]')?.textContent?.trim(),
    enabledButtons: [...document.querySelectorAll('[data-testid="app-home"] button')].filter((node) => node instanceof HTMLButtonElement && !node.disabled).length,
    forbiddenMainline: /(?:第\s*)?1[-—]\d+(?:\s*关)?|章节/.test(document.body.textContent ?? ""),
  }));
  const currentNumbers = proof.current?.match(/\d+/g)?.map(Number) ?? [];
  const highestNumbers = proof.highest?.match(/\d+/g)?.map(Number) ?? [];
  if (proof.name !== "云游者" || JSON.stringify(currentNumbers) !== "[7]" || JSON.stringify(highestNumbers) !== "[6]" || proof.primary !== "无限爬塔" || proof.enabledButtons !== 1 || proof.forbiddenMainline) {
    fail(`home 内容错误: ${JSON.stringify(proof)}`);
  }
}

async function assertLocalDisclosure(page) {
  const text = await page.locator('[data-testid="local-login-disclosure"]').textContent();
  if (text === null || !text.includes("本地体验") || !text.includes("微信账号尚未接入")) fail(`登录边界文案错误: ${String(text)}`);
}

async function assertInfiniteProgress(page, label) {
  const preserved = await page.evaluate((value) => localStorage.getItem("futa.infinite.progress.v1") === value, infiniteProgressFixture);
  if (!preserved) fail(`${label}: 无限进度被改写`);
}

async function assertShellInfiniteTransition(page) {
  await waitVisible(page, '[data-testid="infinite-start"]');
  await assertCount(page, '[data-testid="app-shell-root"]', 0);
  await assertCount(page, ".infinite-run-root", 1);
}

async function waitBattle(page, viewport) {
  await waitVisible(page, '[data-testid="infinite-session"]');
  await waitVisible(page, ".battle-ui-root");
  await page.waitForFunction(() => document.querySelector(".battle-ui-title")?.textContent?.trim() === "情报", undefined, { timeout: 30_000 });
  await stableFrames(page);
  return captureCanvasPixelProof(page, viewport);
}

async function captureCanvasPixelProof(page, viewport) {
  const hud = page.locator("#hud");
  const previousVisibility = await hud.evaluate((node) => node.style.visibility);
  try {
    await hud.evaluate((node) => { node.style.visibility = "hidden"; });
    const maximumAttempts = manifest.browserEvidence.screenshotPixelIntegrity.maximumAttempts;
    let lastProof;
    for (let attempt = 1; attempt <= maximumAttempts; attempt += 1) {
      await stableFrames(page);
      const buffer = await page.locator("#game-canvas").screenshot({ type: "png", animations: "disabled" });
      const proof = await decodePixelProof(page, buffer, viewport);
      lastProof = { ...proof, attempts: attempt };
      if (proof.pass) return lastProof;
    }
    return lastProof;
  } finally {
    await hud.evaluate((node, value) => { node.style.visibility = value; }, previousVisibility);
  }
}

async function seedInfiniteProgress(page, url) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.evaluate((value) => localStorage.setItem("futa.infinite.progress.v1", value), infiniteProgressFixture);
  await page.reload({ waitUntil: "networkidle" });
}

async function shellInfiniteExclusive(page) {
  return page.evaluate(() => document.querySelectorAll('[data-testid="app-shell-root"]').length === 0 && document.querySelectorAll(".infinite-run-root").length === 1);
}

async function webglProof(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector("#game-canvas");
    if (!(canvas instanceof HTMLCanvasElement)) return { ok: false, reason: "missing canvas" };
    const rect = canvas.getBoundingClientRect();
    const style = getComputedStyle(canvas);
    const gl = canvas.getContext("webgl2");
    if (gl === null) return { ok: false, reason: "missing webgl2" };
    const extension = gl.getExtension("WEBGL_debug_renderer_info");
    const ok = rect.width > 0 && rect.height > 0 && canvas.width > 0 && canvas.height > 0 &&
      gl.drawingBufferWidth > 0 && gl.drawingBufferHeight > 0 && style.display !== "none" &&
      style.visibility !== "hidden" && Number(style.opacity) !== 0;
    return {
      ok,
      renderer: extension === null ? "unknown" : String(gl.getParameter(extension.UNMASKED_RENDERER_WEBGL)),
      cssRect: { width: rect.width, height: rect.height },
      canvasSize: { width: canvas.width, height: canvas.height },
      drawingBuffer: { width: gl.drawingBufferWidth, height: gl.drawingBufferHeight },
    };
  });
}

function collectErrors(page) {
  const errors = { console: [], page: [], request: [], http: [] };
  page.on("console", (message) => { if (message.type() === "error") errors.console.push(message.text()); });
  page.on("pageerror", (error) => errors.page.push(error.message));
  page.on("requestfailed", (request) => errors.request.push(`${request.method()} ${request.url()} ${request.failure()?.errorText ?? "failed"}`));
  page.on("response", (response) => { if (response.status() >= 400) errors.http.push(`${response.status()} ${response.url()}`); });
  return errors;
}

async function assertTitle(page) {
  if (await page.title() !== "符塔") fail(`页面标题错误: ${await page.title()}`);
}
async function assertCount(page, selector, count) {
  const actual = await page.locator(selector).count();
  if (actual !== count) fail(`${selector}: count=${actual}, expected=${count}`);
}
async function waitVisible(page, selector) { await page.locator(selector).first().waitFor({ state: "visible", timeout: 10_000 }); }
async function stableFrames(page) {
  await page.evaluate(() => new Promise((resolvePromise) => requestAnimationFrame(() => requestAnimationFrame(resolvePromise))));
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
      const port = address.port;
      probe.close((error) => error === undefined ? resolvePromise(port) : rejectPromise(error));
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
    const result = spawnSync("git", ["worktree", "remove", "--force", candidate], { cwd: target, encoding: "utf8", env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" } });
    if (result.status !== 0) fail(`candidate 清理失败: ${result.stderr}`);
    worktreeAdded = false;
  }
  rmSync(temporaryRoot, { recursive: true, force: true });
  finalized = true;
}

function assertCandidateUnchanged() {
  if (!worktreeAdded) return;
  if (gitText(candidate, ["rev-parse", "HEAD"]) !== engineerCommit ||
      gitText(candidate, ["rev-parse", "HEAD^{tree}"]) !== engineerTree) fail("browser candidate HEAD/tree 被改写");
  const status = gitText(candidate, ["status", "--porcelain=v1", "--untracked-files=all"]);
  if (status !== "") fail(`browser candidate 产生 tracked/untracked 污染:\n${status}`);
}

async function finalizeFailedRun() {
  if (finalized) return;
  try {
    await stopPreviewServer();
  } catch {
    if (server !== undefined && serverCloseResult === undefined) server.kill("SIGKILL");
    if (serverClosePromise !== undefined) await Promise.race([serverClosePromise, delay(5_000)]);
  }
  if (worktreeAdded) {
    const result = spawnSync("git", ["worktree", "remove", "--force", candidate], { cwd: target, encoding: "utf8", env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" } });
    if (result.status === 0) worktreeAdded = false;
  }
  if (existsSync(temporaryRoot)) rmSync(temporaryRoot, { recursive: true, force: true });
  finalized = !worktreeAdded && !existsSync(temporaryRoot) && (server === undefined || serverCloseResult !== undefined);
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

function cleanup() {
  if (finalized) return;
  if (server !== undefined && serverCloseResult === undefined) server.kill("SIGTERM");
  if (worktreeAdded) spawnSync("git", ["worktree", "remove", "--force", candidate], { cwd: target, stdio: "ignore" });
  if (existsSync(temporaryRoot)) rmSync(temporaryRoot, { recursive: true, force: true });
}

function run(command, commandArgs, cwd) {
  const result = spawnSync(command, commandArgs, { cwd, encoding: "utf8", shell: false, maxBuffer: 128 * 1024 * 1024, env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" } });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) fail(`${command} ${commandArgs.join(" ")} exited ${result.status ?? 1}`);
}
function safeWriteJson(path, value) { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx" }); }
function readJson(path) { return JSON.parse(readFileSync(path, "utf8")); }
function sha256(path) { return createHash("sha256").update(readFileSync(path)).digest("hex"); }
function parseArgs(values) {
  const parsed = {};
  for (let index = 0; index < values.length; index += 1) {
    if (values[index] === "--target") parsed.target = values[++index];
    else fail(`未知参数: ${values[index]}`);
  }
  return parsed;
}
function gitText(cwd, commandArgs) {
  const result = spawnSync("git", commandArgs, { cwd, encoding: "utf8", env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" } });
  if (result.status !== 0) fail(`git ${commandArgs.join(" ")} 失败: ${result.stderr}`);
  return result.stdout.trim();
}
function delay(ms) { return new Promise((resolvePromise) => setTimeout(resolvePromise, ms)); }
function fail(message) { throw new Error(`✗ FAIL · ${message}`); }
