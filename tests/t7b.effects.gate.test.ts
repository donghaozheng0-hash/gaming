/**
 * T7b 锁定验收尺子 · 符特效战斗引擎
 *
 * 本文件属于 supervisor，engineer 绝对只读。二十个用例均不得条件跳过。
 *
 * 接口契约：
 *
 * 1. CombatSimulation 继续保留 T7 公共接口。九类原生效果与雷/冰/毒融合效果必须
 *    由真实 step() 消费；只实现 effectEngine 纯函数不能通过本尺子。
 *
 * 2. EventBus 新增 "combat.effect"，payload 固定为：
 *    {
 *      simulationStep: number;
 *      attackId: number;
 *      effectInstanceId: string;
 *      sourceSlotIndex: number;
 *      sourceRuneId: string;
 *      effectKind:
 *        | "bonus_vs_tag" | "aoe" | "slow" | "core_heal" | "pierce"
 *        | "shield_damage_multiplier" | "multihit" | "aura" | "delayed_aoe"
 *        | "fusion:thunder" | "fusion:ice" | "fusion:poison";
 *      stage: "scheduled" | "applied" | "expired" | "cancelled";
 *      targetEntityIds: number[];
 *      anchor: { x: number; y: number } | null;
 *      results: Array<{
 *        targetEntityId?: number;
 *        shieldDamage?: number;
 *        hpDamage?: number;
 *        slowPct?: number;
 *        heal?: number;
 *      }>;
 *    }
 *    attackId 每局从 1 递增。effectInstanceId 是同局确定性字符串；同一效果的
 *    scheduled/applied/expired/cancelled 生命周期沿用同一个 id。
 *
 * 3. src/render/combatEffects.ts 导出：
 *    addCombatEffects(scene, { config, bus }): { dispose(): void }
 *    每个可见效果节点 metadata.effectInstanceId 必须与事件一致；配置寿命到期后节点
 *    必须 dispose；handle.dispose() 后必须退订事件并清理残留节点。
 *
 * 玩法精确语义只认 docs/iterations/T7B/PROJECT_BOOK.md。
 */
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const configPath = resolve(root, "src/config/index.ts");
const simPath = resolve(root, "src/game/battle/combat/CombatSimulation.ts");
const busPath = resolve(root, "src/game/events/EventBus.ts");
const controllerPath = resolve(root, "src/game/battle/BattleController.ts");
const mapGeneratorPath = resolve(root, "src/game/battle/map/MapGenerator.ts");
const rngPath = resolve(root, "src/game/battle/map/rng.ts");
const defaultLoadoutPath = resolve(root, "src/game/battle/combat/defaultLoadout.ts");
const combatEffectsPath = resolve(root, "src/render/combatEffects.ts");
const combatLayerPath = resolve(root, "src/render/combatLayer.ts");

const REQUIRED_POWER = 1_000;
const LONG_ROUTE = 4_000;
const REQUIRED_EFFECT_EVENT_KEYS = [
  "simulationStep",
  "attackId",
  "effectInstanceId",
  "sourceSlotIndex",
  "sourceRuneId",
  "effectKind",
  "stage",
  "targetEntityIds",
  "anchor",
  "results",
] as const;

interface Harness {
  config: any;
  map: any;
  sim: any;
  bus: any;
  fired: any[];
  effects: any[];
  spawned: any[];
  died: any[];
  leaked: any[];
}

async function load(path: string): Promise<any> {
  const specifier = path;
  return import(specifier);
}

async function clonedConfig(): Promise<any> {
  const { loadGameConfig } = await load(configPath);
  const config = structuredClone(await loadGameConfig());

  config.balance.damageFormula.xiangshengMultipliers.generated = 1;
  config.balance.damageFormula.xiangshengMultipliers.presence = 1;
  config.balance.damageFormula.xiangshengMultipliers.neutral = 1;
  config.balance.damageFormula.xiangshengMultipliers.mismatched = 1;
  config.balance.damageFormula.elementalMultipliers.advantage = 1;
  config.balance.damageFormula.elementalMultipliers.neutral = 1;
  config.balance.damageFormula.elementalMultipliers.disadvantage = 1;

  for (const monster of config.monsters.monsters) {
    monster.defaultElements = ["fire"];
    monster.hpCoefficientR = 10;
    monster.shieldCoefficientR = 0;
    monster.attackCoefficientR = 0.01;
    monster.speedUnitsPerSecond = 30;
    monster.onDeath = null;
  }

  return config;
}

function injectWave(
  config: any,
  monsterId: string,
  totalCount: number,
  spawnIntervalSeconds: number | null = 0,
): void {
  config.balance.battle.wavesPerLevel = 1;
  const template = config.waves.waveTemplates.find((candidate: any) => candidate.id === "normal_7_wave");
  template.waves = [
    {
      index: 1,
      startTimeSeconds: 0,
      entries: [{ monsterPoolIds: [monsterId], totalCount, label: "t7b-gate" }],
      spawnIntervalSeconds,
      designPurpose: "t7b-gate",
      specialRules: null,
    },
  ];
}

function straightMap(
  slotCount = 1,
  routeLength = LONG_ROUTE,
  slotPositions?: Array<{ x: number; y: number }>,
): any {
  return {
    poolId: "t7b-gate",
    templateId: "t7b-straight",
    archetype: "gate",
    routes: [[{ x: 0, y: 0 }, { x: routeLength, y: 0 }]],
    openSlots: Array.from({ length: slotCount }, (_, slotIndex) => ({
      slotTypeId: "front_intercept",
      element: "fire",
      position: slotPositions?.[slotIndex] ?? { x: 0, y: 0 },
    })),
  };
}

function rune(config: any, runeId: string): any {
  const found = config.runes.runes.find((candidate: any) => candidate.id === runeId);
  if (found === undefined) throw new Error(`gate missing rune ${runeId}`);
  return found;
}

function recipe(config: any, recipeId: string): any {
  const found = config.fusion.recipes.find((candidate: any) => candidate.id === recipeId);
  if (found === undefined) throw new Error(`gate missing recipe ${recipeId}`);
  return found;
}

function effect(config: any, runeId: string, kind: string): any {
  const found = rune(config, runeId).effects.find((candidate: any) => candidate.kind === kind);
  if (found === undefined) throw new Error(`gate missing ${runeId}.${kind}`);
  return found;
}

async function makeHarness(options: {
  runeId: string;
  monsterId?: string;
  count?: number;
  spawnIntervalSeconds?: number | null;
  routeLength?: number;
  slotCount?: number;
  slotPositions?: Array<{ x: number; y: number }>;
  map?: any;
  loadout?: Array<{ slotIndex: number; runeId: string }>;
  fusionId?: string;
  mutate?: (config: any) => void;
  configureWave?: (config: any) => void;
  rng?: () => number;
}): Promise<Harness> {
  const config = await clonedConfig();
  options.mutate?.(config);
  injectWave(
    config,
    options.monsterId ?? "normal_yaobing",
    options.count ?? 1,
    options.spawnIntervalSeconds ?? 0,
  );
  options.configureWave?.(config);
  const map = options.map ?? straightMap(
    options.slotCount ?? options.loadout?.length ?? 1,
    options.routeLength ?? LONG_ROUTE,
    options.slotPositions,
  );
  const { CombatSimulation } = await load(simPath);
  const { EventBus } = await load(busPath);
  const bus = new EventBus();
  const fired: any[] = [];
  const effects: any[] = [];
  const spawned: any[] = [];
  const died: any[] = [];
  const leaked: any[] = [];
  bus.on("rune.fired", (payload: any) => fired.push(structuredClone(payload)));
  bus.on("combat.effect", (payload: any) => effects.push(structuredClone(payload)));
  bus.on("monster.spawned", (payload: any) => spawned.push(structuredClone(payload)));
  bus.on("monster.died", (payload: any) => died.push(structuredClone(payload)));
  bus.on("monster.leaked", (payload: any) => leaked.push(structuredClone(payload)));

  const sim = new CombatSimulation({
    config,
    map,
    bus,
    rng: options.rng ?? (() => 0),
    loadout: options.loadout ?? [{ slotIndex: 0, runeId: options.runeId }],
    requiredPower: REQUIRED_POWER,
    waveTemplateId: "normal_7_wave",
  });
  if (options.fusionId !== undefined) sim.applyFusion(0, recipe(config, options.fusionId));
  sim.spawnWave(1);
  return { config, map, sim, bus, fired, effects, spawned, died, leaked };
}

function applied(harness: Harness, kind: string): any[] {
  return harness.effects.filter((entry) => entry.effectKind === kind && entry.stage === "applied");
}

function terminalsFor(
  harness: Harness,
  kind: string,
  effectInstanceId: string,
): any[] {
  return harness.effects.filter(
    (entry) =>
      entry.effectKind === kind &&
      entry.effectInstanceId === effectInstanceId &&
      (entry.stage === "expired" || entry.stage === "cancelled"),
  );
}

async function makeSharedLifecycleHarness(
  kind: "slow" | "aura" | "fusion:ice",
): Promise<Harness> {
  const sourceRuneId =
    kind === "slow"
      ? "han_quan"
      : kind === "aura"
        ? "zhen_yue"
        : "fen_tian";
  return makeHarness({
    runeId: sourceRuneId,
    slotCount: 2,
    slotPositions: [
      { x: 0, y: 0 },
      { x: 320, y: 0 },
    ],
    loadout: [
      { slotIndex: 0, runeId: sourceRuneId },
      { slotIndex: 1, runeId: "zhan_jin" },
    ],
    fusionId: kind === "fusion:ice" ? "ice" : undefined,
    mutate: (config) => {
      rune(config, sourceRuneId).attackSpeedPerSecond = 0.001;
      if (kind === "fusion:ice") {
        rune(config, sourceRuneId).lv1Attack = 1;
      }
      rune(config, "zhan_jin").attackSpeedPerSecond = 0.001;
      rune(config, "zhan_jin").lv1Attack = 1_000;
      const fast = config.monsters.monsters.find(
        (candidate: any) => candidate.id === "fast_yao",
      );
      fast.hpCoefficientR = 0.18;
      fast.shieldCoefficientR = 0;
      fast.speedUnitsPerSecond = 1_500;
    },
    configureWave: (config) => {
      const wave = config.waves.waveTemplates.find(
        (candidate: any) => candidate.id === "normal_7_wave",
      ).waves[0];
      wave.entries = [
        {
          monsterPoolIds: ["fast_yao"],
          totalCount: 1,
          label: "t7b-shared-lifecycle-fast",
        },
        {
          monsterPoolIds: ["normal_yaobing"],
          totalCount: 1,
          label: "t7b-shared-lifecycle-normal",
        },
      ];
    },
  });
}

