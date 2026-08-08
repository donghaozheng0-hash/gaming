#!/usr/bin/env node
/** T8-INF-02 production 移动浏览器预验收；不代表微信开发者工具或真机 PASS。 */
import { createHash } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const supervisorRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = readJson(resolve(supervisorRoot, "acceptance/iterations/T8-INF-02/manifest.json"));
const contract = readJson(resolve(supervisorRoot, "acceptance/iterations/T8-INF-02/contract.json"));
const args = parseArgs(process.argv.slice(2));
if (args.target === undefined) fail("用法: t8-inf-02-browser-evidence.mjs --target <engineer-worktree>");
if (manifest.status !== "SPEC_LOCKED" || contract.status !== "SPEC_LOCKED") fail("监督包尚未锁定");

const target = resolve(args.target);
const engineerCommit = gitText(target, ["rev-parse", "HEAD"]);
const engineerTree = gitText(target, ["rev-parse", "HEAD^{tree}"]);
const supervisorCommit = gitText(supervisorRoot, ["rev-parse", "HEAD"]);
const supervisorTree = gitText(supervisorRoot, ["rev-parse", "HEAD^{tree}"]);
const reportDir = resolve(supervisorRoot, "reports/t8-inf-02", engineerCommit);
const imageDir = resolve(reportDir, "browser");
const reportPath = resolve(reportDir, "browser-evidence.json");
if (existsSync(reportPath)) fail(`浏览器 PASS 报告已存在，禁止覆盖: ${reportPath}`);
const temporaryRoot = mkdtempSync(resolve(tmpdir(), "futa-t8-inf-02-browser-"));
const candidate = resolve(temporaryRoot, "candidate");
const port = 4182;
const fixedSeeds = manifest.browserEvidence.fixedSeeds;
if (!Array.isArray(fixedSeeds) || fixedSeeds.length === 0 || fixedSeeds.some((seed) => !Number.isInteger(seed))) {
  fail("manifest fixedSeeds 非法");
}
const framingScreenshotIntegrity = manifest.browserEvidence.framingScreenshotIntegrity;
if (framingScreenshotIntegrity === undefined ||
    !Number.isInteger(framingScreenshotIntegrity.maximumAttempts) || framingScreenshotIntegrity.maximumAttempts < 1 ||
    !Number.isInteger(framingScreenshotIntegrity.renderFramesAfterResize) || framingScreenshotIntegrity.renderFramesAfterResize < 1 ||
    !Number.isInteger(framingScreenshotIntegrity.channelDifferenceThreshold) || framingScreenshotIntegrity.channelDifferenceThreshold < 1 ||
    !Number.isInteger(framingScreenshotIntegrity.minimumDifferentPixelCount) || framingScreenshotIntegrity.minimumDifferentPixelCount < 1 ||
    !(framingScreenshotIntegrity.minimumDifferentPixelRatio > 0 && framingScreenshotIntegrity.minimumDifferentPixelRatio < 1) ||
    !(framingScreenshotIntegrity.minimumBoundsWidthRatio > 0 && framingScreenshotIntegrity.minimumBoundsWidthRatio <= 1) ||
    !(framingScreenshotIntegrity.minimumBoundsHeightRatio > 0 && framingScreenshotIntegrity.minimumBoundsHeightRatio <= 1)) {
  fail("manifest framingScreenshotIntegrity 非法");
}
const evidenceSeed = fixedSeeds[fixedSeeds.length - 1];
let worktreeAdded = false;
let server;
let serverClosePromise;
let serverCloseResult;
process.once("exit", cleanup);

