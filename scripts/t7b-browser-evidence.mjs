#!/usr/bin/env node
/**
 * T7b 可信浏览器证据生成器。
 *
 * 在 supervisor-owned fresh I checkout 中：
 * 1) 在 build 前注入仅存在于临时 checkout 的监督入口，与真实游戏一起打进 production bundle；
 * 2) 只通过同一个 Vite preview 运行真实游戏 smoke 与雷/冰/毒/延迟四案；
 * 3) 两种 viewport 逐案截图并现场核对非空 state diff ↔ 完整 event results ↔
 *    可投影 Babylon metadata、WebGL2 和清理。
 */
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { once } from "node:events";
import { resolve } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const args = parseArgs(process.argv.slice(2));
for (const key of ["candidate", "output", "source", "supervisor", "engineer", "tree"]) {
  if (args[key] === undefined) fail(`缺少 --${key}`);
}

const candidate = resolve(args.candidate);
const output = resolve(args.output);
ensureDirectory(output);
const requireFromCandidate = createRequire(resolve(candidate, "package.json"));
const { chromium } = requireFromCandidate("playwright-core");
const vite = resolve(candidate, "node_modules/.bin/vite");
const browserMode = normalizeBrowserMode(args["browser-mode"] ?? "headless");
const chromePath = findChrome(args.chrome, chromium);
const productionPort = 41731;
const productionUrl = `http://127.0.0.1:${productionPort}/?seed=1&debug=0`;
const evidenceUrl = `http://127.0.0.1:${productionPort}/t7b-evidence.html?seed=1`;
const startedAt = new Date().toISOString();

writeHarness();
run("npm", ["run", "check"], candidate);
run(vite, [
  "build",
  "--config",
  resolve(candidate, ".t7b-evidence.vite.config.mjs"),
], candidate);
const evidenceBundlePath = resolve(candidate, "dist/t7b-evidence.html");
if (!existsSync(evidenceBundlePath)) {
  fail("production build 未生成 dist/t7b-evidence.html");
}
const buildSha256 = hashDirectory(resolve(candidate, "dist"));

const preview = launch(vite, [
  "preview",
  "--host",
  "127.0.0.1",
  "--port",
  String(productionPort),
  "--strictPort",
]);