function viewById(harness: Harness, entityId: number): any {
  const found = harness.sim.getMonsterViews().find((candidate: any) => candidate.entityId === entityId);
  if (found === undefined) throw new Error(`gate missing live entity ${entityId}`);
  return found;
}

function hpLoss(view: any): number {
  return view.maxHp - view.hp;
}

function runSteps(sim: any, count: number): void {
  for (let step = 0; step < count; step += 1) sim.step();
}

function expectEffectEnvelope(event: any): void {
  expect(Object.keys(event)).toEqual(expect.arrayContaining([...REQUIRED_EFFECT_EVENT_KEYS]));
  expect(Number.isInteger(event.simulationStep)).toBe(true);
  expect(Number.isInteger(event.attackId)).toBe(true);
  expect(event.attackId).toBeGreaterThanOrEqual(1);
  expect(typeof event.effectInstanceId).toBe("string");
  expect(event.effectInstanceId.length).toBeGreaterThan(0);
  expect(Number.isInteger(event.sourceSlotIndex)).toBe(true);
  expect(typeof event.sourceRuneId).toBe("string");
  expect(Array.isArray(event.targetEntityIds)).toBe(true);
  expect(Array.isArray(event.results)).toBe(true);
}

async function nativeDamage(
  runeId: string,
  count: number,
  mutate?: (config: any) => void,
): Promise<{ harness: Harness; losses: number[] }> {
  const harness = await makeHarness({ runeId, count, mutate });
  harness.sim.step();
  return {
    harness,
    losses: harness.sim.getMonsterViews().map((view: any) => hpLoss(view)),
  };
}

