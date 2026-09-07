#!/usr/bin/env node
/** Supervisor-only, pre-lock API feasibility probe. Not B implementation or acceptance. */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const SOURCE = "0315713fe41f76db2575e1ac45aa77781070cf1b";
const PORT = 4184;
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const reportsRoot = resolve(root, "reports/cloud-background-ui-01/prelock-runtime");
mkdirSync(reportsRoot, { recursive: true });
const output = mkdtempSync(resolve(reportsRoot, "run-"));
const temporaryRoot = realpathSync(mkdtempSync(resolve(tmpdir(), "futa-cloud-prelock-runtime-")));
const candidate = resolve(temporaryRoot, "candidate");
const dist = resolve(temporaryRoot, "dist");
const report = {
  schemaVersion: 1,
  taskId: "CLOUD-BACKGROUND-UI-01",
  kind: "SUPERVISOR_PRELOCK_API_DIAGNOSTIC_NOT_PRODUCTION_B",
  sourceCommit: SOURCE,
  scriptSha256: hash(readFileSync(fileURLToPath(import.meta.url))),
  startedAt: new Date().toISOString(),
  pass: false,
  engineeringAuthorized: false,
  productionAcceptancePass: false,
  port: PORT,
  cases: {},
  errors: [],
  cleanup: { browserClosed: false, serverClosed: false, candidateRemoved: false, temporaryRootRemoved: false },
};
let browser;
let server;
let candidateAdded = false;
let currentCase = "initialization";
let page;
const heldRoutes = [];
const pendingRoutes = new Set();
let cancelRoutesReleased = false;
let fatal;