let browser;
try {
  await Promise.all([
    waitFor(productionUrl, preview, "production entry"),
    waitFor(evidenceUrl, preview, "production evidence entry"),
  ]);
  browser = await chromium.launch({
    executablePath: chromePath,
    headless: browserMode === "headless",
    args: [
      "--autoplay-policy=no-user-gesture-required",
      "--disable-background-timer-throttling",
      "--disable-backgrounding-occluded-windows",
      "--disable-renderer-backgrounding",
      "--enable-gpu",
      "--ignore-gpu-blocklist",
    ],
  });

  const captures = [];
  const allErrors = {
    console: [],
    page: [],
    request: [],
    http: [],
    unhandledRejections: 0,
    webglContextLost: 0,
  };
  const bindings = [];
  const gpuReports = [];
  let effectNodesAfterCleanup = 0;
  let webgl2 = true;

  for (const viewport of [
    { width: 1280, height: 720, deviceScaleFactor: 1 },
    { width: 390, height: 844, deviceScaleFactor: 1 },
  ]) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: viewport.deviceScaleFactor,
    });
    await context.addInitScript(() => {
      window.__T7B_UNHANDLED_REJECTIONS__ = 0;
      window.__T7B_WEBGL_CONTEXT_LOST__ = 0;
      window.addEventListener("unhandledrejection", () => {
        window.__T7B_UNHANDLED_REJECTIONS__ += 1;
      });
      window.addEventListener("webglcontextlost", () => {
        window.__T7B_WEBGL_CONTEXT_LOST__ += 1;
      }, true);
    });
    try {
      const productionPage = await context.newPage();
      monitor(productionPage, allErrors);
      await productionPage.goto(productionUrl, { waitUntil: "networkidle" });
      await productionPage.waitForSelector("#game-canvas", { state: "visible" });
      await productionPage.waitForTimeout(750);
      const productionGpu = await gpuInfo(productionPage, "#game-canvas");
      webgl2 &&= productionGpu.webgl2;
      await collectWindowErrors(productionPage, allErrors);
      captures.push(
        await screenshot(
          productionPage,
          `browser-production-${viewport.width}x${viewport.height}.png`,
          viewport,
          ["production"],
        ),
      );
      await productionPage.close();

      const evidencePage = await context.newPage();
      monitor(evidencePage, allErrors);
      await evidencePage.goto(evidenceUrl, { waitUntil: "networkidle" });
      await evidencePage.waitForFunction(() => window.__T7B_PROOF__?.ready === true);
      const evidenceGpu = await gpuInfo(evidencePage, "canvas");
      webgl2 &&= evidenceGpu.webgl2;
      const proof = await evidencePage.evaluate(() => window.__T7B_PROOF__);
      if (proof.seed !== 1 || proof.bundleMode !== "production") {
        fail(`监督入口绑定错误: seed=${proof.seed}, bundleMode=${proof.bundleMode}`);
      }
      gpuReports.push({ viewport, production: productionGpu, evidence: evidenceGpu });
      bindings.push(
        ...proof.cases.map((item) => ({
          ...item,
          viewport,
        })),
      );
      for (const effectKind of [
        "fusion:thunder",
        "fusion:ice",
        "fusion:poison",
        "delayed_aoe",
      ]) {
        captures.push(
          await screenshotElement(
            evidencePage,
            `[data-effect-kind="${effectKind}"]`,
            `browser-${safeName(effectKind)}-${viewport.width}x${viewport.height}.png`,
            viewport,
            effectKind,
          ),
        );
      }
      effectNodesAfterCleanup += await evidencePage.evaluate(() => window.__T7B_CLEANUP__());
      await collectWindowErrors(evidencePage, allErrors);
      await evidencePage.close();
    } finally {
      await context.close();
    }
  }

  const requiredKinds = [
    "fusion:thunder",
    "fusion:ice",
    "fusion:poison",
    "delayed_aoe",
  ];
  const requiredViewportKeys = new Set(["1280x720", "390x844"]);
  const bindingCoverageComplete = requiredKinds.every((effectKind) => {
    const matches = bindings.filter((binding) => binding.effectKind === effectKind);
    return (
      matches.length === 2 &&
      new Set(matches.map((binding) => viewportKey(binding.viewport))).size === 2 &&
      matches.every((binding) => requiredViewportKeys.has(viewportKey(binding.viewport)))
    );
  });
  const captureCoverageComplete =
    captures.length === 10 &&
    captures.every(
      (capture) =>
        capture.bytes > 0 &&
        /^[a-f0-9]{64}$/.test(capture.sha256) &&
        requiredViewportKeys.has(viewportKey(capture.viewport)),
    ) &&
    captures.filter((capture) => capture.cases.length === 1 && capture.cases[0] === "production")
      .length === 2 &&
    requiredKinds.every((effectKind) => {
      const matches = captures.filter(
        (capture) =>
          capture.captureType === "element" &&
          capture.cases.length === 1 &&
          capture.cases[0] === effectKind,
      );
      return (
        matches.length === 2 &&
        new Set(matches.map((capture) => viewportKey(capture.viewport))).size === 2
      );
    });
  const pass =
    webgl2 &&
    effectNodesAfterCleanup === 0 &&
    bindingCoverageComplete &&
    captureCoverageComplete &&
    bindings.length === 8 &&
    bindings.every(
      (binding) =>
        binding.seed === 1 &&
        binding.effectInstanceIdValid === true &&
	        binding.eventStateBound === true &&
	        binding.eventMetadataBound === true &&
	        binding.targetSetExact === true &&
	        binding.relatedEventsEnvelopeValid === true &&
	        binding.damageOwnerUnique === true &&
	        binding.createdNodeAccountingValid === true &&
	        binding.pixelVisibilityValid === true &&
	        binding.pixelDifferenceCount >= 4 &&
	        binding.stateChangeCount > 0 &&
	        binding.resultCount > 0 &&
	        binding.visibleNodeCount > 0,
    ) &&
    allErrors.console.length === 0 &&
    allErrors.page.length === 0 &&
    allErrors.request.length === 0 &&
    allErrors.http.length === 0 &&
    allErrors.unhandledRejections === 0 &&
    allErrors.webglContextLost === 0;

  const report = {
    schemaVersion: 1,
    sourceCommit: args.source,
    supervisorCommit: args.supervisor,
    engineerCommit: args.engineer,
    engineerTree: args.tree,
    startedAt,
    completedAt: new Date().toISOString(),
    pass,
    seed: 1,
    bundleMode: "production",
    productionUrl,
    evidenceUrl,
    buildSha256,
    buildEntryPoints: ["index.html", "t7b-evidence.html"],
    browser: {
      mode: browserMode,
      executablePath: chromePath,
      version: await browser.version(),
      webgl2,
      gpuReports,
    },
    consoleErrors: allErrors.console.length,
    pageErrors: allErrors.page.length,
    requestFailures: allErrors.request.length,
    firstPartyHttpErrors: allErrors.http.length,
    unhandledRejections: allErrors.unhandledRejections,
    webglContextLost: allErrors.webglContextLost,
    effectNodesAfterCleanup,
    bindingCoverageComplete,
    captureCoverageComplete,
    effectBindings: bindings,
    captures,
    diagnostics: allErrors,
  };
  safeWriteJson(resolve(output, "browser-evidence.json"), report);
  if (!pass) fail(`浏览器证据未通过: ${JSON.stringify(report.diagnostics)}`);
  console.log("✓ PASS · T7b production/browser evidence");
} finally {
  try {
    if (browser !== undefined) await browser.close();
  } finally {
    await stop(preview, "vite preview");
  }
}

