#!/usr/bin/env node
/** Trusted repeatable rendering diagnostic; frozen combat snapshots, not device certification. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir, platform, arch, cpus } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
assert(args.length === 0 || (args.length === 2 && args[0] === "--target"), "Usage: --target <checkout>");
const target = args.length ? realpathSync(resolve(args[1])) : root;
const source = "0315713fe41f76db2575e1ac45aa77781070cf1b";
const git = (at, values, encoding = "utf8") => execFileSync("git", values, { cwd: at, encoding, maxBuffer: 128 * 1024 * 1024, env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" } });
const commit = git(target, ["rev-parse", "HEAD"]).trim();
assert.equal(git(target, ["remote", "get-url", "origin"]).trim(), "https://github.com/donghaozheng0-hash/gaming.git");
assert.equal(git(target, ["diff", "HEAD", "--", "src", "package.json", "package-lock.json", "vite.config.ts"]).trim(), "", "Target implementation/build config must be committed");
const outputBase = resolve(root, "reports/cloud-background-ui-01/prelock-performance");
mkdirSync(outputBase, { recursive: true });
const output = mkdtempSync(resolve(outputBase, "run-"));
const temp = realpathSync(mkdtempSync(resolve(tmpdir(), "futa-cloud-performance-")));
const candidate = resolve(temp, "candidate");
mkdirSync(candidate);
const sha = (value) => createHash("sha256").update(value).digest("hex");
const report = { taskId: "CLOUD-BACKGROUND-UI-01", kind: "FROZEN_PRODUCTION_SCENE_RENDER_DIAGNOSTIC", sourceCommit: source, measuredCommit: commit, measuredTree: git(target, ["rev-parse", "HEAD^{tree}"]).trim(), sourceBaseline: commit === source, startedAt: new Date().toISOString(), scriptSha256: sha(readFileSync(fileURLToPath(import.meta.url))), host: { platform: platform(), arch: arch(), cpu: cpus()[0]?.model }, pass: false, productionUserJourney: false, includesSimulationCpu: false, gpuTimeMeasured: false, wechatDeviceClaim: false, samples: [], errors: [], cleanup: {} };
let browser; let server;
try {
  execFileSync("tar", ["-xf", "-", "-C", candidate], { input: git(target, ["archive", commit], null) });
  assert.equal(sha(readFileSync(resolve(candidate, "package-lock.json"))), sha(readFileSync(resolve(root, "package-lock.json"))), "Dependency lock differs from supervisor");
  symlinkSync(resolve(root, "node_modules"), resolve(candidate, "node_modules"), "dir");
  const harness = resolve(candidate, "cloud-performance-diagnostic"); mkdirSync(harness);
  writeFileSync(resolve(harness, "index.html"), '<!doctype html><html><head><link rel="icon" href="data:,"></head><body style="margin:0"><canvas style="display:block;width:100vw;height:100vh" id="game"></canvas><script type="module" src="./main.ts"></script></body></html>', { flag: "wx" });
  const code = [
    'import {Engine} from "../src/app/babylon";',
    'import {SceneInstrumentation} from "@babylonjs/core/Instrumentation/sceneInstrumentation";',
    'import {loadGameConfig} from "../src/config";',
    'import {InfiniteRunController,createInitialInfiniteProgress,deriveMapGenerationSpec} from "../src/game/infinite/InfiniteRunController";',
    'import {assembleBattle} from "../src/game/battle/combat/assembleBattle";',
    'import {createBattleScene} from "../src/render/battleScene";',
    `(${harnessMain.toString()})();`,
  ].join("\n");
  writeFileSync(resolve(harness, "main.ts"), code, { flag: "wx" });
  report.harnessSha256 = sha(code);
  const { build, preview } = await import(resolve(root, "node_modules/vite/dist/node/index.js"));
  const dist = resolve(temp, "dist");
  await build({ root: candidate, configFile: resolve(candidate, "vite.config.ts"), logLevel: "warn", build: { outDir: dist, emptyOutDir: false, rollupOptions: { input: resolve(harness, "index.html") } } });
  server = await preview({ root: candidate, configFile: false, logLevel: "warn", build: { outDir: dist }, preview: { host: "127.0.0.1", port: 4185, strictPort: true } });
  const { chromium } = await import(resolve(root, "node_modules/playwright-core/index.mjs"));
  const chrome = [process.env.CHROME_BIN, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find((path) => path && existsSync(path));
  assert(chrome, "Chrome missing");
  browser = await chromium.launch({ executablePath: chrome, headless: true, args: ["--use-angle=metal"] });
  report.chrome = browser.version();
  for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    page.on("pageerror", (error) => report.errors.push({ type: "page", message: error.message }));
    page.on("console", (message) => { if (message.type() === "error") report.errors.push({ type: "console", message: message.text() }); });
    page.on("requestfailed", (request) => report.errors.push({ type: "request", url: request.url(), error: request.failure() }));
    page.on("response", (response) => { if (response.status() >= 400) report.errors.push({ type: "http", url: response.url(), status: response.status() }); });
    await page.goto("http://127.0.0.1:4185/cloud-performance-diagnostic/index.html", { waitUntil: "networkidle" });
    for (const phase of ["prep", "combat"]) {
      for (let round = 1; round <= 3; round++) {
        console.log(`PERFORMANCE ${viewport.width}x${viewport.height} ${phase} round ${round}/3`);
        const result = await page.evaluate((phase) => globalThis.__CLOUD_PERF__.sample(phase), phase);
        assert(result.gpu.webgl2 && !/swiftshader|llvmpipe|software/i.test(result.gpu.renderer), "Hardware WebGL2 required");
        assert.equal(result.phase, phase);
        assert.deepEqual(result.cleanup, { scenes: 0, cache: 0 });
        report.samples.push({ viewport, round, ...result });
      }
    }
    await page.close();
  }
  assert.equal(report.errors.length, 0, JSON.stringify(report.errors));
  assert.equal(report.samples.length, 12);
  report.pass = true;
} catch (error) { report.failure = String(error?.stack ?? error); }
finally {
  try { await browser?.close(); report.cleanup.browserClosed = true; } catch (error) { report.cleanup.browserError = String(error); }
  try { if (server) await new Promise((yes, no) => server.httpServer.close((error) => error ? no(error) : yes())); report.cleanup.serverClosed = true; } catch (error) { report.cleanup.serverError = String(error); }
  try { assert(temp.startsWith(`${realpathSync(tmpdir())}/futa-cloud-performance-`)); rmSync(temp, { recursive: true }); report.cleanup.temporaryRemoved = !existsSync(temp); } catch (error) { report.cleanup.filesystemError = String(error); }
  report.pass &&= report.cleanup.browserClosed && report.cleanup.serverClosed && report.cleanup.temporaryRemoved;
  report.finishedAt = new Date().toISOString();
  report.status = report.pass ? "RENDER_PERFORMANCE_MEASUREMENT_PASS" : "RENDER_PERFORMANCE_MEASUREMENT_FAIL";
  writeFileSync(resolve(output, "report.json"), JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
  console.log(`${report.status}\n${resolve(output, "report.json")}`);
}
if (!report.pass) process.exitCode = 1;

function harnessMain() {
  const canvas = document.querySelector("#game");
  const engine = new Engine(canvas, true); engine.resize();
  const gl = canvas.getContext("webgl2"); const extension = gl?.getExtension("WEBGL_debug_renderer_info");
  const gpu = { webgl2: gl !== null, renderer: extension ? gl.getParameter(extension.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER) };
  const frame = () => new Promise((resolveFrame) => requestAnimationFrame(resolveFrame));
  const summarize = (values) => { const sorted = [...values].sort((a, b) => a - b); return { p50: sorted[Math.ceil(sorted.length * .5) - 1], p95: sorted[Math.ceil(sorted.length * .95) - 1], max: sorted.at(-1) }; };
  globalThis.__CLOUD_PERF__ = { async sample(phase) {
    const config = loadGameConfig();
    const controller = new InfiniteRunController({ config, baseSeed: 1, progress: createInitialInfiniteProgress(config), persist: () => { throw new Error("Unexpected persistence during render diagnostic"); } });
    const spec = controller.beginBattle(); const mapGeneration = deriveMapGenerationSpec(config, spec);
    const assembly = assembleBattle({ config, seed: spec.seed, requiredPower: spec.encounterPower, playerPower: spec.playerPower, poolId: mapGeneration.poolId, mapGeneration, levelId: spec.battleId });
    const scene = createBattleScene(engine, { config, map: assembly.map, simulation: assembly.simulation, bus: assembly.bus, loadout: assembly.loadout });
    const instrumentation = new SceneInstrumentation(scene);
    assembly.battle.start();
    const simulatedTimeMs = phase === "combat" ? config.balance.battle.preparationSeconds * 1000 + 5000 : 0;
    for (let elapsed = 0; elapsed < simulatedTimeMs; elapsed += 50) assembly.battle.tick(50);
    if (assembly.battle.phase !== phase) throw new Error(`Expected ${phase}, actual ${assembly.battle.phase}`);
    await scene.whenReadyAsync();
    if (scene.textures.some((texture) => texture.loadingError)) throw new Error("Texture error in performance scene");
    for (let i = 0; i < 120; i++) { await frame(); scene.render(); }
    const cpuMs = []; const rafMs = []; const calls = []; let last = await frame();
    const resources = { meshes: scene.meshes.length, materials: scene.materials.length, textures: scene.textures.length, transforms: scene.transformNodes.length, internalTextures: engine.getLoadedTexturesCache().length };
    for (let i = 0; i < 300; i++) {
      const now = await frame(); rafMs.push(now - last); last = now;
      const start = performance.now(); scene.render(); cpuMs.push(performance.now() - start); calls.push(instrumentation.drawCallsCounter.current);
    }
    const result = { seed: 1, phase: assembly.battle.phase, simulatedTimeMs, combatSnapshot: assembly.simulation.snapshot(), gpu, warmupFrames: 120, sampleFrames: 300, cpuRenderMs: summarize(cpuMs), rafIntervalMs: summarize(rafMs), drawCalls: summarize(calls), resources, raw: { cpuMs, rafMs, drawCalls: calls } };
    instrumentation.dispose(); scene.dispose();
    result.cleanup = { scenes: engine.scenes.length, cache: engine.getLoadedTexturesCache().length };
    return result;
  } };
}