run(process.execPath, [
  resolve(supervisorRoot, "scripts/verify-t8-inf-02-boundary.mjs"),
  "--target", target,
  "--expected-head", engineerCommit,
], supervisorRoot);
run("git", ["worktree", "add", "--detach", candidate, engineerCommit], target);
worktreeAdded = true;
run("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], candidate);
writeHarness();
run("npm", ["run", "check"], candidate);
run(resolve(candidate, "node_modules/.bin/vite"), [
  "build", "--config", resolve(candidate, ".t8-inf-02-evidence.vite.config.mjs"),
], candidate);
if (!existsSync(resolve(candidate, "dist/t8-inf-02-evidence.html"))) fail("production build 缺监督入口");

server = spawn(resolve(candidate, "node_modules/.bin/vite"), [
  "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort",
], { cwd: candidate, env: { ...process.env }, stdio: ["ignore", "pipe", "pipe"] });
serverClosePromise = new Promise((resolvePromise) => {
  server.once("close", (code, signal) => {
    serverCloseResult = { code, signal };
    resolvePromise(serverCloseResult);
  });
});
let serverOutput = "";
server.stdout.on("data", (chunk) => { serverOutput += chunk.toString(); });
server.stderr.on("data", (chunk) => { serverOutput += chunk.toString(); });
const gameUrl = `http://127.0.0.1:${port}/?debug=0&seed=${evidenceSeed}`;
const framingBaseUrl = `http://127.0.0.1:${port}/t8-inf-02-evidence.html`;
await Promise.all([waitForServer(gameUrl), waitForServer(`${framingBaseUrl}?seed=${evidenceSeed}`)]);

const requireFromCandidate = createRequire(resolve(candidate, "package.json"));
const { chromium } = requireFromCandidate("playwright-core");
const browser = await chromium.launch({
  executablePath: findChrome(),
  headless: process.env.T8_INF_02_BROWSER_HEADLESS !== "0",
  args: [
    "--disable-background-timer-throttling",
    "--disable-backgrounding-occluded-windows",
    "--disable-renderer-backgrounding",
    "--enable-gpu",
    "--ignore-gpu-blocklist",
  ],
});

mkdirSync(imageDir, { recursive: true });
const actualGameCases = [];
const framingProofs = [];
try {
  for (const viewport of manifest.browserEvidence.requiredViewports) {
    actualGameCases.push(await captureActualGame(browser, viewport));
  }
  for (const seed of fixedSeeds) framingProofs.push(await captureFramingHarness(browser, seed));
} finally {
  await browser.close();
}

for (const item of actualGameCases) {
  if (!item.webgl2.ok) fail(`${item.name}: WebGL2 不可用`);
  if (item.errors.console.length + item.errors.page.length + item.errors.request.length + item.errors.http.length > 0) {
    fail(`${item.name}: 浏览器错误 ${JSON.stringify(item.errors)}`);
  }
  if (!item.startCenterHit || !item.touchStartWorked) fail(`${item.name}: 触控开局失败`);
  const hudPhases = [...item.phases, ...(item.expandedControls?.phases ?? [])];
  for (const phase of hudPhases) {
    if (phase.missingSelectors.length > 0) fail(`${item.name}/${phase.name}: HUD 缺失 ${JSON.stringify(phase.missingSelectors)}`);
    if (phase.hiddenSelectors.length > 0) fail(`${item.name}/${phase.name}: HUD 隐藏 ${JSON.stringify(phase.hiddenSelectors)}`);
    if (phase.overlaps.length > 0) fail(`${item.name}/${phase.name}: HUD 相交 ${JSON.stringify(phase.overlaps)}`);
    if (phase.outsideSafeArea.length > 0) fail(`${item.name}/${phase.name}: HUD 越出安全区 ${JSON.stringify(phase.outsideSafeArea)}`);
    if (phase.centerMisses.length > 0) fail(`${item.name}/${phase.name}: 控件中心不可命中 ${JSON.stringify(phase.centerMisses)}`);
  }
  if (item.drawOverlay !== null &&
      (!item.drawOverlay.visible || item.drawOverlay.outsideSafeArea || !item.drawOverlay.canvasCenterHit)) {
    fail(`${item.name}: 画符纸手机验收失败 ${JSON.stringify(item.drawOverlay)}`);
  }
}
for (const framingProof of framingProofs) {
  if (!framingProof.webgl2.ok) fail(`framing seed ${framingProof.seed}: WebGL2 不可用`);
  if (framingProof.errors.console.length + framingProof.errors.page.length + framingProof.errors.request.length + framingProof.errors.http.length > 0) {
    fail(`framing seed ${framingProof.seed}: 浏览器错误 ${JSON.stringify(framingProof.errors)}`);
  }
  for (const step of framingProof.sequence) {
    if (!step.proof.complete) fail(`framing seed ${framingProof.seed}/${step.name}: 战场投影不完整 ${JSON.stringify(step.proof)}`);
    if (!step.screenshotPixelProof.pass || step.screenshotPixelProof.width !== step.viewport.width ||
        step.screenshotPixelProof.height !== step.viewport.height) {
      fail(`framing seed ${framingProof.seed}/${step.name}: PNG 可见像素证明失败 ${JSON.stringify(step.screenshotPixelProof)}`);
    }
    const minimum = manifest.browserEvidence.minimumPaperUtilization;
    if (step.viewport.width < step.viewport.height && step.proof.paperWidthRatio < minimum.portraitWidthRatio) {
      fail(`framing seed ${framingProof.seed}/${step.name}: 竖屏战场过小 ${step.proof.paperWidthRatio}`);
    }
    if (step.viewport.width === 1280 && step.viewport.height === 720 &&
        (step.proof.paperWidthRatio < minimum.desktopWidthRatio || step.proof.paperHeightRatio < minimum.desktopHeightRatio)) {
      fail(`framing seed ${framingProof.seed}/${step.name}: 桌面战场过小 ${JSON.stringify(step.proof)}`);
    }
  }
}

const report = {
  schemaVersion: 1,
  taskId: manifest.taskId,
  status: "MOBILE_BROWSER_PREACCEPTANCE_PASS",
  pass: true,
  platformTarget: "WECHAT_MINIGAME",
  platformClaim: manifest.browserEvidence.platformClaim,
  platformComplete: false,
  wechatDevtoolsExecuted: false,
  realDeviceExecuted: false,
  automatedFinalAcceptancePass: false,
  l4HumanReviewRequired: [
    "prep/combat 截图中无限信息板与五行情报不得遮住路线、阵眼或开放符位",
    "怪物从入口到阵眼的主要移动空间持续可读",
    "桌面构图不劣化，手机控件与战场均清晰可辨",
  ],
  sourceCommit: manifest.sourceCommit,
  supervisorCommit,
  supervisorTree,
  engineerCommit,
  engineerTree,
  gameUrl,
  framingBaseUrl,
  serverOutput: serverOutput.slice(-4000),
  actualGameCases,
  framingProofs,
};
await finalizeSuccessfulRun();
safeWriteJson(reportPath, report);
console.log(`✓ MOBILE_BROWSER_PREACCEPTANCE_PASS · ${engineerCommit}`);
console.log("  platformTarget=WECHAT_MINIGAME · platformComplete=false · wechatDevtoolsExecuted=false · realDeviceExecuted=false");
console.log(`report: ${reportPath}`);

async function captureActualGame(browserInstance, viewport) {
  const name = `${viewport.width}x${viewport.height}`;
  const context = await browserInstance.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    screen: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: viewport.deviceScaleFactor,
    hasTouch: true,
    isMobile: viewport.height > viewport.width,
  });
  await context.addInitScript(() => {
    try { localStorage.clear(); } catch { /* target origin repeats this script */ }
  });
  await context.route("**/favicon.ico", (route) => route.fulfill({ status: 204, body: "" }));
  const page = await context.newPage();
  const errors = observeErrors(page);
  await page.goto(gameUrl, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="infinite-start"]', { state: "visible", timeout: 10_000 });
  const startCenterHit = await centerHit(page, '[data-testid="infinite-start"]');
  const startBox = await page.locator('[data-testid="infinite-start"]').boundingBox();
  if (startBox === null) fail(`${name}: 开始按钮无矩形`);
  await page.touchscreen.tap(startBox.x + startBox.width / 2, startBox.y + startBox.height / 2);
  await page.waitForSelector('[data-testid="infinite-session"]', { state: "visible", timeout: 10_000 });
  await page.waitForSelector(".battle-ui-root", { state: "visible", timeout: 10_000 });
  const touchStartWorked = await page.locator('[data-testid="infinite-session"]').isVisible();
  await page.waitForTimeout(200);
  const prep = await inspectHud(page, "prep");
  const prepPath = join(imageDir, `${name}-prep.png`);
  await page.screenshot({ path: prepPath });
  const expandedControls = viewport.height > viewport.width
    ? await inspectExpandedControls(page, name)
    : null;
  await page.waitForFunction(
    () => document.querySelector(".battle-ui-title")?.textContent?.trim() === "情报",
    undefined,
    { timeout: 30_000 },
  );
  const combat = await inspectHud(page, "combat");
  const combatPath = join(imageDir, `${name}-combat.png`);
  await page.screenshot({ path: combatPath });
  const drawOverlay = viewport.height > viewport.width
    ? await inspectDrawOverlay(page, name)
    : null;
  const webgl2 = await inspectWebgl2(page);
  await context.close();
  return {
    name,
    viewport,
    startCenterHit,
    touchStartWorked,
    webgl2,
    errors,
    phases: [prep, combat],
    expandedControls,
    drawOverlay,
    screenshots: [
      { phase: "prep", path: prepPath, sha256: sha256(prepPath) },
      { phase: "combat", path: combatPath, sha256: sha256(combatPath) },
    ],
  };
}