function writeHarness() {
  writeFileSync(
    resolve(candidate, "t7b-evidence.html"),
    [
      "<!doctype html>",
      '<html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
      "<title>T7b Supervisor Evidence</title>",
      "<style>body{margin:0;background:#ece5d6;color:#211f1a;font:16px system-ui}h1{margin:10px 16px}.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;padding:10px}.card{position:relative;min-height:310px;border:2px solid #2d302c;background:#dcd2bd;overflow:hidden}.card b{position:absolute;z-index:2;left:8px;top:6px;background:#ece5d6cc;padding:3px 7px}.card canvas{width:100%;height:310px;display:block}@media(max-width:600px){.grid{grid-template-columns:1fr}.card{min-height:240px}.card canvas{height:240px}}</style>",
      '</head><body><h1>T7b 符特效监督证据 · production bundle · seed=1</h1><main class="grid" id="grid"></main><script type="module" src="/t7b-evidence.ts"></script></body></html>',
    ].join(""),
  );
  writeFileSync(resolve(candidate, "t7b-evidence.ts"), harnessSource());
  writeFileSync(
    resolve(candidate, ".t7b-evidence.vite.config.mjs"),
    [
      'import { resolve } from "node:path";',
      'import { defineConfig, mergeConfig } from "vite";',
      'import baseConfig from "./vite.config.ts";',
      "",
      "export default defineConfig((env) => {",
      '  const resolvedBase = typeof baseConfig === "function" ? baseConfig(env) : baseConfig;',
      "  return mergeConfig(resolvedBase, {",
      "    plugins: [{",
      '      name: "t7b-neutralize-baseline-favicon",',
      "      transformIndexHtml() {",
      '        return [{ tag: "link", attrs: { rel: "icon", href: "data:," }, injectTo: "head" }];',
      "      },",
      "    }],",
      "    build: {",
      "      rollupOptions: {",
      "        input: {",
      '          main: resolve(process.cwd(), "index.html"),',
      '          t7bEvidence: resolve(process.cwd(), "t7b-evidence.html"),',
      "        },",
      "      },",
      "    },",
      "  });",
      "});",
      "",
    ].join("\n"),
  );
}