describe("T7b · 九类原生符效果必须进入真实 step", () => {
  it("bonus_vs_tag 精确匹配标签，倍率由配置驱动", async () => {
    const tagged = await nativeDamage("fen_tian", 1, (config) => {
      const target = config.monsters.monsters.find((candidate: any) => candidate.id === "normal_yaobing");
      target.tags = ["normal", "elite"];
    });
    expect(tagged.losses).toEqual([144]);
    expect(applied(tagged.harness, "bonus_vs_tag")[0].targetEntityIds).toEqual([1]);

    const tuned = await nativeDamage("fen_tian", 1, (config) => {
      const target = config.monsters.monsters.find((candidate: any) => candidate.id === "normal_yaobing");
      target.tags = ["elite"];
      effect(config, "fen_tian", "bonus_vs_tag").bonusPct = 50;
    });
    expect(tuned.losses).toEqual([180]);

    const untagged = await nativeDamage("fen_tian", 1);
    expect(untagged.losses).toEqual([120]);

    const partial = await nativeDamage("fen_tian", 1, (config) => {
      const target = config.monsters.monsters.find(
        (candidate: any) => candidate.id === "normal_yaobing",
      );
      target.tags = ["elite_boss"];
    });
    expect(partial.losses).toEqual([120]);
  });

  it("aoe 包含主目标并按稳定顺序执行 maxTargets", async () => {
    const base = await nativeDamage("liao_yuan", 6);
    expect(base.losses).toEqual([80, 80, 80, 80, 80, 0]);
    expect(applied(base.harness, "aoe")[0].targetEntityIds).toEqual([1, 2, 3, 4, 5]);

    const tuned = await nativeDamage("liao_yuan", 6, (config) => {
      effect(config, "liao_yuan", "aoe").maxTargets = 2;
    });
    expect(tuned.losses).toEqual([80, 80, 0, 0, 0, 0]);

    const orderedIds = ["normal_yaobing", "armored_yao", "shield_yao", "fast_yao"];
    const speeds = [3_000, 300, 270, 1_500];
    const elements = ["fire", "metal", "fire", "water"];
    const geometric = await makeHarness({
      runeId: "liao_yuan",
      mutate: (config) => {
        config.balance.damageFormula.elementalMultipliers.advantage = 1.5;
        config.balance.damageFormula.elementalMultipliers.neutral = 1;
        config.balance.damageFormula.elementalMultipliers.disadvantage = 0.67;
        for (let index = 0; index < orderedIds.length; index += 1) {
          const target = config.monsters.monsters.find(
            (candidate: any) => candidate.id === orderedIds[index],
          );
          target.speedUnitsPerSecond = speeds[index];
          target.defaultElements = [elements[index]];
        }
      },
      configureWave: (config) => {
        const wave = config.waves.waveTemplates.find(
          (candidate: any) => candidate.id === "normal_7_wave",
        ).waves[0];
        wave.entries = orderedIds.map((monsterId) => ({
          monsterPoolIds: [monsterId],
          totalCount: 1,
          label: "t7b-aoe-geometry",
        }));
      },
    });
    geometric.sim.step();
    expect(applied(geometric, "aoe")[0].targetEntityIds).toEqual([1, 4, 2]);
    expect(geometric.sim.getMonsterViews().map((view: any) => hpLoss(view))).toEqual([
      80,
      120,
      0,
      54,
    ]);

    const combined = await makeHarness({ runeId: "han_quan", count: 3 });
    combined.sim.step();
    const firstPositions = combined.sim.getMonsterViews().map((view: any) => view.position.x);
    combined.sim.step();
    for (const [index, view] of combined.sim.getMonsterViews().entries()) {
      expect(view.position.x - firstPositions[index]).toBeCloseTo(0.7, 8);
    }
    expect(applied(combined, "aoe")[0].targetEntityIds).toEqual([1, 2, 3]);
    expect(applied(combined, "slow")[0].targetEntityIds).toEqual([1, 2, 3]);
  });

  it("slow 从下一移动相位起持续精确模拟步并取配置比例", async () => {
    const run = async (slowPct: number) => {
      const harness = await makeHarness({
        runeId: "qing_teng",
        mutate: (config) => {
          rune(config, "qing_teng").attackSpeedPerSecond = 0.001;
          effect(config, "qing_teng", "slow").slowPct = slowPct;
        },
      });
      harness.sim.step();
      const first = viewById(harness, 1).position.x;
      runSteps(harness.sim, 60);
      const afterDuration = viewById(harness, 1).position.x;
      harness.sim.step();
      const afterExpiry = viewById(harness, 1).position.x;
      return { harness, first, afterDuration, afterExpiry };
    };

    const base = await run(45);
    expect(base.first).toBeCloseTo(1, 8);
    expect(base.afterDuration - base.first).toBeCloseTo(60 * 0.55, 8);
    expect(base.afterExpiry - base.afterDuration).toBeCloseTo(1, 8);
    const slowApplied = applied(base.harness, "slow")[0];
    expect(slowApplied.results[0].slowPct).toBe(45);
    expect(
      base.harness.effects.some(
        (entry) =>
          entry.effectKind === "slow" &&
          entry.stage === "expired" &&
          entry.effectInstanceId === slowApplied.effectInstanceId,
      ),
    ).toBe(true);

    const tuned = await run(20);
    expect(tuned.afterDuration - tuned.first).toBeCloseTo(60 * 0.8, 8);

    const refreshed = await makeHarness({
      runeId: "qing_teng",
      mutate: (config) => {
        rune(config, "qing_teng").attackSpeedPerSecond = 2;
        const target = config.monsters.monsters.find(
          (candidate: any) => candidate.id === "normal_yaobing",
        );
        target.hpCoefficientR = 50;
        target.speedUnitsPerSecond = 600;
      },
    });
    runSteps(refreshed.sim, 77);
    const refreshedSlowEvents = refreshed.effects.filter(
      (entry) => entry.effectKind === "slow",
    );
    expect(applied(refreshed, "slow").length).toBeGreaterThanOrEqual(2);
    expect(new Set(refreshedSlowEvents.map((entry) => entry.effectInstanceId)).size).toBe(1);
    expect(refreshedSlowEvents.some((entry) => entry.stage === "expired")).toBe(true);

    const shared = await makeSharedLifecycleHarness("slow");
    shared.sim.step();
    const sharedApplied = applied(shared, "slow")[0];
    expect(sharedApplied.targetEntityIds).toEqual([1, 2]);
    const normalAfterApply = viewById(shared, 2).position.x;
    shared.sim.step();
    expect(shared.died.map((entry) => entry.entityId)).toEqual([1]);
    expect(viewById(shared, 2).position.x - normalAfterApply).toBeCloseTo(0.7, 8);
    expect(terminalsFor(shared, "slow", sharedApplied.effectInstanceId)).toEqual([]);
    runSteps(shared.sim, 60);
    expect(terminalsFor(shared, "slow", sharedApplied.effectInstanceId)).toEqual([
      expect.objectContaining({
        attackId: sharedApplied.attackId,
        stage: "cancelled",
        targetEntityIds: [1, 2],
      }),
    ]);
  });

  it("core_heal 独立按周期治疗、满血钳制且不能提前触发", async () => {
    const run = async (pctMaxHp: number) => {
      const harness = await makeHarness({
        runeId: "hui_chun",
        count: 2,
        spawnIntervalSeconds: 999,
        routeLength: 0.5,
        mutate: (config) => {
          effect(config, "hui_chun", "core_heal").pctMaxHp = pctMaxHp;
          const target = config.monsters.monsters.find(
            (candidate: any) => candidate.id === "normal_yaobing",
          );
          target.attackCoefficientR = 0.1;
        },
      });
      harness.sim.step();
      const damaged = harness.sim.coreHp;
      runSteps(harness.sim, 178);
      expect(harness.sim.coreHp).toBe(damaged);
      harness.sim.step();
      return { harness, damaged, healed: harness.sim.coreHp - damaged };
    };

    const base = await run(1.5);
    expect(base.healed).toBeCloseTo(base.harness.sim.snapshot().coreMaxHp * 0.015, 8);
    expect(applied(base.harness, "core_heal")[0].results[0].heal).toBeCloseTo(base.healed, 8);
    expect(applied(base.harness, "core_heal")[0].attackId).toBe(1);

    const tuned = await run(3);
    expect(tuned.healed).toBeCloseTo(tuned.harness.sim.snapshot().coreMaxHp * 0.03, 8);

    const clamped = await makeHarness({
      runeId: "hui_chun",
      count: 2,
      spawnIntervalSeconds: 999,
      routeLength: 0.5,
      mutate: (config) => {
        effect(config, "hui_chun", "core_heal").pctMaxHp = 3;
      },
    });
    clamped.sim.step();
    const clampedDamaged = clamped.sim.coreHp;
    runSteps(clamped.sim, 179);
    expect(clamped.sim.coreHp - clampedDamaged).toBe(3);
    expect(clamped.sim.coreHp).toBeCloseTo(clamped.sim.snapshot().coreMaxHp, 8);

    const deadCore = await makeHarness({
      runeId: "hui_chun",
      routeLength: 0.5,
      mutate: (config) => {
        const target = config.monsters.monsters.find(
          (candidate: any) => candidate.id === "normal_yaobing",
        );
        target.attackCoefficientR = 1_000;
      },
    });
    deadCore.sim.step();
    const fatalHp = deadCore.sim.coreHp;
    expect(fatalHp).toBeLessThanOrEqual(0);
    runSteps(deadCore.sim, 180);
    expect(deadCore.sim.coreHp).toBe(fatalHp);
    expect(applied(deadCore, "core_heal")).toEqual([]);
  });

  it("pierce 仅命中同路线冻结候选且总数包含主目标", async () => {
    const base = await nativeDamage("bing_leng", 4);
    expect(base.losses).toEqual([95, 95, 95, 0]);
    expect(applied(base.harness, "pierce")[0].targetEntityIds).toEqual([1, 2, 3]);

    const tuned = await nativeDamage("bing_leng", 4, (config) => {
      effect(config, "bing_leng", "pierce").targetCount = 2;
    });
    expect(tuned.losses).toEqual([95, 95, 0, 0]);

    const twoRouteMap = straightMap(1);
    twoRouteMap.routes = [
      [{ x: 0, y: 0 }, { x: LONG_ROUTE, y: 0 }],
      [{ x: 0, y: 10 }, { x: LONG_ROUTE, y: 10 }],
    ];
    const routeRolls = [0, 0.99, 0, 0.99];
    let routeRollIndex = 0;
    const splitRoutes = await makeHarness({
      runeId: "bing_leng",
      count: 4,
      map: twoRouteMap,
      rng: () => routeRolls[routeRollIndex++ % routeRolls.length],
    });
    splitRoutes.sim.step();
    expect(splitRoutes.sim.getMonsterViews().map((view: any) => hpLoss(view))).toEqual([95, 0, 95, 0]);
    expect(applied(splitRoutes, "pierce")[0].targetEntityIds).toEqual([1, 3]);

    const orderedIds = [
      "normal_yaobing",
      "swarm_xiaoyao",
      "fast_yao",
      "armored_yao",
      "shield_yao",
    ];
    const ordered = await makeHarness({
      runeId: "bing_leng",
      mutate: (config) => {
        effect(config, "bing_leng", "pierce").targetCount = 4;
        const speeds = [6_000, 5_700, 5_700, 3_000, 9_300];
        for (let index = 0; index < orderedIds.length; index += 1) {
          const target = config.monsters.monsters.find(
            (candidate: any) => candidate.id === orderedIds[index],
          );
          target.speedUnitsPerSecond = speeds[index];
        }
      },
      configureWave: (config) => {
        const wave = config.waves.waveTemplates.find(
          (candidate: any) => candidate.id === "normal_7_wave",
        ).waves[0];
        wave.entries = orderedIds.map((monsterId) => ({
          monsterPoolIds: [monsterId],
          totalCount: 1,
          label: "t7b-pierce-range-order",
        }));
      },
    });
    ordered.sim.step();
    expect(applied(ordered, "pierce")[0].targetEntityIds).toEqual([1, 2, 3, 4]);
    expect(hpLoss(viewById(ordered, 5))).toBe(0);
  });

  it("shield_damage_multiplier 只增强盾层并按基础预算结转 HP", async () => {
    const run = async (multiplier: number) => {
      const harness = await makeHarness({
        runeId: "zhan_jin",
        monsterId: "shield_yao",
        mutate: (config) => {
          const target = config.monsters.monsters.find((candidate: any) => candidate.id === "shield_yao");
          target.hpCoefficientR = 2;
          target.shieldCoefficientR = 0.1;
          effect(config, "zhan_jin", "shield_damage_multiplier").multiplier = multiplier;
        },
      });
      harness.sim.step();
      return { harness, view: viewById(harness, 1) };
    };

    const base = await run(1.6);
    expect(base.view.shield).toBe(0);
    expect(base.view.maxHp - base.view.hp).toBeCloseTo(37.5, 8);
    expect(applied(base.harness, "shield_damage_multiplier")[0].results[0]).toMatchObject({
      targetEntityId: 1,
      shieldDamage: 100,
      hpDamage: 37.5,
    });

    const tuned = await run(2);
    expect(tuned.view.maxHp - tuned.view.hp).toBeCloseTo(50, 8);
  });

  it("multihit 分配多段但整轮只发一次旧 rune.fired", async () => {
    const base = await nativeDamage("wan_ren", 3);
    expect(base.losses).toEqual([55, 55, 0]);
    expect(base.harness.fired).toHaveLength(1);
    expect(base.harness.fired[0].damage).toBe(55);
    expect(applied(base.harness, "multihit")[0].targetEntityIds).toEqual([1, 2]);

    const tuned = await nativeDamage("wan_ren", 3, (config) => {
      effect(config, "wan_ren", "multihit").hitCount = 3;
    });
    expect(tuned.losses).toEqual([55, 55, 55]);
    expect(tuned.harness.fired).toHaveLength(1);

    const repeated = await nativeDamage("wan_ren", 1, (config) => {
      effect(config, "wan_ren", "multihit").hitCount = 3;
    });
    expect(repeated.losses).toEqual([165]);
    expect(repeated.harness.fired[0].damage).toBe(55);

    const frozen = await makeHarness({
      runeId: "wan_ren",
      monsterId: "split_yao",
      count: 2,
      mutate: (config) => {
        effect(config, "wan_ren", "multihit").hitCount = 3;
        const parent = config.monsters.monsters.find((candidate: any) => candidate.id === "split_yao");
        parent.hpCoefficientR = 0.05;
        parent.onDeath = { spawnMonsterId: "swarm_xiaoyao", count: 2, hpCoefficientR: 0.04 };
      },
    });
    frozen.sim.step();
    expect(frozen.died.map((entry) => entry.entityId)).toEqual([1, 2]);
    expect(frozen.sim.getMonsterViews().map((entry: any) => entry.entityId)).toEqual([3, 4, 5, 6]);
    expect(frozen.sim.getMonsterViews().every((entry: any) => entry.hp === entry.maxHp)).toBe(true);
  });

  it("aura 圈内动态减速并用最高配置提高阵眼 DEF", async () => {
    const movement = async (slowPct: number) => {
      const harness = await makeHarness({
        runeId: "zhen_yue",
        mutate: (config) => {
          rune(config, "zhen_yue").attackSpeedPerSecond = 0.001;
          effect(config, "zhen_yue", "aura").slowPct = slowPct;
        },
      });
      runSteps(harness.sim, 10);
      return { harness, x: viewById(harness, 1).position.x };
    };
    const baseMove = await movement(20);
    const tunedMove = await movement(40);
    expect(baseMove.x).toBeCloseTo(8, 8);
    expect(tunedMove.x).toBeCloseTo(6, 8);
    expect(applied(baseMove.harness, "aura").some((entry) => entry.targetEntityIds.includes(1))).toBe(true);
    expect(applied(baseMove.harness, "aura")[0].attackId).toBe(1);

    const sharedCausality = await makeHarness({
      runeId: "zhen_yue",
      count: 2,
      slotCount: 2,
      loadout: [
        { slotIndex: 0, runeId: "zhen_yue" },
        { slotIndex: 1, runeId: "liao_yuan" },
      ],
      mutate: (config) => {
        rune(config, "zhen_yue").attackSpeedPerSecond = 0.001;
        rune(config, "liao_yuan").attackSpeedPerSecond = 0.001;
        for (const monster of config.monsters.monsters) monster.hpCoefficientR = 50;
      },
    });
    sharedCausality.sim.step();
    expect(sharedCausality.fired).toHaveLength(2);
    expect(applied(sharedCausality, "aura")[0].attackId).toBe(1);
    expect(applied(sharedCausality, "aoe")[0].attackId).toBe(3);

    const leakLoss = async (withAura: boolean, bonusPct = 8, towerCount = 1) => {
      const harness = await makeHarness({
        runeId: withAura ? "zhen_yue" : "fen_tian",
        routeLength: 0.5,
        slotCount: towerCount,
        loadout: Array.from({ length: towerCount }, (_, slotIndex) => ({
          slotIndex,
          runeId: withAura ? "zhen_yue" : "fen_tian",
        })),
        slotPositions: Array.from({ length: towerCount }, () => ({ x: 1_000, y: 1_000 })),
        mutate: (config) => {
          const target = config.monsters.monsters.find(
            (candidate: any) => candidate.id === "normal_yaobing",
          );
          target.attackCoefficientR = 0.03;
          if (withAura) effect(config, "zhen_yue", "aura").coreDefBonusPct = bonusPct;
        },
      });
      harness.sim.step();
      return harness.sim.snapshot().coreMaxHp - harness.sim.coreHp;
    };
    expect(await leakLoss(false)).toBe(17);
    expect(await leakLoss(true)).toBe(16);
    expect(await leakLoss(true, 8, 2)).toBe(16);
    expect(await leakLoss(true, 50)).toBe(13);

    const leaving = await makeHarness({
      runeId: "zhen_yue",
      mutate: (config) => {
        rune(config, "zhen_yue").attackSpeedPerSecond = 0.001;
        const target = config.monsters.monsters.find(
          (candidate: any) => candidate.id === "normal_yaobing",
        );
        target.speedUnitsPerSecond = 3_000;
      },
    });
    const positions = [];
    for (let step = 0; step < 5; step += 1) {
      leaving.sim.step();
      positions.push(viewById(leaving, 1).position.x);
    }
    expect(positions).toEqual([80, 160, 240, 320, 420]);
    expect(
      leaving.effects.some(
        (entry) => entry.effectKind === "aura" && entry.stage === "expired",
      ),
    ).toBe(true);

    const shared = await makeSharedLifecycleHarness("aura");
    shared.sim.step();
    const sharedApplied = applied(shared, "aura")[0];
    expect(sharedApplied.targetEntityIds).toEqual([1, 2]);
    const normalAfterApply = viewById(shared, 2).position.x;
    shared.sim.step();
    expect(shared.died.map((entry) => entry.entityId)).toEqual([1]);
    expect(viewById(shared, 2).position.x - normalAfterApply).toBeCloseTo(0.8, 8);
    expect(terminalsFor(shared, "aura", sharedApplied.effectInstanceId)).toEqual([]);
    runSteps(shared.sim, 300);
    expect(terminalsFor(shared, "aura", sharedApplied.effectInstanceId)).toEqual([
      expect.objectContaining({
        attackId: sharedApplied.attackId,
        stage: "cancelled",
        targetEntityIds: [1, 2],
      }),
    ]);
  });

  it("delayed_aoe 替代即时伤害并只在 dueStep 的固定落点结算", async () => {
    const run = async (
      delaySeconds: number,
      options: { fusionId?: string; radiusUnits?: number; speedUnitsPerSecond?: number } = {},
    ) => {
      const harness = await makeHarness({
        runeId: "luo_yan",
        count: 2,
        fusionId: options.fusionId,
        mutate: (config) => {
          rune(config, "luo_yan").attackSpeedPerSecond = 0.001;
          effect(config, "luo_yan", "delayed_aoe").delaySeconds = delaySeconds;
          if (options.radiusUnits !== undefined) {
            effect(config, "luo_yan", "delayed_aoe").radiusUnits = options.radiusUnits;
          }
          for (const monster of config.monsters.monsters) {
            monster.speedUnitsPerSecond = options.speedUnitsPerSecond ?? 1;
          }
        },
      });
      harness.sim.step();
      const scheduled = harness.effects.find(
        (entry) => entry.effectKind === "delayed_aoe" && entry.stage === "scheduled",
      );
      expect(harness.sim.getMonsterViews().map((view: any) => hpLoss(view))).toEqual([0, 0]);
      const fusionBeforeImpact = harness.effects.filter(
        (entry) => entry.effectKind.startsWith("fusion:") && entry.stage === "applied",
      );
      const dueSteps = Math.round(delaySeconds * harness.config.balance.battle.simulationFps);
      runSteps(harness.sim, dueSteps - 1);
      expect(harness.sim.getMonsterViews().map((view: any) => hpLoss(view))).toEqual([0, 0]);
      harness.sim.step();
      return {
        harness,
        scheduled,
        fusionBeforeImpact,
        losses: harness.sim.getMonsterViews().map((view: any) => hpLoss(view)),
      };
    };

    const base = await run(1);
    expect(base.losses).toEqual([160, 160]);
    expect(base.harness.fired).toHaveLength(1);
    expect(base.harness.fired[0].damage).toBe(160);
    expect(applied(base.harness, "delayed_aoe")[0].effectInstanceId).toBe(base.scheduled.effectInstanceId);

    const tuned = await run(2);
    expect(tuned.losses).toEqual([160, 160]);
    expect(applied(tuned.harness, "delayed_aoe")[0].simulationStep).toBe(61);

    const fused = await run(1, { fusionId: "ice" });
    expect(fused.fusionBeforeImpact).toEqual([]);
    expect(fused.losses).toEqual([256, 256]);
    expect(fused.harness.fired[0].damage).toBe(256);
    expect(applied(fused.harness, "fusion:ice")).toHaveLength(1);

    const delayedThunder = await run(1, { fusionId: "thunder" });
    expect(delayedThunder.fusionBeforeImpact).toEqual([]);
    expect(applied(delayedThunder.harness, "fusion:thunder")[0].targetEntityIds).toEqual([1, 2]);

    const delayedPoison = await run(1, { fusionId: "poison" });
    expect(delayedPoison.fusionBeforeImpact).toEqual([]);
    runSteps(delayedPoison.harness.sim, 30);
    expect(delayedPoison.harness.sim.getMonsterViews().map((view: any) => hpLoss(view))).toEqual([
      208,
      208,
    ]);
    expect(applied(delayedPoison.harness, "fusion:poison")).toHaveLength(1);

    const fixedMiss = await run(1, {
      fusionId: "ice",
      radiusUnits: 0.25,
      speedUnitsPerSecond: 30,
    });
    expect(fixedMiss.losses).toEqual([0, 0]);
    expect(applied(fixedMiss.harness, "delayed_aoe")[0].targetEntityIds).toEqual([]);
    expect(applied(fixedMiss.harness, "fusion:ice")).toEqual([]);

    const cancelled = await makeHarness({
      runeId: "luo_yan",
      routeLength: 2,
      mutate: (config) => {
        rune(config, "luo_yan").attackSpeedPerSecond = 0.001;
      },
    });
    cancelled.sim.step();
    const scheduled = cancelled.effects.find(
      (entry) => entry.effectKind === "delayed_aoe" && entry.stage === "scheduled",
    );
    cancelled.sim.step();
    expect(cancelled.sim.isFieldCleared()).toBe(true);
    expect(
      cancelled.effects.some(
        (entry) =>
          entry.effectKind === "delayed_aoe" &&
          entry.stage === "cancelled" &&
          entry.effectInstanceId === scheduled.effectInstanceId,
      ),
    ).toBe(true);
    const eventCountAfterSettle = cancelled.effects.length;
    runSteps(cancelled.sim, 31);
    expect(cancelled.effects).toHaveLength(eventCountAfterSettle);

    const lateEntrant = await makeHarness({
      runeId: "luo_yan",
      fusionId: "thunder",
      spawnIntervalSeconds: 0.5,
      mutate: (config) => {
        rune(config, "luo_yan").attackSpeedPerSecond = 0.001;
        effect(config, "luo_yan", "delayed_aoe").radiusUnits = 1;
        const first = config.monsters.monsters.find(
          (candidate: any) => candidate.id === "fast_yao",
        );
        const second = config.monsters.monsters.find(
          (candidate: any) => candidate.id === "normal_yaobing",
        );
        first.speedUnitsPerSecond = 300;
        second.speedUnitsPerSecond = 18.75;
      },
      configureWave: (config) => {
        const wave = config.waves.waveTemplates.find(
          (candidate: any) => candidate.id === "normal_7_wave",
        ).waves[0];
        wave.entries = [
          { monsterPoolIds: ["fast_yao"], totalCount: 1, label: "launch-target" },
          { monsterPoolIds: ["normal_yaobing"], totalCount: 1, label: "late-entrant" },
        ];
      },
    });
    lateEntrant.sim.step();
    runSteps(lateEntrant.sim, 29);
    expect(lateEntrant.spawned.map((entry) => entry.entityId)).toEqual([1, 2]);
    lateEntrant.sim.step();
    expect(applied(lateEntrant, "delayed_aoe")[0].targetEntityIds).toEqual([2]);
    expect(applied(lateEntrant, "fusion:thunder")[0].targetEntityIds).toEqual([2]);
    expect(lateEntrant.sim.getMonsterViews().map((view: any) => hpLoss(view))).toEqual([0, 160]);

    const frozenContext = await makeHarness({
      runeId: "luo_yan",
      mutate: (config) => {
        rune(config, "luo_yan").attackSpeedPerSecond = 0.001;
      },
    });
    frozenContext.sim.step();
    frozenContext.sim.applyRuneUpgrade(0);
    frozenContext.sim.applyFusion(0, recipe(frozenContext.config, "ice"));
    frozenContext.sim.submitDraw(0, 95);
    runSteps(frozenContext.sim, 30);
    expect(hpLoss(viewById(frozenContext, 1))).toBe(160);
    expect(applied(frozenContext, "fusion:ice")).toEqual([]);
  });
});

