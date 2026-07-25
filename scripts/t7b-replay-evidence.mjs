#!/usr/bin/env node
/**
 * 由 supervisor 在 fresh I checkout 中通过 vite-node 调用。
 * 现场生成确定性轨迹与无画符/无灵机七波回放；不接受外部布尔结论。
 */
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const args = parseArgs(process.argv.slice(2));
for (const key of ["candidate", "output", "source", "supervisor", "engineer", "tree"]) {
  if (args[key] === undefined) fail(`缺少 --${key}`);
}

const candidate = resolve(args.candidate);
const output = resolve(args.output);
ensureOutputDirectory(output);

const [
  { loadGameConfig },
  { CombatSimulation },
  { EventBus },
  { createRng },
  { generateMap },
  { buildDefaultLoadout },
  { BattleController },
  { replayBattle },
  { computePanelModel },
  { SIM_SCRIPT },
] = await Promise.all([
  load("src/config/index.ts"),
  load("src/game/battle/combat/CombatSimulation.ts"),
  load("src/game/events/EventBus.ts"),
  load("src/game/battle/map/rng.ts"),
  load("src/game/battle/map/MapGenerator.ts"),
  load("src/game/battle/combat/defaultLoadout.ts"),
  load("src/game/battle/BattleController.ts"),
  load("src/debug/replay.ts"),
  load("src/debug/panelModel.ts"),
  load("scripts/balance-core.mjs"),
]);

const first = deterministicRun();
const second = deterministicRun();
const snapshotA = writeArtifact("deterministic-snapshots-a.json", first.snapshots);
const snapshotB = writeArtifact("deterministic-snapshots-b.json", second.snapshots);
const eventsA = writeArtifact("deterministic-events-a.json", first.effects);
const eventsB = writeArtifact("deterministic-events-b.json", second.effects);
const sameSnapshots = snapshotA.sha256 === snapshotB.sha256;
const sameEvents = eventsA.sha256 === eventsB.sha256;
if (!sameSnapshots || !sameEvents) fail("同 seed 两次回放轨迹不一致");

const binding = commonBinding();
safeWriteJson(resolve(output, "deterministic-replay.json"), {
  schemaVersion: 1,
  ...binding,
  pass: true,
  seed: 1,
  sameSeedSnapshotByteIdentical: true,
  sameSeedEventTraceByteIdentical: true,
  artifacts: {
    snapshotA,
    snapshotB,
    eventsA,
    eventsB,
  },
});

const noDraw = noDrawRun();
if (!noDraw.settled || noDraw.drawEvents !== 0 || noDraw.spendEvents !== 0) {
  fail("无画符/无灵机真实回放未自然 SETTLE");
}
if (noDraw.result.wavesDispatched !== 7) {
  fail(`无画符/无灵机回放未派发固定七波: ${noDraw.result.wavesDispatched}`);
}
if (!Number.isInteger(noDraw.combatEffectEventCount) || noDraw.combatEffectEventCount <= 0) {
  fail("无画符/无灵机回放没有产生 combat.effect 事件");
}
const capacity = capacityMeasurement(noDraw);
const capacityRawEvidence = writeArtifact("capacity-measurement.raw.json", capacity.rawEvidence);
safeWriteJson(resolve(output, "no-draw-settle.json"), {
  schemaVersion: 1,
  ...binding,
  pass: true,
  seed: 1,
  usedDraw: false,
  usedLingji: false,
  settled: true,
  ...noDraw.result,
  combatEffectEventCount: noDraw.combatEffectEventCount,
  capacityExpected: capacity.capacityExpected,
  capacityActual: capacity.capacityActual,
  delta: capacity.delta,
  aoeCrowdFactorObserved: capacity.aoeCrowdFactorObserved,
  sampleDefinition: capacity.sampleDefinition,
  capacityRawEvidence,
  rawEvidenceHash: capacityRawEvidence.sha256,
});

console.log("✓ PASS · deterministic replay evidence");
console.log("✓ PASS · no-draw settle evidence");