function harnessSource() {
  return String.raw`
import { Engine, Matrix, Vector3 } from "@babylonjs/core";
import { loadGameConfig } from "/src/config/index.ts";
import { CombatSimulation } from "/src/game/battle/combat/CombatSimulation.ts";
import { createRng } from "/src/game/battle/map/rng.ts";
import { EventBus } from "/src/game/events/EventBus.ts";
import { createBattleScene } from "/src/render/battleScene.ts";

const SEED = Number(new URLSearchParams(location.search).get("seed"));
if (SEED !== 1) throw new Error("T7b supervisor harness requires seed=1");
const specs = [
  { label: "雷 · 连锁", runeId: "fen_tian", fusionId: "thunder", effectKind: "fusion:thunder", count: 4, steps: 1 },
  { label: "冰 · 墨晕", runeId: "liao_yuan", fusionId: "ice", effectKind: "fusion:ice", count: 3, steps: 1 },
  { label: "毒 · 墨点", runeId: "fen_tian", fusionId: "poison", effectKind: "fusion:poison", count: 2, steps: 31 },
  { label: "落焰 · 延迟", runeId: "luo_yan", fusionId: null, effectKind: "delayed_aoe", count: 3, steps: 31 },
];
const runtimes = [];
const proof = [];
for (const spec of specs) {
  const card = document.createElement("section");
  card.className = "card";
  card.dataset.effectKind = spec.effectKind;
  const label = document.createElement("b");
  label.textContent = spec.label;
  const canvas = document.createElement("canvas");
  card.append(label, canvas);
  document.querySelector("#grid").append(card);
  const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
  Object.defineProperty(engine, "getDeltaTime", {
    value: () => 1000 / 60,
    configurable: true,
  });
  engine.resize();
  const config = structuredClone(loadGameConfig());
  config.balance.damageFormula.xiangshengMultipliers.generated = 1;
  config.balance.damageFormula.xiangshengMultipliers.presence = 1;
  config.balance.damageFormula.xiangshengMultipliers.neutral = 1;
  config.balance.damageFormula.xiangshengMultipliers.mismatched = 1;
  for (const monster of config.monsters.monsters) {
    monster.defaultElements = ["fire"];
    monster.hpCoefficientR = 50;
    monster.shieldCoefficientR = 0;
    monster.speedUnitsPerSecond = 1;
    monster.onDeath = null;
  }
  const rune = config.runes.runes.find((item) => item.id === spec.runeId);
  rune.attackSpeedPerSecond = 0.001;
  const waveTemplate = config.waves.waveTemplates.find((item) => item.id === "normal_7_wave");
  waveTemplate.waves = [{
    index: 1,
    startTimeSeconds: 0,
    entries: [{ monsterPoolIds: ["normal_yaobing"], totalCount: spec.count, label: "browser-proof" }],
    spawnIntervalSeconds: 0,
    designPurpose: "browser-proof",
    specialRules: null,
  }];
  const map = {
    poolId: "browser-proof",
    templateId: "browser-proof",
    archetype: "gate",
    routes: [[{ x: 300, y: 500 }, { x: 700, y: 500 }]],
    openSlots: [{ slotTypeId: "front_intercept", element: "fire", position: { x: 300, y: 500 } }],
  };
  const bus = new EventBus();
  const effects = [];
  bus.on("combat.effect", (event) => effects.push(structuredClone(event)));
  const simulation = new CombatSimulation({
    config,
    map,
    bus,
    rng: createRng(SEED),
    loadout: [{ slotIndex: 0, runeId: spec.runeId }],
    requiredPower: 1000,
    waveTemplateId: "normal_7_wave",
  });
  if (spec.fusionId !== null) {
    simulation.applyFusion(0, config.fusion.recipes.find((item) => item.id === spec.fusionId));
  }
  const scene = createBattleScene(engine, {
    config,
    map,
    simulation,
    bus,
    loadout: [{ slotIndex: 0, runeId: spec.runeId }],
	  });
	  simulation.spawnWave(1);
	  let before = new Map();
	  const knownMeshIds = new Set(scene.meshes.map((mesh) => mesh.uniqueId));
	  const caseEffectMeshes = [];
	  const unaccountedMeshNames = [];
	  for (let step = 0; step < spec.steps; step += 1) {
	    if (step === spec.steps - 1) {
	      before = lossByEntity(simulation);
	    }
	    simulation.step();
	    scene.render();
	    const emittedEffectIds = new Set(
	      effects
	        .map((item) => item.effectInstanceId)
	        .filter((value) => typeof value === "string" && value.length > 0),
	    );
		    for (const mesh of scene.meshes) {
		      if (knownMeshIds.has(mesh.uniqueId)) continue;
		      knownMeshIds.add(mesh.uniqueId);
		      if (emittedEffectIds.has(mesh.metadata?.effectInstanceId)) {
		        caseEffectMeshes.push({
		          mesh,
		          effectInstanceIdAtDiscovery: mesh.metadata.effectInstanceId,
		        });
		      } else if (!isExpectedCombatLayerMesh(mesh, spec, simulation)) {
		        unaccountedMeshNames.push(mesh.name);
		      }
		    }
		  }
		  Object.defineProperty(engine, "getDeltaTime", {
		    value: () => 0,
		    configurable: true,
		  });
		  await scene.whenReadyAsync();
		  scene.render();
		  const event = effects.filter((item) => item.effectKind === spec.effectKind && item.stage === "applied").at(-1);
		  const selectedEffectStates = event === undefined
		    ? []
		    : scene.meshes
		        .filter((mesh) => mesh.metadata?.effectInstanceId === event.effectInstanceId)
		        .map((mesh) => ({ mesh, enabled: mesh.isEnabled() }));
		  const withEffectPixels = await readFramePixels(engine);
		  for (const state of selectedEffectStates) state.mesh.setEnabled(false);
		  scene.render();
		  const withoutEffectPixels = await readFramePixels(engine);
		  for (const state of selectedEffectStates) state.mesh.setEnabled(state.enabled);
		  scene.render();
		  const pixelDifferenceCount = countChangedPixels(
		    withEffectPixels,
		    withoutEffectPixels,
		  );
		  const pixelVisibilityValid =
		    selectedEffectStates.length > 0 &&
		    pixelDifferenceCount >= 4;
		  const after = lossByEntity(simulation);
	  const relatedEvents = event === undefined
	    ? []
	    : effects.filter(
	        (item) =>
	          item.stage === "applied" &&
	          item.attackId === event.attackId &&
	          item.simulationStep === event.simulationStep,
	      );
	  const binding = bindEventsToState(event, relatedEvents, before, after);
	  const createdNodeAccountingValid =
		    caseEffectMeshes.length > 0 &&
		    unaccountedMeshNames.length === 0 &&
		    caseEffectMeshes.every(
		      (record) =>
		        typeof record.effectInstanceIdAtDiscovery === "string" &&
		        effects.some(
		          (item) => item.effectInstanceId === record.effectInstanceIdAtDiscovery,
		        ),
		    );
  const effectInstanceIdValid =
    typeof event?.effectInstanceId === "string" &&
    event.effectInstanceId.trim().length > 0;
	  const visibleNodes = !effectInstanceIdValid
	    ? []
	    : inspectVisibleEffectMeshes(scene, engine, event.effectInstanceId);
	  const eventMetadataBound =
    effectInstanceIdValid &&
    visibleNodes.some((node) => node.visible === true);
  proof.push({
    seed: SEED,
    effectKind: spec.effectKind,
    effectInstanceId: event?.effectInstanceId ?? null,
    effectInstanceIdValid,
    eventStateBound: binding.eventStateBound,
	    eventMetadataBound,
	    targetSetExact: binding.targetSetExact,
	    effectTargetsNonEmpty: binding.effectTargetsNonEmpty,
	    effectResultsNonEmpty: binding.effectResultsNonEmpty,
	    selectedResultTargetsWithinEffect: binding.selectedResultTargetsWithinEffect,
		    relatedEventsEnvelopeValid: binding.relatedEventsEnvelopeValid,
		    damageOwnerUnique: binding.damageOwnerUnique,
		    createdNodeAccountingValid,
		    pixelDifferenceCount,
		    pixelVisibilityValid,
		    createdEffectMeshCount: caseEffectMeshes.length,
	    unaccountedMeshNames,
	    stateChangeCount: binding.actualDeltas.length,
	    resultCount: binding.damageResults.length,
	    selectedResultCount: binding.selectedResults.length,
	    visibleNodeCount: visibleNodes.filter((node) => node.visible === true).length,
	    targetEntityIds: binding.effectTargetIds,
	    selectedResultTargetEntityIds: binding.selectedResultTargetIds,
	    damageClaimTargetEntityIds: binding.damageClaimTargetIds,
	    actualTargetEntityIds: binding.actualTargetIds,
	    event: event ?? null,
	    relatedEvents,
    beforeState: rows(before),
    afterState: rows(after),
    actualDeltas: binding.actualDeltas,
    reportedDeltas: binding.reportedDeltas,
	    visibleNodes,
	  });
		  runtimes.push({
		    engine,
		    scene,
		    effectMeshes: caseEffectMeshes.map((record) => record.mesh),
		  });
}
window.__T7B_PROOF__ = {
  ready: true,
  seed: SEED,
  bundleMode: import.meta.env.PROD ? "production" : "development",
  cases: proof,
};
window.__T7B_CLEANUP__ = () => {
	  let remaining = 0;
	  for (const runtime of runtimes) {
    Object.defineProperty(runtime.engine, "getDeltaTime", { value: () => 1000, configurable: true });
    runtime.scene.onBeforeRenderObservable.notifyObservers(runtime.scene);
    runtime.scene.onBeforeRenderObservable.notifyObservers(runtime.scene);
	    remaining += runtime.effectMeshes.filter(
	      (mesh) => !mesh.isDisposed() || runtime.scene.meshes.includes(mesh),
	    ).length;
    runtime.scene.dispose();
    runtime.engine.dispose();
  }
  return remaining;
};

function lossByEntity(simulation) {
  return new Map(simulation.getMonsterViews().map((view) => [
    view.entityId,
    (view.maxShield - view.shield) + (view.maxHp - view.hp),
  ]));
}

function rows(map) {
  return [...map.entries()]
    .map(([targetEntityId, totalDamage]) => ({ targetEntityId, totalDamage }))
    .sort((a, b) => a.targetEntityId - b.targetEntityId);
}

	function bindEventsToState(event, relatedEvents, before, after) {
	  const epsilon = 1e-8;
  const allIds = new Set([...before.keys(), ...after.keys()]);
  const actualDeltas = [...allIds]
    .map((targetEntityId) => ({
      targetEntityId,
      damage: (after.get(targetEntityId) ?? 0) - (before.get(targetEntityId) ?? 0),
    }))
    .filter((item) => item.damage > epsilon)
    .sort((a, b) => a.targetEntityId - b.targetEntityId);
	  const effectTargets = Array.isArray(event?.targetEntityIds) ? event.targetEntityIds : [];
	  const selectedResults = Array.isArray(event?.results) ? event.results : [];
	  const effectTargetsNonEmpty =
	    effectTargets.length > 0 &&
	    effectTargets.every(Number.isInteger) &&
	    new Set(effectTargets).size === effectTargets.length;
	  const effectTargetIds = uniqueSorted(effectTargets);
	  const selectedResultTargetIds = uniqueSorted(
	    selectedResults
	      .filter((result) => Number.isInteger(result?.targetEntityId))
	      .map((result) => result.targetEntityId),
	  );
	  const effectResultsNonEmpty =
	    selectedResults.length > 0 &&
	    selectedResults.every((result) => {
	      const shieldDamage = result.shieldDamage;
	      const hpDamage = result.hpDamage;
	      const slowPct = result.slowPct;
	      const heal = result.heal;
	      const numericFields = [shieldDamage, hpDamage, slowPct, heal]
	        .filter((value) => value !== undefined);
	      return (
	        Number.isInteger(result.targetEntityId) &&
	        numericFields.length > 0 &&
	        numericFields.every((value) => Number.isFinite(value)) &&
	        (shieldDamage === undefined || shieldDamage >= 0) &&
	        (hpDamage === undefined || hpDamage >= 0) &&
	        (heal === undefined || heal >= 0) &&
	        (slowPct === undefined || (slowPct >= 0 && slowPct < 100)) &&
	        [shieldDamage, hpDamage, slowPct, heal]
	          .some((value) => value !== undefined && value > epsilon)
	      );
	    });
	  const selectedResultTargetsWithinEffect =
	    selectedResultTargetIds.length > 0 &&
	    selectedResultTargetIds.every((targetEntityId) => effectTargetIds.includes(targetEntityId));
	  const relatedEffectIds = relatedEvents.map((relatedEvent) => relatedEvent?.effectInstanceId);
	  const relatedEventsEnvelopeValid =
	    relatedEvents.length > 0 &&
	    relatedEvents.every(
	      (relatedEvent) =>
	        relatedEvent?.stage === "applied" &&
	        Number.isInteger(relatedEvent.attackId) &&
	        Number.isInteger(relatedEvent.simulationStep) &&
	        typeof relatedEvent.effectInstanceId === "string" &&
	        relatedEvent.effectInstanceId.trim().length > 0,
	    ) &&
	    new Set(relatedEffectIds).size === relatedEffectIds.length;
	  const damageResults = relatedEvents.flatMap((relatedEvent, relatedEventIndex) =>
	    (Array.isArray(relatedEvent?.results) ? relatedEvent.results : [])
	      .filter((result) => (result.shieldDamage ?? 0) + (result.hpDamage ?? 0) > epsilon)
	      .map((result) => ({
	        targetEntityId: result.targetEntityId,
	        shieldDamage: result.shieldDamage ?? 0,
	        hpDamage: result.hpDamage ?? 0,
	        effectKind: relatedEvent.effectKind,
	        effectInstanceId: relatedEvent.effectInstanceId,
	        ownerRecord: relatedEventIndex,
	      })),
	  );
	  const damageResultShapeValid =
	    damageResults.length > 0 &&
	    damageResults.every((result) => {
	      const shieldDamage = result.shieldDamage ?? 0;
	      const hpDamage = result.hpDamage ?? 0;
      return (
        Number.isInteger(result.targetEntityId) &&
        Number.isFinite(shieldDamage) &&
        shieldDamage >= 0 &&
        Number.isFinite(hpDamage) &&
        hpDamage >= 0 &&
        shieldDamage + hpDamage > epsilon
	      );
	    });
	  const reported = new Map();
	  const ownersByTarget = new Map();
	  if (damageResultShapeValid) {
	    for (const result of damageResults) {
	      const damage = (result.shieldDamage ?? 0) + (result.hpDamage ?? 0);
	      reported.set(result.targetEntityId, (reported.get(result.targetEntityId) ?? 0) + damage);
	      const owners = ownersByTarget.get(result.targetEntityId) ?? new Set();
	      owners.add(result.ownerRecord);
	      ownersByTarget.set(result.targetEntityId, owners);
	    }
	  }
	  const damageOwnerUnique =
	    ownersByTarget.size > 0 &&
	    [...ownersByTarget.values()].every((owners) => owners.size === 1);
	  const damageClaimTargetIds = uniqueSorted([...reported.keys()]);
	  const actualTargetIds = actualDeltas.map((item) => item.targetEntityId);
	  const targetSetExact =
	    damageResultShapeValid &&
	    sameNumbers(damageClaimTargetIds, actualTargetIds);
  const amountsMatch =
    targetSetExact &&
    actualDeltas.every(
      (item) => Math.abs(item.damage - (reported.get(item.targetEntityId) ?? NaN)) < epsilon,
    );
  return {
    eventStateBound:
	      event !== undefined &&
	      relatedEvents.length > 0 &&
	      actualDeltas.length > 0 &&
	      effectTargetsNonEmpty &&
	      effectResultsNonEmpty &&
	      selectedResultTargetsWithinEffect &&
	      relatedEventsEnvelopeValid &&
	      damageOwnerUnique &&
	      targetSetExact &&
	      amountsMatch,
	    targetSetExact,
	    effectTargetsNonEmpty,
	    effectResultsNonEmpty,
	    selectedResultTargetsWithinEffect,
	    relatedEventsEnvelopeValid,
	    damageOwnerUnique,
	    effectTargetIds,
	    selectedResultTargetIds,
	    damageClaimTargetIds,
	    actualTargetIds,
	    selectedResults,
	    damageResults,
    actualDeltas,
    reportedDeltas: [...reported.entries()]
      .map(([targetEntityId, damage]) => ({ targetEntityId, damage }))
      .sort((a, b) => a.targetEntityId - b.targetEntityId),
	  };
	}

	function isExpectedCombatLayerMesh(mesh, spec, simulation) {
	  if (
	    mesh.name.startsWith("rune-fire-" + spec.runeId + "-") &&
	    mesh.metadata?.effectInstanceId === undefined
	  ) {
	    return true;
	  }
	  if (
	    Number.isInteger(mesh.metadata?.entityId) &&
	    simulation.getMonsterViews().some(
	      (view) =>
	        view.entityId === mesh.metadata.entityId &&
	        mesh.name === "monster-" + view.entityId,
	    )
	  ) {
	    return true;
	  }
	  return false;
	}

function inspectVisibleEffectMeshes(scene, engine, effectInstanceId) {
  const camera = scene.activeCamera;
  if (camera === null) return [];
  const viewport = camera.viewport.toGlobal(engine.getRenderWidth(), engine.getRenderHeight());
  return scene.meshes
    .filter((mesh) => mesh.metadata?.effectInstanceId === effectInstanceId)
    .map((mesh) => {
      let projected = null;
      let radiusWorld = 0;
      let totalVertices = 0;
      try {
        const sphere = mesh.getBoundingInfo().boundingSphere;
        radiusWorld = sphere.radiusWorld;
        totalVertices = mesh.getTotalVertices();
        const point = Vector3.Project(
          sphere.centerWorld,
          Matrix.Identity(),
          scene.getTransformMatrix(),
          viewport,
        );
        projected = { x: point.x, y: point.y, z: point.z };
      } catch {
        projected = null;
      }
      const materialAlpha = mesh.material?.alpha ?? 1;
      const visible =
        !mesh.isDisposed() &&
        mesh.isEnabled() &&
        mesh.isVisible === true &&
        mesh.visibility > 0 &&
        materialAlpha > 0 &&
        totalVertices > 0 &&
        radiusWorld > 0 &&
        projected !== null &&
        projected.x >= 0 &&
        projected.x <= engine.getRenderWidth() &&
        projected.y >= 0 &&
        projected.y <= engine.getRenderHeight() &&
        projected.z >= 0 &&
        projected.z <= 1;
	      return {
	        uniqueId: mesh.uniqueId,
	        name: mesh.name,
        visible,
        projected,
        radiusWorld,
        totalVertices,
        visibility: mesh.visibility,
        materialAlpha,
      };
    });
}

function uniqueSorted(values) {
  return [...new Set(values)].sort((a, b) => a - b);
}

function sameNumbers(left, right) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

async function readFramePixels(engine) {
  const pixels = await engine.readPixels(
    0,
    0,
    engine.getRenderWidth(),
    engine.getRenderHeight(),
  );
  return new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength);
}

function countChangedPixels(left, right) {
  if (left.length !== right.length || left.length % 4 !== 0) return 0;
  let count = 0;
  for (let index = 0; index < left.length; index += 4) {
    const difference =
      Math.abs(left[index] - right[index]) +
      Math.abs(left[index + 1] - right[index + 1]) +
      Math.abs(left[index + 2] - right[index + 2]);
    if (difference >= 8) count += 1;
  }
  return count;
}
`;
}