async function inspectHud(
  page,
  name,
  selectors = [
    '[data-testid="infinite-session"]',
    ".battle-ui-intel",
    ".battle-ui-slots",
    ".battle-ui-draw-entry",
    ".battle-ui-lingji",
  ],
  interactive = [
    ".battle-ui-draw-entry button",
    ".battle-ui-lingji button",
  ],
) {
  const margin = manifest.browserEvidence.hudSafeInsetPx;
  return page.evaluate(({ phaseName, safeMargin, requiredSelectors, interactiveSelectors }) => {
    const selectors = requiredSelectors;
    const rects = selectors.flatMap((selector) => {
      const element = document.querySelector(selector);
      if (!(element instanceof HTMLElement)) return [];
      const rect = element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return [];
      return [{ selector, left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height }];
    });
    const missingSelectors = selectors.filter((selector) => !rects.some((rect) => rect.selector === selector));
    const hiddenSelectors = selectors.flatMap((selector) => {
      const element = document.querySelector(selector);
      if (!(element instanceof HTMLElement)) return [];
      const style = getComputedStyle(element);
      const hidden = style.display === "none" || style.visibility !== "visible" || Number(style.opacity) <= 0 ||
        (element.textContent?.trim() === "" && element.children.length === 0);
      return hidden ? [selector] : [];
    });
    const overlaps = [];
    for (let a = 0; a < rects.length; a += 1) {
      for (let b = a + 1; b < rects.length; b += 1) {
        const first = rects[a];
        const second = rects[b];
        if (first.left < second.right && first.right > second.left && first.top < second.bottom && first.bottom > second.top) {
          overlaps.push([first.selector, second.selector]);
        }
      }
    }
    const outsideSafeArea = rects
      .filter((rect) => rect.left < safeMargin || rect.top < safeMargin || rect.right > innerWidth - safeMargin || rect.bottom > innerHeight - safeMargin)
      .map((rect) => rect.selector);
    const interactive = interactiveSelectors;
    const centerMisses = interactive.flatMap((selector) => {
      const element = document.querySelector(selector);
      if (!(element instanceof HTMLElement)) return [selector];
      const rect = element.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return hit === element || (hit instanceof Node && element.contains(hit)) ? [] : [selector];
    });
    return { name: phaseName, rects, missingSelectors, hiddenSelectors, overlaps, outsideSafeArea, centerMisses };
  }, { phaseName: name, safeMargin: margin, requiredSelectors: selectors, interactiveSelectors: interactive });
}