function deterministicRun() {
  const config = structuredClone(loadGameConfig());
  config.balance.damageFormula.xiangshengMultipliers.generated = 1;
  config.balance.damageFormula.xiangshengMultipliers.presence = 1;
  config.balance.damageFormula.xiangshengMultipliers.neutral = 1;
  config.balance.damageFormula.xiangshengMultipliers.mismatched = 1;
  for (const monster of config.monsters.monsters) {
    monster.defaultElements = ["fire"];
    monster.hpCoefficientR = 50;
    monster.shieldCoefficientR = 0;
    monster.speedUnitsPerSecond = 30;
    monster.onDeath = null;
  }
  const waveTemplate = config.waves.waveTemplates.find((item) => item.id === "normal_7_wave");
  if (waveTemplate === undefined) fail("missing normal_7_wave");
  waveTemplate.waves = [{
    index: 1,
    startTimeSeconds: 0,
    entries: [{
      monsterPoolIds: ["normal_yaobing"],
      totalCount: 4,
      label: "t7b-supervisor-replay",
    }],
    spawnIntervalSeconds: 0,
    designPurpose: "t7b-supervisor-replay",
    specialRules: null,
  }];
  const map = {
    poolId: "t7b-supervisor-replay",
    templateId: "t7b-supervisor-replay",
    archetype: "gate",
    routes: [[{ x: 0, y: 0 }, { x: 4_000, y: 0 }]],
    openSlots: [{
      slotTypeId: "front_intercept",
      element: "fire",
      position: { x: 0, y: 0 },
    }],
  };
  const bus = new EventBus();
  const effects = [];
  bus.on("combat.effect", (payload) => effects.push(structuredClone(payload)));
  const simulation = new CombatSimulation({
    config,
    map,
    bus,
    rng: createRng(1),
    loadout: [{ slotIndex: 0, runeId: "fen_tian" }],
    requiredPower: 1_000,
    waveTemplateId: "normal_7_wave",
  });
  const thunder = config.fusion.recipes.find((item) => item.id === "thunder");
  if (thunder === undefined) fail("missing thunder");
  simulation.applyFusion(0, thunder);
  simulation.spawnWave(1);
  const snapshots = [];
  for (let step = 0; step < 180; step += 1) {
    simulation.step();
    snapshots.push({
      summary: simulation.snapshot(),
      monsters: simulation.getMonsterViews(),
    });
  }
  return { snapshots, effects };
}

function noDrawRun() {
  const config = structuredClone(loadGameConfig());
  const map = generateMap({ config, seed: 1 });
  const loadout = buildDefaultLoadout(config, map);
  const bus = new EventBus();
  const drawEvents = [];
  const spendEvents = [];
  const settled = [];
  const effects = [];
  const entityBirthWaves = new Map();
  bus.on("draw.scored", (payload) => drawEvents.push(payload));
  bus.on("lingji.spent", (payload) => spendEvents.push(payload));
  bus.on("battle.settled", (payload) => settled.push(structuredClone(payload)));
  bus.on("combat.effect", (payload) => effects.push(structuredClone(payload)));
  bus.on("monster.spawned", (payload) => {
    entityBirthWaves.set(payload.entityId, payload.waveIndex);
  });
  const simulation = new CombatSimulation({
    config,
    map,
    bus,
    rng: createRng(1),
    loadout,
    requiredPower: config.balance.progressionCurves.endlessTower.basePower,
  });
  const battle = new BattleController({ config, bus, simulation });
  battle.start();
  const stepMs = 1_000 / config.balance.battle.simulationFps;
  for (let guard = 0; battle.phase !== "settle" && guard < 2_000_000; guard += 1) {
    battle.tick(stepMs);
  }
  const result = settled[0];
  if (battle.phase !== "settle" || result === undefined) {
    fail("no-draw replay exceeded deterministic guard");
  }
  return {
    settled: true,
    drawEvents: drawEvents.length,
    spendEvents: spendEvents.length,
    combatEffectEventCount: effects.length,
    result,
    map: structuredClone(map),
    loadout: structuredClone(loadout),
    effects,
    entityBirthWaves: [...entityBirthWaves.entries()].map(([entityId, waveIndex]) => ({
      entityId,
      waveIndex,
    })),
  };
}