function monitor(page, errors) {
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.console.push({
        text: message.text(),
        location: message.location(),
        pageUrl: page.url(),
      });
    }
  });
  page.on("pageerror", (error) => errors.page.push(error.message));
  page.on("requestfailed", (request) => {
    errors.request.push(`${request.method()} ${request.url()} ${request.failure()?.errorText ?? ""}`);
  });
  page.on("response", (response) => {
    if (
      response.status() >= 400 &&
      new URL(response.url()).hostname === "127.0.0.1"
    ) {
      errors.http.push(`${response.status()} ${response.url()}`);
    }
  });
}

async function collectWindowErrors(page, errors) {
  const values = await page.evaluate(() => ({
    unhandled: window.__T7B_UNHANDLED_REJECTIONS__ ?? 0,
    contextLost: window.__T7B_WEBGL_CONTEXT_LOST__ ?? 0,
  }));
  errors.unhandledRejections += values.unhandled;
  errors.webglContextLost += values.contextLost;
}

async function gpuInfo(page, selector) {
  return page.evaluate((canvasSelector) => {
    const canvas = document.querySelector(canvasSelector);
    if (!(canvas instanceof HTMLCanvasElement)) return { webgl2: false };
    const gl = canvas.getContext("webgl2");
    if (gl === null) return { webgl2: false };
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    return {
      webgl2: true,
      renderer: String(
        info === null ? gl.getParameter(gl.RENDERER) : gl.getParameter(info.UNMASKED_RENDERER_WEBGL),
      ),
      vendor: String(
        info === null ? gl.getParameter(gl.VENDOR) : gl.getParameter(info.UNMASKED_VENDOR_WEBGL),
      ),
    };
  }, selector);
}