describe("T7b · 雷冰毒融合必须进入真实 step", () => {
  it("thunder 逐跳最近目标并按指数 jumpDecay 衰减", async () => {
    const run = async (jumpDecay: number) => {
      const harness = await makeHarness({
        runeId: "fen_tian",
        count: 4,
        fusionId: "thunder",
        mutate: (config) => {
          rune(config, "fen_tian").attackSpeedPerSecond = 0.001;
          recipe(config, "thunder").effect.jumpDecay = jumpDecay;
        },
      });
      harness.sim.step();
      return { harness, losses: harness.sim.getMonsterViews().map((view: any) => hpLoss(view)) };
    };

    const base = await run(0.2);
    expect(base.losses).toEqual([120, 96, 77, 61]);
    expect(applied(base.harness, "fusion:thunder")[0].targetEntityIds).toEqual([1, 2, 3, 4]);

    const tuned = await run(0.5);
    expect(tuned.losses).toEqual([120, 60, 30, 15]);

    const orderedIds = [
      "normal_yaobing",
      "swarm_xiaoyao",
      "fast_yao",
      "armored_yao",
      "shield_yao",
    ];
    const speeds = [120, 90, 30, 60, 9_300];
    const elements = ["water", "fire", "earth", "metal", "fire"];
    const routed = await makeHarness({
      runeId: "fen_tian",
      fusionId: "thunder",
      mutate: (config) => {
        rune(config, "fen_tian").attackSpeedPerSecond = 0.001;
        for (let index = 0; index < orderedIds.length; index += 1) {
          const target = config.monsters.monsters.find(
            (candidate: any) => candidate.id === orderedIds[index],
          );
          target.speedUnitsPerSecond = speeds[index];
          target.defaultElements = [elements[index]];
        }
      },
      configureWave: (config) => {
        const wave = config.waves.waveTemplates.find(
          (candidate: any) => candidate.id === "normal_7_wave",
        ).waves[0];
        wave.entries = orderedIds.map((monsterId) => ({
          monsterPoolIds: [monsterId],
          totalCount: 1,
          label: "t7b-thunder-path",
        }));
      },
    });
    routed.sim.step();
    expect(applied(routed, "fusion:thunder")[0].targetEntityIds).toEqual([1, 2, 4, 3]);
    expect(routed.sim.getMonsterViews().map((view: any) => hpLoss(view))).toEqual([
      192,
      96,
      43,
      77,
      0,
    ]);

    const overlap = await makeHarness({
      runeId: "liao_yuan",
      count: 6,
      fusionId: "thunder",
      mutate: (config) => {
        rune(config, "liao_yuan").attackSpeedPerSecond = 0.001;
      },
    });
    overlap.sim.step();
    expect(overlap.sim.getMonsterViews().map((view: any) => hpLoss(view))).toEqual([
      80,
      80,
      80,
      80,
      80,
      0,
    ]);
    expect(applied(overlap, "fusion:thunder")[0].targetEntityIds).toEqual([1, 2, 3, 4]);
  });

  it("ice 对范围唯一目标同时造成直接伤害与配置化减速", async () => {
    const run = async (slowRatio: number) => {
      const harness = await makeHarness({
        runeId: "fen_tian",
        count: 3,
        fusionId: "ice",
        mutate: (config) => {
          rune(config, "fen_tian").attackSpeedPerSecond = 0.001;
          recipe(config, "ice").effect.slowRatio = slowRatio;
        },
      });
      harness.sim.step();
      const afterHit = harness.sim.getMonsterViews().map((view: any) => ({
        loss: hpLoss(view),
        x: view.position.x,
      }));
      harness.sim.step();
      const afterMove = harness.sim.getMonsterViews().map((view: any) => view.position.x);
      return { harness, afterHit, afterMove };
    };

    const base = await run(0.5);
    expect(base.afterHit.map((entry) => entry.loss)).toEqual([192, 192, 192]);
    expect(base.afterMove.map((x, index) => x - base.afterHit[index].x)).toEqual([0.5, 0.5, 0.5]);
    expect(applied(base.harness, "fusion:ice")[0].targetEntityIds).toEqual([1, 2, 3]);

    const tuned = await run(0.25);
    expect(tuned.afterMove.map((x, index) => x - tuned.afterHit[index].x)).toEqual([0.75, 0.75, 0.75]);

    const refreshed = await makeHarness({
      runeId: "fen_tian",
      fusionId: "ice",
      mutate: (config) => {
        rune(config, "fen_tian").attackSpeedPerSecond = 2;
        const target = config.monsters.monsters.find(
          (candidate: any) => candidate.id === "normal_yaobing",
        );
        target.hpCoefficientR = 50;
        target.speedUnitsPerSecond = 600;
      },
    });
    runSteps(refreshed.sim, 77);
    const refreshedIceEvents = refreshed.effects.filter(
      (entry) => entry.effectKind === "fusion:ice",
    );
    expect(applied(refreshed, "fusion:ice").length).toBeGreaterThanOrEqual(2);
    expect(new Set(refreshedIceEvents.map((entry) => entry.effectInstanceId)).size).toBe(1);
    expect(refreshedIceEvents.some((entry) => entry.stage === "expired")).toBe(true);

    const layered = await makeHarness({
      runeId: "qing_teng",
      fusionId: "ice",
      mutate: (config) => {
        rune(config, "qing_teng").attackSpeedPerSecond = 0.001;
        effect(config, "qing_teng", "slow").slowPct = 60;
        effect(config, "qing_teng", "slow").durationSeconds = 1;
        recipe(config, "ice").effect.slowRatio = 0.25;
        recipe(config, "ice").effect.durationSeconds = 2;
      },
    });
    layered.sim.step();
    const origin = viewById(layered, 1).position.x;
    runSteps(layered.sim, 30);
    const afterNativeDuration = viewById(layered, 1).position.x;
    expect(afterNativeDuration - origin).toBeCloseTo(30 * 0.4, 8);
    layered.sim.step();
    expect(viewById(layered, 1).position.x - afterNativeDuration).toBeCloseTo(0.75, 8);
    const nativeSlow = applied(layered, "slow")[0];
    const fusionSlow = applied(layered, "fusion:ice")[0];
    expect(nativeSlow.effectInstanceId).not.toBe(fusionSlow.effectInstanceId);
    expect(
      layered.effects.some(
        (entry) =>
          entry.stage === "expired" && entry.effectInstanceId === nativeSlow.effectInstanceId,
      ),
    ).toBe(true);
    expect(
      layered.effects.some(
        (entry) =>
          entry.stage === "expired" && entry.effectInstanceId === fusionSlow.effectInstanceId,
      ),
    ).toBe(false);

    const shared = await makeSharedLifecycleHarness("fusion:ice");
    shared.sim.step();
    const sharedApplied = applied(shared, "fusion:ice")[0];
    expect(sharedApplied.targetEntityIds).toEqual([1, 2]);
    const normalAfterApply = viewById(shared, 2).position.x;
    shared.sim.step();
    expect(shared.died.map((entry) => entry.entityId)).toEqual([1]);
    expect(viewById(shared, 2).position.x - normalAfterApply).toBeCloseTo(0.5, 8);
    expect(terminalsFor(shared, "fusion:ice", sharedApplied.effectInstanceId)).toEqual([]);
    runSteps(shared.sim, 60);
    expect(terminalsFor(shared, "fusion:ice", sharedApplied.effectInstanceId)).toEqual([
      expect.objectContaining({
        attackId: sharedApplied.attackId,
        stage: "cancelled",
        targetEntityIds: [1, 2],
      }),
    ]);
  });

  it("poison 在移动后按整秒跳伤六次，同来源不靠重复攻击增层", async () => {
    const run = async (ratio: number, steps: number) => {
      const harness = await makeHarness({
        runeId: "fen_tian",
        fusionId: "poison",
        mutate: (config) => {
          rune(config, "fen_tian").attackSpeedPerSecond = 0.001;
          recipe(config, "poison").effect.damagePerSecondSkillAttackRatio = ratio;
          for (const monster of config.monsters.monsters) monster.hpCoefficientR = 20;
        },
      });
      harness.sim.step();
      const directLoss = hpLoss(viewById(harness, 1));
      runSteps(harness.sim, steps);
      return { harness, directLoss, totalLoss: hpLoss(viewById(harness, 1)) };
    };

    const beforeFirstTick = await run(0.3, 29);
    expect(beforeFirstTick.totalLoss).toBe(beforeFirstTick.directLoss);
    const firstTick = await run(0.3, 30);
    expect(firstTick.totalLoss - firstTick.directLoss).toBe(36);
    const sixTicks = await run(0.3, 180);
    expect(sixTicks.totalLoss - sixTicks.directLoss).toBe(216);
    expect(applied(sixTicks.harness, "fusion:poison")).toHaveLength(6);
    expect(
      new Set(
        applied(sixTicks.harness, "fusion:poison").map((entry) => entry.effectInstanceId),
      ).size,
    ).toBe(1);
    const poisonScheduled = sixTicks.harness.effects.find(
      (entry) => entry.effectKind === "fusion:poison" && entry.stage === "scheduled",
    );
    expect(poisonScheduled.effectInstanceId).toBe(
      applied(sixTicks.harness, "fusion:poison")[0].effectInstanceId,
    );

    const tuned = await run(0.5, 30);
    expect(tuned.totalLoss - tuned.directLoss).toBe(60);

    const refreshed = await makeHarness({
      runeId: "fen_tian",
      fusionId: "poison",
      mutate: (config) => {
        rune(config, "fen_tian").attackSpeedPerSecond = 2;
        for (const monster of config.monsters.monsters) monster.hpCoefficientR = 50;
      },
    });
    refreshed.sim.step();
    const refreshedScheduled = refreshed.effects.find(
      (entry) =>
        entry.effectKind === "fusion:poison" &&
        entry.stage === "scheduled",
    );
    const refreshedAfterFirst = hpLoss(viewById(refreshed, 1));
    expect(refreshedAfterFirst).toBe(120);
    runSteps(refreshed.sim, 14);
    const beforeRefresh = hpLoss(viewById(refreshed, 1));
    refreshed.sim.step();
    expect(hpLoss(viewById(refreshed, 1)) - beforeRefresh).toBe(120);
    const refreshDirect = applied(refreshed, "fusion:poison").find(
      (entry) =>
        entry.simulationStep === 16 &&
        entry.attackId === 2 &&
        entry.results.some((result: any) => result.hpDamage === 120),
    );
    expect(refreshDirect).toEqual(
      expect.objectContaining({
        effectInstanceId: refreshedScheduled.effectInstanceId,
        targetEntityIds: [1],
      }),
    );
    const refreshedPoisonLifecycle = refreshed.effects.filter(
      (entry) => entry.effectKind === "fusion:poison",
    );
    expect(
      refreshedPoisonLifecycle.filter((entry) => entry.stage === "scheduled"),
    ).toHaveLength(1);
    expect(
      new Set(refreshedPoisonLifecycle.map((entry) => entry.effectInstanceId)).size,
    ).toBe(1);
    runSteps(refreshed.sim, 14);
    expect(
      applied(refreshed, "fusion:poison").some(
        (entry) =>
          entry.simulationStep < 31 &&
          entry.results.some((result: any) => result.hpDamage === 36),
      ),
    ).toBe(false);
    refreshed.sim.step();
    expect(
      applied(refreshed, "fusion:poison").find(
        (entry) =>
          entry.simulationStep === 31 &&
          entry.attackId === 2 &&
          entry.results.some((result: any) => result.hpDamage === 36),
      ),
    ).toEqual(
      expect.objectContaining({
        effectInstanceId: refreshedScheduled.effectInstanceId,
        targetEntityIds: [1],
      }),
    );

    const shieldRefresh = await makeHarness({
      runeId: "fen_tian",
      monsterId: "shield_yao",
      fusionId: "poison",
      mutate: (config) => {
        rune(config, "fen_tian").attackSpeedPerSecond = 2;
        const target = config.monsters.monsters.find(
          (candidate: any) => candidate.id === "shield_yao",
        );
        target.hpCoefficientR = 50;
        target.shieldCoefficientR = 0.5;
      },
    });
    shieldRefresh.sim.step();
    const shieldLifecycle = shieldRefresh.effects.find(
      (entry) =>
        entry.effectKind === "fusion:poison" &&
        entry.stage === "scheduled",
    );
    expect(viewById(shieldRefresh, 1).shield).toBe(380);
    runSteps(shieldRefresh.sim, 14);
    shieldRefresh.sim.step();
    expect(viewById(shieldRefresh, 1).shield).toBe(260);
    expect(
      applied(shieldRefresh, "fusion:poison").find(
        (entry) => entry.simulationStep === 16 && entry.attackId === 2,
      ),
    ).toEqual(
      expect.objectContaining({
        effectInstanceId: shieldLifecycle.effectInstanceId,
        targetEntityIds: [1],
        results: [
          expect.objectContaining({
            targetEntityId: 1,
            shieldDamage: 120,
            hpDamage: 0,
          }),
        ],
      }),
    );
    expect(
      shieldRefresh.effects.filter(
        (entry) =>
          entry.effectKind === "fusion:poison" &&
          entry.stage === "scheduled",
      ),
    ).toHaveLength(1);

    const nativeOwner = await makeHarness({
      runeId: "liao_yuan",
      fusionId: "poison",
      mutate: (config) => {
        rune(config, "liao_yuan").attackSpeedPerSecond = 2;
        for (const monster of config.monsters.monsters) {
          monster.hpCoefficientR = 50;
        }
      },
    });
    nativeOwner.sim.step();
    runSteps(nativeOwner.sim, 14);
    nativeOwner.sim.step();
    expect(
      applied(nativeOwner, "aoe").find(
        (entry) =>
          entry.simulationStep === 16 &&
          entry.attackId === 2 &&
          entry.results.some((result: any) => result.hpDamage === 80),
      ),
    ).toBeDefined();
    expect(
      applied(nativeOwner, "fusion:poison").filter(
        (entry) => entry.simulationStep === 16 && entry.attackId === 2,
      ),
    ).toEqual([]);
    expect(
      nativeOwner.effects.filter(
        (entry) =>
          entry.effectKind === "fusion:poison" &&
          entry.stage === "scheduled",
      ),
    ).toHaveLength(1);

    const directKill = await makeHarness({
      runeId: "fen_tian",
      fusionId: "poison",
      mutate: (config) => {
        rune(config, "fen_tian").attackSpeedPerSecond = 2;
        const target = config.monsters.monsters.find(
          (candidate: any) => candidate.id === "normal_yaobing",
        );
        target.hpCoefficientR = 0.2;
      },
    });
    directKill.sim.step();
    const directKillScheduled = directKill.effects.find(
      (entry) =>
        entry.effectKind === "fusion:poison" &&
        entry.stage === "scheduled",
    );
    expect(viewById(directKill, 1).hp).toBe(80);
    runSteps(directKill.sim, 14);
    directKill.sim.step();
    expect(
      directKill.sim.getMonsterViews().some((entry: any) => entry.entityId === 1),
    ).toBe(false);
    const directKillClosure = directKill.effects.filter(
      (entry) =>
        entry.effectKind === "fusion:poison" &&
        entry.effectInstanceId === directKillScheduled.effectInstanceId &&
        entry.simulationStep === 16,
    );
    expect(directKillClosure.map((entry) => entry.stage)).toEqual([
      "applied",
      "cancelled",
    ]);
    expect(directKillClosure[0]).toEqual(
      expect.objectContaining({
        attackId: 2,
        targetEntityIds: [1],
        results: [
          expect.objectContaining({
            targetEntityId: 1,
            hpDamage: 80,
          }),
        ],
      }),
    );
    expect(directKillClosure[1]).toEqual(
      expect.objectContaining({
        attackId: 1,
        targetEntityIds: [1],
        results: [],
      }),
    );
    expect(
      directKill.effects.filter(
        (entry) =>
          entry.effectKind === "fusion:poison" &&
          entry.stage === "scheduled",
      ),
    ).toHaveLength(1);
    expect(
      new Set(
        directKill.effects
          .filter((entry) => entry.effectKind === "fusion:poison")
          .map((entry) => entry.effectInstanceId),
      ).size,
    ).toBe(1);

    const mixedCausality = await makeHarness({
      runeId: "liao_yuan",
      fusionId: "poison",
      count: 2,
      mutate: (config) => {
        const normal = config.monsters.monsters.find(
          (candidate: any) => candidate.id === "normal_yaobing",
        );
        const fast = config.monsters.monsters.find(
          (candidate: any) => candidate.id === "fast_yao",
        );
        normal.hpCoefficientR = 50;
        normal.speedUnitsPerSecond = 30;
        fast.hpCoefficientR = 50;
        fast.speedUnitsPerSecond = 210;
      },
      configureWave: (config) => {
        const wave = config.waves.waveTemplates.find(
          (candidate: any) => candidate.id === "normal_7_wave",
        ).waves[0];
        wave.entries = [
          {
            monsterPoolIds: ["normal_yaobing"],
            totalCount: 1,
            label: "t7b-poison-refresh-normal",
          },
          {
            monsterPoolIds: ["fast_yao"],
            totalCount: 1,
            label: "t7b-poison-stale-fast",
          },
        ];
      },
    });
    mixedCausality.sim.step();
    const mixedScheduled = mixedCausality.effects.find(
      (entry) =>
        entry.effectKind === "fusion:poison" &&
        entry.stage === "scheduled",
    );
    expect(mixedScheduled.targetEntityIds).toEqual([2, 1]);
    mixedCausality.sim.applyRuneUpgrade(0);
    runSteps(mixedCausality.sim, 37);
    mixedCausality.sim.step();
    expect(
      applied(mixedCausality, "aoe").find(
        (entry) => entry.simulationStep === 39 && entry.attackId === 2,
      ).targetEntityIds,
    ).toEqual([1]);
    mixedCausality.sim.applyFusion(0, recipe(mixedCausality.config, "ice"));
    runSteps(mixedCausality.sim, 22);
    const splitTick = applied(mixedCausality, "fusion:poison").filter(
      (entry) => entry.simulationStep === 61,
    );
    expect(splitTick).toHaveLength(2);
    expect(splitTick[0]).toEqual(
      expect.objectContaining({
        attackId: 1,
        effectInstanceId: mixedScheduled.effectInstanceId,
        targetEntityIds: [2],
        results: [
          expect.objectContaining({ targetEntityId: 2, hpDamage: 24 }),
        ],
      }),
    );
    expect(splitTick[1]).toEqual(
      expect.objectContaining({
        attackId: 2,
        effectInstanceId: mixedScheduled.effectInstanceId,
        targetEntityIds: [1],
        results: [
          expect.objectContaining({ targetEntityId: 1, hpDamage: 28 }),
        ],
      }),
    );
    runSteps(mixedCausality.sim, 120);
    expect(
      terminalsFor(
        mixedCausality,
        "fusion:poison",
        mixedScheduled.effectInstanceId,
      ),
    ).toEqual([]);
    runSteps(mixedCausality.sim, 39);
    expect(
      terminalsFor(
        mixedCausality,
        "fusion:poison",
        mixedScheduled.effectInstanceId,
      ),
    ).toEqual([
      expect.objectContaining({
        attackId: 1,
        stage: "expired",
        targetEntityIds: [1, 2],
      }),
    ]);

    const stacked = await makeHarness({
      runeId: "fen_tian",
      slotCount: 2,
      loadout: [
        { slotIndex: 0, runeId: "fen_tian" },
        { slotIndex: 1, runeId: "fen_tian" },
      ],
      fusionId: "poison",
      mutate: (config) => {
        rune(config, "fen_tian").attackSpeedPerSecond = 0.001;
        for (const monster of config.monsters.monsters) monster.hpCoefficientR = 50;
      },
    });
    stacked.sim.applyFusion(1, recipe(stacked.config, "poison"));
    stacked.sim.step();
    expect(
      stacked.effects
        .filter((entry) => entry.effectKind === "fusion:poison" && entry.stage === "scheduled")
        .map((entry) => entry.attackId),
    ).toEqual([1, 2]);
    const stackedDirect = hpLoss(viewById(stacked, 1));
    runSteps(stacked.sim, 30);
    expect(hpLoss(viewById(stacked, 1)) - stackedDirect).toBe(72);
    expect(
      applied(stacked, "fusion:poison").map((entry) => entry.sourceSlotIndex).sort(),
    ).toEqual([0, 1]);

    const leaked = await makeHarness({
      runeId: "fen_tian",
      fusionId: "poison",
      routeLength: 2,
      mutate: (config) => {
        rune(config, "fen_tian").attackSpeedPerSecond = 0.001;
      },
    });
    leaked.sim.step();
    leaked.sim.step();
    expect(leaked.sim.isFieldCleared()).toBe(true);
    expect(
      leaked.effects.some(
        (entry) =>
          entry.effectKind === "fusion:poison" &&
          (entry.stage === "cancelled" || entry.stage === "expired"),
      ),
    ).toBe(true);
    const poisonEventCount = leaked.effects.length;
    runSteps(leaked.sim, 31);
    expect(leaked.effects).toHaveLength(poisonEventCount);

    const frozenDot = await makeHarness({
      runeId: "fen_tian",
      fusionId: "poison",
      mutate: (config) => {
        rune(config, "fen_tian").attackSpeedPerSecond = 0.001;
      },
    });
    frozenDot.sim.step();
    const frozenDirect = hpLoss(viewById(frozenDot, 1));
    frozenDot.sim.applyRuneUpgrade(0);
    frozenDot.sim.applyFusion(0, recipe(frozenDot.config, "ice"));
    frozenDot.sim.submitDraw(0, 95);
    runSteps(frozenDot.sim, 30);
    expect(hpLoss(viewById(frozenDot, 1)) - frozenDirect).toBe(36);
    expect(applied(frozenDot, "fusion:ice")).toEqual([]);
  });
});