function capacityMeasurement(noDraw) {
  const config = structuredClone(loadGameConfig());
  const requiredPower = config.balance.progressionCurves.endlessTower.basePower;
  const model = computePanelModel({
    balance: config.balance,
    infinite: config.infinite,
    fatigue: config.fatigue,
    monsters: config.monsters,
    waves: config.waves,
    runes: config.runes,
  });
  const capacitySection = model.sections.find((section) => section.id === "capacity");
  if (capacitySection === undefined || !Array.isArray(capacitySection.data?.rows)) {
    fail("balance-core 缺 capacity rows");
  }
  const expectedRows = structuredClone(capacitySection.data.rows);
  requireSevenRows(expectedRows, "balance-core capacity rows", "index");

  const sampleRuneIds =
    noDraw.map.openSlots.length === 2
      ? ["liao_yuan", "zhen_yue"]
      : noDraw.map.openSlots.length === 3
        ? ["liao_yuan", "fen_tian", "zhen_yue"]
        : fail(`容量样本只支持 2/3 开放格，实际 ${noDraw.map.openSlots.length}`);
  const sampleLoadout = sampleRuneIds.map((runeId, slotIndex) => ({ slotIndex, runeId }));
  const replay = replayBattle({
    config,
    seed: 1,
    requiredPower,
    loadout: sampleLoadout,
    waveTemplateId: SIM_SCRIPT.capacity.waveTemplateId,
  });
  requireSevenRows(replay.rows, "replayBattle rows", "waveIndex");
  const capacityProbe = capacityProbeRun(sampleLoadout);
  for (const key of [
    "victory",
    "coreHp",
    "kills",
    "leaks",
    "lootMultiplier",
    "totalSteps",
    "wavesCleared",
  ]) {
    if (replay.settled[key] !== capacityProbe.result[key]) {
      fail(
        `replayBattle 与 effect 采样回放的 ${key} 不一致: ` +
        `${replay.settled[key]} !== ${capacityProbe.result[key]}`,
      );
    }
  }

  const expectedByWave = new Map(expectedRows.map((row) => [row.index, row]));
  const denseWaves = new Set(expectedRows.filter((row) => row.dense === true).map((row) => row.index));
  const birthWaveByEntity = new Map(
    capacityProbe.entityBirthWaves.map((entry) => [entry.entityId, entry.waveIndex]),
  );
  const capacityEffectKinds = new Set(["aoe", "pierce", "multihit", "delayed_aoe"]);
  const capacityRuneIds = new Set(SIM_SCRIPT.capacity.aoeRuneIds);
  const observedEvents = [];

  for (const event of capacityProbe.effects) {
    if (
      event?.stage !== "applied" ||
      !capacityEffectKinds.has(event.effectKind) ||
      !capacityRuneIds.has(event.sourceRuneId)
    ) {
      continue;
    }
    const primaryTarget = event.targetEntityIds?.[0] ?? event.results?.[0]?.targetEntityId;
    const primaryBirthWave = birthWaveByEntity.get(primaryTarget);
    if (!denseWaves.has(primaryBirthWave)) continue;
    const damagedTargetIds = [
      ...new Set(
        (event.results ?? [])
          .filter(
            (result) =>
              Number.isFinite(result?.targetEntityId) &&
              ((result.shieldDamage ?? 0) > 0 || (result.hpDamage ?? 0) > 0),
          )
          .map((result) => result.targetEntityId),
      ),
    ];
    observedEvents.push({
      simulationStep: event.simulationStep,
      attackId: event.attackId,
      effectInstanceId: event.effectInstanceId,
      sourceSlotIndex: event.sourceSlotIndex,
      sourceRuneId: event.sourceRuneId,
      effectKind: event.effectKind,
      primaryBirthWave,
      uniqueDamagedTargetIds: damagedTargetIds,
      uniqueDamagedTargetCount: damagedTargetIds.length,
    });
  }
  if (observedEvents.length === 0) {
    fail("债 #4 测量没有采到密集波 capacity effect 的 applied 事件");
  }
  const totalUniqueDamagedTargets = observedEvents.reduce(
    (total, event) => total + event.uniqueDamagedTargetCount,
    0,
  );
  if (totalUniqueDamagedTargets <= 0) {
    fail("债 #4 测量采到的 capacity effect 未产生真实伤害目标");
  }
  const observedValue = totalUniqueDamagedTargets / observedEvents.length;

  const deltaRows = replay.rows.map((actual) => {
    const expected = expectedByWave.get(actual.waveIndex);
    if (expected === undefined) fail(`容量行缺 wave ${actual.waveIndex}`);
    const resolved = actual.kills + actual.leaks;
    return {
      waveIndex: actual.waveIndex,
      spawnedMinusExpected: actual.spawned - expected.totalCount,
      killedMinusExpected: actual.kills - expected.totalCount,
      resolvedMinusSpawned: resolved - actual.spawned,
      killRate: actual.spawned === 0 ? 0 : actual.kills / actual.spawned,
    };
  });
  const expectedSpawned = expectedRows.reduce((total, row) => total + row.totalCount, 0);
  const sampleDefinition = {
    classification: "CALIBRATION_SAMPLE_ONLY",
    source:
      "balance-core capacity rows joined by wave index to a fresh replayBattle run; " +
      "combat.effect values come from an independently assembled run with the same config/seed/loadout",
    seed: 1,
    requiredPower,
    waveTemplateId: SIM_SCRIPT.capacity.waveTemplateId,
    expectedWaveCount: 7,
    loadout:
      "role-aligned fixed capacity probe: 2 slots = liao_yuan+zhen_yue; " +
      "3 slots = liao_yuan+fen_tian+zhen_yue",
    actualRows:
      "replayBattle rows report spawned/kills/leaks/shotsFired; spawned includes runtime child spawns",
    deltaRows:
      "spawnedMinusExpected compares runtime births with template capacity totalCount; " +
      "killedMinusExpected and resolvedMinusSpawned are outcome diagnostics, not DPS substitutions",
    aoeCrowdFactorObserved:
      "mean unique targets with positive hpDamage or shieldDamage per applied " +
      "aoe/pierce/multihit/delayed_aoe event whose primary target was born in a dense capacity wave",
    limitations: [
      "single deterministic seed/map with one fixed role-aligned capacity-probe loadout",
      "event target utilization is a calibration proxy, not an observed DPS multiplier",
      "no gameplay value, formula, balance-core threshold, or aoeCrowdFactor was changed",
      "debt #4 remains open for T7b-BAL review",
    ],
  };
  const capacityExpected = {
    waveTemplateId: SIM_SCRIPT.capacity.waveTemplateId,
    modeledAoeCrowdFactor: SIM_SCRIPT.capacity.aoeCrowdFactor,
    rows: expectedRows,
  };
  const capacityActual = {
    seed: 1,
    requiredPower,
    mapTemplateId: capacityProbe.map.templateId,
    openSlotCount: capacityProbe.map.openSlots.length,
    loadout: capacityProbe.loadout,
    wavesDispatched: capacityProbe.result.wavesDispatched,
    rows: structuredClone(replay.rows),
    settled: structuredClone(replay.settled),
    totals: structuredClone(replay.totals),
  };
  const delta = {
    aoeCrowdFactorObservedMinusModeled:
      observedValue - SIM_SCRIPT.capacity.aoeCrowdFactor,
    rows: deltaRows,
    totals: {
      expectedSpawned,
      actualSpawned: replay.totals.spawned,
      spawnedMinusExpected: replay.totals.spawned - expectedSpawned,
      actualKills: replay.totals.kills,
      actualLeaks: replay.totals.leaks,
      actualShotsFired: replay.totals.shotsFired,
    },
  };
  const aoeCrowdFactorObserved = {
    unit: "unique_damaged_targets_per_applied_capacity_effect_event",
    value: observedValue,
    modeledValue: SIM_SCRIPT.capacity.aoeCrowdFactor,
    deltaFromModeled: observedValue - SIM_SCRIPT.capacity.aoeCrowdFactor,
    sampleAppliedEffectEvents: observedEvents.length,
    totalUniqueDamagedTargets,
    totalCombatEffectEvents: capacityProbe.effects.length,
    eligibleEffectKinds: [...capacityEffectKinds],
    denseWaveIndexes: [...denseWaves],
    decision: "MEASURED_ONLY_DEFER_TO_T7B_BAL",
    debtClosed: false,
  };

  return {
    capacityExpected,
    capacityActual,
    delta,
    aoeCrowdFactorObserved,
    sampleDefinition,
    rawEvidence: {
      schemaVersion: 1,
      ...commonBinding(),
      sampleDefinition,
      balanceCapacitySection: structuredClone(capacitySection),
      replayBattle: structuredClone(replay),
      independentlyAssembledRun: {
        map: capacityProbe.map,
        loadout: capacityProbe.loadout,
        settled: capacityProbe.result,
        entityBirthWaves: capacityProbe.entityBirthWaves,
        combatEffectEvents: capacityProbe.effects,
      },
      observedEvents,
    },
  };
}