async function inspectExpandedControls(page, viewportName) {
  const shared = [
    '[data-testid="infinite-session"]',
    ".battle-ui-intel",
    ".battle-ui-slots",
    ".battle-ui-draw-entry",
  ];
  await tapCenter(page, ".battle-ui-lingji > button");
  await page.waitForSelector(".battle-ui-menu", { state: "visible", timeout: 5_000 });
  const lingji = await inspectHud(
    page,
    "lingji-open",
    [...shared, ".battle-ui-lingji > button", ".battle-ui-menu"],
    [
      ".battle-ui-draw-entry button",
      ".battle-ui-lingji > button",
      ".battle-ui-menu button:not(:disabled)",
    ],
  );
  const lingjiPath = join(imageDir, `${viewportName}-lingji-open.png`);
  await page.screenshot({ path: lingjiPath });
  await tapCenter(page, ".battle-ui-lingji > button");
  await page.waitForSelector(".battle-ui-menu", { state: "detached", timeout: 5_000 });

  await tapCenter(page, ".battle-ui-draw-entry button");
  await page.waitForSelector(".battle-ui-draw-selector", { state: "visible", timeout: 5_000 });
  const drawSelector = await inspectHud(
    page,
    "draw-selector-open",
    [...shared.slice(0, 3), ".battle-ui-draw-entry", ".battle-ui-draw-selector", ".battle-ui-lingji"],
    [
      ".battle-ui-draw-entry button",
      ".battle-ui-draw-selector button:not(:disabled)",
      ".battle-ui-lingji button",
    ],
  );
  const drawSelectorPath = join(imageDir, `${viewportName}-draw-selector-open.png`);
  await page.screenshot({ path: drawSelectorPath });
  await tapCenter(page, ".battle-ui-draw-entry button");
  await page.waitForSelector(".battle-ui-draw-selector", { state: "detached", timeout: 5_000 });

  return {
    phases: [lingji, drawSelector],
    screenshots: [
      { phase: "lingji-open", path: lingjiPath, sha256: sha256(lingjiPath) },
      { phase: "draw-selector-open", path: drawSelectorPath, sha256: sha256(drawSelectorPath) },
    ],
  };
}