try {
  assert(git(root, ["rev-parse", "HEAD"]) === SOURCE, "Supervisor HEAD differs from fixed source");
  assert(git(root, ["remote", "get-url", "origin"]) === "https://github.com/donghaozheng0-hash/gaming.git", "Wrong repository");
  report.sourceTree = git(root, ["rev-parse", `${SOURCE}^{tree}`]);
  report.lockSha256 = hash(readFileSync(resolve(root, "package-lock.json")));
  for (const pkg of ["@babylonjs/core", "vite", "playwright-core"]) {
    assert(existsSync(resolve(root, "node_modules", pkg, "package.json")), `Missing installed ${pkg}`);
  }
  report.versions = Object.fromEntries(["@babylonjs/core", "vite", "playwright-core"].map((pkg) => [pkg, JSON.parse(readFileSync(resolve(root, "node_modules", pkg, "package.json"), "utf8")).version]));
  git(root, ["worktree", "add", "--detach", candidate, SOURCE]);
  candidateAdded = true;
  symlinkSync(resolve(root, "node_modules"), resolve(candidate, "node_modules"), "dir");
  const probeDir = resolve(candidate, "cloud-prelock-diagnostic");
  mkdirSync(probeDir);
  const pngs = [[200, 40, 40, 255], [40, 180, 70, 255], [30, 80, 210, 255], [210, 170, 30, 255]].map(makePng);
  pngs.forEach((data, i) => writeFileSync(resolve(probeDir, `probe-${i}.png`), data, { flag: "wx" }));
  writeFileSync(resolve(probeDir, "index.html"), '<!doctype html><html><head><meta charset="utf-8"><link rel="icon" href="data:,"><title>Supervisor pre-lock texture API diagnostic — NOT production B</title></head><body style="margin:0;background:#e8e2d4"><p>SUPERVISOR API DIAGNOSTIC — TEST SWATCHES, NOT PRODUCTION B</p><canvas id="probe" width="640" height="360" style="width:640px;height:360px"></canvas><script type="module" src="./main.ts"></script></body></html>', { flag: "wx" });
  const imports = [
    'import { Engine, Scene, Texture, FreeCamera, Vector3, Color3, StandardMaterial, CreatePlane } from "../src/app/babylon";',
    'import { EngineStore } from "@babylonjs/core/Engines/engineStore";',
    'import { loadGameConfig } from "../src/config";',
    'import { InfiniteRunController, createInitialInfiniteProgress } from "../src/game/infinite/InfiniteRunController";',
    'import { LocalInfiniteProgressStore } from "../src/app/LocalInfiniteProgressStore";',
    ...pngs.map((_, i) => `import asset${i} from "./probe-${i}.png?url";`),
    `(${browserHarness.toString()})();`,
  ].join("\n");
  writeFileSync(resolve(probeDir, "main.ts"), imports, { flag: "wx" });
  report.harnessSha256 = hash(Buffer.from(imports));
  report.testAssets = pngs.map((data, i) => ({ name: `probe-${i}.png`, width: 8, height: 8, sha256: hash(data), testOnly: true }));

  currentCase = "production Vite build of isolated diagnostic";
  console.log(`PREFLIGHT stage: ${currentCase}`);
  const { build, preview } = await import(resolve(root, "node_modules/vite/dist/node/index.js"));
  await build({ root: candidate, configFile: false, logLevel: "warn", build: { outDir: dist, emptyOutDir: false, assetsInlineLimit: 0, modulePreload: false, rollupOptions: { input: resolve(probeDir, "index.html") } } });
  currentCase = "server start";
  server = await preview({ root: candidate, configFile: false, logLevel: "warn", build: { outDir: dist }, preview: { host: "127.0.0.1", port: PORT, strictPort: true } });
  currentCase = "hardware browser launch";
  const { chromium } = await import(resolve(root, "node_modules/playwright-core/index.mjs"));
  const chrome = [process.env.CHROME_BIN, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium"].find((path) => path && existsSync(path));
  assert(chrome, "Chrome/Chromium not available");
  browser = await chromium.launch({ executablePath: chrome, headless: true, args: ["--use-angle=metal"] });
  report.chrome = browser.version();
  page = await browser.newPage({ viewport: { width: 700, height: 460 } });
  page.on("console", (message) => { if (message.type() === "error") report.errors.push({ case: currentCase, type: "console", message: message.text() }); });
  page.on("pageerror", (error) => report.errors.push({ case: currentCase, type: "page", message: error.message }));
  page.on("requestfailed", (request) => report.errors.push({ case: currentCase, type: "request", url: request.url(), message: request.failure()?.errorText }));
  page.on("response", (response) => { if (response.status() >= 400) report.errors.push({ case: currentCase, type: "http", url: response.url(), status: response.status() }); });
  await page.route(/\/assets\/probe-3-[^/]+\.png\?failure=1$/, (route) => route.fulfill({ status: 503, contentType: "text/plain", body: "SUPERVISOR EXPECTED TEXTURE LOAD FAILURE" }));
  await page.route(/\/assets\/probe-3-[^/]+\.png\?decode=1$/, (route) => route.fulfill({ status: 200, contentType: "image/png", body: "SUPERVISOR INVALID PNG BYTES" }));
  await page.route(/\/assets\/probe-[0-3]-[^/]+\.png\?cancel=1$/, async (route) => {
    if (!cancelRoutesReleased) await new Promise((release) => heldRoutes.push(release));
    const job = route.continue();
    pendingRoutes.add(job);
    try { await job; } finally { pendingRoutes.delete(job); }
  });
  await page.goto(`http://127.0.0.1:${PORT}/cloud-prelock-diagnostic/index.html`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => globalThis.__CLOUD_PRELOCK_DIAGNOSTIC__ !== undefined);
  report.gpu = await page.evaluate(() => globalThis.__CLOUD_PRELOCK_DIAGNOSTIC__.gpu);
  assert(report.gpu.webgl2 && !/swiftshader|llvmpipe|lavapipe|software/i.test(report.gpu.renderer), "Hardware WebGL2 required");

  currentCase = "four assets and cache ownership handoff";
  console.log(`PREFLIGHT stage: ${currentCase}`);
  report.cases.handoff = await page.evaluate(() => globalThis.__CLOUD_PRELOCK_DIAGNOSTIC__.handoff());
  const screenshot = await page.screenshot({ path: resolve(output, "diagnostic-texture-handoff.png") });
  report.screenshot = { name: "diagnostic-texture-handoff.png", sha256: hash(screenshot), kind: "TEST_SWATCH_DIAGNOSTIC_NOT_GAME" };
  report.cases.handoff.cleanup = await page.evaluate(() => globalThis.__CLOUD_PRELOCK_DIAGNOSTIC__.finishHandoff());

  currentCase = "expected HTTP 503 texture onError";
  console.log(`PREFLIGHT stage: ${currentCase}`);
  report.cases.failure = await page.evaluate(() => globalThis.__CLOUD_PRELOCK_DIAGNOSTIC__.failure());

  currentCase = "expected PNG decode onError";
  console.log(`PREFLIGHT stage: ${currentCase}`);
  report.cases.decodeFailure = await page.evaluate(() => globalThis.__CLOUD_PRELOCK_DIAGNOSTIC__.failure("decode"));

  currentCase = "cancel with real queued cache callbacks";
  console.log(`PREFLIGHT stage: ${currentCase}`);
  report.cases.cachedCancellation = await page.evaluate(() => globalThis.__CLOUD_PRELOCK_DIAGNOSTIC__.cachedCancellation());

  currentCase = "cancel before delayed network completion";
  console.log(`PREFLIGHT stage: ${currentCase}`);
  await page.evaluate(() => globalThis.__CLOUD_PRELOCK_DIAGNOSTIC__.startNetworkCancellation());
  const holdDeadline = Date.now() + 10000;
  while (heldRoutes.length < 4) {
    assert(Date.now() < holdDeadline, `Only ${heldRoutes.length}/4 cancellation requests reached browser route`);
    await new Promise((resolveWait) => setTimeout(resolveWait, 25));
  }
  report.cases.networkCancellation = await page.evaluate(() => globalThis.__CLOUD_PRELOCK_DIAGNOSTIC__.abortNetworkCancellation());
  cancelRoutesReleased = true;
  heldRoutes.splice(0).forEach((release) => release());
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(300);
  report.cases.networkCancellation.afterNetworkCompletion = await page.evaluate(() => globalThis.__CLOUD_PRELOCK_DIAGNOSTIC__.finishNetworkCancellation());
  report.expectedErrors = report.errors.filter((error) => (error.case === "expected HTTP 503 texture onError" || error.case === "expected PNG decode onError") && (error.type === "console" || error.type === "http"));
  report.unexpectedErrors = report.errors.filter((error) => !report.expectedErrors.includes(error));
  assert(report.expectedErrors.some((error) => error.type === "http" && error.status === 503), "Expected texture HTTP failure not observed");
  assert(report.unexpectedErrors.length === 0, `Unexpected browser errors: ${JSON.stringify(report.unexpectedErrors)}`);
  report.cases.finalEngineCleanup = await page.evaluate(() => globalThis.__CLOUD_PRELOCK_DIAGNOSTIC__.dispose());
  assert(git(candidate, ["diff", "--name-only"]) === "", "Frozen source tracked files changed");
  assert(git(candidate, ["diff", "--cached", "--name-only"]) === "", "Frozen source index changed");
  report.frozenSourceUnchanged = true;
  report.pass = true;
} catch (error) {
  fatal = error;
  report.failure = { stage: currentCase, message: error instanceof Error ? error.message : String(error), stack: error instanceof Error ? error.stack : undefined };
} finally {
  cancelRoutesReleased = true;
  heldRoutes.splice(0).forEach((release) => release());
  await Promise.allSettled([...pendingRoutes]);
  try { if (page && !page.isClosed()) await page.evaluate(() => globalThis.__CLOUD_PRELOCK_DIAGNOSTIC__?.dispose()); } catch (error) { report.cleanup.harnessError = String(error); }
  try { if (browser) await browser.close(); report.cleanup.browserClosed = true; } catch (error) { report.cleanup.browserError = String(error); }
  try { if (server) await new Promise((done, reject) => server.httpServer.close((error) => error ? reject(error) : done())); report.cleanup.serverClosed = true; } catch (error) { report.cleanup.serverError = String(error); }
  try {
    if (candidateAdded) git(root, ["worktree", "remove", "--force", candidate]);
    report.cleanup.candidateRemoved = !existsSync(candidate);
    assert(temporaryRoot.startsWith(`${realpathSync(tmpdir())}/futa-cloud-prelock-runtime-`), "Refusing unexpected temporary cleanup path");
    rmSync(temporaryRoot, { recursive: true });
    report.cleanup.temporaryRootRemoved = !existsSync(temporaryRoot);
  } catch (error) { report.cleanup.filesystemError = String(error); }
  report.pass &&= report.cleanup.browserClosed && report.cleanup.serverClosed && report.cleanup.candidateRemoved && report.cleanup.temporaryRootRemoved;
  report.status = report.pass ? "PRELOCK_API_FEASIBILITY_PASS" : "PRELOCK_API_FEASIBILITY_FAIL";
  report.finishedAt = new Date().toISOString();
  writeFileSync(resolve(output, "report.json"), `${JSON.stringify(report, null, 2)}\n`, { flag: "wx" });
  console.log(`${report.status}\n${resolve(output, "report.json")}`);
}
if (!report.pass) { if (fatal) console.error(fatal); process.exitCode = 1; }

function git(cwd, args) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")}: ${result.stderr || result.stdout}`);
  return result.stdout.trim();
}
function assert(condition, message) { if (!condition) throw new Error(message); }
function hash(data) { return createHash("sha256").update(data).digest("hex"); }
function makePng(rgba) {
  function crc32(data) {
    let crc = 0xffffffff;
    for (const byte of data) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1)); }
    return (crc ^ 0xffffffff) >>> 0;
  }
  function chunk(name, data) {
    const tag = Buffer.from(name); const size = Buffer.alloc(4); size.writeUInt32BE(data.length);
    const checksum = Buffer.alloc(4); checksum.writeUInt32BE(crc32(Buffer.concat([tag, data])));
    return Buffer.concat([size, tag, data, checksum]);
  }
  const header = Buffer.alloc(13); header.writeUInt32BE(8, 0); header.writeUInt32BE(8, 4); header[8] = 8; header[9] = 6;
  const row = Buffer.concat([Buffer.from([0]), ...Array.from({ length: 8 }, () => Buffer.from(rgba))]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(Buffer.concat(Array.from({ length: 8 }, () => row)))), chunk("IEND", Buffer.alloc(0))]);
}