function capacityProbeRun(loadout) {
  const config = structuredClone(loadGameConfig());
  const map = generateMap({ config, seed: 1 });
  if (map.openSlots.length !== loadout.length) {
    fail(`capacity probe loadout=${loadout.length} 与开放格=${map.openSlots.length} 不一致`);
  }
  const bus = new EventBus();
  const settled = [];
  const effects = [];
  const entityBirthWaves = new Map();
  bus.on("battle.settled", (payload) => settled.push(structuredClone(payload)));
  bus.on("combat.effect", (payload) => effects.push(structuredClone(payload)));
  bus.on("monster.spawned", (payload) => {
    entityBirthWaves.set(payload.entityId, payload.waveIndex);
  });
  const simulation = new CombatSimulation({
    config,
    map,
    bus,
    rng: createRng(1),
    loadout,
    requiredPower: config.balance.progressionCurves.endlessTower.basePower,
    waveTemplateId: SIM_SCRIPT.capacity.waveTemplateId,
  });
  const battle = new BattleController({ config, bus, simulation });
  battle.start();
  const stepMs = 1_000 / config.balance.battle.simulationFps;
  for (let guard = 0; battle.phase !== "settle" && guard < 2_000_000; guard += 1) {
    battle.tick(stepMs);
  }
  const result = settled[0];
  if (battle.phase !== "settle" || result === undefined) {
    fail("capacity probe exceeded deterministic guard");
  }
  if (result.wavesDispatched !== 7) {
    fail(`capacity probe 未派发固定七波: ${result.wavesDispatched}`);
  }
  if (effects.length === 0) fail("capacity probe 没有产生 combat.effect 事件");
  return {
    map: structuredClone(map),
    loadout: structuredClone(loadout),
    result,
    effects,
    entityBirthWaves: [...entityBirthWaves.entries()].map(([entityId, waveIndex]) => ({
      entityId,
      waveIndex,
    })),
  };
}