async function screenshot(page, name, viewport, cases) {
  const path = prepareCapturePath(name);
  const capturedAt = new Date().toISOString();
  await page.screenshot({ path, fullPage: false });
  return captureRecord(path, name, viewport, cases, capturedAt, {
    captureType: "viewport",
  });
}

async function screenshotElement(page, selector, name, viewport, effectKind) {
  const locator = page.locator(selector);
  const count = await locator.count();
  if (count !== 1) {
    fail(`${effectKind} 应恰有一个截图节点，实际 ${count}`);
  }
  await locator.waitFor({ state: "visible" });
  await locator.scrollIntoViewIfNeeded();
  const element = await locator.evaluate((node) => {
    const style = getComputedStyle(node);
    const rect = node.getBoundingClientRect();
    return {
      effectKind: node.getAttribute("data-effect-kind"),
      display: style.display,
      visibility: style.visibility,
      opacity: Number(style.opacity),
      rect: {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
      },
    };
  });
  if (
    element.effectKind !== effectKind ||
    element.display === "none" ||
    element.visibility !== "visible" ||
    !Number.isFinite(element.opacity) ||
    element.opacity <= 0 ||
    element.rect.width <= 1 ||
    element.rect.height <= 1 ||
    element.rect.x >= viewport.width ||
    element.rect.y >= viewport.height ||
    element.rect.x + element.rect.width <= 0 ||
    element.rect.y + element.rect.height <= 0
  ) {
    fail(`${effectKind} 截图节点不可见: ${JSON.stringify(element)}`);
  }
  const path = prepareCapturePath(name);
  const capturedAt = new Date().toISOString();
  await locator.screenshot({ path });
  return captureRecord(path, name, viewport, [effectKind], capturedAt, {
    captureType: "element",
    selector,
    element,
  });
}