describe("T7b · 合并、确定性与事件契约", () => {
  it("native AOE 与 fusion AOE 取并集去重且不递归扩展", async () => {
    const harness = await makeHarness({
      runeId: "liao_yuan",
      count: 3,
      fusionId: "ice",
      mutate: (config) => {
        rune(config, "liao_yuan").attackSpeedPerSecond = 0.001;
      },
    });
    harness.sim.step();

    expect(harness.sim.getMonsterViews().map((view: any) => hpLoss(view))).toEqual([128, 128, 128]);
    expect(harness.fired).toHaveLength(1);
    expect(applied(harness, "aoe")).toHaveLength(1);
    expect(applied(harness, "fusion:ice")).toHaveLength(1);
    expect(new Set(applied(harness, "fusion:ice")[0].targetEntityIds).size).toBe(3);
    expect(
      applied(harness, "aoe")[0].results.map((result: any) => result.hpDamage),
    ).toEqual([128, 128, 128]);
    expect(
      applied(harness, "fusion:ice")[0].results.map((result: any) => ({
        hpDamage: result.hpDamage ?? 0,
        shieldDamage: result.shieldDamage ?? 0,
        slowPct: result.slowPct,
      })),
    ).toEqual([
      { hpDamage: 0, shieldDamage: 0, slowPct: 50 },
      { hpDamage: 0, shieldDamage: 0, slowPct: 50 },
      { hpDamage: 0, shieldDamage: 0, slowPct: 50 },
    ]);
    const damageClaims = new Map<number, number>();
    for (const effectEvent of [
      applied(harness, "aoe")[0],
      applied(harness, "fusion:ice")[0],
    ]) {
      for (const result of effectEvent.results) {
        if (result.targetEntityId === undefined) continue;
        damageClaims.set(
          result.targetEntityId,
          (damageClaims.get(result.targetEntityId) ?? 0) +
            (result.shieldDamage ?? 0) +
            (result.hpDamage ?? 0),
        );
      }
    }
    expect([...damageClaims.entries()].sort(([left], [right]) => left - right)).toEqual([
      [1, 128],
      [2, 128],
      [3, 128],
    ]);
  });

  it("同配置同 seed 的逐步快照与 combat.effect 轨迹逐字一致", async () => {
    const run = async () => {
      const values = [0.1, 0.7, 0.3, 0.9];
      let index = 0;
      const harness = await makeHarness({
        runeId: "fen_tian",
        count: 4,
        fusionId: "thunder",
        rng: () => values[index++ % values.length],
      });
      const snapshots: any[] = [];
      for (let step = 0; step < 180; step += 1) {
        harness.sim.step();
        snapshots.push({
          summary: harness.sim.snapshot(),
          monsters: harness.sim.getMonsterViews(),
        });
      }
      return JSON.stringify({ snapshots, effects: harness.effects });
    };

    expect(await run()).toBe(await run());
  });

  it("attackId 单调、effectInstanceId 唯一稳定且旧 rune.fired 形状不变", async () => {
    const harness = await makeHarness({
      runeId: "liao_yuan",
      count: 6,
      mutate: (config) => {
        for (const monster of config.monsters.monsters) monster.hpCoefficientR = 50;
      },
    });
    for (let guard = 0; harness.fired.length < 2 && guard < 10_000; guard += 1) {
      harness.sim.step();
    }

    expect(harness.fired).toHaveLength(2);
    for (const event of harness.fired) {
      expect(Object.keys(event).sort()).toEqual(["damage", "runeId", "slotIndex", "targetEntityId"]);
    }
    const instantEffects = applied(harness, "aoe");
    for (const effectEvent of harness.effects) expectEffectEnvelope(effectEvent);
    expect(instantEffects.map((entry) => entry.attackId)).toEqual([1, 2]);
    expect(new Set(instantEffects.map((entry) => entry.effectInstanceId)).size).toBe(2);
    expect(instantEffects.every((entry) => typeof entry.effectInstanceId === "string")).toBe(true);

    const combined = await makeHarness({ runeId: "han_quan", count: 2 });
    combined.sim.step();
    const sameAttackEffects = [
      applied(combined, "aoe")[0],
      applied(combined, "slow")[0],
    ];
    expect(sameAttackEffects.map((entry) => entry.attackId)).toEqual([1, 1]);
    expect(new Set(sameAttackEffects.map((entry) => entry.effectInstanceId)).size).toBe(2);
  });

  it("combat.effect results 必须逐目标绑定真实状态差分", async () => {
    const harness = await makeHarness({ runeId: "liao_yuan", count: 3 });
    harness.sim.step();
    const event = applied(harness, "aoe")[0];
    expect(event.targetEntityIds).toEqual([1, 2, 3]);
    expectEffectEnvelope(event);

    const reported = new Map(
      event.results.map((result: any) => [
        result.targetEntityId,
        (result.shieldDamage ?? 0) + (result.hpDamage ?? 0),
      ]),
    );
    for (const view of harness.sim.getMonsterViews()) {
      const actual = (view.maxShield - view.shield) + (view.maxHp - view.hp);
      expect(reported.get(view.entityId)).toBeCloseTo(actual, 8);
    }
  });

  it("原子效果冻结目标，击杀分裂妖后生成子怪不被同一原子补打", async () => {
    const harness = await makeHarness({
      runeId: "liao_yuan",
      monsterId: "split_yao",
      mutate: (config) => {
        const parent = config.monsters.monsters.find((candidate: any) => candidate.id === "split_yao");
        parent.hpCoefficientR = 0.05;
        parent.onDeath = { spawnMonsterId: "swarm_xiaoyao", count: 2, hpCoefficientR: 0.04 };
      },
    });
    harness.sim.step();

    expect(harness.died.map((entry) => entry.entityId)).toEqual([1]);
    const children = harness.sim.getMonsterViews();
    expect(children.map((entry: any) => entry.entityId)).toEqual([2, 3]);
    expect(children.every((entry: any) => entry.hp === entry.maxHp)).toBe(true);
    expect(applied(harness, "aoe")[0].targetEntityIds).toEqual([1]);
  });

  it("数量、比例与时间配置非法时在初始化时失败快而响", async () => {
    const cases: Array<{
      runeId: string;
      fusionId?: string;
      mutate: (config: any) => void;
    }> = [
      {
        runeId: "liao_yuan",
        mutate: (config) => { effect(config, "liao_yuan", "aoe").maxTargets = 1.5; },
      },
      {
        runeId: "liao_yuan",
        mutate: (config) => { effect(config, "liao_yuan", "aoe").radiusUnits = 0; },
      },
      {
        runeId: "bing_leng",
        mutate: (config) => { effect(config, "bing_leng", "pierce").targetCount = 0; },
      },
      {
        runeId: "wan_ren",
        mutate: (config) => { effect(config, "wan_ren", "multihit").hitCount = 2.5; },
      },
      {
        runeId: "qing_teng",
        mutate: (config) => { effect(config, "qing_teng", "slow").slowPct = 101; },
      },
      {
        runeId: "hui_chun",
        mutate: (config) => { effect(config, "hui_chun", "core_heal").intervalSeconds = 0; },
      },
      {
        runeId: "zhan_jin",
        mutate: (config) => { effect(config, "zhan_jin", "shield_damage_multiplier").multiplier = 0; },
      },
      {
        runeId: "luo_yan",
        mutate: (config) => { effect(config, "luo_yan", "delayed_aoe").delaySeconds = 0; },
      },
      {
        runeId: "fen_tian",
        fusionId: "thunder",
        mutate: (config) => { recipe(config, "thunder").effect.chainTargets = 3.5; },
      },
      {
        runeId: "fen_tian",
        fusionId: "thunder",
        mutate: (config) => { recipe(config, "thunder").effect.jumpDecay = 1; },
      },
      {
        runeId: "fen_tian",
        fusionId: "thunder",
        mutate: (config) => { delete recipe(config, "thunder").effect.chainTargets; },
      },
      {
        runeId: "fen_tian",
        fusionId: "ice",
        mutate: (config) => { recipe(config, "ice").effect.slowRatio = -0.1; },
      },
      {
        runeId: "fen_tian",
        fusionId: "ice",
        mutate: (config) => { recipe(config, "ice").effect.radius = "wide"; },
      },
      {
        runeId: "fen_tian",
        fusionId: "poison",
        mutate: (config) => { recipe(config, "poison").effect.durationSeconds = -1; },
      },
    ];

    for (const invalid of cases) {
      await expect(
        makeHarness({
          runeId: invalid.runeId,
          fusionId: invalid.fusionId,
          mutate: invalid.mutate,
        }),
      ).rejects.toThrow();
    }
  });
});