function requireSevenRows(rows, label, indexKey) {
  if (rows.length !== 7) fail(`${label} 必须恰为七行，实际 ${rows.length}`);
  for (let index = 0; index < 7; index += 1) {
    if (rows[index]?.[indexKey] !== index + 1) {
      fail(`${label} 第 ${index + 1} 行波号不连续`);
    }
  }
}

function commonBinding() {
  return {
    sourceCommit: args.source,
    supervisorCommit: args.supervisor,
    engineerCommit: args.engineer,
    engineerTree: args.tree,
  };
}

function writeArtifact(name, value) {
  const path = resolve(output, name);
  safeWriteJson(path, value);
  return {
    path: name,
    sha256: sha256(path),
    bytes: readFileSync(path).length,
  };
}

async function load(relativePath) {
  return import(pathToFileURL(resolve(candidate, relativePath)).href);
}

function ensureOutputDirectory(path) {
  if (existsSync(path)) {
    const stat = lstatSync(path);
    if (!stat.isDirectory() || stat.isSymbolicLink()) fail(`output 不是普通目录: ${path}`);
    return;
  }
  mkdirSync(path, { recursive: true });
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
  const parsed = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith("--")) fail(`未知参数: ${arg}`);
    parsed[arg.slice(2)] = argv[++index];
  }
  return parsed;
}

function fail(message) {
  console.error(`✗ FAIL · T7b replay evidence: ${message}`);
  process.exit(1);
}