async function inspectDrawOverlay(page, viewportName) {
  await tapCenter(page, ".battle-ui-draw-entry button");
  await page.waitForSelector(".battle-ui-draw-selector", { state: "visible", timeout: 5_000 });
  await tapCenter(page, ".battle-ui-draw-selector button:not(:disabled)");
  await page.waitForSelector(".battle-ui-draw-paper canvas", { state: "visible", timeout: 5_000 });
  const proof = await page.evaluate((safeMargin) => {
    const paper = document.querySelector(".battle-ui-draw-paper");
    const canvas = document.querySelector(".battle-ui-draw-paper canvas");
    if (!(paper instanceof HTMLElement) || !(canvas instanceof HTMLCanvasElement)) {
      return { visible: false, outsideSafeArea: true, canvasCenterHit: false };
    }
    const style = getComputedStyle(paper);
    const rect = paper.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    const hit = document.elementFromPoint(canvasRect.left + canvasRect.width / 2, canvasRect.top + canvasRect.height / 2);
    return {
      visible: style.display !== "none" && style.visibility === "visible" && Number(style.opacity) > 0 && rect.width > 0 && rect.height > 0,
      outsideSafeArea: rect.left < safeMargin || rect.top < safeMargin || rect.right > innerWidth - safeMargin || rect.bottom > innerHeight - safeMargin,
      canvasCenterHit: hit === canvas || (hit instanceof Node && canvas.contains(hit)),
      rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height },
    };
  }, manifest.browserEvidence.hudSafeInsetPx);
  const imagePath = join(imageDir, `${viewportName}-draw-overlay.png`);
  await page.screenshot({ path: imagePath });
  return { ...proof, screenshot: imagePath, screenshotSha256: sha256(imagePath) };
}