function prepareCapturePath(name) {
  const path = resolve(output, name);
  if (!path.startsWith(`${output}/`)) fail(`截图名称越界: ${name}`);
  if (existsSync(path)) {
    const stat = lstatSync(path);
    if (!stat.isFile() || stat.isSymbolicLink()) fail(`截图路径不是普通文件: ${path}`);
  }
  return path;
}

function captureRecord(path, name, viewport, cases, capturedAt, details) {
  return {
    path: name,
    sha256: sha256(path),
    bytes: statSync(path).size,
    buildSha256,
    capturedAt,
    viewport,
    cases,
    ...details,
  };
}

function launch(command, commandArgs) {
  const child = spawn(command, commandArgs, {
    cwd: candidate,
    env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.spawnError = null;
  child.on("error", (error) => {
    child.spawnError = error;
  });
  child.stdout.on("data", (chunk) => process.stdout.write(chunk));
  child.stderr.on("data", (chunk) => process.stderr.write(chunk));
  return child;
}

async function waitFor(url, child, label) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (child.spawnError !== null) {
      fail(`${label} 启动失败: ${child.spawnError.message}`);
    }
    if (child.exitCode !== null || child.signalCode !== null) {
      fail(
        `${label} 在就绪前退出: exit=${child.exitCode ?? "null"}, signal=${child.signalCode ?? "null"}`,
      );
    }
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Fixed short poll against a supervisor-owned local server.
    }
    await delay(250);
  }
  fail(`server timeout: ${url}`);
}