function browserHarness() {
  // Temporary concept probe only: the production Runtime/controller/UI are not patched.
  const urls = [asset0, asset1, asset2, asset3];
  const canvas = document.querySelector("#probe");
  const engine = new Engine(canvas, true, { preserveDrawingBuffer: true });
  const gl = canvas.getContext("webgl2");
  const debug = gl?.getExtension("WEBGL_debug_renderer_info");
  const gpu = { webgl2: gl !== null, renderer: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER) };
  EngineStore.UseFallbackTexture = false;
  const config = loadGameConfig();
  let activeScene;
  let networkCase;
  const allLeases = new Set();
  const count = () => ({ scenes: engine.scenes.length, cache: engine.getLoadedTexturesCache().length });
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const pause = (ms) => new Promise((resolvePause) => setTimeout(resolvePause, ms));
  async function waitFor(predicate) {
    for (let i = 0; i < 400; i++) { if (predicate()) return; await pause(10); }
    throw new Error("Diagnostic callback deadline exceeded");
  }
  function controllerProbe() {
    const data = new Map(); const writes = [];
    const storage = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value); writes.push({ key, value }); } };
    const store = new LocalInfiniteProgressStore(storage);
    store.save(createInitialInfiniteProgress(config));
    const controller = new InfiniteRunController({ config, baseSeed: 1, progress: store.load(config), persist: (progress) => store.save(progress) });
    const state = () => ({ snapshot: controller.snapshot(), serializedStore: [...data], persistWrites: [...writes] });
    return { controller, state, before: state() };
  }
  function acquire(assetUrls, signal, audit) {
    const textures = [];
    let terminal = false;
    let remaining = assetUrls.length;
    let releaseDone = false;
    const release = () => { if (releaseDone) return; releaseDone = true; textures.forEach((texture) => texture.dispose()); allLeases.delete(release); };
    allLeases.add(release);
    return new Promise((resolveLease, rejectLease) => {
      const abort = () => { if (terminal) return; terminal = true; signal.removeEventListener("abort", abort); release(); audit.aborted = true; rejectLease(new DOMException("Diagnostic asset preparation cancelled", "AbortError")); };
      if (signal.aborted) { abort(); return; }
      signal.addEventListener("abort", abort, { once: true });
      assetUrls.forEach((url, index) => {
        const loaded = () => {
          audit.events.push({ type: "onLoad", index, afterTerminal: terminal, afterAbort: signal.aborted });
          if (terminal) return;
          remaining--;
          if (remaining === 0) { terminal = true; signal.removeEventListener("abort", abort); resolveLease({ textures, release }); }
        };
        const failed = (message) => {
          audit.events.push({ type: "onError", index, message, afterTerminal: terminal, afterAbort: signal.aborted });
          if (terminal) return;
          terminal = true; signal.removeEventListener("abort", abort); release(); rejectLease(new Error(`Texture onError: ${message}`));
        };
        const texture = new Texture(url, engine, { noMipmap: true, invertY: false, samplingMode: Texture.NEAREST_SAMPLINGMODE, useSRGBBuffer: false, onLoad: loaded, onError: failed });
        textures.push(texture);
        if (releaseDone) texture.dispose();
      });
    });
  }
  function assertUnchanged(probe, baseline) {
    check(same(probe.before, probe.state()), "Real controller snapshot or progress store changed before beginBattle");
    check(same(count(), baseline), `Resource baseline changed: ${JSON.stringify(count())}`);
  }
  globalThis.__CLOUD_PRELOCK_DIAGNOSTIC__ = {
    gpu,
    async handoff() {
      const baseline = count(); const audit = { events: [] }; const probe = controllerProbe();
      const lease = await acquire(urls, new AbortController().signal, audit);
      check(audit.events.length === 4 && audit.events.every((event) => event.type === "onLoad"), "Not all four assets loaded explicitly");
      check(lease.textures.every((texture) => texture.getScene() === null && texture.isReady()), "Engine-owned preload unexpectedly created Scene ownership");
      check(count().scenes === baseline.scenes && count().cache === baseline.cache + 4, "Preload cache count mismatch");
      check(same(probe.before, probe.state()), "Controller started before asset barrier");
      const beforeBegin = probe.state();
      const spec = probe.controller.beginBattle();
      const afterBegin = probe.state();
      activeScene = new Scene(engine);
      const camera = new FreeCamera("diagnostic-camera", new Vector3(0, 0, -10), activeScene); camera.setTarget(Vector3.Zero());
      camera.mode = 1; camera.orthoLeft = -5; camera.orthoRight = 5; camera.orthoTop = 2.8; camera.orthoBottom = -2.8;
      const sceneTextures = []; const handoffEvents = [];
      await Promise.all(urls.map((url, index) => new Promise((resolveTexture, rejectTexture) => {
        const texture = new Texture(url, activeScene, { noMipmap: true, invertY: false, samplingMode: Texture.NEAREST_SAMPLINGMODE, useSRGBBuffer: false, onLoad: () => { handoffEvents.push(index); resolveTexture(); }, onError: (message) => rejectTexture(new Error(message)) });
        sceneTextures.push(texture);
      })));
      const cacheShared = sceneTextures.map((texture, index) => texture.getInternalTexture() === lease.textures[index].getInternalTexture());
      const refsBeforeRelease = sceneTextures.map((texture) => texture.getInternalTexture()._references);
      check(cacheShared.every(Boolean), "Scene texture did not reuse preload cache");
      check(refsBeforeRelease.every((value) => value === 2), "Expected two owners before lease release");
      const meshes = sceneTextures.map((texture, index) => {
        const plane = CreatePlane(`diagnostic-swatch-${index}`, { size: 1.8 }, activeScene); plane.position.x = -3 + index * 2;
        const material = new StandardMaterial(`diagnostic-material-${index}`, activeScene); material.disableLighting = true; material.emissiveColor = Color3.White(); material.diffuseTexture = texture; plane.material = material; return plane;
      });
      lease.release();
      const refsAfterRelease = sceneTextures.map((texture) => texture.getInternalTexture()._references);
      check(refsAfterRelease.every((value) => value === 1), "Scene ownership lost after preload release");
      const pixels = await Promise.all(sceneTextures.map(async (texture) => Array.from((await texture.readPixels()).slice(0, 4))));
      check(same(pixels, [[200, 40, 40, 255], [40, 180, 70, 255], [30, 80, 210, 255], [210, 170, 30, 255]]), "GPU pixels corrupted after lease handoff");
      await Promise.all(meshes.map((mesh) => mesh.material.forceCompilationAsync(mesh)));
      activeScene.render();
      return { baseline, afterLeaseRelease: count(), beforeBegin, afterBegin, spec, urls, audit, handoffEvents, cacheShared, refsBeforeRelease, refsAfterRelease, gpuPixelsAfterLeaseRelease: pixels, sceneAliveAfterLeaseRelease: !activeScene.isDisposed, fallbackDisabled: !EngineStore.UseFallbackTexture };
    },
    finishHandoff() { activeScene.dispose(); activeScene = undefined; const final = count(); check(final.scenes === 0 && final.cache === 0, "Scene cleanup did not restore engine baseline"); return final; },
    async failure(query = "failure") {
      const baseline = count(); const probe = controllerProbe(); const audit = { events: [] }; let error;
      try { await acquire(urls.map((url) => `${url}?${query}=1`), new AbortController().signal, audit); probe.controller.beginBattle(); } catch (caught) { error = String(caught); }
      await pause(100);
      check(error?.includes("Texture onError"), "HTTP failure was not rejected by Texture onError");
      check(audit.events.some((event) => event.type === "onError" && event.index === 3), "Blocked PNG onError absent");
      assertUnchanged(probe, baseline);
      return { baseline, final: count(), audit, error, before: probe.before, after: probe.state(), beginBattleCalled: false, fallbackDisabled: !EngineStore.UseFallbackTexture };
    },
    async cachedCancellation() {
      const initial = count(); const warm = await acquire(urls, new AbortController().signal, { events: [] }); const baseline = count();
      const probe = controllerProbe(); const audit = { events: [] }; const aborter = new AbortController();
      const pending = acquire(urls, aborter.signal, audit).then(() => { probe.controller.beginBattle(); return "unexpected begin"; }, (error) => error.name);
      aborter.abort();
      const rejection = await pending;
      await waitFor(() => audit.events.length === 4);
      check(rejection === "AbortError", "Cancellation did not reject");
      check(audit.events.every((event) => event.type === "onLoad" && event.afterAbort), "Expected real cached late onLoad callbacks did not arrive");
      assertUnchanged(probe, baseline);
      warm.release(); check(same(count(), initial), "Warm lease cleanup leaked");
      return { initial, baselineWithWarmLease: baseline, final: count(), rejection, audit, before: probe.before, after: probe.state(), beginBattleCalled: false };
    },
    startNetworkCancellation() {
      const probe = controllerProbe(); const aborter = new AbortController(); const audit = { events: [] }; const baseline = count();
      const pending = acquire(urls.map((url) => `${url}?cancel=1`), aborter.signal, audit).then(() => { probe.controller.beginBattle(); return "unexpected begin"; }, (error) => error.name);
      networkCase = { probe, aborter, audit, baseline, pending };
    },
    async abortNetworkCancellation() {
      networkCase.aborter.abort(); const rejection = await networkCase.pending;
      check(rejection === "AbortError", "Network cancellation did not reject");
      assertUnchanged(networkCase.probe, networkCase.baseline);
      return { baseline: networkCase.baseline, atAbort: count(), before: networkCase.probe.before, rejection };
    },
    finishNetworkCancellation() {
      assertUnchanged(networkCase.probe, networkCase.baseline);
      return { final: count(), after: networkCase.probe.state(), audit: networkCase.audit, beginBattleCalled: false, lateNetworkCannotResurrectNodes: true };
    },
    dispose() { allLeases.forEach((release) => release()); activeScene?.dispose(); activeScene = undefined; const beforeEngineDispose = count(); engine.dispose(); return { beforeEngineDispose, engineDisposed: engine.isDisposed }; },
  };
}