async function tapCenter(page, selector) {
  if (!(await centerHit(page, selector))) fail(`${selector}: 触控前中心不可命中`);
  const box = await page.locator(selector).first().boundingBox();
  if (box === null) fail(`${selector}: 无触控矩形`);
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

async function captureFramingHarness(browserInstance, seed) {
  const first = manifest.browserEvidence.resizeSequence[0];
  const context = await browserInstance.newContext({ viewport: first, deviceScaleFactor: 1 });
  await context.route("**/favicon.ico", (route) => route.fulfill({ status: 204, body: "" }));
  const page = await context.newPage();
  const errors = observeErrors(page);
  await page.goto(`${framingBaseUrl}?seed=${seed}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => globalThis.__T8_INF_02_PROOF__?.ready === true, undefined, { timeout: 10_000 });
  const sequence = [];
  for (const viewport of manifest.browserEvidence.resizeSequence) {
    const previousRenderSerial = await page.evaluate(() => globalThis.__T8_INF_02_PROOF__?.renderSerial ?? 0);
    await page.setViewportSize(viewport);
    await page.waitForFunction(
      ({ width, height, minimumRenderSerial }) => {
        const proof = globalThis.__T8_INF_02_PROOF__;
        return proof?.ready === true && proof.complete === true &&
          proof.renderWidth === width && proof.renderHeight === height &&
          proof.renderSerial >= minimumRenderSerial;
      },
      {
        ...viewport,
        minimumRenderSerial: previousRenderSerial + framingScreenshotIntegrity.renderFramesAfterResize,
      },
      { timeout: 10_000 },
    );
    const proof = await page.evaluate(() => globalThis.__T8_INF_02_PROOF__);
    const name = `${viewport.width}x${viewport.height}`;
    const imagePath = join(imageDir, `framing-seed-${seed}-${sequence.length + 1}-${name}.png`);
    const { buffer, pixelProof } = await captureValidatedFramingScreenshot(page, `${seed}/${name}`);
    writeFileSync(imagePath, buffer);
    sequence.push({
      name,
      viewport,
      proof,
      screenshot: imagePath,
      screenshotSha256: sha256(imagePath),
      screenshotPixelProof: pixelProof,
    });
  }
  const webgl2 = await inspectWebgl2(page);
  await context.close();
  return { seed, webgl2, errors, sequence };
}

async function captureValidatedFramingScreenshot(page, label) {
  let lastProof;
  for (let attempt = 1; attempt <= framingScreenshotIntegrity.maximumAttempts; attempt += 1) {
    if (attempt > 1) await waitForAdditionalRenderFrames(page);
    await settleCompositedFrame(page);
    const buffer = await page.screenshot({ type: "png" });
    const measured = await inspectScreenshotPixels(page, buffer);
    lastProof = { attempt, ...measured };
    if (lastProof.pass) return { buffer, pixelProof: lastProof };
  }
  fail(`${label}: framing PNG 连续 ${framingScreenshotIntegrity.maximumAttempts} 次不可见 ${JSON.stringify(lastProof)}`);
}

async function waitForAdditionalRenderFrames(page) {
  const previous = await page.evaluate(() => globalThis.__T8_INF_02_PROOF__?.renderSerial ?? 0);
  await page.waitForFunction(
    (minimumRenderSerial) => {
      const proof = globalThis.__T8_INF_02_PROOF__;
      return proof?.ready === true && proof.complete === true && proof.renderSerial >= minimumRenderSerial;
    },
    previous + framingScreenshotIntegrity.renderFramesAfterResize,
    { timeout: 10_000 },
  );
}

async function settleCompositedFrame(page) {
  await page.evaluate(async () => {
    await new Promise((resolvePromise) => requestAnimationFrame(() => resolvePromise()));
    const canvas = document.querySelector("canvas");
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error("framing canvas missing");
    const gl = canvas.getContext("webgl2");
    if (gl === null) throw new Error("framing WebGL2 context missing");
    gl.finish();
    await new Promise((resolvePromise) => requestAnimationFrame(() => resolvePromise()));
  });
}

async function inspectScreenshotPixels(page, buffer) {
  return page.evaluate(async ({ encodedPng, policy }) => {
    const response = await fetch(`data:image/png;base64,${encodedPng}`);
    const bitmap = await createImageBitmap(await response.blob());
    const probe = document.createElement("canvas");
    probe.width = bitmap.width;
    probe.height = bitmap.height;
    const context = probe.getContext("2d", { willReadFrequently: true });
    if (context === null) throw new Error("PNG pixel probe 2D context missing");
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    const pixels = context.getImageData(0, 0, probe.width, probe.height).data;
    const background = [pixels[0], pixels[1], pixels[2]];
    let differentPixelCount = 0;
    let left = probe.width;
    let top = probe.height;
    let right = -1;
    let bottom = -1;
    for (let index = 0; index < pixels.length; index += 4) {
      const difference = Math.max(
        Math.abs(pixels[index] - background[0]),
        Math.abs(pixels[index + 1] - background[1]),
        Math.abs(pixels[index + 2] - background[2]),
      );
      if (difference < policy.channelDifferenceThreshold) continue;
      const pixelIndex = index / 4;
      const x = pixelIndex % probe.width;
      const y = Math.floor(pixelIndex / probe.width);
      differentPixelCount += 1;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
    const totalPixels = probe.width * probe.height;
    const requiredDifferentPixelCount = Math.max(
      policy.minimumDifferentPixelCount,
      Math.ceil(totalPixels * policy.minimumDifferentPixelRatio),
    );
    const bounds = differentPixelCount === 0
      ? null
      : { left, top, right, bottom, width: right - left + 1, height: bottom - top + 1 };
    const boundsWidthRatio = bounds === null ? 0 : bounds.width / probe.width;
    const boundsHeightRatio = bounds === null ? 0 : bounds.height / probe.height;
    return {
      width: probe.width,
      height: probe.height,
      background,
      differentPixelCount,
      differentPixelRatio: differentPixelCount / totalPixels,
      requiredDifferentPixelCount,
      bounds,
      boundsWidthRatio,
      boundsHeightRatio,
      pass: differentPixelCount >= requiredDifferentPixelCount &&
        boundsWidthRatio >= policy.minimumBoundsWidthRatio &&
        boundsHeightRatio >= policy.minimumBoundsHeightRatio,
    };
  }, {
    encodedPng: buffer.toString("base64"),
    policy: framingScreenshotIntegrity,
  });
}

async function inspectWebgl2(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    if (!(canvas instanceof HTMLCanvasElement)) return { ok: false, reason: "canvas missing" };
    const gl = canvas.getContext("webgl2");
    if (gl === null) return { ok: false, reason: "context missing" };
    const debug = gl.getExtension("WEBGL_debug_renderer_info");
    return {
      ok: true,
      vendor: String(debug ? gl.getParameter(debug.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR)),
      renderer: String(debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)),
    };
  });
}

async function centerHit(page, selector) {
  return page.locator(selector).first().evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return hit === element || (hit instanceof Node && element.contains(hit));
  });
}

function observeErrors(page) {
  const errors = { console: [], page: [], request: [], http: [] };
  page.on("console", (message) => { if (message.type() === "error") errors.console.push(message.text()); });
  page.on("pageerror", (error) => errors.page.push(error.message));
  page.on("requestfailed", (request) => errors.request.push(`${request.method()} ${request.url()}`));
  page.on("response", (response) => { if (response.status() >= 400) errors.http.push(`${response.status()} ${response.url()}`); });
  return errors;
}

function writeHarness() {
  writeFileSync(resolve(candidate, "t8-inf-02-evidence.html"), [
    "<!doctype html>",
    '<html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
    "<title>T8-INF-02 Supervisor Framing</title>",
    "<style>html,body,canvas{width:100%;height:100%;margin:0;overflow:hidden;display:block}</style>",
    '</head><body><canvas id="proof"></canvas><script type="module" src="/t8-inf-02-evidence.ts"></script></body></html>',
  ].join(""));
  writeFileSync(resolve(candidate, "t8-inf-02-evidence.ts"), harnessSource());
  writeFileSync(resolve(candidate, ".t8-inf-02-evidence.vite.config.mjs"), [
    'import { resolve } from "node:path";',
    'import { defineConfig, mergeConfig } from "vite";',
    'import baseConfig from "./vite.config.ts";',
    "export default defineConfig((env) => {",
    '  const base = typeof baseConfig === "function" ? baseConfig(env) : baseConfig;',
    "  return mergeConfig(base, {",
    "    plugins: [{ name: 't8-inf-02-favicon', transformIndexHtml() { return [{ tag: 'link', attrs: { rel: 'icon', href: 'data:,' }, injectTo: 'head' }]; } }],",
    "    build: { rollupOptions: { input: { main: resolve(process.cwd(), 'index.html'), framing: resolve(process.cwd(), 't8-inf-02-evidence.html') } } },",
    "  });",
    "});",
  ].join("\n"));
}

function harnessSource() {
  return String.raw`
import { Engine, Matrix, Vector3 } from "@babylonjs/core";
import { loadGameConfig } from "/src/config/index.ts";
import { generateMap } from "/src/game/battle/map/MapGenerator.ts";
import { createBattleScene } from "/src/render/battleScene.ts";

const seed = Number(new URLSearchParams(location.search).get("seed"));
if (!Number.isInteger(seed)) throw new Error("seed required");
const canvas = document.querySelector("#proof");
if (!(canvas instanceof HTMLCanvasElement)) throw new Error("canvas missing");
const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
const config = loadGameConfig();
const map = generateMap({ config, seed });
const scene = createBattleScene(engine, { config, map });

function projectProof() {
  const camera = scene.activeCamera;
  if (camera === null) throw new Error("active camera missing");
  const width = engine.getRenderWidth();
  const height = engine.getRenderHeight();
  const viewport = camera.viewport.toGlobal(width, height);
  const selected = scene.meshes.filter((mesh) =>
    mesh.name === "paper" || mesh.name === "core" || mesh.name === "core-ink" ||
    mesh.name.startsWith("paper-border-") || mesh.name.startsWith("route-") || mesh.name.startsWith("slot-")
  );
  const requiredNames = [
    "paper",
    "core",
    "core-ink",
    ...map.routes.map((_, index) => "route-" + index),
    ...map.openSlots.map((slot) => "slot-" + slot.slotTypeId),
  ];
  const missingRequired = requiredNames.filter((name) => !selected.some((mesh) => mesh.name === name));
  const paperBorderCount = selected.filter((mesh) => mesh.name.startsWith("paper-border-")).length;
  const meshes = selected.map((mesh) => {
    mesh.computeWorldMatrix(true);
    const points = mesh.getBoundingInfo().boundingBox.vectorsWorld.map((point) => {
      const projected = Vector3.Project(point, Matrix.Identity(), scene.getTransformMatrix(), viewport);
      return { x: projected.x, y: projected.y, z: projected.z };
    });
    return {
      name: mesh.name,
      renderable: mesh.isEnabled() && mesh.isVisible && mesh.visibility > 0 && mesh.getTotalVertices() > 0,
      points,
    };
  });
  const margin = ${manifest.browserEvidence.battlefieldEdgeMarginPx};
  const all = meshes.flatMap((mesh) => mesh.points);
  const paperPoints = meshes.find((mesh) => mesh.name === "paper")?.points ?? [];
  const paperLeft = Math.min(...paperPoints.map((point) => point.x));
  const paperRight = Math.max(...paperPoints.map((point) => point.x));
  const paperTop = Math.min(...paperPoints.map((point) => point.y));
  const paperBottom = Math.max(...paperPoints.map((point) => point.y));
  const complete = missingRequired.length === 0 && paperBorderCount === 4 &&
    meshes.every((mesh) => mesh.renderable) && all.every((point) =>
    point.x >= margin && point.x <= width - margin && point.y >= margin && point.y <= height - margin && point.z >= 0 && point.z <= 1
  );
  globalThis.__T8_INF_02_PROOF__ = {
    ready: supervisorReady,
    renderSerial,
    renderWidth: width,
    renderHeight: height,
    cameraRadius: camera.radius,
    selectedMeshCount: selected.length,
    missingRequired,
    paperBorderCount,
    paperWidthRatio: paperPoints.length === 0 ? 0 : (paperRight - paperLeft) / width,
    paperHeightRatio: paperPoints.length === 0 ? 0 : (paperBottom - paperTop) / height,
    complete,
    meshes,
  };
}

let renderSerial = 0;
let supervisorReady = false;
engine.runRenderLoop(() => {
  scene.render();
  renderSerial += 1;
  projectProof();
});
addEventListener("resize", () => engine.resize(true));
engine.resize(true);
await scene.whenReadyAsync();
supervisorReady = true;
`;
}

async function waitForServer(url) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (server.exitCode !== null) fail(`preview 提前退出 ${server.exitCode}:\n${serverOutput}`);
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch { /* bounded retry */ }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 250));
  }
  fail(`preview 未就绪:\n${serverOutput}`);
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
  for (const candidatePath of candidates) {
    try { if (statSync(candidatePath).isFile()) return candidatePath; } catch { /* continue */ }
  }
  fail("未找到 Chrome/Chromium；设置 CHROME_BIN");
}

function run(command, commandArgs, cwd) {
  const result = spawnSync(command, commandArgs, {
    cwd,
    encoding: "utf8",
    env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
    shell: false,
    maxBuffer: 128 * 1024 * 1024,
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) fail(`${command} ${commandArgs.join(" ")} exited ${result.status ?? 1}`);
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

function gitText(cwd, commandArgs) {
  const result = spawnSync("git", commandArgs, { cwd, encoding: "utf8", env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" } });
  if (result.status !== 0) fail(`git ${commandArgs.join(" ")} 失败: ${result.stderr}`);
  return result.stdout.trim();
}

function cleanup() {
  if (server !== undefined && serverCloseResult === undefined) server.kill("SIGTERM");
  if (worktreeAdded) spawnSync("git", ["worktree", "remove", "--force", candidate], { cwd: target, stdio: "ignore" });
  if (existsSync(temporaryRoot)) rmSync(temporaryRoot, { recursive: true, force: true });
}

async function finalizeSuccessfulRun() {
  await stopPreviewServer();
  if (worktreeAdded) {
    const result = spawnSync("git", ["worktree", "remove", "--force", candidate], {
      cwd: target,
      encoding: "utf8",
      env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
    });
    if (result.status !== 0) fail(`临时 worktree 清理失败: ${result.stderr}`);
    worktreeAdded = false;
  }
  if (existsSync(temporaryRoot)) rmSync(temporaryRoot, { recursive: true, force: true });
  if (existsSync(temporaryRoot)) fail(`临时目录清理失败: ${temporaryRoot}`);
}

async function stopPreviewServer() {
  if (server === undefined || serverCloseResult !== undefined) return;
  const termSent = server.kill("SIGTERM");
  if (!termSent && serverCloseResult === undefined) fail("preview 无法接收 SIGTERM");
  if (await waitForPreviewClose(5_000)) return;
  const killSent = server.kill("SIGKILL");
  if (!killSent && serverCloseResult === undefined) fail("preview 超时且无法接收 SIGKILL");
  if (!(await waitForPreviewClose(5_000))) fail("preview 在 SIGKILL 后仍未 close");
}

function waitForPreviewClose(timeoutMs) {
  if (serverCloseResult !== undefined) return Promise.resolve(true);
  if (serverClosePromise === undefined) fail("preview close 监听器未建立");
  return new Promise((resolvePromise) => {
    let settled = false;
    const timer = setTimeout(() => {
      settled = true;
      resolvePromise(false);
    }, timeoutMs);
    serverClosePromise.then(() => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolvePromise(true);
    });
  });
}

function fail(message) {
  console.error(`✗ FAIL · ${message}`);
  process.exit(1);
}
