#!/usr/bin/env node
/** T8-INF-01 production 双视口浏览器证据。 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";

const supervisorRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = readJson(resolve(supervisorRoot, "acceptance/iterations/T8/manifest.json"));
const args = parseArgs(process.argv.slice(2));
if (args.target === undefined) fail("用法: t8-browser-evidence.mjs --target <engineer-worktree>");

const target = resolve(args.target);
const engineerCommit = gitText(target, ["rev-parse", "HEAD"]);
const engineerTree = gitText(target, ["rev-parse", "HEAD^{tree}"]);
const supervisorCommit = gitText(supervisorRoot, ["rev-parse", "HEAD"]);
const supervisorTree = gitText(supervisorRoot, ["rev-parse", "HEAD^{tree}"]);
const reportDir = resolve(supervisorRoot, "reports/t8", engineerCommit);
const imageDir = resolve(reportDir, "browser");
const temporaryRoot = mkdtempSync(resolve(tmpdir(), "futa-t8-browser-"));
const candidate = resolve(temporaryRoot, "candidate");
const port = 4178;
let worktreeAdded = false;
let server;
process.once("exit", cleanup);

run(process.execPath, [
  resolve(supervisorRoot, "scripts/verify-t8-boundary.mjs"),
  "--target",
  target,
  "--expected-head",
  engineerCommit,
], supervisorRoot);
run("git", ["worktree", "add", "--detach", candidate, engineerCommit], target);
worktreeAdded = true;
run("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], candidate);
run("npm", ["run", "build"], candidate);

server = spawn(resolve(candidate, "node_modules/.bin/vite"), [
  "preview",
  "--host",
  "127.0.0.1",
  "--port",
  String(port),
  "--strictPort",
], {
  cwd: candidate,
  env: { ...process.env },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverOutput = "";
server.stdout.on("data", (chunk) => {
  serverOutput += chunk.toString();
});
server.stderr.on("data", (chunk) => {
  serverOutput += chunk.toString();
});
await waitForServer(`http://127.0.0.1:${port}/`);

const requireFromCandidate = createRequire(resolve(candidate, "package.json"));
const { chromium } = requireFromCandidate("playwright-core");
const browser = await chromium.launch({
  executablePath: findChrome(),
  headless: process.env.T8_BROWSER_HEADLESS !== "0",
  args: [
    "--disable-background-timer-throttling",
    "--disable-backgrounding-occluded-windows",
    "--disable-renderer-backgrounding",
    "--enable-gpu",
    "--ignore-gpu-blocklist",
  ],
});

mkdirSync(imageDir, { recursive: true });
const cases = [];
try {
  for (const viewport of manifest.browserEvidence.requiredViewports) {
    cases.push(await captureViewport(browser, viewport));
  }
} finally {
  await browser.close();
}

for (const item of cases) {
  if (!item.webgl2.ok) fail(`${item.name}: WebGL2 不可用: ${item.webgl2.reason ?? "unknown"}`);
  if (item.consoleErrors.length > 0) fail(`${item.name}: console errors ${JSON.stringify(item.consoleErrors)}`);
  if (item.pageErrors.length > 0) fail(`${item.name}: page errors ${JSON.stringify(item.pageErrors)}`);
  if (item.requestFailures.length > 0) fail(`${item.name}: request failures ${JSON.stringify(item.requestFailures)}`);
  if (item.httpErrors.length > 0) fail(`${item.name}: HTTP errors ${JSON.stringify(item.httpErrors)}`);
  if (!item.startCenterHit) fail(`${item.name}: 开始按钮中心不可命中`);
  if (item.overlaps.length > 0) fail(`${item.name}: UI 遮挡 ${JSON.stringify(item.overlaps)}`);
  if (!item.infiniteSemantics) fail(`${item.name}: 无限主流程语义不成立`);
}

const report = {
  schemaVersion: 1,
  taskId: manifest.taskId,
  status: "BROWSER_EVIDENCE_PASS",
  pass: true,
  sourceCommit: manifest.sourceCommit,
  supervisorCommit,
  supervisorTree,
  engineerCommit,
  engineerTree,
  url: `http://127.0.0.1:${port}/?debug=0&seed=${manifest.browserEvidence.fixedSeed}`,
  faviconPolicy: "supervisor route fulfills /favicon.ico with 204; pre-existing shell has no favicon",
  serverOutput: serverOutput.slice(-4000),
  cases,
};
safeWriteJson(resolve(reportDir, "browser-evidence.json"), report);
console.log(`✓ BROWSER_EVIDENCE_PASS · ${engineerCommit}`);
console.log(`report: ${resolve(reportDir, "browser-evidence.json")}`);

async function captureViewport(browserInstance, viewport) {
  const name = `${viewport.width}x${viewport.height}`;
  const context = await browserInstance.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: viewport.deviceScaleFactor,
  });
  await context.addInitScript(() => {
    try {
      localStorage.clear();
    } catch {
      // about:blank has no storage origin; the script runs again on the target origin.
    }
  });
  await context.route("**/favicon.ico", (route) => route.fulfill({ status: 204, body: "" }));
  const page = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  const requestFailures = [];
  const httpErrors = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("requestfailed", (request) => requestFailures.push(`${request.method()} ${request.url()}`));
  page.on("response", (response) => {
    if (response.status() >= 400) httpErrors.push(`${response.status()} ${response.url()}`);
  });

  const url = `http://127.0.0.1:${port}/?debug=0&seed=${manifest.browserEvidence.fixedSeed}`;
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="infinite-mode-title"]', { state: "visible", timeout: 10_000 });
  await page.waitForSelector('[data-testid="infinite-start"]', { state: "visible", timeout: 10_000 });

  const initial = await page.evaluate(() => ({
    title: document.querySelector('[data-testid="infinite-mode-title"]')?.textContent ?? "",
    depth: document.querySelector('[data-testid="infinite-depth"]')?.textContent ?? "",
    highest: document.querySelector('[data-testid="infinite-highest"]')?.textContent ?? "",
    body: document.body.innerText,
  }));
  const startCenterHit = await centerHit(page, '[data-testid="infinite-start"]');
  await page.locator('[data-testid="infinite-start"]').click();
  await page.waitForSelector('[data-testid="infinite-session"]', { state: "visible", timeout: 10_000 });
  await page.waitForSelector(".battle-ui-root", { state: "visible", timeout: 10_000 });
  await page.waitForTimeout(800);

  const webgl2 = await page.evaluate(() => {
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
  const overlaps = await page.evaluate(() => {
    const session = document.querySelector('[data-testid="infinite-session"]');
    if (!(session instanceof HTMLElement)) return ["infinite-session missing"];
    const a = session.getBoundingClientRect();
    const selectors = [".battle-ui-intel", ".battle-ui-slots", ".battle-ui-draw-entry", ".battle-ui-lingji"];
    return selectors.flatMap((selector) => {
      const element = document.querySelector(selector);
      if (!(element instanceof HTMLElement)) return [];
      const b = element.getBoundingClientRect();
      const hit = a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      return hit ? [selector] : [];
    });
  });
  const infiniteSemantics =
    initial.title.trim() === "无限爬塔" &&
    initial.depth.includes("第 1 层") &&
    initial.highest.includes("0") &&
    !/(?:主线|主流程|主进度)[^\n]{0,20}\b\d+-\d+\b/.test(initial.body);

  const imagePath = join(imageDir, `${name}.png`);
  await page.screenshot({ path: imagePath });
  await context.close();
  return {
    name,
    viewport,
    initial,
    infiniteSemantics,
    startCenterHit,
    overlaps,
    webgl2,
    consoleErrors,
    pageErrors,
    requestFailures,
    httpErrors,
    screenshot: imagePath,
    screenshotSha256: sha256(imagePath),
  };
}

async function centerHit(page, selector) {
  return page.locator(selector).evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return hit === element || (hit instanceof Node && element.contains(hit));
  });
}

async function waitForServer(url) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (server.exitCode !== null) fail(`preview 提前退出 ${server.exitCode}:\n${serverOutput}`);
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Continue until bounded timeout.
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 250));
  }
  fail(`preview 未在时限内就绪:\n${serverOutput}`);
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
    try {
      if (statSync(candidatePath).isFile()) return candidatePath;
    } catch {
      // Continue.
    }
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
  if (server !== undefined && server.exitCode === null) server.kill("SIGTERM");
  if (worktreeAdded) spawnSync("git", ["worktree", "remove", "--force", candidate], { cwd: target, stdio: "ignore" });
  if (existsSync(temporaryRoot)) rmSync(temporaryRoot, { recursive: true, force: true });
}

function fail(message) {
  console.error(`✗ FAIL · ${message}`);
  process.exit(1);
}