describe("T7b · 真实闭环与 Babylon 生命周期", () => {
  it("不画符、不使用灵机的真实七波对局仍自然进入 SETTLE", async () => {
    const { loadGameConfig } = await load(configPath);
    const config = await loadGameConfig();
    const { generateMap } = await load(mapGeneratorPath);
    const { createRng } = await load(rngPath);
    const { buildDefaultLoadout } = await load(defaultLoadoutPath);
    const { CombatSimulation } = await load(simPath);
    const { BattleController } = await load(controllerPath);
    const { EventBus } = await load(busPath);
    const map = generateMap({ config, seed: 1 });
    const bus = new EventBus();
    const drawEvents: any[] = [];
    const spendEvents: any[] = [];
    const settled: any[] = [];
    const combatEffects: any[] = [];
    bus.on("draw.scored", (payload: any) => drawEvents.push(payload));
    bus.on("lingji.spent", (payload: any) => spendEvents.push(payload));
    bus.on("battle.settled", (payload: any) => settled.push(payload));
    bus.on("combat.effect", (payload: any) => combatEffects.push(payload));
    const simulation = new CombatSimulation({
      config,
      map,
      bus,
      rng: createRng(1),
      loadout: buildDefaultLoadout(config, map),
      requiredPower: config.balance.progressionCurves.endlessTower.basePower,
    });
    const battle = new BattleController({ config, bus, simulation });
    battle.start();
    const stepMs = 1_000 / config.balance.battle.simulationFps;
    for (let guard = 0; battle.phase !== "settle" && guard < 2_000_000; guard += 1) {
      battle.tick(stepMs);
    }

    expect(battle.phase).toBe("settle");
    expect(settled).toHaveLength(1);
    expect(typeof settled[0].victory).toBe("boolean");
    expect(settled[0].wavesDispatched).toBe(config.balance.battle.wavesPerLevel);
    expect(settled[0].wavesCleared).toBeLessThanOrEqual(settled[0].wavesDispatched);
    expect(drawEvents).toEqual([]);
    expect(spendEvents).toEqual([]);
    expect(combatEffects.length).toBeGreaterThan(0);
    for (const effectEvent of combatEffects) expectEffectEnvelope(effectEvent);
  });

  it("combatEffects 绑定 effectInstanceId，按配置寿命销毁并在 dispose 后退订", async () => {
    const BAB = await import("@babylonjs/core");
    const { loadGameConfig } = await load(configPath);
    const config = structuredClone(await loadGameConfig());
    const { EventBus } = await load(busPath);
    const { addCombatEffects } = await load(combatEffectsPath);
    const engine = new BAB.NullEngine();
    const scene = new BAB.Scene(engine);
    const bus = new EventBus();
    const handle = addCombatEffects(scene, { config, bus });
    const effectMeshes = (effectInstanceId: string) =>
      scene.meshes.filter(
        (mesh: any) =>
          mesh.metadata?.effectInstanceId === effectInstanceId,
      );

    const payload = {
      simulationStep: 10,
      attackId: 1,
      effectInstanceId: "t7b-render-1",
      sourceSlotIndex: 0,
      sourceRuneId: "liao_yuan",
      effectKind: "aoe",
      stage: "applied",
      targetEntityIds: [1, 2],
      anchor: { x: 200, y: 300 },
      results: [
        { targetEntityId: 1, hpDamage: 80 },
        { targetEntityId: 2, hpDamage: 80 },
      ],
    };
    const initialMeshIds = new Set(scene.meshes.map((mesh: any) => mesh.uniqueId));
    bus.emit("combat.effect", payload);
    let deltaMs = 0;
    Object.defineProperty(engine, "getDeltaTime", {
      value: () => deltaMs,
      configurable: true,
    });
    scene.onBeforeRenderObservable.notifyObservers(scene);
    const bound = scene.meshes.filter((mesh: any) => !initialMeshIds.has(mesh.uniqueId));
    expect(bound.length).toBeGreaterThan(0);
    expect(
      bound.every((mesh: any) => mesh.metadata?.effectInstanceId === "t7b-render-1"),
    ).toBe(true);

    deltaMs = 1_000;
    scene.onBeforeRenderObservable.notifyObservers(scene);
    expect(bound.every((mesh: any) => mesh.isDisposed())).toBe(true);
    expect(bound.every((mesh: any) => !scene.meshes.includes(mesh))).toBe(true);
    expect(scene.meshes.filter((mesh: any) => mesh.metadata?.effectInstanceId === "t7b-render-1")).toEqual([]);

    deltaMs = 0;
    const appendId = "t7b-render-same-frame-append";
    bus.emit("combat.effect", {
      ...payload,
      simulationStep: 61,
      attackId: 1,
      effectInstanceId: appendId,
      sourceRuneId: "fen_tian",
      effectKind: "fusion:poison",
      targetEntityIds: [2],
      results: [{ targetEntityId: 2, hpDamage: 24 }],
    });
    bus.emit("combat.effect", {
      ...payload,
      simulationStep: 61,
      attackId: 2,
      effectInstanceId: appendId,
      sourceRuneId: "fen_tian",
      effectKind: "fusion:poison",
      targetEntityIds: [1],
      results: [{ targetEntityId: 1, hpDamage: 28 }],
    });
    scene.onBeforeRenderObservable.notifyObservers(scene);
    const appended = effectMeshes(appendId);
    const appendedMaterials = [
      ...new Set(appended.map((mesh: any) => mesh.material)),
    ];
    expect(appended).toHaveLength(2);
    expect(
      appended.map((mesh: any) => mesh.metadata.attackId).sort(),
    ).toEqual([1, 2]);
    bus.emit("combat.effect", {
      ...payload,
      simulationStep: 61,
      attackId: 1,
      effectInstanceId: appendId,
      sourceRuneId: "fen_tian",
      effectKind: "fusion:poison",
      stage: "expired",
      targetEntityIds: [1, 2],
      results: [],
    });
    scene.onBeforeRenderObservable.notifyObservers(scene);
    expect(appended.every((mesh: any) => mesh.isDisposed())).toBe(true);
    expect(appended.every((mesh: any) => !scene.meshes.includes(mesh))).toBe(true);
    expect(
      appendedMaterials.every(
        (material: any) => !scene.materials.includes(material),
      ),
    ).toBe(true);
    expect(effectMeshes(appendId)).toEqual([]);

    const priorFrameId = "t7b-render-prior-frame-replace";
    bus.emit("combat.effect", {
      ...payload,
      effectInstanceId: priorFrameId,
      attackId: 1,
    });
    scene.onBeforeRenderObservable.notifyObservers(scene);
    const priorFrame = effectMeshes(priorFrameId);
    expect(priorFrame).toHaveLength(1);
    bus.emit("combat.effect", {
      ...payload,
      effectInstanceId: priorFrameId,
      attackId: 2,
    });
    scene.onBeforeRenderObservable.notifyObservers(scene);
    expect(priorFrame.every((mesh: any) => mesh.isDisposed())).toBe(true);
    expect(effectMeshes(priorFrameId)).toHaveLength(1);
    expect(effectMeshes(priorFrameId)[0].metadata.attackId).toBe(2);

    const sameAttackId = "t7b-render-same-attack-replace";
    bus.emit("combat.effect", {
      ...payload,
      effectInstanceId: sameAttackId,
      sourceRuneId: "fen_tian",
      effectKind: "fusion:poison",
      stage: "scheduled",
    });
    bus.emit("combat.effect", {
      ...payload,
      effectInstanceId: sameAttackId,
      sourceRuneId: "fen_tian",
      effectKind: "fusion:poison",
      stage: "applied",
    });
    scene.onBeforeRenderObservable.notifyObservers(scene);
    expect(effectMeshes(sameAttackId)).toHaveLength(2);
    expect(
      new Set(
        effectMeshes(sameAttackId).map(
          (mesh: any) => mesh.metadata.attackId,
        ),
      ),
    ).toEqual(new Set([1]));

    const terminalDominantId = "t7b-render-terminal-dominant";
    bus.emit("combat.effect", {
      ...payload,
      effectInstanceId: terminalDominantId,
      stage: "applied",
    });
    bus.emit("combat.effect", {
      ...payload,
      effectInstanceId: terminalDominantId,
      stage: "cancelled",
      results: [],
    });
    bus.emit("combat.effect", {
      ...payload,
      effectInstanceId: terminalDominantId,
      attackId: 2,
      stage: "applied",
    });
    scene.onBeforeRenderObservable.notifyObservers(scene);
    expect(effectMeshes(terminalDominantId)).toEqual([]);

    const terminalFirstId = "t7b-render-terminal-first";
    bus.emit("combat.effect", {
      ...payload,
      effectInstanceId: terminalFirstId,
      stage: "cancelled",
      results: [],
    });
    bus.emit("combat.effect", {
      ...payload,
      effectInstanceId: terminalFirstId,
      attackId: 2,
      stage: "applied",
    });
    scene.onBeforeRenderObservable.notifyObservers(scene);
    expect(effectMeshes(terminalFirstId)).toEqual([]);

    const appendedLifetimeId = "t7b-render-appended-lifetime";
    bus.emit("combat.effect", {
      ...payload,
      attackId: 1,
      effectInstanceId: appendedLifetimeId,
    });
    bus.emit("combat.effect", {
      ...payload,
      attackId: 2,
      effectInstanceId: appendedLifetimeId,
    });
    scene.onBeforeRenderObservable.notifyObservers(scene);
    const appendedLifetime = effectMeshes(appendedLifetimeId);
    const appendedLifetimeMaterials = [
      ...new Set(appendedLifetime.map((mesh: any) => mesh.material)),
    ];
    expect(appendedLifetime).toHaveLength(2);
    deltaMs = 1_000;
    scene.onBeforeRenderObservable.notifyObservers(scene);
    expect(appendedLifetime.every((mesh: any) => mesh.isDisposed())).toBe(true);
    expect(
      appendedLifetime.every((mesh: any) => !scene.meshes.includes(mesh)),
    ).toBe(true);
    expect(
      appendedLifetimeMaterials.every(
        (material: any) => !scene.materials.includes(material),
      ),
    ).toBe(true);
    expect(effectMeshes(appendedLifetimeId)).toEqual([]);

    deltaMs = 0;
    const disposeBaselineIds = new Set(scene.meshes.map((mesh: any) => mesh.uniqueId));
    bus.emit("combat.effect", { ...payload, effectInstanceId: "t7b-render-dispose-live" });
    bus.emit("combat.effect", {
      ...payload,
      attackId: 2,
      effectInstanceId: "t7b-render-dispose-live",
    });
    scene.onBeforeRenderObservable.notifyObservers(scene);
    const disposeLive = scene.meshes.filter((mesh: any) => !disposeBaselineIds.has(mesh.uniqueId));
    const disposeLiveMaterials = [
      ...new Set(disposeLive.map((mesh: any) => mesh.material)),
    ];
    expect(disposeLive).toHaveLength(2);
    expect(
      disposeLive.map((mesh: any) => mesh.metadata.attackId).sort(),
    ).toEqual([1, 2]);
    expect(
      disposeLive.every(
        (mesh: any) => mesh.metadata?.effectInstanceId === "t7b-render-dispose-live",
      ),
    ).toBe(true);
    handle.dispose();
    expect(disposeLive.every((mesh: any) => mesh.isDisposed())).toBe(true);
    expect(disposeLive.every((mesh: any) => !scene.meshes.includes(mesh))).toBe(true);
    expect(
      disposeLiveMaterials.every(
        (material: any) => !scene.materials.includes(material),
      ),
    ).toBe(true);
    expect(
      scene.meshes.filter((mesh: any) => mesh.metadata?.effectInstanceId === "t7b-render-dispose-live"),
    ).toEqual([]);
    const nodeCountAfterDispose = scene.meshes.length;
    bus.emit("combat.effect", { ...payload, effectInstanceId: "t7b-render-after-dispose" });
    scene.onBeforeRenderObservable.notifyObservers(scene);
    expect(scene.meshes).toHaveLength(nodeCountAfterDispose);
    expect(
      scene.meshes.filter((mesh: any) => mesh.metadata?.effectInstanceId === "t7b-render-after-dispose"),
    ).toEqual([]);
    scene.dispose();
    engine.dispose();

    const wired = await makeHarness({ runeId: "liao_yuan", count: 2 });
    const wiredEngine = new BAB.NullEngine();
    const wiredScene = new BAB.Scene(wiredEngine);
    const { addCombatLayer } = await load(combatLayerPath);
    addCombatLayer(wiredScene, {
      config: wired.config,
      map: wired.map,
      simulation: wired.sim,
      bus: wired.bus,
      loadout: [{ slotIndex: 0, runeId: "liao_yuan" }],
    });
    wired.sim.step();
    wiredScene.onBeforeRenderObservable.notifyObservers(wiredScene);
    const realEvent = applied(wired, "aoe")[0];
    const wiredEffectMeshes = wiredScene.meshes.filter(
      (mesh: any) =>
        mesh.metadata?.effectInstanceId === realEvent.effectInstanceId,
    );
    expect(wiredEffectMeshes.length).toBeGreaterThan(0);
    const wiredEffectMaterials = [
      ...new Set(wiredEffectMeshes.map((mesh: any) => mesh.material)),
    ];
    wiredScene.dispose();
    expect(wiredEffectMeshes.every((mesh: any) => mesh.isDisposed())).toBe(true);
    expect(
      wiredEffectMaterials.every(
        (material: any) => !wiredScene.materials.includes(material),
      ),
    ).toBe(true);
    wiredEngine.dispose();
  });
});