async function stop(child, label) {
  if (
    child === undefined ||
    child.exitCode !== null ||
    child.signalCode !== null
  ) {
    return;
  }
  child.kill("SIGTERM");
  if (await waitForExit(child, 5000)) return;
  child.kill("SIGKILL");
  if (!(await waitForExit(child, 5000))) {
    fail(`${label} 收尾失败：SIGKILL 后仍未退出`);
  }
}

async function waitForExit(child, timeoutMs) {
  if (child.exitCode !== null || child.signalCode !== null) return true;
  const exited = await Promise.race([
    once(child, "exit").then(
      () => true,
      () => child.exitCode !== null || child.signalCode !== null,
    ),
    delay(timeoutMs).then(() => false),
  ]);
  return exited || child.exitCode !== null || child.signalCode !== null;
}

function run(command, commandArgs, cwd) {
  const result = spawnSync(command, commandArgs, {
    cwd,
    encoding: "utf8",
    shell: false,
    maxBuffer: 128 * 1024 * 1024,
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) fail(`${command} ${commandArgs.join(" ")} exited ${result.status ?? 1}`);
}

function findChrome(preferred, chromium) {
  if (preferred !== undefined) {
    const explicitPath = resolve(candidate, preferred);
    if (isRegularFile(explicitPath)) return explicitPath;
    fail(`--chrome 不是可执行普通文件: ${explicitPath}`);
  }
  let playwrightChromium;
  try {
    playwrightChromium = chromium.executablePath();
  } catch {
    playwrightChromium = undefined;
  }
  const candidates = [...new Set([
    process.env.CHROME_BIN,
    process.env.GOOGLE_CHROME_BIN,
    playwrightChromium,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/microsoft-edge",
  ].filter(Boolean))];
  for (const candidatePath of candidates) {
    if (isRegularFile(candidatePath)) return candidatePath;
  }
  fail("未找到 Chrome/Chromium/Edge；请设置 --chrome 或 CHROME_BIN");
}

function isRegularFile(path) {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

function normalizeBrowserMode(mode) {
  if (mode === "headless" || mode === "headed") return mode;
  fail(`--browser-mode 仅允许 headless 或 headed，收到 ${mode}`);
}

function safeName(value) {
  return value.replaceAll(":", "-");
}

function viewportKey(viewport) {
  return `${viewport.width}x${viewport.height}`;
}

function hashDirectory(root) {
  const hash = createHash("sha256");
  for (const path of listFiles(root)) {
    hash.update(path.slice(root.length + 1));
    hash.update(readFileSync(path));
  }
  return hash.digest("hex");
}

function listFiles(root) {
  const out = [];
  for (const name of readdirSync(root).sort()) {
    const path = resolve(root, name);
    if (lstatSync(path).isDirectory()) out.push(...listFiles(path));
    else out.push(path);
  }
  return out;
}

function ensureDirectory(path) {
  if (existsSync(path)) {
    const stat = lstatSync(path);
    if (!stat.isDirectory() || stat.isSymbolicLink()) fail(`output 不是普通目录: ${path}`);
  } else {
    mkdirSync(path, { recursive: true });
  }
}

function safeWriteJson(path, value) {
  if (existsSync(path)) {
    const stat = lstatSync(path);
    if (!stat.isFile() || stat.isSymbolicLink()) fail(`证据路径不是普通文件: ${path}`);
  }
  const temporary = `${path}.tmp-${process.pid}`;
  writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx" });
  renameSync(temporary, path);
}

function sha256(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function parseArgs(argv) {
  const allowed = new Set([
    "candidate",
    "output",
    "source",
    "supervisor",
    "engineer",
    "tree",
    "browser-mode",
    "chrome",
  ]);
  const parsed = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith("--")) fail(`未知参数: ${arg}`);
    const key = arg.slice(2);
    if (!allowed.has(key)) fail(`未知参数: ${arg}`);
    if (parsed[key] !== undefined) fail(`重复参数: ${arg}`);
    const value = argv[index + 1];
    if (value === undefined || value.startsWith("--")) fail(`缺少 ${arg} 的值`);
    parsed[key] = value;
    index += 1;
  }
  return parsed;
}

function fail(message) {
  throw new Error(`T7b browser evidence: ${message}`);
}
